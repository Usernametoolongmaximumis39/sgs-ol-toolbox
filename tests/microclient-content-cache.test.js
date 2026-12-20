import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { build } from 'esbuild';
import cache from '../microclient/content-cache.cjs';
import { hash } from '../microclient/runtime-cache.cjs';

const repo = 'https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/';
const github = repo + 'main/';
const mirror = 'https://dl.3gs.xyz/';
const card = 'card-art/example/1.0.0/cards.png';
const voice = 'audio/audio-schemes/1.0.0/voice.mp3';
const pinned = repo + 'f'.repeat(40) + '/standalone/audio-schemes/' + voice;
const descriptor = (url, data) => ({ url, sha256: hash(data), bytes: data.length });

async function fixture(t, builtInAudio = [], bundles = [], options = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'sgs-content-'));
  const requests = [], responses = new Map();
  function startDownload(url) {
    requests.push(url);
    const data = responses.get(url);
    if (typeof data === 'function') return data();
    return { promise: data ? Promise.resolve(data) : Promise.reject(new Error('missing')), cancel() {} };
  }
  const bundledDirectory = join(dir, 'install');
  if (bundles.length) {
    await mkdir(bundledDirectory);
    let offset = 0;
    const entries = bundles.map(bytes => {
      const entry = { offset, bytes: bytes.length, sha256: hash(bytes) };
      offset += bytes.length;
      return entry;
    });
    await writeFile(join(bundledDirectory, 'content-pack.json'), JSON.stringify({ format: cache.PACK_FORMAT, entries }));
    await writeFile(join(bundledDirectory, 'content-pack.bin'), Buffer.concat(bundles));
  }
  const create = () => cache.createContentCache({ directory: () => dir, startDownload, builtInAudio, bundledDirectory, ...options });
  const content = create();
  t.after(async () => { content.stop(); await rm(dir, { recursive: true, force: true }); });
  return { content, create, requests, responses, dir };
}

test('golden cards use manual shared cache, skip background downloads and survive offline use', async t => {
  const url = 'https://raw.githubusercontent.com/dafeiyu-6668/sgs-golden-cards/' + 'a'.repeat(40) + '/1.0.0/back.webp';
  const data = Buffer.from('back'), builtIn = { goldenAssets: [descriptor(url, data)] };
  const { content, requests, responses, create } = await fixture(t, [], [], { builtIn });
  responses.set(github + 'release.json', Buffer.from(JSON.stringify({ ...builtIn, version: '1.0.0' })));
  content.start(60000);
  assert.equal(await content.refresh(), true);
  assert.deepEqual(requests, [github + 'release.json']);
  assert.equal(content.status().groups.golden.ready, 0);
  responses.set(url, data);
  assert.equal(await content.manual('download'), true);
  assert.equal(content.status().groups.golden.ready, 1);
  assert.deepEqual(await create().read(hash(data), data.length), data);
  assert.equal(await content.manual('check'), true);
  assert.deepEqual(requests, [github + 'release.json', url]);
});

test('the shell checks Max offline and repairs only missing or corrupt assets even without automatic downloads', async t => {
  const skin = repo + 'a'.repeat(40) + '/ol-skins/1.0.0/74002/dynamic/daiji_2.png';
  const page = Buffer.from('page'), art = Buffer.from('art');
  const builtIn = { assets: [descriptor(github + card, art)], olSkinAssets: [descriptor(skin, page), descriptor(skin, page)] };
  const states = [];
  const { content, create, requests, responses, dir } = await fixture(t, [], [art], { builtIn, onChange: s => states.push(s.phase) });
  content.setEnabled(false);
  assert.equal(await content.manual('check'), false);
  assert.equal(content.status().missing, 1);
  assert.equal(content.status().ready, 1);
  assert.deepEqual(requests, []);
  responses.set(skin, page);
  assert.equal(await content.manual('download'), true);
  assert.deepEqual(requests, [skin]);
  assert.equal(content.status().saved, 1);
  assert.deepEqual(await create().read(hash(page), page.length), page);
  await writeFile(join(dir, 'sgs-toolbox-content-cache', hash(page)), Buffer.from('oops'));
  await content.manual('check');
  assert.equal(content.status().damaged, 1);
  assert.equal(content.status().missing, 0);
  responses.set(skin, Buffer.from('oops'));
  assert.equal(await content.manual('download'), false);
  assert.match(content.status().errors[0], /daiji_2.png/);
  responses.set(skin, page);
  assert.equal(await content.manual('download'), true);
  assert.deepEqual(requests, [skin, skin, skin]);
  assert.equal(content.enabled(), false);
  assert.ok(states.includes('check') && states.includes('error') && states.includes('complete'));
});

