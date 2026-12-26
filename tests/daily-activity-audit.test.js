import test from 'node:test';
import assert from 'node:assert/strict';
import { planActivities, prepareActivities } from '../src/plugins/daily-rewards/activities.js';
import { awaitClaim } from '../src/plugins/daily-rewards/controller.js';
import { createNativeAdapter, planRewards } from '../src/plugins/daily-rewards/native.js';

const selected = { activities: true, excludeRecruit: true, excludeCoupon: true, excludeTrial: true };
function fixture(managers, tables = {}) {
  const calls = [], bindings = new Set();
  const proxy = {
    on(event, caller, fn) { bindings.add({ event, caller, fn }); },
    off(event, caller, fn) {
      for (const row of bindings) if (row.event === event && row.caller === caller && row.fn === fn) bindings.delete(row);
    },
    emit(event, Protocol) { for (const row of bindings) if (row.event === event) row.fn({ Protocol }); },
  };
  const adapter = {
    manager: name => managers[name], proxy: () => proxy, config: name => tables[name],
    day: () => '2026-12-26', self: () => ({ OfficerLevel: 4 }),
    goods: id => ({ 10: { name: '活动币' }, 11: { name: '抵价券' }, 12: { name: '武将体验卡' } })[id],
  };
  const actions = (options = selected) => planRewards(adapter, options).actions;
  const claim = async action => {
    const result = await awaitClaim(action, { valid: () => true, timeout: 50, poll: 2 });
    assert.equal(bindings.size, 0);
    return result.status;
  };
  return { calls, proxy, adapter, actions, claim };
}

test('invite login and assist coins pass default exclusions only with current known coin details', async () => {
  const config = { roundId: 7, priceId: 10, dailyLoginNum: 20 };
  const activity = { InviteLoginCfg: config, InviteLoginInfo: { assistList: [
    { id: 1, type: 2, time: 100, count: 0 }, { id: 2, type: 2, time: 0, count: 1 },
    { id: 3, type: 0, count: 4 }, { id: 4, type: 3, state: false, count: 5 },
    { id: 5, type: 998, count: 1 },
  ] }, SendReqInviteLoginGetCoin(id, round) {
    f.calls.push([id, round]);
    f.proxy.emit(170011, { Data: { ProtoObj: { id: id + 1, result: 0 } } });
    f.proxy.emit(170011, { Data: { ProtoObj: { id, result: id === 1 ? 0 : 2 } } });
  } };
  const f = fixture({ ActivityManager: activity });
  const actions = f.actions();
  assert.deepEqual(actions.map(action => action.key), ['invite-coin:7:1', 'invite-coin:7:3']);
  assert.deepEqual(actions.map(action => action.rewards()), [[{ ItemID: 10, ItemNum: 20 }], [{ ItemID: 10, ItemNum: 4 }]]);
  assert.equal(await f.claim(actions[0]), 'confirmed');
  assert.equal(await f.claim(actions[1]), 'rejected');
  for (const priceId of [11, 12, 999, 0]) {
    config.priceId = priceId;
    assert.equal(f.actions().length, 0);
    assert.equal(actions[0].send(), false);
  }
  config.priceId = 10;
  config.roundId++;
  assert.equal(actions[1].send(), false);
  assert.deepEqual(f.calls, [[1, 7], [3, 7]]);
});

test('modern tavern accepts cached display rows, checks live selection and uses numeric quest replies', async () => {
  const task = { CanAward: true, HasServerData: true, IsFromServer: true, IsNewQusetType: true, completeTimes: 0,
    baseVo: { HaveSelectReward: false, taskSelectReward: [{ id: 1 }], TaskRewardItem: [{ ItemID: 10 }] } };
  const manager = { GetServerTaskDataByTaskID() {}, RequestTaskAward(id, choice, count) {
    f.calls.push([id, choice, count]);
    f.proxy.emit(107014, { Data: { ProtoObj: { quest_id: id, op_type: 1, result: 0 } } });
  } };
  const f = fixture({ TaskManager: manager, ActivityQuestManager: { GetServerTaskDataByTaskID: id => id === 161114 ? task : null } });
  const [action] = f.actions();
  assert.equal(action?.key, 'tavern-task:161114');
  assert.equal(await f.claim(action), 'confirmed');
  for (const flag of [true, undefined]) {
    task.baseVo.HaveSelectReward = flag;
    assert.equal(action.send(), false);
    assert.equal(f.actions().length, 0);
  }
  assert.deepEqual(f.calls, [[161114, 0, 0]]);
});

