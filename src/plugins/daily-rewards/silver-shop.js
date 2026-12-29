import { read } from '../../shared/safe-read.js';
import { SILVER, exchangeEligible } from './exchange.js';
import { purchaseSender } from './native-method.js';

const YIN_LIANG = 1;
const positive = n => Number.isSafeInteger(n) && n > 0;
const zero = n => n === undefined || n === 0;

function inRange(now, from, to) {
  return [from, to].every(t => t == null || /^\d{8}T\d{6}$/.test(t)) &&
    (!from || from <= now) && (!to || now <= to);
}

// Only the silver props page. In the normal shop the optional third field
// is zero-based (day/week/month), unlike the FightLord period enum.
function silverRow(native, shop, sale, now) {
  const id = sale.item_id;
  if (String(sale.page) !== '1' || !positive(id) || !inRange(now, sale.time1, sale.time2)) return;
  const goods = native.goods(id);
  if (!goods || goods.ID !== id || goods.shopvisual === 2 || !positive(goods.tongqian) ||
      ![undefined, 0, YIN_LIANG].includes(goods.pricetype) || ![undefined, 100].includes(goods.discount) ||
      !['yuanbao', 'maxBuyNum', 'glory', 'gouyu', 'mentor', 'lotteryPrice', 'exchange', 'ConsumeItemCount'].every(k => zero(goods[k]))) return;
  if (goods.SellTime) {
    const [type, start, end, ...extra] = goods.SellTime.split(';');
    if (!['1', '2'].includes(type) || !start || !end || extra.length || !inRange(now, start, end)) return;
  }
  const match = /^(\d+);(\d+)(?:;([012]))?$/.exec(goods.maxBuyCount);
  if (!match) return;
  const interval = Number(match[1]), limit = Number(match[2]), period = Number(match[3] || 0) + 1;
  if (!positive(interval) || !positive(limit) || limit > 999) return;
  const price = shop.GetItemPrice(id, YIN_LIANG), gold = shop.GetItemPrice(id, 2);
  if (price?.[0] !== YIN_LIANG || price[1] !== goods.tongqian || gold?.[0] !== 2 || gold[1] !== 0) return;
  const info = { ID: id, LimitNums: limit, LimitOneNums: limit, maxBuyNum: 0 };
  const bought = shop.GetLimitGoodsBuyCount(id);
  const inventory = native.manager('GameGoodsManager');
  const remaining = inventory?.GetCanBuyMaxLimit ? inventory.GetCanBuyMaxLimit(info) : limit - bought;
  return { id, price: goods.tongqian, name: goods.name, limit, interval, period, bought, owned: false,
    unlocked: remaining >= limit - bought && shop.IsTargetSaleCountReady(info) === true && shop.CheckGoodsLimit(info) === false &&
      shop.IsDailyFreeGoodsCanBuy?.(id) !== false };
}

export function silverBuyMessage(shop, { id, price, count }) {
  if (![id, price, count].every(positive)) return null;
  const msg = shop.GetBuyMsg(id, count, 100, YIN_LIANG, price);
  const item = msg?.GoodsList?.[0];
  if (msg?.GoodsCount !== 1 || !Array.isArray(msg.GoodsList) || msg.GoodsList.length !== 1 ||
      msg.IsSelfBuy !== true || msg.BuyType !== 1 || msg.UsingType !== 0 || msg.UsingAfterBuy ||
      msg.CouponAGoodsID || msg.CouponBGoodsID || msg.CouponCGoodsID || msg.GuildID || msg.extraOperate ||
      msg.seckillItemId || msg.newSecKill_baseID || msg.PresentNickname || item?.ItemID !== id ||
      item.ItemNum !== count || item.Discount !== 100 || item.PriceTongQian !== price || item.PriceYuanBao !== 0 ||
      item.PriceGlory || item.PriceGouYu || item.Bless || item.exchangeGoods || item.exchangeCount ||
      item.ConsumeItemID || item.ConsumeItemCount || item.bsub || item.pricetype) return null;
  return msg;
}

