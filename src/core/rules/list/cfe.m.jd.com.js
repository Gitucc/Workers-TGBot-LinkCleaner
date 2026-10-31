/**
 * 京东风控页 cfe.m.jd.com
 *
 * 请求过于频繁时京东会跳到风控页，原始地址放在 returnurl 参数里。
 */
export default {
  hostnames: ['cfe.m.jd.com'],
  patterns: [/cfe\.m\.jd\.com/i],
  type: 'param_extract',
  paramName: 'returnurl',
}
