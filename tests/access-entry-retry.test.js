import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { JSDOM } from 'jsdom';
import { ACCESS_KEY, DENIAL_KEY, checkEntryDevice, scriptIdentity } from '../src/core/access-check.js';
import { ACCESS_TIMEOUT_MS } from '../src/shared/access-timeout.js';

function fixture(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { window: win } = new JSDOM('', { url:'https://web.sanguosha.com/login/index.html' });
  const emit = type => win.dispatchEvent(new win.Event(type));
  t.after(() => { emit('pagehide'); win.close(); });
  const requests = [];
  win.fetch = (_, { body, signal }) => new Promise((resolve, reject) => {
    const data = JSON.parse(body);
    requests.push({
      data, signal, reject,
      status: status => resolve({ status }),
      reply: (allowed, nonce = data.nonce) => resolve({ status:200, json:async () => ({ allowed, nonce }) }),
    });
  });
  let entered = 0;
  const advance = async (ms = 0) => {
    t.mock.timers.tick(ms);
    await new Promise(resolve => setImmediate(resolve));
  };
  const start = async identity => {
    checkEntryDevice(win, () => { entered++; }, identity);
    await advance();
  };
  return { win, start, requests, advance, emit, get entered() { return entered; } };
}

test('entry retries transient errors with bounded backoff and stops after a device grant', async t => {
  const f = fixture(t);
  f.win.localStorage.setItem(DENIAL_KEY, '1');
  await f.start();
  const delays = [30_000, 120_000, 300_000, 900_000, 900_000];
  for (const [i, delay] of delays.entries()) {
    const request = f.requests[i];
    if (i === 0) request.reject(Error('offline'));
    else if (i === 1) request.reply(true, 'stale');
    else request.status(503);
    await f.advance();
    await f.advance(delay - 1);
    assert.equal(f.requests.length, i + 1);
    assert.equal(f.entered, 0);
    await f.advance(1);
    const next = f.requests[i + 1];
    assert.equal(next.data.code, '');
    assert.equal(next.data.device, request.data.device);
    assert.notEqual(next.data.nonce, request.data.nonce);
  }
  f.requests.at(-1).reply(true);
  await f.advance();
  f.emit('online');
  await f.advance(3_600_000);
  assert.equal(f.entered, 1);
  assert.equal(f.requests.length, 6);
  assert.equal(f.win.localStorage.getItem(DENIAL_KEY), '1');
});

test('online only accelerates a pending retry and entry denial remains final', async t => {
  const f = fixture(t);
  await f.start();
  f.emit('online');
  f.requests[0].reject(Error('offline'));
  await f.advance();
  assert.equal(f.requests.length, 1);
  f.emit('online');
  f.emit('online');
  await f.advance();
  assert.equal(f.requests.length, 2);
  f.requests[1].reply(false);
  await f.advance();
  f.emit('online');
  await f.advance(3_600_000);
  assert.equal(f.requests.length, 2);
  assert.equal(f.entered, 0);
  assert.equal(f.win.localStorage.getItem(DENIAL_KEY), '1');
  assert.ok(f.win.document.querySelector('[data-sgs-access]'));
  f.emit('pagehide');
  assert.equal(f.win.document.querySelector('[data-sgs-access]'), null);
});

test('429 respects a two-minute cooldown and pagehide cancels queued retries', async t => {
  const f = fixture(t);
  await f.start();
  f.requests[0].status(429);
  await f.advance();
  f.emit('online');
  await f.advance(119_999);
  assert.equal(f.requests.length, 1);
  await f.advance(1);
  f.requests[1].status(502);
  await f.advance();
  f.emit('pagehide');
  f.emit('online');
  await f.advance(3_600_000);
  assert.equal(f.requests.length, 2);
  assert.equal(f.entered, 0);
});

test('entry isolates ignored aborts, replaced checks and late replies after navigation', async t => {
  const f = fixture(t);
  await f.start();
  await f.advance(ACCESS_TIMEOUT_MS);
  assert.ok(f.requests[0].signal.aborted);
  await f.advance(30_000);
  f.requests[0].reply(true);
  await f.advance();
  assert.equal(f.entered, 0);
  f.requests[1].status(503);
  await f.advance();
  await f.start();
  f.emit('online');
  await f.advance();
  assert.equal(f.requests.length, 3);
  f.emit('pagehide');
  assert.ok(f.requests[2].signal.aborted);
  f.requests[2].reply(true);
  await f.advance(3_600_000);
  assert.equal(f.requests.length, 3);
  assert.equal(f.entered, 0);
});

