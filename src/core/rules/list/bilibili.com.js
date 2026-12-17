const playback = {
  type: 'param_clean',
  keepParams: ['p', 't'],
}

export const biliShort = { ...playback, hostnames: ['b23.tv'] }

export default {
  ...playback,
  hostnames: ['bilibili.com', 'www.bilibili.com', 'm.bilibili.com'],
  pathPattern: /^\/(?:video|bangumi\/play)\//,
}
