import test from 'node:test';
import assert from 'node:assert/strict';
import { projectMessage } from '../src/core/protocol.js';
import { initialState, reduce, zoneKey, POSITION, wasSeen, yichengDisplayCards } from '../src/plugins/cards/model.js';

function recording() {
  let state = initialState(), seq = 0;
  const send = (type, payload) => state = reduce(state, {
    type, payload: type.startsWith('toolbox:') ? payload : projectMessage(type, payload), seq: ++seq,
  });
  send('MsgGamePlayCardNtf', { CardList: [1,2,3,4,5,6,7,8,9] });
  return { send, get state() { return state; }, get pile() { return state.zones[zoneKey(1)]; } };
}
const SIQI = 3543, QIAOZHI = 3544, YICHENG = 3440;
function transfer(r, SpellID, FromZone, ToZone, CardCount, extra = {}) {
  r.send('PubGsCMoveCard', { SpellID, FromZone, ToZone, CardCount, CardIDs: [], SrcSeatID: 0, MoveType: 15, ...extra });
}
function stackedPile() {
  const r = recording();
  transfer(r, 0, 1, 5, 5, { FromPosition: POSITION.top, ToID: 0, CardIDs: [1,2,3,4,5] });
  for (const id of [5,4,3,2,1]) transfer(r, SIQI, 5, 1, 1, { FromID: 0, ToPosition: POSITION.bottom, CardIDs: [id] });
  r.send('decodeGameDealPileTopCardList', { IsResume: true, list_card_id: [9,8,7] });
  return r;
}
const choices = (r, Params) => r.send('GsCRoleOptTargetNtf', { SpellID: SIQI, SrcSeatID: 0, Type: 28, Params });

test('GuanGu records the viewed top in order and tracks the next hidden draw', () => {
  const r = recording();
  r.send('toolbox:snapshot', { selfSeatId: 0 });
  const show = (Params, TargetSeatID = 255) => r.send('GsCRoleOptTargetNtf', {
    SpellID: 3266, Type: 29, Param: 0, SrcSeatID: 0, TargetSeatID, Params,
  });
  show([0,9,1,0,6,3,0,8,1,0,7,4,0]);
  assert.deepEqual(r.pile.top, [9,6,8,7]);
  show([0,9,1,0]);
  show([0,5,1,0], 2);
  show([0,4,1,0,0,3,0]);
  assert.deepEqual(r.pile.top, [9,6,8,7]);
  assert.deepEqual(r.state.cards[5].locations, [zoneKey(5, 2)]);
  transfer(r, 0, 1, 5, 1, { FromPosition: POSITION.top, ToID: 1, MoveType: 1 });
  assert.deepEqual(r.pile.top, [6,8,7]);
  assert.deepEqual(r.state.cards[9].locations, [zoneKey(5, 1)]);
});

test('Qieyi records the displayed top two and follows their later movement', () => {
  const r = stackedPile();
  const show = ids => transfer(r, 3652, 1, 1, ids.length, { FromPosition: 0, CardIDs: ids, MoveType: 21 });
  show([6,8]);
  assert.deepEqual(r.pile.top, [6,8,7]);
  for (const ids of [[0,0], [9,0xffff], [9,9], [9,8,7]]) show(ids);
  r.send('GsCRoleOptTargetNtf', { SpellID: 3652, Type: 28, SrcSeatID: 0, Params: [3,4] });
  assert.deepEqual(r.pile.top, [6,8,7]);
  assert.deepEqual(r.pile.bottom, [1,2,3,4,5]);
  assert.equal(r.state.deckRemaining, 9);

  transfer(r, 3652, 1, 5, 1, { ToID: 0 });
  assert.deepEqual(r.state.cards[6].locations, [zoneKey(5,0)]);
  assert.deepEqual(r.pile.top, [8,7]);
  transfer(r, 3652, 1, 3, 1, { CardIDs: [8], MoveType: 21 });
  assert.deepEqual(r.state.cards[8].locations, [zoneKey(1)]);
  assert.equal(r.state.deckRemaining, 8);
  transfer(r, 3652, 5, 1, 1, { FromID: 0, CardIDs: [6], ToPosition: 0 });
  assert.deepEqual(r.pile.top, [6,8,7]);
  transfer(r, 0, 1, 5, 1, { FromPosition: POSITION.top, ToID: 1, MoveType: 1 });
  assert.deepEqual(r.pile.top, [8,7]);
  assert.equal(r.state.deckRemaining, 8);
});

const ZUILUN = 818, ZHUOMING = 3912;

test('Xushao takes the selected Zuilun card, restores the swapped top, then draws from it', () => {
  const r = recording();
  r.send('toolbox:snapshot', { selfSeatId: 0 });
  r.send('decodeGameDealPileTopCardList', { IsResume: true, list_card_id: [1,2,3,4,5] });
  const prompt = () => r.send('GsCRoleOptTargetNtf', { SpellID: ZUILUN, SrcSeatID: 0, Type: 29, Param: 1, Params: [1,2,3] });
  prompt();
  assert.deepEqual(r.pile.top, [1,2,3,4,5]);
  assert.equal(r.state.deckRemaining, 9);
  transfer(r, ZUILUN, 1, 3, 3, { FromPosition: 0, CardIDs: [1,2,3], MoveType: 6 });
  prompt();
  const drag = Datas => r.send('CGsRoleSpellOptRep', { SpellID: 0, SeatID: 0, Type: 12, Datas });
  drag([0,1,1]); // Swap the two cards that will go back on top.
  drag([2,3,2]); // Take the third card.
  drag([0]);
  transfer(r, ZUILUN, 3, 5, 1, { ToID: 0, CardIDs: [3] });
  assert.deepEqual(r.pile.top, [4,5]);
  transfer(r, ZUILUN, 3, 1, 2, { ToPosition: POSITION.unknown, CardIDs: [0,0xffff] });
  assert.deepEqual(r.pile.top, [2,1,4,5]);
  r.send('GsCUpdateRoleDataExNtf', { SeatID: 0, IsSpell: false, DataID: 16, Datas: [0,0,ZUILUN] });
  assert.deepEqual(r.pile.top, [2,1,4,5]);
  transfer(r, ZHUOMING, 1, 5, 1, { ToID: 0, MoveType: 1 });
  assert.deepEqual(r.pile.top, [1,4,5]);
  for (const id of [2,3]) assert.deepEqual(r.state.cards[id].locations, [zoneKey(5,0)]);
  assert.equal(r.state.deckRemaining, 7);
});

