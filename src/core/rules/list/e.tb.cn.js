export default {
  hostnames: ['e.tb.cn'],
  type: 'dom_extract',
  selector: /var\s+url\s*=\s*['"]([^'"]+)['"]/,
}
