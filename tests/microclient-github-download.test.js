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
  const calls = [], policies = [], partitions = [];
  const session = { defaultSession: { resolveProxy: url => { policies.push(url); return policy(url); } } };
  session.fromPartition = (name, opts) => {
    assert.equal(opts.cache, false);
    assert.ok(!name.includes('password'));
    const partition = { setProxy: async opts => { partition.rule = opts; } };
    partitions.push(partition);
    return partition;
  };
  const net = { request(options) {
    assert(options.session === session.defaultSession || partitions.includes(options.session));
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
  return { ...mod.createGithubDownloads({ net, session, env, enabled, interfaces, delay: 5, ...timing }), calls, policies, partitions };
}
test('OL skin pages require a pinned project path and a digest', async () => {
  const f = fixture(), sha256 = hash('page');
  const base = raw.replace('/main/', '/' + 'a'.repeat(40) + '/') + 'ol-skins/1.0.0/74002/';
  for (const name of ['static/seat.png', 'dynamic/daiji.json', 'dynamic/beijing.atlas', 'dynamic/xingxiang_5.png']) {
    const url = base + name;
    assert.equal(f.supports(url), false);
    assert.equal(f.supports(url, sha256), true);
    assert.equal(f.supports(url.replace('a'.repeat(40), 'main'), sha256), false);
    assert.equal(f.supports(url.replace(repo, 'example/other'), sha256), false);
  }
  assert.equal(f.supports(base + 'dynamic/other.json', sha256), false);
  const job = f.start(base + 'dynamic/daiji.json', 8, { sha256 });
  f.calls[0].respond('page');
  assert.equal((await job.promise).toString(), 'page');
});
test('fast responses make no extra connection, but a trickle cannot starve other routes', async () => {
  const f = fixture();
  const job = f.start(catalog, 30);
  const res = f.calls[0].respond(null);
  res.emit('data', Buffer.from('ok')); res.emit('end');
  assert.equal((await job.promise).toString(), 'ok');
  assert.deepEqual(f.policies, []); assert.equal(f.calls.length, 1);
  const next = f.start(script, 30, { sha256: hash('good') });
  const slow = f.calls[1].respond(null);
  for (let i = 0; i < 5; i++) { slow.emit('data', Buffer.from('x')); await wait(3); }
  f.calls.find(req => req.options.url.startsWith('https://fastly.')).respond('good');
  assert.equal((await next.promise).toString(), 'good');
  assert(f.calls[1].aborted);
});
test('slow metadata races only the same GitHub file and cancels the losing request', async () => {
  const f = fixture(), job = f.start(catalog, 20);
  await wait(15);
  assert.deepEqual(f.policies, [catalog, 'https://api.github.com/repos/' + repo + '/contents/plugins/catalog.json?ref=main']);
  assert.equal(f.calls[1].headers.Accept, 'application/vnd.github.raw+json');
  assert(f.calls.every(req => !req.headers.Origin && !req.headers['Sec-Fetch-Mode']));
  f.calls[1].respond('new'); assert.equal((await job.promise).toString(), 'new'); assert(f.calls[0].aborted);
});
test('disabling acceleration keeps the original path with PAC/HTTP/SOCKS, mixed policies, VPN and environment', async () => {
  for (const opts of [
    { policy: () => 'PROXY 127.0.0.1:7890' }, { policy: () => 'SOCKS5 proxy:1080' },
    { policy: () => 'DIRECT; PROXY proxy:80' }, { policy: u => u === catalog ? 'DIRECT' : 'HTTPS proxy:443' },
    { policy: () => '' }, { policy: () => Promise.reject(Error('PAC failed')) },
    { env: { https_proxy: 'proxy' } }, { env: { ALL_PROXY: 'socks' } }, { enabled: () => false },
    ...['Wintun', 'Clash', 'tun0', 'TAP-Windows Adapter V9', 'WireGuard Tunnel', '网易UU加速器'].map(name =>
      ({ interfaces: () => ({ [name]: [{ internal: false }] }) })), { interfaces: () => { throw Error('unavailable'); } }
  ]) {
    const f = fixture({ ...opts, enabled: () => false }), job = f.start(catalog, 10);
    await wait(12); f.calls[0].respond('ok');
    assert.equal((await job.promise).toString(), 'ok'); assert.equal(f.calls.length, 1);
  }
});
test('proxy and VPN detection never suppress a verified route; direct attempts use a separate session', async () => {
  for (const opts of [{ policy: () => 'PROXY 127.0.0.1:7890' }, { policy: () => 'SOCKS5 proxy:1080' },
    { policy: () => 'DIRECT; PROXY proxy:80' }, { policy: () => Promise.reject(Error('PAC failed')) },
    { env: { HTTPS_PROXY: 'http://name:password@localhost:8080' } }]) {
    const f = fixture(opts), job = f.start(script, 8, { sha256: hash('good') });
    await wait(25);
    const bypass = f.calls.find(req => req.options.url.includes('fastly.') && req.options.session.rule?.mode === 'direct');
    assert(bypass);
    assert(f.calls.some(req => req.options.url.includes('fastly.') && req.options.session !== bypass.options.session));
    assert(f.calls.every(req => !req.headers.Authorization && !req.headers['Proxy-Authorization']));
    assert.equal(f.partitions.filter(partition => partition.rule.mode === 'direct').length, 1);
    f.calls[0].respond(null, 407);
    bypass.respond('good');
    assert.equal((await job.promise).toString(), 'good');
  }
});
test('only bytes matching the published digest can win from either origin', async () => {
  for (const [primary, backup] of [['ok', 'stale'], ['stale', 'ok']]) {
    const f = fixture(), job = f.start(script, 20, { sha256: hash('ok') });
    await wait(12); assert.equal(f.calls[1].options.url, 'https://api.github.com/repos/' + repo + '/contents/microclient/toolbox.js?ref=main');
    assert(f.calls.every(call => !call.headers.Origin && !call.headers['Sec-Fetch-Mode']));
    f.calls[1].respond(backup); f.calls[0].respond(primary);
    assert.equal((await job.promise).toString(), 'ok');
  }
});
test('early failure, original status, streamed limit, cancellation and hung PAC have bounded outcomes', async () => {
  const f = fixture();
  let job = f.start(catalog, 3);
  f.calls[0].respond(null, 404); await wait(1); f.calls[1].respond(null, 502);
  await turn(); f.calls[2].respond(null, 403); await turn(); f.calls[3].respond(null, 404);
  await assert.rejects(job.promise, { statusCode: 404 });
  job = f.start(catalog, 2); f.calls[4].respond('long'); await wait(1); f.calls[5].respond('long');
  await turn(); f.calls[6].respond(null, 403); await turn(); f.calls[7].respond('too long');
  await assert.rejects(job.promise, /过大/);
  job = f.start(catalog, 2); await wait(10); job.cancel(); await assert.rejects(job.promise, /取消/);
  assert(f.calls[8].aborted && f.calls[9].aborted);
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
test('only project resources qualify and disabled acceleration never retries a challenge', async () => {
  const f = fixture({ enabled: () => false });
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
test('the pinned sync runtime can bypass a bad proxy without sending its URL to public nodes', async () => {
  const f = fixture({ policy: () => 'PROXY localhost:1' });
  const url = 'https://nodejs.org/dist/v24.22.3/win-x64/node.exe';
  assert.throws(() => f.start(url, 100), /摘要/);
  assert.equal(f.supports(url + '?token=x'), false);
  assert.equal(f.supports(url.replace('node.exe', 'other.exe')), false);
  const job = f.start(url, 100, { sha256: hash('binary') });
  f.calls[0].respond(null, 407);
  await turn();
  const bypass = f.calls.find(req => req.options.session.rule?.mode === 'direct' && req.options.url.includes('/download/release/'));
  assert(bypass && f.calls.every(req => new URL(req.options.url).origin === 'https://nodejs.org'));
  f.calls.find(req => req.options.url === url && req !== f.calls[0]).respond('portal');
  bypass.respond('binary');
  assert.equal((await job.promise).toString(), 'binary');
});

const turn = () => new Promise(resolve => setImmediate(resolve));
test('invalid HTTP 200 update metadata cannot win or cancel the verified GitHub API result', async () => {
  for (const path of ['microclient/update.json', 'microclient/runtime-update.json']) {
    const f = fixture({ delay: 1000 }), url = raw + path;
    const job = f.start(url, 512, { validate(bytes) {
      if (JSON.parse(bytes).version !== '1.2.3') throw Error('bad manifest');
    } });
    f.calls[0].respond('<html>login</html>');
    await turn();
    assert.equal(f.calls[1].options.url, 'https://api.github.com/repos/' + repo + '/contents/' + path + '?ref=main');
    f.calls[1].respond('{"message":"error"}');
    await turn();
    const data = '{"version":"1.2.3"}';
    f.calls[2].respond(JSON.stringify({ ...blobInfo(data), path, encoding: 'base64', content: Buffer.from(data).toString('base64') }));
    assert.equal((await job.promise).toString(), data);
    assert(f.calls.every(req => ['raw.githubusercontent.com', 'api.github.com'].includes(new URL(req.options.url).hostname)));
  }
});

test('runtime downloads return to the original after every accelerated route fails, keeping the digest', async () => {
  for (const path of ['microclient/runtime-host.cjs', 'microclient/runtime-preload.cjs']) {
    for (const good of [true, false]) {
      const url = raw + path, f = fixture({ delay: 1000 });
      const job = f.start(url, 100, { sha256: hash('correct') });
      f.calls[0].respond(null, 503); await turn();
      for (const req of f.calls.slice(1)) req.respond('outdated');
      await turn();
      for (const req of f.calls.slice(4)) req.emit('redirect', 302, 'GET', 'https://dl.3gs.xyz/' + path);
      await turn();
      assert.deepEqual(f.calls.map(req => new URL(req.options.url).hostname), [
        'raw.githubusercontent.com', 'api.github.com', 'fastly.jsdelivr.net', 'cdn.jsdelivr.net',
        'ghfast.top', 'gh-proxy.com', 'gh.monlor.com', 'raw.githubusercontent.com'
      ]);
      assert(f.calls.every(req => req.follows === 0));
      assert.equal(f.calls.at(-1).options.url, url);
      f.calls.at(-1).respond(good ? 'correct' : 'bad');
      if (good) assert.equal((await job.promise).toString(), 'correct');
      else await assert.rejects(job.promise, /摘要校验失败/);
    }
  }
});

test('the final origin retry keeps a streaming CDN alive until verification, failure or cancellation', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const result of ['ok', 'corrupt', 'disabled', 'denied', 'timeout']) {
    const f = fixture({ delay: 1200 }), job = f.start(script, 64, { timeoutMs: 10000, sha256: hash('correct') });
    f.calls[0].respond(null, 503); await turn();
    const cdn = f.calls[2].respond(null);
    cdn.emit('data', Buffer.from('cor'));
    t.mock.timers.tick(2500); await turn();
    t.mock.timers.tick(4400); await turn();
    const retry = f.calls.at(-1);
    assert.equal(retry.options.url, script);
    assert.equal(f.calls.length, 8);
    assert(!f.calls[2].aborted);
    assert(f.calls.slice(1, -1).every(req => req === f.calls[2] || req.aborted));
    if (result === 'disabled') {
      f.disable();
      assert(f.calls[2].aborted && !retry.aborted);
      retry.respond('correct');
    } else if (result === 'denied') {
      retry.respond(null, 403);
      assert(!f.calls[2].aborted);
      cdn.emit('data', Buffer.from('rect')); cdn.emit('end');
      assert.equal((await job.promise).toString(), 'correct');
      continue;
    } else if (result === 'timeout') {
      t.mock.timers.tick(3100);
      await assert.rejects(job.promise, { code: 'ETIMEDOUT' });
      assert(f.calls[2].aborted && retry.aborted);
      continue;
    } else {
      retry.respond(null, 502);
      cdn.emit('data', Buffer.from(result === 'ok' ? 'rect' : 'rupt'));
      cdn.emit('end');
      if (result === 'corrupt') {
        await assert.rejects(job.promise, { statusCode: 502 });
        continue;
      }
    }
    assert.equal((await job.promise).toString(), 'correct');
  }
});

test('only the canonical host allows public full/lite scripts and metadata', () => {
  const f = fixture();
  assert.equal(f.supports('https://dl.3gs.xyz/full/toolbox.user.js'), false);
  for (const site of [raw]) {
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
  assert.deepEqual(f.calls.slice(1).map(req => req.options.url), [
    'https://api.github.com/repos/' + repo + '/contents/' + file + '?ref=main',
    'https://fastly.jsdelivr.net/gh/' + repo + '@main/' + file, 'https://cdn.jsdelivr.net/gh/' + repo + '@main/' + file
  ]);
  f.calls[1].respond('tampered');
  await wait(45);
  assert.deepEqual(f.calls.slice(4).map(req => req.options.url), ['https://ghfast.top/' + url, 'https://gh-proxy.com/' + url, 'https://gh.monlor.com/' + url]);
  for (const req of f.calls.slice(1)) assert(!req.headers.Origin && !req.headers['Sec-Fetch-Dest']);
  f.calls[4].respond('wrong'); f.calls[5].respond('correct');
  assert.equal((await job.promise).toString(), 'correct'); assert(f.calls.slice(2, 4).every(req => req.aborted));

  const release = fixture(), asset = release.start(component, 10, { sha256: hash('release'), assetId: 9 });
  release.calls[0].respond(null, 502); await turn(); release.calls[1].respond(null, 500); await turn();
  assert.deepEqual(release.calls.slice(2).map(req => req.options.url), ['https://ghfast.top/' + component, 'https://gh-proxy.com/' + component, 'https://gh.monlor.com/' + component]);
  release.calls[2].respond('release'); assert.equal((await asset.promise).toString(), 'release');
});
test('HTTP failures and size limits on one route cannot override independently validated bytes', async () => {
  for (const failure of [404, 'too large']) {
    const f = fixture(), job = f.start(catalog, 4);
    if (failure === 404) f.calls[0].respond(null, 404);
    else f.calls[0].respond('12345');
    await turn(); f.calls[1].respond('ok');
    assert.equal((await job.promise).toString(), 'ok');
  }
  for (const statusCode of [401, 403, 404, 407, 429]) {
    const f = fixture(), job = f.start(script, 50, { sha256: hash('ok') });
    await wait(15);
    f.calls[0].respond(null, statusCode); f.calls[1].respond('ok');
    assert.equal((await job.promise).toString(), 'ok');
    assert(f.calls[2].aborted);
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
test('a catalog-authorized package rejects invalid ranged bytes before releasing the original stream', async () => {
  const f = fixture({ delay: 2000, rangeThreshold: 10 });
  const job = f.start(raw + 'plugins/packages/example/1.0.0.json', 64, { authenticated: true,
    validate: bytes => { if (!bytes.equals(payload)) throw Error('bad package'); } });
  const res = f.calls[0].respond(null, 200, fullHeaders);
  await turn();
  assert(res.paused);
  for (const req of f.calls.slice(1)) replyPart(req, Buffer.alloc(payload.length));
  assert(!res.paused && !f.calls[0].aborted);
  res.emit('data', payload); res.emit('end');
  assert.deepEqual(await job.promise, payload);
  assert.throws(() => f.start(script, 64, { authenticated: true }), /校验/);
});

test('a portal with HTTP 200 cannot win a component probe, and releases/latest has an official list fallback', async () => {
  const f = fixture({ delay: 2000 });
  const probe = f.start(component, 1000, { probe: true, assetId: 123 });
  f.calls[0].respond(null, 200, { 'content-type': ['text/html; charset=utf-8'] });
  await turn();
  assert.match(f.calls[1].options.url, /releases\/assets\/123/);
  f.calls[1].respond(null, 206);
  await probe.promise;
  const release = { tag_name: 'v1.2.3', prerelease: false, draft: false };
  const info = f.start('https://api.github.com/repos/' + repo + '-sync-server/releases/latest', 1000, {
    validate: data => assert.deepEqual(JSON.parse(data), release) });
  f.calls.at(-1).respond('<html>blocked</html>');
  await turn();
  assert.match(f.calls.at(-1).options.url, /releases\?per_page=5/);
  f.calls.at(-1).respond(JSON.stringify([{ draft: true }, { prerelease: true }, release]));
  assert.deepEqual(JSON.parse(await info.promise), release);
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
  for (const opts of [{ enabled: () => false }, { policy: () => 'PROXY host:15' }]) {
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
  assert.equal(f.calls.length, 3);
  assert.equal(f.calls[2].options.url, f.calls[1].options.url);
  assert.equal(f.calls[2].headers.Accept, 'application/vnd.github.object+json');
  return { f, job };
}
test('unsigned files use a GitHub blob ID before CDNs or third-party raw mirrors can win', async () => {
  const { f, job } = await unsignedDescriptor();
  const content = '{"items":[]}';
  f.calls[2].respond(JSON.stringify(blobInfo(content))); await turn();
  assert.equal(f.calls[3].options.url, 'https://fastly.jsdelivr.net/gh/' + repo + '@main/' + catalogPath);
  f.calls[3].respond('{"items":{}}'); f.calls[4].respond(null, 503); await turn();
  assert.equal(f.calls[5].options.url, 'https://ghfast.top/' + catalog);
  f.calls[5].emit('redirect', 302, 'GET', 'https://other.invalid/' + catalogPath);
  assert(f.calls[5].aborted); assert.equal(f.calls[5].follows, 0);
  f.calls[6].emit('redirect', 302, 'GET', catalog); assert.equal(f.calls[6].follows, 1);
  f.calls[6].respond(content); assert.equal((await job.promise).toString(), content);
});

test('invalid or cancelled GitHub descriptors never start unverified mirrors', async () => {
  for (const value of [{ ...blobInfo('ok'), path: 'elsewhere.js' }, { ...blobInfo('ok'), size: 66000 }, null]) {
    const { f, job } = await unsignedDescriptor();
    if (value === null) job.cancel();
    f.calls[2].respond(JSON.stringify(value));
    if (value) {
      await turn(); assert.equal(f.calls.at(-1).options.url, catalog); f.calls.at(-1).respond(null, 503);
    }
    await assert.rejects(job.promise, value === null ? /取消/ : { statusCode: 503 });
    assert.equal(f.calls.length, value ? 4 : 3);
  }
  const { f, job } = await unsignedDescriptor();
  f.calls[2].respond(JSON.stringify({ ...blobInfo('ok'), encoding: 'base64', content: Buffer.from('ok').toString('base64') }));
  assert.equal((await job.promise).toString(), 'ok'); assert.equal(f.calls.length, 3);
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

test('a VPN does not block official fallbacks or require changing the OS route', async () => {
  const f = fixture({ delay: 5, interfaces: () => ({ Ethernet: [{ internal: false }] }), tunnelCheck: async () => true });
  const job = f.start(catalog, 80, { timeoutMs: 1000 });
  await wait(40);
  assert.equal(f.calls.length, 2);
  assert.equal(f.calls[0].options.url, catalog);
  f.calls[1].respond('official');
  assert.equal((await job.promise).toString(), 'official');
  assert(f.calls[0].aborted);
});

test('adaptive native requests bound hedges and validate before accepting the edge', async () => {
  const f = fixture({ adaptive: true, edgeOrigin: 'https://update.3gs.xyz' });
  const job = f.start(script, 30, { sha256: hash('verified'), timeoutMs: 2000 });
  await wait(35);
  assert.equal(f.calls[1].options.url, 'https://update.3gs.xyz/microclient/toolbox.js');
  f.calls[1].respond('bad');
  f.calls[0].respond('verified');
  assert.equal((await job.promise).toString(), 'verified');
  assert.equal(f.calls.length, 2);
});

test('adaptive native catalog gives priority to Raw even if a valid old edge wins first', async () => {
  const f = fixture({ adaptive: true, edgeOrigin: 'https://update.3gs.xyz' });
  const job = f.start(catalog, 30, { validate: data => JSON.parse(data), timeoutMs: 2000 });
  await wait(35);
  assert.equal(f.calls[1].options.url, 'https://update.3gs.xyz/plugins/catalog.json');
  f.calls[1].respond('{"v":1}');
  f.calls[0].respond('{"v":2}');
  assert.equal(JSON.parse(await job.promise).v, 2);
});
