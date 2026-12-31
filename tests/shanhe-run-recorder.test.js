import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { setTimeout as flush } from 'node:timers/promises';
import { ResourceScope } from '../src/core/resources.js';
import { createPluginNative } from '../src/core/plugin-native.js';
import { createRecorder } from '../src/shared/stats/recorder.js';

const at = Date.UTC(2026, 0, 10, 1);

function fixture(t, model = 132, me = 0, extended = false) {
  const events = new EventEmitter();
  const proxy = {
    on: (name, caller, fn) => events.on(name, fn),
    off: (name, caller, fn) => events.off(name, fn),
  };
  const hill = model === 1;
  const f = {
    records: [],
    now: at,
    allowed: true,
    account: { ClientId: 99887766, NickName: 'FIXTURE' },
    scene: { SceneName: hill ? 'RogueLikeGameScene' : 'GameScene' },
    hand: [31, 42],
    self: { Index: me, IsSelf: true, Hp: 3, MaxHp: 4, HandCardCount: 2, EquipCards: [{ CardID: 72 }] },
    rival: { Index: me ? 0 : 1, Hp: 4, MaxHp: 4, HandCardCount: 3, IsLinked: true },
    emit: (name, payload = {}) => events.emit(name, payload),
  };
  const scope = new ResourceScope();
  const game = {
    getServerProxy: () => proxy,
    getSelf: () => f.account,
    getScene: () => f.scene,
    getSelfSeatUI: () => ({ Seat: f.self, cardContainer: { seat: f.handOwner || f.self } }),
    getSeatUIs: () => [{ Seat: f.self }, { Seat: f.rival, cardContainer: f.rivalCards, seatAvatar: f.avatar }],
    getClass: (k) =>
      k === 'GameContext'
        ? { GetSeatByUserId: () => ({ Index: f.assigned ?? me }), IsViewerOrReplay: () => !!f.viewer }
        : k === 'RogueLikePveManager'
          ? f.manager
          : null,
    isReplay: () => !!f.replay,
    getSnapshot: (_, opts) => {
      assert.equal(opts.visibleOnly, true);
      assert(!f.viewer && !f.replay && !f.scene.IsViewer && !f.handOwner);
      return { selfSeatId: me, handCardIds: f.hand, isReplay: false, inGame: true };
    },
  };
  const ctx = { game, scope };
  ctx.native = createPluginNative(ctx);
  const recorder = createRecorder(
    ctx,
    () => f.allowed,
    (value, when, id) => f.records.push({ value, when, id }),
    () => f.now,
    extended
  );
  const count = hill ? 2 : model === 132 ? 4 : 3;
  const mode = hill ? 1 : model === 132 ? 26 : 35;
  f.enter = () => {
    f.emit('ClientSitdownRep', { Result: 1, TypeID: model, GroupID: 3, SeatID: me });
    f.emit('GsCModifyUserseatNtf', { IsGameStart: true, Infos: [{ SeatID: me, ClientID: f.account.ClientId }] });
  };
  f.roster = () =>
    f.emit('SmsgGameSetCharacter', {
      Infos: Array.from({ length: count }, (_, SeatID) => ({ SeatID, CharacterID: 20 + SeatID })),
    });
  f.start = () => f.emit('MsgGamePlayCardNtf', { CardList: [707070] });
  f.turn = () => f.emit('MsgGameTurnNtf', { SeatID: me, TurnCnt: 1 });
  f.play = () => f.emit('PubGsCUseCard', { SeatID: me, CardID: 31, DestSeatIDs: [f.rival.Index] });
  f.open = () => {
    f.roster();
    f.start();
    f.turn();
    f.play();
  };
  f.end = (outcome = 0, extra = {}) => {
    const Players = Array.from({ length: count }, (_, SeatID) => ({
      SeatID,
      userId: SeatID === me ? f.account.ClientId : 987654,
      Result: SeatID === me ? outcome : 1,
    }));
    f.emit('MsgGameOver', {
      Players,
      ...(hill ? {} : { ModeType: model, GoupID: 3, GameModel: model === 132 ? 7 : 33 }),
      ...extra,
    });
    return recorder.mark();
  };
  f.prove = (id, outcome = 0, side = hill ? 2 : 0) => recorder.settle(id, mode, me, outcome, at, side);
  f.recorder = recorder;
  f.game = game;
  t.after(() => {
    recorder.dispose();
    assert.deepEqual(scope.dispose(), []);
    assert.deepEqual(events.eventNames(), []);
  });
  return f;
}