test('a closed pass does not consume a claim and live reward changes respect exclusions', () => {
  const reward = { ID: 1, ItemInfo: { ItemID: 10 }, Point: 4 };
  const pass = { VO: { ID: 6, IsInOpenTime: true, RewardList: [, reward] },
    CurPoints: 8, awardsLow: [], HasGetReward() { return false; } };
  let closed = false;
  const manager = { PassdataDic: { _maps: { 6: pass } }, GetPassData: () => pass, IsClosed: () => closed,
    SendSetOutRewardReq: (...args) => f.calls.push(args) };
  const f = fixture({ NewFuLiManager: manager });
  const [action] = f.actions();
  assert.equal(action.key, 'pass:6:1:0');
  closed = true;
  assert.equal(f.actions().length, 0);
  assert.equal(action.eligible(), false);
  assert.equal(action.send(), false);
  closed = false;
  pass.VO.RewardList[1] = { ...reward, ItemInfo: { ItemID: 11 } };
  assert.equal(action.send(), false);
  assert.deepEqual(f.calls, []);
});

test('chapter rewards use only synchronized base grants, preserving rank, item and native gating', async () => {
  const rows = [
    { chapter: 1, needExp: 1, officialRank: 2, reward: '10,1' },
    { chapter: 2, needExp: 5, officialRank: 4, reward: '10,1', experienceReward: '12,1' },
    { chapter: 3, needExp: 7, officialRank: 4, reward: '11,1' },
    { chapter: 4, needExp: 8, officialRank: 5, reward: '10,1' },
    { chapter: 5, needExp: 12, officialRank: 4, reward: '10,1' },
    { chapter: 6, needExp: 0, officialRank: 4, reward: '10,1' },
    { chapter: 7, needExp: 1, officialRank: 2, reward: '' },
  ];
  const claimed = new Set([1]), tables = {};
  let enabled = true;
  const manager = {
    MainTaskExp: 10, mainRewardInfo: 2, CheckShowMainChapterRed: () => enabled,
    IsGetChapterReward: id => claimed.has(id),
    OnMainChapterRewardReq(id, kind) { f.calls.push([id, kind]); claimed.add(id); },
  };
  const f = fixture({ TaskManager: manager }, tables);
  f.adapter.loadConfig = name => {
    assert.equal(name, 'sys_h5_task_main');
    tables['sys_h5_task_main.sgs'] = { root: { LevelReward: rows } };
  };
  const tasks = { ...selected, tasks: true, activities: false };
  await prepareActivities(f.adapter, tasks);
  assert.equal(f.actions().length, 0);
  const actions = f.actions(tasks);
  assert.deepEqual(actions.map(a => a.key), ['main-chapter:2']);
  const [action] = actions;
  assert.equal(action.category, 'tasks');
  manager.mainRewardInfo = null;
  assert.equal(f.actions(tasks).length, 0);
  assert.equal(action.send(), false);
  manager.mainRewardInfo = 2;
  enabled = false;
  assert.equal(action.send(), false);
  enabled = true;
  rows[1].reward = '11,1';
  assert.equal(action.send(), false);
  rows[1].reward = '10,1';
  assert.equal(await f.claim(action), 'confirmed');
  assert.deepEqual(f.calls, [[2, 'chapter_award_type_base']]);
  assert.equal(f.actions(tasks).length, 0);
  assert.equal(action.send(), false);
});

