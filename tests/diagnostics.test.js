import test from 'node:test';
import assert from 'node:assert/strict';
import { createCardDiagnostics } from '../src/core/diagnostics.js';
import { createSelectionDiagnostics, selectionAssistState } from '../src/core/selection-diagnostics.js';
import { SessionJournal, installMessageBridge } from '../src/core/session.js';
import { createShanheDiagnostics } from '../src/core/shanhe-diagnostics.js';
import { ResourceScope } from '../src/core/resources.js';

test('Shanhe diagnostics distinguish thrown native dispatch from missing generals without saving raw data', async t => {
  const scope = new ResourceScope(), journal = new SessionJournal();
  t.after(() => scope.dispose());
  const failure = new Error('private-error'), self = { seat: { Index: 0, General: null }, seatAvatar: {},
    cardContainer: { cardUis: Array.from({ length: 14 }, () => ({ Gray: true, Activated: false })) } };
  let hidden = 0;
  const other = { seat: { Index: 1, get HandCards() { hidden++; return []; } } };
  let scene = { SceneName: 'RogueLikeGameScene', gameManager: {}, SelfSeatUi: self, seatUIs: [self, other] };
  const shanheDiagnostics = createShanheDiagnostics({ getRenderedScene: () => scene }, { current: { url: 'private-url' } });
  const proxy = { event(name) { if (name === 'SmsgGameSetCharacter') throw failure; return 42; } };
  const bridge = installMessageBridge({ console: { log() {} } }, journal, scope, undefined,
    { getTargets: () => [{ name: 'ServerProxy', target: proxy }], shanheDiagnostics });
  const diagnostics = createCardDiagnostics({ journal, scope });
  assert.throws(() => proxy.event('SmsgGameSetCharacter', { token: 'private-token' }), error => error === failure);
  assert.equal(proxy.event('MsgGamePlayCardNtf', { CardList: [123] }), 42);
  assert.equal(proxy.event('GsCUpdateHpNtf', {}), 42);
  await bridge.flush();
  const report = diagnostics.snapshot({ shanhe: shanheDiagnostics.snapshot() });
  assert.doesNotMatch(JSON.stringify(report), /private-/);
  assert.deepEqual(report.shanhe.dispatch.SmsgGameSetCharacter, { returned: 0, threw: 1 });
  assert.deepEqual(report.shanhe.dispatch.GsCUpdateHpNtf, { returned: 1, threw: 0 });
  assert.equal(report.shanhe.selfPending, true);
  assert.deepEqual(report.shanhe.hand, { rendered: 14, gray: 14, active: 0 });
  assert.equal(hidden, 0);
  self.seatAvatar.generalCard = self.seat.General = {};
  assert.equal(shanheDiagnostics.snapshot().selfPending, false);
  scene = { ...scene, gameManager: {} };
  assert.deepEqual(shanheDiagnostics.snapshot().dispatch, {});
  scene = { SceneName: 'GameScene' };
  assert.equal(shanheDiagnostics.snapshot(), undefined);
});

test('diagnostics retain only projected card fields without invoking unknown or account getters', () => {
  const diagnostic = createCardDiagnostics({ version: '0.1.6', now: () => 12 });
  let reads = 0;
  const payload = { CardIDs: [1, { cardID: 2, userID: 99 }], SeatID: 3, CardCount: 2, userID: 123, nickname: 'do-not-save', token: 'secret' };
  Object.defineProperty(payload, 'Profile', { get() { reads++; throw new Error('must never read'); } });
  Object.defineProperty(payload, 'FromID', { get() { reads++; throw new Error('native getter must not be inspected by diagnostics'); } });
  diagnostic.record({ type: 'PubGsCMoveCard', seq: 1, sessionId: 1, at: 10, payload });
  const report = diagnostic.snapshot({ bridge: { received: 5, pending: 0, userID: 123, errors: ['secret'], targets: ['ServerProxy', 'account'], lastType: 'ClientLoginRep' } });
  assert.equal(reads, 0);
  assert.deepEqual(report.events[0].payload, { CardIDs: [1, { cardID: 2 }], CardCount: 2, SeatID: 3 });
  assert.ok(report.events[0].missingFields.includes('FromID'));
  assert.deepEqual(report.bridge, { received: 5, pending: 0, targets: ['ServerProxy'] });
  assert.doesNotMatch(JSON.stringify(report), /secret|do-not-save|userID|nickname|token/);
  payload.CardIDs[0] = 100; report.events[0].payload.CardIDs[0] = 999;
  assert.equal(diagnostic.snapshot().events[0].payload.CardIDs[0], 1);
});

