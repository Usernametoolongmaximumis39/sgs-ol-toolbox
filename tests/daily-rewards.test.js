import { createIcon } from '../src/ui/icons.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createGameAdapter } from '../src/core/game.js';
import { ResourceScope } from '../src/core/resources.js';
import { Settings } from '../src/core/storage.js';
import { PluginManager } from '../src/core/plugins.js';
import { SessionJournal } from '../src/core/session.js';
import { ThemeRegistry } from '../src/core/themes.js';
import plugin from '../src/plugins/daily-rewards/index.js';
import { createNativeAdapter, nativeMethod, planRewards, taskSkipReason } from '../src/plugins/daily-rewards/native.js';
import { awaitClaim, createRewardsController, rewardWorkflowGroup } from '../src/plugins/daily-rewards/controller.js';

class Emitter {
  constructor() { this._events = {}; }
  on(type, caller, fn) { (this._events[type] ||= []).push({ caller, fn }); }
  off(type, caller, fn) { this._events[type] = (this._events[type] || []).filter(item => item.caller !== caller || item.fn !== fn); }
  event(type, ...args) { for (const item of [...(this._events[type] || [])]) item.fn.apply(item.caller, args); }
}
function storage() { const map = new Map(); return new Settings({ getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) }, 'daily:'); }
function fixture(t, change = {}) {
  const scope = new ResourceScope(); t.after(() => scope.dispose());
  const sent = [], classes = {}, proxy = new Emitter();
  const self = { ClientId: 41, VipActiveLevel: 2, OfficerLevel: 0 };
  const login = Object.assign(new Emitter(), { LoginUserName: 'test-account', IsOnLine: true, signDataInit: true, CheckInfo: [1], SubCheckGetInfo: [], VipPrizeGetInfo: [], AddupprizeDays: [], TotalSignNum: 1,
    RequestLoginPrize(day, kind) { sent.push(['sign', day, kind]); this[kind === 1 ? 'SubCheckGetInfo' : kind === 2 ? 'VipPrizeGetInfo' : 'AddupprizeDays'].push(day); this.event('GET_LOGIN_REWARD', kind, day); } });
  const first = { mid: 'm1', hasAttachMent: true, AttachmentType: 2, Geted: false, attachment: { getStringKey: key => key === 'key' ? ['gift-key'] : [] } };
  const second = { mid: 'm2', hasAttachMent: true, AttachmentType: 1, Geted: false, attachment: { getStringKey: key => key === 'key' ? ['gift-key-2'] : key === 'id' ? ['42'] : [] } };
  const mail = Object.assign(new Emitter(), { systemMailList: [first, second], friendMailList: [],
    SendClientDbsGetgmawardReq(key, id, sender) { sent.push(['mail-item', key, id, sender]); first.Geted = true; this.event('GET_GIFT_SUCCESS'); },
    DeleteMail() { throw new Error('Must never delete mail'); }, ReadMail() { throw new Error('Must never need a read request'); } });
  const gift = Object.assign(new Emitter(), { SendMySingleGift(id, key, mid) { sent.push(['mail-gift', id, key, mid]); second.Geted = true; mail.event('GET_GIFT_SUCCESS'); } });
  const task = { id: 101, CanAward: true, HasAward: false, CanRewardCount: 1, baseVo: { name: '每日活跃', clientTaskType: 3, maxComplete: 1 }, TaskConditions: [{ reqType: 1 }] };
  const tasks = Object.assign(new Emitter(), { allTasks: [task], GetServerTaskDataByTaskID(id) { return id === 101 ? task : null; },
    RequestTaskAward(id, selected, count) { sent.push(['task', id, selected, count]); task.HasAward = true; task.CanAward = false; this.event('REWARD_REP', id); } });
  const ranked = Object.assign(new Emitter(), { NewPWDailyRewardId: 0, NewPWDailyWinNum: 3,
    get CanGetDailyReward() { return this.NewPWDailyRewardId < 2; },
    reqDailyReward() { sent.push(['ranked', this.NewPWDailyRewardId + 1]); this.NewPWDailyRewardId++; this.event('NEWTTRANKDATA_CHANGE'); } });
  // Object.assign materializes getters; use a native-style getter here.
  Object.defineProperty(ranked, 'CanGetDailyReward', { configurable: true, get() { return this.NewPWDailyRewardId < 2; } });
  const timer = { ServerDate: new Date(2026, 10, 13) };
  Object.assign(classes, { LoginManager: login, MailManager: mail, GiftManager: gift, TaskManager: tasks, TianTiManager: ranked, TimerManager: timer, UserData: { Self: self } });
  const signConfig = { root: { bigprize: [{ month: 11, loginday: 1, goods: '1,1', doubleVipLevel: 1, totalRewards: '2,1' }] } };
  const scene = { SceneName: 'ModeScene', proxy };
  const gifts = { bindingcode: [{ GiftId: 10001, BangDingMa: '测试绑定口令' }] };
  const game = { getScene: () => scene, getRenderedScene: () => scene, getClass: name => classes[name], getSelf: () => self, getServerProxy: () => proxy, getConfigData: name => name === 'gn_zonghe' ? signConfig : name === 'gn_dbs_giftbag' ? gifts : null };
  const adapter = createNativeAdapter({ window: {}, game });
  const settings = storage();
  settings.set("account:41:options", { schemaVersion: 2, excludeRecruit: false, excludeCoupon: false, excludeTrial: false });
  const controller = createRewardsController({ adapter, settings, scope, timeout: 40, poll: 2, ...change });
  return { scope, sent, classes, proxy, self, login, mail, gift, first, second, task, tasks, ranked, timer, game, adapter, controller, settings };
}

// Drive one scheduled cycle without waiting for a real minute.
const enable = controller => { controller.options({ automatic: true }); return controller; };

test('只有斗地主可以通过核心触发本账号补领，停用领奖插件释放入口', async t => {
  const f = fixture(t);
  Object.assign(f.game.getScene(), { SceneName:'DouDiZhu2023Scene', adManager:{
    proxy:f.proxy, DdzFreeBeanCount:0, CanGetDdzFreeBean:true,
    SendClientGetWeekFreeBeanReq() { f.sent.push(++this.DdzFreeBeanCount); },
  } });
  const records = new Map(), { window } = new JSDOM('<main></main>', { url:'https://example.test/' });
  const manager = new PluginManager({ settings:f.settings, journal:new SessionJournal(),
    store:{ list:async()=>[...records.values()], put:async r=>records.set(r.id,r) },
    context:{ window, document:window.document, game:f.game, themes:new ThemeRegistry(f.settings),
      ui:{registerPanel:()=>()=>{}} } });
  t.after(()=>{manager.dispose(); window.close();});
  let poker, other;
  manager.registerBuiltin(plugin);
  for (const id of ['poker-lobby','unrelated']) manager.registerBuiltin({
    manifest:{id,name:id,version:'1.0.0',apiVersion:1,categories:[]},
    activate(ctx) { if (id === 'poker-lobby') poker = ctx; else other = ctx; },
  });
  await manager.init();
  assert.ok(manager.list().find(p=>p.id==='daily-rewards')?.active,manager.errors.join());
  assert.equal(other.requestPokerBeans,undefined);
  assert.equal(poker.registerPokerBeanClaim,undefined);
  assert.equal(await poker.requestPokerBeans('41',()=>true),undefined);
  assert.deepEqual(f.sent,[1]);
  await manager.disable('daily-rewards');
  assert.equal(poker.requestPokerBeans('41',()=>true),null);
  await manager.enable('daily-rewards');
  await poker.requestPokerBeans('41',()=>true);
  assert.deepEqual(f.sent,[1,2]);
});

