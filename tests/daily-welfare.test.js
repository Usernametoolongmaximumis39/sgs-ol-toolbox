import test from 'node:test';
import assert from 'node:assert/strict';
import { planWelfare, prepareWelfare, managerSpecs } from '../src/plugins/daily-rewards/welfare.js';
import { awaitClaim, createRewardsController } from '../src/plugins/daily-rewards/controller.js';
import { createNativeAdapter, planRewards } from '../src/plugins/daily-rewards/native.js';
import { ResourceScope } from '../src/core/resources.js';
import { Settings } from '../src/core/storage.js';

class Events {
  handlers = new Map();
  on(name, caller, fn) { const entries = this.handlers.get(name) || []; entries.push({ caller, fn }); this.handlers.set(name, entries); }
  off(name, caller, fn) { this.handlers.set(name, (this.handlers.get(name) || []).filter(item => item.caller !== caller || item.fn !== fn)); }
  emit(name, ...args) { for (const { caller, fn } of [...(this.handlers.get(name) || [])]) fn.apply(caller, args); }
  get listenerCount() { return [...this.handlers.values()].reduce((sum, items) => sum + items.length, 0); }
}
export function createWelfareFixture(transportName = 'L') {
  const calls = [], proxy = new Events(), managers = {}, configs = {};
  const welfare = Object.assign(new Events(), {
    proxy, JbpUserData: { Status: 0, Count: 0, Level: 1 }, PrivilegeCardDatas: [],
    ReqJbpInfo() { calls.push('tree-info'); this.emit('UPDATE_JBP_USER_INFO'); },
    ReqJbpTreeUsing() { calls.push('tree-start'); this.JbpUserData.Status = 1; },
    ReqJbpAwd(id) { calls.push(['tree-claim', id]); managers.GameGoodsManager.count--; this.JbpUserData.Status = 2; this.emit('KANSHU_GET_AWARD'); },
    GetCardDataByType(type) { return this.PrivilegeCardDatas.find(card => card.type === type); },
    SendClientPrivilegeDataReq() { this.emit('UPDATE_PRIVILEGE_CARD_DATA'); },
    PrivilegeCardDaliyRewardInfoReq() { this.emit('PRIVILEGE_DAILY_REWARD_UPDATE'); },
    CanShowPrivilegeDaliyReward() { return false; },
    SendClientPrivilegeRewardReq(day, type) { calls.push(['card', day, type]); proxy.emit('ClientPrivilegeRewardRep', { Protocol: { type, rewardId: day, code: 0 } }); },
  });
  managers.WelfareManger = welfare;
  managers.GameGoodsManager = { count: 0, GetGoodsNumByBaseID() { return this.count; } };
  managers.BlessManager = { FreeBlessItemEnough: true };
  managers.GameShopManager = Object.assign(new Events(), {
    proxy: {
      [transportName](msg) {
        if (this.useNewPB) msg = msg.OldProtocalToPb();
        if (this.cacheStarted) return this.addProtocolToCacheList(msg, this.CACHE_TYPE_SEND);
        this.send(msg);
      },
      send(msg) { calls.push(['tree-buy', msg]); managers.GameGoodsManager.count++; },
    },
    GetBuyMsg(id, count, discount, type, price) {
      calls.push(['build', id, count, discount, type, price]);
      return { GoodsCount: 1, BuyType: 1, UsingType: 0, IsSelfBuy: true, GoodsList: [{ ItemID: id, ItemNum: count, Discount: discount, PriceYuanBao: price, PriceTongQian: 0 }] };
    },
  });
  managers.GuildManager = Object.assign(new Events(), { GuildID: 8, CanDrum: true, LeftFreeDrumTimes: 1,
    SendGuildDonate() { calls.push('free-drum'); this.LeftFreeDrumTimes--; },
    SendGuildDrumUse() { throw new Error('Paid drum must never be called'); },
  });
  managers.NewPrivilegeCardManager = Object.assign(new Events(), {
    active: new Set([51]), claimed: new Set(), IsCardActive(id) { return this.active.has(id); }, IsClaimedToday(id) { return this.claimed.has(id); },
    SendNewPrivilegeCardDataReq() { this.emit('UPDATE_NEW_PRIVILEGE_CARD_DATA'); },
    SendNewPrivilegeCardDailyRewardReq(id) { calls.push(['new-card', id]); this.emit('UPDATE_NEW_PRIVILEGE_CARD_DAILY_REWARD', id, []); },
  });
  configs['ff_jubaopen.sgs'] = { root: { award: [{ grade: 1, buyItem: 12130101, needMoney: 0 }] } };
  configs['sys_gs_dbs_fs_goodsbaseinfo.sgs'] = { root: { abbreviation: { field: [{ Short: 'a', Long: 'ID' }, { Short: 'yb', Long: 'yuanbao' }, { Short: 'tq', Long: 'tongqian' }] }, goodslist: { goods: [{ a: 12130101, yb: 0, tq: 0 }] } } };
  configs['ff_dbs_pay_gift.sgs'] = { root: { new_card: { new_card_content: [{ ID: 51, type: 1, open: 1, reward_e: '1,1' }] } } };
  const adapter = { manager: name => managers[name], config: name => configs[name], proxy: () => proxy, account: () => 'fixture-account', day: () => '2026-11-13', loadConfig: async name => { calls.push(['config', name]); return configs[name]; } };
  return { adapter, managers, configs, calls, welfare, proxy };
}
const plan = fixture => planWelfare(fixture.adapter, { welfare: true });
const action = (fixture, key) => plan(fixture).actions.find(item => item.key === `welfare:${key}`);
const claim = (item, extra = {}) => awaitClaim(item, { valid: () => true, timeout: 50, poll: 2, ...extra });

