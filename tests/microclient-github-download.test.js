import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';
import mod from '../microclient/github-download.cjs';

const repo = 'Usernametoolongmaximumis39/sgs-ol-toolbox';
const raw = 'https://raw.githubusercontent.com/' + repo + '/main/';
const catalog = raw + 'plugins/catalog.json', script = raw + 'microclient/toolbox.js';
const component = 'https://github.com/' + repo + '-sync-server/releases/download/v0.1.20/sgs-ol-toolbox-sync-server.tar.gz';
const wait = ms => new Promise(r => setTimeout(r, ms));
const hash = s => createHash('sha256').update(s).digest('hex');
function fixture({ policy = () => 'DIRECT', env = {}, enabled = () => true, interfaces = () => ({}), ...timing } = {}) {
  const calls = [], policies = [];
  const session = { defaultSession: { resolveProxy: url => { policies.push(url); return policy(url); } } };
  const net = { request(options) {
    assert.equal(options.session, session.defaultSession);
    assert.equal(options.useSessionCookies, false);
    assert.equal(options.redirect, 'manual');
    const req = Object.assign(new EventEmitter(), { options, headers: {}, follows: 0, aborted: false,
      end() { this.emit('close'); }, setHeader(k, v) { this.headers[k] = v; }, abort() { this.aborted = true; this.emit('close'); },
      followRedirect() { this.follows++; },
      respond(data, statusCode = 200, headers = {}) {
        const res = Object.assign(new EventEmitter(), { statusCode, headers, paused: false,
          pause() { this.paused = true; }, resume() { this.paused = false; } });
        this.emit('response', res);
        if (data != null) { res.emit('data', Buffer.from(data)); res.emit('end'); }
        return res;
      }
    });
    calls.push(req); return req;
  } };
  return { ...mod.createGithubDownloads({ net, session, env, enabled, interfaces, delay: 5, ...timing }), calls, policies };
}
test('fast and already streaming GitHub requests make no extra connection', async () => {
  const f = fixture();
  const job = f.start(catalog, 30);
  const res = f.calls[0].respond(null);
  res.emit('data', Buffer.from('ok')); await wait(15); res.emit('end');
  assert.equal((await job.promise).toString(), 'ok');
  assert.deepEqual(f.policies, []); assert.equal(f.calls.length, 1);
});
test('slow metadata races only the same GitHub file and cancels the losing request', async () => {
  const f = fixture(), job = f.start(catalog, 20);
  await wait(15);
  assert.deepEqual(f.policies, [catalog, 'https://api.github.com/repos/' + repo + '/contents/plugins/catalog.json?ref=main']);
  assert.equal(f.calls[1].headers.Accept, 'application/vnd.github.raw+json');
  assert(f.calls.every(req => !req.headers.Origin && !req.headers['Sec-Fetch-Mode']));
  f.calls[1].respond('new'); assert.equal((await job.promise).toString(), 'new'); assert(f.calls[0].aborted);
});
test('PAC/HTTP/SOCKS, mixed/unknown policy, environment and disabled mode keep the original path', async () => {
  for (const opts of [
    { policy: () => 'PROXY 127.0.0.1:7890' }, { policy: () => 'SOCKS5 proxy:1080' },
    { policy: () => 'DIRECT; PROXY proxy:80' }, { policy: u => u === catalog ? 'DIRECT' : 'HTTPS proxy:443' },
    { policy: () => '' }, { policy: () => Promise.reject(Error('PAC failed')) },
    { env: { https_proxy: 'proxy' } }, { env: { ALL_PROXY: 'socks' } }, { enabled: () => false },
    ...['Wintun', 'Clash', 'tun0', 'TAP-Windows Adapter V9', 'WireGuard Tunnel', '网易UU加速器'].map(name =>
      ({ interfaces: () => ({ [name]: [{ internal: false }] }) })), { interfaces: () => { throw Error('unavailable'); } }
  ]) {
    const f = fixture(opts), job = f.start(catalog, 10);
    await wait(12); f.calls[0].respond('ok');
    assert.equal((await job.promise).toString(), 'ok'); assert.equal(f.calls.length, 1);
  }
});
test('only bytes matching the published digest can win from either origin', async () => {
  for (const [primary, backup] of [['ok', 'stale'], ['stale', 'ok']]) {
    const f = fixture(), job = f.start(script, 20, { sha256: hash('ok') });
    await wait(12); assert.equal(f.calls[1].options.url, 'https://dl.3gs.xyz/microclient/toolbox.js');
    assert.equal(f.calls[1].headers.Origin, 'https://web.sanguosha.com');
    assert.equal(f.calls[1].headers['Sec-Fetch-Mode'], 'cors');
    assert.equal(f.calls[1].headers['Sec-Fetch-Dest'], 'empty');
    assert.equal(f.calls[0].headers.Origin, undefined);
    f.calls[1].respond(backup); f.calls[0].respond(primary);
    assert.equal((await job.promise).toString(), 'ok');
  }
});
test('early failure, original status, streamed limit, cancellation and hung PAC have bounded outcomes', async () => {
  const f = fixture();
  let job = f.start(catalog, 3);
  f.calls[0].respond(null, 404); await wait(1); f.calls[1].respond(null, 502);
  await assert.rejects(job.promise, { statusCode: 404 });
  job = f.start(catalog, 2); f.calls[2].respond('long'); await wait(1); f.calls[3].respond('long');
  await assert.rejects(job.promise, /过大/);
  job = f.start(catalog, 2); await wait(10); job.cancel(); await assert.rejects(job.promise, /取消/);
  assert(f.calls[4].aborted && f.calls[5].aborted);
  const pending = fixture({ policy: () => new Promise(() => {}) });
  await assert.rejects(pending.start(catalog, 3, { timeoutMs: 20 }).promise, { code: 'ETIMEDOUT' });
  assert(pending.calls[0].aborted);
});
test('disabling mid-flight leaves the original download running and suppresses unresolved proxy decisions', async () => {
  let release;
  for (const policy of [() => 'DIRECT', u => u === catalog ? 'DIRECT' : new Promise(r => { release = r; })]) {
    const f = fixture({ policy }), job = f.start(catalog, 5);
    await wait(15); f.disable(); release?.('DIRECT'); await wait(1);
    if (release) assert.equal(f.calls.length, 1); else assert(f.calls[1].aborted);
    assert(!f.calls[0].aborted); f.calls[0].respond('ok'); assert.equal((await job.promise).toString(), 'ok');
  }
});
test('component probes stop at headers, restrict redirects and only use a validated numeric asset ID', async () => {
  const f = fixture(), job = f.start(component, 3, { assetId: 123, probe: true });
  await wait(12);
  assert.equal(f.calls[1].options.url, 'https://api.github.com/repos/' + repo + '-sync-server/releases/assets/123');
  assert.equal(f.calls[1].headers.Range, 'bytes=0-0');
  f.calls[1].emit('redirect', 302, 'GET', 'https://release-assets.githubusercontent.com/asset?sig=123');
  assert.equal(f.calls[1].follows, 1);
  f.calls[0].emit('redirect', 302, 'GET', 'https://evil.example/file');
  assert(f.calls[0].aborted);
  f.calls[1].respond(null, 206); await job.promise; assert(f.calls[1].aborted);
});
test('only project resources qualify and an authorization or proxy challenge never starts a retry', async () => {
  const f = fixture();
  for (const u of [raw + '../foo', catalog + '?token=x', 'https://github.com/login', 'https://api.ipify.org',
    'https://dl.3gs.xyz/other', catalog.replace(repo, 'other/repo'), 'https://web.sanguosha.com/220/h5_2/index.php']) {
    assert.equal(f.supports(u), false); assert.throws(() => f.start(u, 20));
  }
  for (const statusCode of [401, 403, 407, 429]) {
    const job = f.start(catalog, 20); f.calls.at(-1).respond(null, statusCode);
    await assert.rejects(job.promise, { statusCode });
  }
  assert.deepEqual(f.policies, []); assert.equal(f.calls.length, 4);
});

