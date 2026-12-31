import { read } from '../../shared/safe-read.js';
import { GUILD_TOKEN, exchangeEligible } from './exchange.js';
import { purchaseSender } from './native-method.js';

const positive = n => Number.isSafeInteger(n) && n > 0;
const zero = n => n === undefined || n === 0;
const GUILD_PRICE = 100;
const buffKind = id => id === 113001 ? 'Yinliang' : id === 113101 ? 'Exp' : '';
const officer = guild => [1, 2].includes(guild?.MyJobId) &&
  guild.SelfGuildDetailInfo?.guildid === guild.GuildID && guild.SelfGuildDetailInfo2?.guildid === guild.GuildID;

// GuildShopLingPaiView prefers gouyu. Only the two native buff items have
// a separate guild purchase branch even though their base data also lists gold.
export function tokenItemId(data) {
  const id = data?.item_id, goods = data?.goodsinfo;
  if (!positive(id) || goods?.ID !== id || !positive(goods.gouyu) ||
      !['tongqian', 'glory', 'mentor', 'lotteryPrice', 'exchangeCount', 'ConsumeItemCount', 'yuanbaoonly', 'Bless'].every(k => zero(goods[k])) ||
      !zero(goods.pricetype) || ![undefined, 100].includes(goods.discount) ||
      (!buffKind(id) && !zero(goods.yuanbao))) return;
  return id;
}

function tokenRow(native, guild, data, counts) {
  const id = tokenItemId(data);
  if (!id) return;
  const goods = data.goodsinfo, base = native.goods(id);
  if (tokenItemId({ item_id: id, goodsinfo: base }) !== id || base.gouyu !== goods.gouyu ||
      base.guildselltype !== goods.guildselltype || base.shopvisual === 2 || goods.IsInSellTime === false ||
      (base.yuanbao ?? 0) !== (goods.yuanbao ?? 0) || (base.usingType ?? 0) !== (goods.usingType ?? 0)) return;
  const match = /^(8|9|10);([1-9]\d*)$/.exec(goods.guildselltype);
  if (!match || !positive(Number(match[2]))) return;
  const kind = buffKind(id), usingType = Number(goods.usingType ?? 0);
  if (![0, 25].includes(usingType)) return;
  let maxPerBuy = 1;
  if (kind) {
    // Same seven-day per-order ceiling and remaining duration as the native dialog.
    maxPerBuy = 0;
    if (guild['CanBuy' + kind + 'Buff'] === true) {
      for (let n = 1; n <= 7 && guild['Check' + kind + 'BuffUpperLimit'](n) === true; n++) maxPerBuy = n;
    }
  }
  return { id, name: goods.name, price: goods.gouyu, period: Number(match[1]) - 7, limit: Number(match[2]),
    maxPerBuy, usingType, bought: counts && (counts.get(id) ?? 0), owned: false, unlocked: maxPerBuy > 0 && officer(guild) };
}

function guildMessage(b, row, count) {
  const msg = b.shop.GetBuyMsg(row.id, count, 100, GUILD_PRICE, 0);
  const item = msg?.GoodsList?.[0];
  if (msg?.GoodsCount !== 1 || !Array.isArray(msg.GoodsList) || msg.GoodsList.length !== 1 ||
      msg.IsSelfBuy !== true || msg.BuyType !== 1 || msg.UsingType !== 0 || msg.UsingAfterBuy ||
      msg.CouponAGoodsID || msg.CouponBGoodsID || msg.CouponCGoodsID || msg.extraOperate || msg.use_gift_yb ||
      msg.seckillItemId || msg.newSecKill_baseID || msg.PresentNickname || msg.Param || msg.passid ||
      (msg.GuildID && msg.GuildID !== b.guildId) || item?.ItemID !== row.id || item.ItemNum !== count ||
      item.Discount !== 100 || item.PriceYuanBao !== 0 || item.PriceTongQian !== 0 || item.PriceGlory ||
      item.PriceGouYu || item.Bless || item.exchangeGoods || item.exchangeCount || item.ConsumeItemID ||
      item.ConsumeItemCount || item.bsub || item.pricetype) return;
  // Mirror GuildShopExchangeWindow.buyItem on the native request objects.
  item.PriceGouYu = row.price;
  item.pricetype = buffKind(row.id) ? GUILD_PRICE : 0;
  msg.GuildID = b.guildId;
  msg.guildJobId = b.guild.MyJobId;
  msg.Random = msg.constructor.GUILD_BUY_RANDOM;
  msg.UsingType = row.usingType;
  if (positive(msg.Random) && msg.GuildID === b.guildId && msg.UsingType === row.usingType &&
      item.PriceGouYu === row.price && item.PriceYuanBao === 0 && item.PriceTongQian === 0) return msg;
}