test('a private action cannot trigger a snapshot or erase unrelated public turns', async (t) => {
  for (const extended of [false, true]) {
    const f = fixture(t, 132, 0, extended);
    f.open();
    f.hand = [999999];
    let reads = 0;
    const original = f.game.getSnapshot;
    f.game.getSnapshot = () => {
      reads++;
      throw Error('must not read the board');
    };
    f.emit('PubGsCUseCard', { Protocol: { SeatID: 1, CardID: 987654, IsHide: true } });
    f.emit('PubGsCUseSpell', { SeatID: 1, SpellID: 987654, IsShow: false });
    f.emit('GsCUpdateHpNtf', { SeatID: 0, HP: 5, IsHidden: true });
    f.game.getSnapshot = original;
    f.hand = [31, 42];
    f.prove(f.end());
    await flush();
    assert.equal(reads, 0);
    assert.equal(f.records.length, 1);
    assert(!/999999|987654/.test(JSON.stringify(f.records)));
  }
});

test('opening candidates come from the confirmed participant once and disappear on restart, timeout or wrong mode', async (t) => {
  const f = fixture(t, 132, 2, true);
  const lookups = [];
  const draft = () =>
    f.emit('MsgGameDealCharacterPaiwei', {
      randomHt: {
        get(n) {
          lookups.push(n);
          return { SeatID: n, Datas: n === 2 ? [23, 24, 24] : [999999] };
        },
      },
    });
  const finish = () => {
    f.open();
    draft();
    f.prove(f.end());
  };
  f.enter();
  draft();
  draft();
  finish();
  finish();
  f.enter();
  draft();
  f.enter();
  finish();
  f.now = at - 61000;
  f.enter();
  draft();
  f.now = at;
  finish();
  f.enter();
  f.emit('MsgGameDealCharacter', { SeatID: 2, Type: 1, Datas: [999999] });
  finish();
  await flush(); // a reconnect intentionally drops the native queue still in flight
  f.enter();
  draft();
  f.emit('MsgReconnectGame');
  finish();
  f.enter();
  draft();
  f.emit('ClientLeavetableRep');
  finish();
  await flush();
  assert.deepEqual(lookups, [2, 2, 2, 2, 2]);
  assert.equal(f.records.length, 7);
  assert.deepEqual(f.records[0].value.events[1], [17, 2, 23, 24]);
  assert.deepEqual(
    f.records.flatMap((x) => x.value.events).filter(([kind]) => kind === 17),
    [[17, 2, 23, 24]]
  );
});

test('landlord keeps the initial candidates only and ignores other seats and later rerolls', async (t) => {
  const f = fixture(t, 149, 2, true);
  f.enter();
  f.emit('MsgGameDealCharacter', { SeatID: 1, Type: 1, Datas: [999999] });
  f.emit('MsgGameDealCharacter', { SeatID: 2, Type: 1, Datas: [24, 33] });
  f.emit('MsgGameDealCharacter', { SeatID: 2, Type: 3, Datas: [999999] });
  f.open();
  f.prove(f.end(), 0, 1);
  await flush();
  assert.deepEqual(
    f.records[0].value.events.filter(([kind]) => kind === 17),
    [[17, 2, 24, 33]]
  );
});

