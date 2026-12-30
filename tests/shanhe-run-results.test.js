import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { setTimeout as flush } from 'node:timers/promises';
import { createPluginNative } from '../src/core/plugin-native.js';
import { ResourceScope } from '../src/core/resources.js';
import { battleSource } from '../src/shared/stats/battle.js';
import { countHill, emptyHill, watchHill } from '../src/shared/stats/hill.js';

// Both observers see the same synthetic proxy, including overlapping MsgGameOver events.
// Await one timer turn when the native projection queue must have drained.
function bus() {
  const events = new EventEmitter();
  return {
    on: (name, owner, fn) => events.on(name, fn),
    off: (name, owner, fn) => events.off(name, fn),
    emit: (name, value = {}) => events.emit(name, value),
    remaining: () => events.eventNames(),
  };
}

const time = Date.UTC(2026, 0, 10, 1);
function fixture(t, seat) {
  const scope = new ResourceScope();
  const proxy = bus();
  const scene = { SceneName: 'GameScene' };
  const self = { ClientId: 100 + seat, NickName: 'fixture' };
  const season = { seasonId: 6, roundId: 2, difficulty: 1, uniqueLogId: 10 };
  const manager = {
    ...bus(),
    AllDatas: { seasonData: season, gameData: { myGeneral: { uGeneralId: 5 } } },
    RogueLikeDataReq() {
      assert.fail('The observer must not request game data');
    },
  };
  const game = {
    getScene: () => scene,
    getSelf: () => self,
    getServerProxy: () => proxy,
    getSeatUIs: () => scene.seats || [],
    getSnapshot: () => ({ selfSeatId: seat }),
    getClass: (name) => (name === 'RogueLikePveManager' ? manager : null),
    isReplay: () => !!scene.replay,
  };
  const ctx = { game, scope };
  ctx.native = createPluginNative(ctx);
  const rounds = [],
    gaps = [],
    hill = emptyHill();
  const source = battleSource(
    ctx,
    (r) => rounds.push(r),
    () => {},
    () => time
  );
  ctx.native.observe(source.project, source.accept, (gap) => gaps.push(gap));
  const watcher = watchHill(
    ctx,
    () => true,
    (item) => countHill(hill, item),
    () => time
  );
  t.after(() => {
    watcher.dispose();
    assert.deepEqual(scope.dispose(), []);
    assert.deepEqual(gaps, []);
    assert.deepEqual(proxy.remaining(), []);
    assert.deepEqual(manager.remaining(), []);
  });
  function start(type, first = 0) {
    const infos = Array.from({ length: type === 132 ? 4 : 3 }, (_, i) => ({
      SeatID: i,
      ClientID: 100 + i,
      CharacterID: 21 + i,
    }));
    proxy.emit('ClientSitdownRep', { Result: 1, TypeID: type, GroupID: 3, SeatID: seat });
    proxy.emit('GsCModifyUserseatNtf', { IsGameStart: true, Infos: infos });
    proxy.emit('GsCFirstPhaseRole', { SeatID: first });
    proxy.emit('SmsgGameSetCharacter', { Infos: infos });
    proxy.emit('MsgGameTurnNtf');
  }
  return { emit: proxy.emit, start, rounds, scene, hill, manager, season, probe: watcher.probe };
}

test('ranked 132/3 rotates the first team with the opening seat and freezes the initial generals', async (t) => {
  const h = fixture(t, 3);
  for (const style of [7, 14]) {
    h.start(132, 2);
    h.emit('SmsgGameSetCharacter', { Infos: [{ SeatID: 3, CharacterID: 99 }] });
    const result = {
      ModeType: 132,
      GoupID: 3,
      GameModel: style,
      Protocol: { Data: { ProtoObj: { game_id: { high: 1, low: style } } } },
      Players: [3, 0, 2, 1].map((SeatID) => ({
        SeatID,
        userId: 100 + SeatID,
        Result: [1, 2].includes(SeatID) ? 0 : 1,
      })),
    };
    h.emit('MsgGameOver', result);
    h.emit('MsgGameOver', result);
  }
  await flush();
  assert.deepEqual(
    h.rounds,
    ['4294967303', '4294967310'].map((number) => ({
      number,
      at: time,
      mode: 26,
      selfSeat: 3,
      outcome: 1,
      rows: [
        [0, 1, 21, 1],
        [1, 0, 22, 0],
        [2, 0, 23, 0],
        [3, 1, 24, 1],
      ],
    }))
  );
  assert.deepEqual(h.hill, emptyHill());
});