export function createGuildAdapter(ctx, native) {
  let binding, loads = 0, nextLoad = 0;
  const account = () => {
    const owner = native.account(), self = owner && native.self();
    return owner && self && String(self.ClientId) === owner && positive(self.GuildID) ? owner + ':guild:' + self.GuildID : '';
  };
  function invalidate() {
    binding?.dispose();
    binding = undefined;
  }
  ctx.scope.add(invalidate);
  function current(b) {
    return !!b && b === binding && !ctx.scope.signal.aborted && account() === b.owner && native.day() === b.day &&
      native.manager('GuildManager') === b.guild && b.guild.GuildID === b.guildId &&
      native.manager('GameShopManager') === b.shop && native.proxy() === b.proxy &&
      b.shop.proxy === b.proxy && b.guild.proxy === b.proxy && !b.proxy.cacheStarted;
  }
  function snapshot() {
    const guild = native.manager('GuildManager'), shop = native.manager('GameShopManager');
    const items = shop?.IsDataReady && read(() => shop.GuildLingpaiItems);
    const rows = [], seen = new Set(), b = binding;
    if (!guild || !Array.isArray(items) || items.length > 1024) return { ready: false, rows };
    if (native.config && !native.config('sys_gs_dbs_fs_goodsbaseinfo.sgs')) {
      if (account() && loads < 3 && Date.now() >= nextLoad && !ctx.scope.signal.aborted) {
        loads++;
        nextLoad = Date.now() + 15000;
        Promise.resolve(read(() => ctx.game.loadConfigData('sys_gs_dbs_fs_goodsbaseinfo', { signal: ctx.scope.signal }))).catch(() => {});
      }
      return { ready: false, rows };
    }
    const counts = current(b) && b.list === guild.GuildLingPaiLimitInfo ? b.counts : undefined;
    for (const item of items) {
      const row = read(() => tokenRow(native, guild, item, counts));
      if (!row) continue;
      if (seen.has(row.id)) return { ready: false, rows: [] };
      seen.add(row.id);
      rows.push(row);
    }
    return { ready: !!counts && officer(guild), currency: GUILD_TOKEN, balance: guild.GuildLingPai, rows, officer: officer(guild) };
  }
  function readSelection(ids, reply) {
    if (!current(binding)) {
      invalidate();
      const owner = account(), day = native.day(), proxy = native.proxy(), guild = native.manager('GuildManager');
      const shop = native.manager('GameShopManager'), guildId = native.self()?.GuildID;
      if (!owner || !day || !proxy?.on || !proxy.off || proxy.cacheStarted || guild?.proxy !== proxy ||
          shop?.proxy !== proxy || guild.GuildID !== guildId || !guild.on || !guild.off ||
          !guild.SendGuildShopLimitInfo || !guild.SaveSendLingPaiShopInfo || !officer(guild)) return;
      const b = binding = { owner, day, proxy, guild, guildId, shop, ids, nextQuery: 0, queries: 0, dispose() {
        guild.off('GUILD_LINGPAI_LIMIT_LIST', b, onLimits);
        proxy.off('DbsCBuyShopogoodsRep', b, onBuy);
      } };
      function onLimits() {
        if (!current(b)) return;
        b.counts = undefined;
        const list = guild.GuildLingPaiLimitInfo;
        if (!Array.isArray(list) || list.length > 1024) return;
        // The native reply is a sparse list. Only after a fresh full list
        // does a missing baseid mean zero purchases.
        const counts = new Map();
        for (const entry of list) {
          if (!positive(entry?.baseid) || counts.has(entry.baseid) || !Number.isSafeInteger(entry.ctn) || entry.ctn < 0) return;
          counts.set(entry.baseid, entry.ctn);
        }
        b.list = list;
        b.counts = counts;
        b.queries = 0;
      }
      function onBuy(event) {
        const { GoodsBaseID: id, Result: result } = event?.Protocol || {};
        if (!current(b) || !positive(result) || !b.ids.includes(id)) return;
        b.counts = undefined;
        b.nextQuery = 0;
        ctx.scope.timeout(() => { if (current(b)) reply(id, result === 1 ? 0 : result); }, 0);
      }
      guild.on('GUILD_LINGPAI_LIMIT_LIST', b, onLimits);
      proxy.on('DbsCBuyShopogoodsRep', b, onBuy);
    }
    const b = binding;
    b.ids = ids;
    if (!officer(b.guild)) { invalidate(); return; }
    if ((!b.counts || b.list !== b.guild.GuildLingPaiLimitInfo) && b.queries < 3 && Date.now() >= b.nextQuery) {
      b.queries++;
      b.nextQuery = Date.now() + 30000;
      read(() => b.guild.SendGuildShopLimitInfo());
    }
    return snapshot();
  }
  function buy(attempt, beforeSend) {
    const b = binding;
    if (!current(b)) throw new Error('公会已变化');
    const send = purchaseSender(b.proxy), msg = guildMessage(b, attempt, attempt.count);
    const state = snapshot(), row = state.rows.find(r => r.id === attempt.id);
    if (!send || !msg || !state.ready || !current(b) || attempt.day !== b.day || !exchangeEligible(row) ||
        ['price', 'bought', 'period', 'limit', 'usingType'].some(k => row[k] !== attempt[k]) ||
        state.balance !== attempt.balance || msg.guildJobId !== b.guild.MyJobId ||
        attempt.count !== Math.min(row.maxPerBuy, row.limit - row.bought, Math.floor(state.balance / row.price)))
      throw new Error('令牌兑换条件已变化');
    beforeSend();
    if (!current(b) || !officer(b.guild) || msg.guildJobId !== b.guild.MyJobId ||
        msg.GoodsList[0].PriceYuanBao !== 0 || msg.GoodsList[0].PriceGouYu !== row.price)
      throw new Error('令牌订单已变化');
    b.counts = undefined;
    b.nextQuery = Date.now() + 30000;
    b.guild.SaveSendLingPaiShopInfo(row.id, attempt.count, attempt.count * row.price);
    send(msg);
  }
  return { currency: GUILD_TOKEN, account, day: native.day, snapshot, readSelection, buy, invalidate };
}
