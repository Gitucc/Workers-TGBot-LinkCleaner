const API_BASE = 'https://api.telegram.org'

export class TelegramError extends Error {
  constructor(method, status, description, retryAfter) {
    super(`${method} 调用失败 (${status}): ${description ?? '未知错误'}`)
    this.name = 'TelegramError'
    this.method = method
    this.status = status
    this.retryAfter = retryAfter ?? null
  }
}

export function escapeHtml(text) {
  if (!text) return ''
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

async function callApi(method, payload, token) {
  if (!token) throw new TelegramError(method, 0, 'TG_BOT_TOKEN 未配置')

  const response = await fetch(`${API_BASE}/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: payload ? JSON.stringify(payload) : undefined,
  })

  const body = await response.json().catch(() => null)
  if (!response.ok || !body?.ok) {
    throw new TelegramError(
      method,
      response.status,
      body?.description,
      body?.parameters?.retry_after,
    )
  }

  return body.result
}

// format=plain 由本层转义；format=html 由调用方保证已转义。
function renderText(text, format) {
  if (format === 'html') return { text, parse_mode: 'HTML' }
  return { text: escapeHtml(text), parse_mode: 'HTML' }
}

export async function sendMessage(
  token,
  { chatId, text, format = 'plain', replyMarkup, replyToMessageId },
) {
  const payload = { chat_id: chatId, ...renderText(text, format) }
  if (replyToMessageId) {
    payload.reply_parameters = { message_id: replyToMessageId }
  }
  if (replyMarkup) payload.reply_markup = replyMarkup
  return callApi('sendMessage', payload, token)
}

export async function editMessageText(
  token,
  { chatId, messageId, text, format = 'plain', replyMarkup },
) {
  const payload = {
    chat_id: chatId,
    message_id: messageId,
    ...renderText(text, format),
  }
  if (replyMarkup) payload.reply_markup = replyMarkup
  return callApi('editMessageText', payload, token)
}

export async function answerCallbackQuery(token, params) {
  return callApi(
    'answerCallbackQuery',
    {
      callback_query_id: params.callbackQueryId,
      ...(params.text ? { text: params.text } : {}),
      ...(params.showAlert ? { show_alert: true } : {}),
    },
    token,
  )
}

export async function answerInlineQuery(token, params) {
  return callApi(
    'answerInlineQuery',
    {
      inline_query_id: params.inlineQueryId,
      // 结果每次都要实时清理，缓存后用户会看到旧链接。
      cache_time: 0,
      results: params.results,
    },
    token,
  )
}

export async function deriveWebhookSecret(token) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(token),
  )
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

export { callApi }