test('Zuilun uses the actual return list and does not assume the original order when it is hidden', () => {
  for (const returned of [[8,9], []]) {
    const r = stackedPile();
    r.send('decodeGameDealPileTopCardList', { IsResume: true, list_card_id: [9,8,7,6] });
    transfer(r, ZUILUN, 1, 8, 3, { ToZoneParam: ZUILUN, CardIDs: [9,8,7], MoveType: 6 });
    transfer(r, ZUILUN, 8, 5, 1, { FromZoneParam: ZUILUN, ToID: 0, CardIDs: [7] });
    transfer(r, ZUILUN, 8, 1, 2, { FromZoneParam: ZUILUN, ToPosition: 0, CardIDs: returned });
    assert.deepEqual(r.pile.top, returned.length ? [8,9,6] : [null,null,6]);
    assert.deepEqual(r.pile.bottom, [1,2,3,4,5]);
  }
});

test('Siqi preview and repeated choices preserve the unshown part of the bottom', () => {
  const r = stackedPile();
  choices(r, [1,2,3]);
  choices(r, [2]);
  assert.deepEqual(r.pile.bottom, [1,2,3,4,5]);
  assert.deepEqual(r.pile.top, [9,8,7]);
  assert.equal(r.state.deckRemaining, 9);
});

test('Siqi lifts three from the bottom once, then compensates from the top', () => {
  for (const [CardIDs, from] of [[[1,2,3], POSITION.unknown], [[], undefined], [[], POSITION.bottom]]) {
    const r = stackedPile();
    choices(r, [1,2,3]);
    transfer(r, SIQI, 1, 8, 3, { FromPosition: from, ToZoneParam: SIQI, CardIDs, MoveType: 6 });
    const window = zoneKey(8, 255, SIQI);
    assert.deepEqual(r.pile.bottom, [4,5]);
    assert.deepEqual(r.pile.top, [9,8,7]);
    choices(r, [2,3]); // OutsideCards in the selection window, already off the pile.
    assert.deepEqual(r.pile.bottom, [4,5]);
    for (const id of [1,2,3]) assert.deepEqual(r.state.cards[id].locations, [window]);
    transfer(r, SIQI, 8, 3, 1, { FromZoneParam: SIQI, CardIDs: [2], MoveType: 2 });
    choices(r, [3]);
    transfer(r, SIQI, 8, 2, 2, { FromZoneParam: SIQI, CardIDs: [1,3] });
    assert.equal(r.state.deckRemaining, 6);
    transfer(r, SIQI, 1, 5, 2, { FromPosition: from === undefined ? undefined : POSITION.top, ToID: 0, MoveType: 1 });
    assert.deepEqual(r.state.moves.at(-1).ids, [9,8]);
    assert.deepEqual(r.pile.top, [7]);
    assert.deepEqual(r.pile.bottom, [4,5]);
    assert.equal(r.state.deckRemaining, 4);
    transfer(r, 0, 1, 5, 1, { FromPosition: POSITION.bottom, ToID: 1, MoveType: 1 });
    assert.deepEqual(r.state.cards[4].locations, [zoneKey(5,1)]);
  }
});

test('Siqi choices can identify masked cards in the skill window without refilling the pile', () => {
  const r = recording();
  transfer(r, SIQI, 1, 8, 3, { FromPosition: POSITION.unknown, ToZoneParam: SIQI, MoveType: 6 });
  choices(r, [1,2,3]);
  assert.deepEqual(r.pile.bottom, []);
  for (const id of [1,2,3]) assert.deepEqual(r.state.cards[id].locations, [zoneKey(8,255,SIQI)]);
  assert.equal(r.state.deckRemaining, 6);
});

test('Siqi records every revealed card that leaves its window for discard', () => {
  for (const CardIDs of [[], [0,3], [0xffff,3]]) {
    const r = stackedPile();
    transfer(r, SIQI, 1, 8, 3, { FromPosition: POSITION.bottom, ToZoneParam: SIQI, MoveType: 6 });
    transfer(r, SIQI, 8, 3, 1, { FromZoneParam: SIQI, CardIDs: [2], MoveType: 2 });
    transfer(r, SIQI, 8, 2, 2, { FromZoneParam: SIQI, CardIDs });
    assert.deepEqual(r.state.discardTurn, [1,3]);
    for (const id of [1,3]) assert.deepEqual(r.state.cards[id].locations, [zoneKey(2)]);
    assert.deepEqual(r.state.cards[2].locations, [zoneKey(3)]);
    assert.deepEqual(r.pile.bottom, [4,5]);
    assert.equal(r.state.cards[0xffff], undefined);
  }
});

