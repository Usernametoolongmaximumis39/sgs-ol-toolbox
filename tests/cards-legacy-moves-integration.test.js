import test from 'node:test';
import assert from 'node:assert/strict';
import { projectMessage } from '../src/core/protocol.js';
import { initialState, reduce, zoneKey, POSITION } from '../src/plugins/cards/model.js';

function game() {
  let state = initialState(), seq = 0;
  const send = (type, payload) => state = reduce(state, { type, payload: type.startsWith('toolbox:') ? payload : projectMessage(type, payload), seq: ++seq, sessionId: 'integration' });
  send('MsgGamePlayCardNtf', { CardList: [1, 2, 3, 4, 5, 6] });
  return { send, get state() { return state; } };
}
const move = (SpellID, FromZone, ToZone, CardCount, extra = {}) => ({ SpellID, FromZone, ToZone, CardCount, CardIDs: [], FromID: 1, ToID: 0, SrcSeatID: 0, MoveType: 15, ...extra });

test('Projected friend-hand Cards alias and later qi result retain only declared initial owners', () => {
  const g = game();
  g.send('ClientHappyGetFriendHandcardRep', { ProtoObj: { seatId: 1, Cards: [1, 2], error_id: 0 } });
  assert.equal(g.state.cards[1].qiOwner, undefined, 'ordinary friend visibility is not qi');
  g.send('CGsRoleSpellOptRep', { SpellID: 0, Type: 72, Datas: [1] });
  assert.equal(g.state.cards[1].qiOwner, 1);
  assert.equal(g.state.cards[2].qiOwner, undefined);
  g.send('PubGsCMoveCard', move(0, 5, 2, 2, { CardIDs: [1, 2] }));
  g.send('SmsgGamePlayerDead', { SeatID: 1, MurSeatID: 0 });
  g.send('PubGsCMoveCard', move(3731, 2, 5, 1));
  assert.deepEqual(g.state.moves.at(-1).ids, [1]);
  assert.deepEqual(g.state.cards[1].locations, [zoneKey(5, 0)]);
});

test('Projected ordinary, failed and late friend-hand responses cannot establish qi owners', () => {
  for (const mode of ['ordinary', 'failed', 'late']) {
    const g = game();
    if (mode === 'late') g.send('MsgGameTurnNtf', { SeatID: 0, TurnCnt: 3 });
    g.send('ClientHappyGetFriendHandcardRep', { SeatID: 1, CardIDs: [1, 2], error_id: mode === 'failed' ? 9 : 0 });
    if (mode !== 'ordinary') g.send('CGsRoleSpellOptRep', { SpellID: 0, Type: 72, Datas: [1] });
    assert.equal(g.state.cards[1].qiOwner, undefined, mode);
    g.send('PubGsCMoveCard', move(0, 5, 2, 2, { CardIDs: [1, 2] }));
    g.send('SmsgGamePlayerDead', { SeatID: 1, MurSeatID: 0 });
    g.send('PubGsCMoveCard', move(0, 2, 5, 1));
    assert.deepEqual(g.state.moves.at(-1).ids, [], mode);
  }
});

test('A journal gap invalidates qi correlation even when old diagnostic tags remain', () => {
  const g = game();
  g.send('ClientHappyGetFriendHandcardRep', { SeatID: 1, CardIDs: [1, 2] });
  g.send('CGsRoleSpellOptRep', { SpellID: 0, Type: 72, Datas: [1] });
  g.send('toolbox:gap', { reason: 'lost packets' });
  g.send('PubGsCMoveCard', move(0, 5, 2, 2, { CardIDs: [1, 2] }));
  g.send('SmsgGamePlayerDead', { SeatID: 1, MurSeatID: 0 });
  g.send('PubGsCMoveCard', move(0, 2, 5, 1));
  assert.deepEqual(g.state.moves.at(-1).ids, []);
});

