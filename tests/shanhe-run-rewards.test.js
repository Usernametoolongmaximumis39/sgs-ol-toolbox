import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { ResourceScope } from '../src/core/resources.js';
import { createRewards } from '../src/shared/stats/rewards.js';
import { mixedRewardFixture } from '../tools/shanhe-reward-fixture.js';

const ntf = 'CLIENT_ROGUE_EVENT_SELECT_NTF',
  rep = 'CLIENT_ROGUE_EVENT_SELECT_REP';
const items = (...values) => values.map((id) => ({ id, type: 2, num: 1 }));
const award = (eventId = 4351) => ({
  eventId,
  eventType: 3,
  data: [
    { type: 1, id: 1, num: 200 },
    { type: 6, id: 100, subData: items(2079, 2070) },
  ],
});
const success = (eventId = 4351) => ({ eventId, eventType: 3, result: 0, selectData: [{ id: 2079 }] });

function fixture(t, initial = 'RogueSmallMapScene', delayed = false) {
  const scope = new ResourceScope(),
    stage = {},
    windows = new Map();
  const proxy = { ConnId: 22, ConnectedSucess1: true };
  const season = { seasonId: 6, difficulty: 2, roundId: 1, uniqueLogId: 99887766 };
  const events = new EventEmitter();
  const forbidden = [];
  const manager = {
    AllDatas: { seasonData: season, gameData: { myGeneral: { uGeneralId: 8 } } },
    RogueLikeDataReq: () => forbidden.push('request'),
    on: (name, owner, fn) => events.on(name, fn),
    off: (name, owner, fn) => events.off(name, fn),
  };
  const scene = { SceneName: initial, ModeID: 151 };
  const f = {
    now: 1000,
    allowed: true,
    season,
    proxy,
    events,
    scene,
    manager,
    stage,
    windows,
    forbidden,
    delayed,
  };
  const game = {
    getClass: (name) => (name === 'RogueLikePveManager' && !f.delayed ? f.manager : null),
    onSceneChange: (callback) => {
      f.sceneChanged = callback;
      return () => {
        delete f.sceneChanged;
      };
    },
    getServerProxy: () => f.proxy,
    getScene: () => scene,
    getDispatcher: () => ({ _events: { OPEN_WINDOW: { caller: { WindowInstanceDict: windows } } } }),
    getSelf: () => forbidden.push('account'),
    getSnapshot: () => forbidden.push('snapshot'),
  };
  f.rewards = createRewards(
    { scope, game, window: { Laya: { stage } } },
    () => f.allowed,
    () => f.now
  );
  f.select = (p = award(), reply = success()) => {
    events.emit(ntf, p);
    events.emit(rep, reply);
  };
  f.take = (me = 2) => {
    scene.SceneName = 'RogueLikeGameScene';
    const rows = f.rewards.take(me);
    scene.SceneName = 'RogueSmallMapScene';
    return rows;
  };
  f.scope = scope;
  t.after(() => {
    scope.dispose();
    assert.deepEqual(events.eventNames(), []);
    assert.equal(f.sceneChanged, undefined);
    assert.deepEqual(forbidden, []);
  });
  return f;
}

test('first lobby-to-map choice needs the run, not an already-assigned general or a timer tick', (t) => {
  for (const delayed of [false, true]) {
    const f = fixture(t, 'HallScene', delayed);
    f.manager.UserGameData = { itemId: [] };
    delete f.manager.AllDatas.gameData.myGeneral;
    f.select(award(33), success(33)); // ignore the same manager outside PVE
    f.scene.SceneName = 'RogueSmallMapScene';
    if (delayed) {
      f.delayed = false;
      f.sceneChanged();
    }
    f.select();
    assert.deepEqual(f.take(), [[18, 2, 2079, 2079, 2070]]);
    f.allowed = false;
    f.sceneChanged();
    assert.equal(f.sceneChanged, undefined);
    assert.deepEqual(f.events.eventNames(), []);
  }
});

