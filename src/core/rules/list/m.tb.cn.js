export default {
  hostnames: ['m.tb.cn'],
  type: 'dom_extract',
  selector: /var\s+url\s*=\s*['"]([^'"]+)['"]/,
}
