// 域名允许 Unicode 标签（中文域名），路径只取 ASCII，这样中文字句不会粘进 URL。
const LINK_CANDIDATE =
  /https?:\/\/(?:[\p{L}\p{N}_-]+\.)+[a-zA-Z]{2,63}(?::\d{1,5})?(?:[/?#][^\s<>"'`，。、；：！？（）【】《》「」\u4e00-\u9fff]*)?/giu

// 句末标点不属于 URL，正则先把它们带上，这里统一剥离。
const TRAILING_PUNCTUATION = /[.,;:!?)\]}>'"]+$/

function toLink(candidate) {
  const trimmed = candidate.replace(TRAILING_PUNCTUATION, '')
  try {
    new URL(trimmed)
  } catch {
    return null
  }
  return trimmed
}

export function extractLinks(text) {
  if (typeof text !== 'string') return []
  return (text.match(LINK_CANDIDATE) ?? []).map(toLink).filter(Boolean)
}
