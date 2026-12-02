import assert from 'node:assert/strict';
import { createHash, randomBytes, webcrypto } from 'node:crypto';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import local from '../microclient/local-sync.cjs';
import { buildMicroclientSyncPayload } from '../tools/build-microclient.mjs';
import { createPairingRequest } from '../src/core/sync-pairing-code.js';

const sha256 = data => createHash('sha256').update(data).digest('hex');
const archive = Buffer.from('verified test archive');
const repo = 'Usernametoolongmaximumis39/sgs-ol-toolbox-sync-server';
const asset = 'sgs-ol-toolbox-sync-server.tar.gz';
const serverModule = new URL('../tools/sync-admin/server.mjs', import.meta.url).href;
const releaseUrl = version => 'https://github.com/' + repo + '/releases/download/v' + version + '/' + asset;
const manifest = version => Buffer.from(JSON.stringify({ tag_name: 'v' + version, assets: [{
  name: asset, size: archive.length, digest: 'sha256:' + sha256(archive), browser_download_url: releaseUrl(version),
}] }));
async function enrollment(userCode) {
  const request = await createPairingRequest(webcrypto);
  const token = () => randomBytes(32).toString('base64url');
  return { userCode, request: request.code, requestId: request.id, device: token(), recovery: token(), installation: token() };
}
function launchBundledOnEphemeralPort(release) {
  return (program, args, options) => {
    // The isolated worker can run alongside an installed microclient.
    const worker = join(release, 'tools/sync-admin/microclient-worker.mjs');
    const source = readFileSync(worker, 'utf8');
    assert.match(source, /port: 17439\b/);
    writeFileSync(worker, source.replace(/port: 17439\b/, 'port: 0')
      .replace('embedded: {', "updateFetch: async () => { throw new Error('offline fixture'); }, embedded: {"));
    return spawn(program, args, options);
  };
}