function wengua(g, destination, { equipment = false, knownGift = true } = {}) {
  g.send('MsgGameTurnNtf', { SeatID: 0, TurnCnt: 1 });
  const pickedCards = knownGift ? [1] : [1, 2];
  g.send('PubGsCMoveCard', move(0, 1, equipment ? 6 : 5, pickedCards.length, {
    FromID: 255, ToID: 0, FromPosition: POSITION.top, CardIDs: pickedCards,
  }));
  g.send('PubGsCMoveCard', move(780, equipment ? 6 : 5, 5, 1, {
    FromID: 0, ToID: 1, CardIDs: knownGift ? [1] : [],
  }));
  g.send('PubGsCMoveCard', move(780, 5, 1, 1, {
    FromID: 1, ToID: 255, FromPosition: POSITION.unknown, ToPosition: destination,
  }));
}

test('Wengua leaves a known gift at either end while the recipients draw hidden cards from the other end', () => {
  for (const [side, opposite] of [['bottom', 'top'], ['top', 'bottom']]) {
    const g = game();
    const pile = zoneKey(1);
    wengua(g, POSITION[side], { equipment: side === 'top' });
    assert.deepEqual(g.state.zones[pile][side], [1], 'placement must establish the correct end');
    for (const recipient of [0, 1]) {
      g.send('PubGsCMoveCard', move(780, 1, 5, 1, {
        FromID: 255, ToID: recipient, FromPosition: POSITION[opposite],
      }));
      assert.deepEqual(g.state.moves.at(-1).ids, []);
      assert.deepEqual(g.state.zones[pile][side], [1]);
      assert.deepEqual(g.state.cards[1].locations, [pile]);
    }
    g.send('PubGsCMoveCard', move(0, 1, 5, 1, {
      FromID: 255, ToID: 2, FromPosition: POSITION[side],
    }));
    assert.deepEqual(g.state.zones[pile][side], []);
    assert.deepEqual(g.state.cards[1].locations, [zoneKey(5, 2)]);
  }
});

test('Wengua tracks an already known drawn card while preserving the opposite pile end', () => {
  const g = game();
  wengua(g, POSITION.bottom);
  g.send('decodeGameDealPileTopCardList', { IsResume: true, list_card_id: [2] });
  g.send('PubGsCMoveCard', move(780, 1, 5, 1, {
    FromID: 255, ToID: 1, FromPosition: POSITION.top,
  }));
  assert.deepEqual(g.state.cards[2].locations, [zoneKey(5, 1)]);
  assert.deepEqual(g.state.zones[zoneKey(1)].bottom, [1]);
});

test('Wengua uses a confirmed placement end even when the gift identity is unknown', () => {
  const g = game();
  g.send('decodeGameDealPileTopCardList', { IsResume: true, list_card_id: [3, 4, 5] });
  wengua(g, POSITION.bottom, { knownGift: false });
  assert.deepEqual(g.state.moves.at(-1).ids, []);
  assert.deepEqual(g.state.zones[zoneKey(1)].top, [5]);
  assert.deepEqual(g.state.zones[zoneKey(1)].bottom, [null]);
});

function jieli(g) {
  g.send('PubGsCMoveCard', move(3483, 1, 10, 2, { FromID: 255, ToID: 1, CardIDs: [1, 2], FromPosition: POSITION.top }));
  g.send('PubGsCMoveCard', move(0, 1, 5, 1, { FromID: 255, ToID: 1, CardIDs: [3] }));
  g.send('PubGsCMoveCard', move(3483, 5, 10, 1, { FromID: 1, ToID: 1, CardIDs: [3] }));
  g.send('PubGsCMoveCard', move(3483, 10, 1, 2, { FromID: 1, ToID: 255, FromPosition: POSITION.unknown, ToPosition: POSITION.top }));
}
test('Projected Jieli consecutive final hand identifies returned set without inventing order', () => {
  const g = game(); jieli(g);
  g.send('PubGsCMoveCard', move(3483, 10, 5, 1, { FromID: 1, ToID: 1, CardIDs: [2] }));
  for (const id of [1, 3]) assert.deepEqual(g.state.cards[id].locations, [zoneKey(1)]);
  assert.deepEqual(g.state.zones[zoneKey(1)].top, []);
});
test('An intervening unrelated move cancels Jieli delayed return inference', () => {
  const g = game(); jieli(g);
  g.send('PubGsCMoveCard', move(0, 1, 5, 1, { FromID: 255, ToID: 0, CardIDs: [4] }));
  g.send('PubGsCMoveCard', move(3483, 10, 5, 1, { FromID: 1, ToID: 1, CardIDs: [2] }));
  assert.notDeepEqual(g.state.cards[1].locations, [zoneKey(1)]);
  assert.notDeepEqual(g.state.cards[3].locations, [zoneKey(1)]);
});

