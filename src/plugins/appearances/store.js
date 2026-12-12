import { openRecordTable, readRows, writeRows } from '../../shared/indexed-records.js';

const fields = ['records', 'matches'];
const empty = () => ({ schema: 1, records: [], matches: [] });

export function openAppearanceStore(ctx, validate) {
  const { transaction, range, keepUntilSaved } = openRecordTable(ctx.window, ctx.scope, 'sgs-toolbox-appearances-v1');
  const { storage, prefix } = ctx.storage;
  const keyOf = id => prefix + 'account:' + id + ':records-v1';
  const writes = new Map();
  function readAccount(key) {
    return transaction('readonly', (store, read, done) => {
      read(store.get(key), header => {
        if (!header) return;
        if (header.schema !== 1) throw new Error('本机战绩版本不支持，未覆盖原数据');
        for (const name of fields) readRows(store, read, range, key, name, header);
        done(header);
      });
    });
  }
  function commit(key, before, next, clear = false, importing = false) {
    return transaction('readwrite', (store, read) => {
      read(store.get(key), current => {
        if (!clear && current && current.schema !== 1) throw new Error('本机战绩版本不支持，未覆盖原数据');
        if (importing && current?.revision !== before?.revision) throw new Error('其他页面正在迁移战绩，请刷新后重试');
        if (!clear && (current?.generation ?? 0) !== (before?.generation ?? 0))
          throw new Error('其他页面已清空战绩，请刷新后重试');
        for (const name of fields) {
          if (clear) store.delete(range(key, name));
          else writeRows(store, key, name, before?.[name] || [], next[name]);
        }
        const { records, matches, ...header } = next;
        header.generation = (current?.generation || 0) + Number(clear);
        header.revision = (current?.revision || 0) + 1;
        store.put(header, key);
        next.generation = header.generation;
        next.revision = header.revision;
      });
    });
  }
  async function migrate(key) {
    const raw = storage.getItem(key);
    if (raw == null) return;
    const legacy = JSON.parse(raw);
    validate(legacy);
    const before = await readAccount(key);
    if (before?.generation > 0) {
      ctx.reportError?.(new Error('本机战绩曾明确清空，已保留旧副本供核对'));
      return;
    }
    const next = { ...empty(), ...legacy, ...before };
    // An interrupted import or another open tab may already have written some
    // of these IDs. Never replace a newer settlement with the legacy snapshot.
    let conflict = false;
    if (before) for (const name of fields) {
      const seen = new Map(before[name].map(row => [row.id, row]));
      next[name] = [...before[name]];
      for (const row of legacy[name] || []) {
        if (!seen.has(row.id)) next[name].push(row);
        else if (JSON.stringify(seen.get(row.id)) !== JSON.stringify(row)) conflict = true;
      }
    }
    if (!before || fields.some(name => next[name].length !== before[name].length)) {
      try { await commit(key, before, next, false, true); }
      catch (error) { if (storage.getItem(key) === null && await readAccount(key)) return; throw error; }
    }
    if (conflict) {
      ctx.reportError?.(new Error('本机战绩已有不同内容，已保留旧副本'));
      return;
    }
    if (storage.getItem(key) === raw) storage.removeItem(key);
    else if (storage.getItem(key) != null) throw new Error('其他页面正在修改旧战绩，请刷新后重试');
  }
  const imports = new Map();
  for (let i = 0; storage && i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(prefix) || !/^account:\d{1,10}:records-v1$/.test(key.slice(prefix.length))) continue;
    const work = migrate(key);
    imports.set(key, work);
    void work.catch(e => { if (!ctx.scope.closed) ctx.reportError?.(e); });
  }
  return {
    async load(account) {
      const key = keyOf(account);
      await imports.get(key);
      await writes.get(key);
      const saved = await readAccount(key);
      return { key, saved };
    },
    save(state, next, clear) {
      const { key } = state;
      const work = (writes.get(key) || Promise.resolve()).catch(() => {}).then(async () => {
        await commit(key, state.saved, next, clear);
        state.saved = next;
        if (clear) { imports.delete(key); storage?.removeItem(key); }
      });
      writes.set(key, work);
      const release = () => { if (writes.get(key) === work) writes.delete(key); };
      work.then(release, release);
      return keepUntilSaved(work);
    },
    emptyState: account => ({ key: keyOf(account) }),
  };
}
