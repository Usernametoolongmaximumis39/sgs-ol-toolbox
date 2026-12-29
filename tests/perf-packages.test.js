import test from 'node:test';
import assert from 'node:assert/strict';
import { packageArchiveBytes } from '../src/core/packages.js';

function setDecoder(t, value) {
  const previous = Object.getOwnPropertyDescriptor(Uint8Array, 'fromBase64');
  Object.defineProperty(Uint8Array, 'fromBase64', { value, configurable: true });
  t.after(() => {
    if (previous) Object.defineProperty(Uint8Array, 'fromBase64', previous);
    else delete Uint8Array.fromBase64;
  });
}

test('package archives use the direct byte decoder without an intermediate binary string', t => {
  const expected = Uint8Array.of(0, 255, 254, 128);
  setDecoder(t, encoded => {
    if (encoded === '???') throw new SyntaxError('bad archive');
    assert.equal(encoded, 'AP/+gA==');
    return expected;
  });
  t.mock.method(globalThis, 'atob', () => assert.fail('unexpected binary string conversion'));
  assert.equal(packageArchiveBytes('AP/+gA=='), expected);
  assert.throws(() => packageArchiveBytes('???'), /bad archive/);
});

test('older clients decode every byte and padding length without an array of characters', t => {
  setDecoder(t, undefined);
  const bytes = Uint8Array.from({ length: 3 * 65536 + 2 }, (_, i) => i & 255);
  t.mock.method(Uint8Array, 'from', () => assert.fail('unexpected per-character conversion'));
  for (const end of [0, bytes.length - 2, bytes.length - 1, bytes.length]) {
    const expected = bytes.subarray(0, end);
    assert.deepEqual(packageArchiveBytes(Buffer.from(expected).toString('base64')), expected);
  }
  assert.throws(() => packageArchiveBytes('???'));
});
