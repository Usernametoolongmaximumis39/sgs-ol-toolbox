import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { createLeadership } from '../src/shared/stats/leadership.js';

const a = 'a'.repeat(64),
  b = 'b'.repeat(64);
const turn = () => new Promise((resolve) => setImmediate(resolve));
const tab = (fields) => Object.assign(new EventTarget(), { crypto: webcrypto }, fields);

function browserLocks() {
  const held = new Set(),
    calls = [];
  async function request(name, options, run) {
    calls.push({ name, options });
    await turn();
    if (held.has(name)) return run(null);
    held.add(name);
    try {
      return await run({ name });
    } finally {
      held.delete(name);
    }
  }
  return { request, held, calls };
}

// One in-memory store shared by all fake tabs. Only the IDB primitives used
// by the lease are implemented. Transactions are serialized like readwrite.
function localLeases() {
  let time = 1000000,
    tail = Promise.resolve(),
    opens = 0,
    writes = 0,
    closes = 0;
  const records = new Map();
  function transaction(store, mode) {
    assert.deepEqual([store, mode], ['leases', 'readwrite']);
    let key;
    const req = {};
    const tx = {
      objectStore: () => ({
        get(k) {
          key = k;
          return req;
        },
        put(value, k) {
          records.set(k, value);
          writes++;
        },
        delete(k) {
          records.delete(k);
        },
      }),
    };
    tail = tail.then(() => {
      req.result = records.get(key);
      req.onsuccess();
      tx.oncomplete();
    });
    return tx;
  }
  function open(name, version) {
    assert.deepEqual([name, version], ['sgs-toolbox-stats-leases-v1', 1]);
    const first = ++opens === 1;
    const req = {
      result: {
        transaction,
        close() {
          closes++;
        },
        createObjectStore(k) {
          assert.equal(k, 'leases');
        },
      },
    };
    setImmediate(() => {
      if (first) req.onupgradeneeded();
      req.onsuccess();
    });
    return req;
  }
  return {
    records,
    advance(ms) {
      time += ms;
    },
    flush: () => tail,
    counts: () => ({ opens, writes, closes }),
    tab: () => tab({ Date: { now: () => time }, indexedDB: { open } }),
  };
}

test('one Web Lock per account, concurrent calls coalesce and blur never changes owner', async () => {
  const locks = browserLocks();
  const w = tab({ navigator: { locks } });
  const first = createLeadership(w),
    second = createLeadership(tab({ navigator: { locks } }));
  assert.deepEqual(await Promise.all([first.acquire(a), first.acquire(a)]), [true, true]);
  assert.equal(await first.acquire(a), true);
  assert.deepEqual(locks.calls, [
    { name: 'sgs-toolbox-stats:' + a, options: { mode: 'exclusive', ifAvailable: true } },
  ]);
  w.dispatchEvent(new Event('blur'));
  w.dispatchEvent(new Event('visibilitychange'));
  assert.ok(first.owns(a));
  assert.equal(await second.acquire(a), false);
  assert.equal(await second.acquire(b), true);
  w.dispatchEvent(new Event('pagehide'));
  assert.equal(first.owns(a), false);
  assert.equal(await second.acquire(a), true);
  assert.equal(second.owns(b), false);
  second.release();
  second.release();
  await turn();
  assert.equal(locks.held.size, 0);
});

test('switch and release invalidate pending callbacks even for the same account', async () => {
  const locks = browserLocks(),
    owner = createLeadership(tab({ navigator: { locks } }));
  const old = owner.acquire(a);
  const next = owner.acquire(b);
  owner.release();
  const fresh = owner.acquire(a);
  assert.deepEqual(await Promise.all([old, next, fresh]), [false, false, true]);
  assert.equal(locks.held.size, 1);
  assert.equal(owner.owns(a), true);
  assert.equal(owner.owns(b), false);
  owner.release();
  await turn();
  assert.equal(locks.held.size, 0);
});

test('invalid account keys, denied locks and unavailable storage fail closed', async () => {
  const leases = localLeases();
  const w = leases.tab();
  let calls = 0;
  w.navigator = {
    locks: {
      request() {
        calls++;
        return Promise.reject(Error('denied'));
      },
    },
  };
  const owner = createLeadership(w);
  for (const key of ['', '12345', 'X'.repeat(64), null, undefined, 1, {}]) {
    assert.equal(await owner.acquire(key), false);
    assert.equal(owner.owns(key), false);
  }
  assert.equal(calls, 0);
  assert.equal(await owner.acquire(a), false);
  assert.equal(calls, 1);
  assert.equal(leases.counts().opens, 0);
  assert.equal(await createLeadership(tab({})).acquire(a), false);
  owner.release();
});

test('independent IDB lease serializes tabs, renews sparingly and survives a hidden minute', async () => {
  const db = localLeases(),
    w = db.tab();
  const one = createLeadership(w),
    two = createLeadership(db.tab());
  assert.deepEqual(await Promise.all([one.acquire(a), two.acquire(a)]), [true, false]);
  for (let i = 0; i < 20; i++) {
    db.advance(2000);
    assert.equal(await one.acquire(a), true);
  }
  assert.equal(db.counts().writes, 1);
  assert.deepEqual(Object.keys(db.records.get(a)).sort(), ['owner', 'until']);
  w.dispatchEvent(new Event('blur'));
  db.advance(60000);
  assert.equal(await two.acquire(a), false);
  assert.equal(await one.acquire(a), true);
  assert.equal(db.counts().writes, 2);
  db.advance(100000);
  assert.equal(await two.acquire(a), false);
  w.dispatchEvent(new Event('pagehide'));
  await db.flush();
  assert.equal(db.records.size, 0);
  assert.equal(await two.acquire(a), true);
  two.release();
  await db.flush();
  assert.equal(db.records.size, 0);
});

test('expired owner stops immediately, and late cleanup cannot erase a new lease', async () => {
  const db = localLeases(),
    one = createLeadership(db.tab()),
    two = createLeadership(db.tab());
  assert.equal(await one.acquire(a), true);
  db.advance(180001);
  assert.equal(one.owns(a), false);
  assert.equal(await two.acquire(a), true);
  const owner = db.records.get(a).owner;
  one.release();
  await db.flush();
  assert.equal(db.records.get(a).owner, owner);
  assert.equal(two.owns(a), true);
  two.release();
  await db.flush();
});

test('pending IDB open, lease renewal and account switch all respect release', async () => {
  const db = localLeases(),
    owner = createLeadership(db.tab());
  const pending = owner.acquire(a);
  owner.release();
  assert.equal(await pending, false);
  await turn();
  assert.equal(db.counts().closes, 1);
  assert.equal(db.records.size, 0);
  assert.equal(await owner.acquire(a), true);
  db.advance(50000);
  const renewal = owner.acquire(a);
  assert.equal(await owner.acquire(b), true);
  assert.equal(await renewal, false);
  assert.equal(owner.owns(a), false);
  assert.deepEqual([...db.records.keys()], [b]);
  owner.release();
  await db.flush();
});