test('云端补领复用账号日账，每次只取一份低保，两份用完后仍能领任务豆', async t => {
  const f = fixture(t);
  const beans = f.classes.ActivityGameDataManager = {
    CanGetDdzFreeBean: true, DdzFreeBeanCount: 0,
    SendClientGetWeekFreeBeanReq() { f.sent.push(['free', this.DdzFreeBeanCount++]); },
  };
  f.controller.options({ codes: false });
  const claim = () => f.controller.claimBeans('41', () => true);
  await claim();
  assert.deepEqual(f.sent, [['free', 0]]);
  await claim();
  await claim();
  assert.deepEqual(f.sent, [['free', 0], ['free', 1]]);
  assert.equal(beans.DdzFreeBeanCount, 2);
  f.task.baseVo.TaskRewardItem = [{ ItemID: 9020101, ItemNum: 50 }];
  await claim();
  assert.deepEqual(f.sent, [['free', 0], ['free', 1], ['task', 101, 0, 1]]);
  assert.equal(f.controller.automaticEnabled(), false);
  const entries = f.settings.get('account:41:attempts').items;
  assert.equal(entries['free-beans:1'].status, 'confirmed');
  beans.DdzFreeBeanCount = 0;
  await claim();
  assert.equal(f.sent.length, 3);
  f.timer.ServerDate.setDate(14);
  await claim();
  assert.deepEqual(f.sent.at(-1), ['free', 0]);
});

test('补领遵守排除和取消，定时领取在途时不重复发同一份低保', async t => {
  const f = fixture(t);
  const beans = f.classes.ActivityGameDataManager = {
    CanGetDdzFreeBean: true, DdzFreeBeanCount: 0,
    SendClientGetWeekFreeBeanReq() { f.sent.push('free'); },
  };
  f.controller.options({ excludeBeans: true, codes: false });
  await f.controller.claimBeans('41', () => true);
  f.controller.options({ excludeBeans: false });
  await f.controller.claimBeans('42', () => true);
  await f.controller.claimBeans('41', () => false);
  assert.deepEqual(f.sent, []);
  f.controller.options({ automatic: true, mail: false, tasks: false, sign: false, welfare: false });
  const run = f.controller.run();
  const topUp = f.controller.claimBeans('41', () => beans.DdzFreeBeanCount === 0);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(f.sent, ['free']);
  beans.CanGetDdzFreeBean = false;
  beans.DdzFreeBeanCount++;
  await Promise.all([run, topUp]);
  assert.deepEqual(f.sent, ['free']);
});

test('check-in listeners and existing monthly index work after native configuration has been consumed', async t => {
  const f = fixture(t);
  delete f.classes.LoginManager;
  delete f.classes.TimerManager;
  f.proxy._events.ClientLoginCheckinInfoRep = { caller: f.login };
  f.proxy._events[20096] = [{ caller: f.timer }];
  f.classes.ZongHeConfig_json = class { static instance = { loginPriceDict: new Map([[11, [
    { Month: 11, LoginDay: 1, Goods: { ItemID: 100016 }, DoubleVipLevel: 2, TotalGoods: { ItemID: 100016 } },
  ]]]) }; };
  f.game.getConfigData = () => ({ root: { bigprize: [] } });
  f.controller.options({ automatic: true, mail: false, tasks: false, activities: false, welfare: false, codes: false, excludeTrial: true });
  await f.controller.run();
  assert.deepEqual(f.sent, [['sign', 1, 1], ['sign', 1, 2], ['sign', 1, 5]]);
});

test('reloaded sign and rank intents unlock only their next tiers with exact native evidence', async t => {
  const f = fixture(t);
  f.tasks.allTasks = [];
  f.controller.options({ automatic: true, mail: false, activities: false, welfare: false, codes: false });
  f.settings.set('account:41:attempts', { day: f.adapter.day(), items: {
    'sign:1:1': { status: 'pending' }, 'ranked:1': { status: 'interrupted' },
  } });
  f.login.SubCheckGetInfo.push(2);
  await f.controller.run();
  assert.deepEqual(f.sent, []);
  f.login.SubCheckGetInfo.push(1);
  f.ranked.NewPWDailyRewardId = 1;
  await f.controller.run();
  assert.deepEqual(f.sent, [['sign', 1, 2], ['sign', 1, 5], ['ranked', 2]]);
  assert.deepEqual(f.controller.snapshot().issues, []);
});

test('historical and precondition-blocked tasks do not starve the tail or count against the send cap', async t => {
  const f = fixture(t);
  f.controller.options({ automatic: true, sign: false, mail: false, activities: false, welfare: false, codes: false });
  f.ranked.NewPWDailyRewardId = 2;
  const items = {}, all = new Map();
  for (let id = 1000; id < 3200; id++) {
    all.set(id, { ...f.task, id, CanAward: id < 1200 || id >= 3198 });
    if (id < 1200) items['task:' + id] = { status: 'confirmed' };
  }
  all.get(3198).baseVo = { ...f.task.baseVo, prevTask: 3199 };
  f.tasks.allTasks = { _maps: Object.fromEntries(all) };
  f.tasks.GetServerTaskDataByTaskID = id => all.get(id);
  f.tasks.RequestTaskAward = id => { f.sent.push(id); all.get(id).HasAward = true; };
  f.settings.set('account:41:attempts', { day: f.adapter.day(), items });
  await f.controller.run();
  assert.deepEqual(f.sent, [3199, 3198]);
  assert.equal(f.controller.snapshot().confirmed, 2);
});

test('only completed server use counters can distinguish recruitment and skin milestones from a new cost', () => {
  for (const [label, item] of [['消耗50个招募令', 8100201], ['累计消耗50个皮肤包', 435401]]) {
    const task = { CanAward: true, IsNewQusetType: true, completeTimes: 0,
      baseVo: { name: label, maxComplete: 1, HaveSelectReward: false },
      TaskConditions: [{ reqId: 1, reqType: 19, Param1: item, MaxCount: 50 }],
      condition_data: [{ condition_id: 0, condition_cnt: 50 }] };
    assert.equal(taskSkipReason(task), '');
    for (const change of [{ condition_data: [] }, { condition_data: [{ condition_cnt: 49 }] },
      { TaskConditions: [{ ...task.TaskConditions[0], reqType: 30 }] },
      { TaskConditions: [{ ...task.TaskConditions[0], Param1: 1 }] },
      { baseVo: { ...task.baseVo, desc: '领取时扣除1张手气卡' } },
      { baseVo: { ...task.baseVo, HaveSelectReward: true } }]) {
      assert.notEqual(taskSkipReason({ ...task, ...change }), '');
    }
  }
});

