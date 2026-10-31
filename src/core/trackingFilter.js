import { compileRuleRegex, REMOVE_ALL } from './adguard/parser.js'

function domainCandidates(hostname) {
  const parts = hostname.split('.')
  const candidates = new Set(['global'])
  for (let start = 0; start < parts.length; start += 1) {
    const suffix = parts.slice(start).join('.')
    candidates.add(suffix)
    if (start < parts.length - 1) candidates.add(`*.${suffix}`)
  }
  return [...candidates]
}

function collectRules(rows, pathname) {
  const protectNames = new Set()
  const removeNames = new Set()
  const protectPatterns = []
  const removePatterns = []
  let removeAll = false

  for (const row of rows) {
    if (row.path_pattern && !pathname.startsWith(row.path_pattern)) continue

    const isProtect = row.rule_type === 1
    if (row.param_name === REMOVE_ALL) {
      if (!isProtect) removeAll = true
      continue
    }

    if (row.is_regex) {
      const regex = compileRuleRegex(row.param_name)
      if (!regex) continue
      if (isProtect) protectPatterns.push(regex)
      else removePatterns.push(regex)
      continue
    }

    if (isProtect) protectNames.add(row.param_name.toLowerCase())
    else removeNames.add(row.param_name.toLowerCase())
  }

  return {
    protectNames,
    removeNames,
    protectPatterns,
    removePatterns,
    removeAll,
  }
}

export async function applyTrackingParamRules(url, db) {
  if (!db) return url.toString()

  const candidates = domainCandidates(url.hostname)
  const placeholders = candidates.map(() => '?').join(',')

  let rows
  try {
    const result = await db
      .prepare(
        `SELECT domain, path_pattern, param_name, rule_type, is_regex
         FROM adguard_rules WHERE domain IN (${placeholders})`,
      )
      .bind(...candidates)
      .all()
    rows = result.results ?? []
  } catch (error) {
    console.error('AdGuard 规则查询失败:', error)
    return url.toString()
  }

  if (rows.length === 0) return url.toString()

  const {
    protectNames,
    removeNames,
    protectPatterns,
    removePatterns,
    removeAll,
  } = collectRules(rows, url.pathname)

  const kept = new URLSearchParams()
  let changed = false

  for (const [name, value] of url.searchParams) {
    const lowerName = name.toLowerCase()
    const isProtected =
      protectNames.has(lowerName) ||
      protectPatterns.some((regex) => regex.test(name))
    const shouldRemove =
      removeAll ||
      removeNames.has(lowerName) ||
      removePatterns.some((regex) => regex.test(name))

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