test('unknown message observation stores only valid bounded names and fixed source labels', () => {
  const diagnostic = createCardDiagnostics({ maxTypes: 2 });
  diagnostic.observeType('PubGsCShowCard', 'native:ServerProxy', false);
  diagnostic.observeType('PubGsCShowCard', 'native:ServerProxy', true);
  diagnostic.observeType('MsgSecretNtf', 'untrusted source with account', false);
  diagnostic.observeType('ClientOtherNtf', 'console', false);
  diagnostic.observeType('ClientLoginRep', 'console', true);
  diagnostic.observeType("Client'name'bad", 'console', false);
  diagnostic.observeType('Msg' + 'A'.repeat(100), 'console', false);
  const report = diagnostic.snapshot();
  assert.equal(report.observedTypes.length, 2); assert.equal(report.omittedTypeObservations, 1);
  assert.deepEqual(report.observedTypes[0], { type: 'PubGsCShowCard', supported: true, count: 2, sources: { 'native:ServerProxy': 2 } });
  assert.deepEqual(report.observedTypes[1].sources, { unknown: 1 });
  assert.equal(report.events.length, 0);
});

test('ring buffer and list limits preserve counts and disclose truncation', () => {
  const diagnostic = createCardDiagnostics({ maxEvents: 2 });
  for (let i = 1; i <= 3; i++) diagnostic.record({ type: 'PubGsCUseCard', seq: i, sessionId: 1, payload: { SeatID: 1, CardID: i } });
  let report = diagnostic.snapshot();
  assert.deepEqual(report.events.map(e => e.seq), [2, 3]); assert.equal(report.omittedEvents, 1); assert.equal(report.recordedTypes.PubGsCUseCard, 3);
  diagnostic.record({ type: 'MsgGamePlayCardNtf', seq: 4, sessionId: 2, payload: { CardList: Array.from({ length: 500 }, (_, i) => i + 1) } });
  report = diagnostic.snapshot();
  assert.equal(report.events.length, 1); assert.equal(report.omittedEvents, 0);
  assert.equal(report.events[0].payload.CardList.length, 256);
  assert.deepEqual(report.events[0].truncated.CardList, { originalLength: 500, retainedLength: 256 });
});

test('new journal session removes previous cards and login never records account payload', t => {
  // Keep numeric privacy sentinels from accidentally matching wall-clock timestamps.
  t.mock.method(Date, 'now', () => 12);
  const journal = new SessionJournal(), scope = new ResourceScope();
  const diagnostic = createCardDiagnostics({ journal, scope });
  journal.push('PubGsCMoveCard', { CardIDs: [999], FromID: 1, ToID: 2 });
  journal.push('ClientLoginRep', { userID: 876, nickname: 'private' });
  assert.equal(diagnostic.snapshot().events.length, 1);
  journal.push('MsgGamePlayCardNtf', { CardList: [1, 2] });
  const report = diagnostic.snapshot();
  assert.equal(report.events.length, 1); assert.equal(report.events[0].type, 'MsgGamePlayCardNtf');
  assert.doesNotMatch(diagnostic.serialize(), /999|876|private/);
  scope.dispose(); journal.push('PubGsCUseCard', { SeatID: 1, CardID: 3 });
  assert.equal(diagnostic.snapshot().events.length, 1);
});

test('gap reporting does not retain arbitrary reason strings; clearing removes all retained data', () => {
  const diagnostic = createCardDiagnostics();
  diagnostic.record({ type: 'toolbox:gap', seq: 2, sessionId: 1, payload: { reason: 'account-secret' } });
  diagnostic.observeType('PubGsCMoveCard', 'console', true);
  assert.deepEqual(diagnostic.snapshot().events, [{ type: 'toolbox:gap', seq: 2, gap: true }]);
  diagnostic.clear(); assert.equal(diagnostic.snapshot().events.length, 0); assert.equal(diagnostic.snapshot().observedTypes.length, 0);
});