test('A partial Siqi discard records its confirmed cards and never fills a gap by guessing', () => {
  const r = recording();
  transfer(r, SIQI, 1, 8, 3, { FromPosition: POSITION.bottom, ToZoneParam: SIQI, MoveType: 6 });
  choices(r, [1]);
  transfer(r, SIQI, 8, 2, 3, { FromZoneParam: SIQI, CardIDs: [2,0,0xffff] });
  assert.deepEqual(r.state.discardTurn, [1,2]);
  assert.equal(r.state.zones[zoneKey(2)].count, 3);
  assert.deepEqual(r.state.cards[1].locations, [zoneKey(2)]);
  assert.deepEqual(r.state.cards[2].locations, [zoneKey(2)]);
  assert.equal(r.state.cards[0xffff], undefined);
});

test('Siqi returns the public discard from its own used or played cards with no suit lookup', () => {
  for (const MoveType of [16,17]) {
    const r = stackedPile();
    transfer(r, 0, 1, 2, 1, { FromPosition: POSITION.top, CardIDs: [9] });
    transfer(r, 0, 1, 3, 2, { FromPosition: POSITION.top, CardIDs: [8,7], SrcSeatID: 1 });
    transfer(r, 0, 3, 2, 2, { CardIDs: [8,7], SrcSeatID: 1, MoveType });
    transfer(r, SIQI, 2, 1, 2, { SrcSeatID: 1, ToPosition: POSITION.unknown, CardIDs: [0,0xffff] });
    assert.deepEqual(r.state.moves.at(-1).ids, [7,8]);
    assert.deepEqual(r.pile.bottom, [7,8,1,2,3,4,5]);
    assert.deepEqual(r.state.discardTurn, [9]);
  }
});

test('Qiaozhi pays with a red card, then lifts two from the top without disturbing Siqi bottom cards', () => {
  const r = stackedPile();
  transfer(r, 0, 1, 5, 1, { FromPosition: POSITION.top, ToID: 0, CardIDs: [9] });
  transfer(r, QIAOZHI, 5, 2, 1, { FromID: 0, CardIDs: [9], MoveType: 4 });
  transfer(r, SIQI, 2, 1, 1, { ToPosition: POSITION.unknown });
  assert.deepEqual(r.pile.bottom, [9,1,2,3,4,5]);
  transfer(r, QIAOZHI, 1, 8, 2, { FromPosition: POSITION.unknown, ToZoneParam: QIAOZHI, MoveType: 6 });
  assert.deepEqual(r.state.moves.at(-1).ids, [8,7]);
  r.send('GsCRoleOptTargetNtf', { SpellID: QIAOZHI, Type: 28, Params: [8,7] });
  transfer(r, QIAOZHI, 8, 5, 1, { FromZoneParam: QIAOZHI, ToID: 0, CardIDs: [7] });
  transfer(r, QIAOZHI, 8, 2, 1, { FromZoneParam: QIAOZHI, CardIDs: [8] });
  assert.deepEqual(r.pile.bottom, [9,1,2,3,4,5]);
  assert.deepEqual(r.state.cards[7].locations, [zoneKey(5,0)]);
  assert.deepEqual(r.state.cards[8].locations, [zoneKey(2)]);
  assert.equal(r.state.deckRemaining, 7);
});

test('Qiaozhi records the publicly identifiable card gained by another seat', () => {
  for (const CardIDs of [[], [0], [0xffff]]) {
    for (const discardFirst of [false, true]) {
      const r = recording();
      const window = { FromZoneParam: QIAOZHI, SrcSeatID: 2 };
      transfer(r, QIAOZHI, 1, 8, 2, { ToZoneParam: QIAOZHI, SrcSeatID: 2, CardIDs: [4,5], MoveType: 6 });
      const discard = () => transfer(r, QIAOZHI, 8, 2, 1, { ...window, CardIDs: [4] });
      if (discardFirst) discard();
      transfer(r, QIAOZHI, 8, 5, 1, { ...window, ToID: 2, CardIDs });
      if (!discardFirst) {
        const beforeDiscard = r.state;
        assert.deepEqual(r.state.moves.at(-1).ids, []);
        discard();
        assert.deepEqual(beforeDiscard.moves.at(-1).ids, []);
      }
      assert.deepEqual(r.state.cards[5].locations, [zoneKey(5,2)]);
      assert.equal(r.state.zones[zoneKey(5,2)].count, 1);
      assert.deepEqual(r.state.cards[4].locations, [zoneKey(2)]);
      assert.deepEqual(r.state.moves.find(move => move.to === zoneKey(5,2)).ids, [5]);
      assert.equal(r.state.cards[0xffff], undefined);
    }
  }
});

test('Qiaozhi keeps the gain uncertain when the other card is unconfirmed', () => {
  for (const [CardIDs, SrcSeatID] of [[[], 2], [[6], 2], [[4], 1]]) {
    const r = recording();
    transfer(r, QIAOZHI, 1, 8, 2, { ToZoneParam: QIAOZHI, SrcSeatID: 2, CardIDs: [4,5], MoveType: 6 });
    transfer(r, QIAOZHI, 8, 5, 1, { FromZoneParam: QIAOZHI, SrcSeatID: 2, ToID: 2 });
    transfer(r, QIAOZHI, 8, 2, 1, { FromZoneParam: QIAOZHI, SrcSeatID, CardIDs });
    assert.notDeepEqual(r.state.cards[5].locations, [zoneKey(5,2)]);
    assert.deepEqual(r.state.moves.find(move => move.to === zoneKey(5,2)).ids, []);
  }
});