function guanxu(entry, { deeper = [], hand = [20, 21, 22] } = {}) {
  let state = initialState(), seq = 0;
  const send = (type, payload) => state = reduce(state, { type, payload: type.startsWith('toolbox:') ? payload : projectMessage(type, payload), seq: ++seq, sessionId: 'guanxu' });
  send('MsgGamePlayCardNtf', { CardList: Array.from({ length: 22 }, (_, index) => index + 1) });
  if (deeper.length) send('decodeGameDealPileTopCardList', { IsResume: true, list_card_id: [14, 13, 12, 11, 10, ...deeper] });
  send('GsCRoleOptTargetNtf', { SpellID: 987, Type: 29, Param: 1, SrcSeatID: 0, TargetSeatID: 1, Params: [5, hand.length, 10, 11, 12, 13, 14, ...hand] });
  send('PubGsCMoveCard', move(987, 1, 10, 5, { FromID: 255, ToID: 0, FromPosition: POSITION.top, CardIDs: entry }));
  send('PubGsCMoveCard', move(987, 5, 10, 1, { FromID: 1, ToID: 0, CardIDs: [20] }));
  return { send, get state() { return state; } };
}

test('GuanXu records the window block top-first before any exchange', () => {
  let state = initialState(), seq = 0;
  const send = (type, payload) => state = reduce(state, { type, payload: type.startsWith('toolbox:') ? payload : projectMessage(type, payload), seq: ++seq, sessionId: 'guanxu' });
  send('MsgGamePlayCardNtf', { CardList: Array.from({ length: 22 }, (_, index) => index + 1) });
  send('GsCRoleOptTargetNtf', { SpellID: 987, Type: 29, Param: 1, SrcSeatID: 0, TargetSeatID: 1, Params: [5, 3, 10, 11, 12, 13, 14, 20, 21, 22] });
  assert.deepEqual(state.zones[zoneKey(1)].top, [14, 13, 12, 11, 10]);
  send('PubGsCMoveCard', move(987, 1, 10, 5, { FromID: 255, MoveType: 21, CardIDs: [10, 11, 12, 13, 14] }));
  assert.equal(state.deckRemaining, 22);
  assert.deepEqual(state.zones[zoneKey(1)].top, [14, 13, 12, 11, 10]);
  send('PubGsCMoveCard', move(0, 1, 5, 1, { FromID: 255, FromPosition: POSITION.top, ToID: 1, MoveType: 1 }));
  assert.deepEqual(state.moves.at(-1).ids, [14]);
});

test('HeZhong uses the current top when Fei Yi goes down to one card during the exchange or after the discard', () => {
  const pileKey = zoneKey(1), feiYi = zoneKey(5, 1);
  for (const duringExchange of [true, false]) {
    const hand = duringExchange ? [20, 21] : [20, 21, 22, 19];
    const g = guanxu([14, 13, 12, 11, 10], { deeper: [9, 8], hand });
    const hezhongDraw = expected => {
      assert.equal(g.state.zones[feiYi].count, 1);
      g.send('PubGsCMoveCard', move(3329, 1, 5, 1, { FromID: 255, FromPosition: POSITION.top, ToID: 1, MoveType: 1 }));
      assert.deepEqual(g.state.moves.at(-1).ids, [expected]);
      assert.deepEqual(g.state.cards[expected].locations, [feiYi]);
    };
    assert.deepEqual(g.state.zones[pileKey].top, [9, 8]);
    if (duringExchange) {
      hezhongDraw(9);
      assert.deepEqual(g.state.cards[14].locations, [zoneKey(10, 0)]);
    }
    g.send('CGsRoleSpellOptRep', { SpellID: 987, SeatID: 0, Type: 12, Datas: [2, 5, 0] });
    g.send('PubGsCMoveCard', move(987, 10, 5, 1, { FromID: 0, ToID: 1, CardIDs: [12] }));
    g.send('PubGsCMoveCard', move(987, 10, 1, 5, { FromID: 0, ToID: 255, ToPosition: POSITION.top }));
    if (duringExchange) {
      assert.deepEqual(g.state.zones[pileKey].top, [14, 13, 20, 11, 10, 8]);
    } else {
      g.send('PubGsCMoveCard', move(987, 5, 2, 3, { FromID: 1, ToID: 255, CardIDs: [12, 21, 22] }));
      hezhongDraw(14);
      assert.deepEqual(g.state.zones[pileKey].top, [13, 20, 11, 10, 9, 8]);
    }
  }
});

