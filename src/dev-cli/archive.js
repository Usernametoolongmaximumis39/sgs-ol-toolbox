import { MODES } from '../shared/match-sync-records.js';
import { resultName } from '../plugins/appearances/battle.js';
import { goodsDefinitions, YUANBAO } from '../plugins/ledger/model.js';
import { sourceName, reasonName } from '../plugins/ledger/sources.js';
import { resourceName } from '../plugins/ledger/assets.js';
import { read } from '../shared/safe-read.js';
import { first, list, number, text } from './values.js';
import { fail } from './protocol.js';

const sameOwner = (ctx, account) => ctx.current() && ctx.owner() === account;
const matches = (id, name, query) => !query || (/^\d+$/.test(query) ? String(id) === query :
  (name || '').toLowerCase().includes(query.toLowerCase()));
const within = (at, p) => (p.from == null || at >= p.from) && (p.to == null || at <= p.to);
function page(account, params, rows, state, more) {
  const { page = 1, size = 25 } = params, offset = (page - 1) * size;
  const items = rows.slice(offset, offset + size);
  return { account, state: state ?? (items.length ? 'ok' : 'no-match'), page, size,
    total: rows.length, hasMore: offset + items.length < rows.length, items, ...more };
}
function itemName(defs, id, fallback) {
  return text(resourceName(id, defs?.get?.(id)?.name ?? fallback)) || '物品 ' + id;
}
export function inventory(ctx, params) {
  const { game, native, infoSources, settings } = ctx, account = ctx.owner(), at = Date.now();
  if (!infoSources.has('ledger')) return page(account, params, [], 'disabled');
  const defs = read(() => goodsDefinitions(game.getConfigData('sys_gs_dbs_fs_goodsbaseinfo'))) || new Map();
  const items = new Map();
  const gm = native.manager('GameGoodsManager', 'DbsCcMovegoodsRep', x => typeof x.GetGoodsNumByBaseID === 'function');
  const stacks = read(() => gm.goodsList);
  const complete = read(() => gm.selfBagFinished) === true && Array.isArray(stacks) && stacks.length <= 50000 &&
    infoSources.inventorySize().status === 'ok';
  const assets = infoSources.read('assets');
  const add = (id, name, count, source, captured, expiry = null) => {
    if (!id || count == null) return;
    const row = { id, name: itemName(defs, id, name), count, source, captured, expiresAt: expiry };
    items.set(id, row);
    return row;
  };
  if (complete) {
    for (const entry of stacks) {
      const id = number(entry?.BaseID, 1), value = number(entry?.Count);
      if (!id || value == null || id === YUANBAO) continue;
      const expire = number(entry.Expirydate, 1);
      const expiresAt = expire == null ? null : expire < 1e12 ? expire * 1000 : expire;
      const row = items.get(id) || add(id, first(entry.baseInfo, 'name', 'Name') ?? entry.Name, 0, 'live', at);
      row.count += value;
      (row.stacks ??= []).push({ count: value, expiresAt });
      if (expiresAt && (!row.expiresAt || expiresAt < row.expiresAt)) row.expiresAt = expiresAt;
    }
    // An explicit query may name a zero-count item not present in goodsList.
    if (params.item) for (const [id, def] of defs) {
      const name = itemName(defs, id, def.name);
      if (id === YUANBAO || items.has(id) || !matches(id, name, params.item)) continue;
      add(id, name, number(read(() => gm.GetGoodsNumByBaseID(id))), 'live', at);
    }
  }
  if (assets.status === 'ok') for (const a of list(assets.items)) {
    const id = number(a.id, 1);
    if (!items.has(id) && (id === YUANBAO || complete)) add(id, a.name, number(a.count), 'live', at);
  }
  const cache = read(() => settings.get('ledger:balance:' + account, {})) || {};
  for (const [key, value] of Object.entries(cache)) {
    const id = number(key, 1);
    if (!id || items.has(id) || id === YUANBAO && value?.basis !== 'all-yuanbao') continue;
    add(id, value?.name, number(value?.count), 'cached', number(value?.at), number(value?.expiresAt, 1));
  }
  if (!sameOwner(ctx, account)) fail('ACCOUNT_CHANGED');
  const rows = [...items.values()].filter(x => matches(x.id, x.name, params.item)).sort((a, b) => a.id - b.id);
  return page(account, params, rows, !complete && !rows.length ? 'not-loaded' : null,
    { captured: at, complete, cached: rows.some(x => x.source === 'cached') });
}

