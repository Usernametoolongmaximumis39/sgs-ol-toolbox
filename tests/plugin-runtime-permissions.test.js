import { deflateRawSync } from 'node:zlib';
import assert from 'node:assert/strict';
import test from 'node:test';
import { Settings } from '../src/core/storage.js';
import { PluginManager } from '../src/core/plugins.js';
import { SessionJournal } from '../src/core/session.js';
import { checkedEffects } from '../src/core/isolation/runtime.js';
import { usesRuntimePermissions } from '../src/shared/plugin-permissions.js';
import { PACKAGE_FORMAT, packageDigest } from '../src/core/packages.js';
import { MarketClient } from '../src/market/client.js';

const manifest = {
  id: 'community.test', name: '申请演练', description: '权限', icon: 'tools', priority: 100,
  version: '1.0.0', apiVersion: 1, contractVersion: 1, minCoreVersion: '0.7.78',
  categories: ['tools'], permissions: ['storage', 'events', 'panel'], journalEvents: ['MsgGameTurnNtf'],
};
const id = manifest.id;
async function packet(version = '1.0.0') {
  const m = { ...manifest, version };
  const code = 'throw Error("must not execute in page")';
  return { format: PACKAGE_FORMAT, manifest: m, code, sha256: await packageDigest(m, code) };
}
const turn = () => new Promise(resolve => setImmediate(resolve));
const launch = { requestPermissions: () => true };
const request = name => ({ permission: { name, reason: '只为此功能申请' } });

// Simulate arbitrary replies from an interpreter. A modified guest SDK must
// not let unapproved effects, secrets or fabricated grants cross the host.
function harness(t, decide = () => 'dismiss') {
  const original = Object.getOwnPropertyDescriptors(globalThis);
  const workers = [], prompts = [], data = new Map();
  globalThis.__SGS_TOOLBOX_ISOLATION_WORKER__ = deflateRawSync(Buffer.from([0,0,0,0,1,0,0,0,0,59])).toString('base64');
  globalThis.Worker = class {
    messages = [];
    constructor() { workers.push(this); }
    postMessage(message) {
      this.messages.push(message);
      if (message.kind === 'start') queueMicrotask(() => this.respond(this.initial || {}));
    }
    respond(effects = {}) { this.onmessage?.({ data: { result: JSON.stringify(effects) } }); }
    terminate() { this.terminated = true; }
  };
  const store = {
    records: [], async list() { return structuredClone(this.records); },
    async put(record) {
      if (store.fail) throw Error('未保存');
      this.records = [structuredClone(record)];
    },
  };
  const settings = new Settings({ getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) });
  const journal = new SessionJournal();
  const ui = { requestPluginPermission: value => { prompts.push(value); return decide(value); } };
  const manager = new PluginManager({ store, settings, journal, context: { ui } });
  t.after(() => {
    manager.dispose();
    for (const key of ['Worker', '__SGS_TOOLBOX_ISOLATION_WORKER__']) {
      if (original[key]) Object.defineProperty(globalThis, key, original[key]);
      else delete globalThis[key];
    }
  });
  return { manager, settings, store, journal, workers, prompts, row: () => manager.list()[0] };
}

test('only packages opting into the new minimum core can use runtime permissions, catalog cannot switch modes', async () => {
  for (const minCoreVersion of ['0.7.77', '0.6.99', undefined])
    assert.equal(usesRuntimePermissions({ ...manifest, minCoreVersion }), false);
  for (const minCoreVersion of ['0.7.78', '0.7.100', '0.8.0', '1.0.0'])
    assert.equal(usesRuntimePermissions({ ...manifest, minCoreVersion }), true);
  assert.equal(usesRuntimePermissions({ ...manifest, permissions: undefined }), false);
  const market = new MarketClient(), pkg = await packet();
  const row = { ...manifest, sha256: pkg.sha256, packageUrl: 'packages/community.test/1.0.0.json' };
  market.validatePackage(row, pkg);
  assert.throws(() => market.validatePackage({ ...row, minCoreVersion: '0.7.77' }, pkg), /权限/);
});

test('only a declared bounded capability may be requested and its request confers no access', () => {
  const output = value => checkedEffects(JSON.stringify(value), [], ['storage']);
  assert.deepEqual(output(request('storage')).permission, request('storage').permission);
  for (const input of [request('events'), request('network'), { permission: null },
    { permission: { ...request('storage').permission, allow: true } },
    { permission: { name: 'storage', reason: 'x'.repeat(161) } },
    { permission: { name: 'storage', reason: '\u202e伪造' } },
    { ...request('storage'), saved: {} }, { ...request('storage'), panel: { text: 'x', labels: [] }, revision: 1 }])
    assert.throws(() => output(input), /权限/);
});