test('GuanXu returns the swapped hand card to the vacated pile slot', () => {
  for (const entry of [[14, 13, 12, 11, 10], [10, 11, 12, 13, 14]]) {
    const g = guanxu(entry);
    g.send('CGsRoleSpellOptRep', { SpellID: 987, SeatID: 0, Type: 12, Datas: [2, 5, 0] });
    g.send('PubGsCMoveCard', move(987, 10, 5, 1, { FromID: 0, ToID: 1, CardIDs: [12] }));
    g.send('PubGsCMoveCard', move(987, 10, 1, 5, { FromID: 0, ToID: 255, FromPosition: POSITION.unknown, ToPosition: POSITION.top }));
    assert.deepEqual(g.state.zones[zoneKey(1)].top, [14, 13, 20, 11, 10], `entry ${entry}`);
  }
});

test('GuanXu without drag coordinates never fabricates a returned order', () => {
  const g = guanxu([14, 13, 12, 11, 10]);
  g.send('PubGsCMoveCard', move(987, 10, 5, 1, { FromID: 0, ToID: 1, CardIDs: [12] }));
  g.send('PubGsCMoveCard', move(987, 10, 1, 5, { FromID: 0, ToID: 255, FromPosition: POSITION.unknown, ToPosition: POSITION.top }));
  assert.deepEqual(g.state.zones[zoneKey(1)].top.filter(id => id > 0), []);
});

test('Jieli preserves target unshown hand cards, deeper top cards, 1-card deferred fill, cancel and LIFO returns', () => {
  let state = initialState(), seq = 0;
  const send = (type, payload) => state = reduce(state, { type, payload: projectMessage(type, payload), seq: ++seq, sessionId: 'jieli-full' });
  send('MsgGamePlayCardNtf', { CardList: [1, 2, 3, 4, 5, 6, 7, 8, 9] });
  // Seat 1 has known hand [8, 9]; deck top is known as [1, 2, 3, 4].
  send('PubGsCMoveCard', move(0, 1, 5, 2, { FromID: 255, ToID: 1, FromPosition: POSITION.top, CardIDs: [8, 9] }));
  send('decodeGameDealPileTopCardList', { IsResume: true, list_card_id: [1, 2, 3, 4] });
  // Jieli reveals only target's longest-name subset [8] and top 2 [1, 2].
  send('GsCRoleOptTargetNtf', { SpellID: 3483, Type: 28, Param: 1, SrcSeatID: 0, TargetSeatID: 1, Params: [2, 1, 1, 2, 8] });
  assert.deepEqual(state.zones[zoneKey(1)].top, [1, 2, 3, 4], 'Jieli reveal preserves deeper known top cards');
  assert.deepEqual(state.cards[9].locations, [zoneKey(5, 1)], 'Jieli subset reveal must not erase target other known hand cards');
  assert.equal(state.zones[zoneKey(5, 1)].count, 2, 'Jieli subset reveal must not shrink target hand count');

  // Cancel path (no 5 -> 10 exchange): untouched cards return to top even with ToPosition=0.
  send('PubGsCMoveCard', move(3483, 1, 10, 2, { FromID: 255, ToID: 1, FromPosition: POSITION.unknown }));
  assert.deepEqual(state.zones[zoneKey(1)].top, [3, 4]);
  send('PubGsCMoveCard', move(3483, 10, 1, 2, { FromID: 1, ToID: 255, FromPosition: POSITION.unknown, ToPosition: POSITION.bottom }));
  assert.deepEqual(state.zones[zoneKey(1)].top, [1, 2, 3, 4]);

  // 1-card deferred swap resolves pile.top[0] ahead of deeper [2, 3, 4].
  send('PubGsCMoveCard', move(3483, 1, 10, 1, { FromID: 255, ToID: 1, FromPosition: POSITION.unknown, CardIDs: [1] }));
  send('PubGsCMoveCard', move(3483, 5, 10, 1, { FromID: 1, ToID: 1, CardIDs: [8] }));
  send('PubGsCMoveCard', move(3483, 10, 1, 1, { FromID: 1, ToID: 255, FromPosition: POSITION.unknown, ToPosition: POSITION.unknown }));
  assert.deepEqual(state.zones[zoneKey(1)].top, [null, 2, 3, 4]);
  send('PubGsCMoveCard', move(3483, 10, 5, 1, { FromID: 1, ToID: 1, CardIDs: [1] }));
  assert.deepEqual(state.zones[zoneKey(1)].top, [8, 2, 3, 4]);

  // Supplied multi-card LIFO return reverses to draw order ahead of deeper [3, 4].
  send('PubGsCMoveCard', move(3483, 1, 10, 2, { FromID: 255, ToID: 1, FromPosition: POSITION.unknown }));
  send('PubGsCMoveCard', move(3483, 10, 1, 2, { FromID: 1, ToID: 255, ToPosition: POSITION.bottom, CardIDs: [8, 2] }));
  assert.deepEqual(state.zones[zoneKey(1)].top, [2, 8, 3, 4]);
});

