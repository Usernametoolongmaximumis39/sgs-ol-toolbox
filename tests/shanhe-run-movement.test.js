import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { setTimeout as flush } from 'node:timers/promises';
import { ResourceScope } from '../src/core/resources.js';
import { createPluginNative } from '../src/core/plugin-native.js';
import { action } from '../src/shared/stats/recorder-events.js';
import { openingMultiplier } from '../src/shared/stats/landlord.js';
import { createRecorder } from '../src/shared/stats/recorder.js';

const sample = {
  FromZone: 5,
  ToZone: 2,
  FromID: 1,
  ToID: 0,
  CardCount: 2,
  CardIDs: [101, { Card: { CardID: 104 } }],
};
const project = (p, extended = true, ai3 = true) => action('PubGsCMoveCard', p, extended, null, ai3);
const detail = (from, to) => [[11, 1, 0, from, to, 2, 101, 104]];
const count = (from, to, n = 2) => [[11, 1, 0, from, to, n]];

test('AI-3 requires its separate grant and a public destination, old grants retain their boundaries', () => {
  for (const from of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
    for (const to of [2, 3, 6, 7]) {
      const p = { ...sample, FromZone: from, ToZone: to };
      const previous = [2, 3, 6, 7].includes(from) ? detail(from, to) : count(from, to);
      assert.deepEqual(project(p), detail(from, to));
      assert.deepEqual(project(p, true, false), previous);
      assert.deepEqual(action('PubGsCMoveCard', p, true), previous);
      assert.deepEqual(project(p, false, true), count(from, to));
      assert.deepEqual(action('PubGsCMoveCard', p), count(from, to));
    }
  }
  for (const to of [0, 1, 4, 5, 8, 9, 10, 11, 12, 255]) {
    let reads = 0;
    const move = {
      ...sample,
      FromZone: 3,
      ToZone: to,
      get CardIDs() {
        reads++;
        return [101, 104];
      },
    };
    assert.deepEqual(project(move), count(3, to));
    assert.equal(reads, 0);
  }
});

test('nested display-only moves, masks and contradictory fields veto even an outer public packet', () => {
  let reads = 0;
  const move = {
    ...sample,
    FromZone: 6,
    MoveType: 8,
    get CardIDs() {
      reads++;
      return [101, 104];
    },
  };
  for (const detail of [
    { MoveType: 21 },
    { moveType: 21 },
    { move_type: '21' },
    { MoveType: 6 },
    { ToZone: 5 },
    { toZone: 8 },
    { to_zone: 11 },
    { from_zone: 5 },
    { to_id: 2 },
    { fromId: 0 },
    { cardCount: 1 },
    { card_count: 34 },
    { IsHide: true },
    { visible: false },
    { isHidden: 1 },
    { is_hide: 1 },
    { IsShow: false },
    { is_visible: 0 },
    { alpha: 0 },
  ]) {
    for (const nested of [{ Protocol: { Data: { ProtoObj: detail } } }, { msg: { protocol: { data: detail } } }]) {
      const payload = Object.assign(Object.create(move), nested);
      for (const v3 of [true, false]) assert.deepEqual(project(payload, true, v3), count(6, 2));
    }
  }
  for (const name of ['MoveType', 'moveType', 'move_type']) {
    const first = Object.create(move);
    Object.defineProperty(first, name, { value: 21 });
    assert.deepEqual(project(first), count(6, 2));
  }
  assert.equal(reads, 0);
});

test('a verified classic deal records the opening value once and applies only the current grant', async () => {
  for (const model of [148, 149])
    for (const ai3 of [true, false]) {
      const scope = new ResourceScope(),
        bus = new EventEmitter(),
        records = [];
      const scene = { SceneName: 'GameScene', ModeID: model, GroupID: 3, Multiple: 2 };
      const proxy = {
        on: (type, owner, fn) => bus.on(type, fn),
        off: (type, owner, fn) => bus.off(type, fn),
      };
      const self = { Index: 0, IsSelf: true };
      const game = {
        getSelf: () => ({ ClientId: 101 }),
        getScene: () => scene,
        getServerProxy: () => proxy,
        getSelfSeatUI: () => ({ Seat: self }),
        getClass: (name) => (name === 'GameContext' ? { GetSeatByUserId: () => self } : null),
        getSnapshot: () => ({ selfSeatId: 0, handCardIds: [99], inGame: true }),
      };
      const ctx = { game, scope };
      ctx.native = createPluginNative(ctx);
      const rec = createRecorder(
        ctx,
        () => true,
        (record) => records.push(record),
        () => 1234,
        true,
        ai3
      );
      try {
        bus.emit('ClientSitdownRep', { Result: 1, TypeID: model, GroupID: 3, SeatID: 0 });
        bus.emit('GsCModifyUserseatNtf', { IsGameStart: true });
        bus.emit('SmsgGameSetCharacter', {
          Infos: [0, 1, 2].map((SeatID) => ({ SeatID, CharacterID: 10 + SeatID })),
        });
        bus.emit('MsgGamePlayCardNtf', { CardList: [55] });
        scene.Multiple = 10;
        bus.emit('MsgGameTurnNtf', { SeatID: 0, TurnCnt: 1 });
        bus.emit('PubGsCUseCard', { SeatID: 0, CardID: 99 });
        bus.emit('PubGsCMoveCard', sample);
        bus.emit('PubGsCMoveCard', { ...sample, Protocol: { move_type: 21 } });
        bus.emit('MsgGameOver', {
          ModeType: model,
          GoupID: 3,
          GameModel: 33,
          Players: [0, 1, 2].map((SeatID) => ({ SeatID, Result: SeatID ? 1 : 0 })),
        });
        rec.settle(rec.mark(), 35, 0, 0, 1234, 0);
        await flush();
        assert.equal(records.length, 1);
        assert.deepEqual(
          records[0].events.filter(([kind]) => kind === 19),
          ai3 ? [[19, 0, 2]] : []
        );
        assert.deepEqual(
          records[0].events.filter(([kind]) => kind === 11),
          [...(ai3 ? detail(5, 2) : count(5, 2)), ...count(5, 2)]
        );
      } finally {
        rec.dispose();
        scope.dispose();
      }
    }
});