test('microclient starts the bundled sync server offline when the Node runtime is available', async t => {
  const bundled = await buildMicroclientSyncPayload(resolve(import.meta.dirname, '..'));
  const profile = await mkdtemp(join(tmpdir(), 'sgs-micro-bundled-sync-'));
  const release = join(profile, 'sgs-toolbox-private-sync', 'releases', bundled.version);
  const urls = [], startup = [];
  const knownOrigins = {};
  let firewallChecks = 0;
  const manager = local.createLocalSync({
    app: { getPath: () => profile }, bundled, runtimePath: process.execPath,
    fetch(url) { urls.push(url); throw new Error('unexpected network access'); },
    startup: enabled => startup.push(enabled),
    addressOrigins: () => knownOrigins,
    firewallStatus() { firewallChecks++; return 'enabled'; },
    launch: launchBundledOnEphemeralPort(release),
  });
  t.after(async () => {
    await manager.handle({ action: 'sync:stop' });
    if (dirname(resolve(profile)) === resolve(tmpdir())) await rm(profile, { recursive: true, force: true });
  });
  await manager.resume();
  assert.equal((await manager.handle({ action: 'sync:status' })).version, undefined);
  assert.equal((await manager.handle({ action: 'sync:summary' })).running, false);
  assert.equal(firewallChecks, 0);
  const occupied = createServer(socket => socket.destroy());
  occupied.listen(0, '127.0.0.1');
  await once(occupied, 'listening');
  t.after(() => new Promise(resolve => occupied.close(resolve)));
  const controlFile = join(profile, 'sgs-toolbox-private-sync', 'control.json');
  const secret = randomBytes(32).toString('base64url');
  await mkdir(dirname(controlFile));
  await writeFile(controlFile, JSON.stringify({ controlPort: occupied.address().port, secret }));
  const status = await manager.handle({ action: 'sync:start' });
  assert.equal(status.running, true);
  const control = JSON.parse(await readFile(controlFile, 'utf8'));
  assert.notEqual(control.controlPort, occupied.address().port);
  assert.equal(control.secret, secret);
  assert.equal(status.service.version, bundled.version);
  assert.equal(status.service.firewall, 'enabled');
  assert.deepEqual(await manager.handle({ action: 'sync:summary' }), { version: bundled.version, running: true, primaryReady: false, connectedCount: 0 });
  assert.equal((await manager.handle({ action: 'sync:status' })).service.firewall, 'enabled');
  assert.equal(firewallChecks, 1);
  assert.equal(status.startup, true);
  assert.equal(status.service.updates.enabled, true);
  assert.deepEqual(startup, [true]);
  assert.deepEqual(urls, []);
  assert.ok((await readFile(join(release, 'tools/ledger-preview/preview.js'))).length > 0);
  const [child, primary] = await Promise.all([enrollment('0000000042'), enrollment('0000000041')]);
  assert.deepEqual(await manager.enroll(child), { error: 'primary_unclaimed' });
  assert.equal((await manager.handle({ action: 'sync:status' })).service.count, 0);
  await assert.rejects(manager.handle({ action: 'sync:pair', pin: '1234' }), /primary_unclaimed/);
  await assert.rejects(manager.handle({ action: 'sync:view', id: 'a'.repeat(64) }), /primary_unclaimed/);
  const [claimed, competing] = await Promise.all([manager.enroll({ ...primary, claim: true }), manager.enroll({ ...child, claim: true })]);
  assert.ok(claimed.account);
  assert.deepEqual(competing, { error: 'primary_already_claimed' });
  assert.equal((await manager.enroll({ ...primary, claim: true })).account, claimed.account);
  const enrolledChild = await manager.enroll(child);
  assert.ok(enrolledChild.account);
  assert.deepEqual(await manager.handle({ action: 'sync:summary' }), { version: bundled.version, running: true, primaryReady: true, connectedCount: 2 });
  assert.deepEqual((await manager.handle({ action: 'sync:status' })).service.accounts.map(({ role }) => role), ['main', 'child']);
  const primaryLink = await manager.handle({ action: 'sync:view', id: claimed.account });
  const childLink = await manager.handle({ action: 'sync:view', id: enrolledChild.account });
  assert.match(primaryLink, /^http:\/\/127\.0\.0\.1:\d+\/ledger\/\?view=[A-Za-z0-9_-]{43}$/);
  assert.notEqual(primaryLink, childLink);
  for (const url of [primaryLink, childLink]) {
    const reply = await fetch(url);
    assert.equal(reply.status, 200);
    assert.match(await reply.text(), /账本预览/);
  }
  const left = await fetch(new URL('/v1/unbind', childLink), {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:17321',
      Authorization: 'Bearer ' + child.device }, body: '{}',
  });
  assert.equal(left.status, 200);
  const afterUnbind = await manager.handle({ action: 'sync:status' });
  assert.equal(afterUnbind.service.accounts.find(row => row.id === enrolledChild.account).deviceCount, 0);
  assert.equal((await manager.handle({ action: 'sync:summary' })).connectedCount, 1);
  assert.equal((await fetch(childLink)).status, 200);
  await assert.rejects(manager.handle({ action: 'sync:view', id: 'a'.repeat(64) }), /not_found/);
  await manager.handle({ action: 'sync:remove', id: enrolledChild.account });
  await assert.rejects(manager.handle({ action: 'sync:view', id: enrolledChild.account }), /not_found/);
  assert.equal((await fetch(childLink)).status, 404);
  const last = await fetch(new URL('/v1/unbind', primaryLink), {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:17321',
      Authorization: 'Bearer ' + primary.device }, body: '{}',
  });
  assert.equal(last.status, 200);
  assert.deepEqual(await manager.handle({ action: 'sync:summary' }), { version: bundled.version, running: true, primaryReady: true, connectedCount: 0 });
  assert.equal((await fetch(primaryLink)).status, 200);
  assert.deepEqual(await manager.enroll({ userCode: primary.userCode, check: true }), { error: 'primary_disconnected' });
  assert.deepEqual(await manager.enroll({ userCode: child.userCode, check: true }), { error: 'primary_reconnect_required' });
  const reconnect = await enrollment(primary.userCode);
  assert.deepEqual(await manager.enroll(reconnect), { error: 'primary_disconnected' });
  assert.deepEqual(await manager.enroll({ ...child, claim: true }), { error: 'primary_already_claimed' });
  await assert.rejects(manager.handle({ action: 'sync:pair', pin: '1234' }), /primary_disconnected/);
  const pairing = await fetch(new URL('/v1/private/request', primaryLink), {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:17321' },
    body: JSON.stringify({ request: reconnect.request }),
  });
  assert.equal(pairing.status, 403);
  assert.equal((await pairing.json()).error, 'primary_disconnected');
  assert.equal((await manager.enroll({ ...reconnect, claim: true })).account, claimed.account);
  assert.equal((await manager.handle({ action: 'sync:summary' })).connectedCount, 1);
  const mappedHost = '203.0.113.85:25439';
  const mappedUrl = 'http://' + mappedHost;
  assert.equal((await manager.handle({ action: 'sync:endpoint', custom: mappedHost })).service.customAddressOrigin, 'unknown');
  knownOrigins['203.0.113.85'] = 'dhcp';
  assert.equal((await manager.handle({ action: 'sync:status' })).service.customAddressOrigin, 'dhcp');
  assert.equal((await manager.handle({ action: 'sync:status' })).service.customEndpoint, mappedUrl);
  const qr = await manager.handle({ action: 'sync:scan', origin: mappedUrl });
  assert.match(qr.image, /^data:image\/gif;base64,/);
  assert.ok(qr.remaining > 290000 && qr.remaining <= 300000);
  await assert.rejects(manager.handle({ action: 'sync:endpoint', name: '不存在的网卡', url: 'http://192.0.2.1' }), /网卡地址当前不可用/);
  const endpoint = status.service.endpoints[0];
  if (endpoint) {
    const { name, url } = endpoint;
    await manager.handle({ action: 'sync:endpoint', name, url });
    const other = local.createLocalSync({ app: { getPath: () => profile } });
    const otherState = await other.handle({ action: 'sync:status' });
    assert.deepEqual(otherState.preferredEndpoint, { name, url });
    assert.equal(otherState.service.customEndpoint, '');
  }
  assert.equal((await manager.handle({ action: 'sync:endpoint', url: null })).preferredEndpoint, null);
  await manager.handle({ action: 'sync:startup', enabled: false });
  await manager.handle({ action: 'sync:mirror', enabled: false });
  const resumed = await manager.handle({ action: 'sync:start' });
  assert.deepEqual(startup, [true, false]);
  assert.equal(resumed.startup, false);
  assert.equal(resumed.service.updates.enabled, false);
});

