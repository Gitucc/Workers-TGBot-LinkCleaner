export default {
  hostnames: ['bsky.app'],
  patterns: [/^(www\.)?bsky\.app$/i],

  pathPattern: /^\/profile\/[^/]+\/post\/[^/]+/i,

  type: 'host_replace',
  newHost: 'fxbsky.app',

  keepParams: [],
}
