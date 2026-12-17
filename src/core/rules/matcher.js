import { rules } from './index.js'

const ruleByHostname = new Map()

for (const rule of rules) {
  for (const hostname of rule.hostnames ?? []) {
    ruleByHostname.set(hostname.toLowerCase(), rule)
  }
}

export function findRule(hostname) {
  return ruleByHostname.get(hostname.toLowerCase()) ?? null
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

  const before = [...next.searchParams]
  const after = []
  for (const [name, value] of before) {
    const effectiveName = rename.get(name.toLowerCase()) ?? name
    if (keepsParam(rule, keepParams, effectiveName.toLowerCase())) {
      after.push([effectiveName, value])
    }
  }

  // 参数没动就别重写 search，URLSearchParams 会改写编码。
  const same =
    after.length === before.length &&
    after.every(([name, value], index) => {
      const [oldName, oldValue] = before[index]
      return name === oldName && value === oldValue
    })
  if (!same) next.search = new URLSearchParams(after).toString()

  return next.toString()
}
