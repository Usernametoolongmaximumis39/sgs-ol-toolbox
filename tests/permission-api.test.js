import { deflateRawSync } from 'node:zlib';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createPermissionApi } from '../src/shared/permission-api.js';
import { isolatedCapabilities, isolatedCatalog } from '../src/shared/plugin-permissions.js';
import { nativeAccess } from '../src/core/native-grants.js';
import { Settings } from '../src/core/storage.js';
import { checkedEffects, startIsolated } from '../src/core/isolation/runtime.js';
import { PluginScope } from '../src/core/plugin-scope.js';

const next = () => new Promise(resolve => setImmediate(resolve));
test('both SDKs expose immutable descriptions and a serial, per-name result, including partial refusal', async () => {
  const input = ['game', 'storage', 'panel'], asks = [], states = new Map();
  const api = createPermissionApi(input, isolatedCapabilities,
    key => !input.includes(key) ? 'undeclared' : states.get(key) || 'prompt',
    async (name, reason) => {
      asks.push([name, reason]);
      await next();
      states.set(name, name === 'panel' ? 'denied' : 'granted');
      return name !== 'panel';
    });
  assert.deepEqual(api.list(), input);
  assert.throws(() => api.list().push('account'), TypeError);
  assert.ok(Object.isFrozen(api.describe('panel')));
  assert.equal(api.describe('account').declared, false);
  assert.equal(api.describe('account').status, 'undeclared');
  assert.equal(api.describe('constructor'), null);
  assert.equal(api.describe('network').status, 'undeclared');
  assert.equal(api.describe('page'), null);
  assert.equal(createPermissionApi(input, isolatedCatalog('0.7.82'), () => 'undeclared').describe('network'), null);
  for (const bad of [null, 5, 'x\nx', '\u2028', '\u202d', 'z'.repeat(161)]) assert.equal(await api.request('panel', bad), false);
  for (const bad of [false, null, 5, { length: 1 }, 'game', Array(2), ['storage', '$'], Array(33).fill('game')])
    await assert.rejects(api.requestAll(bad), TypeError);
  assert.deepEqual(asks, []);
  const keys = ['panel', 'storage', 'panel', 'account', 'game'];
  const pending = api.requestAll(keys, '  使用所选功能  ');
  keys.length = 0;
  assert.deepEqual(asks, [['panel', '使用所选功能']]);
  const result = await pending;
  assert.deepEqual(result, { panel: false, storage: true, account: false, game: true });
  assert.ok(Object.isFrozen(result));
  assert.equal(api.describe('game').status, 'granted');
  assert.equal(api.has('panel'), false);
  assert.equal(await api.request('panel'), false);
  assert.equal(await api.request('game'), true);
  assert.deepEqual(asks.map(r => r[0]), ['panel', 'storage', 'game']);
});

test('native API uses the native scope and never treats the isolated meanings as native permissions', async () => {
  const pkg = { manifest: { id: 'audio-schemes', version: '0.1.8' }, sha256: 'a'.repeat(64) };
  const { api, close } = nativeAccess(pkg, { current: () => true, settings: new Settings({ getItem: () => null }) });
  assert.deepEqual(api.list(), ['page', 'network', 'audio']);
  assert.equal(api.describe('page').declared, true);
  assert.equal(api.describe('game').label, '游戏状态');
  assert.deepEqual(await api.requestAll(['audio', 'page', 'game']), { audio: true, page: true, game: false });
  close();
  assert.equal(await api.request('audio'), false);
  assert.equal(api.has('page'), false);
});

test('forged operations must match the declaration, actual grant, argument shape and channel', () => {
  const op = { name: 'game', args: [] };
  const read = (operation, extra = {}) => checkedEffects(JSON.stringify({ operation, ...extra }), ['game'], ['game', 'account']);
  assert.deepEqual(read(op).operation, op);
  assert.throws(() => checkedEffects(JSON.stringify({ operation: op }), ['game'], []), /权限/);
  assert.throws(() => read(op, { permission: { name: 'game', reason: '' } }), /权限/);
  for (const bad of [null, [], {}, { name: 'game' }, { ...op, trusted: true }, { ...op, clicked: true },
    { ...op, args: ['raw'] }, { ...op, name: 'account' }, { ...op, name: 'constructor' }, { ...op, name: 'network' }])
    assert.throws(() => read(bad), /权限/);
  for (const args of [[{}], ['a', 'b'], ['a'.repeat(16385)]])
    assert.throws(() => checkedEffects(JSON.stringify({ operation: { name: 'notify', args } }), ['notify'], ['notify']), /权限/);
  for (const permission of ['account', 'files', 'game']) {
    assert.throws(() => startIsolated({ pkg: { manifest: { minCoreVersion: '0.7.77', permissions: ['panel', permission] } } }), /权限模式/);
  }
});

