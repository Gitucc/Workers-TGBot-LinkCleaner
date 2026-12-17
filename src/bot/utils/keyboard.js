export const CALLBACK_PREFIX = 'keep:'
const MAX_CALLBACK_BYTES = 64

const encoder = new TextEncoder()

function fitsCallback(param) {
  return encoder.encode(CALLBACK_PREFIX + param).length <= MAX_CALLBACK_BYTES
}

// callback_data 上限 64 字节，超了整条 reply_markup 会被拒。
export function buildParamKeyboard(params, maxRowWidth = 32) {
  const usable = []
  const skipped = []

  for (const param of new Set(params)) {
    if (fitsCallback(param)) usable.push(param)
    else skipped.push(param)
  }

  if (usable.length === 0) return { markup: null, skipped }

  const byLength = [...usable].sort((a, b) => a.length - b.length)
  const rows = []
  let row = []
  let rowWidth = 0

  for (const param of byLength) {
    const width = param.length
    if (width >= maxRowWidth) {
      if (row.length > 0) rows.push(row)
      rows.push([param])
      row = []
      rowWidth = 0
      continue
    }

    const projected = rowWidth + (row.length > 0 ? 1 : 0) + width
    if (projected <= maxRowWidth) {
      row.push(param)
      rowWidth = projected
      continue
    }

    if (row.length > 0) rows.push(row)
    row = [param]
    rowWidth = width
  }
  if (row.length > 0) rows.push(row)

  const markup = {
    inline_keyboard: rows.map((entries) =>
      entries.map((param) => ({
        text: param,
        callback_data: CALLBACK_PREFIX + param,
      })),
    ),
  }

  return { markup, skipped }
}