const treeOperations = f => f.calls.filter(call => call === 'tree-start' || ['tree-buy', 'tree-claim'].includes(call[0]))
  .map(call => Array.isArray(call) ? call[0] : call);
function treeController(t, f, scope = new ResourceScope()) {
  t.after(() => scope.dispose());
  const store = new Map();
  const settings = { get: (key, fallback) => store.get(key) ?? fallback, set: (key, value) => store.set(key, structuredClone(value)) };
  const controller = createRewardsController({ adapter: f.adapter, settings, scope, timeout: 50, poll: 2 });
  controller.options({ automatic: true, welfare: true, sign: false, mail: false, tasks: false, activities: false, codes: false, excludeBeans: true });
  return controller;
}

test('tree daily red refresh runs once only after the requested reward is confirmed', async () => {
  const f = createWelfareFixture();
  f.welfare.JbpUserData.Status = 1; f.managers.GameGoodsManager.count = 1;
  const updates = [];
  f.welfare.SaveKanShuPhpData = () => updates.push('save');
  f.welfare.event = name => updates.push(name);
  const item = action(f, 'tree:claim');
  assert.equal(item.done(), false);
  assert.deepEqual(updates, []);
  assert.equal((await claim(item)).status, 'confirmed');
  item.done();
  assert.deepEqual(updates, ['save', 'KANSHU_DALIY_TIME_UPDATE']);
});

test('anonymous reward reply and stopped scope cannot clear tree daily red', async () => {
  for (const stopped of [false, true]) {
    const f = createWelfareFixture();
    f.welfare.JbpUserData.Status = 1; f.managers.GameGoodsManager.count = 1;
    let updates = 0;
    f.welfare.SaveKanShuPhpData = () => updates++;
    f.welfare.event = () => updates++;
    f.welfare.ReqJbpAwd = () => f.welfare.emit('KANSHU_GET_AWARD');
    const item = action(f, 'tree:claim');
    assert.equal((await claim(item)).status, 'unconfirmed');
    if (stopped) {
      f.adapter.valid = () => false;
      f.managers.GameGoodsManager.count = 0; f.welfare.JbpUserData.Status = 2;
      item.done();
    }
    assert.equal(updates, 0);
  }
});

test('welfare is standalone and disabled selection has no actions', () => {
  const f = createWelfareFixture();
  assert.deepEqual(planWelfare(f.adapter, { welfare: false }), { actions: [], notes: [] });
  for (const [name, spec] of Object.entries(managerSpecs)) assert.equal(spec.guard(f.managers[name]), true, name);
});
test('tree full free flow confirms each step and uses the explicit-zero native builder', async () => {
  const f = createWelfareFixture();
  for (const step of ['start', 'item', 'claim']) assert.equal((await claim(action(f, `tree:${step}`))).status, 'confirmed');
  assert.equal(f.welfare.JbpUserData.Status, 2);
  assert.deepEqual(f.calls.find(call => call[0] === 'build'), ['build', 12130101, 1, 100, 2, 0]);
  assert.equal(f.calls.filter(call => call === 'tree-info').length, 1);
  assert.equal(f.welfare.listenerCount, 0);
});
test('tree checks free qualification and both configured prices again before sending', () => {
  for (const change of [f => { f.managers.BlessManager.FreeBlessItemEnough = false; }, f => { f.configs['sys_gs_dbs_fs_goodsbaseinfo.sgs'].root.goodslist.goods[0].yb = 10; }, f => { delete f.configs['sys_gs_dbs_fs_goodsbaseinfo.sgs'].root.goodslist.goods[0].tq; }]) {
    const f = createWelfareFixture(); f.welfare.JbpUserData.Status = 1;
    const item = action(f, 'tree:item'); assert.ok(item); change(f);
    assert.equal(item.send(), false); assert.equal(f.calls.length, 0); assert.equal(action(f, 'tree:item'), undefined);
  }
});
test('tree never sends a changed native message or alternate payment', () => {
  for (const mutate of [m => { m.BuyType = 2; }, m => { m.GoodsList[0].PriceYuanBao = 1; }, m => { m.GoodsList[0].Bless = 1; }, m => { m.GoodsList[0].PriceGlory = 1; }, m => { m.GoodsList[0].ItemID++; }, m => { m.GoodsList[0].ItemNum = 2; }, m => { m.UsingType = 25; }, m => { delete m.GoodsList[0].PriceTongQian; }]) {
    const f = createWelfareFixture(); f.welfare.JbpUserData.Status = 1;
    const original = f.managers.GameShopManager.GetBuyMsg;
    f.managers.GameShopManager.GetBuyMsg = function (...args) { const msg = original.apply(this, args); mutate(msg); return msg; };
    assert.equal(action(f, 'tree:item').send(), false);
    assert.equal(f.calls.some(call => call[0] === 'tree-buy'), false);
  }
});

