import test from 'node:test'
import assert from 'node:assert/strict'
import { initializeRules } from '../scripts/initialize-rules.js'

const url = 'https://worker.example'

test('部署后用管理密钥触发规则更新，并确认实际写入', async (t) => {
  t.mock.method(globalThis, 'fetch', async (target, options) => {
    assert.equal(target.href, url + '/update-rules')
    assert.equal(options.method, 'POST')
    assert.equal(options.headers['X-Admin-Key'], 'key')
    return Response.json({ status: 'ok', count: 501 })
  })
  assert.equal(await initializeRules(url, 'key'), 501)
})

test('规则初始化遇到 HTTP 错误或未完成更新时中断部署检查', async (t) => {
  await assert.rejects(initializeRules('', 'key'), /DEPLOY_URL/)
  const request = t.mock.method(globalThis, 'fetch', async () => {
    return new Response(null, { status: 500 })
  })
  await assert.rejects(initializeRules(url, 'key'), /HTTP 500/)
  for (const status of ['busy', 'skipped']) {
    request.mock.mockImplementation(() => Response.json({ status }))
    await assert.rejects(initializeRules(url, 'key'), new RegExp(status))
  }
})
