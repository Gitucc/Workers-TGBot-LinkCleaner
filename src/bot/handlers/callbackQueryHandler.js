import { extractLinks } from '../../shared/links.js'
import { answerCallbackQuery, editMessageText } from '../utils/telegram.js'
import { CALLBACK_PREFIX } from '../utils/keyboard.js'
import * as t from '../texts.js'

async function alert(token, callbackQuery, message) {
  await answerCallbackQuery(token, {
    callbackQueryId: callbackQuery.id,
    text: message,
    showAlert: true,
  })
}

function toggleParam(currentUrl, originalUrl, param) {
  const next = new URL(currentUrl)
  const params = next.searchParams

  if (params.has(param)) {
    params.delete(param)
  } else {
    for (const value of new URL(originalUrl).searchParams.getAll(param)) {
      params.append(param, value)
    }
  }

  return next.toString()
}

export async function handleCallbackQuery(callbackQuery, env) {
  const token = env.TG_BOT_TOKEN

  try {
    const data = callbackQuery.data
    if (!data || !data.startsWith(CALLBACK_PREFIX)) {
      await answerCallbackQuery(token, { callbackQueryId: callbackQuery.id })
      return
    }

    const message = callbackQuery.message
    if (!message || !message.text) {
      await alert(token, callbackQuery, t.CALLBACK_NO_MESSAGE)
      return
    }

    const original = message.reply_to_message
    const [originalLink] = extractLinks(original?.text, original?.entities)
    if (!originalLink) {
      await alert(token, callbackQuery, t.CALLBACK_NO_LINKS)
      return
    }

    // 先应答，客户端才会收起进度条。
    await answerCallbackQuery(token, { callbackQueryId: callbackQuery.id })

    const param = data.slice(CALLBACK_PREFIX.length)
    const [currentUrl] = message.text.split('\n\n', 1)
    const updated = toggleParam(currentUrl, originalLink, param)

    await editMessageText(token, {
      chatId: message.chat.id,
      messageId: message.message_id,
      text: updated + message.text.slice(currentUrl.length),
      replyMarkup: message.reply_markup,
    })
  } catch (error) {
    console.error('回调处理失败:', error)
  }
}