test('legacy single award accepts the matching native response only and releases all listeners', async t => {
  const f = fixture(t);
  f.ranked.NewPWDailyRewardId = 2;
  f.controller.options({ automatic: true, sign: false, mail: false, welfare: false, activities: false, codes: false });
  f.task.baseVo.CanOneReceive = false;
  f.tasks.RequestTaskAward = (...args) => {
    f.sent.push(args);
    f.proxy.event(22010, { TaskID: 102, CompleteTimes: 1 });
    f.proxy.event('SmsgClientTaskRewardResponse', { Protocol: { TaskID: 101, errCode: 2, CompleteTimes: 1 } });
    f.proxy.event('SmsgClientTaskRewardResponse', { Protocol: { TaskID: 101 } });
    f.proxy.event(22010, { TaskID: 101, CompleteTimes: 0 });
  };
  await f.controller.run();
  assert.deepEqual(f.sent, [[101, 0, 0]]);
  assert.equal(f.controller.snapshot().confirmed, 1);
  assert.equal(Object.values(f.proxy._events).flat().length, 0);
});

test('one unavailable category does not discard unrelated actions or report a complete scan', async t => {
  const f = fixture(t);
  f.adapter.signRows = () => { throw new Error('loading'); };
  f.controller.options({ automatic: true, mail: false, welfare: false, activities: false, codes: false });
  await f.controller.run();
  assert.deepEqual(f.sent, [['task', 101, 0, 1], ['ranked', 1], ['ranked', 2]]);
  assert.match(f.controller.snapshot().status, /部分奖励数据未就绪/);
});

test('a change after saving the intent cancels before dispatch and leaves the reward available', async t => {
  const f = fixture(t);
  f.controller.options({ automatic: true, sign: false, welfare: false, tasks: false, activities: false, codes: false });
  const unsubscribe = f.controller.subscribe(state => {
    if (state.config.mail && state.status.startsWith('正在领取：邮件')) f.controller.options({ mail: false });
  });
  await f.controller.run(); unsubscribe();
  assert.deepEqual(f.sent, []);
  assert.deepEqual(f.settings.get('account:41:attempts').items, {});
  f.controller.options({ mail: true });
  await f.controller.run();
  assert.deepEqual(f.sent.map(row => row[0]), ['mail-item', 'mail-gift']);
});

function onlineRewards(t) {
  const f = fixture(t, { timeout: 100 });
  f.controller.options({ automatic: true, sign: false, mail: false, tasks: true, activities: false, welfare: false, codes: false });
  f.ranked.NewPWDailyRewardId = 2;
  f.tasks.allTasks = [];
  const online = [600, 900, 1200].map((seconds, i) => ({
    id: 55602 + i, IsNewQusetType: true, HasServerData: true, IsFromServer: true, completeTimes: 0,
    baseVo: { name: '在线奖励·' + '一二三'[i], maxComplete: 1, HaveSelectReward: false, CanOneReceive: false, prevTask: i ? 55601 + i : 0 },
    TaskConditions: [{ reqId: 1, reqType: 6, MaxCount: seconds }],
    CanAward: true, CanRewardCount: 1, HasAward: false,
  }));
  const manager = f.classes.ActivityQuestManager = {
    allTasks: online, GetServerTaskDataByTaskID: id => online.find(task => task.id === id),
    getTaskListFromServer() { f.proxy.event('decodeUserQuestInfoRep', { Protocol: { Data: { ProtoObj: { info: f.info } } } }); },
    UpTaskState(ids) { f.sent.push(['query', ...ids]); },
  };
  f.tasks.RequestTaskAward = (...args) => { f.sent.push(['claim', ...args]); };
  return Object.assign(f, { online, manager, info: online.map(task => ({
    quest_id: task.id, condition_data: [{ condition_id: 0, condition_cnt: task.TaskConditions[0].MaxCount }],
  })) });
}

test('online rewards wait for the server threshold, then query a lost receipt and follow the chain', async t => {
  const f = onlineRewards(t);
  const progress = f.info[0].condition_data[0];
  progress.condition_cnt = 599;
  const refresh = f.manager.getTaskListFromServer;
  f.manager.getTaskListFromServer = () => { refresh(); progress.condition_cnt++; };
  await f.controller.run();
  assert.deepEqual(f.sent, [], 'a local second after the reply cannot unlock the first or later tiers');
  assert.deepEqual(f.controller.snapshot().issues, []);
  f.manager.UpTaskState = ([id]) => {
    f.sent.push(['query', id]);
    Object.assign(f.manager.GetServerTaskDataByTaskID(id), { HasAward: true, completeTimes: 1 });
  };
  await f.controller.run();
  assert.deepEqual(f.sent, [55602, 55603, 55604].flatMap(id => [['claim', id, 0, 0], ['query', id]]));
  assert.equal(f.controller.snapshot().confirmed, 3);
  assert.deepEqual(f.controller.snapshot().issues, []);
});

test('reloaded online attempts require matching server evidence and never reissue a claim', async t => {
  const f = onlineRewards(t), storageKey = 'account:41:attempts';
  f.settings.set(storageKey, { day: f.adapter.day(), items: {
    'quest:55602:0': { status: 'unconfirmed', label: '在线奖励·一（任务 55602）' },
    'quest:7003:163': { status: 'interrupted' },
  } });
  f.info.push({ quest_id: 7003, complete_cnt: 163 });
  f.info[1].rewarded = true;
  await f.controller.run();
  assert.equal(f.controller.snapshot().issues.length, 2);
  f.info[0].rewarded = true;
  f.info.at(-1).complete_cnt++;
  await f.controller.run();
  assert.deepEqual(f.controller.snapshot().issues, []);
  assert.deepEqual(Object.values(f.settings.get(storageKey).items).map(item => item.status), ['confirmed', 'confirmed']);
  assert.deepEqual(f.sent, []);
});

test('online claims skip unrelated or missing progress and never treat a query as a receipt', async t => {
  const f = onlineRewards(t), first = f.info.shift();
  await f.controller.run();
  f.info.push({ quest_id: first.quest_id, condition_data: [{ condition_id: 1, condition_cnt: 600 }] });
  await f.controller.run();
  assert.deepEqual(f.sent, []);
  f.info.pop();
  f.info.push(first);
  await f.controller.run();
  await f.controller.run();
  assert.deepEqual(f.sent, [['claim', 55602, 0, 0], ['query', 55602]]);
  assert.deepEqual(f.controller.snapshot().issues.map(item => item.key), ['quest:55602:0']);
  assert.equal(f.proxy._events.decodeUserQuestInfoRep.length, 0);
  assert.equal(f.proxy._events.decodeUserQuestOpRep.length, 0);
});

