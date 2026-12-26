import { read } from '../../shared/safe-read.js';
import { treeEventReward } from './exclusions.js';
import { prayerTierClaimed } from './free-welfare.js';
import { purchaseReplies, purchaseSender } from './native-method.js';

// Native welfare APIs, audited against the shipped client. No Xiaochao runtime.
const list = value => Array.isArray(value) ? value.slice(0, 4096) : [];
const positive = value => Number.isSafeInteger(Number(value)) && Number(value) > 0;
const valid = adapter => !adapter.signal?.aborted && (!adapter.valid || adapter.valid());
const TREE_YUANBAO_ID = 100016;

function cardPeriodStart(cards, id) {
  const seconds = read(() => cards.getSec(cards.GetCardStateById(id)?.start_time));
  return Number.isSafeInteger(seconds) && seconds > 0 ? seconds : 0;
}

// The old weekly and monthly views look up a gift by (day, type). The
// monthly view also displays FirstReward from card_content for ordinary days.
function cardRewards(adapter, type, day, cumulative) {
  const root = read(() => adapter.config('ff_dbs_pay_gift.sgs').root);
  const gift = list(root?.card_gift?.gift_content).find(row => Number(row?.ID) === day && Number(row?.type) === type);
  const items = [gift?.reward_n, gift?.reward_spe].filter(Boolean);
  if (!items.length) return null;
  if (type !== 2 && !cumulative) {
    const card = list(root?.card?.card_content).find(row => Number(row?.type) === type);
    if (card?.reward_m) items.push(card.reward_m.split(';')[0]);
  }
  return items.every(item => typeof item === 'string' && item.trim()) ? items : null;
}

function drumConsumed(guild, id, before) {
  if (!guild || !positive(id) || Number(guild.GuildID) !== id || !positive(before) || before > 20) return false;
  const left = guild.LeftFreeDrumTimes;
  if (!Number.isSafeInteger(left) || left < 0 || left >= before) return false;
  // The native getter also returns zero when the guild data is missing.
  const info = guild.SelfGuildDetailInfo2 ?? guild.selfGuildInfo2;
  if (info) return Number(info.guildid) === id && positive(info.donateTimes1);
  return !('SelfGuildDetailInfo2' in guild || 'selfGuildInfo2' in guild) &&
    Object.getOwnPropertyDescriptor(guild, 'LeftFreeDrumTimes')?.value === left;
}

export function confirmedWelfareAttempt(adapter, key) {
  if (!key.startsWith('welfare:')) return false;
  return read(() => {
    const drum = /^welfare:drum:(\d+):(\d+)$/.exec(key);
    if (drum) return drumConsumed(adapter.manager('GuildManager'), Number(drum[1]), Number(drum[2]));
    const tier = /^welfare:bless-tier:(\d+):(\d+)$/.exec(key);
    if (tier) return prayerTierClaimed(adapter.manager('NewBlessManager'), Number(tier[1]), Number(tier[2]));
    const card = /^welfare:card:([123]):(\d+)$/.exec(key);
    if (card) return adapter.manager('WelfareManger').GetCardDataByType(Number(card[1])).HasGetAward(Number(card[2]));
    const current = /^welfare:new-card:(\d+):(\d+)$/.exec(key);
    if (!current || !positive(current[2])) return false;
    const manager = adapter.manager('NewPrivilegeCardManager'), id = Number(current[1]);
    return cardPeriodStart(manager, id) === Number(current[2]) && manager.IsClaimedToday(id);
  }) === true;
}

