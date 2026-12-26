import test from 'node:test';
import assert from 'node:assert/strict';
import { ResourceScope } from '../src/core/resources.js';
import { createNativeAdapter, planRewards } from '../src/plugins/daily-rewards/native.js';
import { awaitClaim, createRewardsController } from '../src/plugins/daily-rewards/controller.js';
import { confirmedQuestAttempt, prepareActivityQuests } from '../src/plugins/daily-rewards/quest-rewards.js';
import { confirmedMailAttempt } from '../src/plugins/daily-rewards/mail-claims.js';
import { confirmedTunliangAttempt, planMilitaryRewards, planShanheRewards, syncShanheRewards } from '../src/plugins/daily-rewards/military-rewards.js';

class Events {
  listeners = new Set();
  on(event, caller, fn) { this.listeners.add({ event, caller, fn }); }
  off(event, caller, fn) {
    for (const row of this.listeners) if (row.event === event && row.caller === caller && row.fn === fn) this.listeners.delete(row);
  }
  emit(event, data) {
    for (const row of [...this.listeners]) if (row.event === event) row.fn.call(row.caller, data);
  }
}
const claim = action => awaitClaim(action, { timeout: 80, poll: 2, valid: () => true });
const packet = (data, errCode = 0) => ({ Protocol: { errCode, Data: { ProtoObj: data } } });
function quests() {
  const proxy = new Events(), sent = [];
  const task = {
    id: 55602, IsNewQusetType: true, IsFromServer: true, HasServerData: true, completeTimes: 0,
    HasAward: false, CanAward: true, CanRewardCount: 1, TaskConditions: [{ reqType: 6, reqId: 1, MaxCount: 600 }],
    baseVo: { maxComplete: 1, CanOneReceive: false, HaveSelectReward: false },
  };
  const manager = {
    allTasks: [task], GetServerTaskDataByTaskID: id => id === task.id ? task : null,
    getTaskListFromServer() {}, UpTaskState() {},
    RequestTaskAward(...args) { sent.push(args); },
  };
  const adapter = { manager: name => name === 'ActivityQuestManager' ? manager : null, proxy: () => proxy, day: () => '2026-12-26' };
  const plan = questInfo => planRewards(adapter, { tasks: true }, { questInfo }).actions;
  return { proxy, sent, task, manager, adapter, plan };
}

test('a tavern query and split quest packets cannot swallow online tiers or replace server progress with local ticks', async () => {
  const f = quests();
  f.manager.getTaskListFromServer = () => {
    f.proxy.emit('decodeUserQuestInfoRep', packet({ info: [{ quest_id: 161114 }] }));
    const row = { condition_id: 0, condition_cnt: 600 };
    f.proxy.emit(107009, packet({ info: [{ quest_id: 55602, condition_data: [row] }] }).Protocol);
    row.condition_cnt++;
    queueMicrotask(() => {
      f.proxy.emit('decodeUserQuestInfoRep', packet({ info: [{ quest_id: 55603, rewarded: 1 }] }));
      f.proxy.emit('decodeUserQuestInfoRep', packet({ info: [{ quest_id: 55603, rewarded: false }] }));
      f.proxy.emit('decodeUserQuestInfoRep', packet({ info: [{ quest_id: 55602, rewarded: true }] }, 2));
    });
  };
  const info = await prepareActivityQuests(f.adapter, { tasks: true, activities: true });
  assert.equal(info(55602).counts.get(0), 600);
  assert.equal(confirmedQuestAttempt(info, 'quest:55603:0'), true);
  assert.equal(confirmedQuestAttempt(info, 'quest:55602:0'), false);
  assert.deepEqual(f.plan(info).map(action => action.key), ['quest:55602:0']);
  assert.equal(f.proxy.listeners.size, 0);
  f.manager.destroyed = true;
  assert.equal(info(55602), undefined);
});

test('cancelling a partial quest list drops snapshots and all listeners', async () => {
  const f = quests(), stop = new AbortController();
  f.adapter.signal = stop.signal;
  const work = prepareActivityQuests(f.adapter, { tasks: true });
  f.proxy.emit(107009, packet({ info: [{ quest_id: 55602, rewarded: true }] }));
  stop.abort();
  assert.equal(await work, undefined);
  assert.equal(f.proxy.listeners.size, 0);
});

