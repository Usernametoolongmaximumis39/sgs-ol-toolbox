import test from 'node:test';
import assert from 'node:assert/strict';
import { createMarketConnection, createVersionProbe, PublicMarketClient, LOCAL_MARKET_URL, GITHUB_MARKET_URL, RETIRED_MARKET_URL, HANGZHOU_MARKET_URL, OSS_MARKET_URL } from '../src/core/market-connection.js';
import { packageDigest } from '../src/core/packages.js';

const manifest = { id: 'example', name: '示例', version: '1.0.0', apiVersion: 1, categories: [] };
const code = 'return {};';
const sha256 = await packageDigest(manifest, code);
const pkg = { format: 'sgs-toolbox-plugin-v1', manifest, code, sha256 };
const entry = { ...manifest, description: '示例', packageUrl: 'packages/example/1.0.0.json', sha256 };
const catalog = { schemaVersion: 1, core: { version: '0.6.0' }, plugins: [entry] };
const json = value => new Response(JSON.stringify(value));

test('independent core probe coalesces startup reads, refreshes manually and rejects invalid responses', async () => {
  const replies = ['0.6.565\n', '0.6.566', '<html>0.6.567</html>', '1.2.3'.padEnd(90), '999999999.2.3'];
  const probe = createVersionProbe(async (url, options) => {
    assert.equal(url, 'https://update.3gs.xyz/version.txt');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    assert.equal(options.cache, 'no-store');
    return new Response(replies.shift());
  });
  const [one, two] = await Promise.all([probe(), probe()]);
  assert.equal(one.version, '0.6.565');
  assert.equal(one, two);
  assert.equal(await probe({ reuse: true }), one);
  assert.equal((await probe()).version, '0.6.566');
  for (let i = 0; i < 3; i++) assert.equal(await probe(), undefined);
  assert.equal(replies.length, 0);
});

test('public client still checks plugin-only updates, validates fallback packages and honors opting out', async () => {
  const calls = [], versions = [];
  let enabled = true, corrupt = false;
  const client = createMarketConnection({ get: () => enabled }, async url => {
    calls.push(url);
    if (!url.startsWith('https://update.3gs.xyz/')) throw Error('offline');
    if (url.endsWith('/version.txt')) return new Response('0.6.0');
    if (url.endsWith('/catalog.json')) return json(catalog);
    return json(corrupt ? { ...pkg, code: 'bad' } : pkg);
  }, undefined, { onVersion: v => versions.push(v) }).get();
  assert.equal(await client.checkCore(), '0.6.0');
  assert.deepEqual(versions, ['0.6.0']);
  assert.deepEqual(await client.getCatalog(), catalog);
  assert.deepEqual(await client.getPackage(entry), pkg);
  corrupt = true;
  await assert.rejects(client.getPackage(entry), /服务器 4：插件包校验失败/);
  enabled = false;
  calls.length = 0;
  assert.equal(await client.checkCore(), undefined);
  await assert.rejects(client.getCatalog());
  assert.deepEqual(calls, [GITHUB_MARKET_URL + '/catalog.json']);
});

test('the configured update mirror supplies the catalog and packages before any public fallback', async () => {
  const mirror = 'https://sync.example.test/updates/plugins', calls = [];
  let reachable = true;
  const client = new PublicMarketClient(url => {
    calls.push(url);
    if (!reachable && url.startsWith(mirror)) throw new Error('mirror offline');
    return json(url.endsWith('/catalog.json') ? catalog : pkg);
  }, { mirror });
  await client.start();
  await client.getCatalog();
  const advertised = { ...entry, packageUrl: mirror + '/' + entry.packageUrl };
  assert.deepEqual(await client.getPackage(advertised), pkg);
  assert.ok(calls.every(url => url.startsWith(mirror)));
  reachable = false;
  assert.deepEqual(await client.getPackage(advertised), pkg);
  assert.equal(calls.at(-1), GITHUB_MARKET_URL + '/' + entry.packageUrl);
});

test('the native market skips legacy mirror variants before issuing a request', async () => {
  const calls = [];
  const client = new PublicMarketClient(url => { calls.push(url); return json(catalog); }, {
    nativeTransport: true, mirror: 'https://DL.3GS.XYZ./updates/plugins',
    sources: [RETIRED_MARKET_URL + '/', 'https://dl.3gs.xyz:9443/plugins']
  });
  assert.deepEqual(await client.getCatalog(), catalog);
  assert.deepEqual(calls, [GITHUB_MARKET_URL + '/catalog.json']);
});

test('dev only requests local even when it is unavailable, with no startup probe or remote fallback', async () => {
  const calls = []; let localUp = false;
  const connection = createMarketConnection({ get: (_, fallback) => fallback }, async url => {
    calls.push(url); if (!localUp) throw Error('offline');
    return json(url.endsWith('/catalog.json') ? catalog : pkg);
  }, undefined, { development: true });
  await connection.start(); assert.equal(calls.length, 0);
  await assert.rejects(connection.get().getCatalog(), /无法读取/);
  assert.deepEqual(calls, [LOCAL_MARKET_URL + '/catalog.json']);
  localUp = true; await connection.get().getCatalog();
  assert.deepEqual(await connection.get().getPackage(entry), pkg);
  assert(calls.every(url => url.startsWith(LOCAL_MARKET_URL + '/')));
});

