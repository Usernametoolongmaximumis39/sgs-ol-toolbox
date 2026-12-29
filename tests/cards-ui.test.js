import { mountPluginUI } from '../src/ui/plugin-ui.js';
import { createNativeTheme } from '../src/ui/native-theme.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import cards from '../src/plugins/cards/index.js';
import { ResourceScope } from '../src/core/resources.js';
import { markPokerReplay } from '../src/shared/poker-replay-mode.js';
import { POSITION } from '../src/plugins/cards/model.js';
import { revealWindowClip, sortHand, SORT_INHIBITOR_SKILL, createNativeEnhancements, nativeAnchor, seatRevealAnchor, handSortAnchor, roundInfoBounds } from '../src/plugins/cards/native.js';

function setup() {
  const dom = new JSDOM('<!doctype html><html><body><canvas></canvas><main></main></body></html>', { url: 'https://web.sanguosha.com/' });
  const { window } = dom, { document } = window;
  document.querySelector('canvas').getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 700 });
  const measure = window.HTMLElement.prototype.getBoundingClientRect;
  window.HTMLElement.prototype.getBoundingClientRect = function () {
    const hud = this.parentElement;
    if (!hud?.classList.contains('sgs-card-hud')) return measure.call(this);
    const recent = this.classList.contains('sgs-card-hud-recent');
    const list = this.classList.contains('sgs-card-hud-list');
    const rowHeight = Number.parseFloat(hud.style.getPropertyValue('--sgs-card-round-height'));
    const left = Number.parseFloat(hud.style.left) + (!recent && hud.classList.contains('has-recent') ? 66 : 0);
    const top = Number.parseFloat(hud.style.top) + (recent ? 0 : rowHeight + (list ? 44 : 6));
    const width = recent ? 60 : Number.parseFloat(hud.style.getPropertyValue(list ? '--sgs-card-list-width' : '--sgs-card-pile-width'));
    return { left, top, right: left + width, bottom: top + (recent ? rowHeight + 38 : list ? 100 : 32) };
  };
  window.Laya = { stage: { width: 1000, height: 700 }, Point: class { constructor(x, y) { this.x = x; this.y = y; } } };
  class Sprite {
    constructor() { this._children = []; this._events = {}; this.visible = true; this.graphics = { clear() {}, drawRect() {} }; }
    size(w,h) { this.width=w;this.height=h;return this; }
    pos(x,y) { this.x=x;this.y=y;return this; }
    addChild(child) { child.removeSelf();child.parent=this;this._children.push(child);return child; }
    removeSelf() { if(this.parent?._children)this.parent._children=this.parent._children.filter(c=>c!==this);this.parent=null;return this; }
    getChildByName(name) { return this._children.find(c=>c.name===name); }
    on(type,owner,fn) { (this._events[type]??=[]).push({owner,fn}); }
    off(type,owner,fn) { this._events[type]=(this._events[type]||[]).filter(h=>h.owner!==owner||h.fn!==fn); }
    event(type,payload) { for(const h of this._events[type]||[])h.fn.call(h.owner,payload); }
    destroy() { for(const child of [...this._children])child.destroy();this.removeSelf();this._events={};this.destroyed=true; }
  }
  Object.assign(window.Laya, { Sprite, Text: class extends Sprite {} });
  Object.assign(window.Laya.stage, new Sprite()); Object.setPrototypeOf(window.Laya.stage, Sprite.prototype);
  const anchor = (x, y) => ({ visible: true, localToGlobal(point) { return { x: point.x + x, y: point.y + y }; }, globalToLocal(point) { return { x: point.x - x, y: point.y - y }; } });
  const cardModels = [
    { CardId: 1, CardNumber: 9, FlowerOnSeat: 2, CardType: 1, CardName: '杀' },
    { CardId: 2, CardNumber: 3, FlowerOnSeat: 3, CardType: 2, CardName: '闪' },
    { CardId: 3, CardNumber: 7, FlowerOnSeat: 1, CardType: 1, CardName: '桃' },
  ];
  const cardUis = cardModels.map((Card, index) => ({ ...anchor(100 + index * 80, 500), Card, selected: index === 1, setSelected(value) { this.selected = value; } }));
  let layouts = 0, inhibited = false;
  const container = Object.assign(new Sprite(), { ...anchor(0, 480), parent: { visible: true }, HandCardRect: { x: 163 }, NORMAL_Y: 32,
    cardUis, seat: { HandCards: cardModels.slice(), SortHandCardsCompare(a, b) { return a.CardType - b.CardType; } }, invalidateLayoutHandCard() { layouts++; },
    SortNormalCards() { this.seat.HandCards.sort(this.seat.SortHandCardsCompare.bind(this.seat)); this.cardUis.sort((a, b) => this.seat.SortHandCardsCompare(a.Card, b.Card)); this.invalidateLayoutHandCard(); } });
  const self = { ...anchor(100, 500), seatID: 0, cardContainer: container,
    seat: { index: 0, HasSkill(id) { return inhibited && id === SORT_INHIBITOR_SKILL; } },
    sortCardBtn: { ...anchor(550, 600), enabled: true, alpha: 1, mouseEnabled: true },
    countdownTimer: Object.assign(new Sprite(), anchor(400, 450), { RemainValue: 13.4, countTween: {}, width: 80, height: 12 }) };
  window.Laya.stage.addChild(self.countdownTimer);
  const other = { ...anchor(500, 100), height: 100, seatID: 1, seat: { index: 1 }, seatAvatar: { ...anchor(500, 100), height: 100 } };
  const scene = { SceneName: 'GameScene', SelfSeatUi: self, seatContainer: { seatUIs: [self, other] } };
  scene.gameRoundInfo = { ...anchor(600, 40), parent: scene, width: 186, height: 58 };
  class SelectCardWindow { createCardUis(input) { return input; } }
  const originalSelection = SelectCardWindow.prototype.createCardUis;
  let currentScene = scene;
  const sceneListeners = new Set();
  const game = { getScene: () => currentScene, getSelfSeatUI: () => self, getSeatUIs: () => [self, other],
    getCardMeta: id => cardModels.find(card => card.CardId === Number(id)) || { id, name: `卡牌 ${id}` },
    getClass: name => name === 'SelectCardWindow' ? SelectCardWindow : null,
    getSnapshot: () => ({ selfSeatId: 0 }), onSceneChange(fn) { sceneListeners.add(fn); return () => sceneListeners.delete(fn); } };
  function changeScene(next = scene) {
    currentScene = next;
    sceneListeners.forEach(fn => fn(next));
  }
  const values = new Map(), listeners = new Set(), notifications = [], compactSummaries = [];
  const settings = { get: (key, fallback) => values.has(key) ? values.get(key) : fallback, set: (key, value) => values.set(key, value) };
  let state = cards.initialState(), seq = 0, scope, deactivate, panelCount = 0;
  const send = (type, payload = {}) => {
    state = cards.reduce(state, { seq: ++seq, sessionId: 'test', type, payload });
    listeners.forEach(fn => fn(state));
  };
  send('MsgGamePlayCardNtf', { CardList: [1, 2, 3, 4, 5] });
  send('toolbox:snapshot', { selfSeatId: 0, sceneName: 'GameScene', handCardIds: [1, 2, 3], seats: [{ seatId: 0 }, { seatId: 1, knownHandCardIds: [4], handCount: 1 }] });
  function activate() {
    scope = new ResourceScope();
    const ctx = { window, document, game, scope, settings, storage: settings,
      themes: { current: { tokens: { accent: '#d0b050', bg: '#151515' } } },
      getState: () => state, subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }, notify: text => notifications.push(text),
      ui: { registerCompactSummary: () => items => compactSummaries.push(items), registerPanel(spec) { panelCount++; const clean = spec.render(document.querySelector('main')); let done = false; return () => { if (done) return; done = true; panelCount--; clean?.(); }; } } };
    Object.assign(ctx.ui, mountPluginUI(ctx, () => ctx), { nativeTheme: createNativeTheme(ctx) });
    deactivate = cards.activate(ctx);
    return ctx;
  }
  function stop() { deactivate?.(); deactivate = null; scope?.dispose(); }
  function close() { stop(); window.close(); }
  return { window, document, game, settings, self, other, container, SelectCardWindow, originalSelection,
    send, activate, stop, close, changeScene, notifications, cardModels, compactSummaries,
    get state() { return state; }, get listeners() { return listeners.size; }, get panelCount() { return panelCount; },
    set inhibited(value) { inhibited = value; }, get layouts() { return layouts; },
    get overlay() { return document.querySelector('[data-sgs-cards-overlay]')?.shadowRoot; } };
}

function controlDeckTimer(window) {
  const setTimeout = window.setTimeout.bind(window), clearTimeout = window.clearTimeout.bind(window);
  const pending = new Map();
  let next = 0;
  window.setTimeout = (callback, delay, ...args) => {
    if (delay !== 250) return setTimeout(callback, delay, ...args);
    const id = --next;
    pending.set(id, () => callback(...args));
    return id;
  };
  window.clearTimeout = id => id < 0 ? pending.delete(id) : clearTimeout(id);
  return {
    get count() { return pending.size; },
    flush() { for (const [id, run] of [...pending]) { pending.delete(id); run(); } },
  };
}

function dispatchDeckEvent(cell, type, { pointerId = 1, isPrimary = true, pointerType, ...options } = {}) {
  const { MouseEvent } = cell.ownerDocument.defaultView;
  const event = new MouseEvent(type, { bubbles: type !== 'pointerleave', cancelable: true, ...options });
  if (type.startsWith('pointer') || pointerType) Object.assign(event, { pointerId, isPrimary, pointerType });
  return cell.dispatchEvent(event);
}

test('poker replay suspends the ordinary cards HUD and restores it at exit', async () => {
  const game = setup(), poker = new ResourceScope();
  try {
    game.activate();
    const hud = game.overlay.querySelector('.sgs-card-hud');
    const reveals = () => game.overlay.querySelectorAll('.sgs-card-seat-reveal').length;
    const slash = game.document.querySelector('.sgs-card-slash');
    assert.equal(slash.hidden, false);
    assert.equal(hud.hidden, false);
    assert.equal(reveals(), 1);
    const state = game.state;
    markPokerReplay(poker, game.document);
    await Promise.resolve();
    game.send('toolbox:snapshot', { pokerReplay: true, inGame: true, selfSeatId: 2, handCardIds: [51500] });
    assert.equal(game.state, state);
    assert.equal(hud.hidden, true);
    assert.equal(slash.hidden, true);
    assert.equal(reveals(), 0);
    assert.equal(game.self.sortCardBtn.mouseEnabled, true);
    poker.dispose();
    await Promise.resolve();
    assert.equal(hud.hidden, false);
    assert.equal(slash.hidden, false);
    assert.equal(reveals(), 1);
  } finally { poker.dispose(); game.close(); }
});

test('native poker suspend and return restores native and ordinary card controls', () => {
  const env = setup();
  try {
    env.activate();
    const hud = env.overlay.querySelector('.sgs-card-hud');
    assert.equal(hud.hidden, false);
    assert.equal(env.self.sortCardBtn.mouseEnabled, false);
    assert.notEqual(env.SelectCardWindow.prototype.createCardUis, env.originalSelection);

    const slash = env.document.querySelector('.sgs-card-slash');
    assert.equal(slash.hidden, false);
    const ordinary = env.state;
    env.changeScene({ sceneName: 'PokerTableGameScene', SelfSeatUi: env.self });
    env.send('toolbox:snapshot', { pokerTable: true, inGame: true, selfSeatId: 2, handCardIds: [51500] });
    assert.equal(env.state, ordinary);
    assert.equal(hud.hidden, true);
    assert.equal(slash.hidden, true);
    assert.equal(env.self.sortCardBtn.mouseEnabled, true);
    assert.equal(env.SelectCardWindow.prototype.createCardUis, env.originalSelection);

    env.changeScene();
    assert.equal(hud.hidden, false);
    assert.equal(slash.hidden, false);
    assert.equal(env.self.sortCardBtn.mouseEnabled, false);
  } finally { env.close(); }
});

test('inactive native card overlays never discover seats or classes during loading and lobby ticks', () => {
  const dom = new JSDOM('<!doctype html><body><main></main></body>', { url: 'https://web.sanguosha.com/' });
  const { window } = dom, scope = new ResourceScope(), reads = [];
  let sceneChanged;
  const game = { onSceneChange(fn) { sceneChanged = fn; return () => {}; } };
  for (const name of ['getScene', 'getSelfSeatUI', 'getSeatUIs', 'getClass']) game[name] = () => { reads.push(name); throw new Error('not available during login'); };
  try {
    const ctx = { window, document: window.document, scope, game,
      settings: { get: (key, fallback) => fallback }, getState: () => ({ active: false }) };
    ctx.ui = { nativeTheme: createNativeTheme(ctx) };
    const enhancements = createNativeEnhancements(ctx, window.document.querySelector('main'), () => {});
    for (let i = 0; i < 8; i++) enhancements.update();
    sceneChanged();
    assert.deepEqual(reads, []);
    assert.equal(window.document.querySelector('.sgs-card-sortbar'), null);
    enhancements.dispose();
  } finally { scope.dispose(); window.close(); }
});

test('cards panel retains settings and queries without duplicating external displays', () => {
  const env = setup();
  try {
    env.activate();
    for (const label of ['最近用牌', '牌堆结构', '本回合弃牌', '他人明牌', '卡牌组合查询', '来源标签', '四色花色', '出牌读秒']) {
      assert.ok(env.document.querySelector('main').textContent.includes(label), label);
    }
    assert.deepEqual([...env.document.querySelectorAll('main h3')].map(node => node.textContent), ['牌堆结构', '手牌推断', '技能提示']);
    assert.equal(env.document.querySelector('[data-card-skill-hints]').hidden, true, 'irrelevant hints stay hidden');
    assert.doesNotMatch(env.document.querySelector('main').textContent, /未知归属/);
    assert.equal(env.document.querySelector('main .sgs-card-seat-row'), null, 'confirmed hands appear only beside portraits');
    assert.equal(env.document.querySelectorAll('main .sgs-card-controls').length, 1, 'only deck composition grouping remains');
    assert.equal(env.document.querySelector('[data-sgs-toolbox="cards"]').style.getPropertyValue('--sgs-accent'), '#d0b050');
    assert.equal(env.overlay.querySelectorAll('.sgs-card-seat-reveal').length, 1);
    assert.equal(env.self.countdownTimer.getChildByName('sgs-toolbox-countdown').text, '14');
  } finally { env.close(); }
});

