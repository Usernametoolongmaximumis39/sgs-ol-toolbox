import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const out = new URL('../test-results/account-records/', import.meta.url);
await mkdir(out, { recursive: true });
const bundle = await build({ stdin: { resolveDir: process.cwd(), contents: `
  export { ResourceScope } from './src/core/resources.js';
  export { Settings } from './src/core/storage.js';
  export { openAccountRecords } from './src/core/account-records.js';
  export { openSyncBackupCache } from './src/core/sync-backup-cache.js';
  export { createController, BACKUP_FORMAT } from './src/plugins/appearances/controller.js';
  export { openLedgerStore } from './src/plugins/ledger/store.js';
` }, bundle: true, write: false, format: 'iife', globalName: 'Check' });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => route.fulfill({ contentType: 'text/html', body: '<main></main>' }));
  await page.goto('http://127.0.0.1/isolated-record-test');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const results = await page.evaluate(async () => {
    const checks = [], assert = (condition, label) => {
      if (!condition) throw Error(label);
      checks.push(label);
    };
    const wait = async condition => {
      for (let i = 0; i < 1000; i++) {
        if (condition()) return;
        await new Promise(resolve => setTimeout(resolve, 10));
      }
      throw Error('Timed out waiting for a database operation');
    };
    const prefix = 'sgstoolbox:', owner = '0000000041', id = i => String(i).padStart(10, '0');
    const friendKey = 'social:friends:' + owner, lampKey = 'social:lamps:' + owner;
    const deletionKey = 'social:friend-deletions:' + owner, balanceKey = 'ledger:balance:41';
    const battleKey = 'appearances:account:41:records-v1';
    const rosterKey = 'appearances:account:41:contribution-rosters-v1';
    const set = (key, value) => localStorage.setItem(prefix + key, JSON.stringify(value));
    const get = key => localStorage.getItem(prefix + key);
    const oldTime = Date.UTC(2023, 5, 1);
    const friends = Object.fromEntries(Array.from({ length: 2002 }, (_, i) => [id(i + 1), { name: 'friend' + i, seenAt: oldTime }]));
    const changes = Array.from({ length: 305 }, (_, i) => ({ id: id(i + 1), at: oldTime + i, from: 'old', to: 'new' }));
    set(friendKey, { version: 1, friends, pins: Object.keys(friends), changes });
    set(lampKey, { version: 1, friends: { [id(2)]: { name: 'friend1', ids: [1, 2], at: oldTime } } });
    set(deletionKey, changes.map(({ id, at }) => ({ id, at, name: 'deleted' })));
    set(balanceKey, { 100016: { at: oldTime, count: 123, basis: 'all-yuanbao' } });
    set(rosterKey, { 44: { endedAt: oldTime } });
    set('ledger:threshold:41:100016', 28);
    set('social:friends:0000000042', { version: 999 });
    set('demo:ledger:ledger:balance:41', { test: true });
    const frame = i => ({ id: String(i), mode: 35, time: oldTime + i, general: [1], selected: [1], figure: 1 });
    const battle = i => ({ ...frame(i), result: 0, endedAt: oldTime + i + 60000 });
    const original = { schema: 1, startedAt: oldTime, gaps: 3, discardedBaisheng: 2,
      records: Array.from({ length: 10001 }, (_, i) => frame(i)), matches: Array.from({ length: 10001 }, (_, i) => battle(i)) };
    set(battleKey, original);
    set('appearances:account:42:records-v1', { schema: 1, records: [frame(83)] });
    set('appearances:account:43:records-v1', { schema: 12, records: ['unsupported'] });
    const notices = [], writes = [];
    const put = IDBObjectStore.prototype.put;
    let failKey = battleKey, failHeader = false;
    IDBObjectStore.prototype.put = function(value, key) {
      if (failHeader && key === prefix + battleKey) throw new DOMException('failed to clear', 'QuotaExceededError');
      if (Array.isArray(key)) {
        if (key[0] === prefix + failKey) throw new DOMException('fixture failure', 'QuotaExceededError');
        writes.push([this.transaction.db.name, key[1], key[2]]);
      }
      return put.call(this, value, key);
    };
    let scope, settings, controller, account = '41';
    const report = error => notices.push(String(error));
    const boot = async () => {
      scope = new Check.ResourceScope();
      settings = new Check.Settings(localStorage);
      settings.records = Check.openAccountRecords(window, scope, settings, report);
      await settings.records.ready;
      controller = Check.createController({ window, scope, storage: settings.namespace('appearances'),
        native: { account: () => ({ id: account }), observe() {} }, game: {}, reportError() {} }, { recordOnly: true });
      await wait(() => !controller.view().openingStore);
    };
    await boot();
    assert(controller.view().storageBlocked && JSON.parse(get(battleKey)).records.length === 10001, 'aborted import keeps legacy JSON');
    assert([friendKey, lampKey, deletionKey, balanceKey, rosterKey].every(key => get(key) === null), 'migrated account keys release localStorage space');
    assert(get('ledger:threshold:41:100016') === '28' && get('demo:ledger:ledger:balance:41') !== null, 'settings and demo namespace untouched');
    assert(get('social:friends:0000000042') && get('appearances:account:43:records-v1'), 'unknown formats retained');
    assert(notices.length === 1, 'malformed friend key isolated');
    scope.dispose();
    failKey = null;
    await boot();
    const data = settings.get(friendKey), history = controller.view();
    assert(data.pins.length === 2002 && Object.keys(data.friends).length === 2002 && data.changes.length === 305 &&
      settings.get(deletionKey).length === 305 && settings.get(lampKey).friends[id(2)].ids.length === 2, 'friend lists, pins, lamps and 305 changes/deletions survive reopening');
    assert(settings.get(balanceKey)[100016].count === 123 && settings.get(rosterKey)[44].endedAt === oldTime, 'balance and contribution data survive reopening');
    assert(!get(battleKey) && !get('appearances:account:42:records-v1') && history.records.length === 10001 &&
      history.matches.length === 10001 && history.gaps === 3 && history.startedAt === oldTime && history.discardedBaisheng === 2,
    'all accounts migrated with metadata and 10001 pairs');
    const add = async i => {
      const file = { format: Check.BACKUP_FORMAT, schema: 1, accountId: '41',
        records: [{ ...frame(i), time: Date.now() }], matches: [{ ...battle(i), time: Date.now() }] };
      await controller.restore({ text: async () => JSON.stringify(file) });
      await wait(() => !controller.view().saving);
    };
    writes.length = 0;
    await add(10002);
    assert(writes.length === 2 && writes.every(row => row[2] === '10002') && !get(battleKey), 'one new pair writes exactly two rows across months');
    failKey = battleKey;
    await add(10003);
    assert(controller.view().canRetrySave && controller.view().error.includes('fixture failure'), 'failed battle commit is visible and retryable');
    failKey = null; controller.retry();
    await wait(() => !controller.view().saving);
    assert(!controller.view().canRetrySave, 'retry commits unsaved rows');
    account = '42';
    await wait(() => !controller.view().openingStore);
    assert(controller.view().records.length === 1 && controller.view().records[0].id === '83', 'account switching is isolated');
    account = '41';
    set(battleKey, original);
    scope.dispose();
    writes.length = 0;
    await boot();
    assert(controller.view().records.length === 10003 && controller.view().matches.length === 10003 &&
      writes.length === 0 && !get(battleKey), 'interrupted cleanup is idempotent and preserves newer rows');
    failKey = friendKey;
    let failed = false;
    try { await settings.setRecords([[lampKey, { version: 1, friends: {} }], [friendKey, { ...data, changes: [...changes, changes[0]] }]]); }
    catch { failed = true; }
    failKey = null;
    assert(failed && settings.get(friendKey).changes.length === 305 && settings.get(lampKey).friends[id(2)], 'friend transaction rolls back both groups');
    failHeader = true;
    await controller.clear();
    assert(controller.view().records.length === 10003 && controller.view().error.includes('failed to clear'), 'aborted clear retains the current view');
    failHeader = false;
    scope.dispose(); await boot();
    assert(controller.view().matches.length === 10003, 'aborted clear retains the persisted archive');
    const staleScope = new Check.ResourceScope();
    const stale = Check.createController({ window, scope: staleScope, storage: settings.namespace('appearances'),
      native: { account: () => ({ id: '41' }), observe() {} }, game: {}, reportError() {} }, { recordOnly: true });
    await wait(() => !stale.view().openingStore);
    await controller.clear();
    await stale.restore({ text: async () => JSON.stringify({ format: Check.BACKUP_FORMAT, schema: 1, accountId: '41', records: [frame(12000)] }) });
    assert(stale.view().error.includes('其他页面已清空战绩'), 'an older open tab cannot undo an explicit clear');
    staleScope.dispose();
    const ledger = Check.openLedgerStore(window, scope, report);
    const old = { id: 'historic', account: '41', session: 'first', at: oldTime, items: [], kind: 'notice' };
    await ledger.put(old);
    await new Promise((resolve, reject) => {
      const request = indexedDB.open('sgs-toolbox-ledger-v1');
      request.onsuccess = () => {
        const db = request.result, tx = db.transaction('records', 'readwrite'), store = tx.objectStore('records');
        for (let i = 1; i <= 10000; i++) store.put({ ...old, at: oldTime + i, id: 'old' + i });
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => reject(tx.error);
      };
      request.onerror = () => reject(request.error);
    });
    scope.dispose();
    await boot();
    assert(!controller.view().matches.length && !controller.view().records.length && !get(battleKey), 'explicit clear survives reboot');
    assert(settings.get(lampKey).friends[id(2)].ids.length === 2, 'aborted lamp changes do not leak to disk');
    const ledger2 = Check.openLedgerStore(window, scope, report);
    await ledger2.put({ ...old, id: 'current', at: Date.now() });
    const ledgerHistory = await ledger2.list('41');
    assert(ledgerHistory.length === 10002 && ledgerHistory.find(row => row.id === 'historic').at === oldTime &&
      ledgerHistory.some(row => row.id === 'current') && !(await ledger2.list('42')).length, '10001 previous ledger rows and one new row remain readable by account');
    const cacheKey = 'test-binding';
    const snapshot = { matches: [{ gameId: '81' }], ledger: { events: [old], balances: [] }, cursor: { epoch: 'test', seq: 1 } };
    await new Promise((resolve, reject) => {
      const request = indexedDB.open('sgs-toolbox-cloud-backups', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('backups').put(snapshot, cacheKey);
      request.onsuccess = () => { request.result.close(); resolve(); };
      request.onerror = () => reject(request.error);
    });
    const cache = Check.openSyncBackupCache(window, scope), second = Check.openSyncBackupCache(window, scope);
    const before = await cache.get(cacheKey);
    await second.get(cacheKey);
    writes.length = 0;
    const after = { ...before, cursor: { ...before.cursor, seq: 2 }, matches: [...before.matches, { gameId: '82' }] };
    assert(await cache.put(cacheKey, after, before.cursor) && writes.length === 1 && writes[0][2] === '82', 'cloud cache updates only the new row');
    assert(await second.put(cacheKey, before, before.cursor) === false, 'stale sync cursor rejected');
    const saved = await second.get(cacheKey);
    assert(saved.matches.length === 2 && saved.ledger.events[0].id === 'historic' && saved.cursor.seq === 2, 'single-value cloud cache upgraded without history loss');
    const draining = settings.setRecords([[balanceKey, { 100016: { count: 456, at: Date.now() } }]]);
    const finalSave = settings.setRecords([[balanceKey, { 100016: { count: 789, at: Date.now() } }]]);
    scope.dispose();
    await Promise.all([draining, finalSave]); await boot();
    assert(settings.get(balanceKey)[100016].count === 789, 'accepted writes drain in order when the core is disposed');
    account = '44';
    await wait(() => !controller.view().openingStore);
    const general = Array.from({ length: 120 }, (_, i) => i + 1);
    const large = JSON.stringify({ format: Check.BACKUP_FORMAT, schema: 1, accountId: account,
      records: Array.from({ length: 16000 }, (_, i) => ({ ...frame(i), general })) });
    let quota = false;
    try { localStorage.setItem('quota-fixture', large); }
    catch (e) { quota = e.name === 'QuotaExceededError'; }
    finally { localStorage.removeItem('quota-fixture'); }
    assert(quota, 'the large backup exceeds this browser localStorage quota');
    await controller.restore({ text: async () => large });
    scope.dispose(); await boot();
    assert(controller.view().records.length === 16000 && controller.view().records.at(-1).general.length === 120 &&
      !get('appearances:account:44:records-v1'), 'IndexedDB retains all 16000 large frames after reopening (' + large.length + ' characters)');
    scope.dispose();
    return checks;
  });
  assert.deepEqual(errors, []);
  await writeFile(new URL('database.json', out), JSON.stringify({ browser: browser.version(), results, errors }, null, 2));
  console.log(results.join('\n'));
} finally { await browser.close(); }
