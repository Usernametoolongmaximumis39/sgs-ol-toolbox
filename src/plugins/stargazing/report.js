import { findNativeListenerOwner } from '../../shared/native-manager.js';
import { read } from '../../shared/safe-read.js';

const list = x => Array.isArray(x) ? x : x ? [x] : [];
const split = x => String(x ?? '').split(';').filter(Boolean);
const clean = x => String(x ?? '').replace(/<br\s*\/?>|####/gi, ' ').replace(/<[^>]*>|&nbsp;/g, '').replace(/\s+/g, ' ').trim();
const positive = x => Number.isSafeInteger(+x) && +x > 0 ? +x : 0;
export const beijing = ms => new Date(ms + 8 * 3600000).toISOString().slice(0, 19);

function stamp(raw) {
  const match = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d))?$/.exec(raw);
  if (!match) return NaN;
  const [, y, m, d, h = '00', i = '00', s = '00'] = match;
  const text = y + '-' + m + '-' + d + 'T' + h + ':' + i + ':' + s;
  const ms = Date.parse(text + '+08:00');
  return Number.isFinite(ms) && beijing(ms) === text ? ms : NaN;
}

export function schedule(raw, now) {
  const range = /^(?:2;)?(\d{8}(?:T\d{6})?)[,; ](\d{8}(?:T\d{6})?)$/.exec(String(raw ?? '').trim());
  if (!range) return;
  const start = stamp(range[1]), end = stamp(range[2]);
  if (!(start > now && end >= start) || range[1] >= '20980101') return;
  return { start, end: /^(?:20301231|20351231|209[89])/.test(range[2]) ? null : end };
}

export const tables = {
  sys_gs_dbs_fs_goodsbaseinfo: '道具', sys_h5_shop: '道具说明', ff_exchange_new: '兑换',
  sys_h5_task: '活动', sys_h5_quest: '活动任务', gn_dbs_quest: '限时任务',
  cha_gs_dbs_fs_skininfo: '皮肤', sys_ss_gamelabel_config: '玩法', character: '武将',
  ff_chess: '绘卷', ff_treasure_new: '翻翻乐', ff_tiangong: '祈愿台',
  sys_h5_dbs_clientserverpub: '夺宝档期', sys_server_item_drops_templete_config: '夺宝奖励',
  ff_dbs_lottery_new: '占星秘宝', sys_treasure_chest: '限时宝箱',
};

export async function readSchedule(game, signal) {
  const data = {}, missing = [];
  let upgrade = false;
  await Promise.all(Object.entries(tables).map(async ([name, label]) => {
    try {
      const value = await game.loadConfigData(name, { signal });
      if (!value) throw new Error('未取得配置');
      data[name] = value;
    } catch (error) {
      if (signal.aborted || name === 'sys_gs_dbs_fs_goodsbaseinfo') throw error;
      if (error.message?.startsWith('尚未声明的配置表') && ['sys_h5_dbs_clientserverpub',
        'sys_server_item_drops_templete_config', 'ff_dbs_lottery_new', 'sys_treasure_chest'].includes(name)) {
        upgrade = true;
        return;
      }
      missing.push(label + '（' + error.message + '）');
    }
  }));
  if (signal.aborted) throw new Error('已取消');
  const proxy = read(() => game.getServerProxy());
  const events = Object.keys(read(() => proxy._events) || {});
  const treasure = findNativeListenerOwner(proxy, events.filter(k => /xunbaoge/i.test(k)),
    m => typeof m?.GetActIds === 'function' && typeof m.GetActCfgById === 'function');
  const prayer = findNativeListenerOwner(proxy, events.filter(k => /secret.*info/i.test(k)),
    m => typeof m?.GetNowAwardDropInfo === 'function');
  const prizes = [];
  return { rows: project(data, Date.now(), { treasure, prayer, prizes }), missing, prizes, upgrade };
}

