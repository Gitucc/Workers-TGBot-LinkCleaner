export default {
  hostnames: ['map.baidu.com', 'www.map.baidu.com'],
  type: 'param_clean',
  // 页面还在用的参数：s 加密串、uid 地点 ID、latlng 坐标、c/wd/qt 城市/搜索词/查询类型、b/l 缩放。
  keepParams: [
    's',
    'newmap',
    'uid',
    'latlng',
    'sharecallbackflag',
    'shareurl',
    'poiShareUid',
    'c',
    'wd',
    'qt',
    'nb_x',
    'nb_y',
    'center_rank',
    'b',
    'l',
  ],
}