// Model a compromised guest. Raw effects supplied here bypass the QuickJS
// helper completely and still cannot acquire data or manufacture a click.
async function host(t, options = {}) {
  const messages = [], warnings = [], writes = [], errors = [];
  const keys = ['panel', 'account', 'game', 'notify', 'files', 'clipboard'];
  const live = { valid: true, read: 0 };
  const orig = Object.getOwnPropertyDescriptors(globalThis);
  let worker;
  globalThis.__SGS_TOOLBOX_ISOLATION_WORKER__ = deflateRawSync(Buffer.from([0,0,0,0,1,0,0,0,0,59])).toString('base64');
  globalThis.Worker = class {
    constructor() { worker = this; }
    postMessage(message) { messages.push(message); }
    reply(name, args = []) { this.onmessage({ data: { result: JSON.stringify({ operation: { name, args } }) } }); }
    terminate() { this.stopped = true; }
  };
  const scope = new PluginScope({ refused: e => warnings.push(e), failed: assert.fail, now: () => 0 });
  t.after(() => {
    scope.dispose();
    for (const key of ['Worker', '__SGS_TOOLBOX_ISOLATION_WORKER__']) {
      if (orig[key]) Object.defineProperty(globalThis, key, orig[key]);
      else delete globalThis[key];
    }
  });
  const session = { ready: options.ready || (() => Promise.resolve()), states: () => ({}),
    valid: () => live.valid, allowed: name => keys.includes(name) };
  const context = {
    window: { navigator: { clipboard: { writeText: value => writes.push(value) } } },
    document: { createElement() { writes.push('download'); } },
    game: { getScene() { live.read++; return { SceneName: 'HallScene', privateField: 123 }; }, isInGame: () => false },
    notify: text => writes.push(text),
  };
  const started = startIsolated({ context, scope, permissions: session, failed: error => errors.push(error.message),
    pkg: { manifest: { id: 'guest', minCoreVersion: '0.7.82', permissions: keys } } });
  return { started, worker, scope, messages, live, writes, errors, warnings };
}

test('never infer a click from grants or operation order, including across a legitimate host response', async t => {
  const h = await host(t);
  h.worker.reply('game');
  await h.started; await next();
  assert.deepEqual(h.messages.at(-1), { kind: 'operation-result', name: 'game', value: { scene: 'hall', inGame: false } });
  for (const [name, args] of [['files', ['note.txt', 'text']], ['clipboard', ['text']]]) {
    h.worker.reply(name, args);
    await next();
    assert.deepEqual(h.messages.at(-1), { kind: 'operation-result', name, value: false });
  }
  assert.deepEqual(h.writes, []);
  assert.deepEqual(h.errors, []);
});

test('an operation waits for installation and cannot access data after revocation', async t => {
  let commit;
  const h = await host(t, { ready: () => new Promise(resolve => { commit = resolve; }) });
  h.worker.reply('game');
  await h.started;
  assert.equal(h.live.read, 0);
  h.live.valid = false;
  commit(); await next();
  assert.equal(h.live.read, 0);
  assert.equal(h.messages.length, 1);
  assert.equal(h.worker.stopped, true);
  assert.match(h.errors[0], /授权/);
});

test('repeated denied calls consume the same host budget as successful operations', async t => {
  const h = await host(t);
  for (let i = 0; i < 25; i++) { h.worker.reply('clipboard', ['x']); await next(); }
  await h.started;
  assert.equal(h.worker.stopped, true);
  assert.equal(h.messages.length, 25);
  assert.deepEqual(h.writes, []);
  assert.match(h.errors[0], /频繁/);
});