test('Shanhe context is read only at a verified opening and only with an extended grant', async (t) => {
  for (const extended of [false, true]) {
    const f = fixture(t, 1, 0, extended);
    let calls = 0;
    f.manager = {
      AllDatas: { seasonData: { seasonId: 6, difficulty: 2, uniqueLogId: 999999 } },
      CurrenFightId: 29,
      RogueLikeDataReq() {
        throw Error('no network');
      },
      GetAllSkillInfo() {
        calls++;
        return { userSkills: [51, 52, 52] };
      },
    };
    f.open();
    f.manager.CurrenFightId = 30;
    f.turn();
    f.prove(f.end());
    await flush();
    assert.equal(calls, extended ? 1 : 0);
    assert.deepEqual(
      f.records[0].value.events.filter(([kind]) => kind >= 15),
      extended
        ? [
            [15, 0, 6, 2, 29],
            [16, 0, 3, 51, 52],
          ]
        : []
    );
  }
});

test('extended public moves need two public endpoints and a complete, unique, visible list', async (t) => {
  const f = fixture(t, 132, 0, true);
  f.open();
  let reads = 0;
  const move = (from, to, extra = {}) =>
    f.emit('PubGsCMoveCard', {
      FromID: 1,
      ToID: 0,
      FromZone: from,
      ToZone: to,
      CardCount: 2,
      CardIDs: [118, { CardId: 119 }],
      ...extra,
    });
  for (const zone of [2, 3, 6, 7]) move(zone, 2);
  for (const zone of [0, 1, 4, 5, 8, 9, 10, 11, 12]) {
    move(zone, 2);
    move(3, zone);
  }
  move(6, 7, { CardIDs: [123] });
  move(6, 7, { CardIDs: [123, 123] });
  move(6, 7, { CardIDs: [123, { Card: { IsHide: true, CardID: 999999 } }] });
  move(6, 7, { IsHide: true });
  move(6, 7, { IsHide: false, Protocol: { IsHide: true } });
  move(6, 7, { Protocol: { ToZone: 5 } });
  move(6, 7, { CardIDs: undefined, hand_cards: [121, 123] });
  move(6, 7, { CardCount: 35, CardIDs: Array.from({ length: 35 }, (_, i) => 50 + i) });
  f.emit('PubGsCMoveCard', {
    Protocol: {
      FromZone: 1,
      ToZone: 6,
      CardCount: 1,
      get CardIDs() {
        reads++;
        throw Error();
      },
    },
  });
  f.prove(f.end());
  await flush();
  assert.equal(reads, 0);
  const moves = f.records[0].value.events.filter(([kind]) => kind === 11);
  assert.equal(moves.length, 31);
  assert.deepEqual(
    moves.slice(0, 4),
    [2, 3, 6, 7].map((z) => [11, 1, 0, z, 2, 2, 118, 119])
  );
  assert(moves.slice(4).every((row) => row.length === 6));
});

test('extended public equipment and judgement use visible faces, handle removal and keep hand IDs private', async (t) => {
  const f = fixture(t, 132, 0, true);
  let reads = 0;
  const hidden = {
    IsHide: true,
    get Card() {
      reads++;
      return { CardID: 999999 };
    },
  };
  f.self.DelayCards = [{ CardID: 81 }];
  f.rival.EquipCards = [{ CardID: 999999 }];
  f.rival.JudgeCards = [{ CardID: 999999 }];
  f.rivalCards = {
    equipCardUis: [{ Card: { CardId: 83 } }, hidden, { card: { IsHide: true, CardID: 999999 } }],
    judgeCardUis: [{ Card: { CardID: 84 } }, { visible: false, CardID: 999999 }],
    get cardUis() {
      reads++;
      throw Error('private');
    },
  };
  f.open();
  f.rivalCards.equipCardUis.length = 0;
  f.rivalCards.judgeCardUis.length = 0;
  f.turn();
  f.prove(f.end());
  await flush();
  assert.equal(reads, 0);
  const rows = f.records[0].value.events;
  assert.deepEqual(
    rows.filter(([kind]) => [13, 14].includes(kind)),
    [
      [13, 0, 72],
      [14, 0, 81],
      [13, 1, 83],
      [14, 1, 84],
      [13, 1],
      [14, 1],
    ]
  );
  assert(rows.every((row) => !row.includes(999999)));
});

