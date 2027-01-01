import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createNativeAdapter, purchaseMethod } from '../src/plugins/seckill/native.js';
import { ResourceScope } from '../src/core/resources.js';
const fixture = JSON.parse(readFileSync(new URL('./fixtures/seckill-client.json', import.meta.url)));

test('seckill: replay actual cached client activity/stock VOs and obfuscated purchase method offline', t => {
  class Dictionary {
    constructor() { this.values = new Map(); }
    get datum() { return [...this.values.values()]; }
    getNumberKey(key) { return this.values.get(key); }
    addNumberKey(key, value) { this.values.set(key, value); }
    destroy() { this.values.clear(); }
  }
  const scope = new ResourceScope(); t.after(() => scope.dispose());
  const owned = new Set();
  let restricted = false;
  const prompts = [];
  const requests = [], ctx = vm.createContext({ SNt: Dictionary, HNt: { I: () => ({ LocalStaticServerTime: 101 }) },
    IK: { I: () => ({ JumpATime: 5, JumpBTime: 1 }) },
    XJt: { I: () => ({ C: id => ({ IsGeneral: id === 13 || id === 9077202, firstUsedEffect: id === 9077202 ? 772 : id }) }) },
    M$t: { I: () => ({ HasGeneral: id => owned.has(id) }) },
    PU: { HasBlackListGoods: () => restricted, HasBlackListBar: () => false },
    V2t: { IsU3d: false }, NNt: { Self: { FreeLimitYuanBaoNum: 500, YuanBao: 0, BindYuanBao: 0 } },
    ue: { I: () => ({ ShowTextPrompt: text => prompts.push(text) }) },
    Oq: class { GoodsList = []; }, EQ: class {}, z0t: { NEW_SECKILL_BUY_FORM: 2 },
  });
  vm.runInContext(`${fixture.regions.goods.source}\n${fixture.regions.activity.source}\nglobalThis.Activity=SK; globalThis.Goods=TK; globalThis.NativeManager=class { ${fixture.regions.purchase.source} };`, ctx);
  const activity = new ctx.Activity({ act_id: 21, goods: [{ item_id: 1000001, base_id: 12, count: 3, price_type: 2, price: 500, stock_total: 20, stock_bought: 2, my_buy_cnt: 0, limit_buy_cnt: 0 }],
    show_time_begin: 90, show_time_end: 300, buy_time_begin: 100, buy_time_end: 200 });
  const manager = new ctx.NativeManager(); manager.proxy = { L: p => requests.push(p) }; manager.CurrentSecKills = [activity];
  manager.GetDataVoByActId = id => manager.CurrentSecKills.find(entry => entry.ActID === id); manager.SendNewSecKillInfoReq = () => {};
  const card = { a: 9077202, b: '族诸葛果(1天)', e: 25, g: 86400 };
  const root = { abbreviation: { field: ['ID', 'name', 'TypeID', 'period'].map((Long, i) => ({ Long, Short: 'abeg'[i] })) },
    goodslist: { goods: [{ ID: 12, name: '绘卷毛笔' }, { ID: 13, name: '马承' }, { ID: 14, name: '马承皮肤' }, card,
      { ID: 15, name: '皮肤（1天）', TypeID: 36, period: 86400 }, { ID: 16, name: '会员体验卡(1天)', TypeID: 167, period: 86400 }] } };
  const adapter = createNativeAdapter({ scope, game: { getClass: name => name === 'NewSecKillManager' ? manager : name === 'TimerManager' ? { LocalStaticServerTime: 101 } : null, getServerProxy: () => null, getSelf: () => ({ ClientId: 41 }),
    getConfigData: () => ({ root }) } });
  assert.equal(typeof purchaseMethod(manager), 'function');
  const row = adapter.rows()[0]; assert.equal(row.valid, true); assert.equal(row.stock, 18); assert.equal(row.limit, 0); assert.equal(row.count, 3);
  const original = manager.proxy.L;
  restricted = true;
  assert.throws(() => adapter.buy(row, () => assert.fail('no order must be recorded')), /游戏未发送/);
  assert.equal(prompts.length, 1); assert.equal(requests.length, 0); assert.equal(manager.proxy.L, original);
  restricted = false;
  assert.throws(() => adapter.buy(row, () => { throw new Error('save failed'); }), /save failed/);
  assert.equal(requests.length, 0); assert.equal(manager.proxy.L, original);
  adapter.buy(row); assert.equal(requests.length, 1);
  assert.equal(manager.proxy.L, original);
  const p = requests[0]; assert.equal(p.GoodsCount, 1); assert.equal(p.buyFrom, 2); assert.equal(p.newSecKill_baseID, 21); assert.equal(p.newSecKill_ItemID, 1000001);
  assert.equal(p.GoodsList[0].ItemID, 12); assert.equal(p.GoodsList[0].ItemNum, 3); assert.equal(p.GoodsList[0].PriceYuanBao, 500);
  activity.SetStockInfo({ item_id: 1000001, my_buy_cnt: 1, stock_bought: 3 });
  assert.equal(adapter.rows()[0].bought, 1); assert.equal(adapter.rows()[0].stock, 17);
  for (const [actId, baseId] of [[22, 13], [23, 14]]) manager.CurrentSecKills.push(new ctx.Activity({ act_id: actId,
    goods: [{ item_id: 2000000 + actId, base_id: baseId, count: 1, price_type: 2, price: 6666, stock_total: 20 }],
    buy_time_begin: 100, buy_time_end: 200 }));
  const [, general, skin] = adapter.rows();
  assert.equal(general.general, true);
  assert.equal(general.owned, false);
  assert.equal(skin.general, false);
  adapter.buy(general);
  assert.equal(requests[1].GoodsList[0].PriceYuanBao, 6666);
  owned.add(13);
  assert.equal(adapter.rows()[1].owned, true);
  assert.throws(() => adapter.buy(general), /持有状态已变化/);
  assert.equal(requests.length, 2);

  const deal = new ctx.Activity({ act_id: 24, buy_time_begin: 100, buy_time_end: 200,
    goods: [15, 16, card.a].map((base_id, index) => ({ item_id: 1000101 + index, base_id, count: 1, price_type: 3,
      price: 500, price_ori: 1000, stock_total: 1000, limit_buy_cnt: 1 })) });
  manager.CurrentSecKills.push(deal);
  assert.equal(deal.IsItem, true);
  const [skinDay, vipDay, trial] = adapter.rows().slice(-3);
  assert.equal(skinDay.trialName, ''); assert.equal(vipDay.trialName, '');
  assert.equal(trial.general, false); assert.equal(trial.trialName, '族诸葛果'); assert.equal(trial.owned, false);
  const item = deal.GoodsDataDic.getNumberKey(trial.itemId);
  let saved = 0;
  const purchase = () => adapter.buy(trial, () => saved++);
  for (const [object, key, value] of [[card, 'e', 36], [card, 'g', 315360000], [card, 'b', '族诸葛果(3天)'], [card, 'e', undefined],
    [item, 'price_type', 2], [item, 'price', 1000], [item, 'count', 2], [item, 'stockBought', 1000], [item, 'limitSelfCount', 1]]) {
    const before = object[key]; object[key] = value;
    assert.throws(purchase, /已变化/); object[key] = before;
  }
  owned.add(772);
  assert.equal(adapter.rows().at(-1).owned, true);
  assert.throws(purchase, /持有状态已变化/);
  owned.delete(772);
  assert.equal(saved, 0);
  purchase();
  assert.equal(saved, 1); assert.equal(requests.length, 3);
  const order = requests[2];
  assert.equal(order.newSecKill_baseID, 24); assert.equal(order.newSecKill_ItemID, 1000103);
  assert.equal(order.GoodsList[0].ItemID, card.a); assert.equal(order.GoodsList[0].ItemNum, 1);
  assert.equal(order.GoodsList[0].PriceTongQian, 500); assert.equal(order.GoodsList[0].PriceYuanBao, undefined);
});

