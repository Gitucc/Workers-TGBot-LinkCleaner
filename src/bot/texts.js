export const WELCOME = `
🛡️ <b>欢迎使用 Link Cleaner！</b>

我可以为您提供：
✅ <b>深度清理</b>：移除 B站、抖音、淘宝、京东等平台的追踪参数。
✅ <b>视频预览</b>：自动将 Twitter/X 链接转换为 fixupx 以支持 TG 预览。
✅ <b>直达原链</b>：通过重定向追踪，跳过中间页和短链接。

⚠️ <b>重要提示</b>：为保障服务稳定，单次发送的消息中<b>最多支持处理 10 个链接</b>。

<b>使用方法：</b>
直接向我发送任何包含链接的文字，我会立即为您生成“纯净版”链接。
`

export function helpText(botName) {
  return `
📖 <b>功能指南与示例</b>

本机器人通过三级清理引擎，确保您的链接隐私且整洁。

✨ <b>主要功能：</b>
1. <b>基础清理</b>：移除 URL 中冗余的 <code>utm_source</code>, <code>spm</code> 等追踪标识。
2. <b>平台转换</b>：支持 Twitter/X -> fixupx，提升预览效果。
3. <b>手动微调</b>：清理后，您可以通过下方按钮手动保留或移除特定参数。
4. <b>内联模式</b>：在任何聊天中输入 <code>@${botName} [链接]</code> 即可即时清理并发送。

📝 <b>支持示例：</b>
• <b>电商</b>：淘宝、天猫、京东、拼多多、闲鱼
• <b>短视频</b>：抖音、快手、小红书、TikTok
• <b>社交/视频</b>：B站 (b23.tv)、微博、YouTube、Twitter
• <b>其他</b>：酷安、高德地图等

💡 <b>提示</b>：如果一次发送多条链接（最多支持 10 个），我会逐条处理并汇总返回。
`
}

export const UNKNOWN_COMMAND = '无路赛无路赛无路赛!'
export const UNSUPPORTED_CONTENT = '人家看不懂啦！'
export const NO_LINK = '略略略'
export const NO_CLEAN_NEEDED =
  '链接不需要清理跟踪参数哦，如果你认为这是个错误请向开发者反馈~'

export function paramsTooLongNotice(params) {
  const shown = params.slice(0, 5).join('、')
  const rest = params.length > 5 ? ` 等 ${params.length} 个` : ''
  return `⚠️ 这些参数名超过 64 字节，Telegram 不允许做成按钮：${shown}${rest}。要调整它们请手动改链接。`
}

export const PARAM_PICKER_HINT =
  '如果你对处理的结果不满意，请在下面选择要保留（或再次移除）的参数吧：'

export const MULTI_LINK_HINT =
  '🪢如果你对其中一些链接的处理结果不满意的话，还请你尝试将这些链接分开发送，每次只发送一条链接，以便更好地处理问题哦~'

export const SHORT_LINK_TIMEOUT = '⚠️ 短链解析超时，请重新发一次。'

export const LINK_FAILED = '⚠️ 这个链接没能处理，稍后再试一次。'

export function someLinksFailed(count) {
  return `⚠️ 有 ${count} 个链接没能处理，可以单独重发。`
}

export function tooManyLinks(limit) {
  return `⚠️ 抱歉，为了保证系统稳定，单次最多只能处理 ${limit} 个链接。请拆分后分批发送哦～`
}

export const CALLBACK_NO_MESSAGE =
  '⚠️ 无法找到原始消息（可能已被删除），无法恢复参数。'
export const CALLBACK_NO_LINKS = '⚠️ 原始消息中未包含链接。'

export const INLINE_TOO_LONG_TITLE = '⚠️ 链接过长被截断'
export const INLINE_TOO_LONG_DESCRIPTION =
  'Telegram 限制内联查询长度 (256字符)，请切换到私聊发送。'
export const INLINE_TOO_LONG_MESSAGE =
  '由于 Telegram 限制，超长链接无法在内联模式下处理。\n请直接在私聊中发送此链接。'

export const INLINE_WAITING_TITLE = '🔎 等待输入链接...'
export const INLINE_WAITING_DESCRIPTION = '请粘贴或输入需要清理的链接'

export function inlineWaitingMessage(botName) {
  return `请直接在输入框粘贴或输入链接，例如：\n<code>@${botName} https://twitter.com/...</code>`
}

export const INLINE_LIMIT_TITLE = '⚠️ 链接数量超限'

export function inlineLimitDescription(limit) {
  return `单次最多支持 ${limit} 个链接，请减少链接数量后重试。`
}

export function inlineLimitMessage(limit) {
  return `⚠️ 单次最多支持处理 ${limit} 个链接，请分批发送。`
}

export const INLINE_READY_TITLE = '🆗 点击发送清理后的结果'
export const INLINE_NO_CHANGE_TITLE = '✅ 无需处理'
export const INLINE_NO_CHANGE_DESCRIPTION = '暂无规则匹配或已是纯净链接'
export const INLINE_FAILED_TITLE = '⚠️ 有链接没解析出来'

export function inlineFailedDescription(count) {
  return `${count} 个链接解析失败，可以单独再发一次`
}

export const INLINE_ERROR_TITLE = '❌ 处理出错'
export const INLINE_ERROR_DESCRIPTION = '请稍后重试'
export const INLINE_ERROR_MESSAGE = '处理链接时发生错误。'

export const THUMB_OK =
  'https://img.icons8.com/external-regular-kawalan-studio/48/external-double-check-social-media-regular-kawalan-studio.png'
export const THUMB_NO_CHANGE = 'https://img.icons8.com/color/48/checked--v1.png'
export const THUMB_SEARCH = 'https://img.icons8.com/color/48/search--v1.png'
export const THUMB_ERROR = 'https://img.icons8.com/color/48/error--v1.png'
