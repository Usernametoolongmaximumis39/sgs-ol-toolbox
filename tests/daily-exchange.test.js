import test from 'node:test';
import assert from 'node:assert/strict';
import { createExchangeController, LANDLORD_BEAN } from '../src/plugins/daily-rewards/exchange.js';
import { createExchangeAdapter } from '../src/plugins/daily-rewards/exchange-native.js';
import { createSilverAdapter } from '../src/plugins/daily-rewards/silver-shop.js';
function fixture() {
  let clock = 0, owner = '41', day = '2026-11-16', enabled = true;
  const store = new Map(), sent = [], row = { id: 1001, price: 2500, bought: 0, limit: 7, period: 1, owned: false, unlocked: true, name: '祈福灯' };
  const state = { ready: true, currency: LANDLORD_BEAN, balance: 6000, rows: [row] };
  const settings = { get: (k, d) => structuredClone(store.get(k) ?? d), set: (k, v) => store.set(k, structuredClone(v)) };
  const adapter = { account: () => owner, day: () => day, snapshot: () => state, invalidate() {},
    buy: (attempt, beforeSend) => { beforeSend(); sent.push(attempt); } };
  const make = () => createExchangeController({ adapter, settings, now: () => clock, enabled: () => enabled });
  const controller = make();
  return { adapter, controller, make, state, row, sent, store, advance(ms = 5000) { clock += ms; controller.tick(); }, account(v) { owner = v; }, day(v) { day = v; }, enable(v) { enabled = v; } };
}
test('6000 beans buys two, then waits durably for landlord balance changes', () => {
  const f = fixture(); f.controller.toggle(1001, true);
  f.advance(4999); assert.equal(f.sent.length, 0);
  f.advance(1); assert.equal(f.sent.length, 1); assert.equal(f.sent[0].count, 2);
  f.row.bought = 2; f.state.balance = 1000; f.controller.reply(1001, 0); f.advance(60000);
  assert.equal(f.sent.length, 1);
  const reloaded = f.make(); reloaded.tick(); reloaded.tick(); assert.equal(f.sent.length, 1);
  f.state.happyBeans = 999999; reloaded.tick(); assert.equal(f.sent.length, 1);
  f.state.balance = 3500; f.controller.tick(); f.advance(); assert.equal(f.sent.length, 2); assert.equal(f.sent[1].count, 1);
});
test('paused shop exchange is distinct from independent redeem codes', () => {
  const f = fixture();
  f.enable(false); f.controller.tick();
  assert.match(f.controller.view().status, /商店自动兑换已暂停/);
  assert.equal(f.sent.length, 0);
});
test('cancel, disable, account change and price change cancel the current countdown', () => {
  for (const action of [f => f.controller.toggle(1001, false), f => f.enable(false), f => f.account('42')]) {
    const f = fixture(); f.controller.toggle(1001, true); action(f); f.advance(); assert.equal(f.sent.length, 0);
  }
  const f = fixture(); f.controller.toggle(1001, true); f.row.price = 3000; f.advance(); assert.equal(f.sent.length, 0);
  f.advance(); assert.equal(f.sent[0].price, 3000);
});
test('new login/day uses remembered choices, fresh counts, and a new countdown', () => {
  const f = fixture(); f.controller.toggle(1001, true); f.advance(); f.row.bought = 2; f.state.balance = 1000; f.controller.reply(1001, 0);
  f.day('2026-11-17'); f.row.bought = 0; f.state.balance = 6000; const login = f.make(); login.tick();
  assert.equal(login.selected(1001), true); assert.equal(f.sent.length, 1); f.advance(); login.tick(); assert.equal(f.sent.length, 2);
});
test('unknown result remains locked across reload; failure waits for balance change', () => {
  const f = fixture(); f.controller.toggle(1001, true); f.advance(); const reload = f.make(); reload.tick(); f.advance(60000); reload.tick();
  assert.equal(f.sent.length, 1); f.controller.reply(1001, 7); f.advance(60000); assert.equal(f.sent.length, 1);
  f.state.balance = 6500; f.controller.tick(); f.advance(); assert.equal(f.sent.length, 2);
});
test('another shop window can cancel the countdown or reserve a purchase before it expires', () => {
  for (const cancel of [true, false]) {
    const f = fixture();
    f.controller.toggle(f.row.id, true);
    const other = f.make();
    other.tick();
    if (cancel) other.toggle(f.row.id, false);
    f.advance();
    other.tick();
    assert.equal(f.sent.length, cancel ? 0 : 1);
    assert.equal(f.controller.selected(f.row.id), !cancel);
  }
});
test('a contradictory failure cannot unlock a success awaiting native stock and balance', () => {
  const f = fixture(); f.controller.toggle(f.row.id, true); f.advance();
  f.controller.reply(f.row.id, 0);
  f.controller.reply(f.row.id, 7);
  f.state.balance += 500;
  f.controller.tick(); f.advance();
  assert.equal(f.sent.length, 1);
  assert.equal(f.store.get('account:41:shop-exchange').journal[f.row.id].confirmed, true);
});
test('exchange stops if the game switches accounts during final preflight', () => {
  const f = fixture(); f.controller.toggle(f.row.id, true);
  const buy = f.adapter.buy;
  f.adapter.buy = (...args) => { f.account('42'); buy(...args); };
  f.advance();
  assert.deepEqual(f.sent, []);
  assert.deepEqual(f.store.get('account:41:shop-exchange').journal, {});
});
test('deferred shop replies retain original fields and expire across server day, manager and proxy changes', () => {
  let day = '2026-11-17', manager = {};
  const events = new Map(), deferred = [], received = [];
  let proxy = { on: (event, caller, handler) => events.set(event, handler), off() {} };
  const adapter = createExchangeAdapter({
    game: { getServerProxy: () => proxy },
    scope: { signal: {}, add() {}, timeout: fn => deferred.push(fn) },
  }, { account: () => '41', day: () => day, manager: () => manager });
  const bind = () => adapter.bind(value => received.push(value));
  bind();
  const packet = { Protocol: { ItemID: 1001, Result: 0 } };
  const receive = () => events.get('ClientExchangeFightLordGoodsRep')(packet);
  receive();
  Object.assign(packet.Protocol, { ItemID: 1002, Result: 7 });
  deferred.shift()();
  receive(); day = '2026-11-18'; deferred.shift()();
  receive(); manager = {}; bind(); deferred.shift()();
  receive(); proxy = {}; deferred.shift()(); // Reconnected before the next bind tick.
  assert.deepEqual(received, [{ id: 1001, result: 0 }]);
});
test('preflight failure leaves no intent and a confirmed disappearing item releases the queue', () => {
  const f = fixture(), send = f.adapter.buy, key = 'account:41:shop-exchange';
  const next = { ...f.row, id: 1002, price: 500 };
  f.state.rows.push(next);
  f.adapter.buy = () => { throw new Error('preflight failed'); };
  f.controller.toggle(f.row.id, true);
  f.controller.toggle(next.id, true);
  f.advance();
  assert.equal(f.sent.length, 0);
  assert.deepEqual(f.store.get(key).journal, {});
  f.adapter.buy = send;
  f.controller.tick();
  f.advance();
  assert.equal(f.sent[0].id, f.row.id);
  f.state.rows = [next];
  f.state.balance = 1000;
  f.controller.reply(f.row.id, 0);
  f.advance();
  assert.deepEqual(f.sent.map(attempt => attempt.id), [f.row.id, next.id]);
});
test('wrong currency, unknown ownership, unlimited or locked goods never purchase', () => {
  for (const change of [f => f.state.currency = 9020101, f => f.row.owned = undefined, f => f.row.limit = 0, f => f.row.unlocked = false, f => f.state.ready = false]) {
    const f = fixture(); change(f); f.controller.toggle(1001, true); f.advance(60000); assert.equal(f.sent.length, 0);
  }
});
test('native adapter reads only landlord bean four-ID and validates latest purchase', () => {
  const listeners = new Map(), calls = [], date = new Date(2026, 10, 17, 12);
  const row = { ItemID: 1, Price: 2500, MaxBuyCount: 7, MaxBuyType: 1, winCount: 0 };
  const m = { IsDdzShopListGeneralPoolListReady: true, DdzShopSortList: [row], DdzZgsWinCtn: 0,
    GetDdzHasBuyCountByItemID: () => 0, isGoodsOwned: () => false, DdzExchange: (...args) => calls.push(args) };
  const native = { account: () => '41', day: () => '2026-11-17', goods: () => ({ name: '祈福灯', TypeID: 1 }), config: () => ({ Root: { par: [{ VicBean: 1, BeanChange: LANDLORD_BEAN }] } }),
    manager: name => ({ ActivityGameDataManager: m, TimerManager: { ServerDate: date }, GameGoodsManager: { GetGoodsNumByFourID(id) { assert.equal(id, 90302); return 6000; } } })[name] };
  const proxy = { on: (e, c, f) => listeners.set(e, f), off() {} };
  const adapter = createExchangeAdapter({ game: { getServerProxy: () => proxy }, scope: { signal: {}, add() {}, timeout: fn => fn() } }, native);
  adapter.bind(() => {}); listeners.get('ClientFightLordGoodsLimitInfoRep')({ Protocol: { Type: 0 } });
  assert.equal(adapter.snapshot().ready, true);
  const attempt = { ...adapter.snapshot().rows[0], count: 2, balance: 6000, day: native.day() };
  adapter.buy(attempt); assert.deepEqual(calls, [[1, 2500, 2]]);
  row.MaxBuyType = 2; assert.throws(() => adapter.buy(attempt));
  row.MaxBuyType = 1;
  row.Price = 3000; assert.throws(() => adapter.buy(attempt));
});

