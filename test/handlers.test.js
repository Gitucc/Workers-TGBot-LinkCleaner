import test from 'node:test'
import assert from 'node:assert/strict'
import { handleMessage } from '../src/bot/handlers/messageHandler.js'
import { handleCallbackQuery } from '../src/bot/handlers/callbackQueryHandler.js'
import { handleInlineQuery } from '../src/bot/handlers/inlineQueryHandler.js'

function stubFetch() {
  const calls = []
  const original = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    if (init?.body) calls.push(JSON.parse(init.body))
    return {
      ok: true,
      status: 200,
      headers: { get: () => null },
      json: async () => ({ ok: true, result: {} }),
      text: async () => '',
      body: null,
    }
  }
  return { calls, restore: () => (globalThis.fetch = original) }
}

const env = { TG_BOT_TOKEN: 'test-token', BOT_NAME: 'DemoBot' }
const ctx = {}

test('超过上限的链接直接拒绝且不发起请求', async () => {
  const stub = stubFetch()
  try {
    const links = Array.from({ length: 11 }, (_, i) => `https://a${i}.com/x`)
    await handleMessage(
      {
        text: links.join(' '),
        chat: { id: 1, type: 'private' },
        message_id: 9,
      },
      env,
    )
    assert.equal(stub.calls.length, 1)
    assert.match(stub.calls[0].text, /最多只能处理 10 条链接/)
    assert.deepEqual(stub.calls[0].reply_parameters, { message_id: 9 })
  } finally {
    stub.restore()
  }
})

test('单条链接清理后回发并带上回复关系', async () => {
  const stub = stubFetch()
  try {
    await handleMessage(
      {
        text: 'https://x.com/a/status/1?s=20',
        chat: { id: 1, type: 'private' },
        message_id: 4,
      },
      env,
    )
    assert.equal(stub.calls.length, 1)
    assert.equal(stub.calls[0].text, 'https://fixupx.com/a/status/1')
    assert.deepEqual(stub.calls[0].reply_parameters, { message_id: 4 })
  } finally {
    stub.restore()
  }
})

test('未知命令只在私聊回话', async () => {
  const stub = stubFetch()
  try {
    await handleMessage(
      { text: '/nope', chat: { id: 1, type: 'group' }, message_id: 1 },
      env,
    )
    assert.equal(stub.calls.length, 0)

    await handleMessage(
      { text: '/nope', chat: { id: 1, type: 'private' }, message_id: 1 },
      env,
    )
    assert.equal(stub.calls.length, 1)
  } finally {
    stub.restore()
  }
})

test('回调缺少 message 时回告警而非抛错', async () => {
  const stub = stubFetch()
  try {
    await handleCallbackQuery({ id: 'cb', data: 'keep:spm' }, env)
    assert.equal(stub.calls.length, 1)
    assert.equal(stub.calls[0].show_alert, true)
  } finally {
    stub.restore()
  }
})

test('回调先应答再编辑', async () => {
  const stub = stubFetch()
  try {
    await handleCallbackQuery(
      {
        id: 'cb',
        data: 'keep:spm',
        message: {
          text: 'https://x.com/a?spm=1',
          chat: { id: 1 },
          message_id: 2,
          reply_to_message: { text: 'https://x.com/a?spm=1&keep=2' },
        },
      },
      env,
    )
    assert.equal(stub.calls[0].callback_query_id, 'cb')
    assert.equal('text' in stub.calls[0], false)
    assert.equal(stub.calls[1].message_id, 2)
    assert.equal(stub.calls[1].text, 'https://x.com/a')
  } finally {
    stub.restore()
  }
})

test('内联结果使用 thumbnail_url 而非 thumb_url', async () => {
  const stub = stubFetch()
  try {
    await handleInlineQuery({ id: 'q', query: 'https://x.com/a/status/1' }, env)
    const [article] = stub.calls[0].results
    assert.equal('thumb_url' in article, false)
    assert.ok(article.thumbnail_url)
    assert.equal(article.type, 'article')
    assert.ok(article.id.length <= 64)
  } finally {
    stub.restore()
  }
})

test('内联无链接时给出引导文案', async () => {
  const stub = stubFetch()
  try {
    await handleInlineQuery({ id: 'q', query: '' }, env)
    assert.match(
      stub.calls[0].results[0].input_message_content.message_text,
      /DemoBot/,
    )
  } finally {
    stub.restore()
  }
})

test('内联重复链接各自替换', async () => {
  const stub = stubFetch()
  try {
    await handleInlineQuery(
      {
        id: 'q',
        query: 'https://x.com/a/status/1 和 https://x.com/a/status/1',
      },
      env,
    )
    const text = stub.calls[0].results[0].input_message_content.message_text
    assert.equal(
      text,
      'https://fixupx.com/a/status/1 和 https://fixupx.com/a/status/1',
    )
  } finally {
    stub.restore()
  }
})

