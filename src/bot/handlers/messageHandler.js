import { extractLinks } from '../../shared/links.js'
import { processLink, LinkResolveError } from '../../core/processLink.js'
import { sendMessage } from '../utils/telegram.js'
import { buildParamKeyboard } from '../utils/keyboard.js'
import * as t from '../texts.js'

const MAX_LINKS = 10

function isPrivate(chat) {
  return chat.type === 'private'
}

function hostOf(link) {
  try {
    return new URL(link).hostname
  } catch {
    return null
  }
}

function isChanged(original, cleaned) {
  try {
    const before = new URL(original)
    const after = new URL(cleaned)
    return before.href.replace(/\/$/, '') !== after.href.replace(/\/$/, '')
  } catch {
    return original !== cleaned
  }
}

async function cleanOne(link, env) {
  try {
    return { url: await processLink(link, env.DB), error: null }
  } catch (error) {
    console.error('链接解析失败:', link, error)
    return { url: link, error }
  }
}

function failureNotice(error) {
  return error instanceof LinkResolveError
    ? t.SHORT_LINK_TIMEOUT
    : t.LINK_FAILED
}

async function replySingle(chat, messageId, rawLink, result, env) {
  const token = env.TG_BOT_TOKEN

  if (result.error) {
    await sendMessage(token, {
      chatId: chat.id,
      text: failureNotice(result.error),
      replyToMessageId: messageId,
    })
    return
  }

  const cleanedUrl = result.url

  if (!isChanged(rawLink, cleanedUrl)) {
    if (isPrivate(chat)) {
      await sendMessage(token, {
        chatId: chat.id,
        text: `这个${t.NO_CLEAN_NEEDED}`,
      })
    }
    return
  }

  const rawParams = [...new URL(rawLink).searchParams.keys()]
  const canPick = rawParams.length > 0 && hostOf(cleanedUrl) === hostOf(rawLink)

  const notices = []
  let replyMarkup = null
  if (canPick) {
    const { markup, skipped } = buildParamKeyboard(rawParams)
    replyMarkup = markup
    if (markup) notices.push(t.PARAM_PICKER_HINT)
    if (skipped.length > 0) notices.push(t.paramsTooLongNotice(skipped))
  }

  await sendMessage(token, {
    chatId: chat.id,
    text:
      notices.length > 0
        ? `${cleanedUrl}\n\n${notices.join('\n\n')}`
        : cleanedUrl,
    replyMarkup,
    replyToMessageId: messageId,
  })
}

async function replyMany(chat, messageId, rawLinks, results, env) {
  const failed = results.filter((result) => result.error).length
  const lines = rawLinks.map((link, index) => {
    const result = results[index]
    return !result.error && isChanged(link, result.url) ? result.url : link
  })
  const changed = lines.some((line, index) => line !== rawLinks[index])

  if (!changed && failed === 0) {
    if (isPrivate(chat)) {
      await sendMessage(env.TG_BOT_TOKEN, {
        chatId: chat.id,
        text: t.NO_CLEAN_NEEDED,
        replyToMessageId: messageId,
      })
    }
    return
  }

  const notices = []
  if (failed > 0) notices.push(t.someLinksFailed(failed))
  else if (isPrivate(chat)) notices.push(t.MULTI_LINK_HINT)

  await sendMessage(env.TG_BOT_TOKEN, {
    chatId: chat.id,
    text: [lines.join('\n'), ...notices].join('\n\n'),
    replyToMessageId: messageId,
  })
}

async function handleLinks({ chat, message_id: messageId, text }, env) {
  const links = extractLinks(text)

  if (links.length === 0) {
    if (isPrivate(chat)) {
      await sendMessage(env.TG_BOT_TOKEN, { chatId: chat.id, text: t.NO_LINK })
    }
    return
  }

  if (links.length > MAX_LINKS) {
    await sendMessage(env.TG_BOT_TOKEN, {
      chatId: chat.id,
      text: t.tooManyLinks(MAX_LINKS),
      replyToMessageId: messageId,
    })
    return
  }

  const results = await Promise.all(links.map((link) => cleanOne(link, env)))

  if (links.length === 1) {
    await replySingle(chat, messageId, links[0], results[0], env)
    return
  }
  await replyMany(chat, messageId, links, results, env)
}

async function handleCommand({ chat, text: rawText }, env) {
  const command = rawText.split(' ')[0].slice(1).split('@')[0].toLowerCase()

  const token = env.TG_BOT_TOKEN

  if (command === 'start') {
    await sendMessage(token, {
      chatId: chat.id,
      text: t.WELCOME,
      format: 'html',
    })
    return
  }
  if (command === 'help') {
    await sendMessage(token, {
      chatId: chat.id,
      text: t.helpText(env.BOT_NAME || 'YourBot'),
      format: 'html',
    })
    return
  }
  if (isPrivate(chat)) {
    await sendMessage(token, { chatId: chat.id, text: t.UNKNOWN_COMMAND })
  }
}

export async function handleMessage(message, env) {
  try {
    if (!message.text) {
      if (isPrivate(message.chat)) {
        await sendMessage(env.TG_BOT_TOKEN, {
          chatId: message.chat.id,
          text: t.UNSUPPORTED_CONTENT,
        })
      }
      return
    }

    if (message.text.startsWith('/')) {
      await handleCommand(message, env)
      return
    }

    await handleLinks(message, env)
  } catch (error) {
    console.error('消息处理失败:', error)
  }
}
