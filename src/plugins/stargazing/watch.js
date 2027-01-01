import { readSchedule } from './report.js';
import { announced, createNoticeReader } from './notices.js';
import { watchCatalogue } from './catalogue-watch.js';

const INTERVAL = 5 * 60000;
const identity = item => item.id || item.name;

// Count occurrences per reward, not the total number of cards. Dropping an
// option, changing the price/limit or moving a row must not create an addition.
export function compareRows(rows, previous) {
  const known = new Set(previous?.keys), unread = new Set(previous?.unread);
  const keys = [], nextUnread = [], added = new Set(), marked = new Set(), counts = new Map();
  for (const row of rows) {
    const offer = row.category === '兑换' || row.category === '商城' || row.category === '皮肤';
    const group = [row.start, row.category, row.group, offer ? '' : row.name, (row.costs || []).map(identity).sort()];
    // A task or mode may remain after its last listed reward disappears.
    for (const item of offer ? row.items : [null, ...row.items]) {
      const base = JSON.stringify([...group, item && identity(item)]);
      const ordinal = counts.get(base) || 0;
      counts.set(base, ordinal + 1);
      const key = base + ':' + ordinal;
      keys.push(key);
      const fresh = !!previous && !known.has(key);
      if (fresh) added.add(row);
      if (fresh || unread.has(key)) {
        marked.add(row);
        nextUnread.push(key);
      }
    }
  }
  return { snapshot: { keys: keys.sort(), unread: nextUnread.sort() }, added, marked };
}

export function watchStars(ctx, updateBadge, openReport, openCatalogue) {
  const { scope, game, storage } = ctx;
  const notices = createNoticeReader(game);
  const account = () => ctx.native.account().id;
  const compact = ctx.ui.registerCompactSummary();
  let owner = '', pending, state, view, retryAt = 0, retries = 0, deadline, dismiss;
  const storageKey = () => 'account:' + owner + ':stars-v1';
  let stars = 0, changes = 0, summary = '';
  const catalogue = watchCatalogue(ctx, INTERVAL, (count, message) => {
    changes = count;
    if (!count || message) summary = message || '';
    badge(stars, message);
  });
  function badge(count, alert) {
    stars = count;
    updateBadge(stars, changes);
    const items = [];
    if (stars) items.push({ label: '观星', value: '+' + stars, detail: '打开自助观星，新增 ' + stars + ' 条', onClick: openReport });
    if (changes) items.push({ label: '武将与皮肤', value: '+' + changes, detail: '查看武将、皮肤和技能的变化', onClick: openCatalogue });
    compact(items);
    if (!items.length || alert) { dismiss?.(); dismiss = undefined; }
    if (alert) {
      // The shell has only one toast. Keep both alerts visible when a single
      // login finds an activity and a catalogue change at the same time.
      const text = [stars && '观星新增 ' + stars + ' 条', changes && (summary || '武将与皮肤 ' + changes + ' 条')].filter(Boolean).join(' · ');
      dismiss = ctx.notify(text + '，前往「工具 → 自助观星」查看', {
        actionText: text + '，点击查看', onClick: changes ? openCatalogue : openReport,
      });
    }
  }
  function track() {
    if (!owner || state.missing.length) return;
    const key = storageKey();
    const old = storage.get(key, null);
    const previous = Array.isArray(old?.keys) && Array.isArray(old.unread) ? old : null;
    const { snapshot, added, marked } = compareRows(state.rows, previous);
    if (view) snapshot.unread = [];
    try {
      if (JSON.stringify(previous) !== JSON.stringify(snapshot)) storage.set(key, snapshot);
      ctx.reportError?.('');
    } catch (error) {
      ctx.reportError?.('观星提醒未能保存：' + error.message);
      return;
    }
    state.marked = marked;
    badge(view ? 0 : marked.size, !view && added.size);
  }
  function schedule() {
    ctx.window.clearTimeout(deadline);
    if (!state?.rows || (!owner && !view)) return;
    const next = Math.min(state.checked + INTERVAL, state.rows[0]?.start ?? Infinity);
    deadline = ctx.window.setTimeout(tick, Math.max(1, next - Date.now()));
  }
  function cancel() {
    pending?.abort();
    pending = undefined;
    ctx.window.clearTimeout(deadline);
  }
  function changeAccount(next) {
    cancel();
    owner = next;
    retryAt = retries = 0;
    state = null;
    badge(0);
    catalogue.tick(next);
    if (owner || view) void load();
  }
  function tick() {
    if (scope.signal.aborted) return;
    const next = account();
    if (owner !== next) return changeAccount(next);
    catalogue.tick(next);
    if (pending || (!owner && !view)) return;
    const now = Date.now();
    if (state?.rows?.[0]?.start <= now) {
      state.rows = state.rows.filter(row => row.start > now);
      track();
      view?.(state);
      schedule();
    }
    if (ctx.document.hidden) return;
    if ((retryAt && now >= retryAt) || (state?.rows && now >= state.checked + INTERVAL)) void load();
  }
  async function load(force = false) {
    if (pending || scope.signal.aborted) return;
    const next = account();
    if (next !== owner) return changeAccount(next);
    ctx.window.clearTimeout(deadline);
    retryAt = 0;
    const request = pending = new AbortController();
    const active = () => pending === request && !scope.signal.aborted && owner === account();
    state = { message: '正在读取游戏配置并核对官网公告…' };
    view?.(state);
    try {
      const [report, docs] = await Promise.all([
        readSchedule(game, request.signal),
        notices(request.signal, force, (i, total) => {
          if (!active()) return;
          state.message = '正在核对官网公告 ' + i + ' / ' + total;
          view?.(state);
        }),
      ]);
      if (!active()) return;
      const checked = Date.now();
      state = { checked, articleCount: docs.length, missing: report.missing, prizes: report.prizes, upgrade: report.upgrade,
        rows: report.rows.filter(r => r.start > checked && !announced(r, docs, checked)) };
      if (!report.missing.length) retries = 0;
      track();
      schedule();
    } catch (error) {
      if (!active()) return;
      request.abort();
      state = { failure: error?.message || '读取失败' };
    } finally {
      if (pending === request) {
        pending = undefined;
        if (!scope.signal.aborted && owner === account()) {
          if (owner && (state.failure || state.missing?.length) && retries < 2) {
            retryAt = Date.now() + [10000, 30000][retries++];
          }
          view?.(state);
        }
      }
    }
  }

  scope.add(() => { cancel(); dismiss?.(); });
  scope.interval(tick, 1000);
  scope.listen(ctx.document, 'visibilitychange', tick);
  tick();
  return {
    catalogue,
    refresh: () => { void catalogue.refresh(); return load(true); },
    open(render) {
      view = render;
      const next = account();
      if (owner !== next) changeAccount(next);
      else if (pending) view(state);
      else if (owner && state?.rows && Date.now() < state.checked + INTERVAL) {
        const now = Date.now();
        state.rows = state.rows.filter(row => row.start > now);
        track();
        view(state);
        schedule();
      } else void load();
      return () => {
        view = null;
        if (!owner) { cancel(); state = null; }
      };
    },
  };
}
