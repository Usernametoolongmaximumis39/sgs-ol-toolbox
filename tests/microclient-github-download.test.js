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
function fixture({ policy = () => 'DIRECT', env = {}, enabled = () => true, interfaces = () => ({}) } = {}) {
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
        const res = Object.assign(new EventEmitter(), { statusCode, headers });
        this.emit('response', res);
        if (data != null) { res.emit('data', Buffer.from(data)); res.emit('end'); }
        return res;
      }
    });
    calls.push(req); return req;
  } };
  return { ...mod.createGithubDownloads({ net, session, env, enabled, interfaces, delay: 5 }), calls, policies };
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