const turn = () => new Promise(resolve => setImmediate(resolve));
test('raw and mirror allow only public full/lite scripts and metadata', () => {
  const f = fixture();
  for (const site of [raw, 'https://dl.3gs.xyz/']) {
    for (const edition of ['full', 'lite']) for (const type of ['user', 'meta'])
      assert(f.supports(site + edition + '/toolbox.' + type + '.js'));
    for (const path of ['dev/toolbox.user.js', 'full/toolbox.user.js?ref=other', 'full/toolbox.js', 'full/other.meta.js'])
      assert.equal(f.supports(site + path), false);
  }
});
test('failed and stalled digest-checked routes cascade to both CDNs and release/raw accelerators', async () => {
  const f = fixture({ delay: 2000, tierDelay: 20 });
  const file = 'full/toolbox.user.js', url = raw + file;
  const job = f.start(url, 50, { sha256: hash('correct') });
  f.calls[0].respond(null, 503); await turn();
  assert.equal(f.calls[1].options.url, 'https://dl.3gs.xyz/' + file);
  f.calls[1].respond('tampered'); await turn();
  assert.deepEqual(f.calls.slice(2).map(req => req.options.url), [
    'https://api.github.com/repos/' + repo + '/contents/' + file + '?ref=main',
    'https://fastly.jsdelivr.net/gh/' + repo + '@main/' + file, 'https://gcore.jsdelivr.net/gh/' + repo + '@main/' + file
  ]);
  await wait(45);
  assert.deepEqual(f.calls.slice(5).map(req => req.options.url), ['https://ghfast.top/' + url, 'https://gh-proxy.com/' + url]);
  for (const req of f.calls.slice(2)) assert(!req.headers.Origin && !req.headers['Sec-Fetch-Dest']);
  f.calls[5].respond('wrong'); f.calls[6].respond('correct');
  assert.equal((await job.promise).toString(), 'correct'); assert(f.calls.slice(2, 5).every(req => req.aborted));

  const release = fixture(), asset = release.start(component, 10, { sha256: hash('release'), assetId: 9 });
  release.calls[0].respond(null, 502); await turn(); release.calls[1].respond(null, 500); await turn();
  assert.deepEqual(release.calls.slice(2).map(req => req.options.url), ['https://ghfast.top/' + component, 'https://gh-proxy.com/' + component]);
  release.calls[2].respond('release'); assert.equal((await asset.promise).toString(), 'release');
});
test('GitHub status and limit outrank valid bytes from a cached fallback', async () => {
  for (const failure of [404, 'too large']) {
    const f = fixture(), job = f.start(catalog, 4);
    if (failure === 404) f.calls[0].respond(null, 404);
    else f.calls[0].respond('12345');
    await turn(); f.calls[1].respond('ok');
    await assert.rejects(job.promise, failure === 404 ? { statusCode: 404 } : { code: 'ERR_DOWNLOAD_LIMIT' });
  }
  for (const statusCode of [401, 403, 404, 407, 429]) {
    const f = fixture(), job = f.start(script, 50, { sha256: hash('ok') });
    await wait(15);
    f.calls[0].respond(null, statusCode); f.calls[1].respond('ok');
    await assert.rejects(job.promise, { statusCode }); assert(f.calls[1].aborted);
  }
});
const payload = Buffer.from('abcdefghijklmnopq');
const fullHeaders = { 'accept-ranges': ['bytes'], 'content-length': [String(payload.length)], etag: ['"revision"'] };
function replyPart(req, bytes = payload) {
  const [, first, last] = /^bytes=(\d+)-(\d+)$/.exec(req.headers.Range).map(Number);
  assert.equal(req.headers['If-Range'], '"revision"');
  req.respond(bytes.subarray(first, last + 1), 206, { 'content-range': 'bytes ' + first + '-' + last + '/' + bytes.length });
}
function beginSplit(opts = {}) {
  const f = fixture({ delay: 2000, rangeThreshold: 10, ...opts });
  const job = f.start(script, 64, { sha256: hash(payload) });
  const res = f.calls[0].respond(null, 200, fullHeaders);
  return { f, job, res };
}
test('large ranged response is paused and four parallel 206 fragments reassemble in byte order', async () => {
  const { f, job, res } = beginSplit();
  await turn();
  assert(res.paused); assert.deepEqual(f.calls.slice(1).map(req => req.headers.Range), ['bytes=0-3', 'bytes=4-7', 'bytes=8-11', 'bytes=12-16']);
  for (const req of f.calls.slice(1).reverse()) replyPart(req);
  assert.deepEqual(await job.promise, payload); assert(f.calls[0].aborted);
});
test('ignored, malformed, interrupted or corrupt ranges resume the original single stream', async () => {
  for (const fail of [
    calls => calls[1].respond('whole file', 200),
    calls => calls[1].respond('abcd', 206, { 'content-range': 'bytes 4-7/17' }),
    calls => calls[1].respond('a', 206, { 'content-range': 'bytes 0-3/17' }),
    calls => calls[1].respond('abcd', 206, { 'content-range': 'bytes 0-3/17', 'content-encoding': 'gzip' }),
    calls => calls[1].respond('abcd', 206, { 'content-range': 'bytes 0-3/17', etag: '"updated"' }),
    calls => calls[1].emit('error', Error('interrupted')),
    calls => calls.slice(1).forEach(req => replyPart(req, Buffer.alloc(payload.length)))
  ]) {
    const { f, job, res } = beginSplit();
    await turn(); assert(res.paused); fail(f.calls); assert(!res.paused); assert(!f.calls[0].aborted);
    res.emit('data', payload); res.emit('end');
    assert.deepEqual(await job.promise, payload); assert.equal(f.calls.length, 5);
  }
});
test('large responses respect proxy selection and disabling/canceling aborts outstanding ranges', async () => {
  for (const opts of [{ enabled: () => false }, { policy: () => 'PROXY host:15' }, { env: { HTTPS_PROXY: 'proxy' } }]) {
    const { f, job, res } = beginSplit(opts);
    await turn(); assert(!res.paused); assert.equal(f.calls.length, 1);
    res.emit('data', payload); res.emit('end'); assert.deepEqual(await job.promise, payload);
  }
  for (const cancel of [true, false]) {
    const { f, job, res } = beginSplit(); await turn();
    if (cancel) {
      job.cancel(); await assert.rejects(job.promise, /取消/); assert(f.calls.every(req => req.aborted));
    } else {
      f.disable(); assert(!res.paused && !f.calls[0].aborted); assert(f.calls.slice(1).every(req => req.aborted));
      res.emit('data', payload); res.emit('end'); assert.deepEqual(await job.promise, payload);
    }
  }
});