test('microclient downloads on demand, retains its offline runtime, and rejects a damaged update', async t => {
  const profile = await mkdtemp(join(tmpdir(), 'sgs-micro-sync-'));
  const root = join(profile, 'sgs-toolbox-private-sync');
  const calls = [], startup = [];
  let version = '0.1.14', corrupt = false;
  const download = Promise.withResolvers();
  const continueDownload = Promise.withResolvers();
  const app = { getPath: () => profile };
  const options = { app, runtimePath: process.execPath,
    startup: enabled => startup.push(enabled),
    firewallStatus() { throw new Error('firewall policy unavailable'); },
    async fetch(url, _limit, { onProgress } = {}) {
      calls.push(url);
      if (url.startsWith('https://api.github.com/')) return manifest(version);
      if (!corrupt) {
        onProgress?.(8, null);
        download.resolve();
        await continueDownload.promise;
        onProgress?.(archive.length, null);
      }
      return corrupt ? Buffer.alloc(archive.length) : archive;
    },
    async extract(_archive, target) {
      const worker = join(target, 'tools/sync-admin/microclient-worker.mjs');
      await mkdir(dirname(worker), { recursive: true });
      await writeFile(join(target, 'server-version.json'), JSON.stringify({ version }));
      await writeFile(worker, `
        import { readFileSync } from 'node:fs';
        import { join } from 'node:path';
        import { startManagedSync } from ${JSON.stringify(serverModule)};
        const root = process.argv[2];
        const { secret, controlPort } = JSON.parse(readFileSync(join(root, 'control.json'), 'utf8'));
        await startManagedSync({ dataDir: join(root, 'data'), port: 0, adminPort: controlPort,
          updateFetch: async () => { throw new Error('offline fixture'); }, embedded: { secret, version: ${JSON.stringify(version)} } });
      `);
    }
  };
  const manager = local.createLocalSync(options);
  t.after(async () => {
    await manager.handle({ action: 'sync:stop' });
    if (dirname(resolve(profile)) === resolve(tmpdir())) await rm(profile, { recursive: true, force: true });
  });
  assert.equal((await manager.handle({ action: 'sync:status' })).running, false);
  await manager.resume();
  assert.deepEqual(calls, []);
  const starting = manager.handle({ action: 'sync:start' });
  await download.promise;
  try {
    assert.deepEqual(await manager.handle({ action: 'sync:transfer' }), {
      busy: 'start', progress: { phase: 'component', received: 8, total: archive.length },
    });
  } finally { continueDownload.resolve(); }
  const started = await starting;
  assert.equal(started.running, true);
  assert.equal(started.service.firewall, 'unknown');
  assert.deepEqual(await manager.handle({ action: 'sync:transfer' }), { busy: null, progress: null });
  assert.equal(calls.length, 2);
  assert.deepEqual(startup, [true]);
  const cache = join(root, 'data/updates');
  const bytes = Buffer.from('verified catalog');
  await mkdir(join(cache, 'objects'), { recursive: true });
  await writeFile(join(cache, 'objects', sha256(bytes)), bytes);
  await writeFile(join(cache, 'current.json'), JSON.stringify({ files: { 'plugins/catalog.json': sha256(bytes) } }));
  assert.deepEqual(await manager.cache('plugins/catalog.json', 1024), bytes);
  await writeFile(join(cache, 'objects', sha256(bytes)), 'invalid');
  assert.equal(await manager.cache('plugins/catalog.json', 1024), null);
  version = '0.1.15';
  corrupt = true;
  await assert.rejects(manager.handle({ action: 'sync:update' }), /摘要校验失败/);
  assert.equal((await manager.handle({ action: 'sync:status' })).service.version, '0.1.14');
  const afterDownload = calls.length;
  assert.equal((await manager.handle({ action: 'sync:stop' })).running, false);
  const offline = local.createLocalSync({ ...options, fetch: async () => { throw new Error('unexpected network access'); } });
  await offline.resume();
  assert.equal((await offline.handle({ action: 'sync:status' })).running, false);
  assert.equal((await offline.handle({ action: 'sync:start' })).service.version, '0.1.14');
  assert.equal(calls.length, afterDownload);
  await offline.handle({ action: 'sync:mirror', enabled: false });
  const bundled = await buildMicroclientSyncPayload(resolve(import.meta.dirname, '..'));
  const upgraded = local.createLocalSync({ ...options, bundled, fetch: async () => { throw new Error('unexpected network access'); },
    launch: launchBundledOnEphemeralPort(join(root, 'releases', bundled.version)) });
  await upgraded.resume();
  const resumed = await upgraded.handle({ action: 'sync:status' });
  assert.equal(resumed.service.version, bundled.version);
  assert.equal(resumed.service.updates.enabled, false);
  assert.deepEqual(await upgraded.enroll(await enrollment('41')), { error: 'primary_unclaimed' });
});