test('A same-pile show by either skill never consumes cards or erases the other end', () => {
  for (const [skill, edge, ids] of [[SIQI, POSITION.bottom, [1,2,3]], [QIAOZHI, POSITION.top, [9,8]]]) {
    const r = stackedPile();
    transfer(r, skill, 1, 1, ids.length, { FromPosition: edge, ToPosition: POSITION.unknown, CardIDs: ids, MoveType: 21 });
    assert.deepEqual(r.pile.bottom, [1,2,3,4,5]);
    assert.deepEqual(r.pile.top, [9,8,7]);
    assert.equal(r.state.deckRemaining, 9);
  }
});

test('An unidentified batch of Siqi red discards goes below the known cards without guessing its order', () => {
  const r = stackedPile();
  transfer(r, 0, 1, 2, 3, { FromPosition: POSITION.top, CardIDs: [9,8,7] });
  transfer(r, SIQI, 2, 1, 2, { ToPosition: POSITION.bottom });
  assert.deepEqual(r.state.moves.at(-1).ids, []);
  assert.deepEqual(r.pile.bottom, [null,null,1,2,3,4,5]);
});

test('A selected card moving directly from the pile is removed by ID, including the middle choice', () => {
  for (const [skill, id, zone, type, top, bottom] of [
    [SIQI, 2, 3, 2, [9,8,7], [1,3,4,5]],
    [QIAOZHI, 8, 5, 8, [9,7], [1,2,3,4,5]],
  ]) {
    const r = stackedPile();
    transfer(r, skill, 1, zone, 1, { FromPosition: POSITION.unknown, ToID: 0, CardIDs: [id], MoveType: type });
    assert.deepEqual(r.pile.top, top);
    assert.deepEqual(r.pile.bottom, bottom);
    assert.deepEqual(r.state.cards[id].locations, [zoneKey(zone,0)]);
  }
});

test('Returning an unordered Siqi window block preserves the deeper bottom and never guesses its order', () => {
  const r = stackedPile();
  transfer(r, SIQI, 1, 8, 3, { FromPosition: POSITION.bottom, ToZoneParam: SIQI, MoveType: 6 });
  transfer(r, SIQI, 8, 1, 3, { FromZoneParam: SIQI, ToPosition: POSITION.bottom });
  assert.deepEqual(r.pile.bottom, [null,null,null,4,5]);
  assert.deepEqual(r.pile.top, [9,8,7]);
});

test('A masked Siqi placement keeps older slots, and a later hidden reveal moves the known subset', () => {
  const r = stackedPile();
  transfer(r, 0, 1, 5, 3, { FromPosition: POSITION.top, ToID: 0, CardIDs: [9,8,7] });
  transfer(r, SIQI, 5, 1, 2, { FromID: 0, ToPosition: POSITION.bottom });
  assert.deepEqual(r.pile.bottom, [null,null,1,2,3,4,5]);
  transfer(r, SIQI, 1, 8, 3, { FromPosition: POSITION.unknown, ToZoneParam: SIQI, MoveType: 6 });
  const window = zoneKey(8,255,SIQI);
  assert.deepEqual(r.pile.bottom, [2,3,4,5]);
  assert.deepEqual(r.state.cards[1].locations, [window]);
  assert.deepEqual(r.state.moves.at(-1).ids, []);
  for (const id of [9,8,7]) assert.notDeepEqual(r.state.cards[id].locations, [window]);
  choices(r, [8]);
  assert.deepEqual(r.state.cards[8].locations, [window]);
  assert.deepEqual(r.pile.bottom, [2,3,4,5]);
});

test('Qiaozhi without a red return leaves the bottom unchanged, and real exhaustion clears it', () => {
  const r = recording();
  choices(r, [1,2,3]);
  transfer(r, 0, 1, 5, 1, { FromPosition: POSITION.top, ToID: 0, CardIDs: [9], MoveType: 1 });
  transfer(r, QIAOZHI, 5, 2, 1, { FromID: 0, CardIDs: [9], MoveType: 4 });
  transfer(r, QIAOZHI, 1, 3, 2, { FromPosition: POSITION.unknown, MoveType: 6, CardIDs: [4,5] });
  assert.deepEqual(r.pile.bottom, [1,2,3]);
  transfer(r, SIQI, 1, 3, 3, { FromPosition: POSITION.unknown, MoveType: 6 });
  assert.deepEqual(r.pile.bottom, []);
  assert.deepEqual(r.state.moves.at(-1).ids, [1,2,3]);
});

test('A hidden Siqi return follows the immediate Qiaozhi equipment cost, not an older discard', () => {
  const r = stackedPile();
  transfer(r, 0, 1, 6, 1, { FromPosition: POSITION.top, ToID: 0, CardIDs: [9] });
  transfer(r, 0, 1, 5, 1, { FromPosition: POSITION.top, ToID: 1, CardIDs: [8] });
  transfer(r, 0, 5, 2, 1, { FromID: 1, CardIDs: [8] });
  transfer(r, QIAOZHI, 6, 2, 1, { FromID: 0, CardIDs: [9], MoveType: 4 });
  transfer(r, SIQI, 2, 1, 1, { ToPosition: POSITION.unknown });
  assert.deepEqual(r.pile.bottom, [9,1,2,3,4,5]);
  assert.deepEqual(r.state.cards[8].locations, [zoneKey(2)]);
});

