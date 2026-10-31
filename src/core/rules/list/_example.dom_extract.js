/**
 * DOM 提取规则
 *
 * 中间页把真实跳转地址写在 HTML 里，需要抓页面再用正则取出来。
 * 这个类型会发起 GET 请求。
 */
export default {
  hostnames: ['jump.com'],
  patterns: [/^(www\.)?jump\.com$/i],

  type: 'dom_extract',

  // 第一个捕获组必须是目标 URL
  selector: /var\s+targetUrl\s*=\s*['"]([^'"]+)['"]/,
}
