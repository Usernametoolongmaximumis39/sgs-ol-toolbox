import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { cardFrameName, parseCardFrames, validateCardAtlas } from '../src/core/card-atlas.js';
import { materialFiles } from '../src/core/materials.js';
import { registerGoldenCardStyles } from '../src/plugins/card-styles-extra/golden/index.js';
import { replaceCards } from '../src/plugins/card-styles-extra/dafeiyu/coverage.js';
import { localCards } from '../src/plugins/card-styles-extra/dafeiyu/local-resources.js';
import { replaceCards as yjcm } from '../src/plugins/card-styles-extra/yjcm/differences.js';
import { cardAssetPath, publicCardAssets } from '../tools/microclient-max-assets.mjs';

function styles(distribution) {
  const list = [];
  registerGoldenCardStyles({ core: { distribution }, cardStyles: { register: style => list.push(style) } });
  return list;
}

test('golden editions share five sheets, offer one independent back and keep dev traffic local', () => {
  const [regular, extended] = styles('lite');
  assert.deepEqual([regular.id, extended.id], ['card-styles-extra.golden', 'card-styles-extra.golden-extended']);
  assert.equal(regular.backName, '黄金 · 祥云');
  assert.equal(extended.atlas.backImage, undefined);
  const previews = [regular.atlas.previewImage, extended.atlas.previewImage, regular.atlas.backImage];
  for (const image of previews) assert.match(image, /^data:image\/webp;base64,/);
  assert(previews.join('').length < 96 * 1024);
  assert.equal(regular.atlas.pages.length, 5);
  assert.equal(extended.atlas.pages.length, 8);
  assert.deepEqual(regular.atlas.pages, extended.atlas.pages.slice(0, 5));
  const specs = ({ atlas }) => [atlas.index, ...atlas.pages];
  const dev = styles('dev').flatMap(specs);
  const catalog = materialFiles({ assets: publicCardAssets });
  assert.equal(catalog.filter(file => file.url.includes('/card-art/golden/')).length, 10);
  [regular, extended].flatMap(specs).forEach((spec, i) => {
    assert.equal(new URL(spec.url).origin, 'https://raw.githubusercontent.com');
    assert.deepEqual(dev[i], { ...spec, url: 'http://127.0.0.1:17321/' + cardAssetPath(spec.url) });
    assert.deepEqual(publicCardAssets.filter(item => item.url === spec.url), [spec]);
  });
});

async function verified(spec) {
  const file = cardAssetPath(spec.url);
  const data = await readFile(new URL('../' + file, import.meta.url));
  assert.equal(data.length, spec.bytes, file);
  assert.equal(createHash('sha256').update(data).digest('hex'), spec.sha256, file);
  return data;
}

test('golden assets match their digests, card names and physical 3x frame bounds', async () => {
  const [regular, extended] = styles('full');
  const pages = [];
  for (const spec of extended.atlas.pages) {
    const png = await verified(spec);
    assert(png.length <= 8 * 1024 * 1024);
    assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a');
    const width = png.readUInt32BE(16), height = png.readUInt32BE(20);
    assert(width <= 4096 && height <= 4096);
    pages.push({ width, height });
  }
  async function frames({ atlas }, count) {
    const descriptor = validateCardAtlas(atlas);
    assert.equal(descriptor.pixelRatio, 3);
    assert.equal(descriptor.replaceCards, null);
    const data = await verified(atlas.index);
    assert(data.length <= 512 * 1024);
    const index = JSON.parse(data);
    assert.equal(Object.keys(index.frames).length, count);
    const result = parseCardFrames(index, pages.slice(0, atlas.pages.length), descriptor);
    assert.equal(result.size, count);
    assert(result.has(cardFrameName(descriptor.preview)));
    const slots = new Set();
    for (const [name, frame] of result) {
      assert(frame.label, name);
      slots.add([frame.idx, frame.x, frame.y].join('/'));
    }
    assert.equal(slots.size, count);
    return result;
  }
  const common = await frames(regular, 135);
  const all = await frames(extended, 221);
  const expected = [...replaceCards, ...localCards.map(item => item.name), ...yjcm.miao, ...yjcm.zhuzhuxia];
  assert.deepEqual(new Set(common.keys()), new Set(expected.map(cardFrameName)));
  for (const [key, frame] of common) assert.deepEqual(all.get(key), frame, key);
  assert.equal(common.get(cardFrameName('CadjTreasure')).label, '长安大舰 · 宝物');
  assert(!common.has(cardFrameName('AoZhanShaShan')));
  assert(all.has(cardFrameName('AoZhanShaShan')));
  assert(!all.has(cardFrameName('Activity2026')));
});
