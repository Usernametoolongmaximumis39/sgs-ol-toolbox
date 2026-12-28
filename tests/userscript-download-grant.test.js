import test from 'node:test';
import assert from 'node:assert/strict';
import { downloadGrantUntil } from '../src/core/userscript.js';

test('stable access keeps the mobile skin download bridge open until suspend', () => {
  const now = 1_800_000_000_000;
  assert.equal(downloadGrantUntil(true, now), Number.POSITIVE_INFINITY);
  assert.equal(now + 36_000 >= downloadGrantUntil(true, now), false);
  assert.equal(now + 3_600_000 >= downloadGrantUntil(true, now), false);
});

test('beta access follows ticket seconds instead of a 36 second download window', () => {
  const now = 1_800_000_000_000;
  assert.equal(downloadGrantUntil({ beta: 'active', seconds: 3600 }, now), now + 3_600_000);
  assert.equal(downloadGrantUntil({ beta: 'active', seconds: 36 }, now), now + 36_000);
  assert.equal(downloadGrantUntil({ beta: 'active', seconds: 0 }, now), 0);
  assert.equal(downloadGrantUntil({ beta: 'lapsed', seconds: 0 }, now), 0);
});

test('failed or missing access does not open the download bridge', () => {
  assert.equal(downloadGrantUntil(false), 0);
  assert.equal(downloadGrantUntil(undefined), 0);
  assert.equal(downloadGrantUntil({ beta: 'pending', seconds: 30 }), 0);
});