function selectionFixture(platform) {
  const canvas = { getBoundingClientRect: () => ({ left: 50, top: 25, width: 200, height: 100 }) };
  const window = { Laya: { stage: { width: 400, height: 200 }, Render: { canvas: { source: canvas } } } };
  const journal = new SessionJournal(), timers = [];
  let onPointerUp, cleanup;
  const scope = {
    add(fn) { cleanup = fn; },
    listen(target, type, listener, options) {
      assert.equal(target, window);
      assert.equal(type, 'pointerup');
      assert.deepEqual(options, { capture: true, passive: true });
      onPointerUp = listener;
    },
    timeout(fn) { timers.push(fn); },
  };
  const render = { localToGlobal: point => point };
  const model = { CardId: 31, FirstIndexSkillID: 6006, FirstSkillId: 15, Selected: false, privateField: 'private' };
  const ui = { Card: model, Activated: true, width: 90, height: 120, render, renderX: 30, renderY: 100 };
  const sort = { width: 100, height: 22, visible: false,
    localToGlobal: point => ({ x: point.x + 30, y: point.y + 100 }) };
  const selector = { SelectCountMin: 1, SelectCountMax: 3, SelectedCount: 0 };
  const hand = { cardUis: [ui], areChoosingCard: true, getChildByName: () => sort,
    SelectContext: { Skill: { ID: 3994 }, CardSelector: selector } };
  const ok = { name: 'btnOK', _enabled: false };
  const self = { seat: { IsSelf: true }, cardContainer: hand, buttonBar: { btns: [ok] } };
  const scene = { SelfSeatUi: self, seatContainer: {} };
  const game = { getScene: () => scene, getSelfSeatUI: () => self, isReplay: () => Boolean(scene.replay) };
  window.self = window;
  window.top = { get location() { throw new Error('cross-origin'); } };
  const selection = createSelectionDiagnostics({ window, game, journal, scope, platform, now: () => 7 });
  const click = (options = {}) => onPointerUp({ isTrusted: true, button: 0, clientX: 80, clientY: 80, target: canvas, ...options });
  const flush = () => { for (const fn of timers.splice(0)) fn(); };
  return { journal, model, selector, sort, ok, scene, hand, selection, click, flush, window, cleanup };
}

test('hand signals distinguish cancellation, changed selectors and missing clicks without retaining listeners', () => {
  const f = selectionFixture(), ui = f.hand.cardUis[0], watchers = new Map();
  const dispatch = {
    on(type, owner, fn) { watchers.set(type, { owner, fn }); },
    off(type, owner, fn) {
      if (watchers.get(type)?.owner === owner && watchers.get(type)?.fn === fn) watchers.delete(type);
    },
  };
  Object.assign(ui, dispatch, { isFlat:true, Selected:false, bmpFace:{...dispatch} });
  Object.assign(f.hand, dispatch);
  f.hand.SelectContext.Purpose = 'general';
  f.selector.SelectedCards = [];
  const change = value => {
    ui.Selected = f.model.Selected = value;
    f.selector.SelectedCount = Number(value);
    f.selector.SelectedCards = value ? [f.model] : [];
    watchers.get('SELECTED_CHANGED').fn({ CardUi:ui, private:'secret' });
  };
  function ClearCards() { change(false); }
  f.click();
  change(true);
  watchers.get('CARD_CLICK').fn({});
  watchers.get('click').fn({});
  ClearCards();
  f.click();
  const [first, second] = f.selection().inputs;
  assert.deepEqual(first.signals.map(x => [x.event, x.count]), [['change',1],['cardClick',1],['faceClick',1],['change',0]]);
  assert.deepEqual(first.signals[3].paths, ['ClearCards']);
  assert.equal(first.beforeNextRelease, true);
  assert.deepEqual(first.handAfter, { size:1, purpose:'general', models:[], faces:[], selector:[] });
  f.hand.SelectContext.CardSelector = { SelectedCount:1, SelectedCards:[f.model] };
  ui.Selected = true;
  f.flush();
  assert.equal(second.contextChanged, false);
  assert.equal(second.selectorChanged, true);
  assert.deepEqual(second.handAfter, { size:1, purpose:'general', models:[], faces:[31], selector:[31] });
  assert.deepEqual(second.signals, []);
  assert.equal(watchers.size, 0);
  f.click();
  for (let i=0; i<64; i++) watchers.get('click').fn({});
  assert.equal(f.selection().inputs[2].signals.length, 12);
  assert.doesNotMatch(JSON.stringify(f.selection()), /private|secret|diagnostics.test|stack|clientX|file:|https?:/i);
  f.journal.push('MsgGamePlayCardNtf', {CardList:[1,2]});
  assert.deepEqual(f.selection().inputs, []);
  assert.equal(watchers.size, 0);
  f.click();
  assert.equal(watchers.size, 3);
  f.cleanup();
  assert.equal(watchers.size, 0);
});

