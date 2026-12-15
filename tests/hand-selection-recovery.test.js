import test from 'node:test';
import assert from 'node:assert/strict';
import { ResourceScope } from '../src/core/resources.js';
import { watchHandAvailability } from '../src/core/hand-availability.js';
import { watchSelectionOwners } from '../src/core/selection-owners.js';

function watch(t, game, install) {
  const scope = new ResourceScope();
  let tick;
  install(game, scope, { watch(fn) { tick = fn; return () => { tick = null; }; } });
  const dispose = () => { if (!scope.closed) assert.deepEqual(scope.dispose(), []); };
  t.after(dispose);
  return { run(n = 1) { for (let i = 0; i < n; i++) tick?.(); }, dispose };
}

function deal(t, refresh = true) {
  const seat = { IsSelf:true, InActiveState:true, CantUseCardIds:[] };
  const hand = { seat, AreChoosingCard:true, cardUis:[], equipCardUis:[] };
  const selector = seat.CurrentCardSelector = {
    SelectCountMin:1, SelectCountMax:1, SelectedCount:0, AutoSelectCard:false,
    IsAllowCard(card) { return card.CardId !== 2 && !seat.CantUseCardIds.includes(card.CardId); },
  };
  const self = { seat, cardContainer:hand, PlayCard_Result(){}, ButtonBar_UpdateCallback(){},
    UpdateCardUIs(value) { hand.UpdateCards(value); } };
  const bar = { thisObj:self, buttonEnabledFunc:self.ButtonBar_UpdateCallback, resultFuncs:[self.PlayCard_Result] };
  self.getButtonBar = () => bar;
  const context = hand.SelectContext = { Purpose:'deal', SpecifySkillId:0, CardSelector:selector,
    SelectResultCallback:self.PlayCard_Result };
  const scene = { SelfSeatUi:self, seatContainer:{seatUIs:[self]} };
  const game = { getScene:() => scene, getSelfSeatUI:() => self, isInGame:() => true, isReplay:() => false };
  const calls = [], active = [true,false,false];
  seat.HandCards = [1,2,3].map(CardId => ({ CardId, Seat:seat, Selected:false }));
  hand.cardUis = seat.HandCards.map((Card, i) => ({
    Card, isFlat:true, displayedInStage:false, drawed:true, visible:true, Activated:active[i], selected:false,
    setSelected(){ assert.fail('must not change a face'); }, CardUI_Click(){ assert.fail('must not use a card'); },
  }));
  hand.UpdateCards = value => {
    calls.push(value);
    if (refresh) for (const ui of hand.cardUis) ui.Activated = selector.IsAllowCard(ui.Card);
  };
  return { game, scene, self, seat, hand, bar, context, selector, calls, ...watch(t,game,watchHandAvailability) };
}

test('an idle native play refreshes a newly legal horse once and keeps the Dodge gray', t => {
  const f = deal(t);
  f.seat.CantUseCardIds = [3];
  f.run(5);
  assert.deepEqual(f.calls, []);
  f.seat.CantUseCardIds = [];
  f.run();
  assert.deepEqual(f.calls, [], 'wait for the hand to settle');
  f.run(10);
  assert.deepEqual(f.calls, [false]);
  assert.deepEqual(f.hand.cardUis.map(ui => ui.Activated), [true,false,true]);
  assert.equal(f.hand.SelectContext, f.context);
  assert.equal(f.selector.SelectedCount, 0);
  const refused = deal(t, false);
  refused.run(8);
  assert.deepEqual(refused.calls, [false], 'no retry loop when a native refresh leaves a card dark');
  assert.equal(refused.hand.cardUis[2].Activated, false);
  refused.dispose();
  refused.hand.SelectContext = {...refused.context};
  refused.run(4);
  assert.equal(refused.calls.length, 1);
});

