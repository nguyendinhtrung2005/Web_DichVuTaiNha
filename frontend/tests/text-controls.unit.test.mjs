import test from 'node:test'
import assert from 'node:assert/strict'
import { hasAsciiControl } from '../packages/core/src/text-controls.mjs'

test('frontend text contracts preserve every ASCII control boundary and multiline exception', () => {
  for (let code = 0; code <= 255; code++) {
    const value = 'a' + String.fromCharCode(code) + 'z'
    assert.equal(hasAsciiControl(value), code < 32 || code === 127, String(code))
    assert.equal(hasAsciiControl(value, { allowWhitespace: true }), code < 32 && ![9, 10, 13].includes(code) || code === 127, String(code))
    assert.equal(hasAsciiControl(value, { allowWhitespace: true, includeDelete: false }), code < 32 && ![9, 10, 13].includes(code), String(code))
  }
  assert.equal(hasAsciiControl('Tiếng Việt 😀'), false)
})