test('core persists a validated update for later offline checks and rejects foreign OL URLs', async t => {
  const url = repo + 'a'.repeat(40) + '/ol-skins/1.0.0/75201/dynamic/daiji.json';
  const data = Buffer.from('skeleton');
  const { content, create, requests, responses } = await fixture(t);
  const publish = (version, url) => responses.set(github + 'release.json', JSON.stringify({
    version, assets: [], audioAssets: [], olSkinAssets: [descriptor(url, data)]
  }));
  publish('1.0.2', url);
  responses.set(url, data);
  assert.equal(await content.manual('update'), true);
  assert.deepEqual(requests, [github + 'release.json', url]);
  requests.length = 0;
  assert.equal(await create().manual('check'), true);
  assert.deepEqual(requests, []);
  publish('1.0.3', 'https://outside.example/ol-skins/1.0.0/75201/dynamic/daiji.json');
  assert.equal(await content.manual('update'), false);
  assert.equal(content.status().phase, 'error');
  assert.equal(await create().manual('check'), true);
  assert.deepEqual(requests, [github + 'release.json']);
});

test('manual material tasks serialize across windows and can be cancelled without losing saved files', async t => {
  const data = Buffer.from('page');
  const { content, responses, requests } = await fixture(t, [], [], { builtIn: { assets: [descriptor(github + card, data)] } });
  let started;
  const waiting = new Promise(resolve => { started = resolve; });
  responses.set(github + card, () => {
    let cancel;
    const promise = new Promise((_, reject) => { cancel = () => reject(Error('cancelled')); });
    started();
    return { promise, cancel };
  });
  const work = content.manual('download');
  await waiting;
  assert.throws(() => content.manual('update'), /正在运行/);
  content.cancel();
  assert.equal(await work, false);
  assert.equal(content.status().phase, 'cancelled');
  assert.equal(content.status().busy, false);
  responses.set(github + card, data);
  assert.equal(await content.manual('download'), true);
  assert.deepEqual(requests, [github + card, github + card]);
});

test('downloads card art and pinned voice through the shared downloader, reuses good files and repairs corruption', async t => {
  const art = Buffer.from('art'), sound = Buffer.from('voice');
  const { content, create, requests, responses, dir } = await fixture(t, [descriptor(pinned, sound)]);
  const release = JSON.stringify({ assets: [descriptor(github + card, art)] });
  responses.set(github + 'release.json', release);
  responses.set(github + card, art);
  responses.set(pinned, sound);
  assert.equal(content.enabled(), true);
  content.start(60000);
  assert.equal(await content.refresh(), true);
  assert.deepEqual(await content.read(hash(art), 1024), art);
  assert.deepEqual(await create().read(hash(sound), 1024), sound);
  assert.equal(await content.read(hash(art), 1), null);
  assert.equal(await content.read('../anything', 1024), null);
  assert(requests.includes(github + card));
  assert(!requests.some(url => url.startsWith(mirror)));
  assert(requests.includes(pinned));

  requests.length = 0;
  assert.equal(await content.refresh(), true);
  assert.deepEqual(requests, [github + 'release.json']);
  await writeFile(join(dir, 'sgs-toolbox-content-cache', hash(art)), Buffer.from('bogus'));
  assert.equal(await content.read(hash(art), 1024), null);
  await content.refresh();
  assert.deepEqual(await content.read(hash(art), 1024), art);

  const replacement = Buffer.from('new art');
  responses.set(github + 'release.json', JSON.stringify({ assets: [descriptor(github + card, replacement)] }));
  responses.set(github + card, replacement);
  assert.equal(await content.refresh(), true);
  assert.deepEqual(await content.read(hash(replacement), 1024), replacement);
  assert.deepEqual(await content.read(hash(art), 1024), art);
  content.setEnabled(false);
  assert.equal(create().enabled(), false);
  assert.equal(await content.refresh(), false);
  assert.deepEqual(await content.read(hash(art), 1024), art);
});