test('movement never reads hand_cards, including the legacy count fallback and nested aliases', () => {
  let reads = 0;
  function trap(object) {
    Object.defineProperty(object, 'hand_cards', {
      enumerable: true,
      get() {
        reads++;
        throw Error('private');
      },
    });
    return object;
  }
  const packet = trap({ ...sample, Protocol: { Data: { ProtoObj: trap({}) } } });
  assert.deepEqual(project(packet), detail(5, 2));
  delete packet.CardIDs;
  assert.deepEqual(project(packet), count(5, 2));
  delete packet.CardCount;
  for (const v3 of [true, false]) {
    for (const extended of [true, false]) assert.equal(project(packet, extended, v3), null);
  }
  packet.CardIDs = [101, 104];
  assert.deepEqual(project(packet), count(5, 2));
  assert.equal(reads, 0);
});

test('only a complete, unambiguous, positive list with an explicit matching count qualifies', () => {
  const aliases = { from_zone: 5, toZone: 2, from_id: 1, toId: 0, card_count: 2, card_ids: [101, 104] };
  assert.deepEqual(project({ Protocol: { Data: { ProtoObj: aliases } } }), detail(5, 2));
  assert.deepEqual(project({ ...sample, data: { protoObj: aliases } }), detail(5, 2));
  for (const cards of [
    [101],
    [101, 104, 105],
    [101, 101],
    [101, -1],
    [0, 104],
    ['101', 104],
    [1.5, 104],
    [2147483648, 104],
    [101, { CardID: 104, CardId: 111 }],
    [101, { CardID: 104, isHidden: true }],
    [101, { Card: { CardID: 104, IsVisible: false } }],
    [101, { CardID: 104, card: { IsHide: true } }],
  ])
    assert.deepEqual(project({ ...sample, CardIDs: cards }), count(5, 2));
  assert.deepEqual(project({ ...sample, Protocol: { card_ids: [104, 101] } }), count(5, 2));
  assert.deepEqual(project({ ...sample, CardCount: undefined }), count(5, 2));
  assert.deepEqual(project({ ...sample, CardCount: 0 }), count(5, 2, 0));
  for (const n of [1, 34, 35]) {
    const ids = Array.from({ length: n }, (_, i) => i + 1);
    const row = count(5, 2, n)[0];
    assert.deepEqual(project({ ...sample, CardCount: n, CardIDs: ids }), [n > 34 ? row : [...row, ...ids]]);
  }
  const cycle = { ...sample };
  cycle.Protocol = cycle;
  assert.deepEqual(project(cycle), detail(5, 2));
});

const context = (scene, gc = {}, extra = {}) => ({
  game: { getScene: () => scene, getClass: () => gc, ...extra },
});
test('classic 148/3 and 149/3 record only an actual opening multiplier from the current scene', () => {
  for (const model of [148, 149]) {
    for (const key of ['Multiple', 'multiple']) {
      for (const n of [1, 3, 65535]) {
        const scene = { SceneName: 'GameScene', ModeID: model, GroupID: 3, [key]: n };
        assert.deepEqual(openingMultiplier(context(scene), 2, model), [[19, 2, n]]);
      }
    }
  }
});
test('no inferred bid, alternate poker table, wrong room, replay, hidden or conflicting multiplier', () => {
  const base = { SceneName: 'GameScene', ModeID: 148, GroupID: 3, Multiple: 3 };
  for (const bad of [0, -1, 65536, 0.5, NaN, '3', true, undefined]) {
    assert.deepEqual(openingMultiplier(context({ ...base, Multiple: bad }), 0, 148), []);
  }
  for (const patch of [
    { Multiple: undefined, score: 3 },
    { multiple: 1 },
    { IsHide: 1 },
    { visible: false },
    { GroupID: 2 },
    { ModeID: 149 },
    { ModeType: 175 },
    { IsViewer: true },
    { isReconnecting: true },
    { SceneName: 'HallScene' },
    { SceneName: 'PokerTableGameScene' },
    { SceneName: 'DouDiZhu2023GameScene' },
    { rc: { TableSetting: { Model: 132 } } },
    { gameManager: { IsGameOver: true } },
  ])
    assert.deepEqual(openingMultiplier(context({ ...base, ...patch }), 0, 148), []);
  for (const model of [35, 132, 175, undefined]) assert.deepEqual(openingMultiplier(context(base), 0, model), []);
  assert.deepEqual(openingMultiplier(context(base), 255, 148), []);
  assert.deepEqual(openingMultiplier(context(base, { IsDouDuZhu2023: true }), 0, 148), []);
  assert.deepEqual(openingMultiplier(context(base, { GetModeType: () => 132 }), 0, 148), []);
  assert.deepEqual(openingMultiplier(context(base, { GetGroupID: () => 2 }), 0, 148), []);
  assert.deepEqual(openingMultiplier(context(base, {}, { isReplay: () => true }), 0, 148), []);
  let reads = 0;
  const hidden = {
    ...base,
    IsVisible: false,
    get Multiple() {
      reads++;
      return 4;
    },
  };
  assert.deepEqual(openingMultiplier(context(hidden), 0, 148), []);
  assert.equal(reads, 0);
});
