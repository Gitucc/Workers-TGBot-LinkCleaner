/**
 * 参数清理规则
 *
 * 只保留白名单里的参数，其余一律删掉。
 */
export default {
  hostnames: ['tracker.com'],
  patterns: [/^(www\.)?tracker\.com$/i],

  type: 'param_clean',

  // 大小写不敏感。不写这一项会清空全部参数。
  keepParams: ['id', 'page'],
}