test('Yanru diagnostics identify an evicted previous pick even when the count stays at one', () => {
  const f = selectionFixture(), clicked = f.hand.cardUis[0];
  const previous = { CardId:91, Selected:true };
  let onChange;
  previous.on = (type, owner, fn) => { if (type === 'SELECTED_CHANGED') onChange = fn; };
  previous.off = (type, owner, fn) => { if (fn === onChange) onChange = null; };
  const priorFace = { ...clicked, Card:previous, Selected:true, renderX:200 };
  f.hand.cardUis.push(priorFace);
  f.hand.SelectContext.Skill = { ID:3328 };
  f.hand.SelectContext.Purpose = 'general';
  f.model.CardId = 53;
  Object.assign(f.selector, { SelectCountMin:2, SelectCountMax:4, SelectedCount:1, SelectedCards:[previous] });
  f.click();
  function PopFirstCard() {
    previous.Selected = priorFace.Selected = false;
    onChange();
  }
  clicked.Selected = f.model.Selected = true;
  f.selector.SelectedCards = [f.model];
  PopFirstCard();
  f.flush();
  const [entry] = f.selection().inputs;
  assert.deepEqual(entry.cards.map(card => card.id), [53]);
  assert.deepEqual([entry.before.selected, entry.after.selected], [1,1]);
  assert.deepEqual([entry.handBefore.selector, entry.handAfter.selector], [[91],[53]]);
  assert.deepEqual(entry.signals.map(s => [s.event, s.id, s.paths]), [['model',91,['PopFirstCard']]]);
  assert.equal(onChange, null);
});

test('hand diagnostics only expose active assist flags and remembered skill IDs available on this seat', () => {
  const slot = { active:true, module:{manifest:{version:'0.2.78', name:'private'}} };
  const manager = { slots:new Map([['play-assist',slot]]) };
  const settings = { namespace:() => ({ get:(key, fallback) =>
    ({ rememberedSkillIds:[97,62,42,'secret'], autoConfirm:true, skipTao:'secret' })[key] ?? fallback }) };
  const self = { skillItems:[97,62,33].map(SkillId => ({ activated:SkillId !== 62, Skill:{SkillId,Name:'private'} })) };
  assert.deepEqual(selectionAssistState(manager, settings, self), { active:true, version:'0.2.78', skillLock:true,
    autoConfirm:true, skipTao:false, rapid:false, availableRemembered:[97] });
  slot.active = false;
  assert.deepEqual(selectionAssistState(manager, settings, self), {active:false});
});

test('selection diagnostics capture native limits and card state on each side of a pointer release', () => {
  const f = selectionFixture();
  f.click();
  f.model.Selected = true;
  f.selector.SelectedCount = 1;
  f.ok._enabled = true;
  f.flush();

  const diagnostic = createCardDiagnostics({ journal: f.journal });
  const report = diagnostic.snapshot({ selection: f.selection() });
  const [input] = report.selection.inputs;
  assert.equal(report.selection.platform, 'microclient');
  assert.deepEqual(input.before, { choosing: true, skillId: 3994, min: 1, max: 3, selected: 0, canConfirm: false });
  assert.deepEqual(input.after, { ...input.before, selected: 1, canConfirm: true });
  assert.equal(input.onCanvas, true);
  assert.equal(input.contextChanged, false);
  assert.deepEqual(input.cards, [{ zone: 'hand', id: 31, baseSkillId: 6006, skillId: 15,
    before: { active: true, selected: false }, after: { active: true, selected: true } }]);
  assert.doesNotMatch(JSON.stringify(report), /private/);

  f.sort.visible = true;
  f.click({ target: { secret: 'overlay' } });
  f.flush();
  const [blocked] = f.selection().inputs.slice(-1);
  assert.equal(blocked.onCanvas, false);
  assert.equal(blocked.overSortControls, true);
  assert.deepEqual(blocked.before, blocked.after);
  assert.doesNotMatch(JSON.stringify(blocked), /secret|overlay/);
});

