import test from 'node:test';
import assert from 'node:assert/strict';
import { projectMessage } from '../src/core/protocol.js';
import { initialState, reduce, zoneKey, POSITION } from '../src/plugins/cards/model.js';

function recording() {
  let state = initialState(), seq = 0;
  const send = (type, payload) => state = reduce(state, { type, payload: projectMessage(type, payload), seq: ++seq });
  send('MsgGamePlayCardNtf', { CardList: [1,2,3,4,5,6,7,8,9] });
  return { send, get state() { return state; }, get pile() { return state.zones[zoneKey(1)]; } };
}
const SIQI = 3543, QIAOZHI = 3544;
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
  ]) {
    const r = recording(); r.send('GsCRoleOptTargetNtf', payload);
    assert.deepEqual(r.pile.top, []); assert.deepEqual(r.pile.bottom, []);
  }
});
