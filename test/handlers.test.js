import test from 'node:test'
import assert from 'node:assert/strict'
import { handleMessage } from '../src/bot/handlers/messageHandler.js'
import { handleCallbackQuery } from '../src/bot/handlers/callbackQueryHandler.js'
import { handleInlineQuery } from '../src/bot/handlers/inlineQueryHandler.js'
import { TRUNCATED_NOTICE } from '../src/bot/texts.js'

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
    assert.deepEqual(stub.calls[0].reply_parameters, {
      message_id: 9,
      allow_sending_without_reply: true,
    })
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
    assert.deepEqual(stub.calls[0].reply_parameters, {
      message_id: 4,
      allow_sending_without_reply: true,
    })
  } finally {
    stub.restore()
  }
})

test('按 Telegram URL 实体保留中文查询词，排除链接外的文字', async () => {
  const stub = stubFetch()
  const link = 'https://map.baidu.com/?from=share&wd=台北'
  try {
    await handleMessage(
      {
        text: `📍${link}见`,
        entities: [{ type: 'url', offset: 2, length: link.length }],
        chat: { id: 1, type: 'private' },
        message_id: 4,
      },
      env,
    )
    assert.equal(
      stub.calls[0].text.split('\n')[0],
      'https://map.baidu.com/?wd=%E5%8F%B0%E5%8C%97',
    )
  } finally {
    stub.restore()
  }
})

test('到达整批时限时取消慢请求，保留成功结果和未完成的原链接', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const replies = []
  let attempts = 0
  let pendingSignal
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (init.body) {
      replies.push(JSON.parse(init.body))
      return Response.json({ ok: true })
    }
    if (init.method === 'HEAD') return new Response(null)
    attempts++
    pendingSignal = init.signal
    return new Promise((_, reject) => {
      init.signal.addEventListener('abort', () => reject(init.signal.reason))
    })
  })
  const pending = handleMessage(
    {
      text: 'https://x.com/a/status/1 https://3.cn/slow https://example.org/?a=1',
      chat: { id: 1, type: 'private' },
      message_id: 7,
    },
    {
      ...env,
      DB: {
        prepare: () => ({
          bind: () => ({ all: () => new Promise(() => {}) }),
        }),
      },
    },
  )
  await new Promise(setImmediate)
  assert.equal(replies.length, 0)
  t.mock.timers.tick(24_000)
  await pending
  assert.equal(pendingSignal.aborted, true)
  assert.equal(attempts, 1)
  assert.equal(replies.length, 1)
  assert.match(replies[0].text, /https:\/\/fixupx.com\/a\/status\/1/)
  assert.ok(replies[0].text.includes('https://3.cn/slow'))
  assert.ok(replies[0].text.includes('https://example.org/?a=1'))
  assert.match(replies[0].text, /2 条链接没能处理/)
})

test('短链 HTTP 错误和数据库异常均提示失败，日志不含用户链接或异常正文', async (t) => {
  const replies = []
  const log = t.mock.method(console, 'error', () => {})
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (!init.body) return new Response(null, { status: 503 })
    replies.push(JSON.parse(init.body))
    return Response.json({ ok: true })
  })
  const broken = {
    ...env,
    DB: {
      prepare() {
        throw new Error('D1: private-value')
      },
    },
  }
  const query = 'https://example.com/private-path?token=private-value'
  for (const text of [
    'https://3.cn/private-path',
    'https://e.tb.cn/private-path',
    query,
  ]) {
    await handleMessage(
      { text, chat: { id: 1, type: 'private' }, message_id: 1 },
      broken,
    )
    assert.match(replies.at(-1).text, /没能处理/)
    assert.doesNotMatch(replies.at(-1).text, /超时/)
  }
  await handleInlineQuery({ id: 'q', query }, broken)
  const article = replies.at(-1).results[0]
  assert.match(article.title, /没解析出来/)
  assert.ok(article.input_message_content.message_text.includes(query))
  assert.equal(log.mock.callCount(), 4)
  for (const { arguments: args } of log.mock.calls) {
    assert.doesNotMatch(args.join(' '), /private-path|private-value|token=/)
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
    throw new DOMException('连接超时', 'TimeoutError')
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
    assert.deepEqual(calls[0].reply_parameters, {
      message_id: 5,
      allow_sending_without_reply: true,
    })
  } finally {
    globalThis.fetch = original
  }
})

test('dom_extract 请求超时时同样给出超时提示', async () => {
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
    throw new DOMException('连接超时', 'TimeoutError')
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

test('十条超长链接时压到 4000 字符内并提示分开发送', async () => {
  const stub = stubFetch()
  const links = Array.from(
    { length: 10 },
    () => `https://x.com/status/${'a'.repeat(679)}`,
  )
  try {
    await handleMessage(
      {
        text: links.join(' '),
        chat: { id: 1, type: 'private' },
        message_id: 8,
      },
      env,
    )
    const { text } = stub.calls[0]
    assert.ok(text.length <= 4000)
    assert.ok(text.includes(TRUNCATED_NOTICE))
    assert.ok(text.startsWith('https://fixupx.com/status/'))
  } finally {
    stub.restore()
  }
})

test('命令 @ 后缀不是本 bot 时保持沉默', async () => {
  const stub = stubFetch()
  try {
    await handleMessage(
      {
        text: '/start@OtherBot',
        chat: { id: 1, type: 'group' },
        message_id: 1,
      },
      env,
    )
    assert.equal(stub.calls.length, 0)

    await handleMessage(
      {
        text: '/start@OtherBot',
        chat: { id: 1, type: 'private' },
        message_id: 1,
      },
      env,
    )
    assert.equal(stub.calls.length, 0)

    await handleMessage(
      {
        text: '/start@DemoBot',
        chat: { id: 1, type: 'private' },
        message_id: 1,
      },
      env,
    )
    assert.equal(stub.calls.length, 1)
  } finally {
    stub.restore()
  }
})

test('未配置 BOT_NAME 时带 @ 的命令一律不响应', async () => {
  const stub = stubFetch()
  try {
    await handleMessage(
      {
        text: '/start@DemoBot',
        chat: { id: 1, type: 'private' },
        message_id: 1,
      },
      { TG_BOT_TOKEN: 'test-token' },
    )
    assert.equal(stub.calls.length, 0)
  } finally {
    stub.restore()
  }
})
