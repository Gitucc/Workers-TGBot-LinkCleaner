import { compileRuleRegex, REMOVE_ALL } from './adguard/parser.js'

function domainCandidates(hostname) {
  const parts = hostname.split('.')
  const candidates = new Set(['global'])
  for (let start = 0; start < parts.length; start += 1) {
    candidates.add(parts.slice(start).join('.'))
  }
  return [...candidates]
}

function collectRules(rows, pathname) {
  const protectNames = new Set()
  const removeNames = new Set()
  const protectPatterns = []
  const removePatterns = []
  let removeAll = false
  let protectAll = false

  for (const row of rows) {
    if (row.path_pattern && !pathname.startsWith(row.path_pattern)) continue

    const protect = row.rule_type === 1
    // $removeparam=~x 是反过来的意思：除 x 之外全删。
    const negated = row.param_name.startsWith('~')
    const name = negated ? row.param_name.slice(1) : row.param_name

    if (name === REMOVE_ALL) {
      // 裸 $removeparam 清空全部参数；@@ 版本让该站点不受任何 removeparam 影响。
      if (protect) protectAll = true
      else removeAll = true
      continue
    }

    const regex = row.is_regex ? compileRuleRegex(name) : null
    if (row.is_regex && !regex) continue

    if (negated && !protect) {
      removeAll = true
      if (regex) protectPatterns.push(regex)
      else protectNames.add(name.toLowerCase())
      continue
    }

    if (regex) {
      if (protect) protectPatterns.push(regex)
      else removePatterns.push(regex)
      continue
    }

    if (protect) protectNames.add(name.toLowerCase())
    else removeNames.add(name.toLowerCase())
  }

  return {
    protectNames,
    removeNames,
    protectPatterns,
    removePatterns,
    removeAll,
    protectAll,
  }
}

export async function applyTrackingParamRules(url, db) {
  if (!db) return url.toString()

  const candidates = domainCandidates(url.hostname)
  const placeholders = candidates.map(() => '?').join(',')

  const { results: rows } = await db
    .prepare(
      `SELECT domain, path_pattern, param_name, rule_type, is_regex
       FROM adguard_rules WHERE domain IN (${placeholders})`,
    )
    .bind(...candidates)
    .all()

  if (rows.length === 0) return url.toString()

  const {
    protectNames,
    removeNames,
    protectPatterns,
    removePatterns,
    removeAll,
    protectAll,
  } = collectRules(rows, url.pathname)

  if (protectAll) return url.toString()

  const kept = new URLSearchParams()
  let changed = false

  for (const [name, value] of url.searchParams) {
    const lowerName = name.toLowerCase()
    // 官方正则匹配的是 name=value 整体。
    const pair = `${name}=${value}`
    const isProtected =
      protectNames.has(lowerName) ||
      protectPatterns.some((regex) => regex.test(name) || regex.test(pair))
    const shouldRemove =
      removeAll ||
      removeNames.has(lowerName) ||
      removePatterns.some((regex) => regex.test(name) || regex.test(pair))

    if (!isProtected && shouldRemove) {
      changed = true
      continue
    }
    kept.append(name, value)
  }

  if (!changed) return url.toString()

  const cleaned = new URL(url.toString())
  cleaned.search = kept.toString()
  return cleaned.toString()
}
