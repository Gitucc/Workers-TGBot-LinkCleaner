// 只判定字面量地址；域名要解析后才能确定落点，本层不做解析。
const BLOCKED_RANGES = [
  [0x00000000, 8], // 0.0.0.0/8
  [0x0a000000, 8], // 10.0.0.0/8
  [0x64400000, 10], // 100.64.0.0/10
  [0x7f000000, 8], // 127.0.0.0/8
  [0xa9fe0000, 16], // 169.254.0.0/16
  [0xac100000, 12], // 172.16.0.0/12
  [0xc0000000, 24], // 192.0.0.0/24
  [0xc0a80000, 16], // 192.168.0.0/16
  [0xc6120000, 15], // 198.18.0.0/15
  [0xe0000000, 4], // 224.0.0.0/4 组播
  [0xf0000000, 4], // 240.0.0.0/4 保留
]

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
  return BLOCKED_RANGES.some(([base, width]) => {
    const mask = (0xffffffff << (32 - width)) >>> 0
    return (value & mask) >>> 0 === base
  })
}

function isBlockedIpv4(host) {
  const value = ipv4ToInt(host)
  return value !== null && isBlockedIpv4Value(value)
}

function isBlockedIpv6(host) {
  if (host === '::' || host === '::1') return true

  // URL 规范化后 IPv4 映射地址形如 ::ffff:7f00:1
  if (host.startsWith('::ffff:')) {
    const groups = host.slice('::ffff:'.length).split(':')
    if (groups.length === 2) {
      const [high, low] = groups.map((group) => parseInt(group, 16))
      return isBlockedIpv4Value(((high << 16) | low) >>> 0)
    }
  }

  const firstGroup = parseInt(host.split(':')[0] || '0', 16)
  if ((firstGroup & 0xfe00) === 0xfc00) return true // fc00::/7 唯一本地
  if ((firstGroup & 0xffc0) === 0xfe80) return true // fe80::/10 链路本地
  if ((firstGroup & 0xff00) === 0xff00) return true // ff00::/8 组播
  return false
}

export function isPrivateHost(hostname) {
  if (!hostname) return false
  const host = hostname.toLowerCase().replace(/\.$/, '')

  if (host === 'localhost') return true

  // WHATWG URL 的 hostname 对 IPv6 保留方括号。
  if (host.startsWith('[') && host.endsWith(']')) {
    return isBlockedIpv6(host.slice(1, -1))
  }

  return isBlockedIpv4(host)
}
