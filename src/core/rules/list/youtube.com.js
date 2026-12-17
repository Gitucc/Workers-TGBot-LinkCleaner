const playback = {
  type: 'param_clean',
  keepParams: ['v', 'list', 'index', 't'],
}

export const youtubeShort = {
  ...playback,
  hostnames: ['youtu.be', 'www.youtu.be'],
}

export default {
  ...playback,
  hostnames: ['youtube.com', 'www.youtube.com'],
  pathPattern: /^\/(?:watch|playlist|shorts|live)(?:\/|$)/,
}