test('Random, unrelated and interrupted moves do not inherit either skill’s inferred pile edge', () => {
  for (const [skill, position] of [[0, POSITION.unknown], [QIAOZHI, 0xff01], [SIQI, 0xff01]]) {
    const r = stackedPile();
    transfer(r, skill, 1, 8, 2, { FromPosition: position, MoveType: 6 });
    assert.deepEqual(r.pile.bottom, []);
    assert.deepEqual(r.state.moves.at(-1).ids, []);
  }
  const r = stackedPile();
  transfer(r, SIQI, 1, 8, 3, { FromPosition: POSITION.bottom, MoveType: 6 });
  r.send('MsgReconnectGame', {});
  assert.equal(r.state.pending.siqiWindow, undefined);
  assert.deepEqual(r.pile?.bottom ?? [], []);
});
test('Siqi preserves a known one-card bottom placement even when identities are omitted', () => {
  const r = recording();
  r.send('PubGsCMoveCard', { FromZone: 1, FromPosition: POSITION.top, ToZone: 5, ToID: 0, CardIDs: [1], CardCount: 1, MoveType: 1 });
  r.send('PubGsCMoveCard', { SpellID: 3543, FromZone: 5, FromID: 0, ToZone: 1, ToPosition: 0, CardIDs: [], CardCount: 1, MoveType: 15 });
  assert.deepEqual(r.pile.bottom, [1]);
  assert.deepEqual(r.state.cards[1].locations, [zoneKey(1)]);
  assert.equal(r.state.deckRemaining, 9);
});
test('Siqi viewing and bottom consumption retain order without treating viewing as a draw', () => {
  const r = recording();
  r.send('GsCRoleOptTargetNtf', { SpellID: 3543, Type: 28, Params: [3,2,1] });
  assert.deepEqual(r.pile.bottom, [3,2,1]);
  assert.equal(r.state.deckRemaining, 9);
  r.send('PubGsCMoveCard', { SpellID: 3543, FromZone: 1, FromPosition: 0, ToZone: 3, CardIDs: [], CardCount: 1, MoveType: 1 });
  assert.deepEqual(r.pile.bottom, [2,1]);
  assert.deepEqual(r.state.cards[3].locations, [zoneKey(3)]);
});
test('Siqi cannot infer a multi-card hidden placement order from the known hand set', () => {
  const r = recording();
  r.send('PubGsCMoveCard', { FromZone: 1, FromPosition: POSITION.top, ToZone: 5, ToID: 0, CardIDs: [1,2], CardCount: 2, MoveType: 1 });
  r.send('PubGsCMoveCard', { SpellID: 3543, FromZone: 5, FromID: 0, ToZone: 1, ToPosition: 0, CardIDs: [], CardCount: 2, MoveType: 15 });
  assert.deepEqual(r.pile.bottom, []);
  assert.deepEqual(r.state.cards[1].locations, [zoneKey(1)], 'whole hand destination is known, its internal order is not');
});
test('Jieli reads only the counted pile group, including PB wrappers', () => {
  const r = recording();
  r.send('GsCRoleOptTargetNtf', { Protocol: { spell_id: 3483, opt_type: 28, params: [3,2,3,2,1,8,9] } });
  assert.deepEqual(r.pile.top, [3,2,1]);
  assert.equal(r.state.cards[8]?.seen ?? false, false);
  assert.equal(r.state.deckRemaining, 9);
  r.send('PubGsCMoveCard', { FromZone: 1, FromPosition: POSITION.top, ToZone: 5, ToID: 0, CardIDs: [], CardCount: 1, MoveType: 1 });
  assert.deepEqual(r.pile.top, [2,1]);
});
test('unrelated, outgoing, malformed and masked choices cannot invent pile identities', () => {
  for (const payload of [
    { SpellID: 3543, Type: 29, Params: [1] },
    { SpellID: 3543, Type: 28, Params: [1,0] },
    { SpellID: 3543, Type: 28, Params: [1,1] },
    { SpellID: 3543, Type: 28, Params: [1], isSend: true },
    { SpellID: 3483, Type: 28, Params: [2,1,1,2] },
    { SpellID: 3483, Type: 28, Params: [2,0,1,0] },
    { SpellID: 3612, Type: 28, Params: [1,0,1] },
    { SpellID: YICHENG, SeatID: 0, Type: 29, Params: [1,2] },
    { SpellID: YICHENG, SeatID: 0, Type: 28, Params: [1,0] },
  ]) {
    const r = recording(); r.send('GsCRoleOptTargetNtf', payload);
    assert.deepEqual(r.pile.top, []); assert.deepEqual(r.pile.bottom, []);
  }
});

const yichengPrompt = (r, Params, Type = 28) => r.send('GsCRoleOptTargetNtf', {
  SpellID: YICHENG, SeatID: 0, SrcSeatID: 0, Type, Params,
});
const yichengPlacement = (r, MData, extra = {}) => r.send('MsgClientOperateInGameNtf', { Type: 0, MsgID: 9, SeatID: 0, MData, ...extra });

test('Yi Cheng only-show packets leave the revealed cards available for a draw from the pile', () => {
  for (const ToZone of [1,3,8,10]) {
    const r = recording();
    transfer(r, YICHENG, 1, ToZone, 2, { FromPosition: POSITION.bottom, MoveType: 21, CardIDs: [9,8] });
    assert.deepEqual(r.pile.top, [9,8]);
    assert.equal(r.pile.count, 9);
    assert.equal(r.state.deckRemaining, 9);
    assert.deepEqual(yichengDisplayCards(r.state), []);
    assert.deepEqual(r.state.cards[9].locations, [zoneKey(1)]);
    transfer(r, 0, 1, 5, 1, { FromPosition: POSITION.top, ToID: 1, MoveType: 1 });
    assert.deepEqual(r.state.moves.at(-1).ids, [9]);
    assert.deepEqual(r.pile.top, [8]);
  }
});

