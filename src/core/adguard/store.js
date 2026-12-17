const BATCH_SIZE = 200
const LOCK_TTL_MS = 10 * 60 * 1000

const COLUMNS = 'domain, path_pattern, param_name, rule_type, is_regex'

const CREATE_STAGING = `
  CREATE TABLE IF NOT EXISTS adguard_rules_staging (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    domain TEXT NOT NULL,
    path_pattern TEXT,
    param_name TEXT NOT NULL,
    rule_type INTEGER DEFAULT 0,
    is_regex INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`

const CREATE_LOCK = `
  CREATE TABLE IF NOT EXISTS adguard_update_lock (
    id INTEGER PRIMARY KEY,
    locked_at INTEGER NOT NULL
  )
`

const TAKE_LOCK = `
  INSERT INTO adguard_update_lock (id, locked_at) VALUES (1, ?)
  ON CONFLICT(id) DO UPDATE SET locked_at = excluded.locked_at
  WHERE locked_at < ?
`

// 锁被接管时 locked_at 必然改变。写入时在 SQL 内核对，避免旧任务恢复后混写。
const OWNS_LOCK =
  'EXISTS (SELECT 1 FROM adguard_update_lock WHERE id = 1 AND locked_at = ?)'
const INSERT_STAGING = `INSERT INTO adguard_rules_staging (${COLUMNS}) SELECT ?, ?, ?, ?, ? WHERE ${OWNS_LOCK}`
const COPY_STAGING_TO_LIVE = `INSERT INTO adguard_rules (${COLUMNS}) SELECT ${COLUMNS} FROM adguard_rules_staging WHERE ${OWNS_LOCK}`
const RELEASE_LOCK =
  'DELETE FROM adguard_update_lock WHERE id = 1 AND locked_at = ?'

export async function replaceAllRules(db, rules) {
  await db.prepare(CREATE_LOCK).run()
  const lockedAt = Date.now()
  const lock = await db
    .prepare(TAKE_LOCK)
    .bind(lockedAt, lockedAt - LOCK_TTL_MS)
    .run()
  if (!lock.meta.changes) return false

  try {
    await db.prepare(CREATE_STAGING).run()
    await db
      .prepare(`DELETE FROM adguard_rules_staging WHERE ${OWNS_LOCK}`)
      .bind(lockedAt)
      .run()

    for (let offset = 0; offset < rules.length; offset += BATCH_SIZE) {
      const chunk = rules.slice(offset, offset + BATCH_SIZE)
      const inserted = await db.batch(
        chunk.map((rule) =>
          db
            .prepare(INSERT_STAGING)
            .bind(
              rule.domain,
              rule.path_pattern,
              rule.param_name,
              rule.rule_type,
              rule.is_regex,
              lockedAt,
            ),
        ),
      )
      if (!inserted[0].meta.changes) return false
    }

    const [, copied] = await db.batch([
      db.prepare(`DELETE FROM adguard_rules WHERE ${OWNS_LOCK}`).bind(lockedAt),
      db.prepare(COPY_STAGING_TO_LIVE).bind(lockedAt),
    ])

    return copied.meta.changes === rules.length
  } finally {
    await db.prepare(RELEASE_LOCK).bind(lockedAt).run()
  }
}