test('Tengjia as a Caifeng material does not grant permission to equip it on return to play', t => {
  const f = deal(t), [other, , armor] = f.hand.cardUis;
  Object.assign(armor.Card, { CardId:136, FirstSkillId:88 });
  let playable = false;
  f.selector.IsAllowCard = card => card === other.Card || (card === armor.Card && playable);
  f.run(10);
  assert.deepEqual(f.calls, []);

  // Simulate a native skill prompt, then cancellation with the same card still in hand.
  const materials = { SelectCountMin:1, SelectCountMax:Number.MAX_VALUE, SelectedCount:2,
    IsAllowCard:() => true };
  f.hand.SelectContext = { Purpose:'general', Skill:{ID:4023}, CardSelector:materials };
  f.seat.CurrentCardSelector = materials;
  armor.Activated = true;
  for (const ui of [other, armor]) ui.Card.Selected = ui.selected = true;
  f.run(10);
  assert.equal(armor.Card.Selected, true);
  assert.deepEqual(f.calls, []);
  f.hand.SelectContext = f.context;
  f.seat.CurrentCardSelector = f.selector;
  armor.Activated = false;
  for (const ui of [other, armor]) ui.Card.Selected = ui.selected = false;
  f.run(3);
  assert.deepEqual(f.calls, []);
  playable = true;
  f.run(10);
  assert.deepEqual(f.calls, [false]);
  assert.equal(armor.Activated, true);
  assert.equal(armor.Card.Selected, false);
});

test('late availability with unchanged hand IDs is checked a bounded number of times', t => {
  const f = deal(t);
  let legal = false, probes = 0;
  f.selector.IsAllowCard = card => {
    probes++;
    return card.CardId === 1 || (card.CardId === 3 && legal);
  };
  f.run(5);
  assert.deepEqual(f.calls,[]);
  legal = true;
  f.run(4);
  assert.deepEqual(f.calls,[false]);
  assert.deepEqual(f.hand.cardUis.map(ui => ui.Activated),[true,false,true]);
  f.run(10);
  const total = probes;
  f.run(100);
  assert.equal(probes,total);
  assert.equal(f.calls.length,1);
});

test('responses, auto-pick, skill materials, transitions and any live selection are left alone', t => {
  const guards = {
    replay:f => { f.game.isReplay = () => true; }, viewer:f => { f.scene.IsViewer = true; },
    ended:f => { f.scene.isNormalOver = true; }, offline:f => { f.game.isInGame = () => false; },
    dead:f => { f.seat.IsDead = true; }, auto:f => { f.seat.IsAiControl = true; },
    foreign:f => { f.seat.IsSelf = false; }, inactive:f => { f.seat.InActiveState = false; },
    wrongBar:f => { f.bar.resultFuncs = []; }, hidden:f => { f.bar.visible = false; },
    skill:f => { f.context.Purpose = 'general'; }, discard:f => { f.context.Purpose = 'discard'; },
    specified:f => { f.context.SpecifySkillId = 3; }, attack:f => { f.selector.AttackSkill = {}; },
    limit:f => { f.selector.SelectCountMax = 2; }, partial:f => { f.selector.SelectedCount = 1; },
    model:f => { f.seat.HandCards[0].Selected = true; }, face:f => { f.hand.cardUis[0].selected = true; },
    equipment:f => { f.hand.equipCardUis.push({Selected:true}); }, converted:f => { f.selector.TurnCard = {}; },
    virtual:f => { f.hand.virtualCardUis = [{}]; }, hiddenHand:f => { f.hand.tempHandCardUis = []; },
    drag:f => { f.hand.dragCardUi = f.hand.cardUis[1]; },
    prompt:f => { f.self.spellSelector = {visible:true}; }, button:f => { f.self.selectedSkillItem = {}; },
    selector:f => { f.seat.CurrentCardSelector = {}; }, autoSelect:f => { f.selector.AutoSelectCard = true; },
    target:f => { f.self.SelectSeatContext = {}; }, targetLayer:f => { f.scene.seatContainer.selectStarted = true; },
    targetIds:f => { f.self.SelectedTargetSeatIDs = [5]; },
    selectedSeat:f => { f.scene.seatContainer.seatUIs.push({ Seat:{ Selected:true } }); },
    equipped:f => { f.seat.HandCards[2].Equipped = true; }, leftHand:f => { f.seat.HandCards[2].IsInHand = false; },
    wrongOwner:f => { f.seat.HandCards[2].Seat = null; },
    pooled:f => { f.hand.cardUis[2].Card = {...f.hand.cardUis[2].Card}; },
    hiddenCard:f => { f.hand.cardUis[2].bmpFace = {renderVisible:false}; },
    stale:f => { f.selector.IsAllowCard = () => { f.hand.SelectContext = null; return true; }; },
  };
  for (const [name, change] of Object.entries(guards)) {
    const f = deal(t);
    f.run();
    change(f);
    f.run(4);
    assert.deepEqual(f.calls, [], name);
    f.dispose();
  }
});

