// Runs inside the isolated dev page. Exercise committed records directly, so
// an optimistic in-memory view cannot make a persistence check pass.
export function appearanceFixtureStore({ account, take = false, restore }) {
  const key = `sgstoolbox:demo:appearances:appearances:account:${account}:records-v1`;
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('sgs-toolbox-appearances-v1');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('records', take || restore ? 'readwrite' : 'readonly');
      db.close();
      const store = tx.objectStore('records'), header = store.get(key);
      const records = store.getAll(IDBKeyRange.bound([key, 'records'], [key, 'records', []]));
      const matches = store.getAll(IDBKeyRange.bound([key, 'matches'], [key, 'matches', []]));
      if (take || restore) {
        store.delete(key);
        store.delete(IDBKeyRange.bound([key], [key, []]));
      }
      if (restore) {
        const { matches, records, ...meta } = restore;
        store.put(meta, key);
        for (const [kind, rows] of Object.entries({ matches, records }))
          rows.forEach((row, order) => store.put({ row, order }, [key, kind, row.id]));
      }
      const rows = result => result.sort((a, b) => a.order - b.order).map(item => item.row);
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => resolve(header.result && { ...header.result, records: rows(records.result), matches: rows(matches.result) });
    };
  });
}
