import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { cardFrameName, parseCardFrames, validateCardAtlas } from '../src/core/card-atlas.js';
import { materialFiles } from '../src/core/materials.js';
import { registerGoldenCardStyles } from '../src/plugins/card-styles-extra/golden/index.js';
import { replaceCards } from '../src/plugins/card-styles-extra/dafeiyu/coverage.js';
import { localCards } from '../src/plugins/card-styles-extra/dafeiyu/local-resources.js';
import { replaceCards as yjcm } from '../src/plugins/card-styles-extra/yjcm/differences.js';
import { cardAssetPath, publicCardAssets } from '../tools/microclient-max-assets.mjs';
import { exportCardAssets, verifiedCardFile } from '../tools/public-card-assets.mjs';
import { createMarketServer } from '../tools/market-server.mjs';
import { bundlePlugin, makePluginPackage } from '../tools/plugin-packages.mjs';
import { CardStyleRegistry } from '../src/core/card-styles.js';
import { ResourceScope } from '../src/core/resources.js';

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
  assert(previews.join('').length < 32 * 1024);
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

test('golden package keeps both code and the serialized UTF-8 package below 256000', async () => {
  const pkg = await makePluginPackage(await bundlePlugin('card-styles-extra'));
  assert(pkg.code.length < 256000);
  assert(Buffer.byteLength(JSON.stringify(pkg)) < 256000);
});

test('default dev market serves both actual indexes and eight digest-pinned pages', async t => {
  const market = await createMarketServer({ port: 0 });
  t.after(() => market.close());
  const entries = publicCardAssets.filter(spec => spec.url.includes('/golden/'));
  assert.equal(entries.length, 10);
  for (const spec of entries) {
    const url = market.url + '/' + cardAssetPath(spec.url);
    const response = await fetch(url, { headers: { Origin: 'https://web.sanguosha.com' } });
    assert.equal(response.status, 200, url);
    assert.equal(response.headers.get('access-control-allow-origin'), 'https://web.sanguosha.com');
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.equal(createHash('sha256').update(bytes).digest('hex'), spec.sha256, url);
  }
});

test('export works from both a checkout and a staged release, with credits for each family', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'sgs-card-export-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const root = resolve(import.meta.dirname, '..');
  await exportCardAssets(root, join(dir, 'release'));
  await exportCardAssets(dir, join(dir, 'result'));
  const folders = new Set();
  for (const item of publicCardAssets) {
    const path = cardAssetPath(item.url);
    assert.equal((await verifiedCardFile(join(dir, 'result'), path)).length, item.bytes);
    folders.add(path.slice(0, path.lastIndexOf('/')));
  }
  assert(folders.has('card-art/golden/1.0.0'));
  assert([...folders].some(path => path.startsWith('card-art/dafeiyu/')));
  for (const folder of folders) {
    const notice = await readFile(join(dir, 'result', folder, 'ATTRIBUTION.txt'), 'utf8');
    assert(notice.trim());
  }
  await assert.rejects(verifiedCardFile(root, 'card-art/golden/1.0.0/source.png'), /未登记/);
});

test('retaining a back releases its inactive face pages unless the catalog still uses them', t => {
  const values = new Map(), scope = new ResourceScope();
  const registry = new CardStyleRegistry({
    window: {}, document: {}, game: {}, scope,
    settings: { get: (key, fallback) => values.get(key) ?? fallback, set: (key, value) => values.set(key, value) },
  });
  t.after(() => scope.dispose());
  const [regular, extended] = styles('lite');
  for (const style of [regular, extended]) registry.register(style, 'card-styles-extra');
  const id = regular.id, events = [];
  const page = { controller: new AbortController(), data: { dispose: () => events.push('pages') } };
  registry.atlases.set(id, page);
  registry.atlases.set(extended.id, { controller: new AbortController(), data: { dispose() {} } });
  registry.images.set(id, { src: regular.atlas.backImage });
  registry.textures.set(id + ':back', { destroy: () => events.push('back') });
  registry.textures.set(id + ':card:Sha_png.png:93x130', { destroy: () => events.push('face') });
  values.set('cardFaceStyle', id); values.set('cardBackStyle', id);
  registry.previewCardAtlas(id);
  registry.selectSide('face', extended.id);
  assert.deepEqual(events, []);
  registry.previewCardAtlas('');
  assert.deepEqual(events, ['pages', 'face']);
  assert(page.controller.signal.aborted);
  assert.deepEqual([...registry.atlases.keys()], [extended.id]);
  assert(registry.images.has(id));
  registry.selectSide('back', '');
  assert.deepEqual(events, ['pages', 'face', 'back']);
  assert(!registry.images.has(id));
});
