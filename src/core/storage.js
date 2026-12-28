export class Settings {
  constructor(storage, prefix = 'sgstoolbox:', listeners = new Set(), temporary = new Map()) {
    this.storage = storage; this.prefix = prefix; this.listeners = listeners; this.temporary = temporary;
  }
  get(key, fallback, onError = undefined) {
    const fullKey = this.prefix + key;
    if (this.records?.owns(fullKey)) return this.records.get(fullKey, fallback);
    if (this.temporary.has(fullKey)) return this.temporary.get(fullKey);
    // Let an opt-in reader distinguish an absent key from an inaccessible one.
    // Account records keep their own error contract and pending-write view.
    if (!this.storage) {
      if (typeof onError === 'function') onError(new Error('浏览器未提供本机存储'));
      return fallback;
    }
    try { const raw = this.storage.getItem(fullKey); return raw === null || raw === undefined ? fallback : JSON.parse(raw); }
    catch (error) {
      if (typeof onError === 'function') onError(error);
      return fallback;
    }
  }
  set(key, value, temporaryFallback = false) {
    const fullKey = this.prefix + key;
    if (this.records?.owns(fullKey)) {
      this.setRecords([[key, value]]).catch(() => {}); // reported by the database
      return value;
    }
    try {
      if (!this.storage) throw new Error('浏览器未提供本机存储');
      this.storage.setItem(fullKey, JSON.stringify(value));
      this.temporary.delete(fullKey);
    } catch (error) {
      if (!temporaryFallback) throw error;
      this.temporary.set(fullKey, value);
      return value;
    }
    this.changed(fullKey);
    return value;
  }
  changed(fullKey) {
    for (const listener of this.listeners) {
      try { listener(fullKey); } catch { /* The setting has already been saved. */ }
    }
  }
  setRecords(entries) {
    const full = entries.map(([key, value]) => [this.prefix + key, value]);
    return this.records.put(full).then(() => { for (const [key] of full) this.changed(key); });
  }
  whenSaved(key) { return this.records?.pending(this.prefix + key); }
  namespace(id) {
    const child = new Settings(this.storage, this.prefix + id + ':', this.listeners, this.temporary);
    child.records = this.records;
    return child;
  }
  subscribe(listener) { this.listeners.add(listener); return () => this.listeners.delete(listener); }
}

const PACKAGE_DATABASE = 'sgs-ol-toolbox';
const PACKAGE_STORE = 'plugins';
const STORAGE_UNAVAILABLE = '浏览器无法访问 IndexedDB，请检查当前页面的站点数据权限。';

export function readSavedPackage(indexedDB, id) {
  if (!indexedDB) return Promise.resolve(undefined);
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(PACKAGE_DATABASE);
    let missing = false;
    open.onupgradeneeded = () => { missing = true; open.transaction.abort(); };
    open.onerror = () => missing ? resolve(undefined) : reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const request = db.transaction(PACKAGE_STORE).objectStore(PACKAGE_STORE).get(id);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      } catch (error) { reject(error); }
      finally { db.close(); }
    };
  });
}

export class PackageStore {
  constructor(indexedDB, databaseName = PACKAGE_DATABASE) { this.indexedDB = indexedDB; this.databaseName = databaseName; this.dbPromise = null; }
  open() {
    if (!this.indexedDB) return Promise.reject(new Error(STORAGE_UNAVAILABLE));
    if (this.dbPromise) return this.dbPromise;
    const opening = new Promise((resolve, reject) => {
      const request = this.indexedDB.open(this.databaseName, 1);
      let blocked = false;
      request.onupgradeneeded = () => request.result.createObjectStore(PACKAGE_STORE, { keyPath: 'id' });
      request.onsuccess = () => {
        const db = request.result;
        if (blocked) { db.close(); return; }
        const clear = () => { if (this.dbPromise === opening) this.dbPromise = null; };
        db.onversionchange = () => { clear(); db.close(); };
        db.onclose = clear;
        resolve(db);
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => { blocked = true; reject(new Error('插件存储被其他页面占用')); };
    }).catch(error => {
      if (error?.name === 'SecurityError' || error?.name === 'NotAllowedError') throw new Error(STORAGE_UNAVAILABLE, { cause: error });
      throw error;
    });
    this.dbPromise = opening;
    void opening.catch(() => { if (this.dbPromise === opening) this.dbPromise = null; });
    return opening;
  }
  async list() { const db = await this.open(); return new Promise((resolve, reject) => { const req = db.transaction(PACKAGE_STORE).objectStore(PACKAGE_STORE).getAll(); req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); }); }
  put(record) { return this.putMany([record]); }
  async putMany(records) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(PACKAGE_STORE, 'readwrite');
      const store = tx.objectStore(PACKAGE_STORE);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('插件存储事务已中止'));
      try { for (const record of records) store.put(record); }
      catch (error) { tx.abort(); reject(error); }
    });
  }
  async delete(id) { const db = await this.open(); return new Promise((resolve, reject) => { const tx = db.transaction(PACKAGE_STORE, 'readwrite'); tx.objectStore(PACKAGE_STORE).delete(id); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error); }); }
}