// The landlord occupies seat 1 even when the farmer in seat 0 acts first.
function landlord(type, lord, farmers) {
  return {
    ModeType: type,
    GoupID: 3,
    GameModel: 33,
    GameId: 9001,
    Players: [
      { SeatID: 0, userId: 100, Figure: 3, Result: farmers },
      { SeatID: 1, userId: 101, Figure: 1, Result: lord },
      { SeatID: 2, userId: 102, Figure: 3, Result: farmers },
    ],
  };
}

test('a masked opening may be filled once by public evidence, never by a hidden ID or a later replacement', async (t) => {
  const h = fixture(t, 1);
  let reads = 0;
  const hidden = {
    SeatID: 1,
    IsHide: true,
    get CharacterID() {
      reads++;
      return 999999;
    },
  };
  const open = () => {
    h.emit('ClientSitdownRep', { Result: 1, TypeID: 148, GroupID: 3, SeatID: 1 });
    h.emit('SmsgGameSetCharacter', {
      Infos: [{ SeatID: 0, CharacterID: 20 }, hidden, { SeatID: 2, CharacterID: 22 }],
    });
    h.emit('MsgGameTurnNtf', { TurnCnt: 1 });
  };
  open();
  h.emit('MsgGameOver', landlord(148, 0, 1)); // never revealed
  open();
  h.emit('SmsgGameSetCharacter', { Infos: [{ SeatID: 1, CharacterID: 30 }] });
  h.emit('SmsgGameSetCharacter', { Infos: [{ SeatID: 1, CharacterID: 31 }] });
  h.emit('MsgGameOver', landlord(148, 0, 1));
  const model = { Index: 1, GeneralHidden: true, General: { GeneralID: 41 } };
  h.scene.seats = [{ Seat: model }];
  open();
  h.emit('SmsgGameSetCharacter', { Infos: [{ SeatID: 1, CharacterID: 999999 }] });
  model.GeneralHidden = false;
  model.IsGeneralShow = true;
  h.emit('MsgGameTurnNtf', { TurnCnt: 2 });
  model.General.GeneralID = 42;
  h.emit('MsgGameOver', landlord(148, 0, 1));
  await flush();
  assert.equal(reads, 0);
  assert.deepEqual(
    h.rounds.map((r) => r.rows.find((row) => row[0] === 1)[2]),
    [30, 41]
  );
});

for (const [type, seat, lord, farmers] of [
  [148, 1, 0, 1],
  [149, 2, 1, 0],
  [148, 0, 255, 255],
]) {
  test('landlord ' + type + '/3 with self in seat ' + seat + ' uses reported roles and own outcome', async (t) => {
    const h = fixture(t, seat);
    h.start(type);
    h.emit('MsgGameOver', landlord(type, lord, farmers));
    await flush();
    assert.deepEqual(h.rounds, [
      {
        number: '9001',
        at: time,
        mode: 35,
        selfSeat: seat,
        outcome: seat === 1 ? lord : farmers,
        rows: [
          [0, 1, 21, farmers],
          [1, 0, 22, lord],
          [2, 1, 23, farmers],
        ],
      },
    ]);
    assert.deepEqual(h.hill, emptyHill());
  });
}

