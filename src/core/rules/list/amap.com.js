/**
 * 高德地图
 *
 * 跳转链是 surl.amap.com → wb.amap.com → www.amap.com，第二跳的编码有问题。
 * 停在 wb 时参数已经完整，所以这里换成 www 并只留导航需要的 q，不再跟第二跳。
 *
 * surl.amap.com 不能写进 hostnames：它要先联网解析才能拿到 wb 链接。
 */
export default {
  hostnames: ['amap.com', 'www.amap.com', 'wb.amap.com', 'ditu.amap.com'],
  patterns: [/^(www\.|wb\.|ditu\.)?amap\.com$/i],

  type: 'host_replace',
  newHost: 'www.amap.com',

  // q 是 "lat,lng,name"，导航只认它。
  keepParams: ['q'],
}
