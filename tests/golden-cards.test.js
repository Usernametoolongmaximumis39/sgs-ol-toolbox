import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve, basename } from 'node:path';
import { validateCardAtlas, loadAtlasPicture, loadCardAtlas, parseCardFrames, cardFrameName } from '../src/core/card-atlas.js';
import { materialFiles } from '../src/core/materials.js';
import { registerGoldenCardStyles } from '../src/plugins/card-styles-extra/golden/index.js';
import { root, revision, pages, backAsset, regularPreview, extendedPreview, regularIndex, extendedIndex } from '../src/plugins/card-styles-extra/golden/resources.js';
import { replaceCards } from '../src/plugins/card-styles-extra/dafeiyu/coverage.js';
import { localCards } from '../src/plugins/card-styles-extra/dafeiyu/local-resources.js';
import { replaceCards as yjcm } from '../src/plugins/card-styles-extra/yjcm/differences.js';
import { publicCardAssets } from '../tools/microclient-max-assets.mjs';
import { bundlePlugin, makePluginPackage } from '../tools/plugin-packages.mjs';
import { CardStyleRegistry } from '../src/core/card-styles.js';
import { ResourceScope } from '../src/core/resources.js';

const specs = [regularIndex, extendedIndex, ...pages, backAsset, regularPreview, extendedPreview];
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

function styles(distribution) {
  const list = [];
  registerGoldenCardStyles({ core: { distribution }, cardStyles: { register: style => list.push(style) } });
  return list;
}

test('golden assets are pinned to a separate repository and absent from public and Max bundles', async () => {
  const [regular, extended] = styles('lite');
  assert.deepEqual(styles('dev'), [regular, extended]);
  assert.deepEqual(styles('full'), [regular, extended]);
  assert.match(revision, /^[a-f0-9]{40}$/);
  assert.equal(root, 'https://raw.githubusercontent.com/dafeiyu-6668/sgs-golden-cards/' + revision + '/1.0.0/');
  assert.equal(new Set(specs.map(item => item.url)).size, 13);
  const catalog = materialFiles({ assets: publicCardAssets });
  for (const asset of specs) {
    assert(asset.url.startsWith(root));
    assert.match(asset.sha256, /^[a-f0-9]{64}$/);
    assert(asset.bytes > 0 && asset.bytes <= 8 * 1024 * 1024);
    assert(!catalog.some(item => item.sha256 === asset.sha256 || item.url === asset.url));
  }
  assert.deepEqual([regular.id, extended.id], ['card-styles-extra.golden', 'card-styles-extra.golden-extended']);
  assert.equal(regular.backName, '黄金 · 祥云');
  assert.equal(extended.atlas.backAsset, undefined);
  assert.equal(regular.atlas.backAsset, backAsset);
  assert.deepEqual(regular.atlas.pages, extended.atlas.pages.slice(0, 5));
  assert.equal(extended.atlas.pages.length, 8);
  for (const [style, size] of [[regular, '32.2'], [extended, '54.3']]) {
    assert.equal(style.atlas.previewImage, undefined);
    assert.equal(style.atlas.backImage, undefined);
    assert.equal((validateCardAtlas(style.atlas).faceBytes / 1048576).toFixed(1), size);
  }
  const bundle = await bundlePlugin('card-styles-extra');
  const packet = await makePluginPackage(bundle);
  assert(packet.code.length < 256000 && Buffer.byteLength(JSON.stringify(packet)) < 256000);
  for (const path of bundle.inputs.filter(path => path.includes('/golden/'))) {
    assert.doesNotMatch(await readFile(path, 'utf8'), /data:image|;base64,/);
  }
});

