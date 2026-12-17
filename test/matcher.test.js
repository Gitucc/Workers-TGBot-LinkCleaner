import test from 'node:test'
import assert from 'node:assert/strict'
import { findRule, matchesPath, applyRule } from '../src/core/rules/matcher.js'

function run(link) {
  const url = new URL(link)
  const rule = findRule(url.hostname)
  if (!rule || !matchesPath(rule, url)) return link
  return applyRule(url, rule)
}

test('Twitter 转为 fixupx 并清空参数', () => {
  assert.equal(
    run('https://x.com/a/status/1?s=20&t=abc'),
    'https://fixupx.com/a/status/1',
  )
})

test('非 status 路径不转换', () => {
  assert.equal(run('https://x.com/someone'), 'https://x.com/someone')
})

test('淘宝只保留 id 类参数', () => {
  assert.equal(
    run('https://item.taobao.com/item.htm?id=152&price=200&spm=abc'),
    'https://item.taobao.com/item.htm?id=152',
  )
})

test('京东移动端换域并改写路径', () => {
  assert.equal(
    run('https://item.m.jd.com/product/123.html?x=1'),
    'https://item.jd.com/123.html',
  )
})

test('B 站保留 p 与 t', () => {
  assert.equal(
    run('https://www.bilibili.com/video/BV1x?p=2&utm_source=share'),
    'https://www.bilibili.com/video/BV1x?p=2',
  )
})

test('未知域名不套用规则', () => {
  assert.equal(
    run('https://example.com/a?utm_source=x'),
    'https://example.com/a?utm_source=x',
  )
})

test('coolapk 的 /link 包装链接原样放过', () => {
  assert.equal(
    run('https://www.coolapk.com/link?url=https%3A%2F%2Fexample.com%2Fa'),
    'https://www.coolapk.com/link?url=https%3A%2F%2Fexample.com%2Fa',
  )
  assert.equal(
    run('https://www.coolapk.com/feed/14640271?shareKey=abc'),
    'https://www.coolapk1s.com/feed/14640271',
  )
})

test('B 站短链与移动端视频都保留播放参数', () => {
  assert.equal(
    run('https://b23.tv/AbCdEf?share=1&p=2'),
    'https://b23.tv/AbCdEf?p=2',
  )
  assert.equal(
    run('https://m.bilibili.com/video/BV1x?p=2&vd_source=abc'),
    'https://m.bilibili.com/video/BV1x?p=2',
  )
})

test('非视频页不套用视频参数白名单', () => {
  for (const link of [
    'https://www.bilibili.com/list/watchlater?bvid=BV123',
    'https://www.youtube.com/results?search_query=cats&si=abc',
  ]) {
    assert.equal(run(link), link)
  }
})

test('搜索页保留搜索词，分享页仍按站点规则清理', () => {
  for (const link of [
    'https://www.xiaohongshu.com/search_result?keyword=books',
    'https://mobile.yangkeduo.com/search_result.html?search_key=books',
    'https://www.amap.com/search?query=books',
  ]) {
    assert.equal(run(link), link)
  }
  for (const link of [
    'https://www.xiaohongshu.com/discovery/item/123?xsec_token=abc',
    'https://mobile.yangkeduo.com/goods.html?goods_id=123',
    'https://www.amap.com/?q=123',
  ]) {
    assert.equal(run(`${link}&source=share`), link)
  }
})

test('YouTube 视频、播放列表和短链保留播放参数', () => {
  for (const link of [
    'https://www.youtube.com/watch?v=abc',
    'https://youtube.com/shorts/abc?t=1',
    'https://www.youtube.com/playlist?list=xyz',
    'https://youtu.be/abc?t=1',
  ]) {
    assert.equal(run(`${link}&si=share`), link)
  }
})
