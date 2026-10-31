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
