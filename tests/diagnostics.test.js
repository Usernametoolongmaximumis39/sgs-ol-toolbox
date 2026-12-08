import test from 'node:test';
import assert from 'node:assert/strict';
import { createCardDiagnostics } from '../src/core/diagnostics.js';
import { createSelectionDiagnostics } from '../src/core/selection-diagnostics.js';
import { SessionJournal } from '../src/core/session.js';
import { ResourceScope } from '../src/core/resources.js';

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

function selectionFixture() {
  const canvas = { getBoundingClientRect: () => ({ left: 50, top: 25, width: 200, height: 100 }) };
  const window = { Laya: { stage: { width: 400, height: 200 }, Render: { canvas: { source: canvas } } } };
  const journal = new SessionJournal(), timers = [];
  let onPointerUp;
  const scope = {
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
  const selection = createSelectionDiagnostics({ window, game, journal, scope, now: () => 7 });
  const click = (options = {}) => onPointerUp({ isTrusted: true, button: 0, clientX: 80, clientY: 80, target: canvas, ...options });
  const flush = () => { for (const fn of timers.splice(0)) fn(); };
  return { journal, model, selector, sort, ok, scene, hand, selection, click, flush };
}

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
