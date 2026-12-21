import test from 'node:test';
import assert from 'node:assert/strict';
import { hasAsciiControl, text } from '../shared/validation.js';

test('single-line validation rejects exactly ASCII controls and DEL', () => {
  for (let code = 0; code < 256; code++) {
    assert.equal(hasAsciiControl('a' + String.fromCharCode(code) + 'b'), code < 32 || code === 127, 'code ' + code);
  }
  assert.equal(hasAsciiControl('Tên hợp lệ 🧹'), false);
});

test('multiline text preserves the existing tab/newline/CR allowlist', () => {
  for (let code = 0; code < 256; code++) {
    assert.equal(hasAsciiControl(String.fromCharCode(code), { allowWhitespace: true }), (code < 32 && ![9, 10, 13].includes(code)) || code === 127);
  }
  assert.equal(text('a\tb\nc\rd', 'comment'), 'a\tb\nc\rd');
  for (const code of [0, 8, 11, 12, 14, 31, 127]) assert.throws(() => text('a' + String.fromCharCode(code) + 'b', 'comment'), { code: 'INVALID_INPUT' });
});

test('bank configuration can preserve its existing C0-only contract', () => {
  for (let code = 0; code < 256; code++) assert.equal(hasAsciiControl(String.fromCharCode(code), { includeDelete: false }), code < 32);
});
