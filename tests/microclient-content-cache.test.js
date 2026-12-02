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

test('downloads card art and pinned voice with mirror fallback, reuses good files and repairs corruption', async t => {
  const art = Buffer.from('art'), sound = Buffer.from('voice');
  const { content, create, requests, responses, dir } = await fixture(t, [descriptor(pinned, sound)]);
  const release = JSON.stringify({ assets: [descriptor(github + card, art)] });
  responses.set(github + 'release.json', release);
  responses.set(mirror + 'release.json', release);
  responses.set(github + card, Buffer.from('bad'));
  responses.set(mirror + card, art);
  responses.set(pinned, sound);
  assert.equal(content.enabled(), true);
  content.start(60000);
  assert.equal(await content.refresh(), true);
  assert.deepEqual(await content.read(hash(art), 1024), art);
  assert.deepEqual(await create().read(hash(sound), 1024), sound);
  assert.equal(await content.read(hash(art), 1), null);
  assert.equal(await content.read('../anything', 1024), null);
  assert(requests.includes(mirror + card));
  assert(requests.includes(pinned));

  requests.length = 0;
  assert.equal(await content.refresh(), true);
  assert.deepEqual(requests, [github + 'release.json', mirror + 'release.json']);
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
  assert.deepEqual(requests, [github + 'release.json', mirror + 'release.json']);
});

test('verified resources use cached bytes in microclient and fall back on a miss or digest mismatch', async () => {
  const bundled = await build({
    entryPoints: ['src/core/verified-resource.js'], bundle: true, format: 'esm', write: false,
    define: { __SGS_TOOLBOX_MICROCLIENT__: 'true' }
  });
  const { verifiedBytes } = await import('data:text/javascript;base64,' + Buffer.from(bundled.outputFiles[0].contents).toString('base64'));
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