function catalogue(data) {
  const root = data.sys_gs_dbs_fs_goodsbaseinfo?.root;
  const keys = new Map(list(root?.abbreviation?.field).map(x => [x.Long, x.Short]));
  const items = new Map(), offers = [], fragments = new Map();
  for (const row of list(root?.goodslist?.goods)) {
    const get = key => row[keys.get(key)] ?? row[key];
    const id = positive(get('ID')), type = +get('TypeID'), pic = positive(get('PicID'));
    const name = clean(get('name'));
    if (!id || !name) continue;
    if (positive(get('fragment'))) fragments.set(id, +get('fragment'));
    const hero = type === 25 ? pic * 100 : type === 36 ? pic : type === 124 ? positive(get('usedeffect')) : 0;
    items.set(id, { id, name, pic, hero, kind: ({ 25: '武将', 36: '皮肤', 37: '表情', 124: '动态水晶' })[type] || '' });
    if (get('SellTime')) offers.push({ id, get });
  }
  if (!items.size) throw new Error('游戏道具配置尚未就绪，请进入大厅后重试');
  const tips = new Map(list(data.sys_h5_shop?.root?.itemtips).map(t => [+t.a, clean(t.e)]));
  const item = (id, count) => {
    if (!positive(id) || (count != null && !positive(count))) return;
    const base = items.get(+id) || { id: +id, name: '道具 #' + id };
    return { ...base, count: positive(count) || 1 };
  };
  const pairs = text => split(text).filter(v => /^\d+,\d+$/.test(v)).map(v => item(...v.split(','))).filter(Boolean);
  function contents(raw) {
    const parts = split(raw);
    if (!parts.length || parts[0].includes(',')) return pairs(raw);
    // Only mode 1 with full weight is a guaranteed return. Random drops
    // and alternate outcomes must never be described as bundle contents.
    if (parts.shift() !== '1') return [];
    return parts.flatMap(part => {
      const match = /^(\d+),(\d+)(?:,10000)?$/.exec(part);
      return match ? [item(match[1], match[2])].filter(Boolean) : [];
    });
  }
  return { offers, tips, item, pairs, contents, fragments };
}

export const describe = x => x.name + (x.kind === '动态水晶' ? '（动态水晶）' : '') + (x.count > 1 ? ' ×' + x.count : '');
export const rewardsOf = row => row.group === '寻宝阁' ? row.items : [...row.items, ...row.contents || []];

// Use the character / skin catalogue dates, never a returning exchange's SellTime.
// A Friday release can first be offered in Saturday's midnight rotation.
function markLaunches(rows, characters, skins) {
  const dates = new Map();
  function remember(kind, hero, time) {
    if (!hero || !time) return;
    const key = kind + hero;
    if (time > 0 && time < (dates.get(key) ?? Infinity)) dates.set(key, time);
  }
  for (const c of characters) remember('武将', positive(c.a) * 100, stamp(c.q));
  for (const skin of skins) {
    const id = positive(skin.skinID);
    remember('皮肤', id, schedule(skin.SellTime, 0)?.start);
    remember('动态水晶', id, stamp(/^2;(\d{8}T\d{6});/.exec(skin.UpdateTime)?.[1]));
  }
  for (const row of rows) {
    const day = beijing(row.start).slice(0, 10);
    for (const item of rewardsOf(row)) {
      const time = dates.get(item.kind + item.hero);
      if (time && (beijing(time).startsWith(day) || (time < row.start && row.start - time <= 86400000))) item.launch = time;
    }
  }
}
const eventIn = text => text?.match(/「活动[·-]([^」]+)」/)?.[1];
const rewardText = row => row.items.map(describe).join(row.choice ? ' / ' : '、');