test('revealed card opacity defaults to 80% and applies saved choices without replacing the cards', () => {
  const env = setup();
  try {
    env.activate();
    const revealToggle = env.document.querySelector('[data-setting="reveals"]');
    const row = revealToggle.parentElement.nextElementSibling;
    const options = [...row.querySelectorAll('button')];
    const selected = () => options.filter(button => button.getAttribute('aria-pressed') === 'true').map(button => button.textContent);
    const layer = () => env.overlay.querySelector('.sgs-card-seat-layer');
    const card = layer().querySelector('.sgs-card-mini');
    assert.deepEqual(options.map(button => button.textContent), ['60%', '80%', '100%']);
    assert.deepEqual(selected(), ['80%']);
    assert.equal(layer().style.opacity, '0.8');

    for (const value of [60, 100, 80, 60]) {
      options.find(button => button.textContent === `${value}%`).click();
      assert.deepEqual(selected(), [`${value}%`]);
      assert.equal(layer().style.opacity, String(value / 100));
      assert.equal(layer().querySelector('.sgs-card-mini'), card);
    }
    assert.equal(env.overlay.querySelector('.sgs-card-hud').style.opacity, '');
    env.stop();
    env.activate();
    assert.equal(layer().style.opacity, '0.6');
    const group = env.document.querySelector('[aria-label="明牌不透明度"]');
    assert.equal(group.querySelector('[aria-pressed="true"]').textContent, '60%');
  } finally { env.close(); }
});

test('revealed cards default to seven per row and retain the chosen size across activations', () => {
  const env = setup();
  try {
    const ids = Array.from({ length: 10 }, (_, index) => index + 4);
    env.send('toolbox:snapshot', { seats: [{ seatId: 1, knownHandCardIds: ids, handCount: ids.length }] });
    env.settings.set('revealColumns', 9);
    env.activate();
    const group = () => env.document.querySelector('[aria-label="明牌大小"]');
    const reveal = () => env.overlay.querySelector('.sgs-card-seat-reveal');
    const columns = () => reveal().style.getPropertyValue('--sgs-reveal-columns');
    const card = reveal().firstElementChild;
    const buttons = [...group().querySelectorAll('button')];
    assert.deepEqual(buttons.map(button => button.textContent), ['4', '5', '6', '7', '8']);
    assert.equal(group().querySelector('[aria-pressed="true"]').textContent, '7');
    assert.equal(columns(), '7');
    for (const button of buttons) {
      button.click();
      assert.equal(group().querySelector('[aria-pressed="true"]'), button);
      assert.equal(columns(), button.textContent);
      assert.equal(reveal().firstElementChild, card);
    }
    env.stop();
    env.activate();
    assert.equal(env.settings.get('revealColumns'), 8);
    assert.equal(group().querySelector('[aria-pressed="true"]').textContent, '8');
    assert.equal(columns(), '8');
  } finally { env.close(); }
});

function openRevealGuide(env) {
  env.document.querySelector('button.sgs-card-guide-open').click();
  const dialog = env.overlay.querySelector('dialog.sgs-card-guide');
  assert.ok(dialog, 'the guide opens in the card overlay');
  const choose = (key, text) => {
    const options = dialog.querySelectorAll(`[data-guide-field="${key}"] button`);
    const option = [...options].find(button => button.textContent.trim() === text);
    assert.ok(option, `${key} offers ${text}`);
    option.click();
  };
  return { dialog, choose };
}

test('reveal guide previews sample hands independently and applies only the display settings', () => {
  const env = setup();
  try {
    const ids = Array.from({ length: 10 }, (_, i) => i + 4);
    env.send('toolbox:snapshot', { seats: [{ seatId: 1, knownHandCardIds: ids, handCount: ids.length }] });
    env.activate();
    const state = env.state, live = env.overlay.querySelector('.sgs-card-seat-layer');
    const columns = layer => layer.querySelector('.sgs-card-seat-reveal').style.getPropertyValue('--sgs-reveal-columns');
    const { dialog, choose } = openRevealGuide(env);
    const sample = () => dialog.querySelector('.sgs-card-seat-reveal[data-seat-id="4"]');
    const count = dialog.querySelector('input[data-guide-field="count"]');
    choose('revealColumns', '4');
    choose('revealOpacity', '60%');
    dialog.querySelector('input[data-guide-field="fourColors"]').click();
    for (const value of [1, 24]) {
      count.value = String(value);
      count.dispatchEvent(new env.window.Event('input', { bubbles: true }));
      assert.equal(sample().querySelectorAll('.sgs-card-mini').length, value);
    }
    assert.equal(sample().style.getPropertyValue('--sgs-reveal-columns'), '4');
    assert.equal(sample().closest('.sgs-card-seat-layer').style.opacity, '0.6');
    assert.equal(columns(live), '7');
    assert.equal(live.style.opacity, '0.8');
    assert.equal(live.querySelectorAll('.sgs-card-mini').length, ids.length);
    for (const key of ['revealColumns', 'revealOpacity', 'fourColors', 'count']) assert.equal(env.settings.get(key), undefined);

    dialog.querySelector('[data-guide-action="apply"]').click();
    assert.equal(dialog.isConnected, false);
    assert.equal(env.state, state);
    assert.equal(env.settings.get('revealColumns'), 4);
    assert.equal(env.settings.get('revealOpacity'), 60);
    assert.equal(env.settings.get('fourColors'), true);
    assert.equal(env.settings.get('count'), undefined);
    assert.equal(columns(live), '4');
    assert.equal(live.style.opacity, '0.6');
    assert.equal(live.querySelectorAll('.sgs-card-mini').length, ids.length);
    assert.equal(env.document.querySelector('[aria-label="明牌大小"] [aria-pressed="true"]').textContent, '4');
    assert.equal(env.document.querySelector('[aria-label="明牌不透明度"] [aria-pressed="true"]').textContent, '60%');
    assert.equal(env.document.querySelector('[data-setting="fourColors"]').checked, true);
  } finally { env.close(); }
});

test('reveal guide sizes the sample for two rows, bounds uncertain cards and keeps reset local', () => {
  const env = setup();
  try {
    env.settings.set('revealColumns', 5);
    env.settings.set('revealOpacity', 60);
    env.settings.set('fourColors', true);
    env.activate();
    const { dialog, choose } = openRevealGuide(env);
    const adjust = (key, n) => {
      const slider = dialog.querySelector(`[data-guide-field="${key}"]`);
      slider.value = String(n);
      slider.dispatchEvent(new env.window.Event('input', { bubbles: true }));
    };
    const action = key => dialog.querySelector(`[data-guide-action="${key}"]`);
    const selected = key => dialog.querySelector(`[data-guide-field="${key}"] [aria-pressed=true]`).textContent;
    const sample = dialog.querySelector('.sgs-card-seat-reveal[data-seat-id="4"]');
    adjust('possible', 10);
    assert.equal(sample.querySelectorAll('.is-possible').length, 10);
    adjust('count', 1);
    assert.equal(sample.querySelectorAll('.is-possible').length, 1);
    assert.equal(dialog.querySelector('[data-guide-field="possible"]').value, '1');
    adjust('possible', 0);
    assert.equal(sample.querySelectorAll('.is-possible').length, 0);
    for (const [n, expected] of [[1, 4], [8, 4], [9, 5], [12, 6], [13, 7], [16, 8], [17, 8], [24, 8]]) {
      adjust('count', n);
      choose('revealColumns', expected === 4 ? '8' : '4');
      action('suggest').click();
      assert.equal(selected('revealColumns'), String(expected));
      assert.equal(action('suggest').disabled, true);
      assert.equal(dialog.querySelector('.rg-summary').textContent.includes('滚动'), n > 16);
    }
    action('reset').click();
    assert.equal(selected('revealColumns'), '7');
    assert.equal(selected('revealOpacity'), '80%');
    assert.equal(dialog.querySelector('[data-guide-field="fourColors"]').checked, false);
    assert.equal(sample.children.length, 24);
    action('compare').click();
    assert.equal(selected('revealColumns'), '5');
    assert.equal(action('apply').disabled, true);
    action('compare').click();
    assert.equal(selected('revealColumns'), '7');
    action('close').click();
    assert.equal(env.settings.get('revealColumns'), 5);
    assert.equal(env.settings.get('revealOpacity'), 60);
    assert.equal(env.settings.get('fourColors'), true);
    assert.equal(env.settings.get('possible'), undefined);
  } finally { env.close(); }
});

test('cancel, Escape and deactivation discard the reveal guide draft and remove its preview', () => {
  const env = setup();
  try {
    env.settings.set('revealColumns', 5);
    env.settings.set('revealOpacity', 100);
    env.activate();
    for (const close of [
      dialog => dialog.querySelector('[data-guide-action="cancel"]').click(),
      dialog => dialog.dispatchEvent(new env.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, composed: true })),
      () => env.stop(),
    ]) {
      const { dialog, choose } = openRevealGuide(env);
      assert.equal(dialog.querySelector('[data-guide-field="revealColumns"] [aria-pressed="true"]').textContent, '5');
      assert.equal(dialog.querySelector('[data-guide-field="revealOpacity"] [aria-pressed="true"]').textContent, '100%');
      choose('revealColumns', '8');
      choose('revealOpacity', '60%');
      close(dialog);
      assert.equal(dialog.isConnected, false);
      assert.equal(env.settings.get('revealColumns'), 5);
      assert.equal(env.settings.get('revealOpacity'), 100);
    }
    assert.equal(env.overlay, undefined);
    assert.equal(env.listeners, 0);
  } finally { env.close(); }
});

test('reveal guide can save preferences while other players’ revealed hands remain disabled', () => {
  const env = setup();
  try {
    env.settings.set('reveals', false);
    env.activate();
    const { dialog, choose } = openRevealGuide(env);
    assert.ok(dialog.querySelector('.sgs-card-seat-reveal .sgs-card-mini'));
    choose('revealColumns', '6');
    choose('revealOpacity', '100%');
    dialog.querySelector('[data-guide-action="apply"]').click();
    assert.equal(env.settings.get('reveals'), false);
    assert.equal(env.settings.get('revealColumns'), 6);
    assert.equal(env.settings.get('revealOpacity'), 100);
    assert.equal(env.document.querySelector('[data-setting="reveals"]').checked, false);
    assert.equal(env.overlay.querySelector('.sgs-card-seat-reveal'), null);
  } finally { env.close(); }
});

test('skill hints appear for native skills, react to settings and release on disposal', () => {
  const env = setup();
  try {
    env.self.seat.HasSkill = id => id === 4007;
    env.activate();
    const hints = env.document.querySelector('[data-card-skill-hints]');
    assert.equal(hints.hidden, false);
    assert.match(hints.textContent, /夏晟.*黑色 1.*红色 2/);
    const toggle = env.document.querySelector('[data-setting="skillHints"]');
    toggle.checked = false; toggle.dispatchEvent(new env.window.Event('change'));
    assert.equal(hints.hidden, true);
    toggle.checked = true; toggle.dispatchEvent(new env.window.Event('change'));
    assert.equal(hints.hidden, false);
    env.stop();
    assert.equal(env.document.querySelector('[data-card-skill-hints]'), null);
  } finally { env.close(); }
});

test('ordinary draw labels are omitted; useful sources follow the real flat hand-card renderer', () => {
  const env = setup();
  try {
    env.send('PubGsCMoveCard', { FromID: 255, FromZone: 1, ToID: 0, ToZone: 5, CardIDs: [2], CardCount: 1, MoveType: 1 });
    const renderer = { visible: true, localToGlobal(point) { return { x: 100 + 2 * point.x, y: 300 + 2 * point.y }; } };
    const card = { Card: { CardId: 4 }, render: renderer, renderX: 200, renderY: 100, renderScaleX: .5, renderScaleY: .5, drawed: true,
      localToGlobal() { throw new Error('flat controller is not a displayed card'); } };
    env.container.cardUis.push(card);
    env.send('PubGsCMoveCard', { FromID: 1, FromZone: 5, ToID: 0, ToZone: 5, CardIDs: [4], CardCount: 1, MoveType: 1 });
    env.activate();
    const labels = env.overlay.querySelectorAll('.sgs-card-source-label');
    assert.equal(labels.length, 1);
    assert.equal(labels[0].textContent, '来自玩家（ID 1）');
    assert.equal(labels[0].style.left, '504px'); assert.equal(labels[0].style.top, '503px');
    assert.ok(env.state.cards[2].tags.includes('摸牌'), 'ordinary source remains in the record, not as a floating tag');
    card.drawed = false;
    env.send('MsgGameTurnNtf', { SeatID: 0 });
    assert.equal(env.overlay.querySelectorAll('.sgs-card-source-label').length, 0);
    card.drawed = true; card.render = null; card.parent = null;
    env.send('MsgGameTurnNtf', { SeatID: 1 });
    assert.equal(env.overlay.querySelectorAll('.sgs-card-source-label').length, 0, 'missing render coordinates must not emit a top-left tag');
  } finally { env.close(); }
});

test('selection windows get native countdown text and clear it on hide or disable', () => {
  const env = setup();
  try {
    const layer = new env.window.Laya.Sprite(); layer.layerOrder = 4;
    const popup = new env.window.Laya.Sprite(), timer = new env.window.Laya.Sprite();
    const otherLayer = new env.window.Laya.Sprite();
    Object.defineProperty(otherLayer, 'countdownTimer', { get() { assert.fail('must only inspect the native window layer'); } });
    env.window.Laya.stage.addChild(otherLayer);
    env.window.Laya.stage.addChild(layer); layer.addChild(popup); popup.addChild(timer);
    popup.countdownTimer = timer; timer.RemainValue = 5.8; timer.countTween = {}; timer.size(230,12);
    env.activate();
    assert.equal(timer.getChildByName('sgs-toolbox-countdown').text,'6');
    timer.RemainValue = 4.2; env.send('MsgGameTurnNtf',{SeatID:1});
    assert.equal(timer.getChildByName('sgs-toolbox-countdown').text,'5');
    assert.equal(timer.getChildByName('sgs-toolbox-countdown').color,'#f3988c');
    popup.visible=false; env.send('MsgGameTurnNtf',{SeatID:1});
    assert.equal(timer.getChildByName('sgs-toolbox-countdown'),undefined);
    popup.visible=true; env.send('MsgGameTurnNtf',{SeatID:1});
    const input=env.document.querySelector('[data-setting="countdown"]');input.checked=false;
    input.dispatchEvent(new env.window.Event('change',{bubbles:true}));
    assert.equal(timer.getChildByName('sgs-toolbox-countdown'),undefined);
    assert.equal(timer.RemainValue,4.2,'do not change the original countdown');
  } finally {env.close();}
});