test('synchronous native award selection carries only confirmed numeric choices to the next PVE fight', (t) => {
  const f = fixture(t);
  const p = award(),
    reply = success();
  for (const raw of [p, reply, p.data[1].subData[0], reply.selectData[0]]) {
    for (const key of ['userId', 'nickName', 'chat', 'handCards']) {
      Object.defineProperty(raw, key, { enumerable: true, get: () => f.forbidden.push(key) });
    }
  }
  f.events.emit(ntf, p);
  p.data[1].subData[1].id = 8000;
  f.events.emit(rep, reply);
  reply.selectData[0].id = 9000;
  f.events.emit(rep, success());
  f.select();
  f.select(award(4352), success(4352));
  assert.deepEqual(f.take(0), [
    [18, 0, 2079, 2079, 2070],
    [18, 0, 2079, 2079, 2070],
  ]);
  assert.deepEqual(f.take(), []);
  f.select();
  assert.deepEqual(f.take(), []);
});

test('actual multi-group fixture: panel confirmations never count, the explicit final reply selects the rows', (t) => {
  const f = fixture(t);
  function submit() {
    const calls = [];
    const w = mixedRewardFixture({
      scene: f.scene,
      calls,
      groups: [
        [2079, 2070],
        [701, 702, 703],
      ],
      limits: [1, 2],
      show(name, win) {
        if (!name) return f.windows.clear();
        f.windows.set(name, win);
        win.parent = f.stage;
        return win;
      },
    });
    f.events.emit(ntf, { ...w.msg, eventType: 3 });
    for (const i of [1, 2]) {
      const handler = w.ShowItemList[i]._events.click[1];
      handler.method.call(w, ...handler.args);
      w.clickSelectGroupItem(w.curSelectItemDatas[0]);
      if (i === 2) w.clickSelectGroupItem(w.curSelectItemDatas[1]);
      w.confimSelectItems();
    }
    w.confimSendSelect();
    assert.equal(calls.at(-1), 'claim');
  }
  submit();
  assert.deepEqual(f.take(), []);
  submit();
  f.events.emit(rep, { ...success(), selectData: items(2079, 701, 702) });
  assert.deepEqual(f.take(), [
    [18, 2, 2079, 2079, 2070],
    [18, 2, 701, 701, 702, 703],
    [18, 2, 702, 701, 702, 703],
  ]);
});

test('camp requires a matching live window and successful selection, including when the window closes before REP', (t) => {
  const f = fixture(t);
  f.scene.SceneName = 'RogueLikeBigMapScene';
  const p = { eventId: 121, eventType: 5, data: items(2001, 2002) };
  const reply = { eventId: 121, eventType: 5, result: 0, selectData: [{ id: 2002 }] };
  const win = {
    parent: f.stage,
    msg: p,
    curSelectItemData: p.data[0],
    sureBtnClick: () => f.forbidden.push('submit'),
  };
  f.select(p, reply);
  assert.deepEqual(f.take(), []);
  f.windows.set('RogueCampSelectWindow', win);
  for (const override of [{ visible: false }, { parent: {} }, { msg: { ...p, data: items(2002, 2003) } }]) {
    f.windows.set('RogueCampSelectWindow', { ...win, ...override });
    f.select(p, reply);
    assert.deepEqual(f.take(), []);
  }
  f.windows.set('RogueCampSelectWindow', win);
  f.select(p, { ...reply, selectData: items(2001, 2002) });
  assert.deepEqual(f.take(1), []);
  f.events.emit(ntf, p);
  f.windows.clear();
  f.events.emit(rep, reply);
  assert.deepEqual(f.take(1), [[18, 1, 2002, 2001, 2002]]);
});