test('a legacy release manifest uses the canonical card path with the original digest', async t => {
  const art = Buffer.from('old card');
  const { content, requests, responses } = await fixture(t);
  const release = url => JSON.stringify({ assets: [descriptor(url, art)] });
  responses.set(github + 'release.json', release(mirror + card));
  responses.set(github + card, art);
  content.start(60000);
  assert.equal(await content.refresh(), true);
  assert.deepEqual(await content.read(hash(art), 100), art);
  assert.deepEqual(requests, [github + 'release.json', github + card]);
  for (const path of [card + '?token=private', 'other/file.png']) {
    requests.length = 0;
    responses.set(github + 'release.json', release(mirror + path));
    assert.equal(await content.refresh(), false);
    assert.deepEqual(requests, [github + 'release.json']);
  }
});

test('Max reads bundled art and voice offline, then downloads only changed assets', async t => {
  const art = Buffer.from('bundled atlas'), sound = Buffer.from('bundled audio'), changed = Buffer.from('updated atlas');
  const { content, create, requests, responses, dir } = await fixture(t, [descriptor(pinned, sound)], [art, sound]);
  content.setEnabled(false);
  assert.deepEqual(await create().read(hash(art), 1024), art);
  assert.deepEqual(await content.read(hash(sound), 1024), sound);
  assert.deepEqual(requests, []);

  responses.set(github + 'release.json', JSON.stringify({
    assets: [descriptor(github + card, art)], audioAssets: [{ ...descriptor(github + voice, sound), path: voice }]
  }));
  content.setEnabled(true);
  assert.equal(await content.refresh(), true);
  assert.deepEqual(requests, [github + 'release.json']);
  requests.length = 0;
  responses.set(github + 'release.json', JSON.stringify({
    assets: [descriptor(github + card, changed)], audioAssets: [{ ...descriptor(github + voice, sound), path: voice }]
  }));
  responses.set(github + card, changed);
  assert.equal(await content.refresh(), true);
  assert.deepEqual(requests, [github + 'release.json', github + card]);
  assert.deepEqual(await create().read(hash(changed), 1024), changed);
  assert.deepEqual(await create().read(hash(art), 1024), art);
  await writeFile(join(dir, 'install', 'content-pack.bin'), Buffer.alloc(art.length + sound.length));
  assert.equal(await content.read(hash(art), 1024), null);
  assert.deepEqual(await content.read(hash(changed), 1024), changed);
});

test('a disabled cache cancels its active request and rejects unapproved paths from release manifests', async t => {
  const { content, requests, responses } = await fixture(t);
  let cancel;
  responses.set(github + 'release.json', () => ({
    promise: new Promise((_, reject) => { cancel = () => reject(new Error('cancelled')); }),
    cancel: () => cancel()
  }));
  content.start(60000);
  const download = content.refresh();
  content.setEnabled(false);
  assert.equal(await download, false);
  assert.deepEqual(requests, [github + 'release.json']);

  responses.set(github + 'release.json', JSON.stringify({ assets: [descriptor('https://outside.example/cards.png', Buffer.from('x'))] }));
  responses.set(mirror + 'release.json', JSON.stringify({ audioAssets: [{ path: 'audio/../private.mp3', sha256: 'a'.repeat(64), bytes: 1 }] }));
  requests.length = 0;
  content.setEnabled(true);
  assert.equal(await content.refresh(), false);
  content.stop();
  assert.deepEqual(requests, [github + 'release.json']);
});

