export default {
  hostnames: ['item.m.jd.com'],
  type: 'host_replace',
  newHost: 'item.jd.com',
  pathReplace: [
    {
      match: /^\/product\//,
      replace: '/',
    },
  ],
  keepParams: [],
}
