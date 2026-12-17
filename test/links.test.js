import test from 'node:test'
import assert from 'node:assert/strict'
import { extractLinks } from '../src/shared/links.js'

test('识别普通链接', () => {
  assert.deepEqual(extractLinks('看这个 https://example.com/a'), [
    'https://example.com/a',
  ])
})

test('识别超过 6 字符的新顶级域', () => {
  assert.deepEqual(extractLinks('https://example.software/page'), [
    'https://example.software/page',
  ])
  assert.deepEqual(extractLinks('https://example.solutions/x'), [
    'https://example.solutions/x',
  ])
})

test('中文域名按标签识别', () => {
  assert.deepEqual(extractLinks('https://中文域名.com/'), [
    'https://中文域名.com/',
  ])
})

test('中文路径、参数和锚点保留原文', () => {
  const map = 'https://map.baidu.com/?from=share&wd=台北'
  const file = 'https://example.com/文档/说明.html#章节'
  assert.deepEqual(extractLinks(`看看${map}，还有${file}。`), [map, file])
})

test('Telegram URL 实体按 UTF-16 偏移提取，保留链接内标点并排除后续文字', () => {
  const first = 'https://a.com/中文（标题）'
  const second = 'https://b.com/文档'
  const text = `👍${first}看这里 ${second}请查收`
  const entities = [first, second].map((link) => ({
    type: 'url',
    offset: text.indexOf(link),
    length: link.length,
  }))
  assert.deepEqual(extractLinks(text, entities), [first, second])
})

test('非链接实体不影响普通文本里的 HTTP 链接', () => {
  const link = 'https://example.com/中文'
  assert.deepEqual(
    extractLinks(`看 ${link}`, [{ type: 'bold', offset: 0, length: 1 }]),
    [link],
  )
})

test('中文句子里的多条链接不被粘连', () => {
  assert.deepEqual(extractLinks('看看https://a.com/x和https://b.com/y'), [
    'https://a.com/x',
    'https://b.com/y',
  ])
})

test('剥离句末标点', () => {
  assert.deepEqual(extractLinks('结尾 https://a.com/x。'), ['https://a.com/x'])
  assert.deepEqual(extractLinks('(https://a.com/x)'), ['https://a.com/x'])
})

test('保留查询串与锚点', () => {
  assert.deepEqual(extractLinks('https://a.com/x?b=1#c'), [
    'https://a.com/x?b=1#c',
  ])
})

test('无链接时返回空数组', () => {
  assert.deepEqual(extractLinks('没有链接'), [])
  assert.deepEqual(extractLinks(undefined), [])
})