test('tree refuses a changed, unknown or ambiguous purchase transport', () => {
  for (const change of [
    shop => { shop.proxy = { L: shop.proxy.G }; },
    shop => { shop.proxy.G = () => assert.fail('unknown sender'); },
    shop => { shop.proxy.L = function L() {
      return this.addProtocolToCacheList(this.OldProtocalToPb(), this.CACHE_TYPE_SEND);
    }; },
  ]) {
    const f = createWelfareFixture('G'); f.welfare.JbpUserData.Status = 1;
    const shop = f.managers.GameShopManager, build = shop.GetBuyMsg;
    const item = action(f, 'tree:item'); assert.ok(item);
    shop.GetBuyMsg = function (...args) {
      const message = build.apply(this, args);
      change(this);
      return message;
    };
    assert.equal(item.send(), false);
    assert.equal(f.managers.GameGoodsManager.count, 0);
  }
});
test('anonymous tree award refreshes once and does not claim success without matching state', async () => {
  const f = createWelfareFixture(); f.welfare.JbpUserData.Status = 1; f.managers.GameGoodsManager.count = 1;
  f.welfare.ReqJbpAwd = () => { f.welfare.emit('KANSHU_GET_AWARD'); f.welfare.emit('KANSHU_GET_AWARD'); };
  assert.equal((await claim(action(f, 'tree:claim'))).status, 'unconfirmed');
  assert.equal(f.calls.filter(call => call === 'tree-info').length, 1); assert.equal(f.welfare.listenerCount, 0);
});
test('stop removes tree listeners and prevents later info request', async () => {
  const f = createWelfareFixture(), aborter = new AbortController();
  f.welfare.JbpUserData.Status = 1; f.managers.GameGoodsManager.count = 1;
  f.welfare.ReqJbpAwd = () => aborter.abort();
  assert.equal((await claim(action(f, 'tree:claim'), { signal: aborter.signal })).status, 'interrupted');
  f.welfare.emit('KANSHU_GET_AWARD'); assert.equal(f.calls.length, 0); assert.equal(f.welfare.listenerCount, 0);
});
test('tree claim refreshes the native state when the award event is missing', async () => {
  const f = createWelfareFixture();
  f.welfare.JbpUserData.Status = 1;
  f.managers.GameGoodsManager.count = 1;
  f.welfare.ReqJbpAwd = id => {
    f.calls.push(['tree-claim', id]);
    f.managers.GameGoodsManager.count--;
  };
  const refresh = f.welfare.ReqJbpInfo;
  f.welfare.ReqJbpInfo = function () {
    this.JbpUserData.Status = 2;
    refresh.call(this);
  };
  assert.equal((await claim(action(f, 'tree:claim'), { timeout: 80 })).status, 'confirmed');
  assert.deepEqual(f.calls, [['tree-claim', 12130101], 'tree-info']);
});
test('tree buys a tool and claims the encounter with or without a peach preview', async t => {
  for (const preview of [undefined, [{ info: [{ goodId: 100016, goodCnt: 280 }] }]]) {
    const f = createWelfareFixture('G'), controller = treeController(t, f);
    Object.assign(f.welfare.JbpUserData, {
      HasTriggerEvent: true, EventId: 1, PeachList: preview,
      EventRewards: [{ goodId: 21277001, goodCnt: 3 }],
    });
    const original = f.welfare.ReqJbpTreeUsing;
    let seenRewards;
    f.welfare.ReqJbpTreeUsing = function () {
      original.call(this);
      seenRewards = action(f, 'tree:item')?.rewards();
    };
    await controller.run();
    assert.deepEqual(seenRewards, [preview ? { ItemID: 100016, ItemNum: 280 } : { ItemID: 100016 }, { ItemID: 21277001, ItemNum: 3 }]);
    assert.deepEqual(treeOperations(f), ['tree-start', 'tree-buy', 'tree-claim']);
    assert.equal(f.welfare.JbpUserData.Status, 2);
    assert.equal(f.calls.filter(call => call === 'tree-info').length, 1);
  }
});

test('pending trees with omitted peach data still collect yuanbao, including an event ID without a reward list', async t => {
  for (const EventId of [0, 1]) {
    const f = createWelfareFixture(), controller = treeController(t, f);
    Object.assign(f.welfare.JbpUserData, { Status: 1, EventId, HasTriggerEvent: false });
    f.managers.GameGoodsManager.count = 1;
    await controller.run();
    await controller.run();
    assert.deepEqual(f.calls.filter(call => call[0] === 'tree-claim'), [['tree-claim', 12130101]]);
  }
});