test('golden picture validation rejects invalid sizes, conflicting sources, bad digests and invalid dimensions', async () => {
  const a = styles('lite')[0].atlas;
  for (const patch of [{ backAsset: { ...backAsset, bytes: 1048577 } }, { backAsset: { ...backAsset, sha256: 'wrong' } },
    { previewAsset: { ...regularPreview, bytes: 0 } }, { pages: [{ ...pages[0], bytes: -1 }] },
    { backImage: 'data:image/webp;base64,AAAA' }]) assert.throws(() => validateCardAtlas({ ...a, ...patch }));
  const data = Buffer.from('RIFFxxxxWEBP'), signal = new AbortController().signal;
  const spec = { url: 'https://example.org/card.webp', bytes: data.length, sha256: digest(data) };
  let closed = 0;
  const win = { fetch: async () => new Response(data), Blob, crypto: globalThis.crypto,
    createImageBitmap: async () => ({ width: 1, height: 1, close() { closed++; } }) };
  await assert.rejects(loadAtlasPicture(win, { ...spec, sha256: '0'.repeat(64) }, signal, true), /SHA-256/);
  assert.equal(closed, 0);
  await assert.rejects(loadAtlasPicture(win, spec, signal, true), /尺寸/);
  assert.equal(closed, 1);
});

test('golden image downloads are cancelled on deselection and stale results never become visible', async t => {
  const scope = new ResourceScope(), values = new Map(), requests = [];
  const registry = new CardStyleRegistry({
    window: { fetch: (url, { signal }) => new Promise((_resolve, reject) => {
      requests.push([url, signal]);
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    }) }, document: {}, game: {}, scope,
    settings: { get: (k, d) => values.get(k) ?? d, set: (k, v) => values.set(k, v) },
  });
  t.after(() => scope.dispose());
  const [style] = styles('lite');
  registry.register(style, 'card-styles-extra');
  assert.equal(registry.preview(registry.list()[0], true), null);
  assert.equal(requests.length, 0);
  registry.selectSide('back', style.id);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(requests.map(r => r[0]), [backAsset.url]);
  registry.selectSide('back', '');
  assert.equal(requests[0][1].aborted, true);
  assert.equal(registry.pictures.size, 0);
  assert.equal(registry.atlases.size, 0);
});

test('large third-party sheets use one anonymous request and reject corrupt bytes before decode', async () => {
  const sheet = Buffer.alloc(600 * 1024);
  sheet.set([137, 80, 78, 71]);
  sheet.writeUInt32BE(405, 16); sheet.writeUInt32BE(570, 20);
  const index = Buffer.from(JSON.stringify({ meta: { image: 'cards.png' }, frames: {
    'Sha_png.png': { frame: { x: 0, y: 0, w: 405, h: 570 }, sourceSize: { w: 405, h: 570 }, spriteSourceSize: { x: 0, y: 0 } },
  } }));
  const spec = (name, bytes) => ({ url: root + name, sha256: digest(bytes), bytes: bytes.length });
  const descriptor = validateCardAtlas({ ...styles('lite')[0].atlas, index: spec('test.atlas', index), pages: [spec('cards.png', sheet)] });
  const requests = [], signal = new AbortController().signal;
  let decodes = 0;
  const win = { Blob, crypto: globalThis.crypto, async fetch(url, options) {
    assert.equal(options.credentials, 'omit'); assert.equal(options.redirect, 'error');
    assert.equal(options.referrerPolicy, 'no-referrer');
    assert.equal(new Headers(options.headers).has('Range'), false);
    requests.push(url);
    const bytes = url.endsWith('.atlas') ? index : sheet;
    return new Response(bytes, { headers: { 'Content-Length': String(bytes.length) } });
  }, async createImageBitmap() { decodes++; return { width: 405, height: 570, close() {} }; } };
  const loaded = await loadCardAtlas(win, descriptor, signal);
  assert.equal(loaded.frames.size, 1); loaded.dispose();
  assert.deepEqual(requests, [descriptor.index.url, descriptor.pages[0].url]);
  sheet[100] = 1;
  await assert.rejects(loadCardAtlas(win, descriptor, signal), /SHA-256/);
  assert.equal(decodes, 1);
});

// CI and public builds need no external files. Opt in with a copy of the pinned version.
const assetDir = process.env.SGS_GOLDEN_ASSETS;
async function verified(spec) {
  const file = basename(spec.url);
  const data = await readFile(resolve(assetDir, file));
  assert.equal(data.length, spec.bytes, file);
  assert.equal(digest(data), spec.sha256, file);
  return data;
}

test('golden assets match their digests, card names and physical 3x frame bounds', { skip: !assetDir && 'Set SGS_GOLDEN_ASSETS to the external version directory' }, async () => {
  for (const small of [regularPreview, extendedPreview, backAsset]) await verified(small);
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
  registry.images.set(id, { src: "blob:checked-back" });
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