test('Yi Cheng observes the opening deck top and handles a reveal delivered after the cards move', () => {
  const r = recording();
  yichengPrompt(r, [9,8,7]);
  assert.deepEqual(r.pile.top, [9,8,7]);
  assert.equal(r.state.deckRemaining, 9);
  transfer(r, YICHENG, 1, 3, 3, { MoveType: 6 });
  assert.deepEqual(r.state.moves.at(-1).ids, [9,8,7]);
  assert.deepEqual(r.pile.top, []);
  assert.deepEqual(yichengDisplayCards(r.state), [9,8,7]);

  const late = recording();
  transfer(late, YICHENG, 1, 3, 3, { MoveType: 6, CardIDs: [0xffff,0xffff,0xffff] });
  assert.deepEqual(yichengDisplayCards(late.state), []);
  assert.equal(wasSeen(late.state, 9), false);
  yichengPrompt(late, [9,8,7]);
  assert.deepEqual(yichengDisplayCards(late.state), [9,8,7]);
  assert.deepEqual(late.pile.top, []);
  assert.equal(wasSeen(late.state, 9), true);
  assert.equal(late.state.deckRemaining, 6);
  assert.deepEqual(late.state.cards[8].locations, [zoneKey(3)]);
  transfer(late, YICHENG, 3, 1, 3);
  assert.equal(late.state.pending.yicheng, undefined);
  assert.deepEqual(yichengDisplayCards(late.state), []);
  assert.deepEqual(late.pile.top, [9,8,7]);
  assert.equal(late.state.deckRemaining, 9);
});

test('Yi Cheng shows observed cards from a public transfer before any prompt and clears them at the next turn', () => {
  const r = recording();
  transfer(r, YICHENG, 1, 8, 1, { ToZoneParam: YICHENG, MoveType: 6, CardIDs: [0xffff] });
  transfer(r, YICHENG, 1, 8, 1, { ToZoneParam: YICHENG, MoveType: 6, CardIDs: [8] });
  assert.deepEqual(yichengDisplayCards(r.state), [8]);
  assert.equal(wasSeen(r.state, 8), true);
  assert.equal(wasSeen(r.state, 0xffff), false);
  assert.deepEqual(r.pile.top, []);
  r.send('MsgGameTurnNtf', { SeatID: 1, TurnCnt: 2 });
  assert.deepEqual(yichengDisplayCards(r.state), []);
  assert.equal(wasSeen(r.state, 8), true);
});

function firstYichengExchange() {
  const r = stackedPile();
  transfer(r, 0, 1, 5, 2, { ToID: 0, FromPosition: POSITION.bottom, MoveType: 1, CardIDs: [1,2] });
  yichengPrompt(r, [9,8]);
  transfer(r, YICHENG, 1, 3, 2, { MoveType: 6 });
  yichengPlacement(r, [9,1]);
  assert.deepEqual(r.pile.top, [7], 'an option or a layout broadcast does not put cards back into the pile');
  assert.deepEqual(yichengDisplayCards(r.state), [9,8]);
  transfer(r, YICHENG, 3, 5, 1, { ToID: 0, CardIDs: [8] });
  assert.deepEqual(yichengDisplayCards(r.state), [9]);
  transfer(r, YICHENG, 5, 3, 1, { FromID: 0, CardIDs: [1] });
  assert.deepEqual(yichengDisplayCards(r.state), [9,1]);
  return r;
}

test('Yi Cheng preserves the exchanged display slots on a normal return or cancellation of the second exchange', () => {
  for (const secondPrompt of [false, true]) {
    const r = firstYichengExchange();
    if (secondPrompt) {
      yichengPrompt(r, [9,1], 29);
      yichengPlacement(r, []);
      assert.deepEqual(r.pile.top, [7]);
    }
    transfer(r, YICHENG, 3, 1, 2);
    assert.deepEqual(r.pile.top, [9,1,7]);
    assert.deepEqual(yichengDisplayCards(r.state), []);
    assert.deepEqual(r.pile.bottom, [3,4,5]);
    assert.equal(r.state.deckRemaining, 7);
    assert.deepEqual(r.state.cards[8].locations, [zoneKey(5,0)]);
  }
});

test('Yi Cheng uses the confirmed full-hand placement order ahead of the untouched part of the deck', () => {
  for (const CardIDs of [[], [2,8]]) {
    const r = firstYichengExchange();
    yichengPrompt(r, [9,1], 29);
    yichengPlacement(r, [8,2]);
    assert.deepEqual(r.pile.top, [7]);
    transfer(r, YICHENG, 5, 1, 2, { FromID: 0, CardIDs });
    assert.deepEqual(yichengDisplayCards(r.state), []);
    transfer(r, YICHENG, 3, 5, 2, { ToID: 0, CardIDs: [9,1] });
    assert.deepEqual(r.pile.top, [8,2,7]);
    assert.deepEqual(r.pile.bottom, [3,4,5]);
    assert.equal(r.state.deckRemaining, 7);
    transfer(r, 0, 1, 5, 1, { FromPosition: POSITION.top, ToID: 1, MoveType: 1 });
    assert.deepEqual(r.state.moves.at(-1).ids, [8]);
    assert.deepEqual(r.pile.top, [2,7]);
  }
});