test('browser selection diagnostics distinguish embedded games without reading the parent', () => {
  const f = selectionFixture('browser');
  f.window.parent = { get location() { throw new Error('cross-origin'); } };
  f.click();
  f.flush();
  const report = f.selection();
  assert.equal(report.platform, 'browser');
  assert.equal(report.embedded, true);
  assert.equal(report.nested, true);
  f.window.parent = f.window.top;
  assert.equal(f.selection().nested, false);
  assert.equal(report.inputs[0].before.max, 3);
  assert.doesNotMatch(JSON.stringify(report), /clientX|clientY|location|private|https?:/);
});

test('a missed second target and a covered confirm record only projected local input state', () => {
  const f = selectionFixture('browser'), self = f.scene.SelfSeatUi;
  const model = { Index: 5, IsFull: true, Selected: false, NickName: 'private nickname' };
  const avatar = { scrollRect: { x: 36, y: 10, width: 72, height: 90 },
    localToGlobal: p => ({ x: p.x + 190, y: p.y + 10 }) };
  const ui = { Seat: model, Activated: true, seatAvatar: avatar };
  const targets = { SelectCountMin: 2, SelectCountMax: 2, Skill: { SkillId: 3413 },
    TargetSelector: { SelectedSeatCount: 1, SelectComplete: false } };
  const layer = f.scene.seatContainer = { selectStarted: true, SelectContext: targets, seatUIs: [ui] };
  self.selectSeatContext = targets;
  const point = { clientX: 186, clientY: 54 };
  f.click({ ...point, pointerType: 'mouse', target: {}, composedPath: () => [
    { classList: { contains: value => value === 'sgs-card-seat-reveal' } }] });
  f.flush();
  const [miss] = f.selection().inputs;
  assert.equal(miss.pointerType, 'mouse');
  assert.equal(miss.onCanvas, false);
  assert.equal(miss.overSeatReveal, true);
  assert.equal(miss.before.targetSkillId, 3413);
  assert.equal(miss.before.targetMin, 2);
  assert.equal(miss.before.targetMax, 2);
  assert.equal(miss.after.targets, 1);
  assert.equal(miss.after.targetsComplete, false);
  assert.deepEqual(miss.cards, []);
  assert.deepEqual(miss.seats, [{ id: 5, before: { active: true, selected: false }, after: { active: true, selected: false } }]);
  f.click({ ...point, pointerType: 'touch' });
  model.Selected = true;
  Object.assign(targets.TargetSelector, { SelectedSeatCount: 2, SelectComplete: true });
  f.ok._enabled = true;
  f.flush();
  const hit = f.selection().inputs[1];
  assert.equal(hit.seats[0].after.selected, true);
  assert.equal(hit.after.targets, 2);
  assert.equal(hit.after.targetsComplete, true);
  assert.equal(hit.after.canConfirm, true);
  Object.assign(f.ok, { render: { localToGlobal: p => p }, renderX: 10, renderY: 10, renderWidth: 90, renderHeight: 42 });
  self.selectSeatContext = { ...targets };
  f.click({ clientX: 65, clientY: 35, pointerType: 'arbitrary private value' });
  self.selectSeatContext = layer.SelectContext = null;
  f.flush();
  const confirm = f.selection().inputs[2];
  assert.equal(confirm.overConfirm, true);
  assert.equal(confirm.before.targetContextMismatch, true);
  assert.equal(confirm.targetContextChanged, true);
  assert.doesNotMatch(JSON.stringify(f.selection()), /private|nickname|client[XY]|location|https?:/i);
});

test('target diagnostics skip inactive selectors, hidden portraits and recycled seats', () => {
  const f = selectionFixture();
  const avatar = { width: 100, height: 80, localToGlobal: p => ({ x: p.x + 200, y: p.y + 10 }) };
  const ui = { seat: { Index: 7 }, seatAvatar: avatar };
  const layer = f.scene.seatContainer = { seatUIs: [ui] };
  const point = { clientX: 178, clientY: 40 };
  f.click(point);
  layer.selectContext = { TargetSelector: { SelectedSeatCount: 1 } };
  layer.selectStarted = false;
  f.click(point);
  layer.selectStarted = true;
  avatar.parent = null;
  f.click(point);
  avatar.parent = {};
  ui.seat.IsFull = false;
  f.click(point);
  assert.equal(f.selection().inputs.length, 0);
  ui.seat.IsFull = true;
  f.click(point);
  ui.seat = { Index: 2, Selected: true };
  f.flush();
  const [entry] = f.selection().inputs;
  assert.equal(entry.seats[0].id, 7);
  assert.equal(entry.seats[0].after, undefined);
});

