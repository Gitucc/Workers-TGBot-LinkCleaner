/**
 * 主机替换规则
 *
 * 把短链域名换成目标域名，顺带映射或清理参数。
 */
export default {
  hostnames: ['short.com'],
  patterns: [/^(www\.)?short\.com$/i],

  type: 'host_replace',
  newHost: 'long.com',

  pathReplace: [{ match: /^\/s\//, replace: '/item/' }],

  // 大小写不敏感
  paramMap: { itemid: 'id' },

  // 不写这一项时保留全部参数；写成 [] 则清空全部参数。
  keepParams: ['id'],
}
