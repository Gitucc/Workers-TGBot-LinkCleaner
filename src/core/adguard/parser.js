const REMOVE_PARAM = 'removeparam'
const DOMAIN_OPTION = 'domain='

// 不带值的 removeparam 表示清空全部参数，这里记作 *。
const REMOVE_ALL = '*'

// 修饰符用逗号分隔，但正则参数里也可能出现逗号，需按 / 的配对状态切分。
function splitModifiers(text) {
  const parts = []
  let current = ''
  let insideRegex = false

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (char === '\\') {
      current += char + (text[index + 1] ?? '')
      index += 1
      continue
    }
    if (char === '/') insideRegex = !insideRegex
    if (char === ',' && !insideRegex) {
      parts.push(current)
      current = ''
      continue
    }
    current += char
  }
  parts.push(current)

  return parts.map((part) => part.trim()).filter(Boolean)
}

// 正则里的 $ 是行尾锚点，不能当作分隔符。
function findModifierStart(line) {
  for (let at = line.indexOf('$'); at !== -1; at = line.indexOf('$', at + 1)) {
    const tokens = splitModifiers(line.slice(at + 1))
    const hasRemoveParam = tokens.some(
      (token) => token === REMOVE_PARAM || token.startsWith(`${REMOVE_PARAM}=`),
    )
    if (hasRemoveParam) return at
  }
  return -1
}

export function compileRuleRegex(value) {
  if (!value.startsWith('/')) return null
  const end = value.lastIndexOf('/')
  if (end <= 0) return null
  try {
    const flags = value.slice(end + 1).replace(/[gy]/g, '')
    // AdGuard 会将量词里的逗号也转义，例如 {6\,}。
    const pattern = value.slice(1, end).replaceAll('\\,', ',')
    return new RegExp(pattern, flags)
  } catch {
    return null
  }
}

function parseTarget(pattern) {
  // 末尾的 ^ 是地址分隔符、$ 是行尾锚点，都不属于路径。
  const withoutAnchor = pattern.replace(/[\^$]+$/, '')

  if (withoutAnchor.startsWith('||')) {
    const rest = withoutAnchor.slice(2)
    const cut = rest.search(/[\^/]/)
    if (cut === -1) return { domain: rest, path: null }
    const domain = rest.slice(0, cut)
    const path = rest.slice(cut).replace(/^\^/, '')
    return { domain, path: path || null }
  }

  if (withoutAnchor.startsWith('/')) {
    return { domain: 'global', path: withoutAnchor }
  }

  const slash = withoutAnchor.indexOf('/')
  if (slash === -1) return { domain: withoutAnchor, path: null }
  return {
    domain: withoutAnchor.slice(0, slash),
    path: withoutAnchor.slice(slash),
  }
}

function buildRule(domain, path, paramName, isRegex, ruleType) {
  return {
    domain: domain.toLowerCase(),
    path_pattern: path,
    param_name: paramName,
    rule_type: ruleType,
    is_regex: isRegex,
  }
}

// 这些形态在运行时永远匹配不上。
function isReachable(rule) {
  if (rule.domain.includes('*') || rule.domain.includes('/')) return false
  if (rule.domain.startsWith('.') || rule.domain.endsWith('.')) return false
  const path = rule.path_pattern
  return !path || !/[?=*^]/.test(path)
}

export function parseRule(line) {
  const trimmed = line.trim()
  if (!trimmed || trimmed.startsWith('!') || trimmed.startsWith('[')) return []

  const modifierStart = findModifierStart(trimmed)
  if (modifierStart === -1) return []

  let pattern = trimmed.slice(0, modifierStart)
  let ruleType = 0
  if (pattern.startsWith('@@')) {
    ruleType = 1
    pattern = pattern.slice(2)
  }

  const tokens = splitModifiers(trimmed.slice(modifierStart + 1))
  let paramPattern = null
  let domainOption = null

  for (const token of tokens) {
    if (token === REMOVE_PARAM) {
      paramPattern = REMOVE_ALL
      continue
    }
    if (token.startsWith(`${REMOVE_PARAM}=`)) {
      paramPattern = token.slice(REMOVE_PARAM.length + 1)
      continue
    }
    if (token.startsWith(DOMAIN_OPTION)) {
      domainOption = token.slice(DOMAIN_OPTION.length)
    }
  }

  if (paramPattern === null) return []

  let paramName = paramPattern
  let isRegex = 0
  if (paramName !== REMOVE_ALL) {
    // ~ 前缀表示"除它之外全删"，原样留在 param_name 里交给运行时解释。
    const body = paramName.startsWith('~') ? paramName.slice(1) : paramName
    if (body.startsWith('/')) {
      if (!compileRuleRegex(body)) return []
      isRegex = 1
    }
  }

  const target = parseTarget(pattern)
  // 形如 click_id=*&uclickhash= 的查询串模式对不上域名，直接跳过。
  if (target.domain.includes('=') || target.domain.startsWith('?')) return []

  const rules = []
  const scope =
    target.domain && target.domain !== 'global' ? target.domain : null

  if (domainOption) {
    const entries = domainOption
      .split('|')
      .map((entry) => entry.trim())
      .filter(Boolean)
    const included = entries.filter((entry) => !entry.startsWith('~'))
    const excluded = entries
      .filter((entry) => entry.startsWith('~'))
      .map((entry) => entry.slice(1))

    if (scope) {
      // 规则已限定主机；domain= 里的排除项另加白名单。
      rules.push(buildRule(scope, target.path, paramName, isRegex, ruleType))
      for (const domain of excluded) {
        rules.push(buildRule(domain, target.path, paramName, isRegex, 1))
      }
    } else if (included.length === 0) {
      // 只有排除项时语义是"全站移除、这些域名除外"，缺了 global 就整条失效。
      rules.push(buildRule('global', target.path, paramName, isRegex, ruleType))
      for (const domain of excluded) {
        rules.push(buildRule(domain, target.path, paramName, isRegex, 1))
      }
    } else {
      for (const domain of included) {
        rules.push(buildRule(domain, target.path, paramName, isRegex, ruleType))
      }
      for (const domain of excluded) {
        rules.push(buildRule(domain, target.path, paramName, isRegex, 1))
      }
    }
  } else {
    rules.push(
      buildRule(
        target.domain || 'global',
        target.path,
        paramName,
        isRegex,
        ruleType,
      ),
    )
  }

  return rules.filter(isReachable)
}

export { REMOVE_ALL }