async function bundledResources(dev = false) {
  const bundled = await build({
    entryPoints: ['src/core/verified-resource.js'], bundle: true, format: 'esm', write: false,
    define: { __SGS_TOOLBOX_MICROCLIENT__: String(!dev), __SGS_TOOLBOX_DEVELOPMENT__: String(dev) }
  });
  return import('data:text/javascript;base64,' + Buffer.from(bundled.outputFiles[0].contents).toString('base64'));
}

test('dev only reads OL skin art from the local market, preserving integrity and the native pinned URL', async () => {
  const path = 'ol-skins/1.0.0/74002/dynamic/daiji_2.png';
  const pinnedUrl = repo + 'f'.repeat(40) + '/' + path;
  const local = 'http://127.0.0.1:17321/' + path;
  const data = new TextEncoder().encode('texture'), requests = [];
  const { signal } = new AbortController();
  const win = { crypto, fetch: async url => { requests.push(url); return new Response(data); } };
  const dev = await bundledResources(true);
  assert.deepEqual(await dev.verifiedOlArt(win, pinnedUrl, hash(data), data.length, signal), data);
  await assert.rejects(dev.verifiedOlArt(win, pinnedUrl, '0'.repeat(64), data.length, signal), /SHA-256/);
  assert.throws(() => dev.verifiedOlArt(win, github + path, hash(data), data.length, signal), /无效/);
  assert.deepEqual(requests, [local, local]);
  const native = await bundledResources();
  win.__SGS_TOOLBOX_GITHUB_ASSET__ = async spec => { requests.push(spec.url); return data; };
  assert.deepEqual(await native.verifiedOlArt(win, pinnedUrl, hash(data), data.length, signal), data);
  assert.deepEqual(requests, [local, local, pinnedUrl]);
});

test('retired card and audio URLs are deduplicated and reach only the native GitHub bridge on a cache miss', async () => {
  const { verifiedBytes, validateHashedResource } = await bundledResources();
  const data = new TextEncoder().encode('asset');
  const { signal } = new AbortController();
  for (const path of [card, voice]) {
    const requests = [];
    const win = { crypto, ArrayBuffer, __SGS_TOOLBOX_CONTENT_CACHE__: async () => null,
      __SGS_TOOLBOX_GITHUB_ASSET__: async (request, value) => {
        assert.equal(value, signal);
        requests.push(request);
        throw Error('offline');
      },
      fetch: async () => { requests.push('renderer'); throw Error('no renderer fetch'); }
    };
    const legacy = { ...descriptor(github + path, data), fallbackUrls: [mirror + path, 'https://DL.3GS.XYZ./' + path] };
    const active = validateHashedResource(legacy);
    assert.equal(active.url, github + path);
    assert.deepEqual(active.fallbackUrls, []);
    await assert.rejects(verifiedBytes(win, legacy, signal, 1024, 1000), /offline/);
    assert.deepEqual(requests, [{ url: github + path, limit: 1024, sha256: hash(data) }]);
    assert.equal(validateHashedResource(descriptor(mirror + path, data)).url, github + path);
    for (const url of [mirror + path + '?secret=private', 'https://dl.3gs.xyz:8443/' + path, mirror + 'other/file']) {
      assert.throws(() => validateHashedResource(descriptor(url, data)), /旧下载服务/);
    }
  }
});

test('verified resources use cached bytes in microclient and fall back on a miss or digest mismatch', async () => {
  const { verifiedBytes } = await bundledResources();
  const data = new TextEncoder().encode('audio');
  const spec = descriptor(github + voice, data);
  const { signal } = new AbortController();
  let loadedOverNetwork = 0;
  const win = {
    crypto, ArrayBuffer, __SGS_TOOLBOX_CONTENT_CACHE__: async () => data.buffer,
    fetch: async () => { loadedOverNetwork++; return new Response(data); }
  };
  assert.deepEqual(await verifiedBytes(win, spec, signal, 1024, 1000), data);
  assert.equal(loadedOverNetwork, 0);
  for (const bytes of [null, new Uint8Array([1]).buffer]) {
    win.__SGS_TOOLBOX_CONTENT_CACHE__ = async () => bytes;
    assert.deepEqual(await verifiedBytes(win, spec, signal, 1024, 1000), data);
  }
  assert.equal(loadedOverNetwork, 2);
});
