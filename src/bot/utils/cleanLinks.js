import { processLink } from '../../core/processLink.js'

export const MAX_LINKS = 10
// Webhook 响应后的 30 秒里，留 6 秒给 Telegram 回复。
const CLEAN_TIMEOUT_MS = 24_000

export async function cleanLinks(links, env) {
  const controller = new AbortController()
  // D1 查询不接受 AbortSignal，也要能在截止时返回已完成的结果。
  const deadline = Promise.withResolvers()
  const timer = setTimeout(() => {
    const error = new DOMException('链接处理超时', 'TimeoutError')
    deadline.reject(error)
    controller.abort(error)
  }, CLEAN_TIMEOUT_MS)

  async function cleanOne(raw) {
    try {
      const cleaned = await Promise.race([
        processLink(raw, env.DB, controller.signal),
        deadline.promise,
      ])
      return { raw, cleaned, error: null }
    } catch (error) {
      console.error('链接解析失败:', new URL(raw).hostname, error.name)
      return { raw, cleaned: raw, error }
    }
  }

  try {
    const results = await Promise.all(links.map(cleanOne))
    return { results, failed: results.filter((result) => result.error).length }
  } finally {
    clearTimeout(timer)
  }
}
