import { cleanConfig, keywords, matches, matchesGeneral, isTrialOffer, matchesTrial, matchesReservation, blocked, roundStart, trialKey, rowLabel } from './model.js';
import { requestNative } from '../../shared/request-native.js';

const POLL_MS = 300, VERIFY_MS = 1200, REPLY_MS = 15000, VERIFY_WINDOW_MS = 60000;

export function createController({ adapter, settings, scope, permissions, reportError = () => {}, notify = () => {}, reservation, wallClock = Date.now }) {
  let account = '', config = cleanConfig(), records = {}, list = [], listKnown = false, status = '等待账号登录', error = '', manual = '', pauseUntil = 0;
  let refreshAt = 0, supplementAt = 0, round = 0, signature = '', nextBuyAt = 0, prepared = false, preparing = false, generation = 0, disposed = false;
  let lastTick = -Infinity, prepareRetryAt = 0, nextSendAt = 0;
  const stockChecks = new Map();
  const scheduled = reservation !== undefined;
  const targets = reservation?.targets || [];
  const bindings = new Map();
  let scheduledAccount = '';
  const subscribers = new Set();
  const alive = () => !disposed && !scope.signal.aborted;
  const emit = () => subscribers.forEach(fn => fn());
  let spendPrompt = '', pendingManual;
  const canSpend = () => permissions == null || permissions.has?.('spend') === true;
  function requestSpend(row) {
    if (spendPrompt) return;
    spendPrompt = '等待消费与道具权限';
    if (manual === row.key) pendingManual = { key: manual, label: rowLabel(row) };
    // Never capture a row for a delayed send. The next poll must re-evaluate
    // the account, target, inventory, timing and any reservation deadline.
    const reason = '按已启用的条件自动购买匹配商品，可能消耗元宝或银两。当前匹配 ' + rowLabel(row) + '。';
    Promise.resolve(requestNative({ scope, permissions }, 'spend', reason, () => true))
      .catch(() => false).then(ok => {
        if (alive()) spendPrompt = ok ? '' : '未获得消费与道具权限，已暂停购买';
      });
  }
  function fail(e) { error = String(e?.stack || e); reportError(error); status = '发生错误，请展开详情'; }
  function clearError() { if (error) { error = ''; reportError(''); } }
  const save = () => settings.set(`account:${account}`, { v: 1, config, records, round, nextBuyAt, pauseUntil });
  function syncAccount() {
    const id = adapter.account();
    if (id === account) return;
    account = id; generation++; config = cleanConfig(); records = {}; list = []; listKnown = false; manual = ''; pendingManual = null; pauseUntil = 0;
    refreshAt = supplementAt = round = nextBuyAt = nextSendAt = prepareRetryAt = 0; stockChecks.clear(); signature = ''; prepared = preparing = false; clearError();
    if (id) {
      const saved = settings.get(`account:${id}`, {});
      config = cleanConfig(saved.config);
      round = Number(saved.round) || 0;
      nextBuyAt = Number(saved.nextBuyAt) || 0; pauseUntil = Number(saved.pauseUntil) || 0;
      // Plain JSON only, bounded to the newest product identities. Unknown data never authorizes a purchase.
      const entries = Object.entries(saved.records || {}).slice(-512).filter(([key, r]) => /^\d+\|\d+\|\d+\|\d+$/.test(key) && r && typeof r === 'object');
      records = Object.fromEntries(entries.map(([key, r]) => [key, { done: r.done === true, skipped: r.skipped === true, attempts: Math.max(0, Math.min(9, Number(r.attempts) || 0)),
        nextAt: Number(r.nextAt) || 0, pending: r.pending && Number.isFinite(r.pending.bought) && Number.isFinite(r.pending.at)
          ? { bought: r.pending.bought, at: r.pending.at, endMs: Number(r.pending.endMs) || 0,
            label: typeof r.pending.label === 'string' ? r.pending.label.slice(0, 160) : '' } : null }]));
    }
  }
  function prepare() {
    if (prepared || preparing || adapter.now() < prepareRetryAt) return;
    preparing = true; const token = generation;
    Promise.resolve().then(() => { if (alive() && generation === token) return adapter.prepare(); }).then(() => {
      if (!alive() || generation !== token) return;
      prepared = true; preparing = false; clearError(); tick();
    }).catch(e => { if (alive() && generation === token) { preparing = false; prepareRetryAt = adapter.now() + 30000; fail(e); emit(); } });
  }
  function complete(row, record, now) {
    record.done = true; record.pending = null; record.nextAt = 0;
    nextBuyAt = now + 3000; if (manual === row.key) manual = '';
    status = `已抢到：${row.name}`; save(); notify(`秒杀购买成功：${row.name}`);
  }
  function reconcile(rows, now) {
    for (const row of rows) {
      const r = records[row.key];
      if (r?.pending && row.valid !== false && Number.isSafeInteger(row.bought) && row.bought > r.pending.bought) {
        const name = row.name || list.find(item => item.key === row.key)?.name || r.pending.label || `商品 ${row.key.split('|')[2]}`;
        complete({ key: row.key, name }, r, now);
      }
    }
  }
  // Keep the exact order even when it leaves the live queue. Legacy records
  // have no sale end, so a later round AND a later start identify a new offer.
  function liveOrders(now) {
    const orders = [];
    for (const [key, { pending }] of Object.entries(records)) {
      if (!pending) continue;
      const [actId, itemId, baseId, startMs] = key.split('|').map(Number);
      const row = list.find(item => item.key === key);
      const age = now - pending.at;
      if (age > VERIFY_WINDOW_MS && !(row?.endMs > now)) {
        const overlap = list.some(item => item.baseId === baseId && item.endMs > now &&
          (pending.endMs ? item.startMs < pending.endMs : roundStart(item.startMs) <= roundStart(pending.at)));
        if (!overlap) continue;
      }
      orders.push({ key, pending, age, baseId, actId, row, identity: { key, actId, itemId, baseId, startMs } });
    }
    return orders;
  }
  // Stock is returned for the entire activity. Keep checking briefly even if
  // CurrentSecKills has already filtered out the offer at the end of the sale.
  function checkStock(orders, now, force) {
    let failed = false;
    const due = new Map();
    for (const { actId, age, row, identity } of orders) {
      if (age < VERIFY_MS || age > VERIFY_WINDOW_MS && !(force && row?.endMs > now)) continue;
      const last = stockChecks.get(actId);
      if (last && now < (force ? last.at + 1000 : last.next)) continue;
      if (!due.has(actId)) due.set(actId, { row: row || identity, age });
    }
    for (const [actId, { row, age }] of due) {
      stockChecks.set(actId, { at: now, next: now + (age < 4000 ? 2500 : age < REPLY_MS ? 5000 : 30000) });
      try { adapter.stock(row); }
      catch (e) { failed = true; fail(e); }
    }
    return failed;
  }
  function response(reply) {
    if (!alive()) return;
    try {
      syncAccount();
      if (!account || !reply || scheduled && account !== scheduledAccount) return;
      const now = adapter.now(); list = adapter.rows() || [];
      if (reply.counts) { reconcile(reply.counts, now); emit(); return; }
      if (!Number.isInteger(reply.result)) return;
      const candidates = Object.entries(records).filter(([key, record]) => Number(key.split('|')[2]) === reply.baseId
        && record.pending && now >= record.pending.at && now - record.pending.at <= REPLY_MS);
      if (candidates.length !== 1) return;
      const [key, record] = candidates[0];
      const row = list.find(item => item.key === key) ?? { key, name: `商品 ${reply.baseId}` };
      if (reply.result === 1 || row.valid && row.bought > record.pending.bought) complete(row, record, now);
      else {
        record.pending = null;
        record.nextAt = now + (record.attempts % 3 === 0 ? 30000 : POLL_MS);
        status = `${row.name}：购买失败（返回码 ${reply.result}）`; save();
      }
      emit();
    } catch (e) { fail(e); emit(); }
  }
  function selected(row, kws) {
    if (row.key === manual) return true;
    // A partial keyword must not broaden a named trial selection.
    if (row.trialName) return matchesTrial(row, config);
    return config.generals.some(rule => matchesGeneral(row, rule)) || kws.some(kw => matches(row, kw));
  }
  const purchasedBases = () => new Set(Object.keys(records).filter(key => records[key].done).map(key => Number(key.split('|')[2])));
  function emptyListStatus(now) {
    if (!listKnown) return '等待商品列表同步';
    if (!list.length) return '秒杀列表暂无商品';
    // Upcoming offers and sold-out items still have useful details to inspect.
    if (list.some(row => row.valid && row.endMs > now)) return '';
    return list.some(row => !row.valid) ? '商品数据未就绪' : '本场秒杀已结束';
  }
  function stateFor(row, now, purchased, pendingBaseIds) {
    const r = records[row.key];
    if (r?.done) return '本场已抢到';
    if (r?.skipped) return '本场已跳过';
    if (r?.pending) return now - r.pending.at > REPLY_MS ? '结果未确认，请核对扣款' :
      now - r.pending.at < VERIFY_MS ? '等待购买结果' : '结果未确认，等待库存核实';
    if (row.general && purchased.has(row.baseId)) return '已抢到同一武将';
    const reason = blocked(row, now); if (reason) return reason;
    if (pendingBaseIds.has(row.baseId)) return '同一物品的购买结果未确认';
    if (r?.attempts >= 9) return '已试满 3×3 次';
    if (r?.nextAt > now) return `${Math.ceil((r.nextAt - now) / 1000)} 秒后重试`;
    if (row.startMs > now) return `${new Date(row.startMs).toLocaleTimeString('zh-CN', { hour12: false })} 开抢`;
    return '可购买';
  }
  function tick(forceStock = false) {
    if (!alive()) return;
    try {
      syncAccount();
      if (!account) { status = '等待账号登录'; emit(); return; }
      if (scheduled && !scheduledAccount) scheduledAccount = account;
      if (scheduled && account !== scheduledAccount) { status = '游戏账号已变更'; emit(); return; }
      const now = adapter.now();
      const nativeRows = adapter.rows(); listKnown = Array.isArray(nativeRows); list = nativeRows || [];
      // In-flight orders may settle after the user turns off buying or clears all conditions.
      reconcile(list, now);
      if (scheduled ? !targets.length : !config.enabled) { status = emptyListStatus(now) || '自动购买已关闭'; emit(); return; }
      const kws = keywords(config);
      const pending = liveOrders(now);
      const hasTrials = config.trialMode === 'all' || config.trialMode === 'named' && config.trialNames.length > 0;
      if (!scheduled && !kws.length && !config.generals.length && !hasTrials && !manual && !pending.length) {
        status = config.trialMode === 'named' ? '请添加体验卡武将名' : '请选择要购买的商品'; emit(); return;
      }
      if (!adapter.ready()) { status = '等待游戏秒杀管理器'; emit(); return; }
      if (!prepared) { status = preparing ? '正在读取物品名称' : '准备商品数据'; prepare(); emit(); return; }
      const currentRound = roundStart(now);
      if (round !== currentRound) {
        const first = !round; round = currentRound; refreshAt = 0; if (!first) supplementAt = now + 10000;
        // Carry confirmed purchases and uncertain requests across round boundaries.
        for (const r of Object.values(records)) if (!r.done && !r.pending) { r.attempts = 0; r.nextAt = 0; }
      }
      if (now >= refreshAt || supplementAt && now >= supplementAt) {
        if (adapter.refresh()) { refreshAt = now + 600000; if (supplementAt && now >= supplementAt) supplementAt = 0; }
        else refreshAt = now + 3000;
      }
      const sig = list.map(row => `${row.key}:${row.name}:${row.count}:${row.price}:${row.currency}`).join(';');
      if (!scheduled && signature && sig !== signature) for (const r of Object.values(records)) if (!r.done && !r.pending) { r.attempts = 0; r.nextAt = 0; }
      signature = sig;
      if (scheduled && wallClock() >= reservation.deadline) { emit(); return; }
      const pendingBaseIds = new Set(pending.map(order => order.baseId));
      const stockFailed = pending.length && checkStock(pending, now, forceStock);
      if (now < pauseUntil) { status = `已手动取消，${Math.ceil((pauseUntil - now) / 60000)} 分钟后恢复`; emit(); return; }
      if (now < nextBuyAt) { status = `已抢到一件，${Math.ceil((nextBuyAt - now) / 1000)} 秒后继续`; emit(); return; }
      // Buttons can also call tick(). Space sends by one poll independently of
      // the game's second-resolution clock and each item's verification timer.
      if (wallClock() < nextSendAt) { emit(); return; }
      if (pendingManual && !list.some(row => row.key === pendingManual.key && rowLabel(row) === pendingManual.label)) {
        manual = ''; pendingManual = null; status = '商品已变化，已取消手动选择'; emit(); return;
      }
      const scheduledRows = new Map();
      for (const target of targets) {
        const rows = list.filter(row => matchesReservation(row, target));
        if (rows.length === 1 && (!bindings.has(target.id) || bindings.get(target.id) === rows[0].key)) scheduledRows.set(rows[0].key, target);
      }
      const hits = list.filter(row => scheduled ? scheduledRows.has(row.key) : selected(row, kws));
      const purchased = purchasedBases();
      const candidates = hits.filter(row => !blocked(row, now) && !records[row.key]?.done && !records[row.key]?.pending && !records[row.key]?.skipped
        && (records[row.key]?.attempts || 0) < 9 && (records[row.key]?.nextAt || 0) <= now
        && !pendingBaseIds.has(row.baseId) && (!row.general || !purchased.has(row.baseId)));
      candidates.sort((a, b) => Number(a.startMs > now) - Number(b.startMs > now) || Number(b.key === manual) - Number(a.key === manual)
        || (records[a.key]?.attempts || 0) - (records[b.key]?.attempts || 0) || a.startMs - b.startMs || a.key.localeCompare(b.key));
      const row = candidates[0];
      if (!row) {
        if (pendingBaseIds.size) {
          const done = hits.filter(item => records[item.key]?.done).length;
          const waiting = pending.some(item => item.age < VERIFY_MS);
          const review = pending.some(item => item.age > REPLY_MS);
          status = review ? `${pendingBaseIds.size} 项购买结果未确认，请核对扣款` : done ? `已抢到 ${done} 项，${pendingBaseIds.size} 项待核实`
            : waiting ? '等待购买结果' : `${pendingBaseIds.size} 项购买结果未确认，等待库存核实`;
        } else status = emptyListStatus(now) || (hits.length ? '当前目标已完成或暂不可购买' : `列表 ${list.length} 项未匹配购买条件`);
        emit(); return;
      }
      if (!canSpend()) { requestSpend(row); status = spendPrompt; emit(); return; }
      if (row.startMs > now || (scheduled && (row.startMs > wallClock() || wallClock() >= reservation.deadline))) { status = `等待开抢：${row.name}`; emit(); return; }
      if (!records[row.key]) {
        const keys = Object.keys(records);
        for (const key of keys) if (Object.keys(records).length >= 512 && !records[key].pending) delete records[key];
        if (Object.keys(records).length >= 512) { status = '未确认购买记录较多，请先核实'; emit(); return; }
      }
      const r = records[row.key] ||= { attempts: 0, nextAt: 0, done: false, pending: null };
      try {
        adapter.buy(row, () => {
          if (!alive() || !canSpend() || account !== adapter.account()) throw new Error('消费权限或账号已变化，未购买');
          if (pendingManual?.key === row.key) pendingManual = null;
          r.attempts++; r.pending = { bought: row.bought, at: now, endMs: row.endMs, label: rowLabel(row).slice(0, 160) };
          // Save only after preflight and still before the native send.
          try { save(); }
          catch (error) { r.attempts--; r.pending = null; throw error; }
          nextSendAt = wallClock() + POLL_MS;
          if (scheduled) bindings.set(scheduledRows.get(row.key).id, row.key);
        });
        // Match the native confirmation window: request stock AFTER the order.
        if (r.pending && alive() && account === adapter.account()) {
          stockChecks.delete(row.actId);
          adapter.stock(row);
        }
      } catch (error) {
        if (!r.pending && error?.localRefusal) {
          r.attempts++; r.nextAt = now + 30000; save();
        } else if (!r.pending) r.nextAt = now + 3000;
        throw error;
      }
      if (r.pending) status = `正在购买：${row.name}（第 ${r.attempts} / 9 次）`;
      if (!stockFailed) clearError();
      emit();
    } catch (e) { fail(e); emit(); }
  }
  adapter.subscribe(response);
  scope.interval(() => { const now = Date.now(); if (now - lastTick < 250) return; lastTick = now; tick(); }, POLL_MS);
  scope.add(() => { disposed = true; generation++; subscribers.clear(); });
  tick();
  return {
    tick,
    reservationResult() {
      if (!scheduled || !account) return null;
      const results = [];
      if (account === scheduledAccount) for (const target of targets) {
        const record = records[bindings.get(target.id)];
        const result = (status, detail) => results.push({ id: target.id, status, detail });
        if (record?.done) result('success', '游戏已确认购买');
        else if (wallClock() >= reservation.deadline + VERIFY_MS) {
          const candidates = list.filter(row => matchesReservation(row, target));
          if (record?.pending) result('unconfirmed', '已发出购买请求，游戏未确认结果');
          else if (record?.attempts) result('failed', '尝试购买后未抢到');
          else if (candidates.length === 1) result('unavailable', blocked(candidates[0], adapter.now()) || spendPrompt || '商品在执行窗口内未能购买');
          else result('unavailable', candidates.length ? '游戏内有多项相同商品，无法唯一确认' : '游戏内未找到名称、数量、价格和开场时间一致的商品');
        }
      }
      return { id: reservation.id, account, results };
    },
    snapshot() {
      const kws = keywords(config), now = adapter.now(), purchased = purchasedBases(), pending = liveOrders(now);
      const pendingBaseIds = new Set(pending.map(order => order.baseId));
      const suggestions = new Map();
      if (config.trialMode === 'named') {
        for (const row of list) {
          if (isTrialOffer(row) && !blocked(row, now) && !records[row.key]?.done && !records[row.key]?.pending && !records[row.key]?.skipped)
            suggestions.set(trialKey(row.trialName), row.trialName);
        }
        for (const name of config.trialNames) suggestions.delete(trialKey(name));
      }
      const unresolved = [];
      for (const { key, pending: order, age, row } of pending) if (age > REPLY_MS) {
        const label = order.label || (row?.valid ? rowLabel(row) : `商品 ${key.split('|')[2]} · 活动 ${key.split('|')[0]}`);
        unresolved.push({ account, key, at: order.at, label });
      }
      return { account, config: cleanConfig(config), status, error, manual, unresolved, listKnown, hasGoods: !emptyListStatus(now), trialSuggestions: [...suggestions.values()],
        rows: list.map(row => ({ ...row, state: stateFor(row, now, purchased, pendingBaseIds), selected: selected(row, kws) })) };
    },
    subscribe(fn) { subscribers.add(fn); return () => subscribers.delete(fn); },
    resolve(order, action) {
      if (!alive() || scheduled || !['skip', 'retry'].includes(action)) return;
      try {
        syncAccount();
        const r = records[order.key], now = adapter.now();
        if (!account || account !== order.account || !r?.pending || r.pending.at !== order.at || now - order.at <= REPLY_MS) { tick(); return; }
        reconcile(adapter.rows() || [], now);
        if (!r.pending) { tick(); return; }
        // Only a deliberate user decision can end an unresolved lock. Skipping
        // is local to this offer and never counts as a successful purchase.
        records[order.key] = { ...r, pending: null, skipped: action === 'skip' };
        try { save(); } catch (e) { records[order.key] = r; throw e; }
        if (action === 'skip' && manual === order.key) manual = '';
        clearError(); tick();
      } catch (e) { fail(e); emit(); }
    },
    options(changes, expectedAccount = account) {
      try {
        syncAccount(); if (!alive()) return;
        if (!account || account !== expectedAccount) { tick(); return; }
        if (changes.enabled === true && !config.enabled) spendPrompt = '';
        config = cleanConfig({ ...config, ...changes }); if (!config.enabled) { manual = ''; pendingManual = null; }
        pauseUntil = 0; save(); clearError(); tick();
      }
      catch (e) { fail(e); emit(); }
    },
    manual(key) {
      try { syncAccount(); if (!account || !alive()) return;
        pendingManual = null; spendPrompt = '';
        if (manual === key) { manual = ''; pauseUntil = adapter.now() + 600000; }
        else { manual = key; pauseUntil = 0; } save(); tick();
      } catch (e) { fail(e); emit(); }
    },
    refresh() {
      try { syncAccount(); if (!account || !alive()) return; prepareRetryAt = 0; prepare(); if (adapter.refresh()) { refreshAt = adapter.now() + 600000; clearError(); tick(true); } }
      catch (e) { fail(e); emit(); }
    },
  };
}