test('known exclusions in either tree reward list prevent a purchase or claim', () => {
  for (const [key, id, goods, reason] of [
    ['excludeRecruit', 123, { name: '免费招募令' }, '免费招募令'],
    ['excludeCoupon', 124, { name: '抵价券' }, '抵价券'],
    ['excludeTrial', 125, { TypeID: 149 }, '体验卡'],
    ['excludeBeans', 9020101, null, '欢乐豆'],
  ]) for (const inBag of [0, 1]) for (const encounter of [false, true]) {
    const f = createWelfareFixture(), tree = f.welfare.JbpUserData;
    f.managers.GameGoodsManager.count = inBag;
    f.adapter.goods = itemId => itemId === id ? goods : null;
    Object.assign(tree, { Status: 1, HasTriggerEvent: true, EventId: 1,
      EventRewards: [{ goodId: 21277001, goodCnt: 2 }] });
    const step = inBag ? 'claim' : 'item';
    const selected = { welfare: true, [key]: true };
    const pending = planRewards(f.adapter, selected).actions.find(item => item.key === `welfare:tree:${step}`);
    assert.ok(pending);
    if (encounter) tree.EventRewards.push({ goodId: id, goodCnt: 1 });
    else tree.PeachList = [{ info: [{ goodId: id, goodCnt: 1 }] }];
    assert.equal(pending.eligible(), false);
    assert.equal(pending.send(), false);
    const planned = planRewards(f.adapter, selected);
    assert.equal(planned.actions.some(item => item.key === `welfare:tree:${step}`), false);
    assert.ok(planned.notes.some(note => note.text.includes(`已跳过（${reason}）`)));
    assert.deepEqual(treeOperations(f), []);
  }
});
test('free drum requires native CanDrum and remaining times; no paid method', async () => {
  const f = createWelfareFixture();
  assert.equal((await claim(action(f, 'drum:8:1'))).status, 'confirmed');
  assert.equal(action(f, 'drum:8:1'), undefined); assert.deepEqual(f.calls, ['free-drum']);
  f.managers.GuildManager.LeftFreeDrumTimes = 1; f.managers.GuildManager.CanDrum = false;
  assert.equal(action(f, 'drum:8:1'), undefined);
});
test('monthly card matches exact type/reward and rejects unrelated event', async () => {
  const f = createWelfareFixture(); f.welfare.PrivilegeCardDatas.push({ type: 3, bActive: true, bReward: true, rewardDays: 7, days: 30, AddAwardsCanAwardList: () => [false, true] });
  const item = action(f, 'card:3:7');
  assert.equal(item.confirmations[0].accept({ Protocol: { type: 3, rewardId: 7, code: 0 } }), false);
  f.welfare.SendClientPrivilegeRewardReq = () => { f.proxy.emit('ClientPrivilegeRewardRep', { Protocol: { type: 2, rewardId: 7, code: 0 } }); };
  assert.equal((await claim(item)).status, 'unconfirmed');
  const extra = action(f, 'card:3:32'); assert.ok(extra);
  f.welfare.SendClientPrivilegeRewardReq = (day, type) => f.proxy.emit('ClientPrivilegeRewardRep', { Protocol: { type, rewardId: day, code: 0 } });
  assert.equal((await claim(extra)).status, 'confirmed');
});
test('new card event must match ID and native success is sufficient without data mutation', async () => {
  const f = createWelfareFixture(); const item = action(f, 'new-card:51');
  assert.equal((await claim(item)).status, 'confirmed'); assert.equal(f.managers.NewPrivilegeCardManager.claimed.size, 0);
  f.managers.NewPrivilegeCardManager.SendNewPrivilegeCardDailyRewardReq = function () { this.emit('UPDATE_NEW_PRIVILEGE_CARD_DAILY_REWARD', 99, []); };
  assert.equal((await claim(action(f, 'new-card:51'))).status, 'unconfirmed');
});
test('daily silver requires matching eligibility state after anonymous response', async () => {
  const f = createWelfareFixture(); let eligible = true;
  f.welfare.CanShowPrivilegeDaliyReward = type => type === 3 && eligible;
  f.welfare.PrivilegeCardDaliyRewardReq = () => f.proxy.emit('decodeClientGetWeekAndMonthSilverResp', { Protocol: { Data: { ProtoObj: { result: 0 } } } });
  f.welfare.PrivilegeCardDaliyRewardInfoReq = () => { eligible = false; };
  assert.equal((await claim(action(f, 'silver:3'))).status, 'confirmed');
});
test('prepare loads only relevant tables; failed one does not prevent other refreshes', async () => {
  const f = createWelfareFixture();
  f.adapter.loadConfig = async file => { f.calls.push(['config', file]); if (file.includes('jubaopen')) throw new Error('offline'); };
  await prepareWelfare(f.adapter, { welfare: true });
  assert.equal(f.calls.filter(call => call[0] === 'config').length, 3); assert.ok(f.calls.includes('tree-info'));
  f.calls.length = 0; f.adapter.manager = () => null;
  await prepareWelfare(f.adapter, { welfare: true }); assert.deepEqual(f.calls, []);
});
test('prepare checks cancellation after config load and sends no read request', async () => {
  const f = createWelfareFixture(), aborter = new AbortController(); f.adapter.signal = aborter.signal;
  f.adapter.loadConfig = async () => { aborter.abort(); };
  await prepareWelfare(f.adapter, { welfare: true }); assert.deepEqual(f.calls, []);
});
test('tree continues cutting in the same check when the refreshed tree allows it, then respects the daily limit on reload', async t => {
  const f = createWelfareFixture(), store = new Map();
  const settings = new Settings({ getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) }, 'welfare-integration:');
  const makeController = () => {
    const scope = new ResourceScope(); t.after(() => scope.dispose());
    return createRewardsController({ adapter: f.adapter, settings, scope, timeout: 50, poll: 2 });
  };
  f.welfare.JbpUserData.Status = 1;
  f.managers.GameGoodsManager.count = 1;
  let claimed = false;
  const refresh = f.welfare.ReqJbpInfo;
  f.welfare.ReqJbpInfo = function () {
    if (claimed) {
      this.JbpUserData.Count++;
      this.JbpUserData.Status = this.JbpUserData.Count === 1 ? 0 : 2;
      claimed = false;
    }
    refresh.call(this);
  };
  f.welfare.ReqJbpAwd = function (id) {
    f.calls.push(['tree-claim', id]);
    f.managers.GameGoodsManager.count--;
    claimed = true;
    this.emit('KANSHU_GET_AWARD');
  };
  const controller = makeController();
  controller.options({ automatic: true, welfare: true, sign: false, mail: false, tasks: false, activities: false, codes: false });
  await controller.run();
  const expected = ['tree-claim', 'tree-start', 'tree-buy', 'tree-claim'];
  assert.deepEqual(treeOperations(f), expected);
  assert.equal(f.welfare.JbpUserData.Status, 2);
  await makeController().run();
  assert.deepEqual(treeOperations(f), expected);
});

