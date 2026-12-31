import test from 'node:test';
import assert from 'node:assert/strict';
import { createExchangeController, LANDLORD_BEAN } from '../src/plugins/daily-rewards/exchange.js';
import { createExchangeAdapter } from '../src/plugins/daily-rewards/exchange-native.js';
import { createSilverAdapter } from '../src/plugins/daily-rewards/silver-shop.js';
import { createGuildAdapter } from '../src/plugins/daily-rewards/guild-shop.js';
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

function guildFixture() {
  let now = 0, day = '2026-12-30', enabled = true, allowed = true;
  const sent = [], records = [], queries = [], reasons = [], deferred = [], cleanup = [], listeners = new Map(), store = new Map();
  const events = { on: (name, caller, fn) => listeners.set(name, fn), off: name => listeners.delete(name) };
  const self = { ClientId: 41, GuildID: 17 };
  const proxy = { ...events, send(msg) {
    if (this.cacheStarted) this.addProtocolToCacheList(msg.OldProtocalToPb(), this.CACHE_TYPE_SEND);
    sent.push(msg);
  } };
  const guild = { ...events, proxy, GuildID: 17, MyJobId: 2, GuildLingPai: 2500, GuildLingPaiLimitInfo: [],
    SelfGuildDetailInfo: { guildid: 17 }, SelfGuildDetailInfo2: { guildid: 17 },
    SendGuildShopLimitInfo: () => queries.push(day), SaveSendLingPaiShopInfo: (...args) => records.push(args),
    CanBuyYinliangBuff: true, CanBuyExpBuff: true,
    CheckYinliangBuffUpperLimit: n => n <= 7, CheckExpBuffUpperLimit: n => n <= 2 };
  const goods = [
    [111001, '公会易名令', 0, 8888], [111031, '公会易名令', 2000], [112801, '商店重置令', 1000, 0, '25'],
    [113001, '公会银两令', 300, 1500, '25', '10;31'], [113101, '公会经验令', 500, 2500, '25', '10;31'],
    [200401, '公会招募令', 0, 500], [200801, '公会招募令', 100],
    [1414001, '公会职位令', 200], [1414301, '公会旗玉令', 200],
  ].map(([ID, name, gouyu, yuanbao = 0, usingType, guildselltype = '8;1']) => ({ ID, name, gouyu, yuanbao, usingType, guildselltype }));
  const base = structuredClone(goods);
  class Order { static GUILD_BUY_RANDOM = 8888888; }
  const shop = { proxy, IsDataReady: true, GuildLingpaiItems: goods.map(goodsinfo => ({ goodsinfo, item_id: goodsinfo.ID })),
    GetBuyMsg(id, count, discount, type, price) {
      return Object.assign(new Order(), { GoodsCount: 1, BuyType: 1, UsingType: 0, IsSelfBuy: true,
        GoodsList: [{ ItemID: id, ItemNum: count, Discount: discount, PriceTongQian: 0, PriceYuanBao: price }] });
    } };
  const native = { account: () => String(self.ClientId), self: () => self, day: () => day, proxy: () => proxy,
    manager: name => ({ GameShopManager: shop, GuildManager: guild })[name], goods: id => base.find(row => row.ID === id) };
  const settings = { get: (k, d) => structuredClone(store.get(k) ?? d), set: (k, v) => store.set(k, structuredClone(v)) };
  const grants = { has: () => allowed, request: (key, text) => reasons.push(text), blocked: () => false, retry() {} };
  const scope = { add: fn => cleanup.push(fn), signal: {}, timeout: fn => deferred.push(fn) };
  const adapter = createGuildAdapter({ scope }, native);
  const make = () => createExchangeController({ adapter, settings, grants, enabled: () => enabled, now: () => now });
  const controller = make();
  return { controller, make, adapter, guild, self, store, shop, base, goods, queries, sent, records, reasons, listeners, scope,
    update(list = []) { guild.GuildLingPaiLimitInfo = list; listeners.get('GUILD_LINGPAI_LIMIT_LIST')(); controller.tick(); },
    advance(ms = 5000) { now += ms; controller.tick(); },
    buyReply(id, result) { listeners.get('DbsCBuyShopogoodsRep')({ Protocol: { GoodsBaseID: id, Result: result } }); },
    flush() { deferred.splice(0).forEach(fn => fn()); }, dispose() { cleanup.forEach(fn => fn()); },
    enable(v) { enabled = v; }, allow(v) { allowed = v; }, day(v) { day = v; } };
}

