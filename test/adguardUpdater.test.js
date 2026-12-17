import test from 'node:test'
import assert from 'node:assert/strict'
import { updateAdGuardRules } from '../src/core/adguard/updater.js'

test('上游未声明长度时，规则库超过 8 MiB 就停止读取', async (t) => {
  const chunk = new Uint8Array(1024 * 1024).fill(32)
  let cancelled = false
  let sent = 0
  const body = new ReadableStream({
    pull(controller) {
      if (sent++ < 12) controller.enqueue(chunk)
      else controller.close()
    },
    cancel() {
      cancelled = true
    },
  })
  t.mock.method(globalThis, 'fetch', async () => new Response(body))
  await assert.rejects(updateAdGuardRules({}), /规则库体积异常/)
  assert.equal(cancelled, true)
})

test('跨分块的 UTF-8 字符按原文解码，规则数量不足时保留旧数据', async (t) => {
  const bytes = new TextEncoder().encode('$removeparam\u3000\n')
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(bytes.slice(0, -2))
      controller.enqueue(bytes.slice(-2))
      controller.close()
    },
  })
  t.mock.method(globalThis, 'fetch', async () => new Response(body))
  const result = await updateAdGuardRules({})
  assert.equal(result.status, 'skipped')
  assert.equal(result.count, 1)
})