test('TianHou2025 handles TargetSeatID=255, top-first order, cancel, 1-card swap and OPT_SKILL_FLAG2', () => {
  for (const handOutFirst of [true, false]) {
    let state = initialState(), seq = 0;
    const send = (type, payload) => state = reduce(state, { type, payload: projectMessage(type, payload), seq: ++seq, sessionId: `th-${handOutFirst}` });
    send('MsgGamePlayCardNtf', { CardList: [1, 2, 3, 4, 5, 6, 7, 8, 9] });
    send('PubGsCMoveCard', move(0, 1, 5, 2, { FromID: 255, ToID: 0, FromPosition: POSITION.top, CardIDs: [8, 9] }));
    send('decodeGameDealPileTopCardList', { IsResume: true, list_card_id: [1, 2, 3, 4] });
    // Real server sends TargetSeatID=255 for self-only TianHou2025.
    send('GsCRoleOptTargetNtf', { SpellID: 3903, Type: 28, Param: 0, SeatID: 0, SrcSeatID: 0, TargetSeatID: 255, Params: [3, 2, 1, 2, 3, 8, 9] });
    assert.deepEqual(state.zones[zoneKey(1)].top, [1, 2, 3, 4]);
    assert.deepEqual(state.cards[8].locations, [zoneKey(5, 0)]);

    // Lift top 3 with bottom-to-top CardIDs and swap 1 card (2 <-> 8).
    send('PubGsCMoveCard', move(3903, 1, 10, 3, { FromID: 255, ToID: 0, FromPosition: POSITION.unknown, CardIDs: [3, 2, 1] }));
    assert.deepEqual(state.zones[zoneKey(1)].top, [4]);
    send('PubGsCMoveCard', move(3903, 5, 10, 1, { FromID: 0, ToID: 0, CardIDs: [8] }));
    if (handOutFirst) {
      send('PubGsCMoveCard', move(3903, 10, 5, 1, { FromID: 0, ToID: 0, CardIDs: [2] }));
      send('PubGsCMoveCard', move(3903, 10, 1, 3, { FromID: 0, ToID: 255, FromPosition: POSITION.unknown, ToPosition: POSITION.bottom }));
    } else {
      send('PubGsCMoveCard', move(3903, 10, 1, 3, { FromID: 0, ToID: 255, FromPosition: POSITION.unknown, ToPosition: POSITION.bottom }));
      send('PubGsCMoveCard', move(3903, 10, 5, 1, { FromID: 0, ToID: 0, CardIDs: [2] }));
    }
    assert.deepEqual(state.zones[zoneKey(1)].top, [1, 8, 3, 4]);
    assert.deepEqual(state.cards[2].locations, [zoneKey(5, 0)]);

    // OPT_SKILL_FLAG2 (Type 29) confirms the post-exchange watched top 3 cards.
    send('GsCRoleOptTargetNtf', { SpellID: 3903, Type: 29, SeatID: 0, SrcSeatID: 0, Params: [0, 1, 8, 3] });
    assert.deepEqual(state.zones[zoneKey(1)].top, [1, 8, 3, 4]);
    send('PubGsCMoveCard', move(0, 1, 5, 1, { FromID: 255, ToID: 1, FromPosition: POSITION.top, MoveType: 1 }));
    assert.deepEqual(state.moves.at(-1).ids, [1]);
    assert.deepEqual(state.zones[zoneKey(1)].top, [8, 3, 4]);
  }

  // Cancel path restores original top-first order ahead of deeper card 4.
  let state = initialState(), seq = 0;
  const send = (type, payload) => state = reduce(state, { type, payload: projectMessage(type, payload), seq: ++seq, sessionId: 'th-cancel' });
  send('MsgGamePlayCardNtf', { CardList: [1, 2, 3, 4, 5, 6] });
  send('decodeGameDealPileTopCardList', { IsResume: true, list_card_id: [1, 2, 3, 4] });
  send('PubGsCMoveCard', move(3903, 1, 10, 3, { FromID: 255, ToID: 0, FromPosition: POSITION.unknown, CardIDs: [3, 2, 1] }));
  send('PubGsCMoveCard', move(3903, 10, 1, 3, { FromID: 0, ToID: 255, FromPosition: POSITION.unknown, ToPosition: POSITION.unknown }));
  assert.deepEqual(state.zones[zoneKey(1)].top, [1, 2, 3, 4]);
});