test('officer tasks reserve quest IDs and only confirm on explicit point zero, even with exclusions', async t => {
  const f = fixture(t); f.self.OfficerLevel = 2;
  const points = new Map([[601, 20], [602, 15]]);
  f.classes.OfficerManager = Object.assign(new Emitter(), { TaskStatusDic: points,
    hasListener(type) { return !!this._events[type]?.length; },
    SendClientGJGetTaskPointReq(id) { f.sent.push(['officer', id]); } });
  f.game.getConfigData = name => name === 'h5_officer' ? { root: { task: [
    { id: 601, taskid: 101, officer: 1 }, { id: 602, taskid: 102, officer: 2, preTask: 601 },
  ] } } : null;
  const plan = tasks => planRewards(f.adapter, { tasks, excludeTrial: true }).actions;
  assert.equal(plan(false).length, 0);
  assert.deepEqual(plan(true).map(a => a.key), ['officer-task:601']);
  const [action] = plan(true);
  const waiting = awaitClaim(action, { valid: () => true, timeout: 500, poll: 5 });
  const [duplicate] = plan(true); duplicate.send(); duplicate.releaseClaim();
  assert.deepEqual(f.sent, [['officer', 601]]);
  points.delete(601); assert.equal(action.done(), false);
  points.set(601, 0);
  assert.equal((await waiting).status, 'confirmed');
  assert.equal(f.classes.OfficerManager.hasListener('sgs.toolbox.officer.pending.601'), false);
  assert.deepEqual(plan(true).map(a => a.key), ['officer-task:602']);
  f.controller.options({ sign: false, mail: false, tasks: true, activities: false, welfare: false, codes: false });
  f.ranked.NewPWDailyRewardId = 2;
  f.classes.OfficerManager.SendClientGJGetTaskPointReq = id => {
    f.sent.push(['officer', id]); points.set(id, 0);
  };
  await enable(f.controller).run();
  assert.deepEqual(f.sent, [['officer', 601], ['officer', 602]]);
  assert.equal(f.controller.snapshot().confirmed, 1);
});

test('conditional return rewards and raw selection lists never issue ordinary task claims', async t => {
  const f = fixture(t); f.ranked.NewPWDailyRewardId = 2;
  f.task.baseVo = { _name: '回归登录-第四天', _rewardItem: { ReturnReward: { RewardItem: [] } } };
  f.controller.options({ sign: false, mail: false });
  await enable(f.controller).run();
  assert.equal(f.sent.length, 0);
  assert.match(f.controller.snapshot().capabilities.map(n => n.text).join(''), /回归登录-第四天.*回归任务已排除/);
  f.task.baseVo = { _name: '二选一', taskSelectReward: [{ id: 1 }, { id: 2 }] };
  await f.controller.run();
  assert.equal(f.sent.length, 0);
  assert.match(f.controller.snapshot().capabilities.map(n => n.text).join(''), /需要选择奖励/);
});

test('task rejection matches exact task, persists error and removes proxy listeners', async t => {
  const f = fixture(t); f.ranked.NewPWDailyRewardId = 2;
  f.controller.options({ sign: false, mail: false });
  f.tasks.RequestTaskAward = id => {
    f.sent.push(['task', id]);
    f.proxy.event('SmsgTaskFailed', { Protocol: { TaskID: 999, ErrorCode: 7 } });
    f.proxy.event('SmsgTaskFailed', { Protocol: { TaskID: id, ErrorCode: 23 } });
  };
  await enable(f.controller).run();
  const issue = f.controller.snapshot().issues[0];
  assert.equal(issue.status, 'rejected');
  assert.match(issue.label, /每日活跃/);
  assert.match(issue.text, /错误码 23/);
  assert.equal((f.proxy._events.SmsgTaskFailed || []).length, 0);
  await f.controller.run(); assert.equal(f.sent.length, 1);
  assert.match(f.controller.snapshot().issues[0].text, /错误码 23/);
});

test('unrelated task rejection remains uncertain and historical claimed tasks reconcile without resend', async t => {
  const f = fixture(t); f.ranked.NewPWDailyRewardId = 2;
  f.controller.options({ sign: false, mail: false });
  f.tasks.RequestTaskAward = id => { f.sent.push(['task', id]); f.proxy.event('SmsgTaskFailed', { Protocol: { TaskID: 999, ErrorCode: 7 } }); };
  await enable(f.controller).run();
  assert.equal(f.controller.snapshot().issues[0].status, 'unconfirmed');
  f.task.HasAward = true;
  const scope = new ResourceScope(); t.after(() => scope.dispose());
  const next = createRewardsController({ adapter: f.adapter, settings: f.settings, scope });
  await next.run();
  assert.equal(next.snapshot().issues.length, 0);
  assert.equal(f.sent.length, 1);
});

test('release panel omits legacy return details without deleting or resending intent', t => {
  const f = fixture(t), dom = new JSDOM('<main></main>'); t.after(() => dom.window.close());
  f.task.baseVo = { _name: '回归登录-第四天', _rewardItem: { ReturnReward: {} } };
  f.settings.set('account:41:attempts', { day: f.adapter.day(), items: { 'task:101': { status: 'unconfirmed', at: 1 } } });
  let panel;
  plugin.activate({ window: dom.window, document: dom.window.document, game: f.game, settings: f.settings, scope: f.scope, ui: { icon: spec => createIcon(dom.window.document, spec), registerPanel(spec) { panel = spec; } } });
  const dispose = panel.render(dom.window.document.querySelector('main'));
  const detail = dom.window.document.querySelector('[data-rewards-attention]');
  assert.equal(detail, null);
  assert.equal(f.settings.get('account:41:attempts').items['task:101'].status, 'unconfirmed');
  assert.equal(f.sent.length, 0); dispose();
});

for (const rendered of [true, false]) test(`restored automation waits for a mounted, initialized game scene (${rendered ? 'current' : 'older'} core)`, async t => {
  const f = fixture(t), dom = new JSDOM('<main></main>');
  f.scope.dispose();
  const scope = new ResourceScope(), ticks = new Map();
  scope.interval = (fn, ms) => { ticks.set(ms, fn); };
  t.after(() => { scope.dispose(); dom.window.close(); });
  const login = { SceneName: 'LoginScene', proxy: f.proxy };
  const hall = { SceneName: 'ModeScene', proxy: f.proxy, initialized: false };
  const layer = { name: 'SceneLayer', _children: [] };
  const stage = { _children: [layer] };
  layer.parent = stage;
  dom.window.Laya = { stage };
  function mount(scene) {
    for (const child of layer._children) child.parent = null;
    layer._children = scene ? [scene] : [];
    if (scene) scene.parent = layer;
  }
  mount(login);
  const nativeGame = createGameAdapter(dom.window);
  const loads = [], lookups = [];
  let model = hall;
  const game = { ...f.game, getScene: () => model, getRenderedScene: rendered ? nativeGame.getRenderedScene : undefined,
    getClass(name) { lookups.push(name); return f.game.getClass(name); },
    loadConfigData: async name => { loads.push(name); } };
  f.classes.ActivityGameDataManager = { GetDdzHasBuyCountByItemID: () => 0,
    ReqDdzShopListGeneralPoolList() { f.sent.push(['shop-list']); } };
  f.settings.set('account:41:options', { ...f.settings.get('account:41:options'),
    automatic: true, codes: false, mail: false, tasks: false, welfare: false, activities: false });
  f.settings.set('account:41:shop-exchange', { selected: [1001] });
  const doc = dom.window.document;
  let panel;
  plugin.activate({ window: dom.window, document: doc, game, settings: f.settings, scope,
    ui: { icon: spec => createIcon(doc, spec), registerPanel(spec) { panel = spec; } } });
  const dispose = panel.render(doc.querySelector('main'));
  t.after(dispose);
  const tick = async () => {
    ticks.get(250)(); ticks.get(2000)();
    await new Promise(resolve => setImmediate(resolve));
  };
  for (const scene of [login, null, hall]) {
    mount(scene);
    await tick();
    assert.deepEqual(f.sent, []);
    assert.deepEqual(loads, []);
    assert.deepEqual(lookups, []);
    assert.equal(f.settings.get('account:41:attempts'), undefined);
    assert.equal(doc.querySelector('[data-reward-option=automatic]').disabled, true);
    assert.equal(doc.querySelectorAll('[data-reward-exclusions] button:disabled').length, 6);
    assert.equal(doc.querySelectorAll('[data-tree-paid]').length, 0);
  }

  hall.initialized = true;
  await tick();
  assert.deepEqual(f.sent, [['shop-list'], ['sign', 1, 1], ['sign', 1, 2], ['sign', 1, 5]]);
  assert.ok(loads.includes('hd_fight_lord_config'));
  assert.equal(doc.querySelector('[data-reward-option=automatic]').getAttribute('aria-checked'), 'true');
  assert.equal(f.proxy._events.ClientFightLordGoodsLimitInfoRep.length, 1);

  mount(login);
  await tick();
  assert.equal(f.proxy._events.ClientFightLordGoodsLimitInfoRep.length, 0);
  assert.equal(f.sent.length, 4);
  assert.deepEqual(f.settings.get('account:41:shop-exchange').selected, [1001]);
  model = { SceneName: 'GameScene', proxy: f.proxy };
  mount(model);
  await tick();
  assert.deepEqual(f.sent.slice(4), [['shop-list']]);
});

