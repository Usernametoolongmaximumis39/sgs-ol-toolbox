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

async function fixture(t, builtInAudio = [], bundles = []) {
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
  const create = () => cache.createContentCache({ directory: () => dir, startDownload, builtInAudio, bundledDirectory });
  const content = create();
  t.after(async () => { content.stop(); await rm(dir, { recursive: true, force: true }); });
  return { content, create, requests, responses, dir };
}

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

async function microclientResources() {
  const bundled = await build({
    entryPoints: ['src/core/verified-resource.js'], bundle: true, format: 'esm', write: false,
    define: { __SGS_TOOLBOX_MICROCLIENT__: 'true' }
  });
  return import('data:text/javascript;base64,' + Buffer.from(bundled.outputFiles[0].contents).toString('base64'));
}

test('retired card and audio URLs are deduplicated and reach only the native GitHub bridge on a cache miss', async () => {
  const { verifiedBytes, validateHashedResource } = await microclientResources();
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
  const { verifiedBytes } = await microclientResources();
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