test('visible yellow time is added to the countdown and to the warning threshold', () => {
  const env = setup();
  try {
    const timer = env.self.countdownTimer;
    const reserveTimeBar = timer.addChild(new env.window.Laya.Sprite());
    const skeleton = reserveTimeBar.addChild(new env.window.Laya.Sprite());
    Object.assign(timer, { RemainValue: 6.8, reserveTime: 10, reserveTimeBar, skeleton, onReserveTime: false });
    const { palette } = env.activate().ui.nativeTheme;
    const assertLabel = (text, color) => {
      env.send('MsgGameTurnNtf', { SeatID: 0 });
      const label = timer.getChildByName('sgs-toolbox-countdown');
      assert.equal(label?.text, text);
      assert.equal(label?.color, color);
    };
    assertLabel('7+10', palette.text);
    timer.RemainValue = 3;
    assertLabel('3+10', palette.text);
    timer.reserveTime = 2;
    assertLabel('3+2', palette.text);
    timer.RemainValue = 2.9;
    assertLabel('3+2', palette.danger);

    Object.assign(timer, { RemainValue: 0, reserveTime: 10, onReserveTime: true, countTween: null });
    assertLabel('0+10', palette.text);
    Object.assign(timer, { TotalTime: 15, tweenPos: 1 / 3, countTween: {} });
    assertLabel('0+10', palette.text);
    timer.tweenPos = 2 / 3;
    assertLabel('0+5', palette.text);
    timer.tweenPos = 3 / 4;
    assertLabel('0+4', palette.danger);
    timer.countTween = null;
    skeleton.visible = false;
    assertLabel(undefined, undefined);

    reserveTimeBar.visible = false;
    Object.assign(timer, { RemainValue: 5, onReserveTime: false, countTween: {} });
    assertLabel('5', palette.text);
    timer.RemainValue = 4;
    assertLabel('4', palette.danger);
  } finally { env.close(); }
});

test('joining as spectator ignores detached and stopped timer caches while retaining a live visible countdown', () => {
  const env=setup();
  try {
    const make=seconds=>Object.assign(new env.window.Laya.Sprite(),{RemainValue:seconds,countTween:{}}).size(91,11);
    const detached=make(11), detachedParent=new env.window.Laya.Sprite(), orphan=make(6), stopped=make(11), live=make(6);
    detachedParent.addChild(orphan);
    env.window.Laya.stage.addChild(stopped); stopped.countTween=null;
    env.window.Laya.stage.addChild(live);
    env.game.getSelfSeatUI=()=>null;
    env.game.getSeatUIs=()=>[detached,orphan,stopped,live].map(countdownTimer=>({countdownTimer}));
    env.activate();
    for(const timer of [detached,orphan,stopped])assert.equal(timer.getChildByName('sgs-toolbox-countdown'),undefined);
    assert.equal(live.getChildByName('sgs-toolbox-countdown').text,'6');
    assert.equal(env.overlay.querySelector('.sgs-card-countdown'),null,'never paint a detached HTML countdown');
    live.countTween=null;env.send('MsgGameTurnNtf',{SeatID:1});
    assert.equal(live.getChildByName('sgs-toolbox-countdown'),undefined,'stopped timers may retain positive seconds');
    live.countTween={};live.alpha=0;env.send('MsgGameTurnNtf',{SeatID:1});
    assert.equal(live.getChildByName('sgs-toolbox-countdown'),undefined);
    live.alpha=1;env.send('MsgGameTurnNtf',{SeatID:1});
    assert.equal(live.getChildByName('sgs-toolbox-countdown').text,'6');
    live.removeSelf();env.send('MsgGameTurnNtf',{SeatID:1});
    assert.equal(live.getChildByName('sgs-toolbox-countdown'),undefined);
  } finally {env.close();}
});

test('card HUD stays fixed beside the native round area and follows right-panel collapse', () => {
  const env = setup();
  try {
    env.settings.set('hudPosition', { x: 20, y: 400 });
    env.activate();
    const hud = env.overlay.querySelector('.sgs-card-hud'), round = env.game.getScene().gameRoundInfo;
    assert.equal(hud.style.left, '534px'); assert.equal(hud.style.top, '40px');
    assert.equal(hud.querySelector('.sgs-card-hud-handle'), null);
    assert.equal(hud.style.getPropertyValue('--sgs-card-pile-width'), '186px');
    assert.deepEqual(roundInfoBounds(env.window, env.game.getScene()), { x: 600, y: 40, width: 186, height: 58 });
    round.localToGlobal = point => ({ x: point.x + 800, y: point.y + 40 });
    env.send('MsgGameTurnNtf', { SeatID: 1 });
    assert.equal(hud.style.left, '734px'); assert.equal(hud.style.top, '40px');
    round.localToGlobal = point => ({ x: point.x + 826, y: point.y + 40 });
    env.window.dispatchEvent(new env.window.Event('resize'));
    assert.equal(hud.style.left, '760px', 'the widened popover must not displace the native anchor near the right edge');
    assert.equal(hud.style.getPropertyValue('--sgs-card-list-width'), '201px');
    const list = hud.querySelector('.sgs-card-hud-list');
    hud.querySelector('.sgs-card-hud-actions button').dispatchEvent(new env.window.Event('pointerenter'));
    assert.equal(list.hasAttribute('data-viewport-hidden'), true);
    env.window.innerWidth = 1030;
    env.window.dispatchEvent(new env.window.Event('resize'));
    assert.equal(list.hasAttribute('data-viewport-hidden'), false);
    assert.equal(hud.style.left, '760px');
    round.localToGlobal = point => ({ x: point.x + 800, y: point.y + 40 });
    env.document.querySelector('canvas').getBoundingClientRect = () => ({ left: 30, top: 20, width: 800, height: 560 });
    env.window.dispatchEvent(new env.window.Event('resize'));
    const scaled = roundInfoBounds(env.window, env.game.getScene());
    assert.equal(scaled.x, 670); assert.equal(scaled.y, 52);
    assert.ok(Math.abs(scaled.width - 148.8) < .001 && Math.abs(scaled.height - 46.4) < .001);
    assert.equal(hud.style.left, '604px'); assert.equal(hud.style.top, '52px');
    round.visible = false;
    env.window.dispatchEvent(new env.window.Event('resize'));
    assert.equal(hud.hidden, true);
    round.visible = true;
    env.window.dispatchEvent(new env.window.Event('resize'));
    assert.equal(hud.hidden, false);
    round.parent = null;
    env.window.dispatchEvent(new env.window.Event('resize'));
    assert.equal(hud.hidden, true, 'no detached round controller or viewport guess');
  } finally { env.close(); }
});

test('revealed miniature cards follow model seat identity through reordered native UIs', () => {
  const env = setup();
  try {
    env.other.Seat = { Index: 5 }; delete env.other.seat;
    // The old overlay matched UI seatID=1 or fell back to array index=1.
    env.other.seatID = 1;
    const otherTarget = { ...env.other, Seat: { Index: 3 }, seatID: 2,
      seatAvatar: { height: 100, localToGlobal(point) { return { x: point.x + 60, y: point.y + 100 }; } },
      localToGlobal(point) { return { x: point.x + 60, y: point.y + 100 }; } };
    const unidentified = { ...env.other, Seat: null, seatID: undefined };
    env.game.getSeatUIs = () => [otherTarget, env.self, unidentified, env.other];
    env.send('toolbox:snapshot', { seats: [{ seatId: 5, knownHandCardIds: [4], handCount: 1 }, { seatId: 3, knownHandCardIds: [5], handCount: 1 }] });
    env.activate();
    const boxes = [...env.overlay.querySelectorAll('.sgs-card-seat-reveal')];
    assert.equal(boxes.length, 2);
    const cardsAt = seat => boxes.find(box => box.dataset.seatId === String(seat));
    assert.equal(cardsAt(5).querySelector('.sgs-card-mini').dataset.cardId, '4');
    assert.equal(cardsAt(5).style.left, `${500 - 20 * (100 / 172)}px`);
    assert.equal(cardsAt(3).querySelector('.sgs-card-mini').dataset.cardId, '5');
    assert.equal(cardsAt(3).style.left, `${60 - 20 * (100 / 172)}px`);
    assert.equal(env.overlay.querySelector('.sgs-card-possible-count'), null);
    // Native seat rotation/reuse moves each player's cards along with its model.
    env.other.Seat = { Index: 3 }; otherTarget.Seat = { Index: 5 };
    env.send('MsgGameTurnNtf', { SeatID: 0 });
    assert.equal(env.overlay.querySelector('[data-seat-id="5"]').style.left, `${60 - 20 * (100 / 172)}px`);
  } finally { env.close(); }
});

test('large revealed hands scroll before reaching the next occupied portrait, even when it has no reveals', () => {
  const env = setup();
  try {
    const avatar = (left, top) => ({ width: 146, height: 172,
      localToGlobal: p => ({ x: left + p.x, y: top + p.y }) });
    env.other.seatAvatar = avatar(15, 181);
    const lower = { seat: { Index: 2 }, seatAvatar: avatar(15, 450) };
    env.game.getSeatUIs = () => [lower, env.self, env.other];
    env.settings.set('revealColumns', 4);
    const ids = Array.from({ length: 13 }, (_, i) => i + 4);
    env.send('MsgGamePlayCardNtf', { CardList: [1, 2, 3, ...ids] });
    env.send('toolbox:snapshot', { selfSeatId: 0, seats: [{ seatId: 0 },
      { seatId: 1, knownHandCardIds: ids, handCount: ids.length }, { seatId: 2 }] });
    env.activate();
    const box = env.overlay.querySelector('.sgs-card-seat-reveal');
    const bottom = () => parseFloat(box.style.top) + parseFloat(box.style.maxHeight);
    const refresh = () => env.send('MsgGameTurnNtf', { SeatID: 0 });
    assert.equal(box.children.length, 13);
    assert.ok(bottom() <= 450 && bottom() > 415, 'there is room for the first row and scrolling');
    const first = box.firstChild;
    lower.seatAvatar.visible = false;
    refresh();
    assert.ok(bottom() > 500);
    lower.seatAvatar = { ...avatar(400, 450), scrollRect: { x: 36, y: 10, width: 72, height: 100 } };
    refresh();
    assert.ok(bottom() > 500, 'a portrait in another column must not shrink the reveal');
    lower.seatAvatar.localToGlobal = avatar(20, 418).localToGlobal;
    refresh();
    assert.ok(bottom() <= 428 && bottom() > 418, 'clip offsets use the visible portrait');
    lower.seat.IsFull = false;
    refresh();
    assert.ok(bottom() > 500);
    assert.equal(box.firstChild, first);
  } finally { env.close(); }
});

test('native confirmation controls and visible card faces stay clickable when hand geometry is incomplete', () => {
  const env = setup();
  try {
    const render = { localToGlobal: p => p };
    const button = { name: 'btnOK', render, renderX: 500, renderY: 236, renderWidth: 80, renderHeight: 25 };
    env.self.getButtonBar = () => ({ visible: true, btns: [button] });
    const face = { render, renderX: 495, renderY: 250, renderWidth: 85, renderHeight: 120 };
    Object.assign(env.container.cardUis[0], { isFlat: true, bmpFace: face });
    env.activate();
    const box = env.overlay.querySelector('.sgs-card-seat-reveal');
    const bottom = () => parseFloat(box.style.top) + parseFloat(box.style.maxHeight);
    assert.ok(bottom() <= 236 && bottom() > 225);
    button.renderVisible = false;
    env.send('MsgGameTurnNtf', { SeatID: 0 });
    assert.ok(bottom() <= 250 && bottom() > 240);
    face.renderVisible = false;
    env.send('MsgGameTurnNtf', { SeatID: 0 });
    assert.ok(bottom() > 250);
  } finally { env.close(); }
});