test('paid trees require account opt-in before cutting and again when submitting a purchase', async t => {
  const f = createWelfareFixture(), scope = new ResourceScope();
  t.after(() => scope.dispose());
  f.configs['ff_jubaopen.sgs'].root.award[0].needMoney = 100;
  f.configs['sys_gs_dbs_fs_goodsbaseinfo.sgs'].root.goodslist.goods[0].yb = 100;
  f.adapter.self = () => ({ TotalYuanBao: 200 });
  const key = 'account:fixture-account:options';
  const map = new Map([[key, { schemaVersion: 2, automatic: true, welfare: true, codes: false, activities: false }]]);
  const settings = { get: (k, fallback) => map.get(k) ?? fallback, set: (k, v) => map.set(k, structuredClone(v)) };
  const controller = createRewardsController({ adapter: f.adapter, settings, scope, timeout: 30, poll: 1 });
  for (const treePaid of [undefined, 'true', 1, false]) {
    map.get(key).treePaid = treePaid;
    assert.equal(controller.snapshot().config.treePaid, false);
    await controller.run();
    assert.deepEqual(treeOperations(f), []);
  }
  f.welfare.JbpUserData.Status = 1;
  await controller.run();
  assert.deepEqual(treeOperations(f), []);
  controller.options({ treePaid: true });
  const shop = f.managers.GameShopManager, build = shop.GetBuyMsg;
  shop.GetBuyMsg = function (...args) {
    const message = build.apply(this, args);
    settings.set(key, { ...map.get(key), treePaid: false }); // another window revoked consent
    return message;
  };
  await controller.run();
  assert.ok(f.calls.some(call => call[0] === 'build'));
  assert.deepEqual(treeOperations(f), []);
  assert.equal(controller.snapshot().config.treePaid, false);
  f.managers.GameGoodsManager.count = 1;
  await controller.run();
  assert.deepEqual(treeOperations(f), ['tree-claim']);
});

test('tree paid tool requires opt-in, is capped at 200, matches current tree price and rejects changed messages', () => {
  const setup = () => {
    const f = createWelfareFixture(); f.welfare.JbpUserData.Status = 1;
    f.configs['ff_jubaopen.sgs'].root.award[0].needMoney = 200;
    f.configs['sys_gs_dbs_fs_goodsbaseinfo.sgs'].root.goodslist.goods[0].yb = 200;
    f.adapter.self = () => ({ TotalYuanBao: 500 });
    return f;
  };
  const paid = f => planWelfare(f.adapter, { welfare: true, treePaid: true }).actions.find(x => x.key === 'welfare:tree:item');
  const f = setup(); assert.equal(action(f, 'tree:item'), undefined);
  const item = paid(f); assert.ok(item); item.send();
  assert.equal(f.calls.find(x => x[0] === 'tree-buy')[1].GoodsList[0].PriceYuanBao, 200);
  for (const mutate of [
    f => { f.configs['sys_gs_dbs_fs_goodsbaseinfo.sgs'].root.goodslist.goods[0].yb = 201; },
    f => { f.configs['ff_jubaopen.sgs'].root.award[0].needMoney = 100; },
    f => { f.adapter.self = () => ({ TotalYuanBao: 199 }); },
    f => { f.managers.BlessManager.FreeBlessItemEnough = false; },
    f => { f.configs['ff_jubaopen.sgs'].root.award[0].buyItem++; },
  ]) {
    const f = setup(), item = paid(f); mutate(f); assert.equal(item.send(), false);
    assert.equal(f.calls.some(x => x[0] === 'tree-buy'), false);
  }
  const changed = setup(), original = changed.managers.GameShopManager.GetBuyMsg;
  changed.managers.GameShopManager.GetBuyMsg = function (...args) { const m = original.apply(this, args); m.GoodsList[0].PriceYuanBao = 201; return m; };
  assert.equal(paid(changed).send(), false); assert.equal(changed.calls.some(x => x[0] === 'tree-buy'), false);
});

