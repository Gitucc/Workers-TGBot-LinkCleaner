export default {
  hostnames: ['coolapk.com', 'www.coolapk.com'],
  type: 'host_replace',
  newHost: 'www.coolapk1s.com',
  // /link 的目标在 url 参数里，改写会丢载荷。
  pathPattern: /^\/(?!link\b)/,
  keepParams: [],
}
