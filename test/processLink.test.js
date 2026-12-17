import test from 'node:test'
import assert from 'node:assert/strict'
import { processLink, LinkResolveError } from '../src/core/processLink.js'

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

test('短链 HTTP 错误或缺少跳转目标时报告解析失败', async () => {
  const stub = stubFetch((href) =>
    fakeResponse(Number(new URL(href).pathname.slice(1))),
  )
  try {
    for (const status of [200, 404, 503]) {
      await assert.rejects(
        processLink(`https://xhslink.com/${status}`),
        LinkResolveError,
      )
    }
    await assert.rejects(processLink('https://e.tb.cn/503'), LinkResolveError)
  } finally {
    stub.restore()
  }
})

test('参数和页面提取必须得到有效的 HTTP(S) 地址', async () => {
  for (const value of ['hello', 'javascript:alert(1)', 'https://', '']) {
    const stub = stubFetch(() => new Response(`var url = "${value}"`))
    try {
      await assert.rejects(
        processLink(
          `https://cfe.m.jd.com/?returnurl=${encodeURIComponent(value)}`,
        ),
        LinkResolveError,
      )
      await assert.rejects(processLink('https://e.tb.cn/a'), LinkResolveError)
      assert.equal(stub.calls.length, 1)
    } finally {
      stub.restore()
    }
  }
})

test('有效的页面和参数目标继续套用站点规则', async () => {
  const target = 'https://item.m.jd.com/product/123.html?spm=share'
  const stub = stubFetch((href, { method }) =>
    method === 'GET'
      ? new Response(`var url = "${target}"`)
      : fakeResponse(200),
  )
  try {
    for (const link of [
      'https://e.tb.cn/a',
      `https://cfe.m.jd.com/?returnurl=${encodeURIComponent(target)}`,
    ]) {
      assert.equal(await processLink(link), 'https://item.jd.com/123.html')
    }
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

test('非 http(s) 协议不发请求', async () => {
  const stub = stubFetch(() => fakeResponse(200))
  try {
    assert.equal(
      await processLink('javascript:alert(1)'),
      'javascript:alert(1)',
    )
    assert.equal(stub.calls.length, 0)
  } finally {
    stub.restore()
  }
})

test('param_extract 取不到参数时继续走 AdGuard', async () => {
  const queries = []
  const stub = stubFetch(() => fakeResponse(200))
  const db = {
    prepare(sql) {
      queries.push(sql)
      return {
        bind: () => ({
          all: async () => ({
            results: [
              {
                domain: 'global',
                path_pattern: null,
                param_name: 'utm_source',
                rule_type: 0,
                is_regex: 0,
              },
            ],
          }),
        }),
      }
    },
  }

  try {
    const result = await processLink(
      'https://cfe.m.jd.com/risk?a=1&utm_source=tg',
      db,
    )
    assert.equal(queries.length, 1)
    assert.equal(result, 'https://cfe.m.jd.com/risk?a=1')
  } finally {
    stub.restore()
  }
})

test('重定向指向内网时当作没有跳转', async () => {
  const stub = stubFetch((href, init) =>
    init.method === 'HEAD'
      ? fakeResponse(302, 'http://127.0.0.1/admin')
      : fakeResponse(200),
  )
  try {
    assert.equal(
      await processLink('https://example.com/a'),
      'https://example.com/a',
    )
    assert.equal(stub.calls.length, 1)
  } finally {
    stub.restore()
  }
})
