import { dispatchUpdate } from './handleTGBotUpdate.js'
import { handleTGBotCmd } from './src/bot/handlers/cmdHandler.js'
import { deriveWebhookSecret } from './src/bot/utils/telegram.js'
import { updateAdGuardRules } from './src/core/adguard/updater.js'
import { jsonResponse, textResponse } from './src/shared/respond.js'
import { isAuthorized, unauthorized } from './src/shared/auth.js'

const WEBHOOK_PATH = '/webhook'

async function handleRuleUpdate(request, env) {
  if (!isAuthorized(request, env.RULE_UPDATE_KEY)) return unauthorized()

  try {
    return jsonResponse(await updateAdGuardRules(env))
  } catch (error) {
    console.error('规则更新失败:', error)
    return jsonResponse({ status: 'error', message: error.message }, 500)
  }
}

// 非 2xx 会被 Telegram 重投，所以先回 200 再处理。
async function handleWebhook(request, env, ctx) {
  if (!env.TG_BOT_TOKEN) return unauthorized()

  const expected = await deriveWebhookSecret(env.TG_BOT_TOKEN)
  if (request.headers.get('X-Telegram-Bot-Api-Secret-Token') !== expected) {
    return unauthorized()
  }

  const update = await request.json().catch(() => null)
  if (update) {
    ctx.waitUntil(
      dispatchUpdate(update, env).catch((error) =>
        console.error('更新处理失败:', error),
      ),
    )
  }
  return jsonResponse({})
}

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url)

    if (request.method === 'POST' && pathname === '/update-rules') {
      return handleRuleUpdate(request, env)
    }

    if (request.method === 'POST' && pathname === WEBHOOK_PATH) {
      return handleWebhook(request, env, ctx)
    }

    if (
      request.method === 'GET' &&
      (pathname === '/TGBotCmd' || pathname.startsWith('/TGBotCmd/'))
    ) {
      return handleTGBotCmd(request, pathname, env)
    }

    if (request.method === 'GET' && pathname === '/state') {
      return textResponse("I'm alive.\n")
    }

    return textResponse('Error: Invalid Endpoint.\n', 404)
  },

  async scheduled(controller, env, ctx) {
    ctx.waitUntil(
      updateAdGuardRules(env).catch((error) =>
        console.error('定时规则更新失败:', error),
      ),
    )
  },
}
