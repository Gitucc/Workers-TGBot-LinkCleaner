/**
 * 高德地图
 *
 * surl → wb → www 的第二跳编码有问题，停在 wb 时参数已完整，所以改写成 www 并只留 q。
 * surl.amap.com 的目标要跳转后才拿得到，交给 processLink 末尾的 HEAD 兜底。
 */
export default {
  hostnames: ['amap.com', 'www.amap.com', 'wb.amap.com', 'ditu.amap.com'],
  pathPattern: /^\/(?!search(?:\/|$))/,

  type: 'host_replace',
  newHost: 'www.amap.com',

  // q 是 "lat,lng,name"，导航只认它。
  keepParams: ['q'],
}