// Mirror the native dispatch chain with a shared model and two independent
// tables. The previous table is allowed to interfere until explicitly retired.
class Events {
  _events = {};
  on(type, caller, method) { (this._events[type] ??= []).push({ caller, method }); }
  off(type, caller, method) {
    this._events[type] = (this._events[type] || []).filter(h => h.caller !== caller || h.method !== method);
  }
  event(type, value) { for (const h of [...this._events[type] || []]) h.method.call(h.caller, value); }
}

function table(seat, cards, seats, max) {
  const scene = Object.assign(new Events(), { parent:{}, displayedInStage:true });
  const self = scene.SelfSeatUi = Object.assign(new Events(), { seat, displayedInStage:true });
  const layer = scene.seatContainer = self.parent = { parent:scene, SelfSeatUi:self, seatUIs:[self],
    Seat_SelectedChanged(ui) { change(ui.seat, targets); },
    RemoveSeatUiEvent(ui) { ui.off('SELECTED_CHANGED', this, this.Seat_SelectedChanged); } };
  const hand = self.cardContainer = { parent:self, cardUis:[], CardUI_SelectedChanged(ui) { change(ui.Card, chosen); } };
  const chosen = [], targets = [];
  function change(model, items) {
    const index = items.indexOf(model);
    if (model.Selected && index < 0) {
      if (items.length === max) toggle(items.shift());
      items.push(model);
    } else if (!model.Selected && index >= 0) items.splice(index, 1);
  }
  function toggle(model) { model.Selected = !model.Selected; model.event('SELECTED_CHANGED'); }
  for (const model of seats) {
    const ui = Object.assign(new Events(), {seat:model}); // other seats need not be children
    model.on('SELECTED_CHANGED', ui, () => ui.event('SELECTED_CHANGED', ui));
    ui.on('SELECTED_CHANGED', layer, layer.Seat_SelectedChanged);
    layer.seatUIs.push(ui);
  }
  self.seat_DrawCard = function (model) {
    const ui = Object.assign(new Events(), {Card:model});
    model.on('SELECTED_CHANGED', ui, () => ui.event('SELECTED_CHANGED', ui));
    ui.on('SELECTED_CHANGED', hand, hand.CardUI_SelectedChanged);
    hand.cardUis.push(ui);
  };
  self.seat_ApplyRoundState = () => {};
  self.removeSeatListener = function (owner) {
    owner.off('draw', this, this.seat_DrawCard);
    owner.off('APPLY_ROUND_STATE', this, this.seat_ApplyRoundState);
  };
  seat.on('draw', self, self.seat_DrawCard);
  seat.on('APPLY_ROUND_STATE', self, self.seat_ApplyRoundState);
  cards.forEach(self.seat_DrawCard);
  const detach = () => { scene.parent = null; self.displayedInStage = scene.displayedInStage = false; };
  const game = { getScene:() => scene, getSelfSeatUI:() => self, getRenderedScene:() => scene, isReplay:() => false };
  return { scene, game, hand, self, chosen, targets, toggle, detach, setMax(value) { max = value; } };
}

function pair() {
  const seat = Object.assign(new Events(), {IsSelf:true});
  const cards = [new Events(),new Events()], seats = [new Events(),new Events()];
  const old = table(seat, cards, seats, 1), live = table(seat, cards, seats, 2);
  function choose() { [...cards,...seats].forEach(live.toggle); }
  return { seat, cards, seats, old, live, choose };
}

test('a shared old single-choice table can evict cards and targets even though the live maximum is two', () => {
  const f = pair();
  f.old.detach();
  f.choose();
  assert.deepEqual(f.live.chosen, f.cards.slice(1));
  assert.deepEqual(f.live.targets, f.seats.slice(1));
});