test('a shop reply followed by a delayed inventory update still buys and claims in the same tree check', async t => {
  const f = createWelfareFixture('G'), scope = new ResourceScope(); t.after(() => scope.dispose());
  f.welfare.JbpUserData.PeachList = [{ info: [{ goodId: 100011, goodCnt: 280 }] }];
  f.configs['ff_jubaopen.sgs'].root.award[0].needMoney = 200;
  f.configs['sys_gs_dbs_fs_goodsbaseinfo.sgs'].root.goodslist.goods[0].yb = 200;
  let balance = 200;
  f.adapter.self = () => ({ TotalYuanBao: balance }); f.adapter.goods = id => id === 100011 ? { name: '元宝' } : null;
  const transport = f.managers.GameShopManager.proxy, send = transport.send;
  transport.L = () => assert.fail('unrelated client method');
  transport.send = message => {
    balance -= message.GoodsList[0].PriceYuanBao;
    f.managers.GameShopManager.emit('SHOP_BUY_ITEM', message.GoodsList[0].ItemID);
    setTimeout(() => send(message), 8);
  };
  const original = f.welfare.ReqJbpAwd;
  f.welfare.ReqJbpAwd = function (id) { original.call(this, id); balance += 280; };
  const map = new Map(), settings = { get: (k, d) => map.get(k) ?? d, set: (k, v) => map.set(k, structuredClone(v)) };
  const controller = createRewardsController({ adapter: f.adapter, settings, scope, timeout: 40, poll: 1 });
  controller.options({ automatic: true, sign: false, tasks: false, mail: false, activities: false, codes: false, welfare: true, treePaid: true, excludeCoupon: true, excludeTrial: true });
  await controller.run();
  assert.deepEqual(f.calls.filter(x => x === 'tree-start' || ['tree-buy', 'tree-claim'].includes(x[0]))
    .map(x => Array.isArray(x) ? x[0] : x), ['tree-start', 'tree-buy', 'tree-claim']);
  assert.equal(balance, 280);
  await controller.run(); scope.dispose();
  const scope2 = new ResourceScope(); t.after(() => scope2.dispose());
  const reloaded = createRewardsController({ adapter: f.adapter, settings, scope: scope2, timeout: 40, poll: 1 });
  await reloaded.run();
  assert.equal(f.calls.filter(x => x === 'tree-start').length, 1);
  assert.equal(f.calls.filter(x => x[0] === 'tree-buy').length, 1);
  assert.equal(f.calls.filter(x => x[0] === 'tree-claim').length, 1);
});

test('tree checks the configured balance before cutting; pickup continues after its tool used the balance', () => {
  const f = createWelfareFixture();
  f.configs['ff_jubaopen.sgs'].root.award[0].needMoney = 200;
  f.configs['sys_gs_dbs_fs_goodsbaseinfo.sgs'].root.goodslist.goods[0].yb = 200;
  let balance = 199; f.adapter.self = () => ({ TotalYuanBao: balance });
  const plan = () => planWelfare(f.adapter, { welfare: true, treePaid: true });
  assert.equal(plan().actions.some(x => x.key.startsWith('welfare:tree:')), false);
  balance = 200; assert.ok(plan().actions.find(x => x.key === 'welfare:tree:start'));
  f.managers.BlessManager.FreeBlessItemEnough = false;
  assert.equal(plan().actions.some(x => x.key.startsWith('welfare:tree:')), false);
  f.managers.BlessManager.FreeBlessItemEnough = true;
  f.configs['ff_jubaopen.sgs'].root.award[0].needMoney = 100;
  f.configs['sys_gs_dbs_fs_goodsbaseinfo.sgs'].root.goodslist.goods[0].yb = 100;
  balance = 100;
  assert.ok(plan().actions.find(x => x.key === 'welfare:tree:start'));
  f.welfare.JbpUserData.Status = 1; f.managers.GameGoodsManager.count = 1; balance = 0;
  assert.ok(plan().actions.find(x => x.key === 'welfare:tree:claim'));
});

test('fresh native tree status bypasses legacy attempt records after plugin reload', async t => {
  for (const [step, status] of [['start', 'unconfirmed'], ['item', 'unconfirmed'], ['claim', 'unconfirmed'], ['claim', 'confirmed'], ['claim', 'rejected']]) {
    const f = createWelfareFixture('G');
    const scope = new ResourceScope(); t.after(() => scope.dispose());
    const date = new Date(2026, 10, 13, 12);
    const adapter = createNativeAdapter({ window: {}, scope, game: {
      getClass: name => name === 'TimerManager' ? { ServerDate: date } : f.managers[name],
      getServerProxy: () => f.proxy,
      getSelf: () => ({ ClientId: 41, TotalYuanBao: 200 }),
      getConfigData: name => f.configs[`${name}.sgs`],
      loadConfigData: async name => f.configs[`${name}.sgs`],
    } });
    f.welfare.JbpUserData.Status = 0;
    const refresh = f.welfare.ReqJbpInfo;
    f.welfare.ReqJbpInfo = function () {
      if (this.JbpUserData.Status === 0) {
        this.JbpUserData.Status = 1;
        f.managers.GameGoodsManager.count = step === 'start' ? 0 : 1;
      }
      refresh.call(this);
    };
    const ledgerKey = 'account:41:attempts', key = `welfare:tree:${step}`;
    const map = new Map([[ledgerKey, { day: '2026-11-13', items: { [key]: { status, attempts: 3 } } }]]);
    const settings = { get: (k, d) => map.get(k) ?? d, set: (k, v) => map.set(k, structuredClone(v)) };
    const controller = createRewardsController({ adapter, settings, scope, timeout: 100, poll: 2 });
    controller.options({ automatic: true, sign: false, tasks: false, mail: false, activities: false, codes: false, welfare: true, excludeRecruit: false, excludeCoupon: false, excludeTrial: false });
    await controller.run();
    await controller.run();
    const operations = f.calls.filter(call => call === 'tree-start' || ['tree-buy', 'tree-claim'].includes(call[0]))
      .map(call => Array.isArray(call) ? call[0] : call);
    assert.deepEqual(operations, step === 'start' ? ['tree-buy', 'tree-claim'] : ['tree-claim']);
    assert.equal(map.get(ledgerKey).items['welfare:tree:claim'].status, 'confirmed');
  }
});