test('mandatory online time combined with a level condition still requires server seconds', () => {
  const f = quests();
  f.task.TaskConditions.push({ reqType: 23, reqId: 2, MaxCount: 5 });
  f.task.baseVo.reqConditionCount = 2;
  const progress = seconds => ({ counts: new Map([[0, seconds], [1, 10]]) });
  assert.equal(f.plan(() => progress(599)).length, 0);
  assert.equal(f.plan(() => progress(600)).length, 1);
});

test('non-batch daily login uses native count zero even near the end of a long list, and ignores error envelopes', async () => {
  const f = quests();
  f.task.id = 55601;
  f.task.TaskConditions = [{ reqType: 7 }];
  assert.equal(f.plan(() => ({ rewarded: true })).length, 0);
  assert.equal(f.plan(() => ({ completed: 1 })).length, 0);
  f.manager.allTasks.unshift(...Array.from({ length: 2050 }, (_, i) => ({ id: i + 1 })));
  const [action] = f.plan();
  const done = claim(action);
  assert.deepEqual(f.sent, [[55601, 0, 0]]);
  const result = { quest_id: 55601, op_type: 1, result: 0 };
  f.proxy.emit('decodeUserQuestOpRep', packet(result, 1));
  f.proxy.emit(107014, packet({ ...result, result: 203 }));
  const response = await done;
  assert.equal(response.status, 'rejected');
  assert.match(response.text, /203/);
  assert.equal(f.proxy.listeners.size, 0);
});

test('a targeted quest refresh can confirm by matching server count while the native object is stale', async () => {
  const f = quests();
  f.task.TaskConditions = [{ reqType: 7 }];
  f.manager.UpTaskState = ids => {
    f.sent.push(ids);
    f.proxy.emit('decodeUserQuestInfoRep', packet({ info: [{ quest_id: 55602, complete_cnt: 1 }] }));
  };
  const done = claim(f.plan()[0]);
  f.proxy.emit(107009, packet({ info: [{ quest_id: 55602, complete_cnt: 0 }, { quest_id: 55603, rewarded: true }] }));
  assert.equal((await done).status, 'confirmed');
  assert.deepEqual(f.sent, [[55602, 0, 0], [55602]]);
  assert.equal(f.proxy.listeners.size, 0);
});

test('repeatable quests with native progress arrays wait for updated counters before claiming another ordinal', () => {
  const f = quests();
  f.task.TaskConditions = [{ reqType: 61 }];
  f.task.condition_data = [{ condition_id: 0, condition_cnt: 1 }];
  Object.assign(f.task.baseVo, { maxComplete: 7, CanOneReceive: true });
  f.plan()[0].send();
  f.task.completeTimes++;
  assert.equal(f.plan().length, 0);
  f.task.condition_data = [{ condition_id: 0, condition_cnt: 1 }];
  f.plan()[0].send();
  assert.deepEqual(f.sent, [[55602, 0, 1], [55602, 0, 1]]);
});

function mailbox() {
  const mail = (mid, read) => ({
    mid, read, Geted: false, hasAttachMent: true, AttachmentType: 2,
    attachment: { getStringKey: key => ({ key: [mid], id: [100011], ctn: [1] })[key] },
  });
  const first = mail('a', 1), next = mail('b', 0), sent = [];
  const manager = {
    systemMailList: [first], friendMailList: [next],
    ReadMail(mid) { sent.push(['read', mid]); next.read = 1; },
    SendClientDbsGetgmawardReq(key, mid) {
      sent.push(['claim', mid]);
      (mid === 'a' ? first : next).Geted = true;
    },
  };
  const classes = { MailManager: manager, TimerManager: { ServerDate: new Date(2026, 11, 26) } };
  const adapter = createNativeAdapter({ window: {}, game: { getSelf: () => ({ ClientId: 41 }), getClass: name => classes[name] } });
  return { adapter, first, next, sent };
}