const catalogPath = 'plugins/catalog.json';
const blobInfo = data => ({ type: 'file', path: catalogPath, size: Buffer.byteLength(data), encoding: 'none',
  sha: createHash('sha1').update('blob ' + Buffer.byteLength(data) + '\0').update(data).digest('hex') });
async function unsignedDescriptor() {
  const f = fixture({ delay: 1000, tierDelay: 1000 }), job = f.start(catalog, 64);
  f.calls[0].respond(null, 503); await turn(); // raw
  f.calls[1].respond(null, 502); await turn(); // GitHub raw media type
  f.calls[2].respond(null, 503); await turn(); // project mirror
  assert.equal(f.calls.length, 4);
  assert.equal(f.calls[3].options.url, f.calls[1].options.url);
  assert.equal(f.calls[3].headers.Accept, 'application/vnd.github.object+json');
  return { f, job };
}
test('unsigned files use a GitHub blob ID before CDNs or third-party raw mirrors can win', async () => {
  const { f, job } = await unsignedDescriptor();
  const content = '{"items":[]}';
  f.calls[3].respond(JSON.stringify(blobInfo(content))); await turn();
  assert.equal(f.calls[4].options.url, 'https://fastly.jsdelivr.net/gh/' + repo + '@main/' + catalogPath);
  f.calls[4].respond('{"items":{}}'); f.calls[5].respond(null, 503); await turn();
  assert.equal(f.calls[6].options.url, 'https://ghfast.top/' + catalog);
  f.calls[6].emit('redirect', 302, 'GET', 'https://other.invalid/' + catalogPath);
  assert(f.calls[6].aborted); assert.equal(f.calls[6].follows, 0);
  f.calls[7].emit('redirect', 302, 'GET', catalog); assert.equal(f.calls[7].follows, 1);
  f.calls[7].respond(content); assert.equal((await job.promise).toString(), content);
});