test('daily rewards runs all three categories independently, confirms native state, retains mail', async t => {
  const f = fixture(t);
  assert.equal(f.controller.snapshot().config.automatic, false);
  await enable(f.controller).run();
  assert.equal(f.controller.snapshot().confirmed, 8);
  assert.equal(f.sent.length, 8);
  assert.deepEqual(f.sent.filter(item => item[0] === 'sign').map(item => item[2]), [1, 2, 5]);
  assert.deepEqual(f.sent.filter(item => item[0] === 'ranked').map(item => item[1]), [1, 2]);
  assert.equal(f.mail.systemMailList.length, 2);
  await enable(f.controller).run();
  assert.equal(f.sent.length, 8, 'no duplicate claim on repeated execution');
});

test('categories can execute separately and use no old script global', async t => {
  const f = fixture(t);
  f.controller.options({ sign: false, mail: true, tasks: false });
  await enable(f.controller).run();
  assert.deepEqual(f.sent.map(item => item[0]), ['mail-item', 'mail-gift']);
  assert.equal(f.controller.snapshot().confirmed, 2);
});

test('native method fallback accepts unique signature and does not invoke getters or constructors', () => {
  let calls = 0;
  class Login {
    B(day,type){const payload={};payload.bigdays=day;payload.reqtype=type;calls++;return payload;}
    get dangerous() { throw new Error('Getter was called'); }
  }
  const object = new Login();
  const method = nativeMethod(object, 'RequestLoginPrize', ['.bigdays=', '.reqtype=']);
  assert.deepEqual(method(2, 1), { bigdays: 2, reqtype: 1 });
  assert.equal(calls, 1);
  object.C = function(day,type){let payload={};payload.bigdays=day;payload.reqtype=type;};
  assert.equal(nativeMethod(object, 'RequestLoginPrize', ['.bigdays=', '.reqtype=']), null, 'ambiguous match must not issue a request');
});

test('existing event caller resolution is bounded and does not create singleton instances', t => {
  const f = fixture(t);
  const native = f.classes.LoginManager;
  let getterCalled = false;
  f.classes.LoginManager = class { static get Instance() { getterCalled = true; throw new Error('not allowed'); } };
  f.proxy._events.error = [{ caller: { signDataInit: true } }, { caller: native }];
  // The first fake event lacks a viable request method; manager lookup must reject it.
  delete f.proxy._events.error[0].caller.signDataInit;
  assert.equal(f.adapter.manager('LoginManager'), native);
  assert.equal(getterCalled, false);
});

test('unsupported, birthday and automatic-delete mails are excluded', t => {
  const f = fixture(t);
  f.mail.systemMailList = [
    { ...f.first, mid: 'birthday', IsBirthdayMail: true },
    { ...f.first, mid: 'sys', attachment: { getStringKey: key => key === 'opt' ? ['sys'] : ['key'] } },
    { ...f.first, mid: 'unsupported', AttachmentType: 17 },
  ];
  const plan = planRewards(f.adapter, { mail: true });
  assert.equal(plan.actions.length, 0);
  assert.equal(plan.notes.length, 3);
  assert.deepEqual(f.sent, []);
});

test('mail uses exact gift ID/key/mid and item sender parameters', async t => {
  const f = fixture(t); f.first.fromUserName = 'friend';
  f.controller.options({ sign: false, tasks: false });
  await enable(f.controller).run();
  assert.deepEqual(f.sent, [['mail-item', 'gift-key', 'm1', 'friend'], ['mail-gift', 42, 'gift-key-2', 'm2']]);
});

test('completed exchanges, selected reward, purchase, expired and repeated tasks are skipped', () => {
  const task = { CanAward: true, baseVo: { name: '活跃任务' }, TaskConditions: [] };
  for (const bad of [
    { ...task, baseVo: { name: '消耗道具兑换' } },
    { ...task, TaskConditions: [{ reqType: 30 }] },
    { ...task, baseVo: { HaveSelectReward: true } },
    { ...task, IsBuyTask: true }, { ...task, HasExpired: true },
    { ...task, CanRewardCount: 2 }, { ...task, baseVo: { maxComplete: 8 } },
  ]) assert.ok(taskSkipReason(bad));
  assert.equal(taskSkipReason(task), '');
});

test('tasks not in server records are not accepted or claimed', t => {
  const f = fixture(t); f.tasks.GetServerTaskDataByTaskID = () => null;
  f.ranked.CanGetDailyReward; f.ranked.NewPWDailyRewardId = 2;
  assert.equal(planRewards(f.adapter, { tasks: true }).actions.length, 0);
});

test('unrelated reply is not success and timeout never retries after plugin reload', async t => {
  const f = fixture(t);
  f.controller.options({ mail: false, tasks: false });
  f.login.RequestLoginPrize = () => { f.sent.push(['pending']); f.login.event('GET_LOGIN_REWARD', 1, 99); };
  const first = enable(f.controller).run(), again = enable(f.controller).run();
  assert.equal(first, again, 'one in-flight queue');
  await first;
  assert.equal(f.controller.snapshot().confirmed, 0);
  assert.equal(f.controller.snapshot().status, '本轮已确认 0 项，另有 1 项待核对（未重发）。以游戏内领取记录为准。');
  assert.equal(f.sent.length, 1);
  const nextScope = new ResourceScope(); t.after(() => nextScope.dispose());
  const next = createRewardsController({ adapter: f.adapter, settings: f.settings, scope: nextScope, timeout: 20, poll: 2 });
  await enable(next).run();
  assert.equal(f.sent.length, 1, 'persisted pending result prevents resend after reload');
  assert.equal(next.snapshot().status, f.controller.snapshot().status);
});