test('Classic TianHou (3245), GuanXu (987) cancel and QuanBian (7011) LIFO returns preserve top order', () => {
  let state = initialState(), seq = 0;
  const send = (type, payload) => state = reduce(state, { type, payload: projectMessage(type, payload), seq: ++seq, sessionId: 'other-top' });
  send('MsgGamePlayCardNtf', { CardList: [1, 2, 3, 4, 5, 6, 7, 8] });
  send('decodeGameDealPileTopCardList', { IsResume: true, list_card_id: [1, 2, 3, 4] });

  // Classic TianHou (3245) peeks top card and displays top card in place.
  send('GsCRoleOptTargetNtf', { SpellID: 3245, Type: 28, SrcSeatID: 0, Params: [1] });
  assert.deepEqual(state.zones[zoneKey(1)].top, [1, 2, 3, 4]);
  send('PubGsCMoveCard', move(3245, 1, 1, 1, { FromID: 255, ToID: 255, FromPosition: POSITION.bottom, ToPosition: POSITION.bottom, CardIDs: [5], MoveType: 21 }));
  assert.deepEqual(state.zones[zoneKey(1)].top, [5, 2, 3, 4]);

  // GuanXu cancel without exchange restores original top-first order even with ToPosition=0.
  send('GsCRoleOptTargetNtf', { SpellID: 987, Type: 29, Param: 1, SrcSeatID: 0, TargetSeatID: 1, Params: [2, 1, 2, 5, 8] });
  assert.deepEqual(state.zones[zoneKey(1)].top, [5, 2, 3, 4]);
  send('PubGsCMoveCard', move(987, 1, 10, 2, { FromID: 255, ToID: 0, FromPosition: POSITION.unknown, CardIDs: [2, 5] }));
  assert.deepEqual(state.zones[zoneKey(1)].top, [3, 4]);
  send('PubGsCMoveCard', move(987, 10, 1, 2, { FromID: 0, ToID: 255, ToPosition: POSITION.bottom }));
  assert.deepEqual(state.zones[zoneKey(1)].top, [5, 2, 3, 4]);

  // QuanBian (7011) LIFO return reverses to top-first ahead of deeper card 4.
  send('PubGsCMoveCard', move(7011, 1, 8, 3, { FromID: 255, ToID: 0, FromPosition: POSITION.unknown, CardIDs: [3, 2, 5] }));
  send('PubGsCMoveCard', move(7011, 8, 5, 1, { FromID: 0, ToID: 0, CardIDs: [2] }));
  send('PubGsCMoveCard', move(7011, 8, 1, 2, { FromID: 0, ToID: 255, ToPosition: POSITION.bottom, CardIDs: [5, 3] }));
  assert.deepEqual(state.zones[zoneKey(1)].top, [3, 5, 4]);
});