test('GitHub check times the release API and download independently, reuses results and retries on request', async () => {
  const calls = [];
  let failure = 'download';
  const check = { action: 'sync:github-check' };
  const manager = local.createLocalSync({
    async fetch(url, _limit, options) {
      calls.push({ url, options });
      if (url.startsWith('https://api.github.com/')) {
        if (failure === 'api') throw Object.assign(new Error('dns'), { code: 'ENOTFOUND' });
        return manifest('0.1.14');
      }
      if (failure === 'download') throw Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' });
    }
  });
  const [first, duplicate] = await Promise.all([manager.handle(check), manager.handle({ ...check, force: true })]);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].url, releaseUrl('0.1.14'));
  assert.equal(calls[1].options.probe, true);
  assert.equal(calls[1].options.timeoutMs, calls[0].options.timeoutMs);
  assert.equal(first.download.issue, '连接超时');
  assert.ok(Number.isFinite(first.api.elapsed));
  assert.deepEqual(first, duplicate);
  assert.deepEqual(first, await manager.handle(check));
  assert.equal(calls.length, 2);

  failure = null;
  assert.ok(Number.isFinite((await manager.handle({ ...check, force: true })).download.elapsed));
  assert.equal(calls.length, 4);

  failure = 'api';
  const failed = await manager.handle({ ...check, force: true });
  assert.deepEqual(failed.api, { issue: '域名解析失败' });
  assert.deepEqual(failed.download, { skipped: true });
  assert.equal(calls.length, 5);
});