test('scrollable opponent reveals exclude the local hand rectangle on ordinary tables', () => {
  const env = setup();
  try {
    const hand = env.self.cardContainer;
    Object.assign(hand, { HandCardRect: { x: 0, y: 0, width: 180, height: 120 },
      localToGlobal: p => ({ x: 80 + p.x, y: 350 + p.y }) });
    env.activate();
    assert.ok(env.overlay.querySelector('.sgs-card-seat-reveal'));
    const clip = env.overlay.querySelector('.sgs-card-seat-layer').style.clipPath;
    assert.match(clip, /^polygon\(/);
    assert.match(clip, /80px 350px/);
    assert.match(clip, /260px 470px/);
  } finally { env.close(); }
});

test('an incomplete hand rectangle does not clip a container-sized hole in opponent reveals', () => {
  const env = setup();
  try {
    const hand = env.self.cardContainer;
    Object.assign(hand, { width: 700, height: 169, HandCardRect: { x: 163 } });
    env.activate();
    const layer = env.overlay.querySelector('.sgs-card-seat-layer');
    assert.ok(layer.querySelector('.sgs-card-seat-reveal'));
    assert.equal(layer.style.clipPath, '');
    Object.assign(hand.HandCardRect, { y: 0, width: 537, height: 169 });
    env.send('MsgGameTurnNtf', { SeatID: 0 });
    assert.match(layer.style.clipPath, /^polygon\(/);
  } finally { env.close(); }
});

test('detached native seat controllers anchor through the rendered scaled avatar, including resize', () => {
  const env = setup();
  try {
    const layer = { x: 100, y: 70, scale: 1.25, parent: null, localToGlobal(point) { return { x: this.x + point.x * this.scale, y: this.y + point.y * this.scale }; } };
    const avatar = { x: 600, y: 200, height: 172, scale: .75, parent: layer,
      localToGlobal(point) { return this.parent.localToGlobal({ x: this.x + point.x * this.scale, y: this.y + point.y * this.scale }); } };
    Object.assign(env.other, { parent: null, seatX: 600, seatY: 200, height: 172, ScaledHeight: 129,
      seatBaseSprite: layer, seatAvatar: avatar,
      localToGlobal(point) { return { x: 600 + point.x, y: 200 + point.y }; } });
    env.document.querySelector('canvas').getBoundingClientRect = () => ({ left: 80, top: 40, width: 800, height: 560 });
    // Laya may expose its HTMLCanvas wrapper rather than the DOM canvas itself.
    env.window.Laya.Render = { canvas: { source: env.document.querySelector('canvas') } };
    assert.deepEqual(seatRevealAnchor(env.window, env.other), { x: 760, y: 425 });
    assert.notDeepEqual(nativeAnchor(env.window, env.other, 0, env.other.height), { x: 760, y: 425 }, 'old controller conversion demonstrably misses the layer and seat scales');
    env.activate();
    assert.equal(env.overlay.querySelector('[data-seat-id="1"]').style.left, '745px');
    assert.equal(env.overlay.querySelector('[data-seat-id="1"]').style.top, '425px');
    layer.scale = 1; layer.x = 20; layer.y = 30; avatar.scale = .5;
    env.send('MsgGameTurnNtf', { SeatID: 0 });
    assert.deepEqual(seatRevealAnchor(env.window, env.other), { x: 576, y: 292.8 });
    assert.equal(env.overlay.querySelector('[data-seat-id="1"]').style.top, '292.8px');
  } finally { env.close(); }
});

test('seat anchors use the verified base-sprite fallback and hide when the actual portrait or layer is unavailable', () => {
  const env = setup();
  try {
    const layer = { visible: true, parent: null, localToGlobal(point) { return { x: point.x + 150, y: point.y + 60 }; } };
    Object.assign(env.other, { seatBaseSprite: layer, seatX: 500, seatY: 100, ScaledHeight: 86, seatAvatar: null });
    assert.deepEqual(seatRevealAnchor(env.window, env.other), { x: 650, y: 246 });
    env.other.seatAvatar = { parent: layer, height: 172, visible: false, localToGlobal() { throw new Error('hidden'); } };
    assert.equal(seatRevealAnchor(env.window, env.other), null, 'hidden portrait must not fall back to stale controller coordinates');
    env.other.seatAvatar.visible = true; layer.visible = false;
    assert.equal(seatRevealAnchor(env.window, env.other), null);
    layer.visible = true; env.other.seatAvatar.parent = null;
    assert.equal(seatRevealAnchor(env.window, env.other), null, 'detached portrait is unavailable');
    env.other.seatAvatar = null; env.other.seatBaseSprite = null;
    assert.equal(seatRevealAnchor(env.window, env.other), null, 'controller localToGlobal is not a safe fallback');
  } finally { env.close(); }
});

test('spectator double-general cards align with the visible cropped portrait instead of its unclipped origin', () => {
  const env=setup();
  try {
    const avatar={parent:{visible:true},height:172,scrollRect:{x:36,y:8,width:73,height:160},
      localToGlobal(point){const clip=this.scrollRect;return {x:(450+point.x-(clip?.x||0))*1.6,y:(70+point.y-(clip?.y||0))*1.6};}};
    env.other.seatAvatar=avatar;
    assert.deepEqual(seatRevealAnchor(env.window,env.other),{x:720,y:368});
    assert.ok(Math.abs(nativeAnchor(env.window,avatar,0,172).x-720+57.6)<.001,'reproduce the 36-native-unit crop error');
    env.activate();
    assert.equal(env.overlay.querySelector('[data-seat-id="1"]').style.left,'700px');
    const scale = Number(env.overlay.querySelector('[data-seat-id="1"]').style.getPropertyValue('--sgs-reveal-scale'));
    assert.ok(Math.abs(scale - (73 * 1.6 + 40) / (7 * 42 - 2)) < .001);
    assert.equal(env.overlay.querySelector('[data-seat-id="1"]').style.top,'368px');
    avatar.displayedInStage=false;
    assert.equal(seatRevealAnchor(env.window,env.other),null);
    avatar.displayedInStage=true;avatar.scrollRect.width=0;
    assert.equal(seatRevealAnchor(env.window,env.other),null);
  } finally {env.close();}
});

test('hidden deals never paint broad candidate badges over portraits or list them before pile exhaustion', () => {
  const env = setup();
  try {
    env.send('MsgGamePlayCardNtf', { CardList: Array.from({ length: 147 }, (_, i) => i + 1) });
    env.send('PubGsCMoveCard', { FromID: 255, FromZone: 1, ToID: 1, ToZone: 5, CardIDs: [], CardCount: 4, MoveType: 1 });
    env.activate();
    assert.equal(env.overlay.querySelectorAll('.sgs-card-seat-reveal').length, 0);
    assert.doesNotMatch(env.document.querySelector('main').textContent, /可能持有|推断候选/);
  } finally { env.close(); }
});

test('remaining slash count updates through the core, polling and panel visibility', async t => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const env = setup();
  const panel = env.document.querySelector('main');
  panel.classList.add('plugin-body');
  let remaining = 3, reads = 0;
  env.game.getRemainingSlash = () => { reads++; return remaining; };
  try {
    env.activate();
    const root = panel.querySelector('.sgs-cards');
    const slash = root.firstElementChild;
    assert.equal(slash.className, 'sgs-card-slash');
    assert.equal(slash.nextElementSibling.querySelector('h3').textContent, '牌堆结构');
    const count = slash.querySelector('.sgs-card-slash-count');
    const assertCount = (state, text, label) => {
      assert.equal(slash.hidden, false);
      assert.equal(slash.dataset.countState, state);
      assert.equal(count.textContent, text);
      assert.equal(slash.getAttribute('aria-label'), label);
    };
    assertCount('ready', '3', '剩余出杀次数：3');
    remaining = 0;
    env.send('MsgGameTurnNtf', { SeatID: 1 });
    assertCount('empty', '0', '剩余出杀次数：0');
    remaining = Infinity;
    t.mock.timers.tick(500);
    assertCount('unlimited', '∞', '出杀次数不限');
    for (const unavailable of [null, undefined, NaN, -Infinity, -1, 0.5]) {
      remaining = unavailable;
      env.send('MsgGameTurnNtf', { SeatID: 1 });
      assertCount('unknown', '—', '剩余出杀次数暂不可用');
    }
    const observer = new env.window.MutationObserver(() => {});
    observer.observe(slash, { attributes: true, childList: true, subtree: true });
    t.mock.timers.tick(500);
    assert.deepEqual(observer.takeRecords(), [], 'an unchanged reading does not write to the DOM');
    observer.disconnect();

    panel.hidden = true;
    remaining = 2;
    const beforeHide = reads;
    env.send('MsgGameTurnNtf', { SeatID: 1 });
    t.mock.timers.tick(500);
    assert.equal(reads, beforeHide);
    panel.hidden = false;
    await Promise.resolve();
    assertCount('ready', '2', '剩余出杀次数：2');

    env.send('ClientLeavetableRep');
    assert.equal(slash.hidden, true);
    const beforeLeave = reads;
    t.mock.timers.tick(500);
    assert.equal(reads, beforeLeave);
    env.stop();
    t.mock.timers.tick(500);
    assert.equal(reads, beforeLeave);
  } finally { env.close(); }
});

test('deck category buttons show details by activation and pin by context menu or Shift+Enter', () => {
  const env = setup(), timer = controlDeckTimer(env.window);
  const content = env.document.querySelector('main');
  content.classList.add('content');
  const scrolled = [];
  env.window.HTMLElement.prototype.scrollIntoView = function (options) { scrolled.push({ node: this, options }); };
  try {
    env.settings.set('queryExpanded', true);
    env.cardModels[1].CardType = 1;
    env.activate();
    env.send('MsgGamePlayCardNtf', { CardList: [1, 2, 3] });
    const grid = content.querySelector('.sgs-card-composition');
    const header = content.querySelector('.sgs-card-deck-header');
    assert.equal(grid.parentElement.className, 'sgs-card-composition-scroll');
    assert.equal(header.firstElementChild.textContent, '牌堆结构');
    assert.equal(header.querySelector('.sgs-card-deck-summary').textContent, '已见 0 · 开局 3');
    assert.equal(grid.closest('section').querySelector('table, thead, th'), null);
    assert.ok(grid.querySelector('[data-card-category="name:普通杀"]').classList.contains('is-subgroup'));
    const flash = () => grid.querySelector('button.sgs-card-cat-cell.sgs-card-pin[data-card-category="name:闪"]');
    const detail = () => grid.querySelector('.sgs-card-category-detail');
    const queryNames = content.querySelector('select[aria-label="按牌名筛选"]');
    const rightClick = () => assert.equal(dispatchDeckEvent(flash(), 'contextmenu', { button: 2 }), false);
    const pressEnter = (shiftKey, repeat = false) => flash().dispatchEvent(new env.window.KeyboardEvent('keydown', {
      key: 'Enter', shiftKey, repeat, bubbles: true, cancelable: true,
    }));

    assert.equal(flash().type, 'button');
    assert.equal(flash().children.length, 2);
    assert.equal(flash().getAttribute('aria-label'), '查看类别 闪');
    assert.equal(flash().getAttribute('aria-pressed'), 'false');
    assert.equal(flash().getAttribute('aria-expanded'), 'false');
    assert.equal(flash().getAttribute('aria-keyshortcuts'), 'Shift+Enter');
    assert.match(flash().title, /^闪 · 未见 1 \/ 开局 1\n左键查看详情，双击、长按或右键关注$/);
    assert.equal(flash().textContent, '闪1');
    assert.equal(queryNames.options[1].textContent, '桃');

    flash().focus();
    content.scrollTop = 60;
    rightClick();
    assert.equal(detail(), null, 'pinning a collapsed category leaves it collapsed');
    assert.deepEqual([...grid.children].map(group => group.dataset.cardGroup), ['basic']);
    assert.equal(grid.firstElementChild.firstElementChild, flash());
    assert.ok(flash().classList.contains('is-pinned'));
    assert.equal(flash().getAttribute('aria-pressed'), 'true');
    assert.equal(flash().getAttribute('aria-label'), '查看类别 闪');
    assert.equal(env.document.activeElement, flash());
    assert.equal(content.scrollTop, 60);
    assert.equal(env.compactSummaries.at(-1)[0].detail, '闪：未见 1 / 1');
    assert.equal(queryNames.options[1].textContent, '闪');

    assert.equal(pressEnter(false), true, 'plain Enter keeps native button activation');
    flash().click();
    assert.ok(flash().classList.contains('is-expanded'));
    assert.equal(flash().getAttribute('aria-expanded'), 'true');
    assert.equal(flash().getAttribute('aria-pressed'), 'true');
    assert.equal(env.document.activeElement, flash());
    assert.equal(flash().nextElementSibling, detail());
    assert.equal(detail().querySelector('.sgs-card-category-detail-title').textContent, '闪 · 1/1');
    assert.equal(detail().querySelector('.sgs-card-category-cards .sgs-card-catalog-item > .sgs-card-mini').dataset.cardId, '2');
    assert.deepEqual(scrolled, [{ node: detail(), options: { block: 'nearest', inline: 'nearest', behavior: 'auto' } }]);

    env.send('PubGsCUseCard', { SeatID: 1, CardID: 2 });
    timer.flush();
    assert.equal(content.scrollTop, 60);
    assert.equal(env.document.activeElement, flash());
    assert.equal(scrolled.length, 1);
    assert.equal(flash().querySelector('.sgs-card-cat-count').textContent, '0');
    assert.ok(flash().classList.contains('is-empty'));
    assert.ok(flash().classList.contains('is-pinned'));
    assert.equal(detail().querySelector('.sgs-card-category-detail-title').textContent, '闪 · 0/1');
    assert.ok(detail().querySelector('.sgs-card-catalog-item.is-seen .sgs-card-mini'));
    assert.equal(detail().querySelector('.sgs-card-catalog-item small'), null);
    env.send('toolbox:gap', { reason: '测试记录缺口' });
    timer.flush();
    assert.equal(env.compactSummaries.at(-1)[0].detail, '闪：未见 0 / 1（记录不完整）');

    rightClick();
    assert.deepEqual(env.compactSummaries.at(-1), []);
    assert.equal(flash().getAttribute('aria-pressed'), 'false');
    assert.equal(queryNames.options[1].textContent, '桃');
    assert.equal(flash().nextElementSibling, detail(), 'unpinning leaves the category expanded');
    assert.equal(content.scrollTop, 60);
    flash().click();
    assert.equal(detail(), null);
    assert.equal(flash().getAttribute('aria-expanded'), 'false');
    assert.equal(env.document.activeElement, flash());
    assert.equal(scrolled.length, 1);

    assert.equal(pressEnter(true), false);
    assert.equal(flash().getAttribute('aria-pressed'), 'true');
    assert.equal(pressEnter(true, true), false);
    assert.equal(flash().getAttribute('aria-pressed'), 'true', 'holding Shift+Enter changes the pin once');
    assert.equal(detail(), null);
    assert.equal(scrolled.length, 1);
    assert.equal(env.settings.get('pinnedDeckRows'), undefined);
    env.stop(); env.activate();
    assert.equal(content.querySelector('.sgs-card-composition .is-pinned'), null, 'reload does not restore pins');
    dispatchDeckEvent(content.querySelector('button[aria-label="查看类别 闪"]'), 'contextmenu', { button: 2 });
    env.send('MsgGamePlayCardNtf', { CardList: [1, 2, 3] });
    assert.equal(content.querySelector('.sgs-card-composition .is-pinned'), null, 'new game clears pins');
    assert.deepEqual(env.compactSummaries.at(-1), []);
    env.send('MsgGamePlayCardNtf', { CardList: [] });
    assert.equal(content.querySelector('.sgs-card-composition-scroll').hidden, true);
    assert.equal(content.querySelector('.sgs-card-cat-cell'), null);
    assert.equal(content.querySelector('.sgs-card-deck-summary').textContent, '开局牌表未知');
  } finally { env.close(); }
});

test('a pointer single click waits for a double click while the target stays mounted', t => {
  const env = setup();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  try {
    env.activate();
    const flash = () => env.document.querySelector('button[data-card-category="name:闪"]');
    const detail = () => env.document.querySelector('.sgs-card-category-detail');
    const original = flash();
    dispatchDeckEvent(original, 'click', { detail: 1 });
    t.mock.timers.tick(219);
    assert.equal(flash(), original);
    assert.equal(detail(), null);
    t.mock.timers.tick(1);
    assert.ok(detail());
    assert.equal(flash().getAttribute('aria-pressed'), 'false');
    flash().click();
    assert.equal(detail(), null);

    env.send('PubGsCUseCard', { SeatID: 1, CardID: 2 });
    t.mock.timers.tick(200);
    const target = flash();
    dispatchDeckEvent(target, 'click', { detail: 1 });
    t.mock.timers.tick(50);
    assert.equal(flash(), target, 'a deck refresh keeps the double-click target mounted');
    assert.equal(detail(), null);
    dispatchDeckEvent(target, 'click', { detail: 2 });
    assert.equal(flash(), target);
    assert.equal(detail(), null);
    assert.equal(dispatchDeckEvent(target, 'dblclick', { detail: 2 }), false);
    assert.equal(flash().getAttribute('aria-pressed'), 'true');
    assert.equal(flash().querySelector('.sgs-card-cat-count').textContent, '0');
    assert.equal(detail(), null);
    t.mock.timers.tick(220);
    assert.equal(detail(), null, 'the double click cancels the first click timer');

    dispatchDeckEvent(flash(), 'click', { detail: 1 });
    assert.equal(dispatchDeckEvent(flash(), 'contextmenu', { button: 2 }), false);
    t.mock.timers.tick(220);
    assert.equal(flash().getAttribute('aria-pressed'), 'false');
    assert.equal(detail(), null, 'the context menu cancels a pending click');
  } finally { env.close(); }
});

test('a long press pins once and consumes the following pointer click and context menu', t => {
  const env = setup();
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    env.activate();
    const flash = () => env.document.querySelector('button[data-card-category="name:闪"]');
    const isPinned = () => flash().getAttribute('aria-pressed') === 'true';
    const detail = () => env.document.querySelector('.sgs-card-category-detail');
    const touch = { pointerType: 'touch' };
    dispatchDeckEvent(flash(), 'pointerdown', touch);
    t.mock.timers.tick(449);
    assert.equal(isPinned(), false);
    dispatchDeckEvent(flash(), 'pointermove', { ...touch, clientX: 8 });
    t.mock.timers.tick(1);
    assert.equal(isPinned(), true);
    assert.equal(detail(), null);

    dispatchDeckEvent(flash(), 'pointerup', touch);
    assert.equal(dispatchDeckEvent(flash(), 'click', { ...touch, detail: 1 }), false);
    assert.equal(dispatchDeckEvent(flash(), 'contextmenu', { ...touch, button: 2 }), false);
    t.mock.timers.tick(220);
    assert.equal(isPinned(), true);
    assert.equal(detail(), null);

    t.mock.timers.tick(580);
    dispatchDeckEvent(flash(), 'contextmenu', { button: 2 });
    assert.equal(isPinned(), false, 'context-menu suppression expires');

    dispatchDeckEvent(flash(), 'pointerdown', touch);
    t.mock.timers.tick(450);
    assert.equal(isPinned(), true);
    dispatchDeckEvent(flash(), 'pointercancel', touch);
    dispatchDeckEvent(flash(), 'pointerdown', touch);
    dispatchDeckEvent(flash(), 'pointerup', touch);
    dispatchDeckEvent(flash(), 'click', { ...touch, detail: 1 });
    t.mock.timers.tick(220);
    assert.ok(detail(), 'a new press clears the suppression from an interrupted gesture');
    assert.equal(isPinned(), true);
  } finally { env.close(); }
});

