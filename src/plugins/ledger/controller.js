import { createNative } from './native.js';
import { assetOverview } from './assets.js';
import { LEDGER_DATABASE, openLedgerStore, openLedgerSyncCache } from './store.js';
import { watchArchive } from './archive-watch.js';
import { createLedgerSync } from './sync.js';
import { todayRange, dailyYuanbao, itemGaps } from './daily.js';
import { BACKUP_RESTORED, SYNC_HISTORY_UPDATED } from '../../shared/sync-paths.js';
import { projectLedgerBalance, projectLedgerProfile } from './sync-model.js';
import { read } from '../../shared/info-runtime.js';
import { YUANBAO, JADE_SEAL, JADE_SHARDS, canAlert, defaultThreshold, integer, goodsDefinitions, isOtherJadeSeal,
  importantItems, totals, prayerSummary, createReconciler } from './model.js';
const uid = win => win.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const noAlerts = Object.freeze([]);
const validThreshold = (id, value) => Number.isFinite(value) && value >= 0 && (id === JADE_SEAL
  ? Number.isSafeInteger(Math.round(value * 10)) && Math.abs(value * 10 - Math.round(value * 10)) < 1e-8
  : Number.isSafeInteger(value));
export function createController(ctx, options = {}) {
  const { recordOnly = false, database = LEDGER_DATABASE, getItemName, refreshCachedConfig = false } = options;
  let who = { id: '', nickname: '' }, records = [], instances = new Map(), session = null, loading = false, error = '', configError = '';
  let sessionRecords = [], historyRequested = false;
  const localWrites = new WeakSet();
  let archiveRevision = 0, archiveError = '';
  let defs = new Map(), qifu = null, prayer = null, generation = 0, loadedConfig = false;
  let trackedItems = importantItems(defs);
  function setGoods(config) {
    defs = goodsDefinitions(config);
    trackedItems = importantItems(defs);
  }
  const visibleItems = knots => trackedItems.filter(row => row.name !== '如意结' || knots.active.has(Number(row.ID)));
  let configRetry = null;
  const waitingForConfig = reason => /^等待(?:游戏配置数据就绪|客户端资源版本就绪，请稍后刷新|游戏配置解码器就绪)$/.test(String(reason?.message || reason));
  let watch = null;
  const listeners = new Set(), reconcile = createReconciler(), waiting = [], rewards = [];
  const runtimeKey = Symbol.for('sgs.toolbox.ledger.login');
  const runtime = ctx.window[runtimeKey] ||= { account: '', session: null };
  let lastAccount = runtime.account, inventoryReady = true, currencyReady = true;
  let currencyPending = false, currencySample = null, currencySampleAt = 0;
  let wallet = null;
  function beginCurrencyBaseline() {
    wallet = null;
    currencyReady = false; currencyPending = true; currencySample = null; currencySampleAt = 0;
  }
  function settleCurrencyBaseline() {
    if (!currencyPending) return;
    const count = native.yuanbao(), now = Date.now();
    // A complete post-login wallet notification confirmed by Self is enough
    // even if the bag is still loading or its initial response was missed.
    if (count === null || (wallet !== count && (!inventoryReady || !native.inventoryComplete()))) {
      currencySample = null; currencySampleAt = now; return;
    }
    if (currencySample !== count) { currencySample = count; currencySampleAt = now; return; }
    // Login populates the wallet in stages. Never persist or compare a partial
    // wallet merely because the unrelated bag response has already arrived.
    if (now - currencySampleAt >= 2000) {
      wallet = count;
      currencyReady = true; currencyPending = false;
      ledgerSync?.requestLogin();
    }
  }
  // reportError can restart the plugin. A temporary local read failure is
  // shown by the ledger and daily reading, keeping the loaded rows intact.
  const notify = () => { if (ctx.scope.signal.aborted) return; ctx.reportError?.(error || configError); for (const fn of [...listeners]) fn(); };
  const fail = e => { if (ctx.scope.signal.aborted) return; error = String(e?.stack || e); notify(); };
  const store = options.store || openLedgerStore(ctx.window, ctx.scope, fail, database);
  const archive = recordOnly ? null : watchArchive(ctx, database, (owner, alive) => refreshLocal(owner, alive, true));
  const transport = !recordOnly && typeof ctx.devLedgerSync?.available === 'function' ? ctx.devLedgerSync : null;
  const syncCache = options.syncCache ?? (transport && !transport.readHistory && !options.store ? openLedgerSyncCache(ctx.window, ctx.scope, fail) : undefined);
  const ledgerSync = transport && createLedgerSync(ctx, () => native.account().id, notify, syncCache);
  const bindingKey = id => transport?.cacheKey?.(id);
  let ledgerBinding, bindingCache, releaseInitialCache;
  function resetBinding() {
    // Keep the local archive scan, but let it finish without an obsolete
    // binding's cache read. A rebind starts its own cache lookup below.
    releaseInitialCache?.();
    releaseInitialCache = null;
    bindingCache = null;
    ledgerSync?.reset();
  }
  // A read can precede the next sync tick after disconnecting or rebinding.
  const currentCloud = () => ledgerSync && bindingKey(who.id) === ledgerBinding ? ledgerSync : undefined;
  function checkSyncBinding() {
    const key = bindingKey(who.id);
    if (key === ledgerBinding) return;
    ledgerBinding = key;
    resetBinding();
    if (!key || !ledgerSync) return;
    if (!historyRequested) { readHistory(); return; }
    for (const row of records) ledgerSync.queue(row, true);
    const readCache = transport.readHistory ? ledgerSync.readCloud(who.id) : syncCache?.get(key);
    if (!readCache) return;
    const lookup = bindingCache = {};
    const current = () => bindingCache === lookup && !ctx.scope.signal.aborted &&
      native.account().id === who.id && bindingKey(who.id) === key;
    void readCache.then(cached => {
      if (cached && current()) ledgerSync.restore(cached);
    }, error => { if (current()) fail(error); }).finally(() => {
      if (bindingCache !== lookup || ctx.scope.signal.aborted) return;
      bindingCache = null;
      notify();
      syncLedger();
    });
  }
  function persist(row) {
    localWrites.add(row);
    ledgerSync?.queue(row);
    const current = archiveGuard(row.account, () => true);
    store.put(structuredClone(row)).then(() => {
      if (current()) archive?.committed(row.account);
    }, problem => { if (current()) fail(problem); });
  }
  function add(data) {
    if (!who.id || ctx.scope.signal.aborted) return null;
    const row = { id: uid(ctx.window), account: who.id, session: session.id, at: Date.now(), items: [], ...data };
    records.push(row); sessionRecords.push(row); persist(row); return row;
  }
  function newSession() {
    sessionRecords = [];
    session = { id: uid(ctx.window), at: Date.now(), incomplete: false, currencyGapAt: 0 };
    runtime.account = who.id; runtime.session = session;
    reconcile.reset(); waiting.length = rewards.length = 0;
  }
  // Keep only values confirmed during this account's current login. A read
  // failure can show that value, but must never authorize a new warning.
  const thresholds = new Map();
  let thresholdRevision = 0;
  function threshold(id) {
    id = Number(id);
    const name = defs.get(id)?.name, fallback = defaultThreshold(id, name);
    if (!who.id || !canAlert(id, name)) return { threshold: fallback };
    const previous = thresholds.get(id);
    let unavailable = false, value;
    try {
      value = ctx.settings?.get('threshold:' + who.id + ':' + id, fallback, () => { unavailable = true; });
    } catch { unavailable = true; }
    unavailable ||= !validThreshold(id, value);
    if (unavailable) value = previous?.threshold ?? null;
    if (previous?.threshold === value && previous.thresholdUnavailable === unavailable) return previous;
    const state = { threshold: value, thresholdUnavailable: unavailable };
    thresholds.set(id, state);
    thresholdRevision++;
    return state;
  }
  const downloadStatus = () => transport?.downloadStatus?.(who.id) ?? (transport?.available(who.id) ? 'synced' : 'unbound');
  function showAlerts(count, status) {
    const suffix = status === 'synced' ? ' 云同步已完成，可在详细账本查看流水。'
      : status === 'failed' ? ' 云同步失败，云端流水可能尚未更新。' : '';
    const messages = watch.pendingAlerts.slice(0, count).map(message => message + suffix);
    watch.pendingAlerts = watch.pendingAlerts.slice(count);
    watch.alerts = [...watch.alerts, ...messages];
    for (const message of messages) ctx.notify?.(message);
  }
  function checkAssets() {
    if (recordOnly || !who.id || !session || !ctx.settings || native.account().id !== who.id) return;
    settleCurrencyBaseline();
    if (watch?.session !== session.id) {
      let saved;
      try { saved = ctx.settings.get('balance:' + who.id, {}); }
      catch (e) { error = String(e?.stack || e); ctx.reportError?.(e); return; }
      watch = runtime.watch?.session === session.id && runtime.watch.schema === 2 ? runtime.watch : { schema: 2, session: session.id, previous: saved, latest: { ...saved }, changes: {}, warned: {}, alerts: [] };
      runtime.watch = watch;
      watch.pendingAlerts ??= [];
      // Clear outdated seasonal warnings when restoring a hot-loaded session.
      watch.alerts = watch.alerts.filter(message => !message.startsWith('如意结'));
    }
    const knots = native.knots(qifu), rows = visibleItems(knots), now = Date.now();
    for (const row of rows) {
      const id = Number(row.ID), count = id === YUANBAO ? currencyReady ? native.yuanbao() : null : inventoryReady ? native.count(id) : null;
      if (!Number.isSafeInteger(count) || count < 0) continue;
      if (!(id in watch.changes)) {
        const old = watch.previous[id];
        watch.changes[id] = Number.isSafeInteger(old?.count) && (id !== YUANBAO || old.basis === 'all-yuanbao') ? { previous: old.count, count, delta: count - old.count, at: old.at } : null;
      }
      const expiresAt = knots.expires.get(id);
      if (watch.latest[id]?.count !== count || now - (watch.latest[id]?.at || 0) >= 30000 || id === YUANBAO && watch.latest[id]?.basis !== 'all-yuanbao'
        || watch.latest[id]?.expiresAt !== expiresAt) watch.latest[id] = { count, at: now, ...(id === YUANBAO ? { basis: 'all-yuanbao' } : {}), ...(expiresAt ? { expiresAt } : {}) };
    }
    const jade = watch.changes[JADE_SEAL], shards = watch.changes[JADE_SHARDS];
    const combined = jade && shards ? { previous: (jade.previous * 10 + shards.previous) / 10, count: (jade.count * 10 + shards.count) / 10, delta: (jade.delta * 10 + shards.delta) / 10, at: Math.min(jade.at || 0, shards.at || 0) } : null;
    watch.combined = combined;
    for (const row of rows) {
      const id = Number(row.ID); if (!canAlert(id, row.name)) continue;
      const { threshold: limit, thresholdUnavailable } = threshold(id);
      if (thresholdUnavailable) continue;
      const change = id === JADE_SEAL ? combined : watch.changes[id];
      const fresh = change && Number.isFinite(change.at) && now >= change.at && now - change.at <= 7 * 86400000;
      if (fresh && Number.isFinite(limit) && limit > 0 && -change.delta >= limit && !watch.warned[id]) {
        watch.warned[id] = true;
        const message = (id === JADE_SEAL ? '玉玺合计（含碎片折算）' : row.name) + '较上次在线减少 ' + (-change.delta) + '，上次 ' + change.previous + ' → 本次 ' + change.count + '，已达到阈值 ' + limit + '，请立即检查账号与物品使用情况。';
        watch.pendingAlerts.push(message);
      }
    }
    if (watch.pendingAlerts.length) {
      const status = downloadStatus();
      if (status === 'unbound' || status === 'failed') showAlerts(watch.pendingAlerts.length, status);
    }
    for (const id of Object.keys(watch.latest)) {
      if (isOtherJadeSeal(id, defs.get(Number(id))?.name)) delete watch.latest[id];
    }
    const serialized = JSON.stringify(watch.latest);
    if (watch.serialized !== serialized && !(watch.retryAt > now)) {
      const key = 'balance:' + who.id, expected = watch;
      const failed = e => {
        if (ctx.scope.signal.aborted || watch !== expected || native.account().id !== who.id) return;
        watch.serialized = null; watch.retryAt = Date.now() + 30000;
        fail(e);
      };
      try {
        ctx.settings.set(key, watch.latest);
        watch.serialized = serialized;
        ctx.settings.whenSaved?.(key)?.catch(failed);
      } catch (e) { failed(e); }
    }
  }
  function seed() {
    if (!inventoryReady) { instances.clear(); return; }
    const snap = native.snapshot();
    instances = new Map(snap.instances.map(i => [i.id, i]));
  }
  function sync() {
    const next = native.account();
    if (next.id === who.id) { who = next; return; }
    resetBinding();
    thresholds.clear();
    who = next; watch = null; records = []; instances.clear(); waiting.length = rewards.length = 0; reconcile.reset(); loading = false; error = ''; generation++;
    sessionRecords = []; historyRequested = false; archiveError = '';
    archive?.reset(who.id);
    ledgerBinding = bindingKey(who.id);
    if (!who.id) { session = null; runtime.account = ''; runtime.session = null; notify(); return; }
    // A changed account cannot reuse the previous account's still-mounted bag
    // or currency model. Wait for its own incoming baseline/notification.
    const requireBaseline = Boolean(lastAccount && (lastAccount !== who.id || !(session || runtime.session)));
    if (requireBaseline) { inventoryReady = false; beginCurrencyBaseline(); }
    else if (!lastAccount) inventoryReady = currencyReady = true;
    if (!native.inventoryComplete()) beginCurrencyBaseline();
    wallet = currencyReady ? native.yuanbao() : null;
    lastAccount = who.id;
    const resume = runtime.account === who.id && runtime.session;
    if (resume) session = runtime.session; else newSession();
    seed();
    // A new unbound session needs no old rows on the HUD. Read the archive
    // only for details, resuming the same session, export or synchronization.
    if (resume || ledgerBinding || options.store || recordOnly) readHistory();
    notify();
  }
  function readHistory() {
    if (historyRequested || !who.id) return;
    historyRequested = true;
    archive?.start();
    const expected = generation, id = who.id, cacheKey = bindingKey(id); loading = true;
    // Read the last committed download even if the first network request fails.
    const local = cacheKey && (transport.readHistory ? ledgerSync.readCloud(id) : syncCache?.get(cacheKey));
    const released = local && new Promise(resolve => { releaseInitialCache = resolve; });
    const initial = releaseInitialCache;
    const cache = local && Promise.race([local, released]);
    Promise.allSettled([store.list(id), cache]).then(([saved, cached]) => {
      if (ctx.scope.signal.aborted || generation !== expected) return;
      // Observe the transition now. Otherwise a short logout between ticks
      // leaves the original account stuck waiting for a discarded read.
      if (native.account().id !== id) { sync(); return; }
      const merged = new Map((saved.value || []).filter(row => row.account === id).map(r => [r.id, r])); for (const r of records) merged.set(r.id, r);
      records = [...merged.values()].sort((a, b) => a.at - b.at); loading = false;
      sessionRecords = records.filter(row => row.session === session.id);
      // Binding can finish while the initial archive scan is still pending.
      if (ledgerSync && (ledgerBinding || !transport.cacheKey)) for (const row of records) ledgerSync.queue(row, true);
      const current = initial === releaseInitialCache && cacheKey === bindingKey(id);
      releaseInitialCache = null;
      if (current && cached.value) ledgerSync?.restore(cached.value);
      archiveError = saved.status === 'rejected' ? readError(saved.reason) : '';
      archive?.loaded();
      if (current && cached.reason) fail(cached.reason);
      else notify();
      syncLedger();
    }).catch(e => { if (generation === expected) { loading = false; fail(e); } });
  }
  function archiveGuard(owner, alive) {
    const stamp = generation;
    return () => !ctx.scope.signal.aborted && alive() && !!owner && owner === who.id &&
      generation === stamp && native.account().id === owner;
  }
  function readError(problem) {
    return '未能重新读取本机账本，当前页面可能缺少其他窗口的流水。请稍后再打开。\n' + (problem?.stack || String(problem));
  }
  // Re-read committed rows for this account while keeping live in-memory
  // observations, including those whose writes are still pending.
  function mergeLocal(snapshot, owner) {
    const merged = new Map(records.map(row => [row.id, row]));
    let changed = false;
    for (const row of snapshot) {
      if (row.account !== owner) continue;
      const current = merged.get(row.id);
      // A reconciliation may update an old row without changing its id.
      if (current && (localWrites.has(current) || JSON.stringify(current) === JSON.stringify(row))) continue;
      merged.set(row.id, row);
      changed = true;
    }
    if (!changed) return false;
    records = [...merged.values()].sort((a, b) => a.at - b.at);
    sessionRecords = records.filter(row => row.session === session?.id);
    return true;
  }
  async function refreshLocal(owner, alive, background = false) {
    const current = archiveGuard(owner, alive), revision = archiveRevision;
    if (!current() || loading || !historyRequested) return false;
    let snapshot;
    try { snapshot = await store.list(owner); }
    catch (problem) {
      if (!background) throw problem;
      if (current() && revision === archiveRevision) {
        const message = readError(problem);
        if (archiveError !== message) { archiveError = message; notify(); }
      }
      return false;
    }
    if (!current() || revision !== archiveRevision || !snapshot) return false;
    if (!background) archiveRevision++;
    const changed = mergeLocal(snapshot, owner), recovered = !!archiveError;
    archiveError = '';
    if (changed || recovered) notify();
    return true;
  }
  async function restoreLocal({ owner, rows }, alive) {
    const current = archiveGuard(owner, alive);
    if (!current() || loading || !historyRequested || !store.insertMissing ||
      rows.some(row => row.account !== owner || row.restoredLocally !== true))
      throw Error('请等待本号账本读取完成。');
    const known = new Set(records.map(row => row.id));
    for (const row of currentCloud()?.events() || []) known.add(row.id);
    archiveRevision++;
    const result = await store.insertMissing(rows.filter(row => !known.has(row.id)), owner, current);
    if (!result?.snapshot) throw Error('账本已关闭。');
    archiveRevision++;
    if (current()) {
      mergeLocal(result.snapshot, owner);
      archiveError = '';
      if (result.inserted) archive?.committed(owner);
      notify();
    }
    return result.inserted;
  }
  const itemName = id => defs.get(Number(id))?.name || getItemName?.(id);
  function metadata(id) { return { id, name: itemName(id) || (id === YUANBAO ? '元宝' : `物品 ${id}`) }; }
  const canRecordItem = ({ id, name }) => !isOtherJadeSeal(id, itemName(id) || name);
  function changes(source, stream, items, extra = {}) {
    if (!items.every(i => integer(i.id) && i.id > 0 && Number.isSafeInteger(i.delta))) throw new Error('物品变动字段无效，账本可能有缺口');
    const tracked = items.filter(canRecordItem);
    if (items.length && !tracked.length) return null;
    // Only wallet notifications can record currency. Ignore duplicate item hints.
    items = tracked.filter(i => i.delta && (source === 'DbsCUpdatauserYaunbaoNtf' || i.id !== YUANBAO));
    const id = uid(ctx.window), at = Date.now(), result = source === 'DbsCUpdatauserYaunbaoNtf' ? { items, changes: [] } : reconcile.accept(stream, items, at, id);
    for (const correction of result.changes) {
      const row = sessionRecords.find(r => r.id === correction.recordId); if (!row) continue;
      let left = correction.delta;
      for (const item of row.items) if (item.id === correction.id && Math.sign(item.delta) === Math.sign(left)) {
        const amount = Math.sign(left) * Math.min(Math.abs(item.delta), Math.abs(left)); item.delta -= amount; left -= amount;
      }
      row.items = row.items.filter(i => i.delta); row.reconciled = true; persist(row);
    }
    if (!result.items.length && !extra.prayerReward) return null;
    return add({ id, at, kind: 'goods', source, ...extra, items: result.items.map(i => ({ ...metadata(i.id), delta: i.delta })) });
  }
  function gap(message = '消息有缺口，期间收入与消耗无法恢复。', affectsWallet = true) {
    sync(); if (!session) return;
    if (affectsWallet) {
      session.currencyGapAt = Date.now();
      wallet = null;
    }
    session.incomplete = true; reconcile.reset(); seed();
    add({ kind: 'notice', source: '记录缺口', note: message }); notify();
  }
  function pair() {
    const now = Date.now();
    for (const queue of [waiting, rewards]) while (queue.length && now - queue[0].at > 15000) queue.shift();
    // No transaction ID exists on goods hints. Only link an unambiguous single
    // candidate on both streams, and preserve the correlation basis in the log.
    if (waiting.length !== 1 || rewards.length !== 1) return;
    const draw = waiting.shift(), reward = rewards.shift();
    draw.prayer.matched = true; draw.rewards = reward.items.filter(i => i.delta > 0).map(i => ({ ...i }));
    draw.correlation = '15 秒内唯一成功回包与唯一祈愿台奖励通知'; reward.linkedPrayer = draw.id;
    persist(draw); persist(reward);
  }
  function accept(type, data, sender) {
    sync(); if (!who.id || sender.id !== who.id) return;
    if (type === 'ClientLoginRep') {
      if (data.id !== who.id) return;
      newSession(); inventoryReady = false; beginCurrencyBaseline(); seed(); add({ kind: 'notice', source: type, note: '本次登录开始；仅统计插件观察到的变动。' });
      ledgerSync?.requestLogin();
    } else if (type === 'DbsCcUserGoodslistRep') {
      // Initial/list refresh is a baseline, never income.
      inventoryReady = true;
      for (const i of data.instances) instances.set(i.id, i);
    } else if (type === 'DbsCcUserGoodshintNtf') {
      const row = changes(type, 'hint', data.items, { type: data.type, giver: data.giver, prayerReward: data.type === 2010 });
      if (row?.prayerReward) { rewards.push(row); pair(); }
    } else if (type === 'DbsCcUpdategoodsAttribNtf') {
      if (!integer(data.id) || !integer(data.count)) throw new Error('实例数量无效');
      const old = instances.get(data.id);
      if (old) { changes(type, 'instance', [{ id: old.base, delta: data.count - old.count }]); instances.set(data.id, { ...old, count: data.count }); }
      else gap(itemGaps.count, false);
    } else if (type === 'DbsCcUserDelgoodsNtf') {
      if (data.result !== 1) return;
      const removed = [];
      let missing = false;
      for (const id of data.ids) { const old = instances.get(id); if (old) { removed.push({ id: old.base, delta: -old.count }); instances.delete(id); } else missing = true; }
      changes(type, 'instance', removed);
      if (missing) gap(itemGaps.remove, false);
    } else if (type === 'DbsCUpdatauserYaunbaoNtf') {
      // Each complete packet describes the new wallet, including bound and
      // time-limited currency. Never also book ChangeYB for the same packet.
      let delta = data.delta;
      if (integer(data.total)) {
        if (currencyPending) delta = wallet !== null && data.total - wallet === delta ? delta : 0;
        else if (wallet !== null) delta = data.total - wallet;
        else if (!Number.isSafeInteger(delta)) delta = 0;
        wallet = data.total;
      } else {
        if (!Number.isSafeInteger(delta)) throw new Error('元宝变动字段无效');
        wallet = wallet !== null && integer(wallet + delta) ? wallet + delta : null;
      }
      if (delta) changes(type, 'currency', [{ id: YUANBAO, delta }], { type: data.why });
    } else if (type === 'decodeClientSecretExploreRep') {
      if (data.result !== 0) { add({ kind: 'notice', source: type, note: `祈愿台请求失败，错误码 ${data.result}，不计入次数。` }); }
      else if (integer(data.secId) && data.secId > 0 && integer(data.times) && data.times > 0) {
        const config = prayer?.root?.Common?.find(r => Number(r.Id) === data.secId), itemId = Number(String(config?.Itemid || '').split(',')[0]) || null;
        const row = add({ kind: 'prayer', source: type, prayer: { secId: data.secId, times: data.times, itemId,
          name: config?.Name || `龙珠（活动 ${data.secId}）`, matched: false }, rewards: [] }); waiting.push(row); pair();
      } else gap(itemGaps.prayer, false);
    }
    checkAssets(); notify();
  }
  const native = createNative(ctx, accept, detail => {
    // A projection failure or overflow discards the entire observer batch,
    // whereas a failed consumer only loses that particular notification.
    if (detail?.reason === 'consume' && (detail.type?.startsWith('DbsCc') || detail.type === 'decodeClientSecretExploreRep'))
      gap(itemGaps.invalid, false);
    else gap();
  });
  let cachedGoods;
  function readCachedGoods() {
    const goods = read(() => ctx.game.getConfigData('sys_gs_dbs_fs_goodsbaseinfo'));
    if (goods && goods !== cachedGoods) {
      setGoods(goods);
      cachedGoods = goods;
    }
    prayer ||= read(() => ctx.game.getConfigData('ff_tiangong'));
    qifu ||= read(() => ctx.game.getConfigData('ff_qifu_new'));
  }
  readCachedGoods();
  let metrics = '';
  sync(); checkAssets();
  function syncLedger(manual = false) {
    checkSyncBinding();
    if (!ledgerSync || !who.id || !transport.available(who.id) || loading || bindingCache || ledgerSync.view().busy) return;
    const activeWatch = watch, pendingAlerts = activeWatch?.pendingAlerts;
    const status = pendingAlerts?.length ? downloadStatus() : undefined;
    if (!manual && status === 'pending') return;
    const alertCount = status === 'synced' ? pendingAlerts.length : 0;
    if (!manual && !ledgerSync.due()) {
      if (!alertCount) return;
      ledgerSync.requestLogin();
    }
    const knots = native.knots(qifu), now = Date.now();
    const balances = visibleItems(knots).map(({ ID, name }) => {
      const id = Number(ID);
      if (name === '如意结' && !(watch?.latest[id]?.expiresAt > now)) return null;
      return projectLedgerBalance({ ...watch?.latest[id], id, name });
    }).filter(Boolean);
    const profile = projectLedgerProfile(who.id, who.nickname, session);
    const knotWindow = knots.confirmed && inventoryReady && native.inventoryComplete() ? { at: now, active: [...knots.active] } : undefined;
    const transfer = ledgerSync.run(who.id, balances, manual, { profile: profile ?? undefined, knotWindow });
    void transfer.then(result => {
      if (!result || !alertCount || ctx.scope.signal.aborted || watch !== activeWatch || watch.session !== session?.id
        || watch.pendingAlerts !== pendingAlerts || native.account().id !== who.id) return;
      const status = downloadStatus();
      if (status === 'pending' || status === 'unbound') return;
      showAlerts(alertCount, status === 'failed' ? status : result);
      notify();
    });
    return transfer;
  }
  ctx.scope.interval(() => {
    sync();
    if (recordOnly || refreshCachedConfig) readCachedGoods();
    if (recordOnly) { settleCurrencyBaseline(); return; }
    checkAssets(); const knots = native.knots(qifu), next = JSON.stringify([who.id, currencyReady, inventoryReady, native.yuanbao(), [...knots.active], knots.known,
      visibleItems(knots).map(row => [row.ID, native.count(Number(row.ID))]), watch?.alerts, thresholdRevision]);
    if (metrics !== next) { metrics = next; notify(); }
    syncLedger();
  }, 1000);
  if (transport?.localBackup) ctx.scope.listen(ctx.window, BACKUP_RESTORED, () => {
    ledgerSync.requestLogin();
    syncLedger();
  });
  if (transport?.readHistory) ctx.scope.listen(ctx.window, SYNC_HISTORY_UPDATED, event => {
    if (event.detail?.includes('ledger')) void ledgerSync.readCloud(who.id)?.catch(fail);
  });
  ctx.scope.add(() => {
    if (session) { session.incomplete = true; session.currencyGapAt = Date.now(); }
    listeners.clear(); thresholds.clear();
  });
  async function load(force = false) {
    if (ctx.scope.signal.aborted || loadedConfig && !force || loadingConfig) return;
    if (configRetry) { configRetry(); configRetry = null; }
    loadingConfig = true; notify();
    const files = ['sys_gs_dbs_fs_goodsbaseinfo', 'ff_qifu_new', 'ff_tiangong'];
    const results = await Promise.allSettled(files.map(file => ctx.game.loadConfigData(file)));
    if (ctx.scope.signal.aborted) return;
    const waiting = results.some(r => r.status === 'rejected' && waitingForConfig(r.reason));
    configError = results.flatMap((r, i) => r.status === 'rejected' && !waitingForConfig(r.reason) ? [`${files[i]}：${r.reason?.stack || r.reason}`] : []).join('\n');
    if (results[0].status === 'fulfilled') setGoods(results[0].value);
    if (results[1].status === 'fulfilled') qifu = results[1].value;
    if (results[2].status === 'fulfilled') prayer = results[2].value;
    loadingConfig = false; loadedConfig = !configError && !waiting; checkAssets(); notify();
    if (waiting) {
      const timer = ctx.scope.timeout(() => { configRetry = null; void load(); }, 2000);
      configRetry = () => clearTimeout(timer);
    }
  }
  let loadingConfig = false;
  function balances(knots) {
    const cloud = currentCloud();
    return visibleItems(knots).map(row => ({ ...row, count: !who.id ? null : row.ID === YUANBAO
      ? currencyReady ? native.yuanbao() : null : inventoryReady ? native.count(Number(row.ID)) : null,
    syncedBalance: cloud?.balance(Number(row.ID)), comparison: watch?.changes[row.ID] || null, ...threshold(row.ID),
    icon: native.icon(Number(row.ID), row.PicID) }));
  }
  // A read request must never start a sync, migration or alert.
  async function localArchive(owner) {
    const current = archiveGuard(owner, () => true);
    if (!current()) return null;
    const index = new Map();
    let incomplete = false;
    try {
      for (const row of await store.list(owner)) if (row.account === owner) index.set(row.id, row);
    } catch { incomplete = true; }
    if (!current()) return null;
    for (const row of records) if (row.account === owner) index.set(row.id, row);
    for (const row of currentCloud()?.events() || []) {
      if (!index.has(row.id) && (!row.account || row.account === owner)) index.set(row.id, { ...row, account: owner, synced: true });
    }
    return { owner, records: [...index.values()], incomplete, defs };
  }
  function namedItems(items) {
    return (items || []).filter(canRecordItem).map(i => ({ ...i, name: defs.get(i.id)?.name || i.name || metadata(i.id).name }));
  }
  function hydrateRows(rows) {
    const hydrated = [];
    for (const row of rows) {
      const items = namedItems(row.items);
      if (row.kind === 'goods' && row.items?.length && !items.length) continue;
      const record = { ...row, items };
      if (row.prayer) {
        const config = prayer?.root?.Common?.find(c => Number(c.Id) === row.prayer.secId);
        record.rewards = namedItems(row.rewards);
        record.prayer = { ...row.prayer, name: config?.Name || row.prayer.name,
          itemId: Number(String(config?.Itemid || '').split(',')[0]) || row.prayer.itemId };
      }
      hydrated.push(record);
    }
    return hydrated;
  }
  return {
    readThreshold(id, owner) {
      if (!owner || ctx.scope.signal.aborted || owner !== who.id || native.account().id !== owner) return null;
      return threshold(id).threshold;
    },
    setThreshold(id, value, owner = who.id) {
      if (ctx.scope.signal.aborted || owner !== who.id || native.account().id !== owner) return false;
      if (!who.id || !canAlert(id, defs.get(Number(id))?.name) || !validThreshold(id, value) || id === JADE_SHARDS) return false;
      ctx.settings.set('threshold:' + who.id + ':' + id, value);
      if (who.id !== owner || native.account().id !== owner || ctx.scope.signal.aborted) return false;
      thresholds.set(Number(id), { threshold: value, thresholdUnavailable: false });
      checkAssets(); notify(); return true;
    },
    getAlerts() { return watch?.alerts || noAlerts; },
    syncLedger() { sync(); checkAssets(); syncLedger(true); },
    knotBalance(round) {
      if (!who.id || native.account().id !== who.id) return null;
      const id = Number(qifu?.root?.Common?.find(row => Number(row.Id) === round)?.exgoodsid);
      return defs.get(id)?.name === '如意结' ? { id, count: native.count(id) } : null;
    },
    async uploadLedger(account) {
      sync();
      if (!account || who.id !== account) throw new Error('当前账号已变更');
      checkAssets();
      const result = await syncLedger(true);
      const view = ledgerSync?.view();
      if (native.account().id !== account) throw new Error('当前账号已变更');
      if (result === 'failed') throw new Error(view.error || '账本上传失败');
      if (result !== 'synced') throw new Error('账本暂不可上传，请稍后重试');
      return view.status;
    },
    dismissAlerts() { if (watch) watch.alerts = noAlerts; notify(); },
    load, subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    restoreLocal, refreshLocal,
    refreshOnOpen() { archive?.open(); },
    assets() {
      return assetOverview(native, who.id, inventoryReady, currencyReady, () => visibleItems(native.knots(qifu)));
    },
    localArchive,
    async screenSnapshot(owner, alive) {
      const current = archiveGuard(owner, alive);
      const snapshot = await localArchive(owner);
      if (!snapshot || !current()) return null;
      const knots = native.knots(qifu), at = Date.now(), amounts = [];
      for (const { ID, name, count, syncedBalance } of balances(knots)) {
        const id = Number(ID);
        if (integer(count)) amounts.push({ id, name, count, at, expiresAt: knots.expires.get(id) });
        else if (integer(syncedBalance?.count)) amounts.push({ ...syncedBalance, id, name });
      }
      const warning = [snapshot.incomplete && '未能重新读取本机历史，仅显示当前已加载的流水。',
        session?.incomplete && '本次登录记录曾中断，收支可能不完整。', error].filter(Boolean).join('\n');
      return { records: hydrateRows(snapshot.records).filter(row => row.kind !== 'goods' || row.items.length || row.prayerReward || row.type === 2010),
        balances: amounts, warning };
    },
    inventorySize() {
      if (!who.id || native.account().id !== who.id || !inventoryReady || !native.inventoryComplete()) return { status: 'unknown' };
      const snap = native.snapshot();
      if (!snap.complete || native.account().id !== who.id) return { status: 'unknown' };
      const present = snap.instances.filter(entry => entry.count > 0);
      return { status: 'ok', types: new Set(present.map(entry => entry.base)).size, stacks: present.length };
    },
    daily() {
      sync(); readHistory();
      const now = Date.now(), { from } = todayRange(now);
      const today = records.filter(row => row.at >= from && row.at <= now);
      for (const row of currentCloud()?.events() || []) {
        if (row.at >= from && row.at <= now) today.push({ ...row, account: who.id });
      }
      const result = dailyYuanbao({ who, session, loading, error: error || archiveError, records: today }, native.account().id, now);
      if (currencyReady && (result.status === 'empty' || result.status === 'incomplete')) result.balance = native.yuanbao();
      return result;
    },
    summary() {
      sync(); checkAssets();
      return { who, alerts: watch?.alerts || noAlerts, items: balances(native.knots(qifu)), loading, error: error || archiveError || configError };
    },
    view({ currentOnly = false } = {}) {
      sync(); checkAssets(); checkSyncBinding();
      if (!currentOnly) readHistory();
      const hydrated = hydrateRows(currentOnly ? sessionRecords : records);
      const current = currentOnly ? hydrated : hydrated.filter(r => r.session === session?.id);
      const sum = totals(current), knots = native.knots(qifu);
      if (!currentOnly && ledgerSync) {
        const localIds = new Set(records.map(row => row.id));
        for (const row of ledgerSync.events()) {
          if (localIds.has(row.id)) continue;
          const items = namedItems(row.items);
          if (row.kind === 'goods' && !items.length) continue;
          hydrated.push({ ...row, account: who.id, items, synced: true,
            ...(row.kind === 'prayer' ? { rewards: [] } : row.type === 2010 ? { prayerReward: true } : {}) });
        }
      }
      return { who, session, records: hydrated, alerts: watch?.alerts || noAlerts, jadeComparison: watch?.combined || null,
        loading, loadingConfig, error: error || archiveError || configError, archiveUnavailable: !!archiveError, knotsKnown: knots.known,
        sync: ledgerSync ? { ...ledgerSync.view(), bound: Boolean(who.id && transport.available(who.id)) } : undefined,
        items: balances(knots).map(row => ({ ...row, ...(sum.get(Number(row.ID)) || { income: 0, expense: 0 }) })),
        prayers: prayerSummary(current), unmatched: current.filter(r => r.prayerReward && !r.linkedPrayer),
      };
    },
  };
}
