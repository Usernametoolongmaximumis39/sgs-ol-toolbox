import { openRecordTable, readRows, writeRows } from '../shared/indexed-records.js';

// Only account data belongs here. Preferences, consent and transaction guards
// still use the synchronous settings store. Battle and ledger events have their
// own stores and are never hydrated for inactive accounts at core startup.
const accountKey = /^(?:social:(?:friends|lamps|friend-deletions):\d{10}|ledger:balance:\d{1,10}|appearances:account:\d{1,10}:contribution-(?:receipts|rosters)-v1|baisheng:account:\d{1,10}:snapshot-v1)$/;
const object = v => v && typeof v === 'object' && !Array.isArray(v);
const friendId = ([id]) => id;
const ordinal = (_, i) => i;

function split(key, value) {
  if (key.includes(':friend-deletions:') && Array.isArray(value))
    return { header: {}, deletions: value };
  if (object(value)) {
    if (key.includes(':friends:') || key.includes(':lamps:')) {
      const { friends, changes, ...header } = value;
      if (value.version === 1 && object(friends)) {
        if (key.includes(':lamps:') && changes === undefined) return { header, friends: Object.entries(friends) };
        if (key.includes(':friends:') && (changes === undefined || Array.isArray(changes)) &&
            (header.pins === undefined || Array.isArray(header.pins))) {
          header.pins ??= [];
          return { header, friends: Object.entries(friends), changes: changes ?? [] };
        }
      }
    } else if (!key.includes(':friend-deletions:') && (!key.endsWith(':snapshot-v1') || value.schema === 1)) {
      return { header: value };
    }
  }
  throw new Error('账号记录格式或版本不支持，已保留原数据');
}

function combine({ header, friends, changes, deletions }) {
  if (deletions) return deletions;
  if (friends) return { ...header, friends: Object.fromEntries(friends), ...(changes && { changes }) };
  return header;
}

const collections = { friends: friendId, changes: ordinal, deletions: ordinal };
function write(store, key, previous, next) {
  const kinds = Object.keys(collections).filter(kind => next[kind]);
  store.put({ key, header: next.header, kinds }, key);
  for (const kind of kinds) writeRows(store, key, kind, previous?.[kind] || [], next[kind], collections[kind]);
}

export function openAccountRecords(win, scope, settings, report) {
  const { storage, prefix } = settings;
  const owns = key => key.startsWith(prefix) && accountKey.test(key.slice(prefix.length));
  const { transaction, range, keepUntilSaved } = openRecordTable(win, scope, 'sgs-toolbox-account-records-v1');
  const saved = new Map(), pending = new Map(), errors = new Map();
  let initialized = false, failure, tail = Promise.resolve();
  const warn = error => { if (!scope.closed) report(error); };
  async function migrate(key) {
    const raw = storage.getItem(key);
    if (raw === null) return;
    const value = JSON.parse(raw), parts = split(key, value);
    // Recheck in the write transaction. A second tab must not replay an old
    // snapshot over a newer one. Retain conflicting legacy data for recovery.
    const inserted = await transaction('readwrite', (store, read, done) => {
      read(store.get(key), current => {
        if (current) return;
        write(store, key, null, parts);
        done(true);
      });
    });
    if (storage.getItem(key) !== raw) {
      if (storage.getItem(key) !== null) throw new Error('迁移期间旧记录发生变化，已保留原数据');
    } else if (inserted) storage.removeItem(key);
  }
  async function initialize() {
    const keys = [];
    for (let i = 0; storage && i < storage.length; i++) {
      const key = storage.key(i);
      if (key && owns(key)) keys.push(key);
    }
    for (const key of keys) {
      try { await migrate(key); }
      catch (error) { errors.set(key, error); warn(error); }
    }
    const snapshots = new Map();
    await transaction('readonly', (store, read) => {
      read(store.getAll(win.IDBKeyRange.bound(prefix, prefix + '\uffff')), headers => {
        for (const { key, header, kinds } of headers) {
          if (!owns(key)) continue;
          const parts = { header };
          snapshots.set(key, parts);
          for (const kind of kinds) readRows(store, read, range, key, kind, parts);
        }
      });
    });
    for (const [key, parts] of snapshots) {
      saved.set(key, parts);
      if (!keys.includes(key) || errors.has(key)) continue;
      // A previous tab may have exited after commit but before removing JSON.
      // One concurrently changed legacy key must not block other accounts.
      try {
        const raw = storage.getItem(key);
        if (raw === null) continue;
        if (JSON.stringify(split(key, JSON.parse(raw))) === JSON.stringify(parts)) storage.removeItem(key);
        else warn(new Error('本机数据库已有较新记录，已保留旧副本'));
      } catch (e) { warn(e); }
    }
    initialized = true;
  }
  const ready = initialize().catch(e => { failure = e; warn(e); });
  function check(key) {
    if (!owns(key)) throw new Error('该设置不属于账号记录');
    if (failure || errors.has(key)) throw failure || errors.get(key);
    if (!initialized || scope.closed) throw new Error('账号记录数据库尚未就绪');
  }
  function get(key, fallback) {
    if (failure || errors.has(key)) {
      // A failed conversion leaves the original data readable but read-only.
      if (saved.has(key)) return structuredClone(combine(saved.get(key)));
      const raw = storage?.getItem(key);
      if (raw != null) {
        try { return JSON.parse(raw); } catch { /* Keep a malformed value for recovery. */ }
      }
      return fallback;
    }
    check(key);
    const parts = pending.get(key)?.parts || saved.get(key);
    return parts ? structuredClone(combine(parts)) : fallback;
  }
  // Readers see pending edits immediately. A failed batch restores the last
  // committed view, and no setting-change notification escapes before commit.
  function put(entries) {
    const writes = entries.map(([key, value]) => {
      check(key);
      return { key, parts: split(key, structuredClone(value)) };
    });
    const work = tail.then(() => transaction('readwrite', store => {
      for (const { key, parts } of writes) write(store, key, saved.get(key), parts);
    }));
    for (const item of writes) pending.set(item.key, { parts: item.parts, work });
    tail = work.then(() => {
      for (const { key, parts } of writes) {
        saved.set(key, parts);
        if (pending.get(key)?.work === work) pending.delete(key);
      }
    }, e => {
      for (const { key } of writes) if (pending.get(key)?.work === work) pending.delete(key);
      warn(e);
    });
    return keepUntilSaved(work);
  }
  return { ready, owns, get, put, pending: key => pending.get(key)?.work };
}