test('one unconfirmed workflow does not block independent mail and task rewards', async t => {
  const f = fixture(t);
  f.login.RequestLoginPrize = () => { f.sent.push(['pending-sign']); };
  await enable(f.controller).run();
  assert.equal(f.sent.filter(row => row[0] === 'pending-sign').length, 1);
  assert.equal(f.sent.filter(row => row[0].startsWith('mail-')).length, 2);
  assert.equal(f.sent.filter(row => row[0] === 'task').length, 1);
  assert.equal(f.sent.filter(row => row[0] === 'ranked').length, 2);
  assert.equal(f.controller.snapshot().confirmed, 5);
  assert.match(f.controller.snapshot().status, /1 项待核对（未重发）/);
  await enable(f.controller).run();
  assert.equal(f.sent.length, 6, 'uncertain sign was not resent after checking the independent rewards');
});

test('legacy pending ledger only blocks its dependent signup day', async t => {
  const f = fixture(t);
  f.controller.options({ mail: false, tasks: false, welfare: false, activities: false, codes: false });
  f.login.CheckInfo = [1, 2];
  f.settings.set('account:41:attempts', { day: '2026-11-13', items: { 'sign:1:1': { status: 'pending' } } });
  await enable(f.controller).run();
  assert.deepEqual(f.sent, [['sign', 2, 1]]);
  assert.match(f.controller.snapshot().status, /1 项待核对（未重发）/);
});

test('a late authoritative state settles its pending group without another request', async t => {
  const f = fixture(t);
  f.controller.options({ mail: false, tasks: false, welfare: false, activities: false, codes: false });
  const original = f.login.RequestLoginPrize;
  f.login.RequestLoginPrize = () => { f.sent.push(['pending-sign']); };
  await enable(f.controller).run();
  f.login.SubCheckGetInfo.push(1);
  f.login.RequestLoginPrize = original;
  await enable(f.controller).run();
  assert.deepEqual(f.sent, [['pending-sign'], ['sign', 1, 2], ['sign', 1, 5]]);
  const ledger = f.settings.get('account:41:attempts');
  assert.equal(ledger.items['sign:1:1'].status, 'confirmed');
});

test('dependent workflow identities group trees, drums, ranked steps and explicit activity rounds', () => {
  for (const [first, next] of [
    ['welfare:tree:start', 'welfare:tree:claim'],
    ['welfare:drum:8:3', 'welfare:drum:8:2'],
    ['ranked:1', 'ranked:2'], ['free-beans:0', 'free-beans:1'],
    ['activity:jd:1/2', 'activity:jd:1,3/2'],
  ]) assert.equal(rewardWorkflowGroup({ key: first }), rewardWorkflowGroup({ key: next }));
  assert.equal(rewardWorkflowGroup({ key: 'flip:1', workflowGroup: 'flip:round-7' }), 'flip:round-7');
  assert.notEqual(rewardWorkflowGroup({ key: 'task:1' }), rewardWorkflowGroup({ key: 'task:2' }));
  assert.notEqual(rewardWorkflowGroup({ key: 'mail:1' }), rewardWorkflowGroup({ key: 'mail:2' }));
});

test('account changes interrupt an in-flight request and leave other account settings off', async t => {
  const f = fixture(t);
  f.controller.options({ automatic: true });
  f.login.RequestLoginPrize = () => { f.sent.push(['old-account']); f.self.ClientId = 42; };
  await enable(f.controller).run();
  assert.deepEqual(f.sent, [['old-account']]);
  assert.equal(f.controller.snapshot().confirmed, 0);
  assert.equal(f.controller.snapshot().config.automatic, false);
  assert.match(f.controller.snapshot().status, /已停止/);
});
test('an old claim cannot replace the next day or reloaded plugin ledgers', async t => {
  for (const change of ['day', 'dispose']) {
    const f = fixture(t);
    const newer = { day: '2026-11-14', items: { 'task:101': { status: 'pending' } } };
    const permanent = { 'code:ALREADY_SENT': { status: 'confirmed' } };
    f.login.RequestLoginPrize = () => {
      f.sent.push('old-sign');
      if (change === 'day') f.timer.ServerDate = new Date(2026, 10, 14);
      else { f.scope.dispose(); newer.day = '2026-11-13'; }
      f.settings.set('account:41:attempts', newer);
      f.settings.set('account:41:permanent-attempts', permanent);
    };
    await enable(f.controller).run();
    assert.deepEqual(f.sent, ['old-sign']);
    assert.deepEqual(f.settings.get('account:41:attempts'), newer);
    assert.deepEqual(f.settings.get('account:41:permanent-attempts'), permanent);
  }
});
test('a simultaneous check does not overwrite another window’s pending claim during preparation', async t => {
  const f = fixture(t);
  f.controller.options({ automatic: true, activities: false, welfare: false, mail: false, tasks: false, codes: false });
  const pending = { day: f.adapter.day(), items: { 'sign:1:1': { status: 'pending', at: 1 } } };
  f.adapter.prepare = async () => { f.settings.set('account:41:attempts', pending); };
  await f.controller.run();
  assert.deepEqual(f.sent, []);
  assert.deepEqual(f.settings.get('account:41:attempts'), pending);
});

test('disable interrupts waits, removes native listeners and blocks later sends', async t => {
  const f = fixture(t);
  f.login.RequestLoginPrize = () => { f.sent.push(['once']); queueMicrotask(() => f.scope.dispose()); };
  await enable(f.controller).run();
  assert.equal(f.sent.length, 1);
  assert.equal(Object.values(f.login._events).flat().length, 0);
  await enable(f.controller).run(); assert.equal(f.sent.length, 1);
});

test('state/date not ready and persistence failure cannot send', async t => {
  const f = fixture(t);
  f.timer.ServerDate = null;
  await enable(f.controller).run(); assert.deepEqual(f.sent, []);
  f.timer.ServerDate = new Date(2026, 10, 13);
  f.settings.set = () => { throw new Error('full'); };
  await enable(f.controller).run(); assert.deepEqual(f.sent, []);
  assert.match(f.controller.snapshot().status, /无法保存/);
});

test('config load is deferred until execution and abort before loading finishes sends nothing', async t => {
  const f = fixture(t);
  let loaded = 0, resolve;
  f.game.getConfigData = () => null;
  f.game.loadConfigData = () => { loaded++; return new Promise(done => { resolve = done; }); };
  f.controller.refresh(); assert.equal(loaded, 0);
  const run = enable(f.controller).run(); assert.equal(loaded, 1);
  f.scope.dispose(); resolve(); await run;
  assert.deepEqual(f.sent, []);
});

test('a response function return value alone never means confirmed success', async () => {
  const manager = new Emitter(), signal = new AbortController().signal;
  const result = await awaitClaim({ manager, send: () => true, done: () => false }, { signal, valid: () => true, timeout: 12, poll: 2 });
  assert.equal(result.status, 'unconfirmed');
  assert.equal(Object.values(manager._events).flat().length, 0);
});