test('numeric native activity listeners discover current managers and correlated streak replies', async () => {
  const activity = { SendReqInviteLoginGetCoin() {} }, ranked = { RequestLevelAward() {} };
  const adapter = createNativeAdapter({ window: {}, game: { getClass() {},
    getServerProxy: () => ({ _events: { 170013: { caller: activity }, 23041: { caller: ranked } } }) } });
  assert.equal(adapter.manager('ActivityManager'), activity);
  assert.equal(adapter.manager('TianTiManager'), ranked);
  const manager = { DDZ2023WinAwardGetState: () => 1,
    SendDDZ2023StreakWinAwardReq(id) { f.proxy.emit(29260, { rewardId: id, result: 1 }); } };
  const f = fixture({ ActivityGameDataManager: manager },
    { 'hd_fight_lord_config.sgs': { WinningStreak: [{ Id: 1, RequireSuccess: 3, goodslist: '10,1' }] } });
  const [action] = planActivities(f.adapter, selected).actions;
  assert.equal(await f.claim(action), 'confirmed');
});

test('chapter recheck needs current server state, not the red dot or a missing bitset', () => {
  const task = { IsGetChapterReward: id => id === 4, OnMainChapterRewardReq() {} };
  const adapter = createNativeAdapter({ window: {}, game: { getClass() {},
    getServerProxy: () => ({ _events: { 107050: { caller: task } } }) } });
  assert.equal(adapter.confirmedAttempt('main-chapter:4'), false);
  task.mainRewardInfo = 16;
  assert.equal(adapter.confirmedAttempt('main-chapter:4'), true);
  assert.equal(adapter.confirmedAttempt('main-chapter:3'), false);
  task.destroyed = true;
  assert.equal(adapter.confirmedAttempt('main-chapter:4'), false);
});

test('fixed festival dates keep the native string and require an exact sign, date and result', async () => {
  const row = { date: '20261226', itemId: 10, itemCount: 1, stat: false };
  const data = { id: 7, awards: [row] };
  const activity = { NewFestivalSignDataDic: { _maps: { 7: data } }, GetNewFestivalSignData() { return data; },
    NewFestivalSignNeedShow: () => true, GetFesSignAwdState: value => value.stat ? 1 : 2,
    SendNewClientFestivalSignGetRewardReq(signId, date) {
      f.calls.push([signId, date]);
      f.proxy.emit(200003, { Data: { ProtoObj: { signId, date, result: 'ERes_OK' } } });
    } };
  const f = fixture({ ActivityManager: activity });
  const [action] = f.actions();
  assert.equal(await f.claim(action), 'confirmed');
  assert.deepEqual(f.calls, [[7, '20261226']]);
  const accepts = action.confirmations[0].accept;
  const packet = { signId: 7, date: row.date, result: 'ERes_OK' };
  for (const change of [{ signId: 8 }, { date: '20261225' }, { result: undefined }, { result: 'ERes_NotToday' }]) {
    assert.equal(accepts({ Protocol: { Data: { ProtoObj: { ...packet, ...change } } } }), false);
  }
  row.stat = true;
  assert.equal(action.send(), false);
  assert.equal(action.done(), true);
});

test('a broken legacy festival config does not hide accumulated sign rewards', async () => {
  const data = { id: 7, awards: [{ day: 5, itemId: 10, itemCount: 1 }] };
  const activity = { SendClientFestivalSignGetRewardReq() {}, get FestivalSignConfigDic() { throw Error('not ready'); },
    AccumlateSignConfigDic: { _maps: { 7: data } }, AccumlateSignNeedShow: () => true, GetAccumlateAwdState: () => 2,
    SendNewClientAccumlateSignGetRewardReq(signId, day) {
      f.proxy.emit(200095, { Data: { ProtoObj: { signId, day, result: 4 } } });
    } };
  const f = fixture({ ActivityManager: activity });
  const [action] = f.actions();
  assert.equal(action?.key, 'accum-sign:7:5');
  assert.equal(await f.claim(action), 'rejected');
});

test('more than 200 excluded or unavailable activity grants leave later rewards visible', () => {
  const activity = { InviteLoginCfg: { roundId: 7, priceId: 11 },
    InviteLoginInfo: { assistList: Array.from({ length: 201 }, (_, i) => ({ id: i + 1, type: 0, count: 1 })) },
    SendReqInviteLoginGetCoin() {} };
  const beans = { DdzFreeBeanCount: 0, CanGetDdzFreeBean: true, SendClientGetWeekFreeBeanReq() {} };
  const f = fixture({ ActivityManager: activity, ActivityGameDataManager: beans });
  assert.deepEqual(f.actions().map(a => a.key), ['free-beans:0']);
});