test('dev replaces saved built-in remote markets with local to avoid published versions', () => {
  for (const remote of [GITHUB_MARKET_URL, RETIRED_MARKET_URL, HANGZHOU_MARKET_URL, OSS_MARKET_URL]) {
    const writes = [];
    const connection = createMarketConnection({ get: (key, fallback) => key === 'marketUrl' ? remote : fallback, set: (...args) => writes.push(args) }, () => assert.fail('no probe'), undefined, { development: true });
    assert.equal(connection.get().baseUrl, LOCAL_MARKET_URL);
    assert.deepEqual(writes, [['marketUrl', LOCAL_MARKET_URL]]);
  }
});

test('dev recovers from an old or invalid market even when settings are read-only', () => {
  for (const address of [GITHUB_MARKET_URL, 'invalid']) {
    const settings = { get: (key, fallback) => key === 'marketUrl' ? address : fallback,
      set() { throw new DOMException('full', 'QuotaExceededError'); } };
    const connection = createMarketConnection(settings, () => assert.fail('no probe'), undefined, { development: true });
    assert.equal(connection.get().baseUrl, LOCAL_MARKET_URL);
  }
});

test('dev keeps explicit offline and custom source preferences', () => {
  for (const saved of ['', 'https://example.com/custom']) {
    const connection = createMarketConnection({ get: () => saved }, () => assert.fail('startup request'), undefined, { development: true });
    assert.equal(connection.get()?.baseUrl || '', saved);
  }
});

test('public connection ignores saved development/offline sources without overwriting them or requesting on startup', () => {
  for (const saved of ['', 'http://127.0.0.1:17321', 'https://example.com/custom']) {
    const settings = { get: () => saved, set: () => assert.fail('public build must preserve developer preferences') };
    const connection = createMarketConnection(settings, () => assert.fail('startup must stay offline'));
    assert.equal(connection.get().baseUrl, GITHUB_MARKET_URL);
    assert.throws(() => connection.set('https://example.com'), /公开版/);
    assert.equal(connection.get(), connection.get());
  }
});

test('system-managed browser requests use only the original, retry after failure and share the startup read', async () => {
  const calls = [];
  let healthy = false;
  const client = new PublicMarketClient(async (url, opts) => {
    calls.push(url);
    assert.equal(opts.credentials, 'omit');
    if (!healthy) return new Response(null, { status: 503 });
    return json(catalog);
  });
  await assert.rejects(client.getCatalog(), /HTTP 503/);
  healthy = true;
  await Promise.all([client.start(), client.start()]);
  assert.deepEqual(await client.getCatalog(), catalog);
  assert.deepEqual(calls, Array(2).fill(GITHUB_MARKET_URL + '/catalog.json'));
});

test('corrupt packages never win from API or CDN and legacy absolute paths resolve to the original', async () => {
  for (const corrupt of [true, false]) {
    const calls = [];
    const client = new PublicMarketClient(async url => {
      calls.push(url);
      if (!url.startsWith(GITHUB_MARKET_URL)) return corrupt ? json({ ...pkg, code: 'tampered' }) : new Response(null, { status: 503 });
      return json(pkg);
    }, { publicNodes: () => true });
    const old = { ...entry, packageUrl: RETIRED_MARKET_URL + '/' + entry.packageUrl };
    assert.deepEqual(await client.getPackage(old), pkg);
    assert(calls.some(url => url.startsWith('https://api.github.com/')));
    assert(calls.some(url => url.startsWith('https://ghfast.top/')));
    assert(calls.every(url => !url.startsWith(RETIRED_MARKET_URL)));
    assert.equal(calls.at(-1), GITHUB_MARKET_URL + '/' + entry.packageUrl);
  }
});

test('foreign paths and bad advertised digests are rejected even on the original', async () => {
  const calls = [];
  const client = new PublicMarketClient(async url => { calls.push(url); return json(pkg); });
  await assert.rejects(client.getPackage({ ...entry, packageUrl: 'https://foreign.test/' + entry.packageUrl }), /发布目录/);
  assert.deepEqual(calls, []);
  await assert.rejects(client.getPackage({ ...entry, sha256: '0'.repeat(64) }), /摘要/);
  assert.equal(calls.length, 1);
});

test('stalled and malformed catalog routes recover via the canonical URL', async () => {
  const calls = [];
  const client = new PublicMarketClient((url, options) => {
    calls.push([url, options.signal]);
    if (options.headers.Accept?.includes('object')) return new Promise(() => {});
    if (url.startsWith('https://api.github.com')) return Promise.resolve(json({ schemaVersion: 9 }));
    return Promise.resolve(json(catalog));
  }, { timeoutMs: 15, publicNodes: () => true });
  assert.deepEqual(await client.getCatalog(), catalog);
  assert.equal(calls[0][1].aborted, true);
  assert.equal(calls.at(-1)[0], GITHUB_MARKET_URL + '/catalog.json');
  assert.equal(calls.length, 3);
});
