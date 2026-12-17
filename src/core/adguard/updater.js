import { parseRule } from './parser.js'
import { replaceAllRules } from './store.js'

const FILTER_URL =
  'https://raw.githubusercontent.com/AdguardTeam/FiltersRegistry/master/filters/filter_17_TrackParam/filter.txt'

const MAX_BYTES = 8 * 1024 * 1024

// 上游改版或只返回片段时规则会明显变少，低于阈值就保留旧数据。
const MIN_EXPECTED_RULES = 500

async function readRulesText(response) {
  const declared = Number(response.headers.get('content-length') ?? 0)
  if (declared > MAX_BYTES) {
    throw new Error(`规则库体积异常: ${declared} 字节`)
  }

  const decoder = new TextDecoder()
  let bytes = 0
  let text = ''
  for await (const chunk of response.body ?? []) {
    bytes += chunk.byteLength
    if (bytes > MAX_BYTES) throw new Error(`规则库体积异常: ${bytes} 字节`)
    text += decoder.decode(chunk, { stream: true })
  }
  return text + decoder.decode()
}

export async function updateAdGuardRules(env) {
  const startedAt = Date.now()

  const response = await fetch(FILTER_URL)
  if (!response.ok) {
    throw new Error(`规则库拉取失败: HTTP ${response.status}`)
  }

  const text = await readRulesText(response)
  const rules = text.split('\n').flatMap(parseRule)
  if (rules.length < MIN_EXPECTED_RULES) {
    return {
      status: 'skipped',
      count: rules.length,
      reason: '规则数低于安全阈值，保留现有数据',
    }
  }

  if (!(await replaceAllRules(env.DB, rules))) {
    return {
      status: 'busy',
      count: rules.length,
      reason: '另一次规则更新正在进行，本次跳过',
    }
  }

  return {
    status: 'ok',
    count: rules.length,
    time: (Date.now() - startedAt) / 1000,
  }
}
