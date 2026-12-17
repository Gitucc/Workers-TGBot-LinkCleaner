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

test('保留路径前缀', () => {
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

test('~ 前缀原样保留，表示除它之外全删', () => {
  const [rule] = parseRule('$removeparam=~/^(primer|subset_id)=/')
  assert.equal(rule.param_name, '~/^(primer|subset_id)=/')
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
  const rules = parseRule('$removeparam=x,domain=a.com|~b.com')
  assert.deepEqual(rules.map((rule) => [rule.domain, rule.rule_type]).sort(), [
    ['a.com', 0],
    ['b.com', 1],
  ])
})

test('规则自带主机时不被 domain= 放大到全站', () => {
  const rules = parseRule(
    '||use.typekit.net^$font,removeparam=~/^(primer|subset_id)=/,domain=~fonts.adobe.com',
  )
  assert.deepEqual(
    rules.map((rule) => [rule.domain, rule.rule_type]),
    [
      ['use.typekit.net', 0],
      ['fonts.adobe.com', 1],
    ],
  )
})

test('@@ 规则解析为白名单', () => {
  assert.equal(parseRule('@@||example.com^$removeparam=x')[0].rule_type, 1)
})

test('@@ 不带值解析成整站豁免', () => {
  assert.deepEqual(parseRule('@@||xe.com^$removeparam'), [
    {
      domain: 'xe.com',
      path_pattern: null,
      param_name: '*',
      rule_type: 1,
      is_regex: 0,
    },
  ])
})

test('无法映射到域名的查询串模式被跳过', () => {
  assert.deepEqual(parseRule('click_id=*&uclickhash=$removeparam'), [])
  assert.deepEqual(parseRule('/?affijet-click=$removeparam'), [])
})

test('路径带通配或分隔符的规则直接丢弃', () => {
  assert.deepEqual(parseRule('||videoproc.com/*install/$removeparam'), [])
  assert.deepEqual(
    parseRule('||sciencedirect.com/*?via%3D$removeparam=/^via%3D/'),
    [],
  )
})

test('域名带通配或尾点的规则直接丢弃', () => {
  assert.deepEqual(parseRule('||amazon.*$removeparam=tag'), [])
  assert.deepEqual(parseRule('||zalando.$removeparam=/^cd\d+/'), [])
})

test('路径末尾的分隔符 ^ 被剥掉', () => {
  assert.equal(
    parseRule('@@/embed/comments^$removeparam')[0].path_pattern,
    '/embed/comments',
  )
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

test('上游 __s 规则的转义逗号用于正则量词，后续域名例外仍生效', () => {
  const [rule, exception] = parseRule(
    '$removeparam=/^__s=[A-Za-z0-9]{6\\,}/,domain=~univis.uni-bamberg.de',
  )
  const regex = compileRuleRegex(rule.param_name)
  assert.equal(regex.test('__s=ABC12'), false)
  assert.equal(regex.test('__s=ABC123'), true)
  assert.equal(regex.test('__s=ABC12345'), true)
  assert.equal(exception.domain, 'univis.uni-bamberg.de')
  assert.equal(exception.rule_type, 1)
})