test('invalid or cancelled GitHub descriptors never start unverified mirrors', async () => {
  for (const value of [{ ...blobInfo('ok'), path: 'elsewhere.js' }, { ...blobInfo('ok'), size: 66000 }, null]) {
    const { f, job } = await unsignedDescriptor();
    if (value === null) job.cancel();
    f.calls[3].respond(JSON.stringify(value));
    await assert.rejects(job.promise, value === null ? /取消/ : value.size > 64 ? { code: 'ERR_DOWNLOAD_LIMIT' } : { statusCode: 503 });
    assert.equal(f.calls.length, 4);
  }
  const { f, job } = await unsignedDescriptor();
  f.calls[3].respond(JSON.stringify({ ...blobInfo('ok'), encoding: 'base64', content: Buffer.from('ok').toString('base64') }));
  assert.equal((await job.promise).toString(), 'ok'); assert.equal(f.calls.length, 4);
});

test('a release without an expected SHA checks the exact asset URL and official digest', async () => {
  const f = fixture({ delay: 500 }), job = f.start(component, 9);
  f.calls[0].respond(null, 503); await turn();
  assert(f.calls[1].options.url.endsWith('/releases/tags/v0.1.20'));
  f.calls[1].respond(JSON.stringify({ assets: [
    { browser_download_url: component + '.other', size: 4, digest: 'sha256:' + hash('fake') },
    { browser_download_url: component, size: 4, digest: 'sha256:' + hash('good') }
  ] })); await turn();
  f.calls[2].respond('fake');
  f.calls[3].emit('redirect', 302, 'GET', 'https://release-assets.githubusercontent.com/fixture');
  assert.equal(f.calls[3].follows, 1);
  f.calls[3].respond('good'); assert.equal((await job.promise).toString(), 'good');
});