test('Yi Cheng does not invent a hidden order from known hand membership or a foreign or stale notice', () => {
  for (const endTurn of [false, true]) {
    const r = firstYichengExchange();
    yichengPrompt(r, [9,1], 29);
    yichengPlacement(r, [9,1]); // A late copy of the first display row.
    yichengPlacement(r, [8,2], { SeatID: 1 });
    yichengPlacement(r, [8,2], { isSend: true });
    if (endTurn) {
      yichengPlacement(r, [8,2]);
      r.send('MsgGameTurnNtf', { SeatID: 1, TurnCnt: 2 });
    }
    transfer(r, YICHENG, 5, 1, 2, { FromID: 0 });
    assert.deepEqual(r.state.moves.at(-1).ids, []);
    assert.deepEqual(r.pile.top, [null,null,7]);
    assert.deepEqual(r.pile.bottom, [3,4,5]);
  }
});

test('Yi Cheng handles proto-zero positions, LIFO return packets and notice-free single-card swaps', () => {
  for (const ToPosition of [undefined, POSITION.bottom, POSITION.unknown, POSITION.top]) {
    const r = stackedPile();
    transfer(r, 0, 1, 5, 2, { ToID: 0, FromPosition: POSITION.bottom, MoveType: 1, CardIDs: [1, 2] });
    // Lift without prior prompt (opponent/observer) and proto3 zero FromPosition.
    transfer(r, YICHENG, 1, 3, 2, { FromPosition: POSITION.bottom, MoveType: 6, CardIDs: [9, 8] });
    assert.deepEqual(r.pile.top, [7]);
    assert.deepEqual(r.pile.bottom, [3, 4, 5]);
    // Single-card swap without MsgClientOperateInGameNtf updates the replaced slot.
    transfer(r, YICHENG, 3, 5, 1, { ToID: 0, CardIDs: [8] });
    transfer(r, YICHENG, 5, 3, 1, { FromID: 0, CardIDs: [1] });
    transfer(r, YICHENG, 3, 1, 2, { ToPosition });
    assert.deepEqual(r.pile.top, [9, 1, 7]);
    assert.deepEqual(r.pile.bottom, [3, 4, 5]);
  }

  // Full-hand return with supplied LIFO CardIDs and no MsgClientOperateInGameNtf reverses to draw order.
  const lifo = firstYichengExchange();
  yichengPrompt(lifo, [9, 1], 29);
  transfer(lifo, YICHENG, 5, 1, 2, { FromID: 0, ToPosition: POSITION.bottom, CardIDs: [2, 8] });
  assert.deepEqual(lifo.pile.top, [8, 2, 7]);
  assert.deepEqual(lifo.pile.bottom, [3, 4, 5]);
  transfer(lifo, 0, 1, 5, 1, { FromPosition: POSITION.top, ToID: 1, MoveType: 1 });
  assert.deepEqual(lifo.state.moves.at(-1).ids, [8]);
  assert.deepEqual(lifo.pile.top, [2, 7]);

  // Multi-card swap without notice or prompt 29 never guesses slot permutation.
  const multi = stackedPile();
  transfer(multi, 0, 1, 5, 2, { ToID: 0, FromPosition: POSITION.bottom, MoveType: 1, CardIDs: [1, 2] });
  transfer(multi, YICHENG, 1, 3, 2, { MoveType: 6, CardIDs: [9, 8] });
  transfer(multi, YICHENG, 3, 5, 2, { ToID: 0, CardIDs: [9, 8] });
  transfer(multi, YICHENG, 5, 3, 2, { FromID: 0, CardIDs: [1, 2] });
  transfer(multi, YICHENG, 3, 1, 2, { ToPosition: POSITION.bottom });
  assert.deepEqual(multi.pile.top, [null, null, 7]);
});

const ZONGXUAN = 452, ZONGXUAN_PO = 3421;
function withThreeDiscards(discarder = 0) {
  const r = stackedPile();
  transfer(r, 0, 1, 5, 3, { FromPosition: POSITION.bottom, ToID: discarder, CardIDs: [1,2,3], MoveType: 1 });
  transfer(r, 0, 5, 2, 3, { FromID: discarder, CardIDs: [1,2,3], MoveType: 4 });
  return r;
}

function zongxuanCandidates(r, skill, ids) {
  if (skill === ZONGXUAN) transfer(r, skill, 2, 2, ids.length, { CardIDs: ids, MoveType: 21 });
  else r.send('GsCRoleOptTargetNtf', { SpellID: skill, SeatID: 0, SrcSeatID: 0, Type: 24, Params: ids });
}

test('Zongxuan returns discarded cards to the top in draw order for both versions', () => {
  for (const skill of [ZONGXUAN, ZONGXUAN_PO]) {
    for (const ToPosition of [undefined, POSITION.bottom, POSITION.top, POSITION.unknown]) {
      const r = withThreeDiscards(skill === ZONGXUAN_PO ? 1 : 0);
      zongxuanCandidates(r, skill, [1,2,3]);
      transfer(r, skill, 2, 1, 2, { ToPosition, CardIDs: [3,1], MoveType: 21 });
      assert.deepEqual(r.pile.top, [9,8,7]);
      assert.deepEqual(r.state.discardTurn, [1,2,3]);
      assert.equal(r.state.deckRemaining, 6);
      transfer(r, skill, 2, 1, 2, { ToPosition, CardIDs: [3,1] });
      assert.deepEqual(r.pile.top, [1,3,9,8,7]);
      assert.deepEqual(r.pile.bottom, [4,5]);
      assert.deepEqual(r.state.discardTurn, [2]);
      assert.equal(r.state.deckRemaining, 8);
      transfer(r, 0, 1, 5, 1, { FromPosition: POSITION.top, ToID: 1, MoveType: 1 });
      assert.deepEqual(r.state.moves.at(-1).ids, [1]);
      assert.deepEqual(r.pile.top, [3,9,8,7]);
    }
  }
});