test('reloading after a late read acknowledgement releases the shared mailbox queue without marking the attachment claimed', async t => {
  const f = mailbox(), scope = new ResourceScope(), data = new Map();
  t.after(() => scope.dispose());
  const settings = { get: (key, fallback) => data.get(key) ?? fallback, set: (key, value) => data.set(key, structuredClone(value)) };
  const store = 'account:41:attempts';
  settings.set(store, { day: f.adapter.day(), items: { 'mail-read:a': { status: 'interrupted', workflowGroup: 'mail-read' } } });
  const controller = createRewardsController({ adapter: f.adapter, scope, settings, timeout: 50, poll: 1 });
  controller.options({ automatic: true, mail: true, tasks: false, activities: false, sign: false, welfare: false,
    codes: false, excludeRecruit: false, excludeTrial: false, excludeCoupon: false });
  assert.equal(confirmedMailAttempt(f.adapter, 'mail:a'), false);
  assert.equal(confirmedMailAttempt(f.adapter, 'mail-read:b'), false);
  assert.equal(confirmedMailAttempt(f.adapter, 'mail-read-v3:a:1'), false);
  await controller.run();
  assert.deepEqual(f.sent, [['claim', 'a'], ['read', 'b'], ['claim', 'b']]);
  assert.equal(controller.snapshot().confirmed, 2);
  assert.equal(settings.get(store).items['mail-read:a'].status, 'confirmed');
  assert.equal(confirmedMailAttempt(f.adapter, 'mail-read-v3:a:1'), true);
});

test('a queued mail cannot submit its stale key after attachment replacement or auto-delete reclassification', () => {
  for (const changes of [{ key: ['other'] }, { opt: ['sys'] }]) {
    const f = mailbox(), [action] = planRewards(f.adapter, { mail: true }).actions;
    const original = f.first.attachment.getStringKey;
    f.first.attachment.getStringKey = key => changes[key] ?? original(key);
    assert.equal(action.send(), false);
    assert.deepEqual(f.sent, []);
  }
});

test('an automatic read yields to a concurrent native mail read, then resumes once the slot is free', () => {
  const f = mailbox(), manager = f.adapter.manager('MailManager');
  const action = planRewards(f.adapter, { mail: true }).actions.find(item => item.key === 'mail-read:b');
  manager.readMailID = 'a';
  assert.equal(action.eligible(), false);
  assert.equal(action.send(), false);
  manager.readMailID = '';
  assert.equal(action.eligible(), true);
  action.send();
  assert.deepEqual(f.sent, [['read', 'b']]);
});

function battlePass() {
  const season = { id: 7, reward: 301, stime: '20261201T000000', etime: '20261231T235959' };
  const list = [{ id: 3, teamid: 301, point: 100, item: '100011,200', ffitem: '100011,300' }];
  const root = { battletask: [season], dailyreward: list, roguebp: [season], roguereward: list };
  const activity = new Events(), clock = { ServerDate: new Date(2026, 11, 26) };
  const adapter = { config: () => ({ root }), account: () => '41', shanheState: {},
    manager: name => ({ TimerManager: clock, ActivityManager: activity })[name] };
  return { adapter, activity, sent: [] };
}

test('屯粮令 queries a missing notification once and reconciles only the exact season, reward and track', async () => {
  const { adapter, activity, sent } = battlePass();
  Object.assign(activity, {
    HasDDZTLLRewardRed: true, DDZBattlePoint: 100, HadBuyDDZTLL: false, DDZBattleRewardList: [], DDZBattleAwardBpList: [],
    SendDDZTLLAwardReq(...args) { sent.push(args); },
    SendDDZTLLInfoReq() { sent.push('info'); this.DDZBattleRewardList = [3]; },
  });
  const [action] = planMilitaryRewards(adapter, activity).actions;
  assert.equal((await claim(action)).status, 'confirmed');
  assert.deepEqual(sent, [[3, false, false], 'info']);
  assert.equal(confirmedTunliangAttempt(adapter, action.key), true);
  for (const tier of ['7:3:1', '7:2:0', '6:3:0']) assert.equal(confirmedTunliangAttempt(adapter, 'activity:ddz-tll:tier:' + tier), false);
});

test('山河行牒 refreshes the current period once when the claim reply has no award list', async () => {
  const { adapter, activity, sent } = battlePass();
  Object.assign(activity, {
    RogueBPPeriodId: 7, IsRogueBPInPeriod: () => true, RogueBPScore: 100, HadBuyRogueBP: false,
    ReqRogueBPInfo() {
      this.RogueBPHaveRewardList = sent.length ? [3] : [];
      this.RogueBPHaveRewardList_bp = [];
      this.RogueBPQuerySucceeded = true;
      sent.push('info');
      this.emit('ROGUE_BP_INFO_SUC');
    },
    SendGetRogueBPRwdReq(...args) { sent.push(args); },
  });
  await syncShanheRewards(adapter, activity);
  const [action] = planShanheRewards(adapter, activity);
  assert.equal((await claim(action)).status, 'confirmed');
  assert.deepEqual(sent, ['info', [3, false, false], 'info']);
  assert.equal(activity.listeners.size, 0);
});