test('extended concealment emits zero, never reads the masked ID and records a later public reveal', async (t) => {
  const f = fixture(t, 132, 0, true);
  let reads = 0;
  f.rival.IsNameless = true;
  f.emit('SmsgGameSetCharacter', {
    Infos: [
      { SeatID: 0, CharacterID: 20 },
      {
        SeatID: 1,
        get CharacterID() {
          reads++;
          return 999999;
        },
      },
      {
        SeatID: 2,
        IsHide: true,
        get CharacterID() {
          reads++;
          return 999999;
        },
      },
      { SeatID: 3, CharacterID: 0 },
    ],
  });
  f.start();
  f.turn();
  f.rival.IsNameless = false;
  f.rival.IsGeneralShow = true;
  f.rival.General = { GeneralID: 21 };
  f.play();
  f.emit('SmsgGameSetCharacter', { Infos: [{ SeatID: 2, CharacterID: 22 }] });
  f.prove(f.end());
  await flush();
  assert.equal(reads, 0);
  assert.deepEqual(
    f.records[0].value.events.filter(([kind]) => kind === 2),
    [
      [2, 0, 20],
      [2, 1, 0],
      [2, 2, 0],
      [2, 3, 0],
      [2, 1, 21],
      [2, 2, 22],
    ]
  );
});

test('the previous avatar cannot reveal a mask, and board concealment overrides the pre-deal roster', async (t) => {
  const f = fixture(t, 132, 0, true);
  f.rival.IsGeneralShow = true;
  f.rival.General = { GeneralID: 999999 };
  f.emit('SmsgGameSetCharacter', {
    Infos: [
      { SeatID: 0, CharacterID: 20 },
      { SeatID: 1, IsHideGeneral: true, CharacterID: 99 },
      { SeatID: 2, CharacterID: 22 },
      { SeatID: 3, CharacterID: 23 },
    ],
  });
  f.start();
  f.turn();
  f.play();
  f.emit('SmsgGameSetCharacter', { Infos: [{ SeatID: 1, CharacterID: 21 }] });
  f.prove(f.end());
  f.roster();
  f.avatar = { IsHide: true };
  f.start();
  f.turn();
  f.play();
  f.prove(f.end());
  await flush();
  assert.deepEqual(
    f.records.map((r) => r.value.events.filter(([k, s]) => k === 2 && s === 1)),
    [
      [
        [2, 1, 0],
        [2, 1, 21],
      ],
      [[2, 1, 0]],
    ]
  );
});

test('old training permission cannot expand to extra zones, public moves, concealed IDs or candidates', async (t) => {
  const f = fixture(t);
  let reads = 0;
  for (const [seat, key] of [
    [f.self, 'JudgeCards'],
    [f.rival, 'JudgeCards'],
    [f.rival, 'EquipCards'],
  ])
    Object.defineProperty(seat, key, {
      get() {
        reads++;
        return [999999];
      },
    });
  f.emit('ClientSitdownRep', { Result: 1, TypeID: 132, GroupID: 3, SeatID: 0 });
  f.emit('MsgGameDealCharacterPaiwei', {
    get randomHt() {
      reads++;
      return new Map();
    },
  });
  f.open();
  f.emit('PubGsCMoveCard', {
    FromZone: 3,
    ToZone: 2,
    CardCount: 1,
    get CardIDs() {
      reads++;
      return [999999];
    },
  });
  f.prove(f.end());
  await flush();
  assert.equal(reads, 0);
  assert.deepEqual(
    f.records[0].value.events.filter(([kind]) => kind === 11 || kind >= 13),
    [
      [13, 0, 72],
      [11, 255, 255, 3, 2, 1],
    ]
  );
});