test('code replies correlate requests, reject without success, and persist across days and reloads', async t => {
  const f = fixture(t);
  f.gift.SendGetGift = (type, code, mid) => {
    f.sent.push(['code', code]);
    f.proxy.event('ClientPickupgiftbagRep', { Protocol: { Type: type, CDKey: 'unrelated', mid, Result: 1 } });
    f.proxy.event('ClientPickupgiftbagRep', { Protocol: { Type: type, CDKey: code, mid, Result: code === 'BAD' ? 3 : 1 } });
  };
  f.controller.options({ sign: false, mail: false, tasks: false, welfare: false, activities: false, codeText: 'GOOD BAD GOOD NEXT' });
  await enable(f.controller).run();
  assert.deepEqual(f.sent, [['code', 'GOOD'], ['code', 'BAD'], ['code', 'NEXT']]);
  assert.equal(f.controller.snapshot().confirmed, 2);
  assert.equal(f.controller.snapshot().logs.filter(row => row.status === 'rejected').length, 1);
  assert.equal(Object.values(f.proxy._events).flat().length, 0);
  f.timer.ServerDate = new Date(2026, 10, 14);
  const scope = new ResourceScope(); t.after(() => scope.dispose());
  const next = createRewardsController({ adapter: f.adapter, settings: f.settings, scope, timeout: 20, poll: 2 });
  await enable(next).run(); assert.equal(f.sent.length, 3, 'codes are not resent the next day');
  f.self.ClientId = 42;
  next.options({ sign: false, mail: false, tasks: false, welfare: false, activities: false, codeText: 'GOOD' });
  await enable(next).run(); assert.equal(f.sent.length, 4, 'another account owns its own code ledger');
});

test('只开兑换码也会先等绑定表，失败不试兑，恢复后仅处理普通码', async t => {
  const f = fixture(t);
  const loads = [];
  let data;
  f.game.getConfigData = name => name === 'gn_dbs_giftbag' ? data : null;
  f.game.loadConfigData = async (name, { signal }) => {
    loads.push(name);
    assert.equal(signal.aborted, false);
    if (loads.length === 1) throw new Error('配置未就绪');
    data = { bindingcode: [{ GiftId: 10211, BangDingMa: '独醉山河' }] };
    return data;
  };
  f.gift.SendGetGift = (Type, CDKey, mid) => {
    f.sent.push(CDKey);
    f.proxy.event('ClientPickupgiftbagRep', { Protocol: { Type, CDKey, mid, Result: 1 } });
  };
  f.controller.options({ automatic: false, serverCodes: false, codeText: '独醉山河 元旦福利' });
  await f.controller.run();
  assert.deepEqual(f.sent, []);
  assert.deepEqual(f.controller.snapshot().codeHistory, []);
  await f.controller.run();
  assert.deepEqual(loads, ['gn_dbs_giftbag', 'gn_dbs_giftbag']);
  assert.deepEqual(f.sent, ['元旦福利']);
  assert.equal(f.controller.snapshot().confirmed, 1);
});

test('code timeout persists and abort clears both success and rejection listeners', async t => {
  const f = fixture(t);
  f.gift.SendGetGift = () => { f.sent.push(['code']); queueMicrotask(() => f.scope.dispose()); };
  f.controller.options({ sign: false, mail: false, tasks: false, welfare: false, activities: false, codeText: 'PENDING' });
  await enable(f.controller).run();
  assert.equal(Object.values(f.proxy._events).flat().length, 0);
  f.timer.ServerDate = new Date(2026, 10, 14);
  const scope = new ResourceScope(); t.after(() => scope.dispose());
  const next = createRewardsController({ adapter: f.adapter, settings: f.settings, scope, timeout: 20, poll: 2 });
  await enable(next).run(); assert.equal(f.sent.length, 1);
  assert.equal(next.snapshot().confirmed, 0);
});

test('first account-monitor tick does not abort an already running same-account queue', async t => {
  const f = fixture(t); let monitor;
  const scope = { signal: f.scope.signal, add: fn => f.scope.add(fn), interval: fn => { monitor = fn; } };
  const controller = createRewardsController({ adapter: f.adapter, settings: f.settings, scope, timeout: 20, poll: 2 });
  controller.options({ sign: false, mail: false, tasks: false, welfare: false, activities: false, codeText: 'FIRST' });
  f.gift.SendGetGift = (Type, CDKey, mid) => { monitor(); f.proxy.event('ClientPickupgiftbagRep', { Protocol: { Type, CDKey, mid, Result: 1 } }); };
  await enable(controller).run();
  assert.equal(controller.snapshot().confirmed, 1);
  assert.match(controller.snapshot().status, /本轮完成/);
});

test('standalone plugin mounts its panel, leaves automation off and removes panel callbacks', t => {
  const f = fixture(t), dom = new JSDOM('<main></main>'); t.after(() => dom.window.close());
  let panel;
  plugin.activate({ window: dom.window, document: dom.window.document, game: f.game, settings: f.settings, scope: f.scope, ui: { icon: spec => createIcon(dom.window.document, spec), registerPanel(spec) { panel = spec; } } });
  assert.equal(plugin.manifest.id, 'daily-rewards');
  const dispose = panel.render(dom.window.document.querySelector('main'));
  const automatic = dom.window.document.querySelector('[data-reward-option="automatic"]');
  assert.equal(automatic.getAttribute('aria-checked'), 'false');
  assert.equal(dom.window.document.querySelectorAll('[data-rewards-run], [data-rewards-stop]').length, 0);
  assert.deepEqual(f.sent, []);
  dispose(); assert.equal(dom.window.document.querySelector('main').children.length, 0);
});

test('release panel contains six reward cards and three code switches with no editors or logs', t => {
  const f = fixture(t), dom = new JSDOM('<main></main>'); t.after(() => dom.window.close());
  const host = dom.window.document.querySelector('main'), shadow = host.attachShadow({ mode: 'open' });
  f.settings.set('account:41:options', {});
  let panel;
  plugin.activate({ window: dom.window, document: dom.window.document, game: f.game, settings: f.settings, scope: f.scope, ui: { icon: spec => createIcon(dom.window.document, spec), registerPanel(spec) { panel = spec; } } });
  panel.render(shadow);
  assert.equal(shadow.querySelectorAll('[data-reward-exclusions] button').length, 6);
  assert.equal(shadow.querySelector('[data-reward-exclusions]').textContent, '免费招募令跳过抵价券跳过体验卡跳过欢乐豆领取邮件领取免费翻翻跳过');
  assert.equal(shadow.querySelectorAll('[data-reward-code-options] button').length, 3);
  assert.equal(shadow.querySelectorAll('textarea, input[type=url], [data-rewards-log]').length, 0);
  assert.equal(shadow.querySelectorAll('[data-rewards-attention], [data-rewards-code-history], [data-reward-choices]').length, 0);
  assert.equal(shadow.querySelectorAll('input').length, 0);
  const excluded = shadow.querySelector('[data-reward-option=excludeBeans]');
  assert.ok([...shadow.querySelectorAll('[data-reward-exclusions] button')].every(button => !button.disabled));
  assert.ok([...shadow.querySelectorAll('[data-reward-code-options] button')].every(button => !button.disabled));
  assert.match(shadow.querySelector('[data-reward-code-options]').textContent, /独立开关/);
  assert.equal(shadow.querySelector('[data-tree-paid], .reward-tree'), null);
  f.game.getSelf().ClientId = 42;
  excluded.click();
  assert.equal(f.settings.get('account:42:options'), undefined);
  f.game.getSelf().ClientId = 41;
  excluded.click();
  assert.equal(f.controller.snapshot().config.excludeBeans, false);
  excluded.click();
  assert.equal(f.controller.snapshot().config.excludeBeans, true);
  assert.equal(f.controller.snapshot().config.automatic, false);
  assert.deepEqual(f.sent, []);
  excluded.click();
  assert.equal(f.controller.snapshot().config.excludeBeans, false);
  shadow.querySelector('[data-reward-option=automatic]').click();
  assert.ok([...shadow.querySelectorAll('[data-reward-exclusions] button')].every(button => !button.disabled));
  excluded.click();
  assert.equal(excluded.getAttribute('aria-pressed'), 'true');
  assert.equal(excluded.classList.contains('is-excluded'), true);
  assert.equal(f.controller.snapshot().config.excludeBeans, true);
});