test('seckill: stock and info packets retain exact identity and count after removal, discard stale connections and accounts', async t => {
  const scope = new ResourceScope(); t.after(() => scope.dispose());
  const callbacks = new Map(), replies = [];
  let proxy = { on: (name, owner, cb) => callbacks.set(name, cb), off() {} }, id = 41;
  const manager = { SendNewSecKillInfoReq() {}, CurrentSecKills: [], GetDataVoByActId: actId => actId === 2 && {
    ActID: 2, BuyTime: 100, GoodsDataDic: { getNumberKey: itemId => itemId === 3 && { itemId, baseId: 4 } } } };
  const adapter = createNativeAdapter({ scope, game: { getSelf: () => ({ ClientId: id }), getServerProxy: () => proxy,
    getClass: name => name === 'NewSecKillManager' ? manager : null } });
  adapter.subscribe(reply => replies.push(reply));
  const emit = (name, ProtoObj) => callbacks.get('decodeClientNewSeckill' + name + 'Rep')({ Protocol: { Data: { ProtoObj } } });
  const stock = { item_id: 3, my_buy_cnt: 1 };
  emit('Stock', { act_id: 2, stock_info: [stock, { item_id: 5, my_buy_cnt: 2 }] });
  stock.my_buy_cnt = 0;
  emit('Stock', { act_id: 2, stock_info: [{ item_id: 3, stock_bought: 40 }, stock] });
  emit('Info', { all_seckill: [{ act_id: 7, buy_time_begin: 101, goods: [{ item_id: 8, base_id: 9, my_buy_cnt: 2 }] }] });
  const flush = () => new Promise(resolve => setTimeout(resolve, 10));
  await flush();
  assert.deepEqual(replies, [{ counts: [{ key: '2|3|4|100000', bought: 1 }] }, { counts: [{ key: '7|8|9|101000', bought: 2 }] }]);
  stock.my_buy_cnt = 3; emit('Stock', { act_id: 2, stock_info: [stock] }); id = 42;
  await flush();
  callbacks.get('DbsCBuyShopogoodsRep')({ Protocol: { GoodsBaseID: 4, Result: 1 } }); proxy = null;
  await flush(); assert.equal(replies.length, 2);
});