test('no initial access, stale controls fail, temporary grants expire, decisions follow the exact digest', async t => {
  const { manager, settings, store, journal, workers, row } = harness(t, ({ name }) => name === 'storage' ? 'once' : 'deny');
  const pkg = await packet();
  const secret = { n: 42 };
  settings.set('@isolated-data:' + id + ':' + pkg.sha256, secret);
  await manager.init();
  await manager.install({ ...pkg, permissionStates: { storage: 'allow' } }, launch);
  const worker = workers[0];
  assert.deepEqual(row().permissionStates, { storage: 'ask', events: 'ask', panel: 'ask' });
  assert.equal(worker.messages[0].saved, undefined);
  journal.push('MsgGameTurnNtf', { record: 'never delivered' });
  assert.equal(worker.messages.length, 1);
  await assert.rejects(manager.setPermission(id, 'storage', 'allow', 'a'.repeat(64)), /版本/);
  await assert.rejects(manager.setPermission(id, 'network', 'allow', pkg.sha256), /权限/);
  await manager.setPermission(id, 'events', 'allow', pkg.sha256);
  assert.equal(worker.terminated, true);
  const run = workers.at(-1);
  journal.push('MsgGameTurnNtf', { hidden: true });
  assert.deepEqual(run.messages[1].event, { type: 'MsgGameTurnNtf', seq: 2 });
  run.respond(request('storage'));
  await turn();
  assert.deepEqual(run.messages.at(-1), { kind: 'decision', name: 'storage', decision: 'granted', saved: secret });
  assert.equal(row().permissionStates.storage, 'once');
  run.respond(request('panel'));
  await turn();
  assert.equal(run.messages.at(-1).decision, 'denied');
  run.respond();
  await manager.reload(id);
  assert.deepEqual(row().permissionStates, { storage: 'ask', events: 'allow', panel: 'deny' });
  assert.equal(workers.at(-1).messages[0].saved, undefined);
  const next = await packet('2.0.0');
  store.fail = true;
  await assert.rejects(manager.install(next, launch), /未保存/);
  assert.deepEqual(row().permissionStates, { storage: 'ask', events: 'allow', panel: 'deny' });
  store.fail = false;
  await manager.install(next, launch);
  assert.deepEqual(row().permissionStates, { storage: 'ask', events: 'ask', panel: 'ask' });
  await manager.rollback(id, launch);
  assert.deepEqual(row().permissionStates, { storage: 'ask', events: 'ask', panel: 'ask' });
  await manager.setPermission(id, 'storage', 'allow', pkg.sha256);
  assert.deepEqual(workers.at(-1).messages[0].saved, secret);
  await manager.revokePermissions(id);
  assert.ok(workers.at(-1).terminated);
  await manager.enable(id, true, launch);
  assert.equal(workers.at(-1).messages[0].saved, undefined);
});

test('a prompt does not block disabling and a late answer cannot authorize another run', async t => {
  let resolve;
  const { manager, workers, prompts, row, journal } = harness(t, () => new Promise(done => { resolve = done; }));
  const pkg = await packet();
  await manager.init();
  await manager.install(pkg, launch);
  await manager.setPermission(id, 'events', 'allow', pkg.sha256);
  const run = workers.at(-1);
  journal.push('MsgGameTurnNtf', {});
  run.respond(request('storage'));
  await turn();
  assert.equal(prompts.length, 1);
  await manager.disable(id);
  assert.equal(prompts[0].signal.aborted, true);
  resolve('allow');
  await turn();
  assert.equal(row().permissionStates.storage, 'ask');
  await manager.enable(id);
  assert.equal(workers.at(-1).messages[0].saved, undefined);
  assert.equal(run.messages.length, 2);
});

test('an unauthorized write stops only the requesting worker and leaves persisted data untouched', async t => {
  const { manager, journal, settings, workers, row } = harness(t);
  const pkg = await packet();
  await manager.init();
  await manager.install(pkg, launch);
  await manager.setPermission(id, 'events', 'allow', pkg.sha256);
  journal.push('MsgGameTurnNtf', {});
  workers.at(-1).respond({ ...request('storage'), saved: { n: 1 } });
  assert.equal(row().active, false);
  assert.equal(workers.at(-1).terminated, true);
  assert.match(row().error, /本机设置权限/);
  assert.equal(settings.get('@isolated-data:' + id + ':' + pkg.sha256), undefined);
});
