import { handleMessage } from './src/bot/handlers/messageHandler.js'
import { handleCallbackQuery } from './src/bot/handlers/callbackQueryHandler.js'
import { handleInlineQuery } from './src/bot/handlers/inlineQueryHandler.js'

export async function dispatchUpdate(update, env) {
  if (update.message) return handleMessage(update.message, env)
  if (update.callback_query)
    return handleCallbackQuery(update.callback_query, env)
  if (update.inline_query) return handleInlineQuery(update.inline_query, env)
}