test('guild tokens use native officer orders, sparse limits, refreshed count and shared balance before continuing', () => {
  const f = guildFixture(), c = f.controller;
  assert.deepEqual(f.adapter.snapshot().rows.map(r => r.id), [111031, 112801, 113001, 113101, 200801, 1414001, 1414301]);
  c.tick(); assert.equal(f.queries.length, 0);
  c.toggle(111031, true); c.toggle(200801, true);
  f.advance(); assert.equal(f.sent.length, 0);
  f.update([{ baseid: 111031, ctn: 0 }, { baseid: 111031, ctn: 1 }]);
  f.advance(); assert.equal(f.sent.length, 0);
  f.update(); f.advance(4999); assert.equal(f.sent.length, 0); f.advance(1);
  const order = f.sent[0];
  assert.deepEqual([order.GuildID, order.guildJobId, order.Random, order.UsingType], [17, 2, 8888888, 0]);
  assert.deepEqual(order.GoodsList, [{ ItemID: 111031, ItemNum: 1, Discount: 100, PriceYuanBao: 0, PriceTongQian: 0, PriceGouYu: 2000, pricetype: 0 }]);
  assert.deepEqual(f.records, [[111031, 1, 2000]]);
  f.buyReply(111031, 1); f.flush(); f.advance(); assert.equal(f.sent.length, 1);
  f.update([{ baseid: 111031, ctn: 1 }]); f.advance(); assert.equal(f.sent.length, 1);
  f.guild.GuildLingPai = 500; c.tick(); f.advance();
  assert.equal(f.sent[1].GoodsList[0].ItemID, 200801);
  f.dispose(); assert.equal(f.listeners.size, 0);
});

test('dual-listed buffs always use tokens with no gold and respect native duration, per-order, monthly and balance limits', () => {
  for (const [id, bought, balance, count, price] of [[113001, 0, 9999, 7, 300], [113101, 0, 9999, 2, 500],
    [113001, 30, 9999, 1, 300], [113101, 0, 900, 1, 500], [113001, 31, 9999, 0, 300], [113001, 0, 299, 0, 300]]) {
    const f = guildFixture();
    f.guild.MyJobId = 1; f.guild.GuildLingPai = balance;
    f.controller.toggle(id, true); f.update([{ baseid: id, ctn: bought }]); f.advance();
    if (!count) { assert.equal(f.sent.length, 0); continue; }
    assert.deepEqual(f.sent[0].GoodsList, [{ ItemID: id, ItemNum: count, Discount: 100, PriceYuanBao: 0, PriceTongQian: 0, PriceGouYu: price, pricetype: 100 }]);
    assert.equal(f.sent[0].UsingType, 25);
    assert.deepEqual(f.records, [[id, count, price * count]]);
  }
});

test('guild rejects changed offers, stale accounts, roles, limits, aborted scopes and extra payments at submission', () => {
  for (const edit of [
    f => f.guild.MyJobId = 3, f => f.self.ClientId++, f => f.guild.GuildID++, f => f.self.GuildID++,
    f => f.guild.SelfGuildDetailInfo2.guildid++, f => f.guild.SelfGuildDetailInfo.guildid++,
    f => f.shop.IsDataReady = false, f => f.shop.proxy.cacheStarted = true, f => f.shop.GuildLingpaiItems.splice(1, 1),
    f => f.goods[1].yuanbao = 8888, f => f.base[1].yuanbao = 8888, f => f.goods[1].gouyu = 0,
    f => f.goods[1].guildselltype = '', f => f.goods[1].tongqian = 1, f => f.goods[1].IsInSellTime = false,
    f => f.day('2026-12-31'), f => f.enable(false), f => f.allow(false), f => f.scope.signal.aborted = true,
    f => f.controller.toggle(111031, false), f => f.update([{ baseid: 111031, ctn: 1 }]),
    ...[{ PriceYuanBao: 1 }, { PriceTongQian: 1 }, { ItemNum: 3 }, { exchangeCount: 1 }, { ItemID: 111001 }].map(change => f => {
      const build = f.shop.GetBuyMsg;
      f.shop.GetBuyMsg = (...args) => { const m = build(...args); Object.assign(m.GoodsList[0], change); return m; };
    }),
    f => { const build = f.shop.GetBuyMsg; f.shop.GetBuyMsg = (...args) => { f.guild.MyJobId = 3; return build(...args); }; },
  ]) {
    const f = guildFixture(); f.controller.toggle(111031, true); f.update();
    assert.ok(f.controller.view().countdown); edit(f); f.advance();
    assert.equal(f.sent.length, 0, String(edit)); assert.equal(f.records.length, 0, String(edit));
  }
});

test('guild selections are scoped to account and guild, never infer a successful purchase from a send', () => {
  const f = guildFixture(), c = f.controller;
  f.allow(false); c.toggle(200801, true); f.update(); f.advance(); assert.match(f.reasons[0], /公会令牌/);
  assert.equal(f.sent.length, 0); f.allow(true); c.tick(); f.advance(); assert.equal(f.sent.length, 1);
  f.buyReply(200801, 7); f.self.GuildID = f.guild.GuildID = 18; f.flush();
  assert.equal(c.selected(200801), false);
  f.self.GuildID = f.guild.GuildID = 17;
  c.tick(); assert.equal(c.selected(200801), true); f.update(); f.advance(60000); assert.equal(f.sent.length, 1);
  f.buyReply(200801, 7); f.flush(); f.update(); f.advance(); assert.equal(f.sent.length, 1);
  f.guild.GuildLingPai = 3000; c.tick(); f.advance(); assert.equal(f.sent.length, 2);
});
