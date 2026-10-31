// 只判定字面量地址。域名需经 DNS 解析才能得知落点，本层不做解析。
const BLOCKED_RANGES = [
  0x00000000, // 0.0.0.0/8
  0x0a000000, // 10.0.0.0/8
  0x64400000, // 100.64.0.0/10
  0x7f000000, // 127.0.0.0/8
  0xa9fe0000, // 169.254.0.0/16
  0xac100000, // 172.16.0.0/12
  0xc0a80000, // 192.168.0.0/16
]

const BLOCKED_WIDTHS = [8, 8, 10, 8, 16, 12, 16]

function ipv4ToInt(host) {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host)
  if (!match) return null
  const octets = match.slice(1).map(Number)
  if (octets.some((octet) => octet > 255)) return null
  return (
    ((octets[0] << 24) | (octets[1] << 16) | (octets[2] << 8) | octets[3]) >>> 0
  )
}

function isBlockedIpv4Value(value) {
  return BLOCKED_RANGES.some((base, index) => {
    const mask = (0xffffffff << (32 - BLOCKED_WIDTHS[index])) >>> 0
    return (value & mask) >>> 0 === base
  })
}

function isBlockedIpv4(host) {
  const value = ipv4ToInt(host)
  return value !== null && isBlockedIpv4Value(value)
}

function ipv4ValueFromMappedGroups(high, low) {
  return ((parseInt(high, 16) << 16) | parseInt(low, 16)) >>> 0
}

function isBlockedIpv6(host) {
  if (host === '::' || host === '::1') return true

  // URL 规范化后 IPv4 映射地址形如 ::ffff:7f00:1
  if (host.startsWith('::ffff:')) {
    const groups = host.slice('::ffff:'.length).split(':')
    if (groups.length === 2) {
      return isBlockedIpv4Value(ipv4ValueFromMappedGroups(groups[0], groups[1]))
    }
  }

  const firstGroup = parseInt(host.split(':')[0] || '0', 16)
  if ((firstGroup & 0xfe00) === 0xfc00) return true // fc00::/7 唯一本地
  if ((firstGroup & 0xffc0) === 0xfe80) return true // fe80::/10 链路本地
  return false
}

export function isPrivateHost(hostname) {
  if (!hostname) return false
  const host = hostname.toLowerCase()

  if (host === 'localhost') return true

  // WHATWG URL 的 hostname 对 IPv6 保留方括号。
  if (host.startsWith('[') && host.endsWith(']')) {
    return isBlockedIpv6(host.slice(1, -1))
  }

  return isBlockedIpv4(host)
}
