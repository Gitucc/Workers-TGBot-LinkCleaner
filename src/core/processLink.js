import { findRule, matchesPath, applyRule } from './rules/matcher.js'
import { applyTrackingParamRules } from './trackingFilter.js'
import { isPrivateHost } from './privateHost.js'

const MAX_DEPTH = 4
const MAX_REDIRECT_HOPS = 5
const REQUEST_TIMEOUT_MS = 8000
const MAX_HTML_BYTES = 128 * 1024
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308])

export class LinkResolveError extends Error {
  constructor(hostname, cause) {
    super(`短链解析失败: ${hostname}`, { cause })
    this.name = 'LinkResolveError'
  }
}

const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15 (Bot; +https://github.com/TGBot-LinkCleaner)'

function fetchManual(target, method, signal) {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  return fetch(target, {
    method,
    redirect: 'manual',
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    headers: { 'User-Agent': USER_AGENT },
  })
}

// 只有必须拿到结果的解析才重试一次：冷启动首连偶发超时。
async function fetchResolving(target, signal) {
  let response = await fetchManual(target, 'GET', signal).catch(() => null)
  if (!response) {
    signal?.throwIfAborted()
    try {
      response = await fetchManual(target, 'GET', signal)
    } catch (error) {
      throw new LinkResolveError(target.hostname, error)
    }
  }
  if (response.status >= 400) {
    await response.body?.cancel()
    throw new LinkResolveError(target.hostname)
  }
  return response
}

function parseTarget(value, base) {
  if (!value) return null
  const target = URL.parse(value, base)
  if (!target) return null
  if (target.protocol !== 'http:' && target.protocol !== 'https:') return null
  if (isPrivateHost(target.hostname)) return null
  return target
}

function nextHop(response, base) {
  if (!REDIRECT_STATUSES.has(response.status)) return null
  return parseTarget(response.headers.get('location'), base)
}

async function readLimitedHtml(response) {
  if (!response.body) return ''
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let text = ''
  let bytes = 0

  try {
    while (bytes < MAX_HTML_BYTES) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.length
      text += decoder.decode(value, { stream: true })
    }
  } catch {
    // 流断了也拿半页去匹配，比整条放弃强
  } finally {
    await reader.cancel().catch(() => {})
  }

  return text + decoder.decode()
}

// 每跳都挡一次内网地址，防止公网链接把请求带进私有网段。
async function loadPage(startUrl, signal) {
  let current = startUrl

  for (let hop = 0; hop < MAX_REDIRECT_HOPS; hop += 1) {
    const response = await fetchResolving(current, signal)

    const next = nextHop(response, current)
    if (!next) return readLimitedHtml(response)
    await response.body?.cancel().catch(() => {})
    current = next
  }

  return null
}

export async function processLink(link, db = null, signal) {
  let url = parseTarget(link)
  if (!url) return link

  for (let depth = 0; depth < MAX_DEPTH; depth++) {
    const rule = findRule(url.hostname)
    const type = rule && matchesPath(rule, url) ? rule.type : null
    if (type === 'no_op') return link

    let next
    if (type === 'dom_extract') {
      const html = await loadPage(url, signal)
      next = parseTarget(html?.match(rule.selector)?.[1])
    } else if (
      type === 'param_extract' &&
      url.searchParams.has(rule.paramName)
    ) {
      next = parseTarget(url.searchParams.get(rule.paramName))
    } else if (type === 'get_redirect') {
      // 有的短链服务只在 GET 上给真实跳转，HEAD 只返回首页或 404。
      const response = await fetchResolving(url, signal)
      await response.body?.cancel()
      next = nextHop(response, url)
    } else {
      if (type === 'host_replace' || type === 'param_clean') {
        url = new URL(applyRule(url, rule))
      } else if (db && url.search) {
        url = new URL(await applyTrackingParamRules(url, db))
      }
      signal?.throwIfAborted()
      const response = await fetchManual(url, 'HEAD', signal).catch(() => null)
      next = response && nextHop(response, url)
      if (!next) return url.href
    }

    if (!next) throw new LinkResolveError(url.hostname)
    url = next
    link = url.href
  }
  return link
}