// Keep the old core's runnable package and rollback pair in place. A 0.6
// core skips the overlay as an uninstall tombstone. Keep the new runner out of 0.6 as well: that
// core predates its trust receipt. Enabled/uninstalled choices are shared.
export const betaPluginKey = id => '@beta/0.7/' + id;
export function betaPackageStore(base, loadRollback = () => []) {
  // The 0.7 release keeps the existing beta namespace. No copy or conversion
  // of the active/previous pair, no 0.7-only package in the 0.6 slot.
  let rollback;
  const fallback = id => id === 'shanhe-run' || id === 'studio' ? undefined : (rollback ??= new Map(loadRollback().map(pkg => [pkg.manifest.id, pkg]))).get(id);
  const separate = new Set(['cards','ledger','shanhe-run','studio']);
  // A beta-first installation may have only an enabled flag in the old slot.
  // Recheck both records in a write transaction, including concurrent removals.
  async function seedLegacy(ids) {
    const db = await base.open();
    return new Promise((resolve,reject) => {
      const tx = db.transaction(PACKAGE_STORE, 'readwrite');
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error || Error('旧版回退包未保存'));
      const store = tx.objectStore(PACKAGE_STORE);
      for (const id of ids) {
        const overlay = store.get(betaPluginKey(id)), shared = store.get(id);
        shared.onsuccess = () => {
          const old = shared.result, profile = overlay.result?.profile;
          if (profile?.id !== id || !profile.active || profile.uninstalled ||
              old?.uninstalled || old?.active || old?.previous) return;
          store.put({id, enabled:profile.enabled, ...old, active:fallback(id)});
        };
      }
    });
  }
  return {
    async list() {
      const all = await base.list();
      const records = new Map(all.filter(row => !String(row.id).startsWith('@beta/')).map(row => [row.id,row]));
      const seeds = [];
      for (const row of all) {
        const pkg = row.profile, id = pkg?.id;
        if (!separate.has(id) || row.id !== betaPluginKey(id)) continue;
        const shared = records.get(id);
        if (shared?.uninstalled) continue;
        if (!shared?.active && !shared?.previous && pkg.active && fallback(id)) seeds.push(id);
        records.set(id, {...pkg, enabled:shared?.enabled ?? pkg.enabled});
      }
      if (seeds.length) await seedLegacy(seeds);
      return [...records.values()];
    },
    put(row) { return this.putMany([row]); },
    async putMany(rows) {
      if (!rows.some(row => separate.has(row.id))) return base.putMany(rows);
      const backups = new Map();
      for (const row of rows) {
        if (separate.has(row.id) && !row.uninstalled) backups.set(row.id, fallback(row.id));
      }
      const db = await base.open();
      return new Promise((resolve,reject) => {
        const tx = db.transaction(PACKAGE_STORE,'readwrite');
        const store = tx.objectStore(PACKAGE_STORE);
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error || Error('插件保存已中止'));
        try {
          for (const row of rows) {
            const key = betaPluginKey(row.id);
            if (!separate.has(row.id) || row.uninstalled) {
              store.put(row);
              if (separate.has(row.id)) store.delete(key);
              continue;
            }
            store.put({id:key, uninstalled:true, profile:row});
            const current = store.get(row.id);
            current.onsuccess = () => {
              const old = current.result;
              const active = !old?.active && !old?.previous && backups.get(row.id);
              if (active || old?.enabled !== row.enabled || old?.uninstalled) {
                store.put({...old, ...(active && {active}), id:row.id,enabled:row.enabled,uninstalled:false});
              }
            };
          }
        } catch (error) { tx.abort(); reject(error); }
      });
    },
  };
}

export function packageInstallationKey(record) {
  if (!record) return '';
  return JSON.stringify([
    record.active?.sha256 || null, record.previous?.sha256 || (record.previous?.builtin ? 'builtin' : null),
    record.uninstalled === true, record.mergedInto || null, record.appliedBuiltinMigrations || []
  ]);
}
