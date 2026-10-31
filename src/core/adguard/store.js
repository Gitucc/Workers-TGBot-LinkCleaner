const BATCH_SIZE = 200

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

const INSERT_STAGING = `INSERT INTO adguard_rules_staging (${COLUMNS}) VALUES (?, ?, ?, ?, ?)`

const COPY_STAGING_TO_LIVE = `INSERT INTO adguard_rules (${COLUMNS}) SELECT ${COLUMNS} FROM adguard_rules_staging`

// 新数据先写 staging，最后一次 batch 换表。D1 的 batch 是单个事务，
// 中途失败只影响 staging，线上表还是上一次的完整数据。
export async function replaceAllRules(db, rules) {
  await db.prepare(CREATE_STAGING).run()
  await db.prepare('DELETE FROM adguard_rules_staging').run()

  for (let offset = 0; offset < rules.length; offset += BATCH_SIZE) {
    const chunk = rules.slice(offset, offset + BATCH_SIZE)
    await db.batch(
      chunk.map((rule) =>
        db
          .prepare(INSERT_STAGING)
          .bind(
            rule.domain,
            rule.path_pattern,
            rule.param_name,
            rule.rule_type,
            rule.is_regex,
          ),
      ),
    )
  }

  await db.batch([
    db.prepare('DELETE FROM adguard_rules'),
    db.prepare(COPY_STAGING_TO_LIVE),
  ])

  return rules.length
}