test('long press ignores non-primary input and cancels on movement, release, cancellation or leave', t => {
  const env = setup();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  try {
    env.activate();
    const flash = () => env.document.querySelector('button[data-card-category="name:闪"]');
    for (const input of [{ button: 2 }, { isPrimary: false }]) {
      dispatchDeckEvent(flash(), 'pointerdown', input);
      t.mock.timers.tick(450);
      assert.equal(flash().getAttribute('aria-pressed'), 'false');
    }
    for (const [type, options] of [
      ['pointermove', { clientX: 9 }], ['pointerup', {}], ['pointercancel', {}], ['pointerleave', {}],
    ]) {
      dispatchDeckEvent(flash(), 'pointerdown');
      t.mock.timers.tick(200);
      dispatchDeckEvent(flash(), type, options);
      t.mock.timers.tick(450);
      assert.equal(flash().getAttribute('aria-pressed'), 'false', type);
    }
  } finally { env.close(); }
});

test('deck gestures clear both timers on group change, new game and panel disposal', t => {
  const env = setup();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  try {
    env.activate();
    const setTimer = t.mock.method(env.window, 'setTimeout');
    const clearTimer = t.mock.method(env.window, 'clearTimeout');
    const control = name => [...env.document.querySelectorAll('.sgs-card-controls button')].find(button => button.textContent === name);
    for (const reset of [
      () => control('花色').click(),
      () => env.send('MsgGamePlayCardNtf', { CardList: [1, 2, 3] }),
      () => env.stop(),
    ]) {
      control('牌名').click();
      const flash = env.document.querySelector('button[data-card-category="name:闪"]');
      dispatchDeckEvent(flash, 'click', { detail: 1 });
      const click = setTimer.mock.calls.at(-1);
      dispatchDeckEvent(flash, 'pointerdown');
      const longPress = setTimer.mock.calls.at(-1);
      assert.equal(click.arguments[1], 220);
      assert.equal(longPress.arguments[1], 450);
      const clearStart = clearTimer.mock.calls.length;
      reset();
      const cleared = clearTimer.mock.calls.slice(clearStart).map(call => call.arguments[0]);
      assert.ok(cleared.includes(click.result));
      assert.ok(cleared.includes(longPress.result));
      t.mock.timers.tick(450);
      assert.equal(env.document.querySelector('.sgs-card-composition .is-pinned, .sgs-card-category-detail'), null);
    }
    assert.equal(env.panelCount, 0);
  } finally { env.close(); }
});

test('deck groups show concise labels and unseen counts with full names in accessible labels', () => {
  const env = setup();
  try {
    env.cardModels[1].CardType = 1;
    for (const [id, name, suit, number, type] of [
      [6, '乐不思蜀', 1, 1, 2], [7, '无懈可击', 2, 10, 2], [9, '青釭剑', 3, 11, 3],
      [10, '𠮷野新牌', 4, 12, 0], [11, '闪', 4, 13, 1],
    ]) env.cardModels.push({ CardId: id, CardName: name, FlowerOnSeat: suit, CardNumber: number, CardType: type });
    env.settings.set('queryExpanded', true);
    env.send('MsgGamePlayCardNtf', { CardList: [1, 2, 3, 6, 7, 8, 9, 10, 11] });
    env.activate();
    const grid = env.document.querySelector('.sgs-card-composition');
    const selectGroup = index => env.document.querySelectorAll('.sgs-card-controls button')[index].click();
    const cells = () => [...grid.querySelectorAll('button.sgs-card-cat-cell.sgs-card-pin')];
    const nameOf = cell => cell.querySelector('.sgs-card-cat-name').textContent;
    const assertCompact = () => {
      for (const cell of cells()) {
        assert.ok(Array.from(nameOf(cell)).length <= 2, cell.title);
        assert.match(cell.querySelector('.sgs-card-cat-count').textContent, /^\d+$/);
        assert.doesNotMatch(cell.textContent, /[☆★/]/);
        assert.equal(cell.querySelector('button'), null);
      }
    };

    assertCompact();
    assert.deepEqual([...grid.children].map(group => group.dataset.cardGroup), ['basic', 'trick', 'equip', 'other']);
    for (const [name, label] of [['普通杀', '普杀'], ['乐不思蜀', '乐'], ['无懈可击', '无懈'],
      ['青釭剑', '青釭'], ['𠮷野新牌', '𠮷野'], ['卡牌 8', '未知']]) {
      const cell = cells().find(node => node.dataset.cardCategory === 'name:' + name);
      assert.equal(nameOf(cell), label);
      assert.equal(cell.getAttribute('aria-label'), '查看类别 ' + name);
      assert.equal(cell.title.split('\n')[0], `${name} · 未见 1 / 开局 1`);
    }

    selectGroup(1);
    assert.ok(grid.classList.contains('is-suit'));
    assert.equal(grid.querySelector('.sgs-card-group'), null);
    assertCompact();
    assert.deepEqual(cells().map(nameOf), ['未知', '♥红', '♦方', '♠黑', '♣梅']);
    const hearts = cells()[1];
    assert.equal(hearts.getAttribute('aria-label'), '查看类别 ♥ 红桃');
    const suit = env.document.querySelector('select[aria-label="按花色筛选"]');
    suit.value = '4'; suit.dispatchEvent(new env.window.Event('change'));
    dispatchDeckEvent(hearts, 'contextmenu', { button: 2 });
    assert.equal(nameOf(cells()[0]), '♥红');
    assert.equal(suit.options[1].value, '1');
    assert.equal(suit.value, '4');
    assert.equal(env.compactSummaries.at(-1)[0].label, '红桃');

    selectGroup(2);
    assert.ok(grid.classList.contains('is-number'));
    assert.equal(grid.querySelector('.sgs-card-group'), null);
    assertCompact();
    assert.deepEqual(cells().map(nameOf), ['未知', 'A', '3', '7', '9', '10', 'J', 'Q', 'K']);
    assert.equal(cells()[0].getAttribute('aria-label'), '查看类别 未知点数');
    assert.ok(cells()[0].classList.contains('is-wide'));
    dispatchDeckEvent(cells().at(-1), 'contextmenu', { button: 2 });
    assert.equal(nameOf(cells()[0]), 'K');
    assert.equal(env.document.querySelector('select[aria-label="按点数筛选"]').options[1].value, '13');
  } finally { env.close(); }
});

test('name groups keep pins in their own grid and show the individual cards of a horse category', () => {
  const env = setup();
  try {
    env.cardModels[1].CardType = 1;
    for (const [id, name, type, subType] of [
      [6, '乐不思蜀', 2], [7, '乐不思蜀', 2], [8, '无懈可击', 2],
      [9, '绝影', 3, 3], [10, '的卢', 3], [11, '赤兔', 3, 4], [12, '大宛', 3], [13, '紫骍', 3],
    ]) env.cardModels.push({ CardId: id, CardName: name, FlowerOnSeat: 1, CardNumber: 7, CardType: type, CardSubType: subType });
    env.settings.set('queryExpanded', true);
    env.send('MsgGamePlayCardNtf', { CardList: [1, 2, 3, 6, 7, 8, 9, 10, 11, 12, 13] });
    env.activate();
    const grid = env.document.querySelector('.sgs-card-composition.is-grouped');
    const group = name => grid.querySelector(`.sgs-card-group[data-card-group="${name}"]`);
    const cell = key => grid.querySelector(`button[data-card-category="name:${key}"]`);
    const groupNames = () => [...grid.children].map(node => node.dataset.cardGroup);
    assert.deepEqual(groupNames(), ['basic', 'trick', 'equip']);
    assert.equal(group('trick').firstElementChild, cell('乐不思蜀'));
    assert.equal(group('equip').firstElementChild, cell('-1'));
    assert.equal(cell('绝影'), null);
    assert.equal(cell('赤兔'), null);

    dispatchDeckEvent(cell('无懈可击'), 'contextmenu', { button: 2 });
    assert.equal(group('trick').firstElementChild, cell('无懈可击'));
    assert.equal(group('basic').firstElementChild, cell('杀'));
    assert.equal(cell('无懈可击').getAttribute('aria-pressed'), 'true');

    for (const [key, count] of [['+1', '2'], ['-1', '3']]) {
      assert.equal(cell(key).querySelector('.sgs-card-cat-name').textContent, key);
      assert.equal(cell(key).querySelector('.sgs-card-cat-count').textContent, count);
    }
    assert.ok(cell('+1').classList.contains('is-horse'));
    assert.equal(cell('+1').getAttribute('aria-label'), '查看类别 +1马');
    assert.equal(cell('+1').title.split('\n')[0], '+1马 · 未见 2 / 开局 2');
    cell('+1').focus();
    dispatchDeckEvent(cell('+1'), 'contextmenu', { button: 2 });
    assert.equal(group('equip').firstElementChild, cell('+1'));
    assert.equal(cell('+1').getAttribute('aria-pressed'), 'true');
    assert.equal(env.document.activeElement, cell('+1'));
    assert.deepEqual(groupNames(), ['basic', 'trick', 'equip']);
    assert.deepEqual(env.compactSummaries.at(-1).map(item => item.label), ['无懈可击', '+1马']);

    const query = env.document.querySelector('.sgs-card-query-section');
    const select = query.querySelector('select[aria-label="按牌名筛选"]');
    assert.deepEqual([...select.options].slice(0, 3).map(option => option.value), ['', '无懈可击', '+1']);
    assert.ok([...select.options].some(option => option.value === '-1'));
    select.value = '+1'; select.dispatchEvent(new env.window.Event('change'));
    assert.deepEqual([...query.querySelectorAll('.sgs-card-mini')].map(card => card.dataset.cardId), ['9', '10']);

    cell('+1').click();
    assert.equal(cell('+1').getAttribute('aria-expanded'), 'true');
    assert.equal(env.document.activeElement, cell('+1'));
    const detail = cell('+1').nextElementSibling;
    assert.equal(detail.parentElement, group('equip'));
    assert.equal(detail.querySelector('.sgs-card-category-detail-title').textContent, '+1马 · 2/2');
    assert.deepEqual([...detail.querySelectorAll('.sgs-card-mini')].map(card => card.dataset.cardId), ['9', '10']);
  } finally { env.close(); }
});