test('Zongxuan can restore a masked singleton and keeps masked batch order unknown', () => {
  const singleton = withThreeDiscards();
  zongxuanCandidates(singleton, ZONGXUAN, [2]);
  transfer(singleton, ZONGXUAN, 2, 1, 1);
  assert.deepEqual(singleton.pile.top, [2,9,8,7]);
  assert.deepEqual(singleton.state.discardTurn, [1,3]);

  const batch = withThreeDiscards(1);
  zongxuanCandidates(batch, ZONGXUAN_PO, [1,3]);
  transfer(batch, ZONGXUAN_PO, 2, 1, 2);
  assert.deepEqual(batch.pile.top, [null,null,9,8,7]);
  assert.deepEqual(batch.pile.bottom, [4,5]);
  assert.deepEqual(batch.state.discardTurn, [2]);
  assert.deepEqual(batch.state.cards[3].locations, [zoneKey(1)]);

  const wholeDiscard = withThreeDiscards();
  transfer(wholeDiscard, ZONGXUAN, 2, 1, 3);
  assert.deepEqual(wholeDiscard.pile.top, [null,null,null,9,8,7]);
  assert.deepEqual(wholeDiscard.state.discardTurn, []);
});

test('Zongxuan does not use partial, stale or differently scoped candidates to identify a masked choice', () => {
  for (const prepare of [
    r => zongxuanCandidates(r, ZONGXUAN, [1,2]),
    r => zongxuanCandidates(r, ZONGXUAN_PO, [1]),
    r => transfer(r, ZONGXUAN, 2, 2, 1, { SrcSeatID: 1, CardIDs: [1], MoveType: 21 }),
    r => transfer(r, ZONGXUAN, 2, 2, 2, { CardIDs: [1,0], MoveType: 21 }),
    r => { zongxuanCandidates(r, ZONGXUAN, [1]); transfer(r, 0, 2, 5, 1, { ToID: 1, CardIDs: [2] }); },
    r => { zongxuanCandidates(r, ZONGXUAN, [1]); r.send('MsgGameTurnNtf', { SeatID: 1, TurnCnt: 2 }); },
  ]) {
    const r = withThreeDiscards();
    prepare(r);
    transfer(r, ZONGXUAN, 2, 1, 1);
    assert.deepEqual(r.state.moves.at(-1).ids, []);
    assert.deepEqual(r.pile.top, [null,9,8,7]);
  }
});

const ZHENHUAN = 7180;
test('Zhenhuan does not turn an intermediate display list into the next cards to draw', () => {
  for (const from of [3,8,10]) {
    const r = withThreeDiscards();
    transfer(r, ZHENHUAN, 2, from, 3, { CardIDs: [3,1,2] });
    transfer(r, ZHENHUAN, from, 1, 3, { CardIDs: [3,1,2] });
    assert.deepEqual(r.pile.top, [null,null,null,9,8,7]);
  }
});

test('Zhenhuan keeps batch membership but never treats packet or discard enumeration as draw order', () => {
  for (const CardIDs of [[3,1,2], [2,3,1], []]) {
    for (const [ToZone, ToPosition] of [[1,POSITION.top], [1,POSITION.bottom], [1,POSITION.unknown], [9,undefined]]) {
      const r = withThreeDiscards();
      transfer(r, ZHENHUAN, 2, ToZone, 3, { CardIDs, ToPosition });
      assert.deepEqual(r.pile.top, [null,null,null,9,8,7]);
      assert.deepEqual(r.pile.bottom, [4,5]);
      assert.equal(r.state.deckRemaining, 9);
      assert.deepEqual(r.state.discardTurn, []);
      for (const id of [1,2,3]) assert.deepEqual(r.state.cards[id].locations, [zoneKey(1)]);
      transfer(r, 0, 1, 5, 1, { FromPosition: POSITION.top, ToID: 1, MoveType: 1 });
      assert.deepEqual(r.state.moves.at(-1).ids, []);
      transfer(r, 0, 1, 5, 2, { FromPosition: POSITION.top, ToID: 1, MoveType: 1 });
      assert.deepEqual(r.pile.top, [9,8,7]);
      transfer(r, 0, 1, 5, 1, { FromPosition: POSITION.top, ToID: 1, MoveType: 1 });
      assert.deepEqual(r.state.moves.at(-1).ids, [9]);
    }
  }
});

test('Zhenhuan leaves an entirely unknown top blank until the game confirms cards', () => {
  const r = recording();
  transfer(r, 0, 1, 2, 3, { CardIDs: [3,2,1], FromPosition: POSITION.top });
  transfer(r, ZHENHUAN, 2, 1, 3, { CardIDs: [2,3,1], ToPosition: POSITION.top, MoveType: 21 });
  assert.equal(r.state.deckRemaining, 6);
  assert.deepEqual(r.state.discardTurn, [3,2,1]);
  transfer(r, ZHENHUAN, 2, 1, 2, { CardIDs: [2,3], ToPosition: POSITION.top });
  assert.deepEqual(r.pile.top, []);
  assert.deepEqual(r.state.discardTurn, [1]);
  transfer(r, ZHENHUAN, 2, 1, 1, { CardIDs: [1] });
  assert.deepEqual(r.pile.top, [1]);
  r.send('decodeGameDealPileTopCardList', { IsResume: true, list_card_id: [1,3,2] });
  assert.deepEqual(r.pile.top, [1,3,2]);
});
