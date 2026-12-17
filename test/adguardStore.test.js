import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { replaceAllRules } from '../src/core/adguard/store.js'

function testDb(t) {
  const sqlite = new DatabaseSync(':memory:')
  t.after(() => sqlite.close())
  sqlite.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'))
  return {
    sqlite,
    batches: [],
    prepare(sql) {
      const statement = sqlite.prepare(sql)
      let args = []
      return {
        bind(...values) {
          args = values
          return this
        },
        run() {
          return { meta: statement.run(...args) }
        },
      }
    },
    batch(statements) {
      this.batches.push(statements.length)
      sqlite.exec('BEGIN')
      try {
        const results = statements.map((stmt) => stmt.run())
        sqlite.exec('COMMIT')
        return results
      } catch (error) {
        sqlite.exec('ROLLBACK')
        throw error
      }
    },
  }
}

function rule(index) {
  return {
    domain: `d${index}.com`,
    path_pattern: null,
    param_name: 'utm_source',
    rule_type: 0,
    is_regex: 0,
  }
}

test('按 200 条分批写入 staging，最后一次性换表', async (t) => {
  const db = testDb(t)
  const rules = Array.from({ length: 250 }, (_, i) => rule(i))
  assert.equal(await replaceAllRules(db, rules), true)
  assert.deepEqual(db.batches, [200, 50, 2])
  assert.equal(
    db.sqlite.prepare('SELECT COUNT(*) AS n FROM adguard_rules').get().n,
    250,
  )
  assert.equal(await replaceAllRules(db, [rule(2)]), true)
  assert.equal(
    db.sqlite.prepare('SELECT COUNT(*) AS n FROM adguard_rules').get().n,
    1,
  )
})

test('抢不到锁时不碰 staging', async (t) => {
  const db = testDb(t)
  db.sqlite
    .prepare('INSERT INTO adguard_update_lock VALUES (1, ?)')
    .run(Date.now())
  db.sqlite.exec(
    "INSERT INTO adguard_rules_staging (domain, param_name) VALUES ('held', 'x')",
  )
  assert.equal(await replaceAllRules(db, [rule(1)]), false)
  assert.equal(
    db.sqlite.prepare('SELECT domain FROM adguard_rules_staging').get().domain,
    'held',
  )
})

test('申请锁时数据库写入故障向上传递', async (t) => {
  const db = testDb(t)
  db.sqlite.exec(`
    CREATE TRIGGER fail_lock BEFORE INSERT ON adguard_update_lock
    BEGIN SELECT RAISE(ABORT, 'write failed'); END;
  `)
  await assert.rejects(replaceAllRules(db, [rule(1)]), /write failed/)
})

test('中途失败也会释放锁', async (t) => {
  const db = testDb(t)
  await assert.rejects(
    replaceAllRules(db, [{ ...rule(1), domain: null }]),
    /NOT NULL/,
  )
  assert.equal(await replaceAllRules(db, [rule(2)]), true)
})

for (const [stage, size] of [
  ['写入 staging', 1],
  ['换表', 2],
]) {
  test(`旧任务在${stage}前暂停，锁被接管后不能混写或解锁`, async (t) => {
    const db = testDb(t)
    await replaceAllRules(db, [rule(0)])
    const live = db.sqlite.prepare('SELECT domain FROM adguard_rules')
    let now = Date.now()
    t.mock.method(Date, 'now', () => now)
    const paused = Promise.withResolvers()
    const resume = Promise.withResolvers()
    const old = {
      ...db,
      async batch(statements) {
        if (statements.length === size) {
          paused.resolve()
          await resume.promise
        }
        return db.batch(statements)
      },
    }
    const pending = replaceAllRules(old, [rule(1)])
    await paused.promise
    now += 601_000
    const current = {
      ...db,
      async batch(statements) {
        if (statements.length === 2) {
          resume.resolve()
          assert.equal(await pending, false)
          assert.equal(await replaceAllRules(db, [rule(3)]), false)
          assert.deepEqual(
            live.all().map((row) => row.domain),
            ['d0.com'],
          )
        }
        return db.batch(statements)
      },
    }
    assert.equal(await replaceAllRules(current, [rule(2)]), true)
    assert.deepEqual(
      live.all().map((row) => row.domain),
      ['d2.com'],
    )
  })
}