test('cards panel keeps actual limitations and omits redundant status and query copy', () => {
  const env = setup();
  try {
    env.settings.set('queryExpanded', true);
    env.send('MsgGamePlayCardNtf', { CardList: [1, 2, 3] });
    env.activate();
    const root = env.document.querySelector('.sgs-cards');
    const diagnostics = [...root.children].find(node => node.querySelector('summary')?.textContent === '记录状态');
    assert.equal(root.querySelector('.sgs-card-status'), null);
    assert.equal(diagnostics.hidden, true);
    assert.equal(diagnostics.querySelector('p'), null);
    env.send('toolbox:gap', { reason: '测试消息缺口' });
    assert.equal(diagnostics.hidden, false);
    assert.deepEqual([...diagnostics.querySelectorAll('p')].map(node => node.textContent), ['测试消息缺口']);
    assert.doesNotMatch(root.textContent, /记录中|功能参考|最近记录序号|尚未发现记录缺口|未见\/开局|未见不等于|尚未收到本局牌表|尚未收到本局开局牌表|已见记录不完整/);

    const query = root.querySelector('.sgs-card-query-section');
    const name = query.querySelector('[aria-label="按牌名筛选"]');
    const suit = query.querySelector('[aria-label="按花色筛选"]');
    name.value = '杀';
    name.dispatchEvent(new env.window.Event('change'));
    suit.value = '1';
    suit.dispatchEvent(new env.window.Event('change'));
    assert.equal(query.querySelector('.sgs-card-muted').textContent, '符合条件 0 张');
    assert.equal(query.querySelector('.sgs-card-empty').textContent, '暂无符合条件的卡牌');
  } finally { env.close(); }
});

test('管亥实装技能列表触发固定智能，按点数而非花色或类型排序', () => {
  const env = setup();
  try {
    env.self.seat.GetAllSkills = () => [{ ID: 3685 }, { ID: 3686 }];
    env.self.seat.HasSkill = id => id === 3685 || id === 3686;
    env.cardModels[2].CardNumber = 1;
    env.settings.set('lockedSort', 'smart');
    env.activate();
    assert.deepEqual(env.container.cardUis.map(ui => ui.Card.CardId), [3, 2, 1]);
    assert.deepEqual(env.container.seat.HandCards.map(card => card.CardId), [3, 2, 1]);
    assert.match(env.container.getChildByName('sgs-toolbox-hand-sort').getChildByName('smart').toolTip, /点数.*固定/);
  } finally { env.close(); }
});

test('固定智能随技能变化切换，切换手牌期间不重绘，移除技能后恢复类型', () => {
  const env = setup();
  try {
    let skill = 4007;
    env.self.seat.HasSkill = id => id === skill;
    env.settings.set('lockedSort', 'smart');
    env.container.switchIng = true;
    const order = () => env.container.cardUis.map(ui => ui.Card.CardId);
    env.activate();
    assert.deepEqual(order(), [1, 2, 3]);
    env.container.switchIng = false;
    env.send('MsgGameTurnNtf', { SeatID: 1 });
    assert.deepEqual(order(), [2, 1, 3]);
    const smart = env.container.getChildByName('sgs-toolbox-hand-sort').getChildByName('smart');
    assert.match(smart.toolTip, /颜色.*固定/);
    for (const [id, label, expected] of [[102, '花色', [2, 3, 1]], [3948, '点数', [2, 3, 1]], [0, '类型', [1, 2, 3]]]) {
      skill = id;
      env.send('MsgGameTurnNtf', { SeatID: 0 });
      assert.ok(smart.toolTip.includes(label));
      assert.deepEqual(order(), expected);
      assert.deepEqual(env.container.seat.HandCards.map(card => card.CardId), expected);
    }
    assert.equal(env.settings.get('lockedSort'), 'smart');
  } finally { env.close(); }
});

test('蒋琬不自动整理，自若锁定随原生许可即时生效和解除', () => {
  const env = setup();
  try {
    const { self, container, game } = env;
    self.seat.GeneralId = 576;
    env.settings.set('lockedSort', 'number');
    env.activate();
    const order = () => container.cardUis.map(ui => ui.Card.CardId);
    assert.deepEqual(order(), [1, 2, 3]);
    const bar = container.getChildByName('sgs-toolbox-hand-sort');
    bar.getChildByName('suit').event('doubleclick');
    assert.deepEqual(order(), [1, 2, 3]);
    assert.match(bar.getChildByName('suit').toolTip, /已固定/);
    self.seat.GeneralId = 6080;
    assert.equal(sortHand(game, 'number', { automatic: true }), false);
    container.seat.CanSortHandCard = () => false;
    self.sortCardBtn.visible = false;
    for (const mode of ['type', 'suit', 'number']) {
      assert.equal(sortHand(game, mode), false);
      bar.getChildByName(mode).event('click');
      assert.deepEqual(order(), [1, 2, 3]);
      assert.deepEqual(container.seat.HandCards.map(card => card.CardId), [1, 2, 3]);
    }
    container.seat.CanSortHandCard = () => true;
    bar.getChildByName('number').event('click');
    assert.deepEqual(order(), [2, 3, 1]);
    assert.match(bar.getChildByName('number').toolTip, /临时/);
    assert.match(bar.getChildByName('suit').toolTip, /已固定/);
    assert.equal(env.settings.get('lockedSort'), 'suit');
    assert.equal(sortHand(game, 'type', { automatic: true }), false);
  } finally { env.close(); }
});

test('type, suit and number sorting use native card objects and preserve selected state', () => {
  const env = setup();
  try {
    assert.equal(sortHand(env.game, 'suit'), true);
    assert.deepEqual(env.container.cardUis.map(ui => ui.Card.CardId), [2, 3, 1]);
    assert.deepEqual(env.container.seat.HandCards.map(card => card.CardId), [2, 3, 1]);
    assert.equal(env.container.cardUis.find(ui => ui.Card.CardId === 2).selected, true);
    assert.equal(sortHand(env.game, 'number'), true);
    assert.deepEqual(env.container.cardUis.map(ui => ui.Card.CardId), [2, 3, 1]);
    assert.equal(sortHand(env.game, 'type'), true);
    assert.deepEqual(env.container.cardUis.map(ui => ui.Card.CardName), ['杀', '闪', '桃']);
    assert.deepEqual(env.container.seat.HandCards.map(card => card.CardName), ['杀', '闪', '桃']);
    env.inhibited = true;
    const before = env.layouts;
    assert.equal(sortHand(env.game, 'number', { automatic: true }), false);
    assert.equal(env.layouts, before);
    env.self.sortCardBtn.enabled = false;
    assert.equal(sortHand(env.game, 'number'), false);
  } finally { env.close(); }
});

test('已见数更新只改变读数，当前牌名、旁边按钮、键盘焦点与滚动位置持续保留', () => {
  const env = setup(), timer = controlDeckTimer(env.window);
  try {
    env.activate();
    env.send('MsgGamePlayCardNtf', { CardList: [1, 2, 3] });
    const buttons = () => [...env.document.querySelectorAll('.sgs-card-cat-cell')];
    const before = buttons(), flash = before.find(n => n.dataset.cardCategory === 'name:闪');
    const scroller = flash.closest('.sgs-card-composition-scroll');
    flash.focus();
    scroller.scrollTop = 40;
    assert.equal(flash.lastChild.textContent, '1');
    env.send('PubGsCUseCard', { SeatID: 1, CardID: 2 });
    timer.flush();
    assert(before.every((n, i) => n.isConnected && n === buttons()[i]));
    assert.equal(flash.lastChild.textContent, '0');
    assert.equal(flash.getAttribute('aria-pressed'), 'false');
    assert.equal(env.document.activeElement, flash);
    assert.equal(scroller.scrollTop, 40);
    env.send('MsgGamePlayCardNtf', { CardList: [1, 2, 3] });
    timer.flush();
    assert(!flash.isConnected);
    assert.equal(buttons().find(n => n.dataset.cardCategory === 'name:闪').lastChild.textContent, '1');
  } finally { env.close(); }
});

test('deck statistics coalesce changes, reuse metadata and skip hidden unpinned views', async () => {
  const env = setup(), timer = controlDeckTimer(env.window);
  const container = env.document.querySelector('main');
  container.classList.add('plugin-body');
  container.hidden = true;
  const lookups = [];
  const getMeta = env.game.getCardMeta;
  env.game.getCardMeta = id => { lookups.push(id); return getMeta(id); };
  try {
    env.send('MsgGamePlayCardNtf', { CardList: [1, 2, 3] });
    env.activate();
    const summary = env.document.querySelector('.sgs-card-deck-summary');
    const play = id => env.send('PubGsCUseCard', { SeatID: 1, CardID: id });
    play(1);
    assert.equal(timer.count, 0);
    assert.deepEqual(lookups, []);

    container.hidden = false;
    await Promise.resolve();
    assert.match(summary.textContent, /已见 1 · 开局 3/);
    assert.deepEqual(lookups, [1, 2, 3]);
    play(2); play(3);
    assert.equal(timer.count, 1);
    assert.equal(env.state.cards[3].seen, true);
    assert.match(summary.textContent, /已见 1/);
    timer.flush();
    assert.match(summary.textContent, /已见 3/);
    assert.deepEqual(lookups, [1, 2, 3]);
    const firstCell = env.document.querySelector('.sgs-card-cat-cell');
    play(3); timer.flush();
    assert.equal(env.document.querySelector('.sgs-card-cat-cell'), firstCell);

    env.document.querySelector('.sgs-card-controls button:nth-child(2)').click();
    assert.equal(env.document.querySelector('.sgs-card-cat-cell').dataset.cardCategory, 'suit:1');
    assert.deepEqual(lookups, [1, 2, 3]);
    env.send('toolbox:gap', { reason: '测试消息缺口' });
    assert.equal(timer.count, 1);
    env.stop();
    assert.equal(timer.count, 0);
  } finally { env.close(); }
});

test('switching sort basis rebuilds flat draw order without losing selection or masks', () => {
  const env = setup(), drawOrder = [], calls = [];
  try {
    for (const ui of env.container.cardUis) {
      ui.enabled = ui.Card.CardId !== 3;
      ui.clear = full => {
        assert.equal(full, false);
        calls.push(['clear', ui.Card.CardId]);
        const index = drawOrder.indexOf(ui);
        if (index >= 0) drawOrder.splice(index, 1);
      };
      ui.Draw = target => {
        assert.equal(target, env.container);
        calls.push(['draw', ui.Card.CardId]);
        drawOrder.push(ui);
      };
      drawOrder.push(ui);
    }
    const nativeSort = env.container.SortNormalCards;
    env.container.SortNormalCards = function () {
      nativeSort.call(this);
      for (const ui of this.cardUis) { ui.clear(false); ui.Draw(this); }
    };
    for (const mode of ['type', 'suit', 'number', 'type', 'number', 'suit']) {
      calls.length = 0;
      assert.equal(sortHand(env.game, mode), true);
      assert.deepEqual(drawOrder.map(ui => ui.Card.CardId), env.container.cardUis.map(ui => ui.Card.CardId));
      assert.equal(calls.length, 6);
      assert.equal(drawOrder.find(ui => ui.Card.CardId === 2).selected, true);
      assert.equal(drawOrder.find(ui => ui.Card.CardId === 3).enabled, false);
    }
    calls.length = 0;
    assert.equal(sortHand(env.game, 'invalid'), false);
    assert.deepEqual(calls, []);
  } finally { env.close(); }
});

test('held shortcuts close on release/blur and do not intercept focused text input', () => {
  const env = setup();
  try {
    env.activate();
    env.send('decodeGameDealPileTopCardList', { IsResume: true, ProtoObj: { list_card_id: [5] } });
    const topButton = env.overlay.querySelector('.sgs-card-hud-actions button');
    assert.equal(topButton.textContent, '顶 1');
    topButton.dispatchEvent(new env.window.Event('pointerenter'));
    assert.equal(env.overlay.querySelector('.sgs-card-hud-list').hidden, false);
    env.overlay.querySelector('.sgs-card-hud').dispatchEvent(new env.window.Event('pointerleave'));
    assert.equal(env.overlay.querySelector('.sgs-card-hud-list').hidden, true);
    const key = (type, target, value) => { const event = new env.window.KeyboardEvent(type, { key: value, bubbles: true, cancelable: true, composed: true }); target.dispatchEvent(event); return event; };
    assert.equal(key('keydown', env.window, '1').defaultPrevented, true);
    assert.equal(env.overlay.querySelector('.sgs-card-hud-list').hidden, false);
    assert.ok(env.overlay.querySelector('.sgs-card-hud-list').textContent.includes('最顶在左'));
    key('keyup', env.window, '1'); assert.equal(env.overlay.querySelector('.sgs-card-hud-list').hidden, true);
    const input = env.document.querySelector('select[aria-label="按牌名筛选"]');
    assert.equal(key('keydown', input, '1').defaultPrevented, false);
    key('keydown', env.window, '3'); env.window.dispatchEvent(new env.window.Event('blur'));
    assert.equal(env.overlay.querySelector('.sgs-card-hud-list').hidden, true);
  } finally { env.close(); }
});

test('temporary HUD views stack without replacing a pin, its order or a previous held key', () => {
  const env = setup();
  try {
    env.activate();
    const [top, bottom, discard] = env.overlay.querySelectorAll('.sgs-card-hud-actions button');
    const list = env.overlay.querySelector('.sgs-card-hud-list');
    const caption = () => list.querySelector('.sgs-card-hud-caption').textContent;
    const keys = (type, key, code = '') => env.window.dispatchEvent(new env.window.KeyboardEvent(type, { key, code }));
    assert.deepEqual([top,bottom,discard].map(b => b.getAttribute('aria-keyshortcuts')), ['1','2','3']);
    assert.deepEqual([...list.querySelectorAll('[aria-label="弃牌排序"] button')].map(b => b.getAttribute('aria-keyshortcuts')), ['3','4','5','6']);
    top.click();
    keys('keydown', '4', 'Digit4');
    assert.equal(top.getAttribute('aria-pressed'), 'true');
    assert.equal(top.getAttribute('aria-expanded'), 'false');
    assert.equal(discard.getAttribute('aria-expanded'), 'true');
    assert.equal(caption(), '本回合弃牌 · 花色顺序');
    keys('keydown', '2');
    assert.equal(caption(), '牌堆底 · 最底在右');
    keys('keyup', '2');
    assert.equal(caption(), '本回合弃牌 · 花色顺序');
    keys('keyup', '$', 'Digit4'); // Shift was pressed after the digit.
    assert.equal(caption(), '牌堆顶 · 最顶在左');
    assert.equal(list.hidden, false);
    keys('keydown', '5');
    keys('keydown', '6');
    keys('keyup', '5');
    assert.equal(caption(), '本回合弃牌 · 点数顺序');
    keys('keyup', '6');
    assert.equal(caption(), '牌堆顶 · 最顶在左');
    assert.match(top.title, /已固定.*按住 1/);
    assert.match(discard.title, /按住 3.*4 花色.*5 类型.*6 点数/);
    discard.click();
    assert.equal(caption(), '本回合弃牌 · 新的在右');
    assert.equal(env.settings.get('discardMode'), undefined);
    keys('keydown', '1');
    bottom.click();
    keys('keyup', '1');
    assert.equal(caption(), '牌堆底 · 最底在右', 'a click replaces the previous pin even during preview');
    assert.equal(bottom.getAttribute('aria-pressed'), 'true');
  } finally { env.close(); }
});

