import test from 'node:test';
import assert from 'node:assert/strict';
import { ThemeRegistry } from '../src/core/themes.js';
import { betaOrigin as destination } from '../src/shared/stats/config.js';
import { JSDOM } from 'jsdom';
import { bundlePlugin, makePluginPackage } from '../tools/plugin-packages.mjs';
import { createFixturePins } from './helpers/plugin-pins.js';
import { PluginManager } from '../src/core/plugins.js';
import { ResourceScope } from '../src/core/resources.js';
import { SessionJournal } from '../src/core/session.js';
import { Settings } from '../src/core/storage.js';
import { createMatchSessions } from '../src/core/match-sessions.js';
import { offerResults } from '../src/shared/stats/offer.js';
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

test('host pins the destination, rechecks verification and never asks the game to send a report', async () => {
  const parent = new ResourceScope(), calls = [];
  const win = {
    setTimeout, clearTimeout,
    async fetch(address, options) {
      calls.push({ address, options });
      return { ok: true, async json() { return { ok: true, recorded: 1, removed: 1 }; } };
    },
  };
  let update;
  const sessions = createMatchSessions(fn => { update = fn; }, () => ({ initializing: false, slots: new Map() }), win);
  const session = sessions.open(parent);
  session.observeVerification(() => {});
  const post = route => session.post({ route, body: {}, destination: 'https://example.org' }, parent.signal);
  assert.equal(session.destination, destination);
  assert.throws(() => post('submit'), /inactive/);
  update({ state: 'verified' });
  await assert.rejects(post('../admin'), /route/);
  await post('submit');
  update({ state: 'temporary' });
  assert.throws(() => post('submit'), /inactive/);
  await post('withdraw');
  assert.deepEqual(calls.map(c => c.address), [destination + '/v1/submit', destination + '/v1/withdraw']);
  for (const { options } of calls) {
    assert.equal(options.method, 'POST');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.referrerPolicy, 'no-referrer');
    assert.equal(options.redirect, 'error');
    assert.equal(options.body, '{}');
  }
  parent.dispose();
  assert.throws(() => post('withdraw'), /inactive/);
});

test('notification permission limits automatic prompts, never a player-requested settings dialog', t => {
  const { window } = new JSDOM('<body></body>', { url, pretendToBeVisual: true });
  const scope = new ResourceScope();
  t.after(() => { scope.dispose(); window.close(); });
  const state = { offer: true, manualOffer: false, epoch: 1, decision: 0 };
  const client = { view: () => state, subscribe: () => () => {} };
  let sceneReads = 0;
  const paint = offerResults({
    window, document: window.document, scope, contribution: { canInvite: () => false },
    canAutoOffer() { sceneReads++; return true; },
  }, client, '战绩贡献设置 → 云端统计', destination);
  assert.equal(sceneReads, 0);
  assert(!window.document.querySelector('[data-shr-offer]'));
  state.manualOffer = true;
  paint();
  const host = window.document.querySelector('[data-shr-offer]');
  assert.match(host.shadowRoot.querySelector('#shr-purpose').textContent, /相互独立/);
  assert.match(host.shadowRoot.textContent, /战绩贡献设置 → 云端统计/);
  scope.dispose();
  assert(!host.isConnected);
});

test('real contribution package shares a single verified session across panel remounts and releases it on disable', async t => {
  const bundle = await bundlePlugin('appearances');
  assert(bundle.inputs.includes('src/shared/stats/index.js'));
  assert(!bundle.inputs.some(path => path.startsWith('src/core/stats/') ||
    (path.startsWith('src/plugins/') && !path.startsWith('src/plugins/appearances/'))));
  const { nativePins, pin } = createFixturePins();
  const pkg = pin(await makePluginPackage(bundle));
  assert(!pkg.code.includes(destination), 'only the host owns the destination');
  assert.doesNotMatch(pkg.code, /\b(?:fetch|WebSocket)\s*\(/);
  const { window } = new JSDOM('<body><main></main></body>', { url, pretendToBeVisual: true });
  const { document } = window;
  let panel, observers = 0, requests = 0;
  window.fetch = () => { requests++; };
  const sessions = createMatchSessions(fn => {
    observers++;
    fn({ state: 'verified' });
    return () => observers--;
  }, () => manager, window);
  const settings = new Settings(window.localStorage);
  const context = {
    window, document, themes: new ThemeRegistry(settings), openMatchSession: sessions.open,
    game: {
      getSelf: () => ({ ClientId: 1234567890 }),
      getSnapshot: () => ({}),
      getScene: () => ({ SceneName: 'GameScene' }),
      loadConfigData: async () => ({ GameCharacters: { character: [] } }),
    },
    devBattleContribution: async () => { requests++; },
    ui: { registerPanel(spec) { panel = spec; return () => { panel = null; }; } },
  };
  const manager = new PluginManager({
    nativePins, journal: new SessionJournal(), settings, context, onChange: sessions.sync,
    store: { async list() { return []; }, async put() {} },
  });
  t.after(() => { manager.dispose(); window.close(); });
  await manager.init();
  await manager.install(pkg);
  const host = () => document.querySelector('[data-sgs-toolbox="battle-contribution"]');
  const choice = () => settings.namespace('appearances').get('account:1234567890:contribution-v1', {}).choice;
  for (let n = 0; n < 2; n++) {
    if (n) await manager.enable('appearances');
    assert.equal(observers, 1);
    const root = document.querySelector('main');
    const unmount = panel.render(root);
    const open = () => {
      const button = [...root.querySelectorAll('button')].find(b => b.textContent === '战绩贡献设置');
      button.click();
      assert.equal(document.querySelectorAll('[data-sgs-toolbox="battle-contribution"]').length, 1);
      return host().shadowRoot;
    };
    const first = open();
    assert.equal(first.querySelectorAll('[data-shr-stats]').length, 1);
    assert.match(first.querySelector('.study-note').textContent, /分别开启和撤回/);
    first.querySelector('.dialog-close').click();
    assert(!host());
    const next = open();
    assert.equal(observers, 1);
    if (!n) {
      assert.equal(choice(), undefined);
      next.querySelector('.choice.recommended').click();
      assert.equal(choice(), 'stats');
      assert(!host());
      assert(open().querySelector('[data-shr-stats]'));
    }
    assert.equal(choice(), 'stats');
    unmount();
    await manager.disable('appearances');
    assert(!host());
    assert.equal(panel, null);
    assert.equal(observers, 0);
  }
  // The update guard may activate the original local recorder or an older
  // host may lack a session API. Neither case may break the original UI.
  delete context.openMatchSession;
  await manager.enable('appearances');
  assert.equal(observers, 0);
  const root = document.querySelector('main');
  const unmount = panel.render(root);
  const entry = [...root.querySelectorAll('button')].find(b => b.textContent === '战绩贡献设置');
  entry.click();
  const original = host().shadowRoot;
  assert(!original.querySelector('[data-shr-stats]'));
  assert(original.querySelector('.choice.recommended').disabled);
  unmount();
  await manager.disable('appearances');
  assert.equal(requests, 0);
});
