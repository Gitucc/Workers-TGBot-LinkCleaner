import { requestTelegramBotAPI, escapeHTML } from '../utils/telegram'
import { LinkProcessor } from '../../core/LinkProcessor'

const URL_PATTERN =
  /https?:\/\/(www\.)?[-a-zA-Z0-9@:%._\+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b([-a-zA-Z0-9()@:%_\+.~#?&//=]*)/g

export async function handleInlineQuery(inlineQuery, env) {
  const query = inlineQuery.query
  const token = env.TG_BOT_TOKEN
  const generateUniqueId = (prefix) =>
    `${prefix}_${Date.now()}_${Math.random().toString(36).substring(7)}`

  if (query.length >= 250) {
    await requestTelegramBotAPI('answerInlineQuery', {
      inline_query_id: inlineQuery.id,
      cache_time: 3600,
      results: [
        {
          type: 'article',
          id: generateUniqueId('truncated'),
          title: '⚠️ 链接过长被截断',
          description:
            'Telegram 限制内联查询长度 (256字符)，请切换到私聊发送。',
          input_message_content: {
            message_text:
              '由于 Telegram 限制，超长链接无法在内联模式下处理。\n请直接在私聊中发送此链接。',
            parse_mode: 'HTML',
          },
          thumb_url: 'https://img.icons8.com/color/48/error--v1.png',
        },
      ],
    }, token)
    return
  }

  const rawLinks = query.match(URL_PATTERN)
  if (!query || !rawLinks) {
    await requestTelegramBotAPI('answerInlineQuery', {
      inline_query_id: inlineQuery.id,
      cache_time: 0,
      results: [
        {
          type: 'article',
          id: generateUniqueId('help'),
          title: '🔎 等待输入链接...',
          description: '请粘贴或输入需要清理的链接',
          input_message_content: {
            message_text:
              '请直接在输入框粘贴或输入链接，例如：\n<code>@Bot https://twitter.com/...</code>',
            parse_mode: 'HTML',
          },
          thumb_url: 'https://img.icons8.com/color/48/search--v1.png',
        },
      ],
    }, token)
    return
  }

  if (rawLinks.length > 10) {
    await requestTelegramBotAPI('answerInlineQuery', {
      inline_query_id: inlineQuery.id,
      cache_time: 0,
      results: [
        {
          type: 'article',
          id: generateUniqueId('limit'),
          title: '⚠️ 链接数量超限',
          description: '单次最多支持 10 个链接，请减少链接数量后重试。',
          input_message_content: {
            message_text: '⚠️ 单次最多支持处理 10 个链接，请分批发送。',
            parse_mode: 'HTML',
          },
          thumb_url: 'https://img.icons8.com/color/48/error--v1.png',
        },
      ],
    }, token)
    return
  }

  try {
    const processedResults = await Promise.all(
      rawLinks.map(async (rawLink) => {
        const cleaned = await LinkProcessor.process(rawLink, env.DB)
        return {
          raw: rawLink,
          cleaned: cleaned,
          thumb_url: 'https://img.icons8.com/color/48/search--v1.png',
        }
      }),
    )

    let replyText = query
    processedResults.forEach((result) => {
      replyText = replyText.replace(result.raw, result.cleaned)
    })

    const isChanged = replyText !== query
    const title = isChanged ? '🆗 点击发送清理后的结果' : '✅ 无需处理'
    const description = isChanged ? replyText : '暂无规则匹配或已是纯净链接'
    const thumb = isChanged
      ? 'https://img.icons8.com/external-regular-kawalan-studio/48/external-double-check-social-media-regular-kawalan-studio.png'
      : 'https://img.icons8.com/color/48/checked--v1.png'

    await requestTelegramBotAPI('answerInlineQuery', {
      inline_query_id: inlineQuery.id,
      cache_time: 0,
      results: [
        {
          type: 'article',
          id: generateUniqueId('clean'),
          title: title,
          description: description,
          input_message_content: {
            message_text: escapeHTML(replyText),
            parse_mode: 'HTML',
          },
          thumb_url: thumb,
        },
      ],
    }, token)
  } catch (e) {
    console.error('Inline Query Error:', e)
    await requestTelegramBotAPI('answerInlineQuery', {
      inline_query_id: inlineQuery.id,
      cache_time: 0,
      results: [
        {
          type: 'article',
          id: generateUniqueId('error'),
          title: '❌ 处理出错',
          description: '请稍后重试',
          input_message_content: {
            message_text: '处理链接时发生错误。',
            parse_mode: 'HTML',
          },
        },
      ],
    }, token)
  }
}
