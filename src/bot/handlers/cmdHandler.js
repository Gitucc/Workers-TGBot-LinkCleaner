import { callApi, deriveWebhookSecret } from '../utils/telegram.js'
import { jsonResponse, textResponse } from '../../shared/respond.js'

const WEBHOOK_PATH = '/webhook'

function isAuthorized(request, env) {
  const expected = env.ADMIN_KEY || env.TG_BOT_TOKEN
  if (!expected) return false
  return request.headers.get('X-Admin-Key') === expected
}

export async function handleTGBotCmd(request, pathname, env) {
  if (!isAuthorized(request, env)) {
    return textResponse('Unauthorized\n', 401)
  }

  const token = env.TG_BOT_TOKEN

  if (pathname === '/TGBotCmd/setWebhook') {
    const origin = new URL(request.url).origin
    const result = await callApi(
      'setWebhook',
      {
        url: `${origin}${WEBHOOK_PATH}`,
        secret_token: await deriveWebhookSecret(token),
        allowed_updates: ['message', 'callback_query', 'inline_query'],
      },
      token,
    )
    return jsonResponse(result)
  }

  if (pathname === '/TGBotCmd/getWebhookInfo') {
    const info = await callApi('getWebhookInfo', null, token)
    return jsonResponse(
      JSON.parse(JSON.stringify(info).replaceAll(token, '<TG_BOT_TOKEN>')),
    )
  }

  if (pathname === '/TGBotCmd/getMe') {
    return jsonResponse(await callApi('getMe', null, token))
  }

  return textResponse('Unknown command.\n', 404)
}