test('HUD preview ignores composing and editing keys and releases on input focus, blur and a new game', () => {
  const env = setup();
  try {
    env.activate();
    const list = env.overlay.querySelector('.sgs-card-hud-list');
    const top = env.overlay.querySelector('.sgs-card-hud-actions button');
    const key = (extra = {}, target = env.window) => {
      const event = new env.window.KeyboardEvent('keydown', { key: '4', cancelable: true, bubbles: true, composed: true, ...extra });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    };
    for (const extra of [{ isComposing: true }, { repeat: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { metaKey: true }]) {
      assert.equal(key(extra), false);
    }
    const editor = env.document.createElement('div');
    editor.setAttribute('contenteditable', 'true');
    editor.append(env.document.createElement('span'));
    env.document.body.append(editor);
    assert.equal(key({}, editor.firstChild), false);
    const input = env.document.createElement('input');
    env.overlay.append(input);
    assert.equal(key({}, input), false);
    assert.equal(list.hidden, true);
    top.click();
    assert.equal(key(), true);
    input.focus();
    assert.equal(top.getAttribute('aria-expanded'), 'true');
    assert.equal(env.overlay.activeElement, input);
    input.blur();
    assert.equal(key(), true);
    env.window.dispatchEvent(new env.window.Event('blur'));
    assert.equal(top.getAttribute('aria-expanded'), 'true');
    assert.equal(key(), true);
    env.send('MsgGamePlayCardNtf', { CardList: [1,2,3,4,5] });
    assert.equal(list.hidden, true);
    assert.equal(top.getAttribute('aria-pressed'), 'false');
  } finally { env.close(); }
});

test('combined card filtering retains select focus/value during state refresh and puts pinned cards first', () => {
  const env = setup();
  try {
    env.activate();
    const query = env.document.querySelector('.sgs-card-query-section');
    query.open = true; query.dispatchEvent(new env.window.Event('toggle'));
    const input = env.document.querySelector('select[aria-label="按牌名筛选"]');
    assert.deepEqual([...input.options].slice(0, 3).map(option => option.textContent), ['全部牌名', '桃', '闪']);
    dispatchDeckEvent(env.document.querySelector('button[aria-label="查看类别 闪"]'), 'contextmenu', { button: 2 });
    assert.equal(input.options[1].textContent, '闪');
    input.value = '杀'; input.focus(); input.dispatchEvent(new env.window.Event('change', { bubbles: true }));
    const select = env.document.querySelector('select[aria-label="按花色筛选"]');
    select.value = '2'; select.dispatchEvent(new env.window.Event('change', { bubbles: true }));
    assert.ok(env.document.querySelector('.sgs-card-query').parentElement.textContent.includes('符合条件 1 张'));
    env.send('PubGsCUseCard', { SeatID: 0, CardID: 1, useType: 1 });
    assert.equal(input.value, '杀'); assert.equal(env.document.activeElement, input);
  } finally { env.close(); }
});

test('combined card query previews 30 matches and can find cards outside that preview', () => {
  const env = setup();
  try {
    const ids = Array.from({ length: 41 }, (_, i) => i + 1);
    const lastId = ids.at(-1);
    env.cardModels.push({ CardId: lastId, CardName: '无中生有', FlowerOnSeat: 1, CardNumber: 8 });
    env.send('MsgGamePlayCardNtf', { CardList: ids });
    env.settings.set('queryExpanded', true);
    env.activate();
    const query = env.document.querySelector('.sgs-card-query-section');
    const renderedIds = () => [...query.querySelectorAll('.sgs-card-mini')].map(card => Number(card.dataset.cardId));
    assert.deepEqual(renderedIds(), ids.slice(0, 30));
    assert.deepEqual([...query.querySelectorAll('.sgs-card-muted')].map(node => node.textContent), ['符合条件 41 张', '显示前 30 张']);

    const name = query.querySelector('[aria-label="按牌名筛选"]');
    name.value = '无中生有';
    name.dispatchEvent(new env.window.Event('change', { bubbles: true }));
    assert.deepEqual(renderedIds(), [lastId]);
    assert.equal(query.querySelector('.sgs-card-muted').textContent, '符合条件 1 张');
    assert.doesNotMatch(query.textContent, /显示前 30 张/);
  } finally { env.close(); }
});

test('query expansion persists across reloads while bottom settings always start closed', async () => {
  const env = setup();
  try {
    env.activate();
    const query = () => env.document.querySelector('.sgs-card-query-section');
    const settings = () => env.document.querySelector('.sgs-card-settings');
    assert.equal(query().open, false);
    assert.equal(query().querySelectorAll('.sgs-card-mini').length, 0, 'closed queries do not render results');
    assert.equal(settings().open, false);
    assert.equal(settings().parentElement.lastElementChild, settings());
    query().open = true; settings().open = true;
    await new Promise(resolve => env.window.setTimeout(resolve, 5));
    assert.equal(env.settings.get('queryExpanded'), true);
    env.stop(); env.activate();
    assert.equal(query().open, true);
    assert.equal(settings().open, false);
    const count = query().querySelector(':scope > p.sgs-card-muted');
    assert.equal(count.textContent, '符合条件 5 张');
    query().open = false;
    await new Promise(resolve => query().addEventListener('toggle', resolve, { once: true }));
    assert.equal(count.textContent, '');
    env.send('MsgGameTurnNtf', { SeatID: 1 });
    assert.equal(query().querySelectorAll('.sgs-card-mini').length, 0);
    env.stop(); env.activate();
    assert.equal(query().open, false);
    assert.equal(env.settings.get('queryExpanded'), false);
  } finally { env.close(); }
});

test('discard ordering remains available in the external list after panel deduplication', () => {
  const env = setup();
  try {
    env.activate();
    env.send('PubGsCMoveCard', { FromID: 0, FromZone: 5, ToID: 255, ToZone: 2, CardIDs: [1, 2, 3], CardCount: 3, MoveType: 2 });
    env.overlay.querySelectorAll('.sgs-card-hud-actions button')[2].click();
    const list = env.overlay.querySelector('.sgs-card-hud-list');
    assert.equal(list.querySelectorAll('[aria-label="弃牌排序"] button').length, 4);
    [...list.querySelectorAll('button')].find(button => button.textContent === '点数').click();
    assert.deepEqual([...list.querySelectorAll('.sgs-card-mini')].map(card => Number(card.dataset.cardId)), [2, 3, 1]);
    assert.equal(env.settings.get('discardMode'), 'number');
  } finally { env.close(); }
});

test('long HUD lists keep their scroll container and expand in batches without dropping cards', () => {
  const env = setup();
  try {
    const ids = Array.from({ length: 130 }, (_, i) => i + 1);
    env.send('MsgGamePlayCardNtf', { CardList: ids });
    env.activate();
    env.send('PubGsCMoveCard', { FromID: 0, FromZone: 5, ToID: 255, ToZone: 2, CardIDs: ids, CardCount: ids.length, MoveType: 2 });
    env.overlay.querySelectorAll('.sgs-card-hud-actions button')[2].click();
    const list = env.overlay.querySelector('.sgs-card-hud-list');
    const scroll = list.querySelector('.sgs-card-hud-scroll');
    const more = list.querySelector('.sgs-card-hud-more');
    const rendered = () => [...scroll.querySelectorAll('.sgs-card-mini')].map(card => Number(card.dataset.cardId));
    assert.deepEqual(rendered(), ids.slice(0, 60));
    const first = scroll.querySelector('.sgs-card-mini');
    env.send('MsgGameRoundNtf', { isPassed: true });
    assert.equal(scroll.querySelector('.sgs-card-mini'), first);
    more.click();
    assert.deepEqual(rendered(), ids.slice(0, 120));
    scroll.scrollTop = 310;
    env.window.dispatchEvent(new env.window.KeyboardEvent('keydown', { key: '2' }));
    assert.equal(scroll.scrollTop, 0);
    env.window.dispatchEvent(new env.window.KeyboardEvent('keyup', { key: '2' }));
    assert.deepEqual(rendered(), ids.slice(0, 120));
    assert.equal(scroll.scrollTop, 310);
    more.click();
    assert.deepEqual(rendered(), ids);
    assert.equal(more.hidden, true);
    assert.equal(list.querySelector('.sgs-card-hud-scroll'), scroll);
  } finally { env.close(); }
});

test('deduplicated panel keeps eligible inference but does not repeat confirmed hands', () => {
  const env = setup();
  try {
    env.send('MsgGamePlayCardNtf', { CardList: [1, 2, 3, 4, 5, 6] });
    env.send('toolbox:snapshot', { selfSeatId: 0, seats: [0, 1, 2, 3].map(seatId => ({ seatId, handCount: 0, dead: false })) });
    for (const [seat, ids, count] of [[0, [1], 1], [2, [2], 1], [3, [3], 1], [2, [], 1], [1, [], 2]]) {
      env.send('PubGsCMoveCard', { FromID: 255, FromZone: 1, FromPosition: POSITION.unknown, ToID: seat, ToZone: 5, ToPosition: POSITION.unknown, CardIDs: ids, CardCount: count, MoveType: 1 });
    }
    env.send('toolbox:snapshot', { seats: [{ seatId: 2, handCount: 2, knownHandCardIds: [2, 4] }] });
    env.activate();
    const section = [...env.document.querySelectorAll('main .sgs-card-section')].find(node => node.querySelector('h3').textContent === '手牌推断');
    assert.equal(section.hidden, false);
    assert.deepEqual([...section.querySelectorAll('.sgs-card-mini')].map(card => Number(card.dataset.cardId)), [5, 6]);
    const expansion = section.querySelector('details');
    assert.equal(expansion.querySelector('summary').textContent, '推断候选 2 张');
    const firstCard = section.querySelector('.sgs-card-mini');
    expansion.open = true;
    env.send('PubGsCUseCard', { SeatID: 3, CardID: 0 });
    assert.equal(section.querySelector('details'), expansion);
    assert.equal(section.querySelector('.sgs-card-mini'), firstCard);
    assert.equal(expansion.open, true);
    env.send('toolbox:snapshot', { seats: [{ seatId: 2, handCount: 3, knownHandCardIds: [2, 4] }] });
    assert.equal(section.hidden, true, 'new hidden teammate card disables inference');
  } finally { env.close(); }
});

test('only a possible single-rider scene checks for the native shop', () => {
  const env = setup();
  try {
    let checked = 0;
    const getClass = env.game.getClass;
    class RogueLike1v1GameShopWindow extends env.window.Laya.Sprite {}
    env.game.getClass = name => {
      if (name !== 'RogueLike1v1GameShopWindow') return getClass(name);
      checked++;
      return RogueLike1v1GameShopWindow;
    };
    env.settings.set('queryExpanded', true);
    env.activate();
    const hud = env.overlay.querySelector('.sgs-card-hud');
    const query = env.document.querySelector('.sgs-card-query-section');
    assert.equal(checked, 0);
    assert.equal(hud.hidden, false);
    assert.ok(query.querySelector('.sgs-card-mini'));
    const shop = new RogueLike1v1GameShopWindow();
    env.window.Laya.stage.addChild(shop);
    env.changeScene({ ...env.game.getScene(), SceneName: 'RogueLike1v1GameScene', ModeID: 44 });
    env.send('MsgGameTurnNtf', { SeatID: 1 });
    assert.equal(checked, 1, 'the HUD, hints and query share the shop check');
    assert.equal(hud.hidden, true);
    assert.equal(query.querySelector('.sgs-card-mini'), null);
    shop.visible = false;
    env.send('MsgGameTurnNtf', { SeatID: 0 });
    assert.equal(hud.hidden, false);
    assert.ok(query.querySelector('.sgs-card-mini'));
  } finally { env.close(); }
});

test('sort controls use the hand area above the left side and follow canvas scaling', () => {
  const env = setup();
  try {
    env.settings.set('sortOffset', { x: 700, y: 400 });
    env.activate();
    const bar = env.container.getChildByName('sgs-toolbox-hand-sort');
    assert.equal(env.overlay.querySelector('.sgs-card-sortbar'), null, 'no HTML control above the game canvas');
    assert.equal(bar.visible, true);
    assert.equal(bar.x, 233); assert.equal(bar.y, -22);
    assert.equal(bar.getChildByName('number')._children[0].fontSize, 12);
    assert.deepEqual(handSortAnchor(env.window, env.self), { x: 233, y: 458 });
    env.document.querySelector('canvas').getBoundingClientRect = () => ({ left: 30, top: 20, width: 800, height: 560 });
    const scaled = handSortAnchor(env.window, env.self);
    assert.equal(scaled.x, 216.4);
    assert.ok(Math.abs(scaled.y - 386.4) < .01);
    env.container.parent = null;
    assert.equal(handSortAnchor(env.window, env.self), null, 'never anchor a detached hand controller');
  } finally { env.close(); }
});

test('sort controls hide and restore a saved position when the viewport clips it', () => {
  const env = setup();
  try {
    const offset = { x: 200, y: 50 };
    env.settings.set('nativeSortOffset', offset);
    env.activate();
    const bar = env.container.getChildByName('sgs-toolbox-hand-sort');
    assert.deepEqual(bar._children.filter(child => ['spacing', 'type', 'suit', 'number', 'smart'].includes(child.name)).map(child => child.name), ['spacing', 'type', 'suit', 'number', 'smart']); assert.equal(bar.getChildByName('drag'), undefined);
    assert.equal(bar.visible, true);
    assert.equal(bar.x, 433); assert.equal(bar.y, 28);
    env.window.innerWidth = 340;
    env.window.innerHeight = 400;
    env.document.querySelector('canvas').getBoundingClientRect = () => ({ left: 30, top: -100, width: 800, height: 560 });
    env.send('MsgGameTurnNtf', { SeatID: 1 });
    assert.equal(bar.visible, false);
    assert.equal(env.self.sortCardBtn.alpha, 1);
    assert.deepEqual(env.settings.get('nativeSortOffset'), offset);
    env.window.innerWidth = 1000;
    env.window.innerHeight = 700;
    env.send('MsgGameTurnNtf', { SeatID: 0 });
    assert.equal(bar.visible, true);
    assert.equal(bar.x, 433); assert.equal(bar.y, 28);
  } finally { env.close(); }
});

test('the sort bar only consumes releases from its own press, including touch', () => {
  const env = setup();
  try {
    env.activate();
    const bar = env.container.getChildByName('sgs-toolbox-hand-sort');
    let stopped = 0;
    const event = { target: bar.getChildByName('number'), stopPropagation() { stopped++; },
      nativeEvent: { button: 0, clientX: 10, clientY: 20, timeStamp: 100 } };
    const touch = { ...event, touchId: 3,
      nativeEvent: { changedTouches: [{ identifier: 3, clientX: 10, clientY: 20 }], timeStamp: 100 } };
    env.container.dragCardUi = env.container.cardUis[0];
    bar.event('mouseup', event);
    bar.event('mouseup', touch);
    assert.equal(stopped, 0, 'the native hand must get its stage mouseup');
    env.container.dragCardUi = null;
    Object.assign(env.window.Laya.stage, { mouseX: 290, mouseY: 460 });
    bar.event('mousedown', event);
    bar.event('mouseup', touch);
    assert.equal(stopped, 1);
    bar.event('mouseup', event);
    assert.equal(stopped, 2);
  } finally { env.close(); }
});

test('a lost sort bar mouseup cannot pull the bar over the next card or save a hover position', () => {
  const env = setup();
  try {
    env.activate();
    const bar = env.container.getChildByName('sgs-toolbox-hand-sort'), stage = env.window.Laya.stage;
    const send = (type, x, y, buttons) => {
      Object.assign(stage, { mouseX: x, mouseY: y });
      (type === 'mousedown' ? bar : stage).event(type, { target: bar, nativeEvent: {
        type, isTrusted: true, button: 0, buttons, clientX: x, clientY: y, timeStamp: 100,
      } });
    };
    const position = () => [bar.x, bar.y];
    const original = position();
    send('mousedown', 250, 466, 1);
    send('mousemove', 340, 540, 0);
    assert.deepEqual(position(), original);
    assert.equal(env.settings.get('nativeSortOffset'), undefined);
    send('mousedown', 250, 466, 1);
    send('mousemove', 270, 476, 1);
    const held = position();
    assert.notDeepEqual(held, original);
    send('mousemove', 380, 580, 0);
    send('mouseup', 395, 580, 0);
    assert.deepEqual(position(), held);
    assert.deepEqual(env.settings.get('nativeSortOffset'), { x: 20, y: 10 });
    send('mousedown', 270, 476, 1);
    send('mouseup', 290, 486, 0);
    assert.deepEqual(env.settings.get('nativeSortOffset'), { x: 40, y: 20 });
  } finally { env.close(); }
});

test('Shanhe defers locked sorting and button replacement until the self general and avatar match', () => {
  const env = setup();
  try {
    env.game.getScene().SceneName = 'RogueLikeGameScene';
    env.self.seat.General = null;
    env.self.seatAvatar = { generalCard: {} };
    env.settings.set('lockedSort', 'number');
    const order = () => env.container.cardUis.map(ui => ui.Card.CardId);
    env.activate();
    assert.deepEqual(order(), [1, 2, 3]);
    assert.equal(env.self.sortCardBtn.alpha, 1);
    assert.equal(env.SelectCardWindow.prototype.createCardUis, env.originalSelection);
    env.self.seat.General = {};
    env.send('MsgGameTurnNtf', { SeatID: 0 });
    assert.deepEqual(order(), [1, 2, 3]);
    env.self.seatAvatar.generalCard = env.self.seat.General;
    env.send('MsgGameTurnNtf', { SeatID: 1 });
    assert.deepEqual(order(), [2, 3, 1]);
    assert.equal(env.self.sortCardBtn.alpha, 0);
  } finally { env.close(); }
});

test('locked sorting defers redraw while a native card press is pending, then retries once', () => {
  const env = setup();
  try {
    env.settings.set('lockedSort', 'number');
    env.container.dragCardUi = env.container.cardUis[0];
    const order = () => env.container.cardUis.map(ui => ui.Card.CardId);
    env.activate();
    assert.deepEqual(order(), [1, 2, 3]);
    env.container.dragCardUi = null;
    env.send('MsgGameTurnNtf', { SeatID: 1 });
    assert.deepEqual(order(), [2, 3, 1]);
    const layouts = env.layouts;
    env.send('MsgGameTurnNtf', { SeatID: 0 });
    assert.equal(env.layouts, layouts);
  } finally { env.close(); }
});

test('switching sort enhancement off restores native button and selection method', () => {
  const env = setup();
  try {
    env.activate();
    assert.equal(env.self.sortCardBtn.alpha, 0); assert.equal(env.self.sortCardBtn.mouseEnabled, false);
    assert.notEqual(env.SelectCardWindow.prototype.createCardUis, env.originalSelection);
    const checkbox = env.document.querySelector('[data-setting="handSort"]');
    checkbox.checked = false; checkbox.dispatchEvent(new env.window.Event('change', { bubbles: true }));
    assert.equal(env.self.sortCardBtn.alpha, 1); assert.equal(env.self.sortCardBtn.mouseEnabled, true);
    assert.equal(env.SelectCardWindow.prototype.createCardUis, env.originalSelection);
    assert.notEqual(env.container.getChildByName('sgs-toolbox-hand-sort')?.visible, true);
  } finally { env.close(); }
});

test('missing native rendering classes keep the original sort button usable', () => {
  const env = setup();
  try {
    delete env.window.Laya.Sprite;
    env.activate();
    assert.equal(env.self.sortCardBtn.alpha, 1);
    assert.equal(env.self.sortCardBtn.mouseEnabled, true);
    assert.equal(env.container.getChildByName('sgs-toolbox-hand-sort'), undefined);
    assert.equal(env.overlay.querySelector('.sgs-card-sortbar'), null);
  } finally { env.close(); }
});

test('locking sort persists; card selection dialog follows current own hand order', () => {
  const env = setup();
  try {
    env.activate();
    env.container.getChildByName('sgs-toolbox-hand-sort').getChildByName('number').event('doubleclick');
    assert.equal(env.settings.get('lockedSort'), 'number');
    const dialog = new env.SelectCardWindow();
    const output = dialog.createCardUis(env.cardModels.slice());
    assert.deepEqual(output.map(card => card.CardId), [2, 3, 1]);
    assert.deepEqual(env.cardModels.map(card => card.CardId), [1, 2, 3]);
  } finally { env.close(); }
});

test('ten reload cycles retain card observations and remove all owned controls/listeners', () => {
  const env = setup();
  try {
    const state = JSON.stringify(env.state);
    for (let i = 0; i < 10; i++) {
      env.activate();
      assert.equal(env.document.querySelectorAll('[data-sgs-cards-overlay]').length, 1);
      assert.equal(env.listeners, 1); assert.equal(env.panelCount, 1);
      assert.equal(env.container._children.filter(c=>c.name==='sgs-toolbox-hand-sort').length, 1);
      env.stop();
      assert.equal(env.document.querySelectorAll('[data-sgs-cards-overlay]').length, 0);
      assert.equal(env.document.querySelector('main').children.length, 0);
      assert.equal(env.listeners, 0); assert.equal(env.panelCount, 0);
      assert.equal(env.container.getChildByName('sgs-toolbox-hand-sort'), undefined);
      assert.equal(env.self.sortCardBtn.alpha, 1); assert.equal(env.self.sortCardBtn.mouseEnabled, true);
      assert.equal(env.SelectCardWindow.prototype.createCardUis, env.originalSelection);
    }
    assert.equal(JSON.stringify(env.state), state);
  } finally { env.close(); }
});

test('settings and overlays tolerate missing native scene and unknown card definitions', () => {
  const env = setup();
  try {
    env.game.getScene = () => null; env.game.getSelfSeatUI = () => null; env.game.getSeatUIs = () => [];
    env.game.getClass = () => null; env.game.getCardMeta = () => { throw new Error('not ready'); };
    env.activate();
    const query = env.document.querySelector('.sgs-card-query-section');
    query.open = true; query.dispatchEvent(new env.window.Event('toggle'));
    assert.equal(env.overlay.querySelector('.sgs-card-hud').hidden, true);
    assert.notEqual(env.container.getChildByName('sgs-toolbox-hand-sort')?.visible, true);
    const unknown = env.document.querySelector('main .sgs-card-mini[data-card-id="1"]');
    assert.ok(unknown.title.startsWith('卡牌 1 '));
    assert.equal(unknown.querySelector('.sgs-card-name').textContent, '未知');
  } finally { env.close(); }
});

test('returning to hall hides gameplay overlays and restores native changes', () => {
  const env = setup();
  try {
    env.activate();
    assert.equal(env.overlay.querySelector('.sgs-card-hud').hidden, false);
    env.send('toolbox:snapshot', { inGame: false, sceneName: 'HallScene' });
    assert.equal(env.overlay.querySelector('.sgs-card-hud').hidden, true);
    assert.notEqual(env.container.getChildByName('sgs-toolbox-hand-sort')?.visible, true);
    assert.equal(env.overlay.querySelectorAll('.sgs-card-seat-reveal').length, 0);
    assert.equal(env.self.sortCardBtn.alpha, 1);
    assert.equal(env.SelectCardWindow.prototype.createCardUis, env.originalSelection);
    const root = env.document.querySelector('main .sgs-cards');
    const visibleSections = () => [...root.children].filter(node => node.tagName !== 'STYLE' && !node.hidden);
    assert.deepEqual(visibleSections().map(node => node.classList[0]), ['sgs-card-settings']);
    const checkbox = root.querySelector('[data-setting="fourColors"]');
    checkbox.checked = true; checkbox.dispatchEvent(new env.window.Event('change'));
    assert.equal(env.settings.get('fourColors'), true, 'settings remain usable in the hall');
    env.send('toolbox:gap', { reason: '缺少开局记录' });
    assert.equal(root.querySelector('.sgs-card-slash').hidden, true);
    assert.deepEqual(visibleSections().map(node => node.classList[0]), ['sgs-card-settings']);
    env.send('MsgGamePlayCardNtf', { CardList: [1, 2, 3] });
    assert.equal(root.querySelector('.sgs-card-slash').hidden, false);
    assert.equal(root.querySelector('.sgs-card-query-section').hidden, false);
    assert.equal(root.querySelector('.sgs-card-composition').closest('section').hidden, false);
  } finally { env.close(); }
});

test('initial hall with missing records only renders settings and does not read card metadata', () => {
  const env = setup();
  try {
    env.send('ClientLeavetableRep');
    env.settings.set('queryExpanded', true);
    let reads = 0;
    env.game.getCardMeta = () => { reads++; throw new Error('no game'); };
    env.activate();
    const root = env.document.querySelector('main .sgs-cards');
    assert.deepEqual([...root.children].filter(node => node.tagName !== 'STYLE' && !node.hidden).map(node => node.classList[0]), ['sgs-card-settings']);
    const query = root.querySelector('.sgs-card-query-section');
    query.dispatchEvent(new env.window.Event('toggle'));
    assert.equal(query.open, true, 'hall visibility does not overwrite saved query preference');
    assert.equal(root.querySelectorAll('.sgs-card-mini').length, 0);
    assert.equal(reads, 0);
    assert.equal(root.querySelector('.sgs-card-settings').open, false);
  } finally { env.close(); }
});

test('observed random theft paints possible cards and public play resolves ownership', () => {
  const env = setup();
  try {
    env.send('toolbox:snapshot', { selfSeatId: 0, seats: [{seatId: 1, knownHandCardIds: [4,5], handCount: 2}, {seatId: 2, handCount: 0}] });
    env.send('PubGsCMoveCard', {FromID:1, FromZone:5, ToID:2, ToZone:5, CardIDs:[], CardCount:1, MoveType:1});
    env.activate();
    assert.equal(env.overlay.querySelectorAll('[data-seat-id="1"] .is-possible').length,2);
    assert.match(env.overlay.querySelector('[data-seat-id="1"]').getAttribute('aria-label'), /确定有 0 张，可能有 2 张/);
    assert.match(env.overlay.querySelector('.is-possible').textContent,/可能/);
    env.send('PubGsCMoveCard', {FromID:2, FromZone:5, ToID:255, ToZone:2, CardIDs:[4], CardCount:1, MoveType:2});
    assert.equal(env.overlay.querySelector('[data-seat-id="1"] [data-card-id="4"]'),null);
    env.send('PubGsCMoveCard', {FromID:1, FromZone:5, ToID:1, ToZone:5, CardIDs:[5], CardCount:1, MoveType:1});
    assert.equal(env.overlay.querySelector('[data-seat-id="1"] [data-card-id="5"]').classList.contains('is-possible'),false);
  } finally {env.close();}
});


test('reveal occlusion accepts only attached visible card windows and ignores hidden child bounds', () => {
  const env = setup();
  try {
    const stage = env.window.Laya.stage;
    const layer = { layerOrder: 4, parent: stage, _children: [] };
    stage._children.push(layer);
    class CardWindow {}
    const panel = Object.assign(new CardWindow(), { parent: layer, width: 80, height: 60,
      getSelfBounds() { throw new Error('aggregate child bounds must not be used'); },
      localToGlobal(p) { return { x: p.x + 200, y: p.y + 100 }; } });
    const game = { getClass: name => name === 'CheckSeatCardWindow' ? CardWindow : null };
    layer._children.push({ ...panel, width: 1000, height: 700 });
    assert.equal(revealWindowClip(env.window, game), '', 'unrelated windows never occlude');
    layer._children.push(panel);
    const clip = revealWindowClip(env.window, game);
    assert.ok(clip.includes('280') && clip.includes('160'), 'use the card window dimensions');
    for (const [key, value] of [['visible', false], ['_visible', false], ['alpha', 0], ['scaleX', 0], ['destroyed', true], ['parent', null]]) {
      const old = panel[key]; panel[key] = value;
      assert.equal(revealWindowClip(env.window, game), '', key);
      panel[key] = old;
    }
    layer.alpha = 0;
    assert.equal(revealWindowClip(env.window, game), '', 'invisible ancestor');
    layer.alpha = 1;
    assert.equal(revealWindowClip(env.window, { getClass: () => null }), '', 'unknown classes never widen occlusion');
  } finally { env.close(); }
});
