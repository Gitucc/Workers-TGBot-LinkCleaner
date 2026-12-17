import test from 'node:test'
import assert from 'node:assert/strict'
import { buildParamKeyboard } from '../src/bot/utils/keyboard.js'

const byteLength = (text) => new TextEncoder().encode(text).length

test('callback_data 不超过 64 字节，超长参数单独报出', () => {
  const longParam = 'a'.repeat(70)
  const { markup, skipped } = buildParamKeyboard([
    'spm',
    'utm_source',
    longParam,
  ])

  for (const button of markup.inline_keyboard.flat()) {
    assert.ok(byteLength(button.callback_data) <= 64)
  }
  assert.equal(markup.inline_keyboard.flat().length, 2)
  assert.deepEqual(skipped, [longParam])
})

test('全部参数超长时没有键盘，但报告被跳过的参数', () => {
  const longParam = 'b'.repeat(80)
  const { markup, skipped } = buildParamKeyboard([longParam])
  assert.equal(markup, null)
  assert.deepEqual(skipped, [longParam])
})

test('空参数不产生键盘也不产生告警', () => {
  const { markup, skipped } = buildParamKeyboard([])
  assert.equal(markup, null)
  assert.deepEqual(skipped, [])
})

test('重复参数只生成一个按钮或一条超长提示', () => {
  const long = 'x'.repeat(70)
  const { markup, skipped } = buildParamKeyboard(['tag', long, 'tag', long])
  assert.deepEqual(markup.inline_keyboard.flat(), [
    { text: 'tag', callback_data: 'keep:tag' },
  ])
  assert.deepEqual(skipped, [long])
})

test('按宽度分行', () => {
  const { markup } = buildParamKeyboard(['aaaa', 'bbbb', 'cccc'], 10)
  assert.equal(markup.inline_keyboard.length, 2)
})