// Official probability notices checked against ff_tiangong.Drop. A returning
// general can have different companions, so never match by general alone.
const prayerPools = new Map([
  ['20261215_7661_0415', [718, 80]],
  ['20261208_4272_5913', [623, 60]],
  ['20261208_5218_0714', [663, 69]],
  ['20261204_4825_4117', [644, 48]],
]);

// Presentation only. The watcher's expiry timer needs chronological rows.
export function sectionPriority({ group, category }) {
  const order = ['祈福商店', '奇珍商店', '翻翻乐', '寻宝阁', '琳琅绘卷', '祈愿台', '锦盒藏珍', '玉玺兑换', '碎片兑换', '夺宝行动'];
  const index = order.indexOf(group);
  if (index >= 0) return index;
  if (/新品|签到/.test(group)) return -1;
  if (group === '皮肤图鉴') return 16;
  if (group === '商城表情') return 17;
  if (group === '夺宝其他兑换') return 18;
  return ({ 活动: 9, 充消: 10, 任务: 11, 兑换: 12, 商城: 13, 皮肤: 14, 玩法: 15 })[category] ?? 18;
}

export function compareSections(a, b) {
  const priority = sectionPriority(a) - sectionPriority(b);
  if (priority || a.start !== b.start) return priority || a.start - b.start;
  const rank = row => row.category === '任务' ? 1 : row.category === '充消' ? 2 : 0;
  if (rank(a) !== rank(b) || !rank(a)) return rank(a) - rank(b);
  const last = Number.MAX_SAFE_INTEGER;
  return (a.end ?? last) - (b.end ?? last) ||
    (a.sectionOrder ?? last) - (b.sectionOrder ?? last) ||
    (a.tabOrder ?? last) - (b.tabOrder ?? last);
}

