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
  const params = new URLSearchParams(next.search)

  if (params.has(param)) {
    params.delete(param)
  } else {
    const originalValue = new URL(originalUrl).searchParams.get(param)
    if (originalValue !== null) params.append(param, originalValue)
  }

  params.sort()
  next.search = params.toString()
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

    const originalLinks = extractLinks(message.reply_to_message?.text ?? '')
    if (originalLinks.length === 0) {
      await alert(token, callbackQuery, t.CALLBACK_NO_LINKS)
      return
    }

    // 先应答，客户端才会收起进度条；之后的编辑失败只能记日志。
    await answerCallbackQuery(token, { callbackQueryId: callbackQuery.id })

    const param = data.slice(CALLBACK_PREFIX.length)
    const [currentUrl, ...context] = message.text.split('\n\n')
    const updated = toggleParam(currentUrl, originalLinks[0], param)
    const body =
      context.length > 0 ? `${updated}\n\n${context.join('\n\n')}` : updated

    await editMessageText(token, {
      chatId: message.chat.id,
      messageId: message.message_id,
      text: body,
      replyMarkup: message.reply_markup,
    })
  } catch (error) {
    console.error('回调处理失败:', error)
  }
}