test('Yanru recovers mid-selection when only the second group shares a detached single-choice owner', t => {
  const seat = Object.assign(new Events(), { IsSelf:true });
  const cards = [120,48,112,91,53,26].map(CardId => Object.assign(new Events(), { CardId }));
  // Partial sharing is a hypothesis. The earlier client only reported per-click counts.
  const old = table(seat, cards.slice(3), [], 1), live = table(seat, cards, [], 6);
  old.detach();
  const selectedIds = () => live.chosen.map(card => card.CardId);
  const click = id => {
    live.toggle(cards.find(card => card.CardId === id));
    return selectedIds();
  };
  assert.deepEqual([120,48,112].map(click), [[120],[120,48],[120,48,112]]);
  for (const card of [...live.chosen]) live.toggle(card);
  live.setMax(4);
  assert.deepEqual([91,53,26,91].map(click), [[91],[53],[26],[91]]);

  watch(t, live.game, watchSelectionOwners).run();
  assert.deepEqual(selectedIds(), [91], 'retiring an old table must preserve the current pick');
  assert.deepEqual([53,26,91].map(click), [[91,53],[91,53,26],[53,26]]);
});

for (const exit of [true, false]) test('retire only the detached owner ' + (exit ? 'on interrupted exit' : 'on late binding'), async t => {
  const f = pair(), { old, live, seat } = f;
  const watcher = watch(t, (exit ? old : live).game, watchSelectionOwners);
  const unrelated = { count:0 };
  seat.on('draw', unrelated, () => unrelated.count++);
  watcher.run();
  old.detach();
  if (exit) {
    old.scene.event('animate_out_complete');
    await Promise.resolve();
  } else watcher.run();
  seat.event('draw', new Events());
  assert.equal(old.hand.cardUis.length, 2);
  assert.equal(live.hand.cardUis.length, 3);
  assert.equal(unrelated.count, 1);
  f.choose();
  assert.deepEqual(live.chosen, f.cards);
  assert.deepEqual(live.targets, f.seats);
  live.toggle(f.cards[0]);
  live.toggle(f.seats[1]);
  assert.deepEqual(live.chosen, f.cards.slice(1));
  assert.deepEqual(live.targets, f.seats.slice(0,1));
  watcher.dispose();
  assert.equal((exit ? old : live).scene._events.animate_out_complete.length, 0);
});

test('ordinary exit, reattachment, disposal and unverified duplicates never release live handlers', async t => {
  for (const mode of ['normal','reattached','disposed','hidden','otherSeat','partial','viewer','replay','wrongScene']) {
    const { old, live, seat } = pair();
    let releases = 0;
    old.self.removeSeatListener = live.self.removeSeatListener = () => releases++;
    const before = ['normal','reattached','disposed'].includes(mode);
    const watcher = watch(t, before ? old.game : live.game, watchSelectionOwners);
    watcher.run();
    old.detach();
    if (before) {
      old.scene.event('animate_out_complete');
      if (mode === 'normal') old.scene.seatContainer = null;
      if (mode === 'reattached') old.scene.parent = {};
      if (mode === 'disposed') watcher.dispose();
      await Promise.resolve();
    } else {
      if (mode === 'hidden') old.scene.parent = {};
      if (mode === 'otherSeat') old.self.seat = {};
      if (mode === 'partial') seat.off('draw',old.self,old.self.seat_DrawCard);
      if (mode === 'viewer') live.scene.IsViewer = true;
      if (mode === 'replay') live.game.isReplay = () => true;
      if (mode === 'wrongScene') live.game.getRenderedScene = () => old.scene;
      watcher.run();
    }
    assert.equal(releases,0,mode);
    watcher.dispose();
  }
});

test('a partially destroyed seat layer cannot interrupt the native exit event', t => {
  const { old } = pair();
  const watcher = watch(t, old.game, watchSelectionOwners);
  watcher.run();
  old.detach();
  let completed = false;
  old.scene.on('animate_out_complete', {}, () => { completed = true; });
  Object.defineProperty(old.scene, 'seatContainer', { get() { throw new Error('already destroyed'); } });
  old.scene.event('animate_out_complete');
  assert.equal(completed, true);
});
