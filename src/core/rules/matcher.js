import { rules } from './index.js'

const ruleByHostname = new Map()
const wildcardRules = []

for (const rule of rules) {
  if (rule.hostnames && rule.hostnames.length > 0) {
    for (const hostname of rule.hostnames) {
      ruleByHostname.set(hostname.toLowerCase(), rule)
    }
  } else {
    wildcardRules.push(rule)
  }
}

export function findRule(hostname) {
  const host = hostname.toLowerCase()
  const exact = ruleByHostname.get(host)
  if (exact) return exact

  for (const rule of wildcardRules) {
    for (const pattern of rule.patterns ?? []) {
      if (pattern.test(host)) return rule
    }
  }
  return null
}

export function matchesPath(rule, url) {
  return !rule.pathPattern || rule.pathPattern.test(url.pathname)
}

function keepsParam(rule, keepParams, lowerCaseName) {
  if (rule.type !== 'host_replace' && rule.type !== 'param_clean') return true
  // keepParams 未声明时，host_replace 保留全部参数，param_clean 清空全部参数。
  if (!keepParams) return rule.type === 'host_replace'
  return keepParams.has(lowerCaseName)
}

export function applyRule(url, rule) {
  const next = new URL(url.toString())

  if (rule.type === 'host_replace' && rule.newHost) {
    next.hostname = rule.newHost
  }

  for (const replacement of rule.pathReplace ?? []) {
    if (replacement.match && typeof replacement.replace === 'string') {
      next.pathname = next.pathname.replace(
        replacement.match,
        replacement.replace,
      )
    }
  }

  const keepParams = rule.keepParams
    ? new Set(rule.keepParams.map((name) => name.toLowerCase()))
    : null
  const rename = new Map(
    Object.entries(rule.paramMap ?? {}).map(([from, to]) => [
      from.toLowerCase(),
      to,
    ]),
  )

  const kept = new URLSearchParams()
  for (const [name, value] of new URLSearchParams(next.search)) {
    const effectiveName = rename.get(name.toLowerCase()) ?? name
    if (keepsParam(rule, keepParams, effectiveName.toLowerCase())) {
      kept.append(effectiveName, value)
    }
  }
  next.search = kept.toString()

  return next.toString()
}