test('completed cumulative silver task claims once without relaxing cost or completion guards', async t => {
  const f = fixture(t); f.ranked.NewPWDailyRewardId = 2;
  f.task.baseVo.name = '累计消耗3500银两';
  f.controller.options({ sign: false, mail: false });
  const blocked = [
    { CanAward: false }, { HasAward: true }, { IsBuyTask: true },
    { TaskConditions: [{ reqType: 30 }] },
    { baseVo: { ...f.task.baseVo, desc: '领取时扣除100银两' } },
    { baseVo: { ...f.task.baseVo, desc: '消耗道具兑换奖励' } },
    { HaveSelectReward: true },
  ];
  for (const change of blocked) assert.notEqual(taskSkipReason({ ...f.task, ...change }), '');
  assert.equal(taskSkipReason(f.task), '');
  await enable(f.controller).run();
  await f.controller.run();
  assert.equal(f.sent.filter(item => item[0] === 'task').length, 1);
  assert.equal(f.task.HasAward, true);
});

test('return task names are excluded even without reward matrix; daily tasks still run', async t => {
  for (const name of ['回归登录-第四天','回流活跃奖励','老玩家任务']) {
    const f=fixture(t);f.task.baseVo={_name:name,maxComplete:1};
    assert.match(taskSkipReason(f.task),/回归任务已排除/);
    assert.match(taskSkipReason(f.task,{allowSelection:true}),/回归任务已排除/);
    assert.equal(planRewards(f.adapter,{tasks:true}).actions.some(a=>a.key==='task:101'),false);
    f.task.baseVo={name:'每日活跃',maxComplete:1};
    assert.equal(planRewards(f.adapter,{tasks:true}).actions.some(a=>a.key==='task:101'),true);
  }
});

test('excluded return attempts stay persisted but disappear from issues and unresolved total', async t => {
 const f=fixture(t);f.ranked.NewPWDailyRewardId=2;f.task.baseVo={_name:'回归登录-第四天'};
 f.settings.set('account:41:attempts',{day:f.adapter.day(),items:{'task:101':{status:'unconfirmed',at:1},'task:999':{status:'unconfirmed',at:2,label:'回流奖励'}}});
 f.controller.options({sign:false,mail:false});
 assert.equal(f.controller.snapshot().issues.length,0);
 await enable(f.controller).run();
 assert.equal(f.controller.snapshot().issues.length,0);assert.match(f.controller.snapshot().status,/本轮完成/);assert.deepEqual(f.sent,[]);
 assert.equal(f.settings.get('account:41:attempts').items['task:101'].status,'unconfirmed');
 // An unrelated historical request must remain visible and counted.
 const ledger=f.settings.get('account:41:attempts');ledger.items['task:998']={status:'unconfirmed',at:3,label:'每日活跃'};f.settings.set('account:41:attempts',ledger);
 await f.controller.run();assert.equal(f.controller.snapshot().issues.length,1);assert.match(f.controller.snapshot().status,/1 项待核对（未重发）/);
});

test('release UI names uncertain task and ID with full long text but hides excluded return task', t => {
 const f=fixture(t),dom=new JSDOM('<main></main>');t.after(()=>dom.window.close());
 const long='每日任务'.repeat(40);f.task.baseVo={name:long};
 f.settings.set('account:41:attempts',{day:f.adapter.day(),items:{'task:101':{status:'unconfirmed',at:1},'task:999':{status:'unconfirmed',at:2,label:'回归登录'}}});
 let panel;plugin.activate({window:dom.window,document:dom.window.document,game:f.game,settings:f.settings,scope:f.scope,ui:{icon:spec=>createIcon(dom.window.document,spec),registerPanel(spec){panel=spec;}}});
 const dispose=panel.render(dom.window.document.querySelector('main'));
 const pending=dom.window.document.querySelector('[data-rewards-unconfirmed]');assert.equal(pending.hidden,false);assert.match(pending.textContent,/任务 101/);assert.doesNotMatch(pending.textContent,/回归登录/);assert.equal(f.sent.length,0);dispose();
});

test('release UI shows non-task and unknown uncertain records with exact keys', t => {
 const f=fixture(t),dom=new JSDOM('<main></main>');t.after(()=>dom.window.close());
 f.settings.set('account:41:attempts',{day:f.adapter.day(),items:{'activity:weekly:3':{status:'unconfirmed',label:'每周奖励',at:1},'unknown:9':{status:'interrupted',at:2},'mail:m3':{status:'pending',label:'邮件附件',at:3}}});
 let panel;plugin.activate({window:dom.window,document:dom.window.document,game:f.game,settings:f.settings,scope:f.scope,ui:{icon:spec=>createIcon(dom.window.document,spec),registerPanel(spec){panel=spec;}}});
 const dispose=panel.render(dom.window.document.querySelector('main')),pending=dom.window.document.querySelector('[data-rewards-unconfirmed]');
 for(const key of ['activity:weekly:3','unknown:9','mail:m3'])assert.ok(!pending.textContent.includes(key));assert.match(pending.textContent,/未命名领奖项目/);assert.match(pending.textContent,/邮件附件/);assert.match(pending.textContent,/每周奖励/);assert.equal(pending.hidden,false);dispose();
});

 test('old invisible lamp attempts are retained but excluded from issues', async t => {
  const f = fixture(t);
  f.settings.set('account:41:attempts', { day: f.adapter.day(), items: {
    'lamp:81': { status: 'unconfirmed', label: '武将集灯 81 奖励' },
    'lamp:5': { status: 'pending', label: '武将集灯 5 奖励' },
    'task:other': { status: 'unconfirmed', label: '其他任务' },
  } });
  assert.deepEqual(f.controller.snapshot().issues.map(item => item.key), ['task:other']);
  assert.equal(f.settings.get('account:41:attempts').items['lamp:81'].status, 'unconfirmed');
});