test('empty, failed, ambiguous, hidden and unmatched receipts cannot confirm a choice or use inventory deltas', (t) => {
  const f = fixture(t);
  f.events.emit(rep, success());
  for (const reply of [
    {},
    { ...success(), result: undefined },
    ...[
      { result: 1 },
      { eventId: 99 },
      { eventType: 5 },
      { selectData: [] },
      { selectData: items(1) },
      { selectData: items(2079, 2079) },
      { selectData: items(2079, 999) },
      { isHide: true },
      { isSend: true },
      { IsReplay: 1 },
      { IsViewer: 1 },
      { IsResume: 1 },
      { selectData: [{ id: 2079, IsShow: 0 }] },
    ].map((change) => ({ ...success(), ...change })),
  ]) {
    f.events.emit(ntf, award());
    f.manager.AllDatas.gameData.itemId = [2079];
    f.events.emit(rep, reply);
    f.events.emit(rep, success());
    assert.deepEqual(f.take(), []);
  }
  for (const subData of [
    [],
    items(2079, 0),
    items(2079, 1.5),
    items(2079, 2079),
    items(2079, '2'),
    items(2079, 2147483648),
    [{ id: 2079 }, { id: 2070, IsVisible: false }],
    items(2079, ...Array.from({ length: 37 }, (_, i) => i + 1)),
  ]) {
    f.select({ ...award(), data: [{ type: 6, subData }] });
    assert.deepEqual(f.take(), []);
  }
  f.select({ ...award(), data: [...award().data, { type: 6, subData: items(2079, 70) }] });
  f.select({ ...award(), isSelect: true });
  f.select({ ...award(), IsHidden: true });
  f.select({ ...award(), IsResume: true });
  f.select({ ...award(), eventType: 2 }, { ...success(), eventType: 2 });
  f.events.emit(ntf, award());
  f.select(award(123), success());
  assert.deepEqual(f.take(), []);
});

test('run, connection, account, viewing, scene and age boundaries discard both offers and saved choices', (t) => {
  for (const update of [
    ...['seasonId', 'roundId', 'difficulty', 'uniqueLogId'].map((k) => (f) => f.season[k]++),
    (f) => delete f.season.uniqueLogId,
    (f) => {
      f.allowed = false;
    },
    (f) => f.proxy.ConnId++,
    (f) => {
      f.proxy = { ...f.proxy };
    },
    (f) => {
      f.proxy.ConnectedSucess1 = false;
    },
    (f) => {
      f.scene.IsReplay = true;
    },
    (f) => {
      f.scene.IsViewer = true;
    },
    (f) => {
      f.scene.ModeID = 132;
    },
    (f) => {
      f.manager.InGrabEvent = true;
    },
    (f) => {
      f.manager = { ...f.manager };
    },
    (f) => {
      f.now += 16 * 60000;
    },
    (f) => f.now--,
    (f) => f.events.emit('CLIENT_ROGUE_GAMEOVER_REP'),
    (f) => f.events.emit('CLIENT_ROGUE_SEASON_OVER'),
    (f) => f.rewards.clear(),
  ]) {
    const f = fixture(t);
    f.select();
    f.events.emit(ntf, award(2));
    update(f);
    f.events.emit(rep, success(2));
    assert.deepEqual(f.take(), [], String(update));
    f.rewards.dispose();
  }
});

test('strict quantity limits, invalid seats, map-only drain, late ACK and disposal', (t) => {
  const f = fixture(t);
  f.events.emit(ntf, award(3));
  f.now += 121000;
  f.events.emit(rep, success(3));
  assert.deepEqual(f.take(), []);
  f.select(award(8), success(8));
  assert.deepEqual(f.rewards.take(1), []);
  assert.deepEqual(f.take(), []);
  f.select(award(9), success(9));
  assert.deepEqual(f.take(255), []);
  assert.deepEqual(f.take(), []);
  const values = [2079, ...Array.from({ length: 36 }, (_, i) => i + 1)];
  f.select({ ...award(), data: [{ type: 6, subData: items(...values) }] });
  assert.deepEqual(f.take(), [[18, 2, 2079, ...values]]);
  for (let i = 10; i < 27; ++i) f.select(award(i), success(i));
  assert.equal(f.take().length, 16);
  const late = f.events.listeners(rep)[0];
  f.events.emit(ntf, award(31));
  f.rewards.dispose();
  f.rewards.dispose();
  late(success(31));
  assert.deepEqual(f.events.eventNames(), []);
  assert.deepEqual(f.take(), []);
});