const happy = 9020201, bag = 952701;
function silverFixture() {
  let now = 0, day = '2026-12-29', enabled = true, allowed = true;
  const self = { ClientId: 41, GameMoney: 2600 };
  const listeners = new Map(), store = new Map(), sent = [], queries = [], calls = [], cleanup = [], deferred = [], reasons = [];
  const goods = {
    [happy]: { ID: happy, name: '欢乐豆(500)', tongqian: 1000, maxBuyCount: '1;3', shopvisual: 3 },
    [bag]: { ID: bag, name: '三国秀锦囊', tongqian: 600, maxBuyCount: '1;5;1' },
    12131401: { ID: 12131401, name: '菜篮子', tongqian: 50, maxBuyCount: '1;100;1', SellTime: '2;20221201T200000;20301202T200000' },
    2515701: { ID: 2515701, name: '将魂', tongqian: 400, maxBuyCount: '1;10;1' },
    200601: { ID: 200601, name: '飞鸽', tongqian: 10 },
  };
  const sales = [happy, bag, 12131401, 2515701, 200601].map(item_id => ({ page: '1', item_id }));
  const counts = {};
  const events = { on: (name, caller, fn) => listeners.set(name, fn), off: (name, caller, fn) => {
    if (listeners.get(name) === fn) listeners.delete(name);
  } };
  const proxy = { ...events, send(m) {
    if (this.cacheStarted) this.addProtocolToCacheList(m.OldProtocalToPb(), this.CACHE_TYPE_SEND);
    sent.push(m);
  } };
  const shop = { ...events, proxy, IsDataReady: true,
    GetItemPrice(id, type) { return [type, type === 1 ? goods[id].tongqian : 0]; },
    GetLimitGoodsBuyCount: id => counts[id] || 0, IsTargetSaleCountReady: () => true,
    CheckGoodsLimit: info => counts[info.ID] >= info.LimitNums,
    SendCcGoodsHaveBuyCountReqV2: ids => queries.push(ids),
    GetBuyMsg(id, count, discount, type, price) {
      calls.push([id, count, discount, type, price]);
      return { GoodsCount: 1, BuyType: 1, UsingType: 0, IsSelfBuy: true,
        GoodsList: [{ ItemID: id, ItemNum: count, Discount: discount, PriceTongQian: price, PriceYuanBao: 0 }] };
    } };
  const native = { account: () => String(self.ClientId), self: () => self, day: () => day, proxy: () => proxy,
    manager: name => ({ GameShopManager: shop, TimerManager: { ServerDate: new Date(2026, 11, 29, 10) } })[name],
    config: name => name === 'sys_h5_shop.sgs' ? { root: { silver_shop: sales } } : {}, goods: id => goods[id] };
  const settings = { get: (k, d) => structuredClone(store.get(k) ?? d), set: (k, v) => store.set(k, structuredClone(v)) };
  const grants = { has: () => allowed, request: (key, text) => reasons.push(text), blocked: () => false, retry() {} };
  const scope = { add: fn => cleanup.push(fn), signal: {}, timeout: fn => deferred.push(fn) };
  const adapter = createSilverAdapter({ scope }, native);
  const make = () => createExchangeController({ adapter, settings, grants, enabled: () => enabled, now: () => now });
  const controller = make();
  function update(id, n) {
    counts[id] = n;
    listeners.get('GOODS_HAVE_BUY_COUNT')({ baseid: [id], count: [n] });
    controller.tick();
  }
  return { controller, make, adapter, sent, queries, calls, listeners, store, shop, self, goods, sales, reasons,
    update, advance(ms = 5000) { now += ms; controller.tick(); },
    buyReply(id, result) { listeners.get('DbsCBuyShopogoodsRep')({ Protocol: { GoodsBaseID: id, Result: result } }); },
    flush() { deferred.splice(0).forEach(fn => fn()); }, dispose() { cleanup.forEach(fn => fn()); },
    enable(v) { enabled = v; }, allow(v) { allowed = v; }, day(v) { day = v; } };
}

