import test from 'node:test';
import assert from 'node:assert/strict';
import routes from '../src/shared/github-routes.cjs';
import { materialFiles } from '../src/core/materials.js';
import { materialCatalog } from '../tools/microclient-max-assets.mjs';
import { verifiedBytes, verifiedOlArt } from '../src/core/verified-resource.js';
import { attachMaterialCache } from '../src/core/material-cache.js';
import { ResourceScope } from '../src/core/resources.js';
import { hash } from '../microclient/runtime-cache.cjs';

const data = new TextEncoder().encode('texture');
const entry = { sha256: hash(data), bytes: data.length };
const root = routes.policy.root;
const card = { ...entry, url: root + 'card-art/hd/1.0.0/cards.png' };
const audio = { ...entry, path: 'audio/audio-schemes/1.0.0/clip.mp3' };
const skin = { ...entry, url: new URL('../' + 'a'.repeat(40) + '/ol-skins/1.0.0/74002/dynamic/daiji.png', root).href };

test('the offline list matches the Max asset families, including the second animation page', async () => {
  const { goldenAssets, ...catalog } = await materialCatalog('.');
  const list = materialFiles(catalog);
  const all = [...catalog.assets, ...catalog.audioAssets, ...catalog.olSkinAssets];
  assert.equal(list.length, new Set(all.map(f => f.sha256)).size);
  assert.deepEqual(new Set(list.map(f => f.kind)), new Set(['audio', 'card', 'skin']));
  assert.ok(list.some(f => f.url.endsWith('/74002/dynamic/daiji_2.png')));
  assert.deepEqual(materialFiles(catalog, { assets: catalog.assets, audioAssets: catalog.audioAssets }), list);
  assert.equal(goldenAssets.length, 13);
  const manual = materialFiles({ ...catalog, goldenAssets }, { goldenAssets });
  assert.equal(manual.length, list.length + 13);
  assert.deepEqual(manual.filter(f => f.kind === 'golden'), goldenAssets.map(f => ({ ...f, kind: 'golden' })));
  const first = goldenAssets[0];
  for (const url of [first.url.replace(/\/[a-f0-9]{40}\//, '/main/'), first.url.replace('dafeiyu-6668', 'someone'),
    first.url.replace('regular.atlas', 'other.png'), first.url + '?x=1', first.url.replace('https:', 'http:')]) {
    assert.throws(() => materialFiles({ goldenAssets: [{ ...first, url }] }), /清单无效/);
  }
  assert.throws(() => materialFiles({ goldenAssets: [...goldenAssets, first] }), /清单无效/);
});

test('asset updates keep active hashes, deduplicate identical content and reject unsafe or oversized lists', () => {
  const catalog = { assets: [card], audioAssets: [audio], olSkinAssets: [skin] };
  assert.equal(materialFiles(catalog).length, 1);
  const next = { ...card, sha256: 'f'.repeat(64) };
  assert.deepEqual(materialFiles(catalog, { assets: [next] }).map(f => f.sha256), [card.sha256, next.sha256]);
  for (const invalid of [
    { assets: [{ ...card, url: 'https://example.com/card-art/hd/1.0.0/cards.png' }] },
    { assets: [{ ...card, url: root + 'card-art/hd/../cards.png' }] },
    { assets: [{ ...card, sha256: 'abc' }] },
    { assets: [{ ...card, bytes: 8388609 }] },
    { assets: [card, { ...card, bytes: 1 }] },
    { audioAssets: [{ ...audio, path: '../private.mp3' }] },
    { olSkinAssets: [{ ...skin, url: root + 'ol-skins/1.0.0/74002/dynamic/daiji.png' }] },
    { olSkinAssets: [{ ...skin, url: skin.url + '?other' }] },
    { audioAssets: Array(2049).fill(audio) },
    { assets: Array.from({ length: 33 }, (_, i) => ({ ...card, bytes: 8388608, sha256: String(i).padStart(64, '0') })) }
  ]) assert.throws(() => materialFiles(invalid), /清单无效/);
});

test('runtime reads the saved digest across URL changes, never trusts corrupted content, and releases on shutdown', async () => {
  const scope = new ResourceScope();
  const calls = [];
  const win = { crypto, fetch: async url => { calls.push(url); return new Response(data); } };
  const cache = attachMaterialCache(win, scope);
  cache.get = async key => key === entry.sha256 ? data : undefined;
  const local = { ...card, url: 'http://127.0.0.1:17321/card-art/hd/1.0.0/cards.png' };
  assert.deepEqual(await verifiedBytes(win, local, scope.signal, 64, 1000), data);
  assert.deepEqual(await verifiedOlArt(win, skin.url, skin.sha256, skin.bytes, scope.signal), data);
  assert.deepEqual(await verifiedBytes(win, { ...audio, url: root + audio.path }, scope.signal, 64, 1000), data);
  assert.deepEqual(calls, []);
  cache.get = async () => new Uint8Array(data.length);
  assert.deepEqual(await verifiedBytes(win, local, scope.signal, 64, 1000), data);
  cache.get = async () => data;
  scope.dispose();
  assert.deepEqual(await verifiedBytes(win, local, new AbortController().signal, 64, 1000), data);
  assert.deepEqual(calls, [local.url, local.url]);
});
