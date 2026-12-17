import test from 'node:test'
import assert from 'node:assert/strict'
import {
  sendMessage,
  editMessageText,
  answerInlineQuery,
  escapeHtml,
  TelegramError,
} from '../src/bot/utils/telegram.js'

function stubTelegram(response = { ok: true, result: { message_id: 7 } }) {
  const calls = []
  const original = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    calls.push({ url, payload: init.body ? JSON.parse(init.body) : null })
    return {
      ok: response.ok ?? true,
      status: response.status ?? 200,
      json: async () => response,
    }
  }
  return { calls, restore: () => (globalThis.fetch = original) }
}

test('sendMessage 用 reply_parameters 表达回复关系', async () => {
  const stub = stubTelegram()
  try {
    await sendMessage('t', { chatId: 1, text: 'hi', replyToMessageId: 5 })
    const { payload } = stub.calls[0]
    assert.deepEqual(payload.reply_parameters, {
      message_id: 5,
      allow_sending_without_reply: true,
    })
    assert.equal('reply_to_message_id' in payload, false)
  } finally {
    stub.restore()
  }
})

test('sendMessage 无回复目标时不带 reply_parameters', async () => {
  const stub = stubTelegram()
  try {
    await sendMessage('t', { chatId: 1, text: 'hi' })
    assert.equal('reply_parameters' in stub.calls[0].payload, false)
  } finally {
    stub.restore()
  }
})

test('sendMessage 默认转义文本并走 HTML', async () => {
  const stub = stubTelegram()
  try {
    await sendMessage('t', { chatId: 1, text: '<b>&' })
    const { payload } = stub.calls[0]
    assert.equal(payload.text, '&lt;b&gt;&amp;')
    assert.equal(payload.parse_mode, 'HTML')
  } finally {
    stub.restore()
  }
})

test('format 为 html 时不再转义', async () => {
  const stub = stubTelegram()
  try {
    await sendMessage('t', { chatId: 1, text: '<b>x</b>', format: 'html' })
    assert.equal(stub.calls[0].payload.text, '<b>x</b>')
  } finally {
    stub.restore()
  }
})

test('editMessageText 不再发送 disable_web_page_preview', async () => {
  const stub = stubTelegram()
  try {
    await editMessageText('t', { chatId: 1, messageId: 2, text: 'x' })
    assert.equal('disable_web_page_preview' in stub.calls[0].payload, false)
  } finally {
    stub.restore()
  }
})

test('answerInlineQuery 透传结果', async () => {
  const stub = stubTelegram()
  try {
    await answerInlineQuery('t', {
      inlineQueryId: 'q',
      results: [{ type: 'article' }],
    })
    assert.deepEqual(stub.calls[0].payload.results, [{ type: 'article' }])
    assert.equal(stub.calls[0].payload.cache_time, 0)
  } finally {
    stub.restore()
  }
})

test('接口报错时抛出 TelegramError 并保留状态码', async () => {
  const stub = stubTelegram({
    ok: false,
    status: 429,
    description: 'Too Many Requests',
  })
  try {
    await assert.rejects(
      () => sendMessage('t', { chatId: 1, text: 'x' }),
      (error) => {
        assert.ok(error instanceof TelegramError)
        assert.equal(error.status, 429)
        assert.equal(error.method, 'sendMessage')
        return true
      },
    )
  } finally {
    stub.restore()
  }
})

test('缺少 token 时立即报错', async () => {
  await assert.rejects(() => sendMessage(null, { chatId: 1, text: 'x' }))
})

test('escapeHtml 覆盖五个字符', () => {
  assert.equal(escapeHtml(`<&>"'`), '&lt;&amp;&gt;&quot;&#039;')
})