export function project(data, now, { treasure, prayer, prizes = [] } = {}) {
  const { offers, tips, item, pairs, contents, fragments } = catalogue(data);
  const rows = new Map();
  function add(period, category, group, fields) {
    if (!period) return;
    const row = { ...period, category, group, items: [], ...fields };
    row.name ||= rewardText(row);
    if (!row.name || /^(?:敬请期待|待定|占位|预留)$/.test(row.name)) return;
    rows.set(JSON.stringify(row), row);
  }
  const tabs = list(data.sys_h5_task?.TaskAll?.TaskNode).filter(t => schedule(t.duration, now));
  const links = new Map(), tasks = new Map();
  for (const [tabOrder, tab] of tabs.entries()) {
    if (!tab.quest_id) continue;
    const parents = tabs.filter(t => tab.type && t.type === tab.type && t.duration === tab.duration && !t.quest_id);
    const event = parents.length === 1 ? clean(parents[0].name) : '';
    for (const [questOrder, id] of split(tab.quest_id).entries()) {
      if (/兑换|商店/.test(tab.name)) links.set(id + '/' + tab.duration, event || clean(tab.name));
      else tasks.set(id + '/' + tab.duration, { group: clean(tab.name), tabOrder, questOrder });
    }
  }
  const linked = new Set();
  for (const shop of list(data.ff_exchange_new?.root?.Common)) {
    const period = schedule(shop.duration, now);
    if (!period) continue;
    const parent = links.get(shop.id + '/' + shop.duration);
    for (const offer of list(shop.goods)) {
      const counts = split(offer.counts);
      const items = split(offer.Id2).map((id, i) => item(id, counts[i])).filter(Boolean);
      if (!items.length) continue;
      const event = parent || eventIn(tips.get(items[0].id));
      const costs = [item(shop.itemid, offer.exchangecount1 ?? 0), item(offer.itemid2, offer.exchangecount2 ?? 0)].filter(Boolean);
      const group = event || (list(shop.goods).length > 1 ? clean(shop.name) : '') || '限时兑换';
      const limit = positive(offer.limitcounts);
      add(period, '兑换', group, { items, costs, event, choice: items.length > 1,
        limit: limit ? '限兑 ' + limit + ' 次' : '' });
      if (parent) linked.add(parent + '/' + shop.duration);
    }
  }
  for (const tab of tabs) {
    const name = clean(tab.name);
    if (tab.quest_id || !name || linked.has(name + '/' + tab.duration) || /^(兑换商店|活动任务|充值福利|消费福利|活跃福利|商城上架)$/.test(name)) continue;
    add(schedule(tab.duration, now), '活动', '活动入口', { name, event: name });
  }
  const heroTabs = new Map();
  function task(id, name, detail, start, end, items, choice, limit) {
    const duration = start + ',' + end;
    const tab = tasks.get(id + '/' + duration);
    const group = tab?.group || '限时任务';
    if (tab && (clean(detail).includes('使用武将【' + group + '】') || clean(name).startsWith('【' + group + '】升'))) {
      if (!heroTabs.has(duration)) heroTabs.set(duration, new Set());
      heroTabs.get(duration).add(tab.tabOrder);
    }
    add(schedule(duration, now), /充[值消]|消费/.test(group + name) ? '充消' : '任务', group,
      { tabOrder: tab?.tabOrder, questOrder: tab?.questOrder,
        name: clean(name), detail: clean(detail), items: items.filter(Boolean), choice, limit });
  }
  for (const t of list(data.sys_h5_quest?.root?.Task)) {
    const max = positive(t.MaxComplete);
    task(t.Id, t.Name, t.Desc, t.ClientTimeStart || t.TimeStart, t.ClientTimeEnd || t.TimeEnd,
      [item(t.Rewards, t.Count), ...pairs(t.ExtraRewards)], +t.SelectRewards > 0,
      max ? (+t.Reset === 1 ? '每日' : '') + '限 ' + max + ' 次' : '');
  }
  for (const t of list(data.gn_dbs_quest?.TaskAll?.Task)) {
    const a = t._attributes, pick = t.Reward?.SelectReward;
    if (!a) continue;
    task(a.id, a.name, a.desc, a.clientTimeStart || a.timeStart, a.clientTimeEnd || a.timeEnd,
      list((pick || t.Reward)?.RewardItem).map(r => item(r._attributes?.itemId, r._attributes?.count)), !!pick, '');
  }

  const roundsByDate = list(data.sys_h5_dbs_clientserverpub?.client?.DuoBao).flatMap(x => list(x.item))
    .map(x => ({ period: schedule(x.BeginTime + ',' + x.EndTime, 0),
      wheel: positive(Math.abs(x.DropId)), shop: positive(Math.abs(x.ExchangeId)) }))
    .filter(x => x.period).sort((a, b) => a.period.start - b.period.start);
  const rotations = roundsByDate.map((x, i) => ({ ...x, prior: roundsByDate[i - 1]?.shop }))
    .filter(x => x.period.start > now);
  const pools = new Map();
  for (const { wheel, shop, prior } of rotations) {
    for (const id of [wheel, shop, prior]) if (id) pools.set(id, new Set());
  }
  if (pools.size) {
    const root = data.sys_server_item_drops_templete_config?.AllDrop;
    for (const template of list(root?.DropTemplete)) for (const group of list(template.DropGroup)) {
      for (const entry of list(group.DropItem)) {
        if (pools.has(+entry.a) && positive(entry.d)) pools.get(+entry.a).add(+entry.d);
      }
    }
  }
  const common = new Set(['夺宝碎片', '夺宝重置券', '皮肤包', '手气卡', '点将卡', '功勋', '菜篮子', '换将卡', '招募令', '欢乐豆']);
  for (const { period, wheel, shop, prior } of rotations) {
    const draws = pools.get(wheel) || new Set(), exchanges = pools.get(shop) || new Set();
    for (const id of new Set([...draws, ...exchanges])) {
      const reward = item(id), price = fragments.get(id);
      const corner = draws.has(id) && !common.has(reward.name);
      const exchange = exchanges.has(id);
      if (!corner && !exchange) continue;
      const costs = exchange && price ? [{ ...item(1142201, price), name: '夺宝碎片' }] : [];
      const other = !corner && pools.get(prior)?.has(id);
      add(period, '活动', other ? '夺宝其他兑换' : '夺宝行动', {
        event: '夺宝行动', items: [reward], costs,
        route: [corner ? '四角预览' : '', exchange && !price ? '碎片兑换 · 数量待确认' : ''].filter(Boolean).join(' · '),
        detail: '根据夺宝掉落和兑换配置预览，实际转盘位置与持有后的替换奖励以游戏为准。',
      });
    }
  }
  for (const sale of list(data.ff_dbs_lottery_new?.root?.ShopGoods)) {
    const period = schedule(String(sale.timeRange).replace(/^1;/, ''), now);
    const reward = item(sale.Id, sale.counts), price = positive(sale.exchangecount);
    if (period && reward && price) add(period, '兑换', '占星秘宝', {
      event: '占星秘宝', items: [reward], costs: [{ name: '星石币', count: price }],
    });
  }
  for (const chest of list(data.sys_treasure_chest?.root?.Common)) {
    const period = schedule(chest.duration, now), box = item(chest.itemid);
    if (!period || !box) continue;
    const group = clean(chest.name) || box.name;
    for (const tier of list(chest.rewards)) {
      const count = positive(tier.counts);
      const options = Object.keys(tier).filter(k => /^goodsid\d+$/.test(k))
        .sort((a, b) => +a.slice(7) - +b.slice(7)).map(k => pairs(tier[k])).filter(x => x.length);
      if (!count || !options.length) continue;
      const choice = +tier.rewardstype === 2 && options.length > 1;
      const detail = options.map(([first, ...rest]) => describe(first) +
        (rest.length ? '（关联奖励：' + rest.map(describe).join('、') + '）' : '')).join(choice ? ' / ' : '、');
      add(period, '活动', group, { event: group, name: '累计开启 ' + count + ' 次', choice,
        items: options.map(x => x[0]), detail: box.name + ' · ' + detail });
    }
  }
  const sales = new Set();
  for (const { id, get } of offers) {
    const period = schedule(get('SellTime'), now);
    if (!period) continue;
    const product = item(id), detail = tips.get(id), event = eventIn(detail);
    const [days, count] = split(get('maxBuyCount')).map(positive);
    const costs = pairs(get('exchange')), price = positive(get('yuanbao'));
    if (!costs.length && +get('shopvisual') > 0 && price && price < 999999) {
      costs.push({ ...item(100016, price), name: +get('yuanbaoonly') ? '通用元宝' : '元宝' });
    }
    const group = event || (/^表情/.test(product.name) ? '商城表情' : '限时上架');
    add(period, product.kind === '皮肤' ? '皮肤' : '商城', group, {
      items: [product], detail, event, costs, contents: contents(get('returngoods')),
      limit: count && days && costs.length ? days + ' 天限购 ' + count + ' 个' : '',
    });
    sales.add(id + '/' + period.start);
  }
  const skins = list(data.cha_gs_dbs_fs_skininfo?.root?.manu?.item);
  for (const skin of skins) {
    const period = schedule(skin.SellTime, now);
    if (!period || sales.has(skin.baseID + '/' + period.start) || !skin.name) continue;
    add(period, '皮肤', '皮肤图鉴', { items: [{ ...item(skin.baseID), name: clean(skin.name), hero: positive(skin.skinID), kind: '皮肤' }] });
  }
  const characters = list(data.character?.GameCharacters?.character);
  const hero = c => ({ name: clean(c.b), hero: positive(c.a) * 100, kind: '武将' });
  const modes = list(data.sys_ss_gamelabel_config?.Root?.LimitModel);
  for (const m of modes) {
    const period = schedule(m.time, now);
    if (!period || !m.desc1) continue;
    const detail = clean(m.tips);
    const roster = detail.match(/^(.+?)限时加盟国战将池/);
    if (modes.some(old => old.modelid === m.modelid && old.desc1 === m.desc1 && old.tips === m.tips &&
        schedule(old.time, 0)?.end === period.start - 1000)) continue;
    const items = roster ? roster[1].split('、').map(name => {
      const matches = characters.filter(c => c.b === name && +c.a < 1000 && !c.ai);
      return matches.length === 1 ? hero(matches[0]) : { name };
    }) : [];
    add(period, '玩法', '限时玩法', { name: roster ? '国战限时将池' : clean(m.desc1), detail, items });
  }
  const floors = new Map();
  for (const level of list(data.ff_chess?.root?.NewChess)) {
    const plan = positive(level.PlanId2);
    if (plan) floors.set(plan, (floors.get(plan) ?? 0) + (positive(level.MaxFloors) || NaN));
  }
  for (const r of list(data.ff_chess?.root?.Common)) {
    const estimate = Math.floor(floors.get(positive(r.PlanID2)) / 2);
    const material = item(split(r.itemid)[0]?.split(',')[0]);
    add(schedule(r.duration2 || r.Duration2, now), '活动', '琳琅绘卷', {
      name: clean(r.name), items: [item(r.GrandPrize)].filter(Boolean),
      limit: estimate && material ? '预估保底 · ' + material.name + ' ×' + estimate : '保底未知',
    });
  }
  for (const r of list(data.ff_treasure_new?.root?.Common)) {
    if (r.background === 'Activity_fanfanle') add(schedule(r.duration2 || r.duration, now), '活动', '翻翻乐',
      { name: '奇珍翻翻乐', items: [item(r.pic)].filter(Boolean) });
  }
  // Keep the latest displayed round separately from unannounced future entries.
  function prize(period, group, name, rewards, detail, extra = {}) {
    const items = [...new Map(rewards.filter(x => x?.kind === '武将' || x?.kind === '皮肤')
      .map(x => [x.kind + (x.hero || x.id), x])).values()];
    const fields = { name, items, detail, ...extra };
    if (period.start > now) add(period, '活动', group, fields);
    prizes.push({ ...period, category: '本期奖品', group, ...fields });
  }
  const rounds = list(data.ff_tiangong?.root?.Common).map(r => ({ r, period: schedule(r.Duration2, 0) }))
    .filter(x => x.period && x.r.Name);
  const latest = Math.max(...rounds.map(x => x.period.start));
  for (const { r, period } of rounds) {
    if ((period.start < latest && period.start <= now) || (period.end && period.end <= now)) continue;
    const id = positive(r.bigrewards), general = characters.find(c => +c.a === id);
    const main = item(9000001 + id * 100);
    const top = id && main?.kind === '武将' && main.hero === id * 100 ? main : general && hero(general);
    // Page is not a drop group. Prefer the server level over a verified notice.
    const live = positive(read(() => prayer.GetNowAwardDropInfo(+r.Id).DropGroupId));
    const notice = r.gailvURL?.match?.(/^https:\/\/www\.sanguosha\.com\/publicity\/detail2\/(\d{8}_\d{4}_\d{4})\.html$/)?.[1];
    const pool = prayerPools.get(notice);
    const drop = live || (pool && pool[0] === id ? pool[1] : 0);
    const others = drop ? list(data.ff_tiangong.root.Drop).filter(x => +x.Id === drop)
      .map(x => item(x.ItemId)).filter(x => x && x.hero !== top?.hero && ['武将', '皮肤'].includes(x.kind)) : [];
    prize({ ...period, end: null }, '祈愿台', clean(r.Name), [top, ...others],
      (top ? '主奖武将：' + top.name : '主奖待确认') + (others.length ? (live ? '。陪跑来自游戏当前等级奖池。' : '。陪跑来自本期概率公示。') : '。陪跑待确认。') +
      '日期为客户端展示时间。', { mainHero: top?.hero, token: item(split(r.Itemid)[0]?.split(',')[0]) });
  }
  const configs = list(read(() => treasure.GetActIds())).map(id => read(() => treasure.GetActCfgById(id)))
    .map(cfg => ({ cfg, period: schedule(cfg?.duration3, 0),
      rewards: list(cfg?.dropDatas).map(x => item(x.itemid, positive(x.count) || 1)).filter(Boolean) }))
    .filter(x => x.period?.end > now && x.rewards.some(r => r.kind === '武将' || r.kind === '皮肤'));
  for (const { cfg, period, rewards } of configs) {
    prize(period, '寻宝阁', clean(cfg.name) || '寻宝阁', rewards, '来自游戏当前下发的寻宝阁奖池。',
      { token: item(split(cfg.itemid)[0]?.split(',')[0] || 21337401),
        contents: rewards.filter(x => x.kind !== '武将' && x.kind !== '皮肤') });
  }
  for (const ad of list(data.sys_h5_task?.TaskAll?.Lobbyad)) {
    const period = schedule(ad.duration, 0);
    if (ad.name !== '寻宝阁' || !(period?.end > now)) continue;
    // The four portraits on the official AdBig banner apply only to this asset and date.
    const banner = ad.pic === 'web_xunbaoge20261219' && beijing(period.start).startsWith('2026-12-19');
    const featured = banner ? [9075301, 9076301, 6197509, 6200209] : [];
    if (configs.some(x => beijing(x.period.start).slice(0, 10) === beijing(period.start).slice(0, 10) ||
      (x.period.start <= period.end && x.period.end >= period.start && x.rewards.some(r => featured.includes(r.id))))) continue;
    prize(period, '寻宝阁', '寻宝阁', featured.map(id => item(id)),
      (banner ? '奖品据官方宣传图识别，图示日期为 12/5–12/31。' : '奖品待游戏下发。') + '上方为大厅入口展示时间，实际抽奖时间以游戏为准。',
      banner ? { token: item(21337401), reference: true, contents: pairs('9020101,100;100301,1;100201,1;1150001,1;100401,1;200201,1;112301,1;112101,5') } : {});
  }
  // Anchor the whole family before filtering individual quests or announcements.
  const anchors = new Map();
  for (const family of heroTabs.values()) {
    const first = Math.min(...family);
    for (const index of family) anchors.set(index, first);
  }
  for (const row of rows.values()) {
    if (row.tabOrder != null) row.sectionOrder = anchors.get(row.tabOrder) ?? row.tabOrder;
  }
  const result = [...rows.values()].sort((a, b) => a.start - b.start);
  markLaunches([...result, ...prizes], characters, skins);
  return result;
}

export function findEntries(rows, category, query, matches) {
  const words = query.trim().toLowerCase().split(/\s+/);
  return rows.filter(row => {
    if (category && row.category !== category) return false;
    const all = rewardsOf(row);
    const rewards = matches ? all.filter(matches) : all;
    if (matches && !rewards.length) return false;
    // A choice of A / B must not match "missing A" just because B is missing.
    const names = items => items.flatMap(x => [describe(x), x.kind, x.id]).join(' ').toLowerCase();
    const eligible = names(rewards);
    const excluded = rewards.length < all.length ? names(all.filter(x => !rewards.includes(x))) : '';
    const context = [row.category, row.group, row.event, row.route, row.token?.name, row.token?.name === '秘钥' ? '密钥' : '',
      row.limit, beijing(row.start).slice(0, 10), names(row.costs || [])].join(' ').toLowerCase();
    const description = [row.name, row.detail].join(' ').toLowerCase();
    return words.every(word => eligible.includes(word) || context.includes(word) ||
      (description.includes(word) && !excluded.includes(word)));
  });
}
