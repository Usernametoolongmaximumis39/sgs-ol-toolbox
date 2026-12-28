function openStore(win, scope, fail, database, table, schema) {
  let db = null, disposed = false;
  const ready = new Promise((resolve, reject) => {
    if (!win.indexedDB) return reject(new Error('此浏览器无法使用 IndexedDB；账本暂存于本页，刷新前请导出。'));
    const request = win.indexedDB.open(database, 1);
    request.onupgradeneeded = () => schema(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => fail(new Error('本机账本数据库被其他页面阻塞，请关闭旧账本页面后重试。'));
    request.onsuccess = () => {
      db = request.result;
      db.onversionchange = () => { db.close(); db = null; fail(new Error('本机账本数据库已变更，请刷新页面。')); };
      if (disposed) { db.close(); db = null; }
      resolve();
    };
  });
  ready.catch(fail);
  scope.add(() => { disposed = true; db?.close(); db = null; });
  async function transaction(mode, action) {
    await ready; if (disposed || scope.signal.aborted) return null;
    if (!db) throw new Error('本机账本数据库未就绪');
    return new Promise((resolve, reject) => {
      const tx = db.transaction(table, mode);
      let request;
      try { request = action(tx.objectStore(table)); }
      catch (error) { try { tx.abort(); } catch {} reject(error); return; }
      tx.oncomplete = () => resolve(request?.result);
      tx.onabort = () => reject(tx.error || request?.error || new Error('账本数据库操作未完成'));
    });
  }
  return transaction;
}

// Keep the original archive readable by older installed or rolled-back packages.
export const LEDGER_DATABASE = 'sgs-toolbox-ledger-v1';
export function openLedgerStore(win, scope, fail, database = LEDGER_DATABASE) {
  const transaction = openStore(win, scope, fail, database, 'records', db => {
    db.createObjectStore('records', { keyPath: 'id' }).createIndex('account', 'account');
  });
  return { list: id => transaction('readonly', store => store.index('account').getAll(id)),
    put: row => transaction('readwrite', store => store.put(row)),
    insertMissing: (rows, owner, current) => transaction('readwrite', store => {
      let index = 0;
      const result = { inserted: 0, snapshot: null };
      // Batches limit outstanding requests. The lookup, adds and final read
      // still share one transaction, so a cancelled restore cannot be partial.
      function batch() {
        if (!current()) { store.transaction.abort(); return; }
        if (index === rows.length) {
          const read = store.index('account').getAll(owner);
          read.onsuccess = () => {
            if (!current()) { store.transaction.abort(); return; }
            result.snapshot = read.result;
          };
          return;
        }
        const end = Math.min(index + 64, rows.length);
        let remaining = end - index;
        const complete = () => { if (--remaining === 0) batch(); };
        for (; index < end; index++) {
          const row = rows[index];
          if (row.account !== owner || row.restoredLocally !== true) { store.transaction.abort(); return; }
          const existing = store.getKey(row.id);
          existing.onsuccess = () => {
            if (existing.result !== undefined) { complete(); return; }
            const writing = store.add(row);
            writing.onsuccess = () => { result.inserted++; complete(); };
          };
        }
      }
      batch();
      return { result };
    }) };
}

export function openLedgerSyncCache(win, scope, fail) {
  const transaction = openStore(win, scope, fail, 'sgs-toolbox-ledger-sync-v1', 'accounts', db => db.createObjectStore('accounts'));
  return { get: account => transaction('readonly', store => store.get(account)),
    put: (account, snapshot) => transaction('readwrite', store => store.put(snapshot, account)) };
}