test('tree retries in later checks on the same day without overlapping requests', async t => {
  for (const explicit of [true, false]) {
    const f = createWelfareFixture(), scope = new ResourceScope(); t.after(() => scope.dispose());
    let sends = 0;
    f.welfare.ReqJbpTreeUsing = () => { sends++; if (explicit) f.proxy.emit('decodeClientChopTreeUsingRep', { Protocol: { Data: { ProtoObj: { err: 2 } } } }); };
    const map = new Map(), settings = { get: (k, d) => map.get(k) ?? d, set: (k, v) => map.set(k, structuredClone(v)) };
    const controller = createRewardsController({ adapter: f.adapter, settings, scope, timeout: 15, poll: 1 });
    controller.options({ automatic: true, sign: false, tasks: false, mail: false, activities: false, codes: false, welfare: true });
    await Promise.all([controller.run(), controller.run()]); assert.equal(sends, 1);
    for (let check = 0; check < 3; check++) await controller.run();
    assert.equal(sends, 4); scope.dispose();
    const scope2 = new ResourceScope(); t.after(() => scope2.dispose());
    await createRewardsController({ adapter: f.adapter, settings, scope: scope2, timeout: 15, poll: 1 }).run();
    assert.equal(sends, 5);
  }
});

test('the next fresh tree check resumes a paid purchase after either a rejection or a missing reply', async t => {
  for (const rejected of [true, false]) {
    const f = createWelfareFixture(), scope = new ResourceScope(); t.after(() => scope.dispose());
    f.welfare.JbpUserData.Status = 1;
    f.configs['ff_jubaopen.sgs'].root.award[0].needMoney = 100;
    f.configs['sys_gs_dbs_fs_goodsbaseinfo.sgs'].root.goodslist.goods[0].yb = 100;
    f.adapter.self = () => ({ TotalYuanBao: 200 });
    f.adapter.prepare = async () => ({ treeReady: true });
    const transport = f.managers.GameShopManager.proxy;
    const shopReplies = new Events();
    transport.on = shopReplies.on.bind(shopReplies);
    transport.off = shopReplies.off.bind(shopReplies);
    let sends = 0;
    transport.send = () => {
      sends++;
      if (sends === 1 && rejected) shopReplies.emit('DbsCBuyShopogoodsRep', { Protocol: { GoodsBaseID: 12130101, Result: 2 } });
      if (sends === 2) f.managers.GameGoodsManager.count = 1;
    };
    const map = new Map(), settings = { get: (key, fallback) => map.get(key) ?? fallback, set: (key, value) => map.set(key, structuredClone(value)) };
    const controller = createRewardsController({ adapter: f.adapter, settings, scope, timeout: 20, poll: 2 });
    controller.options({ automatic: true, sign: false, mail: false, tasks: false, welfare: true, treePaid: true, activities: false, codes: false, excludeRecruit: false, excludeCoupon: false, excludeTrial: false });
    await controller.run();
    const items = () => map.get('account:fixture-account:attempts').items;
    assert.equal(items()['welfare:tree:item'].status, rejected ? 'rejected' : 'unconfirmed');
    await controller.run();
    assert.equal(sends, 2);
    assert.equal(items()['welfare:tree:claim'].status, 'confirmed');
    assert.deepEqual(f.calls.filter(call => call[0] === 'tree-claim'), [['tree-claim', 12130101]]);
  }
});

test('reloading with a matching old paid-tool record follows fresh tree and bag data', async t => {
  const itemId = 12130101;
  for (const [status, inBag] of [['pending', 0], ['interrupted', 0], ['unconfirmed', 0], ['unconfirmed', 1]]) {
    const f = createWelfareFixture(), scope = new ResourceScope();
    t.after(() => scope.dispose());
    f.welfare.JbpUserData.Status = 1;
    f.configs['ff_jubaopen.sgs'].root.award[0].needMoney = 100;
    f.configs['sys_gs_dbs_fs_goodsbaseinfo.sgs'].root.goodslist.goods[0].yb = 100;
    f.adapter.self = () => ({ TotalYuanBao: 200 });
    let fresh = false;
    f.adapter.prepare = async () => ({ treeReady: fresh });
    f.managers.GameGoodsManager.count = inBag;
    const key = 'account:fixture-account:attempts';
    const map = new Map([[key, { day: f.adapter.day(), items: {
      'welfare:tree:item': { status, treePurchase: `0:1:${itemId}` },
    } }]]);
    const settings = { get: (k, fallback) => map.get(k) ?? fallback, set: (k, value) => map.set(k, structuredClone(value)) };
    const controller = createRewardsController({ adapter: f.adapter, settings, scope, timeout: 80, poll: 2 });
    controller.options({ automatic: true, sign: false, mail: false, tasks: false, welfare: true, treePaid: true, activities: false, codes: false, excludeRecruit: false, excludeCoupon: false, excludeTrial: false });
    await controller.run();
    assert.equal(f.calls.some(call => ['tree-buy', 'tree-claim'].includes(call[0])), false);
    fresh = true;
    const result = await controller.run();
    const operations = f.calls.map(call => call[0]).filter(name => ['tree-buy', 'tree-claim'].includes(name));
    assert.deepEqual(operations, inBag ? ['tree-claim'] : ['tree-buy', 'tree-claim'], status);
    assert.equal(map.get(key).items['welfare:tree:claim'].status, 'confirmed');
    assert.doesNotMatch(result.status, /等待游戏确认砍树道具购买/);
  }
});