test('clean ranked game records visible changes in order, never deck, identity, hidden hands or private skill operands', async (t) => {
  const f = fixture(t);
  let reads = 0;
  for (const key of ['HandCards', 'EquipCards', 'playerInfo', 'General']) {
    Object.defineProperty(f.rival, key, {
      get() {
        reads++;
        return [999999];
      },
    });
  }
  f.open();
  f.emit('GsCGamephaseNtf', { SeatID: 0, Round: 3 });
  const targets = [0];
  f.emit('PubGsCUseSpell', {
    Protocol: {
      SrcSeatID: 1,
      SpellID: 91,
      EffectIndex: 2,
      DestSeatIDs: targets,
      CardIDs: [777777],
      Datas: [123456],
      chat: 'PRIVATE',
    },
  });
  targets[0] = 7;
  f.hand.pop();
  f.self.EquipCards = [{ CardID: 75 }, { CardID: 333333, IsHide: true }];
  f.rival.IsTurnOver = true;
  f.emit('PubGsCMoveCard', { FromID: 1, ToID: 0, FromZone: 5, ToZone: 5, CardIDs: [222222] });
  f.emit('GsCUpdateHpNtf', { SeatID: 0, HP: -1 });
  f.emit('GsCUpdateHpNtf', { SeatID: 0, HP: 1 });
  f.emit('GsCUpdateHpNtf', { SeatID: 0, HP: 7, isMaxHp: true });
  f.emit('SmsgGamePlayerDead', { SeatID: 1, MurSeatID: 0 });
  f.emit('PubGsCUseCard', { SeatID: 1, CardID: 999999, isSend: true });
  const id = f.end();
  await flush();
  assert.equal(f.records.length, 0);
  f.recorder.settle(id, 26, 0, 0, at, 0, 'a'.repeat(64));
  f.prove(id);
  assert.equal(reads, 0);
  assert.deepEqual(f.records, [
    {
      id: 1,
      when: at,
      value: {
        mode: 26,
        seat: 0,
        outcome: 0,
        localMatch: 'a'.repeat(64),
        events: [
          [1, 0],
          [2, 0, 20],
          [2, 1, 21],
          [2, 2, 22],
          [2, 3, 23],
          [3, 0, 32771, 4, 2, 0],
          [13, 0, 72],
          [3, 1, 32772, 4, 3, 2],
          [4, 0, 31, 42],
          [5, 0, 1],
          [7, 0, 31, 0, 1, 1],
          [6, 0, 3],
          [8, 1, 91, 2, 0],
          [13, 0, 75],
          [3, 1, 32772, 4, 3, 6],
          [4, 0, 31],
          [11, 1, 0, 5, 5, 1],
          [9, 0, 32767],
          [9, 0, 32769],
          [10, 1, 0],
          [12, 0, 0, 0],
        ],
      },
    },
  ]);
});

for (const [model, me, outcome, side] of [
  [148, 1, 1, 0],
  [149, 2, 0, 1],
  [1, 0, 255, 2],
]) {
  test('dispatch index pairs early and late results for model ' + model, async (t) => {
    const f = fixture(t, model, me);
    f.start();
    f.roster();
    f.turn();
    f.play();
    const first = f.end(outcome);
    f.prove(first, outcome, side); // proof before the native queue drains
    const second = f.end(outcome);
    f.prove(second, outcome, side);
    f.open();
    const third = f.end(outcome);
    await flush();
    f.prove(third, outcome, side);
    assert.deepEqual(
      f.records.map((r) => r.id),
      [1, 3]
    );
    for (const { value } of f.records) {
      assert.equal(value.mode, model === 1 ? 1 : 35);
      assert.deepEqual(value.events[0], [1, me]);
      assert.deepEqual(value.events.at(-1), [12, me, outcome, side]);
    }
  });
}