test('cross-realm locks see only completion, serialize two installs and preserve storage errors', async t => {
  const f = fixture(t);
  const PagePromise = runInNewContext('Promise');
  f.win.Promise = PagePromise;
  let tail = PagePromise.resolve(), stored, writes = 0;
  const results = [];
  f.win.navigator.locks = { request(_, callback) {
    const job = tail.then(() => {
      const result = callback();
      if (result instanceof Promise) throw Error('Permission denied to access property "then"');
      return result;
    });
    tail = job.then(value => results.push(value), () => results.push('rejected'));
    return job;
  } };
  const gate = Promise.withResolvers();
  const tab = () => scriptIdentity(f.win, async () => stored, async (_, value) => {
    writes++;
    await gate.promise;
    stored = value;
  });
  const one = tab(), two = tab();
  const first = one(), second = two();
  await f.advance();
  assert.equal(writes, 1);
  gate.resolve();
  assert.deepEqual(await Promise.all([first, second]), [stored, stored]);
  assert.equal(await two(), stored);
  assert.match(stored, /^[0-9a-f]{64}$/);
  assert.equal(writes, 1);
  const failure = Error('private storage exception');
  const broken = scriptIdentity(f.win, () => { throw failure; }, () => assert.fail());
  await assert.rejects(broken(), error => error === failure);
  assert.ok(results.length >= 4 && results.every(value => value === undefined));
});

test('a manager without exportFunction uses page locks only after a failed empty probe', async t => {
  const win = new JSDOM('', { runScripts:'dangerously', url:'https://web.sanguosha.com/' }).window;
  t.after(() => win.close());
  let stored, writes = 0, probes = 0, complete = 0;
  let tail = win.Promise.resolve();
  win.navigator.locks = { request(_, callback) {
    if (!(callback instanceof win.Function)) {
      probes++;
      assert.equal(callback(), undefined);
      return Promise.reject(Error('Permission denied to access property "then"'));
    }
    const job = tail.then(callback);
    tail = job.then(value => { assert.equal(value, undefined); complete++; });
    return job;
  } };
  const tab = () => scriptIdentity(win, () => stored, async (_, value) => {
    writes++;
    await new Promise(resolve => setImmediate(resolve));
    stored = value;
  });
  const pair = await Promise.all([tab()(), tab()()]);
  assert.deepEqual(pair, [stored, stored]);
  assert.equal(writes, 1);
  assert.equal(probes, 2);
  const broken = scriptIdentity(win, () => { throw Error('failed read'); }, () => assert.fail());
  await assert.rejects(broken(), /failed read/);
  await tail;
  assert.equal(complete, 3);
  assert.equal(win.document.scripts.length, 0);
  win.navigator.locks.request = () => Promise.reject(Error('storage denied'));
  await assert.rejects(tab()(), /storage denied/);
  assert.equal(writes, 1);
});

test('a stalled script read can recover under the lock without late identity creation', async t => {
  const f = fixture(t);
  f.win.localStorage.setItem(ACCESS_KEY, 'b'.repeat(64));
  let reads = 0, writes = 0, locks = 0;
  f.win.navigator.locks = { request(_, load) { locks++; return load(); } };
  const first = Promise.withResolvers();
  const id = 'a'.repeat(64);
  const identity = scriptIdentity(f.win, () => ++reads === 1 ? first.promise : id, () => { writes++; });
  const warm = identity().catch(() => {});
  await f.start(identity);
  await f.advance(ACCESS_TIMEOUT_MS);
  await warm;
  assert.equal(f.requests.length, 0);
  await f.advance(30_000);
  assert.equal(locks, 2);
  assert.equal(f.requests[0].data.script, id);
  first.resolve(undefined);
  f.requests[0].reply(true);
  await f.advance();
  assert.equal(writes, 0);
  assert.equal(f.entered, 1);
});

test('a pending script write stays serialized across entry retries', async t => {
  const f = fixture(t);
  f.win.localStorage.setItem(ACCESS_KEY, 'b'.repeat(64));
  let stored, writes = 0, locks = 0;
  f.win.navigator.locks = { request(_, load) { locks++; return load(); } };
  const writing = Promise.withResolvers();
  const identity = scriptIdentity(f.win, () => stored, async (_, value) => {
    writes++;
    await writing.promise;
    stored = value;
  });
  await f.start(identity);
  await f.advance(ACCESS_TIMEOUT_MS);
  await f.advance(30_000);
  assert.equal(locks, 1);
  assert.equal(writes, 1);
  assert.equal(f.requests.length, 0);
  writing.resolve();
  await f.advance();
  assert.equal(f.requests.length, 1);
  assert.equal(f.requests[0].data.script, stored);
  f.requests[0].reply(true);
  await f.advance();
  assert.equal(f.entered, 1);
});
