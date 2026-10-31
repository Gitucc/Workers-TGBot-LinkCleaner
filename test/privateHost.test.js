import test from 'node:test'
import assert from 'node:assert/strict'
import { isPrivateHost } from '../src/core/privateHost.js'

function blocked(url) {
  return isPrivateHost(new URL(url).hostname)
}

test('拦截 IPv6 回环与唯一本地地址', () => {
  assert.equal(blocked('http://[::1]/'), true)
  assert.equal(blocked('http://[::]/'), true)
  assert.equal(blocked('http://[fd00::1]/'), true)
  assert.equal(blocked('http://[fe80::1]/'), true)
})

test('拦截 IPv4 映射的私有地址', () => {
  assert.equal(blocked('http://[::ffff:127.0.0.1]/'), true)
  assert.equal(blocked('http://[::ffff:169.254.169.254]/'), true)
})

test('拦截 IPv4 私有网段', () => {
  for (const url of [
    'http://127.0.0.2/',
    'http://10.1.2.3/',
    'http://172.20.1.1/',
    'http://192.168.1.1/',
    'http://169.254.169.254/',
    'http://100.64.0.1/',
    'http://0.0.0.0/',
  ]) {
    assert.equal(blocked(url), true, url)
  }
})

test('规范化后的十进制与十六进制回环地址同样拦截', () => {
  assert.equal(blocked('http://2130706433/'), true)
  assert.equal(blocked('http://0x7f000001/'), true)
})

test('放过公网地址', () => {
  assert.equal(blocked('http://example.com/'), false)
  assert.equal(blocked('http://8.8.8.8/'), false)
  assert.equal(blocked('http://172.32.0.1/'), false)
  assert.equal(blocked('http://[2001:4860:4860::8888]/'), false)
})