const ids = values => list(values, 128).map(n => number(n, 1)).filter(Boolean);
function matchRows(source, p) {
  const matches = p.dataset !== 'appearances';
  const stored = matches ? source.matches : source.records;
  const rows = [];
  const links = new Map((source.matches ?? []).filter(r => r.account == null || String(r.account) === source.owner)
    .map(r => [r.id, r]));
  let owned = 0;
  for (const r of stored ?? []) {
    if (r.account != null && String(r.account) !== source.owner) continue;
    owned++;
    const link = links.get(r.id) ?? r;
    const gameId = text(link.gameId ?? link.observedGameId) || null;
    const gameIdSource = !gameId || link.unverifiedId ? null : link.gameId ? 'official' : 'settlement';
    if (!within(r.time, p) || p.id && ![String(r.id), gameId].includes(p.id)) continue;
    const mode = number(r.mode), rawMode = number(r.rawMode);
    if (p.mode && ![String(mode), String(rawMode), MODES[mode]].includes(p.mode)) continue;
    const general = ids(r.general);
    const entry = { id: text(r.id, 128), gameId, gameIdSource, at: number(r.time), mode,
      modeName: MODES[mode] ?? null, rawMode, subMode: number(r.rawGroup),
      generals: general.map(id => ({ id, name: text(source.names?.[id]) || null })),
      source: text(r.source) || 'local', replay: 'summary-only' };
    if (matches) Object.assign(entry, { endedAt: number(r.endedAt), duration: number(r.duration),
      position: number(r.position), figure: number(r.figure), result: number(r.result), resultName: resultName(r.result) });
    else entry.selected = r.selected == null ? null : ids(r.selected);
    rows.push(entry);
  }
  return { rows, stored: owned };
}

function ledgerRows(source, p) {
  const rows = [];
  let stored = 0;
  for (const r of source.records ?? []) {
    if (r.account !== source.owner) continue;
    stored++;
    if (!within(r.at, p)) continue;
    const items = list(r.items, 4096).flatMap(i => {
      const id = number(i?.id, 1), delta = number(i?.delta, Number.MIN_SAFE_INTEGER);
      const name = itemName(source.defs, id, i?.name);
      if (!id || delta == null || !matches(id, name, p.item)) return [];
      return [{ id, name, delta, balance: number(i.balance ?? i.after) }];
    });
    if (p.item && !items.length) continue;
    if (r.kind === 'goods' && !items.length) continue;
    rows.push({ id: text(r.id), at: number(r.at), kind: text(r.kind), source: text(r.source) || null,
      sourceName: sourceName(r.source), reason: number(r.type), reasonName: reasonName(r.source, number(r.type)) || null,
      synced: r.synced === true, items, ...(r.kind === 'prayer' && {
        prayer: { name: text(r.prayer?.name), times: number(r.prayer?.times), matched: !!r.prayer?.matched },
      }), ...(r.kind === 'notice' && { gap: true }) });
  }
  return { rows, stored };
}
export async function queryArchive(ctx, op, params) {
  const account = ctx.owner(), ledger = op === 'ledger', key = ledger ? 'ledger' : 'results';
  if (!ctx.infoSources.has(key)) return page(account, params, [], 'disabled');
  const source = await ctx.infoSources.archive(key, account);
  if (!sameOwner(ctx, account)) fail('ACCOUNT_CHANGED');
  if (!ctx.infoSources.has(key)) return page(account, params, [], 'disabled');
  if (!source || source.status === 'loading') return page(account, params, [], source === undefined ? 'unsupported' : 'loading');
  if (source.owner !== account) fail('ACCOUNT_CHANGED');
  return projectArchive(source, op, params, ledger ? ctx.infoSources.read('assets').items : null);
}

// The offline reader passes the native plugin's exported rows through the
// same account, filter and projection rules as a live request.
export function projectArchive(source, op, params, assets, allPages = false) {
  const account = source.owner, ledger = op === 'ledger';
  const { rows, stored } = ledger ? ledgerRows(source, params) : matchRows(source, params);
  rows.sort((a, b) => b.at - a.at || a.id.localeCompare(b.id));
  const extra = { incomplete: !!source.incomplete, dataset: ledger ? 'ledger' : params.dataset ?? 'matches' };
  if (ledger) {
    // Current balances are labelled separately from historical after-balances.
    extra.balances = list(assets).filter(a => matches(a.id, a.name, params.item)).map(a =>
      ({ id: number(a.id), name: text(a.name), count: number(a.count), at: Date.now() }));
  }
  const empty = source.incomplete ? 'incomplete' : !stored ? 'not-recorded' : null;
  if (allPages) return page(account, { ...params, page: 1, size: rows.length || 1 }, rows, empty, { ...extra, allPages });
  return page(account, params, rows, empty, extra);
}
export function datasets(ctx, granted) {
  const status = (key, right) => {
    if (!granted(right) && !granted('view')) return 'denied';
    if (!ctx.infoSources.has(key)) return 'disabled';
    return granted(right) ? 'enabled' : 'denied';
  };
  return { items: [
    { id: 'matches', command: 'records', name: '对局记录', state: status('results', 'history') },
    { id: 'appearances', command: 'records --dataset appearances', name: '出框记录', state: status('results', 'history') },
    { id: 'ledger', command: 'ledger', name: '道具流水及祈愿', state: status('ledger', 'flow') },
    { id: 'inventory', command: 'inventory', name: '背包与余额', state: status('ledger', 'bag') },
    { id: 'replays', command: 'game list', name: '本机录制', state: 'offline' },
  ] };
}

