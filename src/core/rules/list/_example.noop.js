/**
 * 空操作规则
 *
 * 完全跳过某个域名：不发请求，也不清理参数。
 * 用于删掉任何参数都会坏掉的站点。
 */
export default {
  hostnames: ['example.org', 'www.example.org'],
  patterns: [/^(www\.)?example\.org$/i],

  type: 'no_op',
}