test('gray-card diagnostics separate the mask, the hand model, native restrictions and competing tables', () => {
  const f = selectionFixture(), ui = f.hand.cardUis[0], self = f.scene.SelfSeatUi;
  const other = {private:'secret'};
  const binding = name => {
    const caller = { [name](){}, private:'private' };
    return {caller, method:caller[name]};
  };
  Object.assign(self.seat, { CurrentCardSelector:f.selector, HandCards:[f.model], CantUseCardIds:[31],
    IsAbolishedDefenseHorse:false, _events:{draw:[binding('seat_DrawCard'),binding('seat_DrawCard'),binding('other')],
      APPLY_ROUND_STATE:binding('seat_ApplyRoundState')} });
  Object.assign(f.model, { IsInHand:true, Equipped:false, Seat:self.seat, FirstSkill:{Seat:other},
    _events:{SELECTED_CHANGED:[binding('onCardSelectChanged'),binding('onCardSelectChanged')]} });
  f.hand.SelectContext.RequestCardType = 8193;
  f.hand.activatedCardtems = [];
  Object.assign(ui, {Activated:false, Gray:false, maskAlphaEnd:1, bmpMaskAlpha:0.9});
  f.click();
  self.seat.CurrentCardSelector = {};
  self.seat.CantUseCardIds = [];
  f.model.FirstSkill.Seat = self.seat;
  f.hand.activatedCardtems.push(ui);
  ui.Activated = true;
  ui.maskAlphaEnd = 0;
  f.flush();
  const [entry] = f.selection().inputs;
  assert.equal(entry.before.requestCardType,8193);
  assert.equal(entry.before.drawOwners,2);
  assert.equal(entry.before.phaseOwners,1);
  assert.equal(entry.before.seatSelectorMismatch,false);
  assert.equal(entry.after.seatSelectorMismatch,true);
  const {before,after} = entry.cards[0];
  assert.deepEqual([before.maskEnd,before.maskAlpha,before.gray,before.selectionFaces],[1,0.9,false,2]);
  assert.deepEqual([before.blockedId,before.ownCard,before.ownSkill,before.activeList],[true,true,false,false]);
  assert.deepEqual([after.maskEnd,after.blockedId,after.ownSkill,after.activeList],[0,false,true,true]);
  assert.doesNotMatch(JSON.stringify(entry), /private|secret|caller|method/);
});

test('diagnostics project flat face hits, effect input and stale drag ownership', () => {
  const f = selectionFixture(), ui = f.hand.cardUis[0];
  Object.assign(ui, { isFlat: true, Gray: true, renderX: 900, overEffect: { visible: true, mouseEnabled: true, mouseChildren: true },
    bmpFace: { render: ui.render, renderX: 30, renderY: 100, renderWidth: 90, renderHeight: 120, renderVisible: true, mouseEnabled: true } });
  f.hand.dragIng = true;
  f.hand.dragCardUi = { Card: { CardId: 17 } };
  f.click({ composedPath: () => [{ classList: { contains: key => key === 'sgs-card-seat-reveal' } }] });
  const [input] = f.selection().inputs;
  assert.equal(input.before.dragCardId, 17);
  assert.equal(input.before.dragOutsideHand, true);
  assert.equal(input.before.dragging, true);
  assert.equal(input.overSeatReveal, true);
  assert.deepEqual(input.cards[0].before, { active: true, selected: false, gray: true, flat: true, faceMouse: true,
    faceVisible: true, overVisible: true, overMouse: true, overMouseChildren: true });
});

test('selection diagnostics ignore other clicks and keep a bounded current-match history', () => {
  const f = selectionFixture();
  f.click({ isTrusted: false });
  f.click({ clientY: 16 });
  f.scene.replay = true;
  f.click();
  assert.deepEqual(f.selection().inputs, []);

  f.scene.replay = false;
  for (let i = 0; i < 34; i++) { f.click(); f.flush(); }
  assert.equal(f.selection().inputs.length, 32);
  assert.equal(f.selection().omitted, 2);
  f.click();
  f.journal.push('MsgGamePlayCardNtf', { CardList: [1, 2] });
  f.flush();
  assert.deepEqual(f.selection().inputs, []);
  assert.equal(f.selection().omitted, 0);
});