export const managerSpecs = {
  WelfareManger: { events: ['ClientLotteryRep', 'decodeClientChopTreeInfoRep', 'ClientPrivilegeDataRep', 190001, 29230, 170250], guard: value => typeof value.ReqJbpInfo === 'function' },
  NewPrivilegeCardManager: { events: ['decodeServerNewPrivilegeCardDataResp', 'decodeServerNewPrivilegeCardDailyRewardResp', 160119, 160121, 160122], guard: value => typeof value.IsCardActive === 'function' && typeof value.SendNewPrivilegeCardDailyRewardReq === 'function' },
  GuildManager: { events: ['ClientGuildInfoRep', 'ClientGuildMyGuildRep', 'ClientGuildDonateRep', 'ClientUserGuildInfoRep', 22513, 22517, 22529, 22553], guard: value => typeof value.SendGuildDonate === 'function' },
  GameGoodsManager: { events: ['DbsCcMovegoodsRep'], guard: value => typeof value.GetGoodsNumByBaseID === 'function' },
  GameShopManager: { events: ['CcGoodsPriceRep'], guard: value => typeof value.GetBuyMsg === 'function' },
  BlessManager: { events: ['ClientQifuRankRep'], guard: value => 'FreeBlessItemEnough' in value },
};

// Read-only refreshes are bounded and remove listeners on completion/abort.
function refresh(adapter, manager, method, event) {
  if (!manager || typeof manager[method] !== 'function' || !valid(adapter)) return Promise.resolve(false);
  return new Promise(resolve => {
    const caller = {}; let timer, finished = false;
    const finish = updated => {
      if (finished) return;
      finished = true; clearTimeout(timer);
      read(() => manager.off(event, caller, onUpdate));
      adapter.signal?.removeEventListener('abort', onTimeout); resolve(updated);
    };
    const onUpdate = () => finish(valid(adapter));
    const onTimeout = () => finish(false);
    if (typeof manager.on !== 'function' || typeof manager.off !== 'function') return resolve(false);
    manager.on(event, caller, onUpdate);
    adapter.signal?.addEventListener('abort', onTimeout, { once: true });
    timer = setTimeout(onTimeout, 1600);
    if (!valid(adapter)) return onTimeout();
    try { manager[method](); } catch { onTimeout(); }
  });
}

function treeAwards(adapter) {
  return list(read(() => adapter.config('ff_jubaopen.sgs').root.award));
}

function treeItemCount(goods, id) {
  const total = Number(read(() => goods?.GetGoodsNumByBaseID?.(id)));
  if (Number.isSafeInteger(total) && total > 0) return total;
  const stack = read(() => goods?.GetGoodsByBaseID?.(id));
  const count = Number(stack?.Count ?? (stack ? 1 : NaN));
  if (Number.isSafeInteger(count) && count >= 0) return count;
  return total === 0 || stack === null ? 0 : undefined;
}

function treeRewards(tree) {
  const preview = tree?.PeachList;
  const item = value => ({ ItemID: value?.goodId, ItemNum: value?.goodCnt });
  const base = Array.isArray(preview) ? list(preview).flatMap(peach => list(peach?.info)).map(item)
    : preview == null && tree?.Status === 1 ? [{ ItemID: TREE_YUANBAO_ID }] : null;
  // PeachList can be omitted when reopening a pending tree. Encounter items
  // still travel in the same claim and must be checked with the base rewards.
  return base && [...base, ...list(tree.EventRewards).map(value => Object.defineProperty(item(value), treeEventReward, { value: true }))];
}

export async function prepareWelfare(adapter, selected) {
  if (!selected.welfare || !valid(adapter)) return false;
  const welfare = adapter.manager('WelfareManger'), cards = adapter.manager('NewPrivilegeCardManager');
  const files = [];
  if (welfare) files.push('ff_jubaopen.sgs', 'sys_gs_dbs_fs_goodsbaseinfo.sgs');
  if (welfare || cards) files.push('ff_dbs_pay_gift.sgs');
  await Promise.allSettled(files.map(file => valid(adapter) ? adapter.loadConfig?.(file) : null));
  if (!valid(adapter)) return false;
  const [treeRefresh] = await Promise.allSettled([
    refresh(adapter, welfare, 'ReqJbpInfo', 'UPDATE_JBP_USER_INFO'),
    refresh(adapter, welfare, 'SendClientPrivilegeDataReq', 'UPDATE_PRIVILEGE_CARD_DATA'),
    refresh(adapter, welfare, 'PrivilegeCardDaliyRewardInfoReq', 'PRIVILEGE_DAILY_REWARD_UPDATE'),
    refresh(adapter, cards, 'SendNewPrivilegeCardDataReq', 'UPDATE_NEW_PRIVILEGE_CARD_DATA'),
  ]);
  return treeRefresh.value === true && valid(adapter) && adapter.manager('WelfareManger') === welfare;
}

