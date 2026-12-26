import { openRecordTable, readRows, writeRows } from '../../shared/indexed-records.js';

const fields = ['records', 'matches'];
const empty = () => ({ schema: 1, records: [], matches: [] });

export function restoredStart(local, backup, rows) {
  const now = Date.now();
  const valid = time => Number.isSafeInteger(time) && time > 0 && time <= now;
  if (valid(local) || valid(backup)) return Math.min(valid(local) ? local : now, valid(backup) ? backup : now);
  // Early backups can omit the start, or contain null before the first locally observed frame.
  let earliest = now;
  for (const list of [rows.records, rows.matches]) {
    for (const row of list) if (valid(row.time) && row.time < earliest) earliest = row.time;
  }
  return earliest;
}

// Verify the committed header and individual rows before retiring an old copy.
// Avoid serializing a second complete archive for large histories.
function matchesMigration(saved, expected) {
  if (!saved) return false;
  return Object.keys(expected).every(name => {
    const a = saved[name], b = expected[name];
    if (!fields.includes(name)) return JSON.stringify(a) === JSON.stringify(b);
    return a.length === b.length && a.every((row, i) => JSON.stringify(row) === JSON.stringify(b[i]));
  });
}

export function openAppearanceStore(ctx, validate) {
  const { transaction, range, keepUntilSaved } = openRecordTable(ctx.window, ctx.scope, 'sgs-toolbox-appearances-v1');
  const { storage, prefix } = ctx.storage;
  const keyOf = id => prefix + 'account:' + id + ':records-v1';
  const writes = new Map();
  function legacyCopy(key) {
    try { return storage?.getItem(key); }
    catch { return undefined; }
  }
  function readAccount(key) {
    return transaction('readonly', (store, read, done) => {
      read(store.get(key), header => {
        if (!header) return;
        // Keep the header for the explicit clear check, even when validation
        // must reject this version. Never parse its rows as a known schema.
        if (header.schema === 1) for (const name of fields) readRows(store, read, range, key, name, header);
        done(header);
      });
    });
  }
  function commit(key, before, next, clear = false, importing = false) {
    return transaction('readwrite', (store, read) => {
      read(store.get(key), current => {
        // A tab showing an unreadable archive may have no baseline at all.
        // A different tab could since have repaired or imported that history.
        if (clear?.blocked && (Boolean(current) !== Boolean(before) || current?.schema !== before?.schema ||
          current?.revision !== before?.revision || current?.generation !== before?.generation))
          throw Object.assign(new Error('其他页面已更新本机战绩。\n请刷新页面，核对后再清空。'), { stale: true });
        if (!clear?.blocked && current && current.schema !== 1) throw new Error('本机战绩版本不支持，未覆盖原数据');
        if (!clear?.blocked && (current?.generation ?? 0) !== (before?.generation ?? 0))
          throw Object.assign(new Error('其他页面已清空战绩，请刷新后重试'), { stale: true });
        if (importing && current?.revision !== before?.revision)
          throw Object.assign(new Error('其他页面已更新战绩，请刷新后重试'), { stale: true });
        // Another tab can migrate an earlier origin while this tab is still
        // collecting games. Preserve it only within the same clear generation.
        if (current && !clear && !importing) {
          next.startedAt = restoredStart(current.startedAt, next.startedAt, next);
          // Two pages can observe the same interruption. Neither reduce a
          // committed counter nor add the observations together.
          for (const field of ['gaps', 'discardedBaisheng']) {
            if (Number.isSafeInteger(current[field]) && Number.isSafeInteger(next[field]) && current[field] > next[field])
              next[field] = current[field];
          }
        }
        const write = () => {
          // The old text can be repaired before a second tab has imported it.
          // Do not advance the generation and thereby suppress that import.
          if (clear && clear.legacy !== undefined) {
            const currentText = legacyCopy(key);
            if (currentText !== undefined && currentText !== clear.legacy)
              throw Object.assign(new Error('旧版战绩已变化。\n请刷新页面，核对后再清空。'), { stale: true });
          }
          for (const name of fields) {
            if (clear) store.delete(range(key, name));
            else writeRows(store, key, name, before?.[name] || [], next[name]);
          }
          const { records, matches, ...header } = next;
          header.generation = (current?.generation || 0) + (clear ? 1 : 0);
          header.revision = (current?.revision || 0) + 1;
          store.put(header, key);
          next.generation = header.generation;
          next.revision = header.revision;
        };
        if (!clear || clear.blocked) return write();
        // Another page can add a game or its settlement without changing the
        // generation. Even our own subsequent append can then have the latest
        // revision but still lack those rows. Check both key sets under the
        // write lock, without reading all historical payloads into memory.
        let remaining = fields.length;
        for (const name of fields) {
          read(store.getAllKeys(range(key, name)), keys => {
            const visible = new Set(clear[name].map(row => row.id));
            if (keys.some(entry => !visible.has(entry[2])))
              throw Object.assign(new Error('其他页面有新记录。\n请刷新页面，核对后再清空。'), { stale: true });
            if (!--remaining) write();
          });
        }
      });
    });
  }
  async function migrate(key) {
    const before = await readAccount(key);
    if (before?.generation > 0) {
      return { title: '已保留旧副本', message: '此账号曾清空本机战绩。已保留旧版副本供核对，当前版本不会自动导入。' };
    }
    const raw = storage.getItem(key);
    if (raw == null) return;
    if (before) try { validate(before); }
    catch (error) {
      // Do not import into a broken archive. Loading the original snapshot
      // still lets the user confirm a clear against its actual revision.
      ctx.reportError?.(error);
      return;
    }
    let legacy;
    try { legacy = JSON.parse(raw); validate(legacy); }
    catch (error) {
      // A malformed legacy copy must not hide a valid committed archive.
      // Without that archive, block writes until the old copy is reviewed.
      if (!before) throw error;
      ctx.reportError?.(new Error('旧战绩副本格式异常，原文已保留，继续使用本机战绩', { cause: error }));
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
    if (!conflict && (before || legacy.startedAt == null && (next.records.length || next.matches.length)))
      next.startedAt = restoredStart(before?.startedAt, legacy.startedAt, next);
    const changed = !before || Object.keys(next).some(name => fields.includes(name)
      ? next[name].length !== before[name].length : next[name] !== before[name]);
    if (changed) {
      try { await commit(key, before, next, false, true); }
      catch (error) { if (storage.getItem(key) === null && await readAccount(key)) return; throw error; }
    }
    if (conflict) {
      ctx.reportError?.(new Error('本机战绩已有不同内容，已保留旧副本'));
      return;
    }
    if (!matchesMigration(await readAccount(key), next))
      throw new Error('本机战绩与迁移结果不一致，已保留旧副本，请刷新后核对');
    const result = retireCopy(key, raw);
    if (result === 'changed') throw new Error('其他页面正在修改旧战绩，请刷新后重试');
    if (result) return { title: '战绩已迁入', message: result === 'retained'
      ? '旧副本仍在，下次打开时会重新核对。' : '未能确认旧副本是否移除。下次打开时会重新核对。' };
  }
  // Only called after a verified import or a committed clear. A failure
  // here must not hide the database or let the old view save over it.
  function retireCopy(key, original) {
    try {
      const current = storage?.getItem(key);
      if (current == null) return;
      if (original === undefined) return 'retained';
      if (current !== original) return 'changed';
      try { storage.removeItem(key); } catch { /* Check what is actually left. */ }
      const remaining = storage.getItem(key);
      if (remaining == null) return;
      return remaining === original ? 'retained' : 'changed';
    } catch { return 'unverified'; }
  }
  function cleanupCleared(key, original, retried = false) {
    const result = retireCopy(key, original);
    if (!result) return;
    if (result === 'changed')
      return { message: '其他页面修改了旧版副本，已保留原文供核对，不会自动导入。' };
    // This action may only retire the exact old text. Never repeat the
    // database clear, which would delete newly recorded games.
    const retry = original != null ? () => cleanupCleared(key, original, true) : null;
    if (result === 'unverified')
      return { title: '已清空 · 旧副本待核对', message: '未能确认旧副本是否移除。当前版本不会自动导入。', retry };
    return { message: (retried ? '仍未能' : '未能') + '移除旧版副本，当前版本不会自动导入该副本。', retry };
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
      await writes.get(key);
      const retained = await imports.get(key);
      const saved = await readAccount(key);
      return { key, saved, retained };
    },
    legacyCopy: state => legacyCopy(state.key),
    save(state, next, clear, importing = false) {
      const { key } = state;
      const work = (writes.get(key) || Promise.resolve()).catch(() => {}).then(async () => {
        await commit(key, state.saved, next, clear, importing);
        state.saved = next;
        if (clear) { imports.delete(key); return cleanupCleared(key, clear.legacy); }
      });
      writes.set(key, work);
      const release = () => { if (writes.get(key) === work) writes.delete(key); };
      work.then(release, release);
      return keepUntilSaved(work);
    },
    emptyState: account => ({ key: keyOf(account) }),
  };
}
