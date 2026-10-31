import test from 'node:test'
import assert from 'node:assert/strict'
import { applyTrackingParamRules } from '../src/core/trackingFilter.js'

function fakeDb(rows) {
  return {
    prepare(sql) {
      assert.match(sql, /FROM adguard_rules/)
      return { bind: () => ({ all: async () => ({ results: rows }) }) }
    },
  }
}

function rule(overrides) {
  return {
    domain: 'global',
    path_pattern: null,
    param_name: 'utm_source',
    rule_type: 0,
    is_regex: 0,
    ...overrides,
  }
}

test('删除命中的参数', async () => {
  const url = await applyTrackingParamRules(
    new URL('https://example.com/a?utm_source=x&keep=1'),
    fakeDb([rule({})]),
  )
  assert.equal(url, 'https://example.com/a?keep=1')
})

test('白名单优先于删除', async () => {
  const url = await applyTrackingParamRules(
    new URL('https://example.com/a?fbclid=x'),
    fakeDb([
      rule({ domain: 'example.com', param_name: 'fbclid' }),
      rule({ domain: 'example.com', param_name: 'fbclid', rule_type: 1 }),
    ]),
  )
  assert.equal(url, 'https://example.com/a?fbclid=x')
})

test('星号规则清空全部参数', async () => {
  const url = await applyTrackingParamRules(
    new URL('https://example.com/a?x=1&y=2'),
    fakeDb([rule({ domain: 'example.com', param_name: '*' })]),
  )
  assert.equal(url, 'https://example.com/a')
})

test('星号规则下白名单仍然生效', async () => {
  const url = await applyTrackingParamRules(
    new URL('https://example.com/a?x=1&y=2'),
    fakeDb([
      rule({ domain: 'example.com', param_name: '*' }),
      rule({ domain: 'example.com', param_name: 'y', rule_type: 1 }),
    ]),
  )
  assert.equal(url, 'https://example.com/a?y=2')
})

test('路径不匹配时跳过', async () => {
  const url = await applyTrackingParamRules(
    new URL('https://example.com/other?utm_source=x'),
    fakeDb([rule({ domain: 'example.com', path_pattern: '/share/' })]),
  )
  assert.equal(url, 'https://example.com/other?utm_source=x')
})

test('正则规则按名匹配', async () => {
  const url = await applyTrackingParamRules(
    new URL('https://example.com/a?__s=abcdef&ok=1'),
    fakeDb([
      rule({ domain: 'example.com', param_name: '/^__s$/', is_regex: 1 }),
    ]),
  )
  assert.equal(url, 'https://example.com/a?ok=1')
})

test('子域名命中父域规则', async () => {
  const url = await applyTrackingParamRules(
    new URL('https://m.example.com/a?utm_source=x'),
    fakeDb([rule({ domain: 'example.com' })]),
  )
  assert.equal(url, 'https://m.example.com/a')
})

test('无规则时原样返回', async () => {
  const input = 'https://example.com/a?utm_source=x'
  assert.equal(await applyTrackingParamRules(new URL(input), fakeDb([])), input)
})

test('查询失败时保留原样', async () => {
  const input = 'https://example.com/a?utm_source=x'
  const brokenDb = {
    prepare: () => ({
      bind: () => ({
        all: async () => {
          throw new Error('D1 down')
        },
      }),
    }),
  }
  assert.equal(await applyTrackingParamRules(new URL(input), brokenDb), input)
})
