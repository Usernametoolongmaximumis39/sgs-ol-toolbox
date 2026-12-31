import test from 'node:test';
import assert from 'node:assert/strict';
import { fullStamp } from '../tools/full-time.mjs';
import { CORE_VERSION } from '../src/core/version.js';
import { buildWindow, verifiedBuildTime, WEEK } from '../src/shared/full-time.js';

test('Full timestamps bind the release, target and exact millisecond', async () => {
  for (const micro of [false, true]) {
    const stamp = await fullStamp(micro);
    assert.equal(verifiedBuildTime(stamp, CORE_VERSION, micro), stamp.at);
    assert.equal(verifiedBuildTime(stamp, CORE_VERSION, !micro), 0);
    assert.equal(verifiedBuildTime(stamp, CORE_VERSION + '.1', micro), 0);
    for (const invalid of [null, { ...stamp, at: stamp.at + 1 }, { ...stamp, signature: '0'.repeat(128) }]) {
      assert.equal(verifiedBuildTime(invalid, CORE_VERSION, micro), 0);
    }
  }
});

test('server clock is required, excludes future builds and cannot renew after rollback', () => {
  const at = 1800000000000;
  let seconds, elapsed = 0;
  const remaining = buildWindow(at, () => seconds, () => elapsed);
  assert.equal(remaining(), 0);
  seconds = at / 1000 - 10;
  assert.equal(remaining(), 0);
  seconds += 10;
  assert.equal(remaining(), WEEK);
  seconds -= 10;
  elapsed = WEEK - 1;
  assert.equal(remaining(), 1);
  elapsed++;
  assert.equal(remaining(), 0);
  seconds += 20;
  assert.equal(remaining(), 0);
});
