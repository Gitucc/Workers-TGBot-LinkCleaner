import test from 'node:test'
import assert from 'node:assert/strict'
import { parseRule, compileRuleRegex } from '../src/core/adguard/parser.js'

test('解析基础的 removeparam', () => {
  assert.deepEqual(parseRule('||example.com^$removeparam=fbclid'), [
    {
      domain: 'example.com',
      path_pattern: null,
      param_name: 'fbclid',
      rule_type: 0,
      is_regex: 0,
    },
  ])
})

test('removeparam 不带值时表示清空全部参数', () => {
  assert.deepEqual(parseRule('||777casino.top^$removeparam'), [
    {
      domain: '777casino.top',
      path_pattern: null,
      param_name: '*',
      rule_type: 0,
      is_regex: 0,
    },
  ])
})

test('保留 ^ 之后的路径', () => {
  assert.equal(
    parseRule('||casino.ua/short-register/$removeparam')[0].path_pattern,
    '/short-register/',
  )
})

test('removeparam 前还有其他修饰符时仍能解析', () => {
  const [rule] = parseRule('$font,removeparam=/^primer$/')
  assert.equal(rule.param_name, '/^primer$/')
  assert.equal(rule.is_regex, 1)
})

test('剥离 ~ 正则前缀', () => {
  const [rule] = parseRule('$removeparam=~/^(primer|subset_id)=/')
  assert.equal(rule.param_name, '/^(primer|subset_id)=/')
  assert.equal(rule.is_regex, 1)
})

test('只有排除域名时补出全局规则', () => {
  const rules = parseRule('$removeparam=fbclid,domain=~only.com')
  assert.deepEqual(
    rules.map((rule) => [rule.domain, rule.rule_type]),
    [
      ['global', 0],
      ['only.com', 1],
    ],
  )
})

test('同时含正向与排除域名', () => {
  const rules = parseRule('||example.com^$removeparam=x,domain=a.com|~b.com')
  assert.deepEqual(rules.map((rule) => [rule.domain, rule.rule_type]).sort(), [
    ['a.com', 0],
    ['b.com', 1],
  ])
})

test('@@ 规则解析为白名单', () => {
  assert.equal(parseRule('@@||example.com^$removeparam=x')[0].rule_type, 1)
})

test('无法映射到域名的查询串模式被跳过', () => {
  assert.deepEqual(parseRule('click_id=*&uclickhash=$removeparam'), [])
})

test('忽略注释与空行', () => {
  assert.deepEqual(parseRule('! comment'), [])
  assert.deepEqual(parseRule(''), [])
})

test('compileRuleRegex 剥离 g 与 y 标志', () => {
  const regex = compileRuleRegex('/abc/gi')
  assert.equal(regex.global, false)
  assert.equal(regex.ignoreCase, true)
})
