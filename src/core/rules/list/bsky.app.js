export default {
  hostnames: ['bsky.app'],

  pathPattern: /^\/profile\/[^/]+\/post\/[^/]+/i,

  type: 'host_replace',
  newHost: 'fxbsky.app',

  keepParams: [],
}
