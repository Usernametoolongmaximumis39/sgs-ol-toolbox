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
};

export async function readSchedule(game, signal) {
  const data = {}, missing = [];
  await Promise.all(Object.entries(tables).map(async ([name, label]) => {
    try {
      const value = await game.loadConfigData(name, { signal });
      if (!value) throw new Error('未取得配置');
      data[name] = value;
    } catch (error) {
      if (signal.aborted || name === 'sys_gs_dbs_fs_goodsbaseinfo') throw error;
      missing.push(label + '（' + error.message + '）');
    }
  }));
  if (signal.aborted) throw new Error('已取消');
  return { rows: project(data, Date.now()), missing };
}

function catalogue(data) {
  const root = data.sys_gs_dbs_fs_goodsbaseinfo?.root;
  const keys = new Map(list(root?.abbreviation?.field).map(x => [x.Long, x.Short]));
  const items = new Map(), offers = [];
  for (const row of list(root?.goodslist?.goods)) {
    const get = key => row[keys.get(key)] ?? row[key];
    const id = positive(get('ID')), type = +get('TypeID'), pic = positive(get('PicID'));
    const name = clean(get('name'));
    if (!id || !name) continue;
    const hero = type === 25 ? pic * 100 : type === 36 ? pic : type === 124 ? positive(get('usedeffect')) : 0;
    items.set(id, { id, name, pic, hero, kind: ({ 25: '武将', 36: '皮肤', 124: '动态水晶' })[type] || '' });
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
  return { offers, tips, item, pairs };
}

export const describe = x => x.name + (x.kind === '动态水晶' ? '（动态水晶）' : '') + (x.count > 1 ? ' ×' + x.count : '');
const eventIn = text => text?.match(/「活动[·-]([^」]+)」/)?.[1];
const rewardText = row => row.items.map(describe).join(row.choice ? ' / ' : '、');

export function project(data, now) {
  const { offers, tips, item, pairs } = catalogue(data);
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
  for (const tab of tabs) {
    if (!tab.quest_id) continue;
    const parents = tabs.filter(t => tab.type && t.type === tab.type && t.duration === tab.duration && !t.quest_id);
    const event = parents.length === 1 ? clean(parents[0].name) : '';
    for (const id of split(tab.quest_id)) {
      if (/兑换|商店/.test(tab.name)) links.set(id + '/' + tab.duration, event || clean(tab.name));
      else tasks.set(id + '/' + tab.duration, clean(tab.name));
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
  function task(id, name, detail, start, end, items, choice, limit) {
    const duration = start + ',' + end;
    const group = tasks.get(id + '/' + duration) || '限时任务';
    add(schedule(duration, now), /充[值消]|消费/.test(group + name) ? '充消' : '任务', group,
      { name: clean(name), detail: clean(detail), items: items.filter(Boolean), choice, limit });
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
      items: [product], detail, event, costs, contents: pairs(get('returngoods')),
      limit: count && days && costs.length ? days + ' 天限购 ' + count + ' 个' : '',
    });
    sales.add(id + '/' + period.start);
  }
  for (const skin of list(data.cha_gs_dbs_fs_skininfo?.root?.manu?.item)) {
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
  for (const r of list(data.ff_chess?.root?.Common)) {
    add(schedule(r.duration2 || r.Duration2, now), '活动', '琳琅绘卷', { name: clean(r.name), items: [item(r.GrandPrize)].filter(Boolean) });
  }
  for (const r of list(data.ff_treasure_new?.root?.Common)) {
    if (r.background === 'Activity_fanfanle') add(schedule(r.duration2 || r.duration, now), '活动', '翻翻乐',
      { name: '奇珍翻翻乐', items: [item(r.pic)].filter(Boolean) });
  }
  for (const r of list(data.ff_tiangong?.root?.Common)) {
    const period = schedule(r.Duration2, now), general = characters.find(c => +c.a === +r.bigrewards);
    if (period) add({ ...period, end: null }, '活动', '祈愿台', { name: clean(r.Name), items: general ? [hero(general)] : [],
      detail: '时间为客户端展示时间，实际开放与道具有效期请以公告为准。' });
  }
  return [...rows.values()].sort((a, b) => a.start - b.start);
}

export function findEntries(rows, category, query) {
  const words = query.trim().toLowerCase().split(/\s+/);
  return rows.filter(row => {
    if (category && row.category !== category) return false;
    const text = [row.category, row.group, row.name, row.detail, row.limit, beijing(row.start).slice(0, 10),
      ...[...row.items, ...row.costs || [], ...row.contents || []].flatMap(x => [describe(x), x.kind, x.id])].join(' ').toLowerCase();
    return words.every(word => text.includes(word));
  });
}
