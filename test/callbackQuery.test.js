import test from 'node:test'
import assert from 'node:assert/strict'
import { handleCallbackQuery } from '../src/bot/handlers/callbackQueryHandler.js'

test('一次恢复或移除同名参数的全部值，保留其他参数的顺序', async (t) => {
  const edits = []
  t.mock.method(globalThis, 'fetch', async (url, { body }) => {
    if (url.endsWith('/editMessageText')) edits.push(JSON.parse(body).text)
    return Response.json({ ok: true })
  })

  const original = 'https://a.com/?z=1&a=2&tag=one&tag=二'
  const message = {
    chat: { id: 1 },
    message_id: 2,
    text: 'https://a.com/?z=1&a=2',
    reply_to_message: {
      text: `${original}请看`,
      entities: [{ type: 'url', offset: 0, length: original.length }],
    },
  }
  const callback = { id: 'cb', data: 'keep:tag', message }
  const env = { TG_BOT_TOKEN: 'test-token' }
  await handleCallbackQuery(callback, env)
  assert.equal(
    edits[0],
    'https://a.com/?z=1&amp;a=2&amp;tag=one&amp;tag=%E4%BA%8C',
  )

  message.text = edits[0].replaceAll('&amp;', '&')
  await handleCallbackQuery(callback, env)
  assert.equal(edits[1], 'https://a.com/?z=1&amp;a=2')
})
