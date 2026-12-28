import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { SessionJournal } from '../../src/core/session.js';
import { projectMessage } from '../../src/core/protocol.js';
import { Settings } from '../../src/core/storage.js';
import { PluginManager } from '../../src/core/plugins.js';
import { ThemeRegistry } from '../../src/core/themes.js';

export function simulate(plugin) {
  const journal = new SessionJournal();
  let state = plugin.initialState();
  return {
    get state() { return state; },
    send(type, data = {}, at) {
      const event = journal.push(type, type.startsWith('toolbox:') ? data : projectMessage(type, data), at);
      state = plugin.reduce(state, event);
      return event;
    },
  };
}

export async function mountPlugin(t, plugin, setup = () => {}) {
  const dom = new JSDOM('<title>三国杀 OL</title><main></main>', { url: 'https://example.test/' });
  const { window } = dom, { document } = window;
  const id = plugin.manifest.id, host = document.querySelector('main');
  const journal = new SessionJournal(), settings = new Settings(window.localStorage);
  const themes = new ThemeRegistry(settings);
  const notices = [], records = new Map(), core = {};
  const game = { getClass: () => null, getSeatUIs: () => [], getScene: () => null, getServerProxy: () => null,
    getSelf: () => null, getConfigData: () => null, getCardMeta: () => ({ unknown: true }) };
  let cleanup, panel, summary = [];
  const mount = () => { cleanup = panel.render(host); };
  const unmount = () => {
    cleanup?.(); cleanup?.(); cleanup = null;
    assert.equal(host.childElementCount, 0);
  };
  const store = { list: async () => [...records.values()], put: async row => records.set(row.id, structuredClone(row)) };
  const manager = new PluginManager({ journal, settings, store, context: {
    core, game, window, document, themes, notify: text => notices.push(text),
    ui: { registerPanel(spec) { panel = spec; mount(); return unmount; },
      setCompactSummary(name, items) { assert.equal(name, id); summary = items; } },
  } });
  t.after(() => { manager.dispose(); dom.window.close(); });
  const fixture = {
    id, window, document, game, core, host, notices, journal, settings: settings.namespace(id), manager, themes,
    mount, unmount, remount() { unmount(); mount(); },
    get summary() { return summary; },
    get slot() { return manager.slots.get(id); },
    get state() { return this.slot.state; },
    send(type, data = {}, at) { return journal.push(type, type.startsWith('toolbox:') ? data : projectMessage(type, data), at); },
    button(text) {
      const button = [...host.querySelectorAll('button')].find(item => item.textContent === text || item.getAttribute('aria-label') === text);
      assert.ok(button, 'missing button ' + text);
      return button;
    },
  };
  setup(fixture);
  manager.registerBuiltin(plugin);
  await manager.init();
  assert.deepEqual(manager.errors, []);
  assert.ok(fixture.slot.active, fixture.slot.error);
  return fixture;
}

export function start(fixture, selfSeatId = 0, seats = [0, 1, 2, 3], at) {
  fixture.send('MsgGamePlayCardNtf', { CardList: [1, 2, 3, 4, 5, 6] }, at);
  fixture.send('toolbox:snapshot', {
    inGame: true, selfSeatId, seats: seats.map((seatId, i) => ({ seatId, position: i + 1, viewId: i + 30, dead: false })),
  }, at);
}

export function fakeDownloads(f) {
  const downloads = [], urls = new Set();
  f.window.URL.createObjectURL = blob => { downloads.push({ blob }); const url = 'blob:test/' + downloads.length; urls.add(url); return url; };
  f.window.URL.revokeObjectURL = url => urls.delete(url);
  f.window.HTMLAnchorElement.prototype.click = function () { downloads[downloads.length - 1].filename = this.download; };
  return { downloads, urls };
}

export function oldClient(f) {
  const listeners = new Map();
  const proxy = { on(type, caller, callback) { listeners.set(type, callback); }, off(type) { listeners.delete(type); } };
  f.core.version = '0.6.223';
  f.game.getServerProxy = () => proxy;
  f.game.getSelf = () => ({ ClientId: 101 });
  f.native = async (type, packet) => {
    listeners.get(type)({ Protocol: packet });
    await new Promise(resolve => setTimeout(resolve, 12));
  };
  f.listeners = listeners;
}

// Exercise the core's real ring buffer. catchUp calls reducers only. UI and
// activation-scoped resources must not depend on a replay subscriber firing.
export async function lateMount(t, plugin) {
  const f = await mountPlugin(t, plugin, fixture => {
    fixture.game.getLoginAccount = () => ({ id: '101' });
    fixture.send('ClientLoginRep', { userID: 101 });
    start(fixture);
    for (let i = 0; i < 2050; i++) fixture.send('GsCGamephaseNtf', { Round: 4, SeatID: 1 });
    fixture.send('toolbox:snapshot', { inGame: true, selfSeatId: 0, seats: [{ seatId: 0, position: 1, dead: false }] });
    fixture.send('MsgGameTurnNtf', { SeatID: 0, TurnCnt: 2 });
    fixture.send('PubGsCUseCard', { SeatID: 0, useType: 1, CardID: 2 });
  });
  assert.ok(f.journal.snapshot().omittedEvents > 0);
  assert.equal(f.state.partial, true);
  const visible = [...f.host.querySelectorAll('.ob-warn,.ob-note')].filter(el => !el.hidden);
  assert.ok(visible.some(el => /部分|未完整|不确定/.test(el.textContent)), f.id + ' must disclose lost history');
  assert.equal(f.document.title, '三国杀 OL');
  assert.deepEqual(f.notices, []);
  f.send('MsgGameOver', { Players: [{ SeatID: 0, Result: 0 }, { SeatID: 1, Result: 1 }] });
  assert.equal(f.settings.get('atlas.v1.101', null), null);
  start(f);
  assert.equal(f.state.partial, false);
  f.unmount();
  await f.manager.disable(f.id);
  assert.equal(f.themes.layers.size, 0);
  assert.equal(f.document.title, '三国杀 OL');
  assert.deepEqual(f.summary, []);
}
