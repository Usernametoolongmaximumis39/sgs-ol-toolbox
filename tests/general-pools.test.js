import test from 'node:test';
import assert from 'node:assert/strict';
import { createPluginNative } from '../src/core/plugin-native.js';
import { ResourceScope } from '../src/core/resources.js';
import { applyScheme, nativeSchemes } from '../src/plugins/player-info/general-pools/native.js';
import { filterGenerals } from '../src/plugins/player-info/general-pools/search.js';
import { createTrialCardShield } from '../src/plugins/player-info/general-pools/trial-cards.js';

test('reads full native ban snapshots including IDs outside the visible pool', () => {
  const native = {
    ShieldGeneralDic: { _maps: { 15: {}, 99: {}, 40: {} } },
    GetAllShieldGeneralSCheme: () => [{ scheme_id: 2, scheme_node: { scheme_name: '身份' } }],
    GetShieldGeneralState: (id, scheme) => scheme === 2 && id !== 40,
    SendClientShieldGeneralBatchReq() {},
  };
  const ctx = { game: { getClass: () => native } };
  ctx.native = createPluginNative(ctx);
  assert.deepEqual(nativeSchemes(ctx).schemes,
    [{ id: 2, name: '身份', ids: [15, 99] }]);
});

test('submits only changed bans and avoids overwriting an in-progress batch', () => {
  const calls = [];
  const native = { SendClientShieldGeneralBatchReq: (...args) => calls.push(args) };
  const target = { id: 3, ids: [4, 7] };
  assert.equal(applyScheme(native, target, [4, 7]), false);
  assert.equal(applyScheme(native, target, [4, 9]), true);
  assert.deepEqual(calls, [[3, [9], [7]]]);
  native.ShieldGeneralBatchState = 3;
  assert.throws(() => applyScheme(native, target, []), /正在处理/);
  assert.equal(calls.length, 1);
});

test('search uses native aliases and name fields without mutating the native list', () => {
  const rows = [{ ItemName: '界赵云' }, { specifyName: '神·', GeneralName: '赵云' }, { Name: 'Test' }];
  assert.deepEqual(filterGenerals(rows, '赵云'), rows.slice(0, 2));
  assert.deepEqual(filterGenerals(rows, 'test'), rows.slice(2));
  assert.equal(filterGenerals(rows, ''), rows);
});

function trialFixture(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1800000000000 });
  const scope = new ResourceScope();
  t.after(() => scope.dispose());
  const listeners = new Map(), calls = [], generals = new Map(), settings = new Map(), closed = new Set();
  const proxy = {
    on(type, _, handler) { listeners.set(type, handler); },
    off(type) { listeners.delete(type); },
  };
  const pools = [1, 2, 3].map(Id => ({ Id, MinGOpen: 3, InFactGeneralList: [11, 12, 13, 14, 15, 16],
    CantCloseGeneralList: [14], BfGList: [15], CanCloseBfAllCnt: 1 }));
  const manager = { HasGeneral: id => generals.get(id)?.owned === true,
    SelfGeneralDict: { getNumberKey: id => generals.get(id) } };
  const shield = {
    GetShieldGeneralGameModelNodeByIndex: scheme_id => scheme_id < 3 ? { scheme_id } : null,
    GetNewGeneralPoolComplianceByModeIdAndSection(mode) { return this.GetNewGeneralPoolCompliance(pools[mode - 1], false); },
    GetHasGeneralNumByModeIdAndSectionByVO: () => 3,
    GetBfHasClosedByVOCnt: () => 1,
    GetShieldGeneralState: (id, scheme) => closed.has(`${scheme}/${id}`),
    SendClientShieldGeneralOperateReq(open, scheme, id) { calls.push([open, scheme, id]); },
  };
  let self = { ClientId: 1, NickNameForLocal: '甲[1]' };
  const ctx = { scope, settings: { get: (key, fallback) => settings.get(key) ?? fallback,
    set: (key, value) => settings.set(key, value) }, game: {
    getSelf: () => self, getServerProxy: () => proxy,
    getClass: name => ({ GameGeneralManager: manager, GameShieldGeneralManager: shield })[name],
    getConfigData: () => ({ Root: { TongYongJinJiang: pools.map(({ Id }) => ({ id: Id, gamemodel: `${Id},1` })) } }),
  } };
  ctx.native = createPluginNative(ctx);
  const counted = (ID, trailCnt = 2) => ({ ID, trailCnt, useType: 1 });
  const timed = ID => ({ ID, EndTime: 1800003600, GoodsID: 100, useType: 2 });
  function setGeneral(row) {
    generals.set(row.ID, { IsTry: true, TrailCnt: row.trailCnt, EndTime: row.EndTime, owned: row.owned });
  }
  return { ctx, scope, calls, closed, setGeneral, counted, timed,
    account: ClientId => { self = { ...self, ClientId }; },
    advance: ms => t.mock.timers.tick(ms),
    owned(rows, Type = 0, Nickname = '甲') {
      if (Nickname === '甲') rows.forEach(setGeneral);
      listeners.get('ClientSelfbuygeneralRep')?.({ Protocol: { Nickname, Type, IsEnd: 1, GeneralIDList: rows } });
      t.mock.timers.tick(0);
    },
    count(ID, cnt) {
      setGeneral(counted(ID, cnt));
      listeners.get('decodeGeneralTrailCntChangeNtf')?.({ Protocol: { Data: { ProtoObj: { trail_info: [{ general_id: ID, cnt }] } } } });
      t.mock.timers.tick(0);
    },
  };
}

test('auto-disables newly acquired trials in bound schemes after each native confirmation', t => {
  const f = trialFixture(t);
  const options = createTrialCardShield(f.ctx);
  assert.equal(options.enabled(), true);
  f.owned([f.counted(11)], 1);
  f.count(11, 1);
  f.owned([f.counted(12)], 0, '乙');
  f.owned([f.counted(14), f.counted(15), { ...f.counted(16), owned: true }]);
  f.advance(300);
  assert.deepEqual(f.calls, []);
  f.count(11, 3);
  f.advance(300);
  assert.deepEqual(f.calls, [[false, 1, 11]]);
  f.advance(300);
  assert.equal(f.calls.length, 1);
  f.closed.add('1/11');
  f.advance(300);
  assert.deepEqual(f.calls, [[false, 1, 11], [false, 2, 11]]);
  f.closed.add('2/11');
  f.advance(300);
  f.closed.delete('1/11');
  f.count(11, 3);
  f.advance(300);
  assert.equal(f.calls.length, 2);

  f.owned([f.counted(11, 3), f.timed(12)], 1);
  f.advance(300);
  assert.deepEqual(f.calls.at(-1), [false, 1, 12]);
  f.account(2);
  f.closed.add('1/12');
  f.advance(300);
  assert.equal(f.calls.length, 3);
});

test('turning off the option cancels pending work and remembers the choice across activation', t => {
  const f = trialFixture(t);
  const options = createTrialCardShield(f.ctx);
  f.owned([f.timed(12)]);
  f.advance(1);
  options.set(false);
  f.advance(300);
  assert.deepEqual(f.calls, []);
  assert.equal(createTrialCardShield({ settings: f.ctx.settings }).enabled(), false);
  options.set(true);
  f.owned([f.timed(12)]);
  f.advance(300);
  assert.deepEqual(f.calls, []);
  f.owned([f.counted(13)]);
  f.advance(1);
  f.scope.dispose();
  f.advance(300);
  assert.deepEqual(f.calls, []);
});
