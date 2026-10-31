import { extractLinks } from '../../shared/links.js'
import { processLink } from '../../core/processLink.js'
import { answerInlineQuery, escapeHtml } from '../utils/telegram.js'
import * as t from '../texts.js'

const MAX_QUERY_LENGTH = 250
const MAX_LINKS = 10

function buildArticle({ id, title, description, messageText, thumbnail }) {
  const article = {
    type: 'article',
    id,
    title,
    input_message_content: { message_text: messageText, parse_mode: 'HTML' },
  }
  if (description) article.description = description
  if (thumbnail) article.thumbnail_url = thumbnail
  return article
}

function rebuildQuery(query, pairs) {
  let cursor = 0
  let output = ''
  for (const { raw, cleaned } of pairs) {
    const at = query.indexOf(raw, cursor)
    if (at === -1) continue
    output += query.slice(cursor, at) + cleaned
    cursor = at + raw.length
  }
  return output + query.slice(cursor)
}

async function reply(token, inlineQuery, article) {
  await answerInlineQuery(token, {
    inlineQueryId: inlineQuery.id,
    results: [article],
  })
}

export async function handleInlineQuery(inlineQuery, env) {
  const token = env.TG_BOT_TOKEN
  const botName = env.BOT_NAME || 'YourBot'
  const query = inlineQuery.query ?? ''
  const links = extractLinks(query)

  try {
    if (query.length >= MAX_QUERY_LENGTH) {
      await reply(
        token,
        inlineQuery,
        buildArticle({
          id: 'truncated',
          title: t.INLINE_TOO_LONG_TITLE,
          description: t.INLINE_TOO_LONG_DESCRIPTION,
          messageText: t.INLINE_TOO_LONG_MESSAGE,
          thumbnail: t.THUMB_ERROR,
        }),
      )
      return
    }

    if (links.length === 0) {
      await reply(
        token,
        inlineQuery,
        buildArticle({
          id: 'help',
          title: t.INLINE_WAITING_TITLE,
          description: t.INLINE_WAITING_DESCRIPTION,
          messageText: t.inlineWaitingMessage(botName),
          thumbnail: t.THUMB_SEARCH,
        }),
      )
      return
    }

    if (links.length > MAX_LINKS) {
      await reply(
        token,
        inlineQuery,
        buildArticle({
          id: 'limit',
          title: t.INLINE_LIMIT_TITLE,
          description: t.inlineLimitDescription(MAX_LINKS),
          messageText: t.inlineLimitMessage(MAX_LINKS),
          thumbnail: t.THUMB_ERROR,
        }),
      )
      return
    }

    const results = await Promise.all(
      links.map(async (raw) => {
        try {
          return { raw, cleaned: await processLink(raw, env.DB), error: null }
        } catch (error) {
          console.error('内联链接解析失败:', raw, error)
          return { raw, cleaned: raw, error }
        }
      }),
    )
    const failed = results.filter((result) => result.error).length

    const rebuilt = rebuildQuery(query, results)
    const changed = rebuilt !== query

    let title = t.INLINE_NO_CHANGE_TITLE
    let description = t.INLINE_NO_CHANGE_DESCRIPTION
    let thumbnail = t.THUMB_NO_CHANGE

    if (changed) {
      title = t.INLINE_READY_TITLE
      description = rebuilt
      thumbnail = t.THUMB_OK
    }

    // 解析失败的链接保留原样，并在发出去的内容里说明。
    if (failed > 0) {
      title = t.INLINE_FAILED_TITLE
      description = t.inlineFailedDescription(failed)
      thumbnail = t.THUMB_ERROR
    }

    const messageText =
      failed > 0 ? `${rebuilt}\n\n${t.someLinksFailed(failed)}` : rebuilt

    await reply(
      token,
      inlineQuery,
      buildArticle({
        id: 'clean',
        title,
        description,
        messageText: escapeHtml(messageText),
        thumbnail,
      }),
    )
  } catch (error) {
    console.error('内联查询失败:', error)
    try {
      await reply(
        token,
        inlineQuery,
        buildArticle({
          id: 'error',
          title: t.INLINE_ERROR_TITLE,
          description: t.INLINE_ERROR_DESCRIPTION,
          messageText: t.INLINE_ERROR_MESSAGE,
        }),
      )
    } catch (secondary) {
      console.error('内联错误提示发送失败:', secondary)
    }
  }
}