test('silver page only, day/week limits, explicit count, affordable units and receipt followed by fresh count and debit', () => {
  const f = silverFixture(), c = f.controller;
  assert.deepEqual(f.adapter.snapshot().rows.map(r => [r.name, r.limit, r.period]),
    [['欢乐豆(500)', 3, 1], ['三国秀锦囊', 5, 2], ['菜篮子', 100, 2], ['将魂', 10, 2]]);
  f.store.set('account:41:shop-exchange', { selected: [happy] });
  c.tick(); assert.equal(c.selected(happy), false);
  c.toggle(happy, true); c.toggle(bag, true);
  assert.deepEqual(f.queries.at(-1), [happy, bag]);
  f.listeners.get('GOODS_HAVE_BUY_COUNT')({ baseid: [happy, happy], count: [0, 0] });
  f.advance(6000); assert.equal(f.sent.length, 0);
  f.update(happy, 0); f.update(bag, 4);
  assert.match(c.view().status, /欢乐豆.*2000 银两/);
  f.advance(4999); assert.equal(f.sent.length, 0);
  f.advance(1); assert.deepEqual(f.calls, [[happy, 2, 100, 1, 1000]]);
  assert.equal(f.sent.length, 1);
  f.buyReply(happy, 1); f.flush(); assert.deepEqual(f.queries.at(-1), [happy]);
  f.self.GameMoney = 600; f.advance(); assert.equal(f.sent.length, 1);
  f.update(happy, 2); f.advance(); assert.deepEqual(f.calls.at(-1), [bag, 1, 100, 1, 600]);
  f.advance(60000); assert.equal(f.sent.length, 2);
  f.dispose(); assert.equal(f.listeners.size, 0);
});
test('silver rejects other currencies, shop pages, hidden or expired rows, unknown limits, changed prices and extra payment', () => {
  for (const edit of [
    f => f.goods[happy].yuanbao = 1, f => f.goods[happy].shopvisual = 2,
    f => f.goods[happy].maxBuyCount = '1;3;4', f => f.goods[happy].maxBuyCount = '0;3',
    f => f.goods[happy].SellTime = '2;20220101T000000;20261229T095959',
    f => f.sales.find(row => row.item_id === happy).page = '2',
    f => f.shop.GetItemPrice = () => [2, 1000], f => f.shop.proxy.cacheStarted = true,
    f => f.shop.IsTargetSaleCountReady = () => false, f => f.shop.CheckGoodsLimit = () => true,
    f => f.self.GameMoney = undefined, f => f.goods[happy].tongqian = 1200,
    f => f.self.ClientId = 42, f => f.day('2026-12-30'), f => f.enable(false),
    f => f.controller.toggle(happy, false), f => f.update(happy, 3),
    ...[{ PriceYuanBao: 1 }, { PriceTongQian: 1 }, { ItemNum: 3 }, { exchangeCount: 1 }, { ItemID: bag }].map(change => f => {
      const build = f.shop.GetBuyMsg;
      f.shop.GetBuyMsg = (...args) => { const m = build(...args); Object.assign(m.GoodsList[0], change); return m; };
    }),
  ]) {
    const f = silverFixture(); f.controller.toggle(happy, true); f.update(happy, 0);
    assert.ok(f.controller.view().countdown);
    edit(f); f.advance(); assert.equal(f.sent.length, 0, String(edit));
    assert.deepEqual(f.store.get('account:41:silver-exchange').journal, {});
  }
});
test('silver opt-ins restore per account, wait for permission, ignore stale replies and never retry an unknown send', () => {
  const f = silverFixture(); f.allow(false); f.controller.toggle(happy, true); f.update(happy, 1);
  f.advance(); assert.match(f.reasons[0], /银两/); assert.equal(f.sent.length, 0);
  f.allow(true); f.advance(); assert.equal(f.sent.length, 0); f.advance(); assert.equal(f.sent.length, 1);
  f.buyReply(happy, 7); f.self.ClientId = 42; f.flush();
  assert.equal(f.controller.selected(happy), false);
  f.self.ClientId = 41;
  const reload = f.make(); reload.tick(); assert.equal(reload.selected(happy), true);
  f.update(happy, 1); f.advance(60000); reload.tick(); assert.equal(f.sent.length, 1);
  f.buyReply(happy, 7); f.flush(); f.update(happy, 1); f.advance(); assert.equal(f.sent.length, 1);
  f.self.GameMoney = 3000; f.controller.tick(); f.advance(); assert.equal(f.sent.length, 2);
});
