import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../index.js'
import { deriveWebhookSecret } from '../src/bot/utils/telegram.js'

const env = { TG_BOT_TOKEN: 'test-token', ADMIN_KEY: 'admin-key' }

function makeCtx() {
  const pending = []
  return { pending, waitUntil: (promise) => pending.push(promise) }
}

test('webhook 缺少 secret 头时拒绝', async () => {
  const response = await worker.fetch(
    new Request('https://x.dev/webhook', { method: 'POST', body: '{}' }),
    env,
    makeCtx(),
  )
  assert.equal(response.status, 401)
})

test('webhook secret 不正确时拒绝', async () => {
  const response = await worker.fetch(
    new Request('https://x.dev/webhook', {
      method: 'POST',
      body: '{}',
      headers: { 'X-Telegram-Bot-Api-Secret-Token': 'wrong' },
    }),
    env,
    makeCtx(),
  )
  assert.equal(response.status, 401)
})

test('webhook secret 正确时立即返回 200', async () => {
  const ctx = makeCtx()
  const response = await worker.fetch(
    new Request('https://x.dev/webhook', {
      method: 'POST',
      body: JSON.stringify({ update_id: 1 }),
      headers: {
        'X-Telegram-Bot-Api-Secret-Token': await deriveWebhookSecret(
          env.TG_BOT_TOKEN,
        ),
      },
    }),
    env,
    ctx,
  )
  assert.equal(response.status, 200)
  assert.equal(ctx.pending.length, 1)
  await Promise.all(ctx.pending)
})

test('旧的 token 路径不再作为 webhook 入口', async () => {
  const response = await worker.fetch(
    new Request(`https://x.dev/${env.TG_BOT_TOKEN}`, {
      method: 'POST',
      body: '{}',
    }),
    env,
    makeCtx(),
  )
  assert.equal(response.status, 404)
})

test('规则更新要求管理密钥', async () => {
  const response = await worker.fetch(
    new Request('https://x.dev/update-rules', { method: 'POST' }),
    env,
    makeCtx(),
  )
  assert.equal(response.status, 401)
})

test('管理端点要求管理密钥', async () => {
  const response = await worker.fetch(
    new Request('https://x.dev/TGBotCmd/setWebhook'),
    env,
    makeCtx(),
  )
  assert.equal(response.status, 401)
})

test('状态检查端点可用', async () => {
  const response = await worker.fetch(
    new Request('https://x.dev/state'),
    env,
    makeCtx(),
  )
  assert.equal(response.status, 200)
})

test('未知路径返回 404', async () => {
  const response = await worker.fetch(
    new Request('https://x.dev/nope'),
    env,
    makeCtx(),
  )
  assert.equal(response.status, 404)
})