test('tree recognizes native purchase success for its tool even if the inventory has not arrived', async () => {
  const itemId = 12130101;
  for (const [event, payload, expected] of [
    ['SHOP_BUY_ITEM', itemId, 'confirmed'],
    ['DbsCBuyShopogoodsRep', { Protocol: { GoodsBaseID: itemId, Result: 1 } }, 'confirmed'],
    ['SHOP_BUY_ITEM', itemId + 1, 'unconfirmed'],
    ['DbsCBuyShopogoodsRep', { Protocol: { GoodsBaseID: itemId + 1, Result: 1 } }, 'unconfirmed'],
    ['DbsCBuyShopogoodsRep', { Protocol: { GoodsBaseID: itemId, Result: 2 } }, 'rejected'],
  ]) {
    const f = createWelfareFixture();
    f.welfare.JbpUserData.Status = 1;
    const shop = f.managers.GameShopManager;
    shop.proxy.send = () => (event === 'SHOP_BUY_ITEM' ? shop : f.proxy).emit(event, payload);
    assert.equal((await claim(action(f, 'tree:item'), { timeout: 20 })).status, expected);
    assert.equal(shop.listenerCount + f.proxy.listenerCount, 0);
  }
});

test('tree pickup sees the same tool stack as the native window when the aggregate count is still zero', async () => {
  const f = createWelfareFixture(), goods = f.managers.GameGoodsManager;
  f.welfare.JbpUserData.Status = 1;
  const id = 12130101;
  let stack = { BaseID: id, Count: 2 };
  goods.GetGoodsByBaseID = itemId => itemId === id ? stack : null;
  f.welfare.ReqJbpAwd = received => {
    assert.equal(received, id);
    stack = { ...stack, Count: 1 };
    f.welfare.JbpUserData.Status = 2;
    f.welfare.emit('KANSHU_GET_AWARD');
  };
  const pickup = action(f, 'tree:claim');
  assert.ok(pickup);
  assert.equal((await claim(pickup)).status, 'confirmed');
});

test('tree picks the current tool before other levels, and accepts native or configured fallback tools with no balance', async t => {
  for (const [currentStock, nativeId, oldConfigured, expectedId] of [
    [1, 12130102, true, 12130101],
    [0, 12130102, false, 12130102],
    [0, 0, true, 12130102],
  ]) {
    const f = createWelfareFixture(), controller = treeController(t, f);
    const goods = f.managers.GameGoodsManager, stock = new Map([[12130101, currentStock], [12130102, 2]]);
    if (oldConfigured) f.configs['ff_jubaopen.sgs'].root.award.push({ grade: 2, buyItem: 12130102, needMoney: 200 });
    f.welfare.GetKanShuPropID = () => stock.get(nativeId) > 0 ? nativeId : 0;
    goods.GetGoodsNumByBaseID = id => oldConfigured && id === 12130102 ? 0 : stock.get(id) || 0;
    goods.GetGoodsByBaseID = id => stock.get(id) > 0 ? { BaseID: id, Count: stock.get(id) } : null;
    f.configs['ff_jubaopen.sgs'].root.award[0].needMoney = 200;
    f.configs['sys_gs_dbs_fs_goodsbaseinfo.sgs'].root.goodslist.goods[0].yb = 200;
    f.adapter.self = () => ({ TotalYuanBao: 0 });
    f.welfare.ReqJbpAwd = function (id) {
      f.calls.push(['tree-claim', id]);
      stock.set(id, stock.get(id) - 1);
      this.JbpUserData.Status = 2;
      this.emit('KANSHU_GET_AWARD');
    };
    await controller.run();
    assert.deepEqual(treeOperations(f), ['tree-start', 'tree-claim']);
    assert.deepEqual(f.calls.find(call => call[0] === 'tree-claim'), ['tree-claim', expectedId]);
    assert.equal(stock.get(expectedId), expectedId === 12130101 ? 0 : 1);
  }
});

test('tree continues without waiting for another check when stock arrives after a limit reply or without a reply', async t => {
  for (const rejected of [false, true]) {
    const f = createWelfareFixture(), controller = treeController(t, f);
    f.welfare.JbpUserData.Status = 1;
    const shop = f.managers.GameShopManager;
    shop.proxy.send = msg => {
      f.calls.push(['tree-buy', msg]);
      if (rejected) f.proxy.emit('DbsCBuyShopogoodsRep', { Protocol: { GoodsBaseID: 12130101, Result: 2 } });
      setTimeout(() => { f.managers.GameGoodsManager.count = 1; }, 8);
    };
    const run = controller.run();
    assert.equal(controller.run(), run);
    const result = await run;
    assert.deepEqual(treeOperations(f), ['tree-buy', 'tree-claim']);
    assert.doesNotMatch(result.status, /失败|未收到确认/);
    assert.equal(shop.listenerCount + f.proxy.listenerCount, 0);
  }
});

test('tree purchase is not sent if the account, day or scope changes while building the quote', async t => {
  for (const change of ['account', 'day', 'scope']) {
    const f = createWelfareFixture(), scope = new ResourceScope(), controller = treeController(t, f, scope);
    f.welfare.JbpUserData.Status = 1;
    const shop = f.managers.GameShopManager, build = shop.GetBuyMsg;
    shop.GetBuyMsg = function (...args) {
      const message = build.apply(this, args);
      if (change === 'account') f.adapter.account = () => 'a different account';
      if (change === 'day') f.adapter.day = () => '2026-11-14';
      if (change === 'scope') scope.dispose();
      return message;
    };
    await controller.run();
    assert.ok(f.calls.some(call => call[0] === 'build'));
    assert.deepEqual(treeOperations(f), []);
    assert.equal(shop.listenerCount + f.proxy.listenerCount, 0);
  }
});