function rawGoods(adapter, id) {
  const root = read(() => adapter.config('sys_gs_dbs_fs_goodsbaseinfo.sgs').root);
  const abbreviations = list(root?.abbreviation?.field);
  const field = (row, name) => row?.[name] ?? row?.[abbreviations.find(item => item.Long === name)?.Short];
  const allGoods = root?.goodslist?.goods;
  const row = (Array.isArray(allGoods) ? allGoods.slice(0, 200000) : []).find(item => Number(field(item, 'ID')) === id);
  return row && { ID: Number(field(row, 'ID')), yuanbao: field(row, 'yuanbao'), tongqian: field(row, 'tongqian') };
}
function treeBuyMessage(shop, id, price = 0) {
  // Native GetBuyMsg accepts an explicit price. Never use BuySingleItem/U,
  // which silently reads its own runtime price, or BuyBless, which spends Bless.
  const msg = shop.GetBuyMsg(id, 1, 100, 2, price);
  const goods = msg?.GoodsList;
  if (msg?.GoodsCount !== 1 || msg.BuyType !== 1 || !Array.isArray(goods) || goods.length !== 1) return null;
  const item = goods[0];
  if (Number(item.ItemID) !== id || item.ItemNum !== 1 || item.PriceYuanBao !== price || item.PriceTongQian !== 0 || item.Discount !== 100) return null;
  if (msg.UsingType !== 0 || msg.IsSelfBuy !== true || msg.CouponAGoodsID || msg.CouponBGoodsID || msg.CouponCGoodsID || msg.GuildID || msg.extraOperate || msg.UsingAfterBuy || item.PriceGlory || item.PriceGouYu || item.Bless || item.exchangeGoods || item.exchangeCount || item.bsub || item.pricetype) return null;
  return msg;
}

