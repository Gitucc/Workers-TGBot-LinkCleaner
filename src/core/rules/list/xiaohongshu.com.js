export default {
  hostnames: ['xiaohongshu.com', 'www.xiaohongshu.com'],
  pathPattern: /^\/(?!search_result(?:\/|$))/,
  type: 'param_clean',
  keepParams: ['xsec_token'],
}
