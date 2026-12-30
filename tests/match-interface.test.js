import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { JSDOM } from 'jsdom';
import { bundlePluginEntry, makePluginPackage } from '../tools/plugin-packages.mjs';
import { createFixturePins } from './helpers/plugin-pins.js';
import { PluginManager } from '../src/core/plugins.js';
import { ResourceScope } from '../src/core/resources.js';
import { SessionJournal } from '../src/core/session.js';
import { Settings } from '../src/core/storage.js';
import { createMatchSessions } from '../src/core/match-sessions.js';
import { attachMatchStats } from '../src/shared/stats/index.js';
import { send } from '../src/shared/stats/store.js';

const url = 'https://web.sanguosha.com/220/h5_2/index.php';

test('a session exposes only verification state, tracks legacy owners and releases on plugin disposal', () => {
  const manager = { initializing: true, slots: new Map() };
  const scope = new ResourceScope();
  let notify, calls = 0;
  const sessions = createMatchSessions(fn => {
    notify = fn;
    return () => { notify = null; };
  }, () => manager);
  const first = sessions.open(scope);
  assert.equal(first.pluginsReady(), false);
  manager.initializing = false;
  assert.equal(first.pluginsReady(), true);
  assert.equal(sessions.open(scope), null);
  assert.equal(first.runnerEnabled(), false);
  manager.slots.set('shanhe-run', { active: true });
  assert.equal(first.runnerEnabled(), true);
  manager.slots.set('sgs-player-stats', { active: true });
  assert.equal(first.standaloneEnabled(), true);
  const states = [];
  first.observeVerification(value => states.push(value));
  for (const state of ['temporary', 'verified', 'denied']) notify({ state, grant: 'private', retry() {} });
  assert.deepEqual(states, [{state:'pending'}, {state:'verified'}, {state:'pending'}]);
  first.onChange(() => calls++);
  sessions.sync();
  first.dispose();
  assert.equal(notify, null);
  const second = sessions.open(scope);
  scope.dispose();
  sessions.sync();
  assert.equal(calls, 1);
  assert.equal(second.scope.closed, true);
  assert.equal(sessions.open(scope), null);
});

test('optional listener failures cannot break manager refresh or leak the session', () => {
  const parent = new ResourceScope();
  assert.equal(createMatchSessions(undefined, () => null).open(parent), null);
  const sessions = createMatchSessions(fn => fn({ state: 'verified' }), () => null);
  const first = sessions.open(parent);
  first.onChange(() => { throw Error('plugin'); });
  sessions.sync();
  assert(first.scope.closed);
  const second = sessions.open(parent);
  second.observeVerification(() => { throw Error('plugin'); });
  assert(second.scope.closed);
  parent.dispose();
});

test('fail closed before requesting a session on an unsupported host, frame or missing permission', async () => {
  const scope = new ResourceScope();
  let requests = 0;
  const ctx = { scope, window: { location: new URL(url) }, permissions: { has: () => true } };
  assert.equal(attachMatchStats(ctx), null);
  ctx.openMatchSession = () => { requests++; return null; };
  for (const missing of ['page', 'panel', 'account', 'storage', 'events', 'game', 'network', 'upload', 'input']) {
    ctx.permissions.has = name => name !== missing;
    assert.equal(attachMatchStats(ctx), null);
  }
  ctx.permissions.has = () => true;
  ctx.window.location = new URL('https://example.org/220/h5_2/index.php');
  assert.equal(attachMatchStats(ctx), null);
  scope.dispose();
  ctx.window.location = new URL(url);
  assert.equal(attachMatchStats(ctx), null);
  assert.equal(requests, 0);
  await assert.rejects(send({}, { route: '../admin' }, scope.signal, 'https://stats.invalid'), /route/);
});

test('a pinned consumer bundles within plugin boundaries, remounts and unloads without a second owner', async t => {
  const bundle = await bundlePluginEntry(resolve(import.meta.dirname, 'fixtures/match-consumer/index.js'));
  assert(bundle.inputs.includes('src/shared/stats/index.js'));
  assert(!bundle.inputs.some(path => path.startsWith('src/core/stats/') || path.startsWith('src/plugins/')));
  const { nativePins, pin } = createFixturePins();
  const pkg = pin(await makePluginPackage(bundle));
  const { window } = new JSDOM('<body></body>', { url, pretendToBeVisual: true });
  const { document } = window;
  let panel, observers = 0, requests = 0;
  window.fetch = () => { requests++; };
  const sessions = createMatchSessions(fn => {
    observers++;
    fn({state:'verified'});
    return () => observers--;
  }, () => manager);
  const manager = new PluginManager({
    nativePins, journal: new SessionJournal(), settings: new Settings(window.localStorage),
    store: { async list() { return []; }, async put() {} },
    context: { window, document, game: {}, openMatchSession: sessions.open,
      ui: { registerPanel(spec) { panel = spec; return () => { panel = null; }; } } },
    onChange: sessions.sync,
  });
  t.after(() => { manager.dispose(); window.close(); });
  await manager.init();
  await manager.install(pkg);
  for (let n = 0; n < 2; n++) {
    if (n) await manager.enable(pkg.manifest.id);
    assert.equal(observers, 1);
    for (let i = 0; i < 2; i++) {
      const unmount = panel.render(document.body);
      assert.equal(document.querySelectorAll('[data-shr-stats]').length, 1);
      unmount();
      assert(!document.querySelector('[data-shr-stats]'));
    }
    await manager.disable(pkg.manifest.id);
    assert.equal(panel, null);
    assert.equal(observers, 0);
  }
  assert.equal(requests, 0);
});