test('参数名超过 64 字节时提示用户，且不为它出按钮', async () => {
  const stub = stubFetch()
  const longParam = 'x'.repeat(70)
  try {
    await handleMessage(
      {
        text: `https://www.bilibili.com/video/BV1x?p=2&${longParam}=1`,
        chat: { id: 1, type: 'private' },
        message_id: 3,
      },
      env,
    )

    const payload = stub.calls[0]
    assert.ok(
      payload.text.startsWith('https://www.bilibili.com/video/BV1x?p=2'),
    )
    assert.match(payload.text, /超过 64 字节/)
    assert.ok(payload.text.includes(longParam))

    const buttons = payload.reply_markup.inline_keyboard.flat()
    assert.deepEqual(
      buttons.map((button) => button.text),
      ['p'],
    )
  } finally {
    stub.restore()
  }
})

test('短链解析超时时明确告知用户', async () => {
  const calls = []
  const original = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('api.telegram.org')) {
      if (init?.body) calls.push(JSON.parse(init.body))
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: async () => ({ ok: true, result: {} }),
      }
    }
    throw new Error('连接超时')
  }

  try {
    await handleMessage(
      {
        text: 'https://3.cn/35Z-mbuW?jkl=@ADMl79Pibr@',
        chat: { id: 1, type: 'private' },
        message_id: 5,
      },
      env,
    )
    assert.equal(calls.length, 1)
    assert.match(calls[0].text, /短链解析超时/)
    assert.deepEqual(calls[0].reply_parameters, { message_id: 5 })
  } finally {
    globalThis.fetch = original
  }
})

test('dom_extract 解析失败时同样给出超时提示', async () => {
  const calls = []
  const original = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('api.telegram.org')) {
      if (init?.body) calls.push(JSON.parse(init.body))
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: async () => ({ ok: true, result: {} }),
      }
    }
    throw new Error('连接超时')
  }

  try {
    await handleMessage(
      {
        text: 'https://e.tb.cn/h.SQ3lj1My5camvdq',
        chat: { id: 1, type: 'private' },
        message_id: 6,
      },
      env,
    )
    assert.match(calls[0].text, /短链解析超时/)
  } finally {
    globalThis.fetch = original
  }
})

test('非解析类异常给出通用提示，不冒充超时', async () => {
  const calls = []
  const original = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    if (init?.body) calls.push(JSON.parse(init.body))
    return {
      ok: true,
      status: 200,
      headers: { get: () => null },
      json: async () => ({ ok: true, result: {} }),
    }
  }
  const brokenEnv = {
    TG_BOT_TOKEN: 'test-token',
    get DB() {
      throw new TypeError('D1 绑定异常')
    },
  }

  try {
    await handleMessage(
      {
        text: 'https://example.com/a',
        chat: { id: 1, type: 'private' },
        message_id: 7,
      },
      brokenEnv,
    )
    assert.match(calls[0].text, /没能处理/)
    assert.doesNotMatch(calls[0].text, /超时/)
  } finally {
    globalThis.fetch = original
  }
})

test('内联解析失败时在结果里说明，而不是当作无需处理', async () => {
  const calls = []
  const original = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('api.telegram.org')) {
      if (init?.body) calls.push(JSON.parse(init.body))
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: async () => ({ ok: true, result: {} }),
      }
    }
    throw new Error('连接超时')
  }

  try {
    await handleInlineQuery({ id: 'q', query: 'https://3.cn/35Z-mbuW' }, env)
    const [article] = calls[0].results
    assert.match(article.title, /没解析出来/)
    assert.match(article.input_message_content.message_text, /没能处理/)
    assert.ok(article.input_message_content.message_text.includes('3.cn'))
    assert.equal('thumb_url' in article, false)
  } finally {
    globalThis.fetch = original
  }
})

test('内联部分失败时保留成功的清理结果', async () => {
  const calls = []
  const original = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    const href = String(url)
    if (href.includes('api.telegram.org')) {
      if (init?.body) calls.push(JSON.parse(init.body))
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: async () => ({ ok: true, result: {} }),
      }
    }
    if (href.startsWith('https://3.cn/')) throw new Error('连接超时')
    return { ok: true, status: 200, headers: { get: () => null } }
  }

  try {
    await handleInlineQuery(
      { id: 'q', query: 'https://x.com/a/status/1 和 https://3.cn/abc' },
      env,
    )
    const text = calls[0].results[0].input_message_content.message_text
    assert.ok(text.includes('https://fixupx.com/a/status/1'))
    assert.ok(text.includes('https://3.cn/abc'))
    assert.match(text, /没能处理/)
  } finally {
    globalThis.fetch = original
  }
})