export function createSilverAdapter(ctx, native) {
  let binding, nextLoad = 0;
  const counts = new Map(), requests = new Map();
  const manager = () => native.manager('GameShopManager');
  function invalidate() {
    binding?.dispose();
    binding = null;
    counts.clear();
    requests.clear();
  }
  ctx.scope.add(invalidate);
  function current(b) {
    return !!b && binding === b && !ctx.scope.signal.aborted && b.account === native.account() &&
      b.day === native.day() && b.shop === manager() && !b.shop.destroyed &&
      b.shop.proxy === b.proxy && native.proxy() === b.proxy;
  }
  function snapshot() {
    const shop = manager(), date = read(() => native.manager('TimerManager').ServerDate);
    const self = native.self(), account = native.account();
    const balance = self?.GameMoney;
    const sales = native.config('sys_h5_shop.sgs')?.root?.silver_shop;
    const rows = [];
    if (!Array.isArray(sales) || !native.config('sys_gs_dbs_fs_goodsbaseinfo.sgs')) {
      if (account && Date.now() >= nextLoad) {
        nextLoad = Date.now() + 15000;
        for (const key of ['sys_h5_shop', 'sys_gs_dbs_fs_goodsbaseinfo']) {
          if (!native.config(key + '.sgs')) Promise.resolve(read(() => native.loadConfig(key))).catch(() => {});
        }
      }
      return { ready: false, rows };
    }
    if (!shop || !account || String(self?.ClientId) !== account || !Number.isFinite(date?.getTime())) return { ready: false, rows };
    const two = n => String(n).padStart(2, '0');
    const now = native.day().replace(/-/g, '') + 'T' + [date.getHours(), date.getMinutes(), date.getSeconds()].map(two).join('');
    const seen = new Set();
    for (const sale of sales.slice(0, 1024)) {
      const row = read(() => silverRow(native, shop, sale, now));
      if (!row) continue;
      if (seen.has(row.id)) return { ready: false, rows: [] };
      seen.add(row.id);
      // A missing native count defaults to zero. Require an explicit response
      // for this account, connection and day, including after a purchase.
      if (counts.get(row.id) !== row.bought) { row.unlocked = false; row.bought = undefined; }
      rows.push(row);
    }
    return { ready: current(binding) && shop.IsDataReady === true && shop.proxy.cacheStarted !== true,
      rows, currency: SILVER, balance };
  }
  function readSelection(ids, reply) {
    const shop = manager(), proxy = native.proxy(), account = native.account(), day = native.day();
    if (!current(binding)) {
      invalidate();
      if (!account || !day || !proxy?.on || !proxy.off || shop?.proxy !== proxy || !shop.on || !shop.off ||
          typeof shop.SendCcGoodsHaveBuyCountReqV2 !== 'function') return;
      const b = binding = { shop, proxy, account, day, dispose() {
        shop.off('GOODS_HAVE_BUY_COUNT', b, onCount);
        proxy.off('DbsCBuyShopogoodsRep', b, onBuy);
      } };
      function onCount(packet) {
        if (!current(b)) return;
        const { baseid, count } = packet || {};
        if (!Array.isArray(baseid) || !Array.isArray(count) || baseid.length !== count.length) return;
        for (const id of requests.keys()) {
          const index = baseid.indexOf(id);
          if (index < 0) continue;
          const n = count[index];
          if (index === baseid.lastIndexOf(id) && Number.isSafeInteger(n) && n >= 0) counts.set(id, n);
          else counts.delete(id);
        }
      }
      function onBuy(event) {
        const { GoodsBaseID: id, Result: result } = event?.Protocol || {};
        if (!current(b) || !requests.has(id) || !positive(result)) return;
        counts.delete(id);
        requests.delete(id);
        ctx.scope.timeout(() => { if (current(b)) reply(id, result === 1 ? 0 : result); }, 0);
      }
      shop.on('GOODS_HAVE_BUY_COUNT', b, onCount);
      proxy.on('DbsCBuyShopogoodsRep', b, onBuy);
    }
    const state = snapshot();
    if (!state.ready) return;
    const now = Date.now(), missing = [];
    for (const row of state.rows) {
      if (!ids.includes(row.id) || row.bought !== undefined || now < requests.get(row.id)) continue;
      missing.push(row.id);
      requests.set(row.id, now + 30000);
    }
    if (missing.length) read(() => shop.SendCcGoodsHaveBuyCountReqV2(missing));
    return state;
  }
  function buy(attempt, beforeSend) {
    const b = binding;
    if (!current(b)) throw new Error('银两商店已变化');
    const send = purchaseSender(b.proxy);
    const msg = silverBuyMessage(b.shop, attempt);
    const state = snapshot(), row = state.rows.find(r => r.id === attempt.id);
    if (!send || !msg || !state.ready || !current(b) || b.day !== attempt.day ||
        !exchangeEligible(row) || ['price', 'bought', 'limit', 'period', 'interval'].some(k => row[k] !== attempt[k]) ||
        state.balance !== attempt.balance || attempt.count !== Math.min(row.limit - row.bought, Math.floor(state.balance / row.price)))
      throw new Error('银两购买条件已变化');
    beforeSend();
    send(msg);
  }
  return { currency: SILVER, account: native.account, day: native.day, snapshot, invalidate, readSelection, buy };
}
