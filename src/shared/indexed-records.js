// Headers use a string key. [owner, collection, id] keys share the same
// transaction so a failed row cannot leave an advanced header or sync cursor.
export function openRecordTable(win, scope, database, table = 'records') {
  let connection, accepted = 0;
  const closed = () => scope.closed && !accepted;
  // Already accepted saves can be waiting behind an earlier transaction when
  // a plugin is disabled. Drain them before closing the database connection.
  function keepUntilSaved(work) {
    accepted++;
    const release = () => { accepted--; if (closed()) connection?.close(); };
    work.then(release, release);
    return work;
  }
  const ready = new Promise((resolve, reject) => {
    if (!win.indexedDB) return reject(new Error('浏览器未提供 IndexedDB，无法保存本机记录'));
    const request = win.indexedDB.open(database, 1);
    let blocked = false;
    request.onupgradeneeded = () => request.result.createObjectStore(table);
    request.onblocked = () => {
      blocked = true;
      reject(new Error('本机数据库被其他页面占用，请关闭旧页面后重试'));
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      if (closed() || blocked) { db.close(); reject(new Error('本机数据库已关闭')); return; }
      connection = db;
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
  void ready.catch(() => {});
  scope.add(() => { if (closed()) connection?.close(); });
  async function transaction(mode, work) {
    const db = await ready;
    if (closed()) throw new Error('本机数据库已关闭');
    return new Promise((resolve, reject) => {
      const tx = db.transaction(table, mode);
      let result, failure;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(failure || tx.error || new Error('本机数据库事务中止'));
      // Requests must be queued inside an active transaction, including reads
      // followed by compare-and-set. A synchronous clone error also rolls back.
      const guard = fn => () => {
        try { fn(); } catch (e) { failure = e; tx.abort(); }
      };
      const read = (request, fn) => { request.onsuccess = guard(() => fn(request.result)); };
      guard(() => work(tx.objectStore(table), read, value => { result = value; }))();
    });
  }
  const range = (key, kind) => win.IDBKeyRange.bound([key, kind], [key, kind, []]);
  return { transaction, range, keepUntilSaved };
}

export function readRows(store, read, range, key, kind, target) {
  read(store.getAll(range(key, kind)), rows => {
    rows.sort((a, b) => a.order - b.order);
    target[kind] = rows.map(entry => entry.row);
  });
}

// Preserve the original insertion order and avoid even serializing unchanged
// history. Callers use immutable rows, replacing only rows that were corrected.
export function writeRows(store, key, kind, before, after, identify = row => row.id) {
  if (before === after) return;
  // New games and incremental sync pages normally share their entire prefix.
  // Avoid constructing a map of the archive for a single appended row.
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  const previous = new Map();
  for (let i = start; i < before.length; i++) previous.set(identify(before[i], i), before[i]);
  for (let order = start; order < after.length; order++) {
    const row = after[order], id = identify(row, order), old = previous.get(id);
    if (!old || old !== row && JSON.stringify(old) !== JSON.stringify(row)) {
      store.put({ order, row }, [key, kind, id]);
    }
    previous.delete(id);
  }
  for (const id of previous.keys()) store.delete([key, kind, id]);
}
