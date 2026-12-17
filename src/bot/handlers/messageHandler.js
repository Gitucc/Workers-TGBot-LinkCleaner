import { extractLinks } from '../../shared/links.js'
import { LinkResolveError } from '../../core/processLink.js'
import { cleanLinks, MAX_LINKS } from '../utils/cleanLinks.js'
import { sendMessage } from '../utils/telegram.js'
import { buildParamKeyboard } from '../utils/keyboard.js'
import * as t from '../texts.js'

// Telegram 文本上限 4096，留 96 字符余量；按整行丢，不切字符串。
const MAX_TEXT_LENGTH = 4000

function composeLines(lines, notices = []) {
  const kept = [...lines]
  const build = () => {
    const tail =
      kept.length < lines.length ? [t.TRUNCATED_NOTICE, ...notices] : notices
    return [kept.join('\n'), ...tail].join('\n\n')
  }

  while (kept.length > 1 && build().length > MAX_TEXT_LENGTH) kept.pop()

  const text = build()
  if (text.length <= MAX_TEXT_LENGTH) return text

  const solo = kept.join('\n')
  return solo.length <= MAX_TEXT_LENGTH ? solo : t.TRUNCATED_NOTICE
}

function isPrivate(chat) {
  return chat.type === 'private'
}

function isChanged(before, after) {
  return before.href.replace(/\/$/, '') !== after.href.replace(/\/$/, '')
}

function failureNotice(error) {
  return error instanceof LinkResolveError &&
    error.cause?.name === 'TimeoutError'
    ? t.SHORT_LINK_TIMEOUT
    : t.LINK_FAILED
}

async function replySingle(chat, messageId, result, env) {
  const token = env.TG_BOT_TOKEN

  if (result.error) {
    await sendMessage(token, {
      chatId: chat.id,
      text: failureNotice(result.error),
      replyToMessageId: messageId,
    })
    return
  }

  const original = new URL(result.raw)
  const cleaned = new URL(result.cleaned)
  if (!isChanged(original, cleaned)) {
    if (isPrivate(chat)) {
      await sendMessage(token, {
        chatId: chat.id,
        text: `这个${t.NO_CLEAN_NEEDED}`,
      })
    }
    return
  }

  const notices = []
  let replyMarkup = null
  if (original.search && original.hostname === cleaned.hostname) {
    const { markup, skipped } = buildParamKeyboard(original.searchParams.keys())
    replyMarkup = markup
    if (markup) notices.push(t.PARAM_PICKER_HINT)
    if (skipped.length > 0) notices.push(t.paramsTooLongNotice(skipped))
  }

  await sendMessage(token, {
    chatId: chat.id,
    text: composeLines([result.cleaned], notices),
    replyMarkup,
    replyToMessageId: messageId,
  })
}

async function replyMany(chat, messageId, results, failed, env) {
  const lines = results.map(({ raw, cleaned }) =>
    isChanged(new URL(raw), new URL(cleaned)) ? cleaned : raw,
  )
  const changed = lines.some((line, index) => line !== results[index].raw)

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
    text: composeLines(lines, notices),
    replyToMessageId: messageId,
  })
}

async function handleLinks(
  { chat, message_id: messageId, text, entities },
  env,
) {
  const links = extractLinks(text, entities)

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

  const { results, failed } = await cleanLinks(links, env)

  if (links.length === 1) {
    await replySingle(chat, messageId, results[0], env)
    return
  }
  await replyMany(chat, messageId, results, failed, env)
}

async function handleCommand({ chat, text: rawText }, env) {
  const [name, mention] = rawText.split(' ')[0].slice(1).split('@')
  const selfName = (env.BOT_NAME ?? '').toLowerCase()

  // /cmd@OtherBot 也会送到本 bot。
  if (mention && mention.toLowerCase() !== selfName) return

  const command = name.toLowerCase()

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
