import test from 'node:test';
import assert from 'node:assert/strict';
import { matchFrame, referencePixels } from '../src/plugins/skins/art-registration.js';

function art(width, height, transparent) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = 4 * (y * width + x);
    data[i] = (x * 9 + y * 3) % 256;
    data[i + 1] = (x * x + y * 7) % 256;
    data[i + 2] = (y * y + x * 4) % 256;
    data[i + 3] = transparent && (x < 16 || (x + 2 * y) % 21 === 0) ? 223 : 224;
  }
  return { data, width, height };
}

function crop(sample, x, y, height) {
  const width = 36, bytes = new Uint8ClampedArray(width * height * 4);
  for (let row = 0; row < height; row++) {
    const start = 4 * ((y + row) * sample.width + x);
    bytes.set(sample.data.subarray(start, start + width * 4), row * width * 4);
  }
  const ctx = { drawImage() {}, getImageData: () => ({ data: bytes, width, height }) };
  return referencePixels({ createElement: () => ({ getContext: () => ctx }) }, { naturalWidth: width, naturalHeight: height });
}

test('grid offset reuse preserves the reference search including alpha holes, edge crops and subject limits', () => {
  // Golden coordinates from the original full stride-7 scan and both fine passes.
  for (const [w, h, alpha, x, y, height, subject, expected] of [
    [94, 83, false, 35, 26, 36, undefined, [35.259105653, 30.079316701, 33.355838477, 33.355838477, 42.663732262]],
    [125, 102, true, 45, 32, 36, undefined, [45.420203189, 34.205477041, 35.659593621, 35.659593621, 39.693625859]],
    [128, 92, false, 40, 22, 20, { x: 52, y: 29, width: 3, height: 3 }, [39.852121628, 22.396258192, 35.722450846, 19.845806026, 0]],
    [100, 84, true, 64, 48, 36, undefined, [64.419367284, 48.419367284, 35.580632716, 35.580632716, 0]],
  ]) {
    const sample = art(w, h, alpha);
    const frame = matchFrame(sample, crop(sample, x, y, height), subject, 0, .06);
    const fields = [frame.x, frame.y, frame.width, frame.height, frame.error];
    assert.deepEqual(fields.map(n => Number(n.toFixed(9))), expected);
  }
});

test('equal scores keep the first candidate and transparent samples stop early', () => {
  const sample = art(90, 60, false);
  sample.data.fill(255);
  const ref = crop(sample, 10, 10, 36);
  assert.deepEqual(matchFrame(sample, ref, undefined, 60), { x: 0, y: 0, width: 60, height: 60, error: 0 });
  const point = ref.pixels[0];
  let reads = 0;
  const transparent = { ...sample, data: new Proxy(sample.data.fill(0), {
    get(target, key) { reads++; return target[key]; },
  }) };
  assert.equal(matchFrame(transparent, ref, undefined, 60), undefined);
  assert.ok(reads < 1000, 'rejected frames should not compare all their colors');
  assert.equal(ref.pixels[0], point);
});
