import { parseRule } from './parser.js'
import { replaceAllRules } from './store.js'

const FILTER_URL =
  'https://raw.githubusercontent.com/AdguardTeam/FiltersRegistry/master/filters/filter_17_TrackParam/filter.txt'

const MAX_BYTES = 8 * 1024 * 1024

// 上游改版或只返回片段时规则会明显变少，低于阈值就保留旧数据。
const MIN_EXPECTED_RULES = 500

export async function updateAdGuardRules(env) {
  const startedAt = Date.now()

  const response = await fetch(FILTER_URL)
  if (!response.ok) {
    throw new Error(`规则库拉取失败: HTTP ${response.status}`)
  }

  const text = await response.text()
  if (text.length > MAX_BYTES) {
    throw new Error(`规则库体积异常: ${text.length} 字节`)
  }

  const rules = text.split('\n').flatMap(parseRule)
  if (rules.length < MIN_EXPECTED_RULES) {
    return {
      status: 'skipped',
      count: rules.length,
      reason: '规则数低于安全阈值，保留现有数据',
    }
  }

  await replaceAllRules(env.DB, rules)
  return {
    status: 'ok',
    count: rules.length,
    time: (Date.now() - startedAt) / 1000,
  }
}