test('gaps, stale ownership, replays, invalid fields and missing evidence discard the entire sample', async (t) => {
  const f = fixture(t);
  const skip = async (callback) => {
    f.open();
    callback();
    f.prove(f.end());
    await flush();
    assert.equal(f.records.length, 0);
  };
  for (const kind of [
    'ClientLoginRep',
    'ClientLeavetableRep',
    'MsgReconnectGame',
    'MsgReconnectGameHand',
    'CsClientReconnectinfoNtf',
  ])
    await skip(() => f.emit(kind));
  for (const [object, key, invalid] of [
    [f, 'allowed', false],
    [f, 'viewer', true],
    [f, 'replay', true],
    [f.scene, 'IsViewer', true],
    [f, 'handOwner', f.rival],
    [f.account, 'ClientId', 77665544],
    [f.scene, 'IsReconnecting', true],
    [f.self, 'IsSelf', false],
    [f, 'hand', Array(39).fill(4)],
  ])
    await skip(() => {
      const prev = object[key];
      object[key] = invalid;
      f.play();
      object[key] = prev;
    });
  await skip(() => f.emit('PubGsCUseCard', { SeatID: 0, CardID: 31, DestSeatIDs: [9] }));
  await skip(() => f.emit('PubGsCUseSpell', { SeatID: 1, SpellID: 27, DestSeatIDs: [7] }));
  await skip(() => f.emit('MsgGameTurnNtf', { SeatID: 0, TurnCnt: 2, IsResume: true }));
  await skip(() => f.emit('MsgGamePlayCardNtf', { CardList: [] }));
  await skip(() => f.emit('GsCUpdateHpNtf', { SeatID: 1, HP: 'PRIVATE' }));
  await skip(() => f.emit('SmsgGameSetCharacter', { Infos: [{ SeatID: 0, CharacterID: 17, IsHide: true }] }));
  f.start();
  f.turn();
  f.play();
  f.prove(f.end()); // no roster from prior games
  f.roster();
  f.turn();
  f.play();
  f.prove(f.end()); // no clean deck
  f.start();
  f.turn();
  f.play();
  f.prove(f.end()); // no carry-over after incomplete game
  f.start();
  f.roster();
  f.turn();
  f.prove(f.end()); // no action
  await flush();
  assert.deepEqual(f.records, []);
});

test('wrong mode, mismatched or expired proof, escape and withdrawal cannot release a retained game', async (t) => {
  const f = fixture(t);
  for (const extra of [
    { ModeType: 160 },
    { GoupID: 1 },
    { GameModel: 33 },
    { Players: [{ SeatID: 0, Result: 0, IsEscape: true }] },
  ]) {
    f.open();
    f.prove(f.end(0, extra));
  }
  for (const args of [
    [26, 1, 0, at, 0],
    [26, 0, 1, at, 0],
    [35, 0, 0, at, 0],
    [26, 0, 0, at, 2],
    [26, 0, 0, at - 60000, 0],
  ]) {
    f.open();
    f.recorder.settle(f.end(), ...args);
  }
  await flush();
  f.open();
  const old = f.end();
  await flush();
  f.now += 900001;
  f.prove(old);
  f.now = at;
  f.open();
  const latest = f.end();
  await flush();
  f.allowed = false;
  f.prove(latest);
  f.allowed = true;
  f.prove(latest);
  assert.deepEqual(f.records, []);
});

test('native queue overflow and more than 4096 rows never produce truncated records; next clean game works', async (t) => {
  const f = fixture(t);
  f.open();
  for (let i = 0; i < 260; i++) f.play();
  f.prove(f.end());
  await flush();
  f.open();
  for (let j = 0; j < 21; j++) {
    for (let i = 0; i < 200; i++) f.play();
    await flush();
  }
  f.prove(f.end());
  await flush();
  f.open();
  f.prove(f.end());
  await flush();
  assert.deepEqual(
    f.records.map((r) => r.id),
    [3]
  );
});
test('an ambiguous draft is skipped before looking up seats and a private move stub cannot drop a clean game', async (t) => {
  const f = fixture(t, 132, 2, true);
  f.enter();
  let reads = 0;
  f.assigned = 1;
  f.emit('MsgGameDealCharacterPaiwei', {
    randomHt: {
      get() {
        reads++;
        return { Datas: [888888] };
      },
    },
  });
  f.assigned = 2;
  f.emit('MsgGameDealCharacter', {
    SeatID: 2,
    Type: 1,
    get Datas() {
      reads++;
      return [888888];
    },
  });
  f.emit('MsgGameDealCharacterPaiwei', {
    randomHt: new Map([
      [
        2,
        {
          IsVisible: 0,
          get Datas() {
            reads++;
            return [888888];
          },
        },
      ],
    ]),
  });
  f.open();
  f.emit('PubGsCMoveCard', { IsHide: true });
  f.prove(f.end());
  await flush();
  assert.equal(reads, 0);
  assert.equal(f.records.length, 1);
  assert(!f.records[0].value.events.some((row) => row[0] === 17 || row[0] === 11));
});