export function planWelfare(adapter, selected) {
  const actions = [], notes = [];
  if (!selected.welfare) return { actions, notes };
  const add = (key, label, manager, eligible, done, send, confirmations = [], metadata = {}) => {
    let sent = false;
    actions.push({ key: `welfare:${key}`, category: 'welfare', label, manager, eligible, ...metadata,
      unconfirmedText: key.startsWith('tree:') ? '等待游戏刷新发财树状态，本轮暂停。' : undefined,
      done: () => sent && Boolean(read(done)),
      confirmations: confirmations.map(rule => ({ ...rule, accept: (...args) => sent && rule.accept(...args) })),
      rejections: metadata.rejections?.map(rule => ({ ...rule, accept: (...args) => sent && rule.accept(...args) })),
      send: () => { if (!valid(adapter) || !read(eligible)) return false; sent = true; return send(); },
    });
  };
  const welfare = adapter.manager('WelfareManger'), guild = adapter.manager('GuildManager');
  const cards = adapter.manager('NewPrivilegeCardManager');
  if (!welfare && !guild && !cards) notes.push('福利管理器尚未就绪');
  if (guild) {
    const remaining = Number(read(() => guild.LeftFreeDrumTimes)), guildId = read(() => guild.GuildID);
    const sameGuild = () => valid(adapter) && adapter.manager('GuildManager') === guild && guild.GuildID === guildId;
    const canDrum = () => sameGuild() && guild.CanDrum === true && Number(guild.LeftFreeDrumTimes) === remaining;
    if (guildId && positive(remaining) && remaining <= 20 && canDrum()) add(`drum:${guildId}:${remaining}`, '公会免费敲鼓', guild, canDrum,
      () => sameGuild() && drumConsumed(guild, Number(guildId), remaining),
      () => guild.SendGuildDonate(), [], {
        // The free donate endpoint awards guild money/honor, not item bundles.
        rewards: [],
      });
  }
  if (welfare) {
    const tree = () => welfare.JbpUserData;
    const current = read(tree), count = Number(current?.Count), level = Number(current?.Level);
    const awards = treeAwards(adapter), award = awards.find(row => Number(row.grade) === level), itemId = Number(award?.buyItem);
    const goods = adapter.manager('GameGoodsManager'), bless = adapter.manager('BlessManager'), shop = adapter.manager('GameShopManager');
    const nativeTool = () => {
      const id = Number(read(() => welfare.GetKanShuPropID()));
      return Number.isSafeInteger(id) && id >= 0 ? id : undefined;
    };
    const itemCount = id => {
      const stock = treeItemCount(goods, id);
      if (stock > 0) return stock;
      const nativeId = nativeTool();
      return nativeId === id ? 1 : nativeId === 0 ? 0 : stock;
    };
    const ownedTool = () => {
      if (positive(itemId) && treeItemCount(goods, itemId) > 0) return itemId;
      return nativeTool() || awards.map(row => Number(row.buyItem)).find(id => positive(id) && treeItemCount(goods, id) > 0);
    };
    const sameManager = () => valid(adapter) && adapter.manager('WelfareManger') === welfare;
    const sameBag = () => adapter.manager('GameGoodsManager') === goods;
    const sameTree = status => sameManager() && tree()?.Status === status && Number(tree()?.Count) === count && Number(tree()?.Level) === level;
    const refreshTree = () => {
      if (sameManager()) welfare.ReqJbpInfo();
    };
    const unlocked = () => adapter.manager('BlessManager') === bless && bless?.FreeBlessItemEnough === true;
    // Require both the original selection and the current account's permission.
    // The latter can change after planning, even while building a shop message.
    const allowPrice = cost => cost === 0 || (cost > 0 && selected.treePaid === true &&
      (!adapter.treePaidEnabled || adapter.treePaidEnabled() === true));
    const price = () => {
      if (!positive(itemId) || !unlocked()) return null;
      const row = rawGoods(adapter, itemId);
      const configured = treeAwards(adapter).find(row => Number(row.grade) === level);
      if (!/^\d+$/.test(String(row?.yuanbao)) || !/^0+$/.test(String(row?.tongqian)) ||
          !/^\d+$/.test(String(configured?.needMoney)) || Number(configured.buyItem) !== itemId) return null;
      const value = Number(row.yuanbao);
      return Number.isSafeInteger(value) && value >= 0 && value <= 200 && value === Number(configured.needMoney) &&
        (value === 0 || Number(read(() => adapter.self?.().TotalYuanBao)) >= value) ? value : null;
    };
    const failure = (event, field) => {
      const packet = event?.Protocol?.Data?.ProtoObj;
      return Number.isInteger(packet?.[field]) && packet[field] > 0;
    };
    const reject = (event, field) => adapter.proxy?.() ? [{ manager: adapter.proxy(), event, accept: message => failure(message, field) }] : [];
    const rewards = () => treeRewards(tree());
    if (!current) notes.push('砍树信息尚未返回');
    else if (Number.isSafeInteger(count) && count >= 0 && positive(level) && [0, 1].includes(current.Status)) {
      const tool = ownedTool();
      const cost = tool ? null : price();
      if (!unlocked()) notes.push('发财树已跳过：需首充解锁');
      else if (!tool && cost === null) notes.push('发财树已跳过：余额不足或道具价格未确认');
      else if (!tool && !allowPrice(cost)) notes.push('发财树已跳过：缺少砍树道具，未允许元宝购买');
      else if (current.Status === 0 && typeof welfare.ReqJbpTreeUsing === 'function') {
        add('tree:start', '砍发财树', welfare, () => sameTree(0) && unlocked() && (ownedTool() || allowPrice(price())),
          () => sameManager() && (tree()?.Status === 1 || tree()?.Status === 2 || Number(tree()?.Count) > count),
          () => welfare.ReqJbpTreeUsing(), [], { rewards: [], refreshClaimState: refreshTree, rejections: reject('decodeClientChopTreeUsingRep', 'err') });
      } else if (current.Status === 1 && tool && typeof welfare.ReqJbpAwd === 'function') {
        let before, refreshed = false, redUpdated = false;
        const refreshOnce = () => {
          if (refreshed) return;
          refreshed = true;
          refreshTree();
        };
        add('tree:claim', '领取发财树奖励', welfare, () => sameTree(1) && sameBag() && unlocked() && itemCount(tool) >= 1,
          () => {
            if (!sameManager() || !sameBag() || !(itemCount(tool) < before)) return false;
            const status = tree()?.Status;
            const completed = status === 0 || status === 2 || (status === 1 && Number(tree()?.Count) > count);
            if (completed && !redUpdated) {
              redUpdated = true;
              // Match the native daily-visit bookkeeping after consumption.
              read(refreshOnce);
              if (sameManager()) read(() => welfare.SaveKanShuPhpData());
              if (sameManager()) read(() => welfare.event('KANSHU_DALIY_TIME_UPDATE'));
            }
            return completed && sameManager();
          },
          () => { before = itemCount(tool); return welfare.ReqJbpAwd(tool); },
          [{ event: 'KANSHU_GET_AWARD', accept: () => {
            refreshOnce();
            return false; // Anonymous success alone does not confirm this claim.
          } }], { refreshClaimState: refreshOnce, rejections: reject('decodeClientChopTreeRewardRep', 'error'), rewards });
      } else if (current.Status === 1 && !tool) {
        const transport = shop?.proxy;
        if (typeof shop?.GetBuyMsg === 'function' && purchaseSender(transport)) {
          const sameShop = () => valid(adapter) && adapter.manager('GameShopManager') === shop && shop.proxy === transport;
          const eligible = () => sameShop() && transport.cacheStarted !== true && sameTree(1) && sameBag() &&
            goods?.SelfBagFinished !== false && treeItemCount(goods, itemId) === 0 && !ownedTool() && price() === cost && allowPrice(cost);
          const receiver = typeof transport.on === 'function' && typeof transport.off === 'function' ? transport : adapter.proxy?.();
          const replies = purchaseReplies(shop, receiver, itemId, sameShop);
          add('tree:item', cost ? `获取砍树道具（${cost}元宝）` : '兑换免费砍树道具', shop,
            eligible, () => sameTree(1) && sameBag() && Boolean(ownedTool()),
            () => {
              const msg = read(() => treeBuyMessage(shop, itemId, cost));
              const send = msg && eligible() && purchaseSender(transport);
              if (!send) return false;
              send(msg);
            }, replies.confirmations, { rewards, skipUnsent: true, waitForStateAfterReply: true, rejections: replies.rejections,
              stateConfirmedText: '背包中的砍树道具已可使用' });
        } else notes.push('发财树道具商店未就绪，稍后再检查');
      }
    }
    for (const type of [1, 2, 3]) {
      const card = () => read(() => welfare.GetCardDataByType(type));
      const value = card();
      const rewards = [];
      const day = Number(value?.rewardDays), days = Number(value?.days);
      if (value?.bActive && value.bReward && positive(day)) rewards.push({ day, test: current => current.bReward && Number(current.rewardDays) === day });
      if (type !== 2 && value?.bActive && positive(days)) list(read(() => value.AddAwardsCanAwardList())).slice(0, 4).forEach((available, index) => {
        if (available === true) rewards.push({ day: days + index + 1, cumulative: true, test: current => Number(current.days) === days && current.AddAwardsCanAwardList()?.[index] === true });
      });
      const proxy = welfare.proxy || adapter.proxy?.();
      for (const reward of rewards) {
        if (typeof welfare.SendClientPrivilegeRewardReq !== 'function') break;
        const eligible = () => {
          const current = card();
          return sameManager() && current?.bActive && current.HasGetAward?.(reward.day) !== true && reward.test(current);
        };
        if (!read(eligible)) continue;
        const matches = packet => sameManager() && Number(packet?.Protocol?.type) === type && Number(packet.Protocol.rewardId) === reward.day;
        const replies = ['ClientPrivilegeRewardRep', 29232];
        add(`card:${type}:${reward.day}`, `${type === 2 ? '周' : '月'}卡奖励 ${reward.day}`, welfare, eligible,
          () => sameManager() && card()?.HasGetAward?.(reward.day) === true,
          () => welfare.SendClientPrivilegeRewardReq(reward.day, type),
          replies.map(event => ({ manager: proxy, event, accept: packet => matches(packet) && packet.Protocol.code === 0 })),
          { rewards: () => cardRewards(adapter, type, reward.day, reward.cumulative),
            rejections: replies.map(event => ({ manager: proxy, event, accept: packet => matches(packet) && positive(packet.Protocol.code) })) });
      }
      // Silver has one weekly and one monthly endpoint. The two monthly
      // subscriptions share the type-3 silver entry.
      if (type === 1) continue;
      let refreshedSilver = false;
      const refreshSilver = () => {
        if (refreshedSilver || !sameManager()) return;
        refreshedSilver = true;
        welfare.PrivilegeCardDaliyRewardInfoReq?.();
      };
      if (read(() => welfare.CanShowPrivilegeDaliyReward(type)) === true && typeof welfare.PrivilegeCardDaliyRewardReq === 'function') add(`silver:${type}`, `${type === 2 ? '周' : '月'}卡每日银两`, welfare,
        () => sameManager() && welfare.CanShowPrivilegeDaliyReward(type) === true,
        () => sameManager() && welfare.CanShowPrivilegeDaliyReward(type) === false,
        () => welfare.PrivilegeCardDaliyRewardReq(type), ['decodeClientGetWeekAndMonthSilverResp', 170247].map(event => ({ manager: proxy, event, accept: packet => {
          const response = packet?.Protocol?.Data?.ProtoObj;
          if (response && !response.result) refreshSilver();
          return false; // Response has no card type: require the specific card's state.
        } })), { rewards: [{ ItemID: 100011, ItemName: '银两' }], refreshClaimState: refreshSilver });
    }
  }
  if (cards) {
    const config = list(read(() => adapter.config('ff_dbs_pay_gift.sgs').root.new_card.new_card_content));
    if (!config.length) notes.push('新权益卡配置尚未就绪');
    for (const row of config.slice(0, 128)) {
      const id = Number(row?.ID), type = Number(row?.type);
      if (!positive(id) || ![1, 2, 3].includes(type) || Number(row.open) !== 1 || !row.reward_e) continue;
      const current = () => list(read(() => adapter.config('ff_dbs_pay_gift.sgs').root.new_card.new_card_content)).find(value => Number(value?.ID) === id && Number(value.type) === type);
      const start = cardPeriodStart(cards, id);
      const samePeriod = () => valid(adapter) && adapter.manager('NewPrivilegeCardManager') === cards && cardPeriodStart(cards, id) === start;
      const eligible = () => samePeriod() && Number(current()?.open) === 1 && !!current()?.reward_e && cards.IsCardActive(id) === true && cards.IsClaimedToday(id) === false;
      const proxy = cards.proxy || adapter.proxy?.();
      const reply = packet => packet?.Protocol?.Data?.ProtoObj;
      const matches = packet => samePeriod() && Number(reply(packet)?.card_id) === id;
      const events = ['decodeServerNewPrivilegeCardDailyRewardResp', 160121];
      // An extension can move the expiry without starting another term.
      const key = start ? `new-card:${id}:${start}` : `new-card:${id}`;
      if (read(eligible)) add(key, `${type === 3 ? '祈福卡' : type === 2 ? '新周卡' : '新月卡'}每日奖励`, cards, eligible,
        () => samePeriod() && cards.IsClaimedToday(id) === true, () => cards.SendNewPrivilegeCardDailyRewardReq(id),
        [{ event: 'UPDATE_NEW_PRIVILEGE_CARD_DAILY_REWARD', accept: value => samePeriod() && Number(Array.isArray(value) ? value[0] : value) === id },
          ...events.map(event => ({ manager: proxy, event, accept: packet => matches(packet) && reply(packet).result === 1 }))],
        { rewards: () => current()?.reward_e,
          rejections: events.map(event => ({ manager: proxy, event,
            accept: packet => matches(packet) && Number.isInteger(reply(packet)?.result) && reply(packet).result !== 1,
            text: packet => `新权益卡领取失败（游戏错误码 ${reply(packet).result}）` })) });
    }
  }
  return { actions, notes: notes.map(text => ({ category: 'welfare', text })) };
}
