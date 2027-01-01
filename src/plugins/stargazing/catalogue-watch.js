import { openRecordTable } from '../../shared/indexed-records.js';
import { catalogueSnapshot, compareCatalogue } from './catalogue.js';

const tables = ['character', 'cha_gs_dbs_fs_skininfo', 'cha_spell'];

export function catalogueSummary(rows) {
  return ['新武将', '新皮肤', '技能变更'].flatMap(kind => {
    const count = rows.filter(row => row.kind === kind).length;
    return count ? [kind + ' ' + count] : [];
  }).join(' · ');
}

// Keep the large snapshot out of localStorage. Compare and advance it with
// the last visible batch in one transaction, even when two tabs log in.
export function watchCatalogue(ctx, interval, update) {
  const { scope, game } = ctx;
  let db, owner, pending, view, nextCheck, retries, reading;
  let state = {};
  const account = () => ctx.native.account().id;
  const current = user => !scope.signal.aborted && owner === user && account() === owner;
  const database = () => db ??= openRecordTable(ctx.window, scope, 'sgs-toolbox-stargazing-v1');
  const transaction = (key, work) => {
    return database().transaction('readwrite', (store, read, done) => {
      read(store.get(key), summary => work(summary, store, read, done));
    });
  };
  const keyOf = value => ctx.storage.prefix + 'account:' + value + ':catalogue-v1';

  function show() {
    if (!view) return;
    view(state);
    if (!state.unread || reading) return;
    const user = owner, key = keyOf(user), shown = state;
    const task = reading = transaction(key, (latest, store, read, done) => {
      if (!current(user) || latest?.revision !== shown.revision) return;
      if (latest.unread) store.put({ ...latest, unread: 0 }, key);
      done(true);
    });
    task.then(saved => {
      if (saved && current(user) && state === shown) {
        state.unread = 0;
        update(0);
      }
    }, error => {
      if (current(user) && state === shown) {
        state.failure = '未能保存已读状态：' + error.message;
        view?.(state);
      }
    }).finally(() => {
      if (reading === task) {
        reading = null;
        if (state !== shown) show();
      }
    });
  }

  async function load() {
    if (!owner || pending || !current(owner)) return;
    const user = owner, key = keyOf(user);
    const request = pending = new AbortController();
    const active = () => pending === request && current(user);
    view?.({ ...state, loading: true });
    try {
      const version = /^\d{10}$/.test(ctx.window.resourceVersion) ? String(ctx.window.resourceVersion) : '';
      const configs = await Promise.all(tables.map(name => game.loadConfigData(name, { signal: request.signal })));
      if (!active()) return;
      const snapshot = catalogueSnapshot(...configs);
      const result = await transaction(key, (last, store, read, done) => {
        if (!active()) return;
        read(store.get(key + ':data'), previous => {
          if (!active()) return;
          if (!!last !== !!previous || (last && !Array.isArray(last.rows))) throw new Error('本机快照不完整，已保留原记录');
          if (last?.version && version && version < last.version) {
            throw new Error('当前页面的资源版本较旧，请重新进入游戏');
          }
          if (previous && ['generals', 'skins', 'skills'].some(field =>
            previous[field].size >= 100 && snapshot[field].size < previous[field].size * 0.9)) {
            throw new Error('图鉴配置比上次减少超过一成，已暂停更新快照');
          }
          const rows = compareCatalogue(previous, snapshot);
          const checked = Date.now();
          for (const row of rows) { row.from = last.checked; row.at = checked; }
          const summary = {
            checked, version: version || last?.version || '', generals: snapshot.generals.size, skins: snapshot.skins.size,
            revision: (last?.revision || 0) + Number(rows.length > 0),
            rows: rows.length ? [...rows, ...(last.unread ? last.rows : [])] : last?.rows || [],
            unread: (last?.unread || 0) + rows.length,
          };
          if (!previous || rows.length || summary.version !== last.version ||
              summary.generals !== last.generals || summary.skins !== last.skins) store.put(snapshot, key + ':data');
          store.put(summary, key);
          done({ summary, rows });
        });
      });
      if (!active() || !result) return;
      state = result.summary;
      retries = 0;
      nextCheck = Date.now() + interval;
      update(state.unread, !view && catalogueSummary(result.rows));
    } catch (error) {
      if (!active()) return;
      request.abort();
      nextCheck = Date.now() + ([10000, 30000][retries++] || interval);
      // A broken config must not hide an unread batch after a reload.
      if (!state.checked) {
        const last = await database().transaction('readonly', (store, read, done) => read(store.get(key), done)).catch(() => null);
        if (!active()) return;
        if (Array.isArray(last?.rows)) { state = last; update(last.unread); }
      }
      state = { ...state, failure: error.message || '快照核对失败' };
    } finally {
      if (pending === request) {
        pending = null;
        if (current(user)) show();
      }
    }
  }
  scope.add(() => pending?.abort());
  function tick(next) {
    if (next !== owner) {
      pending?.abort();
      pending = reading = null;
      owner = next;
      retries = 0;
      state = {};
      update(0);
      if (owner) void load();
      else show();
    } else if (next && !ctx.document.hidden && Date.now() >= nextCheck) void load();
  }
  return {
    tick, refresh: load,
    open(render) {
      view = render;
      tick(account());
      if (pending) view({ ...state, loading: true });
      else show();
      return () => { view = null; };
    },
  };
}
