/**
 * AdGuard Updater Worker Logic
 */

export class AdGuardUpdater {
  static FILTER_URL =
    'https://raw.githubusercontent.com/AdguardTeam/FiltersRegistry/master/filters/filter_17_TrackParam/filter.txt'

  static async update(env) {
    console.log('[Updater] Starting AdGuard rule update...')
    const startTime = Date.now()

    try {
      const response = await fetch(this.FILTER_URL)
      if (!response.ok)
        throw new Error(`Failed to fetch rules: ${response.status}`)
      const text = await response.text()
      const lines = text.split('\n')

      console.log(`[Updater] Fetched ${lines.length} lines. Parsing...`)

      const rulesToInsert = []
      for (const line of lines) {
        const parsedRules = this.parseRule(line)
        if (parsedRules.length > 0) {
          rulesToInsert.push(...parsedRules)
        }
      }

      console.log(`[Updater] Parsed ${rulesToInsert.length} valid rules.`)

      if (rulesToInsert.length === 0) {
        console.warn(
          '[Updater] No valid rules found. Skipping update to preserve existing data.',
        )
        return { status: 'skipped', count: 0, message: 'No valid rules found' }
      }

      const db = env.DB
      const BATCH_SIZE = 50 // Smaller batch size to stay within limits

      // Ensure staging table exists and is empty
      await db.prepare(`
        CREATE TABLE IF NOT EXISTS adguard_rules_staging (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          domain TEXT NOT NULL,
          path_pattern TEXT,
          param_name TEXT NOT NULL,
          rule_type INTEGER DEFAULT 0,
          is_regex INTEGER DEFAULT 0,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `).run()
      await db.prepare('DELETE FROM adguard_rules_staging').run()

      let insertedCount = 0
      for (let i = 0; i < rulesToInsert.length; i += BATCH_SIZE) {
        const batch = rulesToInsert.slice(i, i + BATCH_SIZE)
        const statements = batch.map((rule) => {
          return db
            .prepare(
              `INSERT INTO adguard_rules_staging (domain, path_pattern, param_name, rule_type, is_regex) VALUES (?, ?, ?, ?, ?)`,
            )
            .bind(
              rule.domain,
              rule.path_pattern,
              rule.param_name,
              rule.rule_type,
              rule.is_regex,
            )
        })

        await db.batch(statements)
        insertedCount += batch.length
      }

      // Atomically swap staging table to production table within a transaction
      await db.batch([
        db.prepare('DELETE FROM adguard_rules'),
        db.prepare(`
          INSERT INTO adguard_rules (domain, path_pattern, param_name, rule_type, is_regex)
          SELECT domain, path_pattern, param_name, rule_type, is_regex FROM adguard_rules_staging
        `)
      ])

      const duration = (Date.now() - startTime) / 1000
      return { status: 'ok', count: insertedCount, time: duration }
    } catch (e) {
      console.error('[Updater] Update failed:', e)
      return { status: 'error', message: e.message }
    }
  }

  /**
   * Parsing AdGuard $removeparam rules correctly.
   */
  static parseRule(line) {
    line = line.trim()
    if (
      !line ||
      line.startsWith('!') ||
      line.startsWith('[') ||
      !line.includes('$removeparam=')
    )
      return []

    try {
      let ruleType = 0
      if (line.startsWith('@@')) {
        ruleType = 1
        line = line.substring(2)
      }

      const dollarIndex = line.indexOf('$removeparam=')
      let targetPart = line.substring(0, dollarIndex)
      let modifierPart = line.substring(dollarIndex + 13)

      let paramPattern = ''
      let domainOptions = null

      // AdGuard syntax: $removeparam=<param>[,<modifier>[,<modifier>...]]
      // We treat the first token as the parameter pattern and then
      // scan remaining tokens for a domain= modifier, ignoring others
      // like important, badfilter, third-party, etc.
      const modifierTokens = modifierPart.split(',')
      if (modifierTokens.length > 0) {
        paramPattern = modifierTokens[0].trim()
        for (let i = 1; i < modifierTokens.length; i++) {
          const token = modifierTokens[i].trim()
          if (token.startsWith('domain=')) {
            domainOptions = token.substring('domain='.length)
          }
        }
      } else {
        paramPattern = modifierPart
      }

      const isRegex =
        paramPattern.startsWith('/') && paramPattern.endsWith('/') ? 1 : 0
      if (isRegex) {
        try {
          new RegExp(paramPattern.slice(1, -1))
        } catch (e) {
          console.warn(`[Updater] Skipping invalid regex: ${paramPattern}`)
          return []
        }
      }

      let initialDomain = 'global'
      let initialPath = null

      if (targetPart.startsWith('||')) {
        let urlBody = targetPart.substring(2)
        const endIdx = urlBody.search(/[\^\/]/)
        if (endIdx !== -1) {
          initialDomain = urlBody.substring(0, endIdx)
          if (urlBody[endIdx] === '/') {
            initialPath = urlBody.substring(endIdx)
          }
        } else {
          initialDomain = urlBody
        }
      } else if (targetPart && !targetPart.startsWith('$')) {
        const slashIdx = targetPart.indexOf('/')
        if (slashIdx === 0) {
          initialDomain = 'global'
          initialPath = targetPart
        } else if (slashIdx !== -1) {
          initialDomain = targetPart.substring(0, slashIdx)
          initialPath = targetPart.substring(slashIdx)
        } else {
          initialDomain = targetPart
        }
      }

      const results = []

      if (domainOptions) {
        const domainList = domainOptions.split('|')
        domainList.forEach((d) => {
          if (d.startsWith('~')) {
            results.push({
              domain: d.substring(1),
              path_pattern: initialPath,
              param_name: paramPattern,
              rule_type: 1,
              is_regex: isRegex,
            })
          } else {
            results.push({
              domain: d,
              path_pattern: initialPath,
              param_name: paramPattern,
              rule_type: ruleType,
              is_regex: isRegex,
            })
          }
        })
      } else {
        results.push({
          domain: initialDomain || 'global',
          path_pattern: initialPath,
          param_name: paramPattern,
          rule_type: ruleType,
          is_regex: isRegex,
        })
      }

      return results
    } catch (e) {
      console.error(`[Updater] Parse error on line: ${line}`, e)
      return []
    }
  }
}