// A CLI JSON export may be a filtered page. Reuse the online projection, never
// carry arbitrary file properties into an output row or call a live provider.
export function projectExport(data, op, params, all = false) {
  const owner = data.account, items = data.items;
  if (params.account && params.account !== owner) fail('ACCOUNT_CHANGED');
  if (!Array.isArray(items) || items.length > 100000 || !Number.isSafeInteger(data.total) || data.total < items.length)
    fail('INVALID_RECORD');
  const partial = data.incomplete === true || data.total > items.length || data.hasMore === true;
  const empty = !items.length && ['disabled', 'not-loaded', 'not-recorded', 'no-match', 'loading', 'unsupported', 'incomplete']
    .includes(data.state) ? data.state : undefined;
  const idsSeen = new Set();
  for (const row of items) {
    if (row?.account != null && String(row.account) !== owner) fail('ACCOUNT_CHANGED');
    if (!row || idsSeen.has(row.id)) fail('INVALID_RECORD');
    idsSeen.add(row.id);
    if (op === 'inventory') {
      if (!number(row.id, 1) || number(row.count) == null || !['live', 'cached'].includes(row.source)) fail('INVALID_RECORD');
    } else if (typeof row.id !== 'string' || !row.id || number(row.at) == null) fail('INVALID_RECORD');
  }
  const wrap = result => ({ ...result, ...(empty && { state: empty }), origin: 'cli-export', offline: true, simulated: data.simulated === true });
  if (op === 'inventory') {
    const rows = items.map(row => {
      const id = number(row.id), name = text(row.name);
      const result = { id, name, count: number(row.count), source: 'cached', captured: number(row.captured),
        expiresAt: number(row.expiresAt, 1), originalSource: row.originalSource === 'live' ? 'live' : row.source };
      if (row.stacks != null) {
        if (!Array.isArray(row.stacks) || row.stacks.length > 50000) fail('INVALID_RECORD');
        result.stacks = row.stacks.map(stack => {
          const count = number(stack?.count);
          if (count == null) fail('INVALID_RECORD');
          return { count, expiresAt: number(stack.expiresAt, 1) };
        });
      }
      return result;
    }).filter(row => matches(row.id, row.name, params.item));
    const args = all ? { page: 1, size: rows.length || 1 } : params;
    return wrap(page(owner, args, rows, empty, { captured: number(data.captured), complete: data.complete === true && !partial,
      incomplete: partial, cached: !!rows.length, ...(all && { allPages: true }) }));
  }
  const source = { owner, incomplete: partial, records: [], matches: [], names: {} };
  if (op === 'ledger') {
    if (data.dataset !== 'ledger') fail('INVALID_RECORD');
    source.records = items.map(r => {
      if (!Array.isArray(r.items) || r.items.length > 4096 || r.items.some(i =>
        !number(i?.id, 1) || number(i?.delta, Number.MIN_SAFE_INTEGER) == null)) fail('INVALID_RECORD');
      return { id: r.id, account: owner, at: r.at, items: r.items, type: r.reason,
        kind: text(r.kind), source: text(r.source), synced: r.synced, prayer: r.prayer };
    });
    const result = projectArchive(source, op, params, null, all);
    result.balancesAtExport = list(data.balancesAtExport ?? data.balances).map(x =>
      ({ id: number(x?.id, 1), name: text(x?.name), count: number(x?.count), at: number(x?.at) }))
      .filter(x => x.id && matches(x.id, x.name, params.item));
    return wrap(result);
  }
  if (op !== 'records' || !['matches', 'appearances'].includes(data.dataset)) fail('INVALID_RECORD');
  if (params.dataset && params.dataset !== data.dataset) fail('USAGE', '指定的数据集与备份中的内容不匹配。');
  const rows = items.map(r => {
    if (r.replay !== 'summary-only' || !Array.isArray(r.generals) || r.generals.length > 128) fail('INVALID_RECORD');
    const general = r.generals.map(g => {
      const id = number(g?.id, 1);
      if (!id) fail('INVALID_RECORD');
      if (g.name) source.names[id] = text(g.name);
      return id;
    });
    return { id: r.id, account: owner, time: r.at, mode: r.mode, rawMode: r.rawMode, rawGroup: r.subMode,
      unverifiedId: !['official', 'settlement'].includes(r.gameIdSource),
      general, source: r.source, endedAt: r.endedAt, duration: r.duration, position: r.position, figure: r.figure,
      result: r.result, selected: r.selected,
      ...(r.gameIdSource === 'official' ? { gameId: r.gameId } : { observedGameId: r.gameId }) };
  });
  if (data.dataset === 'matches') source.matches = rows;
  else source.records = rows;
  return wrap(projectArchive(source, op, { ...params, dataset: data.dataset }, null, all));
}
