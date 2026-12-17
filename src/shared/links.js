const LINK_CANDIDATE =
  /https?:\/\/(?:[\p{L}\p{N}_-]+\.)+[a-zA-Z]{2,63}(?::\d{1,5})?(?:[/?#][^\s<>"'`，。、；：！？（）【】《》「」]*)?/giu

// 句末标点不属于 URL，正则先把它们带上，这里统一剥离。
const TRAILING_PUNCTUATION = /[.,;:!?)\]}>'"]+$/

function fromText(text) {
  // 纯文本中两条链接可能只隔一个汉字，如「…/x和https://…」。
  const spaced = text.replace(/\p{Script=Han}(?=https?:\/\/)/giu, ' ')
  return (spaced.match(LINK_CANDIDATE) ?? []).map((link) =>
    link.replace(TRAILING_PUNCTUATION, ''),
  )
}

export function extractLinks(text, entities = []) {
  if (typeof text !== 'string') return []
  const links = []
  let cursor = 0
  for (const { type, offset, length } of entities) {
    if (type !== 'url') continue
    links.push(...fromText(text.slice(cursor, offset)))
    cursor = offset + length
    links.push(text.slice(offset, cursor))
  }
  links.push(...fromText(text.slice(cursor)))
  return links.filter(
    (link) => /^https?:\/\//i.test(link) && URL.canParse(link),
  )
}
