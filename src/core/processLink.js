import { findRule, matchesPath, applyRule } from './rules/matcher.js'
import { applyTrackingParamRules } from './trackingFilter.js'
import { isPrivateHost } from './privateHost.js'

const MAX_DEPTH = 3
const MAX_REDIRECT_HOPS = 5
const REQUEST_TIMEOUT_MS = 8000
const MAX_HTML_BYTES = 128 * 1024
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308])

export class LinkResolveError extends Error {
  constructor(hostname) {
    super(`短链解析失败: ${hostname}`)
    this.name = 'LinkResolveError'
  }
}

const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15 (Bot; +https://github.com/TGBot-LinkCleaner)'

async function fetchWithTimeout(target, init) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    return await fetch(target, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

async function fetchManual(target, method) {
  return fetchWithTimeout(target, {
    method,
    redirect: 'manual',
    headers: { 'User-Agent': USER_AGENT },
  }).catch(() => null)
}

// 只有"必须拿到结果"的解析才重试。冷启动首个出站连接要现建 DNS 与 TLS，偶发超时。
async function fetchResolving(target, method) {
  const first = await fetchManual(target, method)
  return first ?? fetchManual(target, method)
}

function nextHop(response, base) {
  if (!REDIRECT_STATUSES.has(response.status)) return null
  const location = response.headers.get('location')
  if (!location) return null

  let target
  try {
    target = new URL(location, base)
  } catch {
    return null
  }
  if (isPrivateHost(target.hostname)) return null
  return target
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
    // 流中断时按已读到的部分继续匹配
  } finally {
    await reader.cancel().catch(() => {})
  }

  return text + decoder.decode()
}

// 重定向逐跳跟随，每跳都查一次内网地址，防止公网链接把请求带进私有网段。
async function loadPage(startUrl) {
  let current = startUrl

  for (let hop = 0; hop < MAX_REDIRECT_HOPS; hop += 1) {
    const response = await fetchResolving(current, 'GET')
    if (!response) return null

    const next = nextHop(response, current)
    if (!next) {
      return {
        html: await readLimitedHtml(response),
        finalUrl: current.toString(),
      }
    }
    current = next
  }

  return null
}

async function extractFromPage(url, rule, db, depth) {
  const page = await loadPage(url)
  if (!page) throw new LinkResolveError(url.hostname)

  if (!rule.selector) {
    return page.finalUrl === url.toString()
      ? url.toString()
      : processLink(page.finalUrl, db, depth + 1)
  }

  const match = page.html.match(rule.selector)
  if (!match || !match[1]) return url.toString()
  return processLink(match[1], db, depth + 1)
}

// 短链服务要 GET 才肯给真实跳转，HEAD 通常只返回首页或直接 404。
async function followShortLink(url, db, depth) {
  const response = await fetchResolving(url, 'GET')
  if (!response) {
    console.warn(`短链请求失败: ${url.hostname}`)
    throw new LinkResolveError(url.hostname)
  }

  const next = nextHop(response, url)
  if (!next) {
    console.warn(`短链未返回跳转: ${url.hostname} HTTP ${response.status}`)
    return null
  }

  return processLink(next.toString(), db, depth + 1)
}

async function followRedirectOnce(url, db, depth) {
  const response = await fetchManual(url, 'HEAD')
  if (!response) return null

  const next = nextHop(response, url)
  if (!next) return null

  return processLink(next.toString(), db, depth + 1)
}

export async function processLink(link, db = null, depth = 0) {
  if (depth > MAX_DEPTH) return link

  let url
  try {
    url = new URL(link)
  } catch {
    return link
  }

  if (isPrivateHost(url.hostname)) return link

  const rule = findRule(url.hostname)
  let ruleApplied = false
  if (rule && matchesPath(rule, url)) {
    if (rule.type === 'no_op') return link
    if (rule.type === 'dom_extract') {
      return extractFromPage(url, rule, db, depth)
    }
    if (rule.type === 'get_redirect') {
      const followed = await followShortLink(url, db, depth)
      return followed ?? url.toString()
    }
    if (rule.type === 'param_extract' && rule.paramName) {
      const extracted = url.searchParams.get(rule.paramName)
      if (extracted) return processLink(extracted, db, depth + 1)
    }
    url = new URL(applyRule(url, rule))
    ruleApplied = true
  }

  // 站点规则的 keepParams 已经定死了参数，规则库再删只会破坏这条白名单。
  if (!ruleApplied && db && url.search) {
    url = new URL(await applyTrackingParamRules(url, db))
  }

  const followed = await followRedirectOnce(url, db, depth)
  return followed ?? url.toString()
}
