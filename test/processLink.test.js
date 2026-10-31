import test from 'node:test'
import assert from 'node:assert/strict'
import { processLink } from '../src/core/processLink.js'

function fakeResponse(status, location = null) {
  return {
    ok: status < 400,
    status,
    headers: {
      get: (name) => (name.toLowerCase() === 'location' ? location : null),
    },
    body: null,
  }
}

function stubFetch(handler) {
  const calls = []
  const original = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    const href = String(url)
    calls.push({ href, method: init.method })
    return handler(href, init)
  }
  return { calls, restore: () => (globalThis.fetch = original) }
}

test('get_redirect 规则用 GET，才能拿到真实跳转而不是兜底首页', async () => {
  const stub = stubFetch((href, init) => {
    if (href.startsWith('https://3.cn/')) {
      return init.method === 'GET'
        ? fakeResponse(
            302,
            'https://item.m.jd.com/product/100239786932.html?x=1',
          )
        : fakeResponse(302, 'http://www.jd.com')
    }
    return fakeResponse(200)
  })

  try {
    const result = await processLink('https://3.cn/35Z-mbuW?jkl=@ADMl79Pibr@')
    assert.equal(stub.calls[0].method, 'GET')
    assert.equal(result, 'https://item.jd.com/100239786932.html')
  } finally {
    stub.restore()
  }
})

test('get_redirect 拿不到跳转时返回原链接', async () => {
  const stub = stubFetch(() => fakeResponse(404))
  try {
    assert.equal(
      await processLink('http://xhslink.com/o/abc'),
      'http://xhslink.com/o/abc',
    )
  } finally {
    stub.restore()
  }
})

test('普通链接仍然用 HEAD 探测', async () => {
  const stub = stubFetch(() => fakeResponse(200))
  try {
    await processLink('https://example.com/a')
    assert.equal(stub.calls[0].method, 'HEAD')
  } finally {
    stub.restore()
  }
})

test('内网地址直接返回，不发起请求', async () => {
  const stub = stubFetch(() => fakeResponse(200))
  try {
    assert.equal(await processLink('http://127.0.0.1/a'), 'http://127.0.0.1/a')
    assert.equal(stub.calls.length, 0)
  } finally {
    stub.restore()
  }
})

test('短链请求首次失败会重试一次', async () => {
  let attempts = 0
  const stub = stubFetch((href, init) => {
    attempts += 1
    if (attempts === 1) throw new Error('首连超时')
    return init.method === 'GET'
      ? fakeResponse(302, 'https://item.m.jd.com/product/100239786932.html')
      : fakeResponse(200)
  })

  try {
    const result = await processLink('https://3.cn/35Z-mbuW')
    const shortLinkCalls = stub.calls.filter((call) =>
      call.href.startsWith('https://3.cn/'),
    )
    assert.equal(shortLinkCalls.length, 2)
    assert.equal(result, 'https://item.jd.com/100239786932.html')
  } finally {
    stub.restore()
  }
})

function countingDb(queries) {
  return {
    prepare(sql) {
      queries.push(sql)
      return { bind: () => ({ all: async () => ({ results: [] }) }) }
    },
  }
}

test('没有查询参数时不查 D1', async () => {
  const queries = []
  const stub = stubFetch(() => fakeResponse(200))
  try {
    await processLink('https://example.com/a', countingDb(queries))
    assert.equal(queries.length, 0)
  } finally {
    stub.restore()
  }
})

test('有查询参数时仍然查 D1', async () => {
  const queries = []
  const stub = stubFetch(() => fakeResponse(200))
  try {
    await processLink('https://example.com/a?utm_source=x', countingDb(queries))
    assert.equal(queries.length, 1)
  } finally {
    stub.restore()
  }
})

test('规则已清空参数时不查 D1', async () => {
  const queries = []
  const stub = stubFetch(() => fakeResponse(200))
  try {
    const result = await processLink(
      'https://x.com/a/status/1?s=20',
      countingDb(queries),
    )
    assert.equal(result, 'https://fixupx.com/a/status/1')
    assert.equal(queries.length, 0)
  } finally {
    stub.restore()
  }
})

test('规则命中后不再查 D1', async () => {
  const queries = []
  const stub = stubFetch(() => fakeResponse(200))
  try {
    const result = await processLink(
      'https://item.taobao.com/item.htm?id=1&spm=x',
      countingDb(queries),
    )
    assert.equal(result, 'https://item.taobao.com/item.htm?id=1')
    assert.equal(queries.length, 0)
  } finally {
    stub.restore()
  }
})

test('短链请求彻底失败时抛出 LinkResolveError', async () => {
  const stub = stubFetch(() => {
    throw new Error('连接超时')
  })
  try {
    await assert.rejects(
      () => processLink('https://3.cn/35Z-mbuW'),
      (error) => error.name === 'LinkResolveError',
    )
  } finally {
    stub.restore()
  }
})