test('landlord excludes untrusted rounds and retains only self when farmer outcomes conflict', async (t) => {
  const h = fixture(t, 2);
  for (const patch of [{ GameModel: 7 }, { ModeType: 149 }, { GoupID: 2 }, { IsPveRoguelike: true }]) {
    h.start(148);
    h.emit('MsgGameOver', { ...landlord(148, 0, 1), ...patch });
  }
  for (const patch of [{ Figure: 0 }, { IsEscape: 1 }, { SeatID: 1 }, { userId: 999 }, { isRobot: true }]) {
    h.start(148);
    const result = landlord(148, 0, 1);
    Object.assign(result.Players[2], patch);
    h.emit('MsgGameOver', result);
  }
  h.start(148);
  const inconsistent = landlord(148, 0, 1);
  inconsistent.Players[0].Result = 0;
  h.emit('MsgGameOver', inconsistent);
  await flush();
  assert.deepEqual(
    h.rounds.map((r) => r.rows),
    [[[2, 1, 23, 1]]]
  );
});

test('replays, reconnects and a Shanhe settlement cannot finish a stale landlord round', async (t) => {
  const h = fixture(t, 1);
  for (const field of ['IsViewer', 'replay']) {
    h.scene[field] = true;
    h.start(148);
    h.emit('MsgGameOver', landlord(148, 0, 1));
    h.scene[field] = false;
  }
  h.start(148);
  h.emit('MsgReconnectGame');
  h.emit('MsgGameOver', landlord(148, 0, 1));
  h.start(148);
  h.scene.SceneName = 'RogueLikeGameScene';
  h.probe();
  h.emit('MsgGameTurnNtf');
  h.emit('MsgGameOver', { ...landlord(148, 0, 1), IsPveRoguelike: true });
  await flush();
  assert.deepEqual(h.rounds, []);
  assert.deepEqual(h.hill, { ...emptyHill(), seen: 1, w: 1 });

  h.scene.SceneName = 'GameScene';
  h.probe();
  h.start(149);
  h.emit('MsgGameOver', { ...landlord(149, 1, 0), GameId: 9002 });
  await flush();
  assert.deepEqual(
    h.rounds.map((r) => [r.number, r.outcome]),
    [['9002', 1]]
  );
  assert.deepEqual(h.hill, { ...emptyHill(), seen: 1, w: 1 });
});

test('a missing match number can only be resolved by a unique record from the same account and room', async (t) => {
  const h = fixture(t, 2);
  const record = {
    GameOverTime: time / 1000 + 28800,
    GameId: 9002,
    UsedGenerals: [23],
    RealSeatId: 2,
    GameResult: 0,
    Label: 14903,
  };
  const history = (Uuid, ...RecordItems) => h.emit('ClientGameRecordInfoRep', { Uuid, RecordItems });
  history(102, record);
  h.start(149);
  h.emit('MsgGameOver', { ...landlord(149, 1, 0), GameId: undefined });
  await flush();
  history(101, record);
  history(102, { ...record, Label: 14803 });
  history(102, record, { ...record, GameId: 9003 });
  await flush();
  assert.deepEqual(h.rounds, []);
  history(102, record);
  history(102, record);
  await flush();
  assert.deepEqual(
    h.rounds.map((r) => [r.mode, r.number]),
    [[35, '9002']]
  );
});

test('Shanhe counts a lost fight, a draw and a failed run separately, then a new run with a zero score', async (t) => {
  const h = fixture(t, 1);
  h.scene.SceneName = 'RogueLikeGameScene';
  h.probe();
  for (const Result of [1, 255]) {
    h.emit('MsgGamePlayCardNtf');
    h.emit('MsgGameOver', { IsPveRoguelike: true, Players: [{ SeatID: 1, Result }] });
  }
  await flush();
  h.scene.SceneName = 'RogueSmallMapScene';
  h.probe();
  const finish = (seasonId, bWin, score) => {
    h.manager.GameOverData = { seasonId, bWin, score };
    h.manager.emit('CLIENT_ROGUE_GAMEOVER_REP');
  };
  finish(7, true, 500);
  finish(6, false, 137);
  finish(6, false, 137);
  h.season.uniqueLogId++;
  finish(6, true, 500);
  h.manager.emit('CLIENT_ROGUE_ALL_DATA_REP');
  finish(6, true, 0);
  assert.deepEqual(h.hill, { seen: 1, w: 0, l: 1, d: 1, clear: 1, fail: 1, scored: 2, points: 137 });
  assert.deepEqual(h.rounds, []);
});
