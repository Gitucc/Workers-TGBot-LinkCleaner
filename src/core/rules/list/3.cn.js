/**
 * 京东短链 3.cn
 *
 * 3.cn 只在 GET 请求上返回真实跳转。
 */
export default {
  hostnames: ['3.cn'],
  patterns: [/^(www\.)?3\.cn$/i],
  type: 'get_redirect',
}
