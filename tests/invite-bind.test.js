import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { createAutoInviteBind } from '../src/plugins/invite-bind/automatic.js';
import { codesIn } from '../src/plugins/invite-bind/notebook.js';
import { initializePool, updatePool } from '../services/invite-bind/match-pool.mjs';
import worker from '../services/invite-bind/handler.mjs';

function pool(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const sql = {
    exec(query, ...args) {
      if (query.includes('CREATE TABLE')) { db.exec(query); return; }
      const statement = db.prepare(query);
      if (/^\s*SELECT\b/.test(query)) return { toArray: () => statement.all(...args) };
      statement.run(...args);
    },
  };
  initializePool(sql);
  let now = 1_000_000;
  return {
    advance: ms => { now += ms; },
    poll: (code, remaining = 3, owner = code, generation = 1) => updatePool(sql, { op: 'poll', code, owner, remaining, generation }, now),
    leave: (code, owner = code, generation = 1) => updatePool(sql, { op: 'leave', code, owner, generation }, now),
    report: (code, pair, result, owner = code) => updatePool(sql, { op: 'report', code, owner, pair, result, generation: 1 }, now),
  };
}

test('both online users receive each other once; reporting is idempotent', t => {
  const room = pool(t);
  assert.equal(room.poll('AAAA0001').state, 'waiting');
  assert.equal(room.poll('AAAA0002').state, 'waiting');
  const left = room.poll('AAAA0001');
  assert.equal(left.code, 'AAAA0002');
  assert.equal(room.report('AAAA0001', left.pair, 'ok').state, 'recorded');
  assert.equal(room.report('AAAA0001', left.pair, 'rejected').state, 'recorded');
  const right = room.poll('AAAA0002');
  assert.equal(right.pair, left.pair);
  assert.equal(right.code, 'AAAA0001');
  assert.equal(room.report('AAAA0002', right.pair, 'ok').state, 'recorded');
  assert.equal(room.poll('AAAA0001', 2).state, 'waiting');
  assert.equal(room.poll('AAAA0002', 2).state, 'waiting');
});

test('expired, withdrawn and full members are not selected', t => {
  const room = pool(t);
  room.poll('AAAA0001');
  room.advance(75_001);
  assert.equal(room.poll('BBBB0001', 0).state, 'full');
  assert.equal(room.poll('CCCC0001').state, 'waiting');
  room.leave('CCCC0001');
  assert.equal(room.poll('DDDD0001').state, 'waiting');
  assert.equal(room.poll('DDDD0001').state, 'waiting');
  assert.deepEqual(room.poll('DDDD0001', 3, 'different-key'), { error: 'owner' });
});

test('unknown or rejected result does not tell the other player to bind', t => {
  const room = pool(t);
  room.poll('AAAA0001');
  room.poll('AAAA0002');
  const left = room.poll('AAAA0001');
  room.report('AAAA0001', left.pair, 'unknown');
  assert.equal(room.poll('AAAA0002').state, 'waiting');
  room.advance(180_001);
  assert.equal(room.poll('AAAA0001').state, 'waiting');
  assert.equal(room.poll('AAAA0002').state, 'waiting');
});

test('leave is recorded even before the first poll and old requests cannot undo it', t => {
  const room = pool(t);
  room.leave('AAAA0001');
  assert.equal(room.poll('AAAA0001').state, 'stale');
  assert.equal(room.poll('AAAA0002').state, 'waiting');
  assert.equal(room.poll('AAAA0001', 3, 'AAAA0001', 2).state, 'waiting');
  room.leave('AAAA0001', 'AAAA0001', 1);
  assert.equal(room.poll('AAAA0002').code, 'AAAA0001');
  assert.equal(room.poll('AAAA0001').state, 'stale');
});

test('an immediate reactivation cannot inherit the previous match', t => {
  const room = pool(t);
  room.poll('AAAA0001');
  room.poll('AAAA0002');
  const first = room.poll('AAAA0001');
  assert.equal(first.state, 'matched');
  assert.equal(room.poll('AAAA0001', 3, 'AAAA0001', 2).state, 'waiting');
  assert.equal(room.poll('AAAA0002').state, 'waiting');
  assert.equal(room.poll('AAAA0001').state, 'stale');
});

const pollBody = { act: 123, code: 'AAAA0001', key: 'a'.repeat(64), op: 'poll', remaining: 3, generation: 1 };
const poll = (env, updates = {}) => worker.fetch(new Request('https://pool.example/v3/invite-bind', {
  method: 'POST', body: JSON.stringify({ ...pollBody, ...updates }),
}), env);

test('unverified callers never reach the pool or reserve a code', async () => {
  let reached = 0;
  const base = { MATCH_POOL: { idFromName() { reached++; } } };
  assert.equal((await poll(base)).status, 503);
  const env = { ...base, OWNERSHIP_VERIFIER: { fetch: () => new Response(null, { status: 403 }) } };
  assert.equal((await poll(env)).status, 403);
  assert.equal((await poll(env, { proof: 'untrusted' })).status, 403);
  assert.equal(reached, 0);
});

test('the verifier must approve the exact activity, code, key hash and activation', async () => {
  let binding;
  let namespace;
  const env = {
    OWNERSHIP_VERIFIER: { async fetch(_url, options) {
      binding = JSON.parse(options.body);
      return new Response(null, { status: binding.code === 'AAAA0001' ? 204 : 403 });
    } },
    MATCH_POOL: {
      idFromName(name) { namespace = name; return name; },
      get: () => ({ exchange: request => ({ ok: !!request.owner, state: 'waiting' }) }),
    },
  };
  assert.equal((await poll(env, { proof: 'fixture' })).status, 200);
  assert.equal(namespace, 'v3:123');
  assert.deepEqual(binding, { act: 123, code: 'AAAA0001', proof: 'fixture', generation: 1,
    owner: 'ffe054fe7ae0cb6dc65c3af9b61d5209f439851db43d0ba5997337df154668eb' });
  assert.equal((await poll(env, { proof: 'fixture', code: 'BBBB0001' })).status, 403);
});

const MATCH = 'a51ab5ba-6f3a-40be-89d1-57831e5a70de';
function gameFixture(t, { used = 0, result = 0, hidden = false, act = 123, waitForPoll } = {}) {
  let tick;
  const scope = new AbortController();
  const key = 'auto-invite-bind-v2:123';
  const origin = 'https://pairing.example';
  const settings = new Map([[key, { enabled: true, origin, act, generation: 1 }]]);
  const dom = new JSDOM('<main></main>', { pretendToBeVisual: !hidden });
  const sent = [];
  let handler;
  let busy = false;
  const binds = [];
  const manager = {
    GetConfig: () => ({ dailyBindLimit: 3 }),
    IsBatchConfigLoaded: () => true, IsOpen: () => true, IsInTime: () => true,
    GetCode: () => 'AAAA0001', GetDailyBindUsed: () => used,
    IsBusy: () => busy, isArchiveRequestActive: () => busy,
    on: (_event, _caller, run) => { handler = run; },
    off: () => { handler = undefined; },
    RequestBind(id, code) {
      binds.push([id, code]);
      busy = true;
      queueMicrotask(() => {
        busy = false;
        handler?.(id, result);
      });
    },
  };
  const view = { enterSt: 1, inputtxt: {}, bindProgressTxt: {}, ActId: 123, mgr: manager,
    Config: { dailyBindLimit: 3 }, onBindBtnClick() {}, isUnavailable() {} };
  const render = createAutoInviteBind({
    native: { account: () => ({ id: '123' }) },
    game: { getClass: () => ({ prototype: { get mgr() { return manager; } } }), isInGame: () => false },
    scope: { signal: scope.signal, interval: fn => { tick = fn; } },
    storage: { get: (id, fallback) => settings.get(id) ?? fallback, set: (id, value) => settings.set(id, value) },
    document: dom.window.document,
    window: { crypto, Laya: { stage: { _children: [view] } }, async fetch(url, options) {
      assert.equal(url, origin + '/v3/invite-bind');
      assert.equal(options.credentials, 'omit');
      const body = JSON.parse(options.body);
      sent.push(body);
      if (body.op === 'poll') await waitForPoll?.(options.signal);
      return { ok: true, async json() {
        return body.op === 'poll'
          ? { ok: true, state: 'matched', code: 'AAAA0002', pair: MATCH }
          : { ok: true, state: 'recorded' };
      } };
    } },
  }, origin, { getOwnershipProof: () => 'verified-fixture' });
  const mount = () => {
    const container = dom.window.document.querySelector('main');
    const cleanup = render(container);
    t.after(cleanup);
    return container;
  };
  t.after(() => { scope.abort(); dom.window.close(); });
  return { tick, key, settings, binds, sent, mount, get handler() { return handler; } };
}

test('first use reads the opened game dialog, submits one bind and reports success', async t => {
  const f = gameFixture(t, { act: undefined });
  f.settings.get(f.key).act = undefined;
  f.tick();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(f.binds, [[123, 'AAAA0002']]);
  assert.deepEqual(f.sent.map(({ op, result }) => [op, result]), [['poll', undefined], ['report', 'ok']]);
  assert.equal(f.settings.get(f.key).act, 123);
  assert.equal(f.settings.get(f.key).pending, null);
  assert.equal(f.handler, undefined);
});

test('unknown game result is reported and pauses the current account', async t => {
  const f = gameFixture(t, { result: -1 });
  f.tick();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.binds.length, 1);
  assert.equal(f.sent.find(row => row.op === 'report').result, 'unknown');
  assert.equal(f.settings.get(f.key).enabled, false);
  assert.equal(f.settings.get(f.key).review, true);
});

test('close and immediately reopen cannot consume a delayed match response', async t => {
  let complete;
  let signal;
  const f = gameFixture(t, { waitForPoll: currentSignal => {
    signal = currentSignal;
    return new Promise(resolve => { complete = resolve; });
  } });
  const panel = f.mount();
  f.tick();
  await new Promise(resolve => setImmediate(resolve));
  const toggle = panel.querySelector('button');
  toggle.click();
  toggle.click();
  assert.equal(signal.aborted, true);
  assert.equal(f.settings.get(f.key).generation, 2);
  assert.equal(f.sent.find(row => row.op === 'leave').generation, 1);
  complete();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.binds.length, 0);
});

test('the default plugin displays the unavailable state without scheduling or requests', () => {
  const dom = new JSDOM('<main></main>');
  const panel = dom.window.document.querySelector('main');
  const render = createAutoInviteBind({ document: dom.window.document });
  const dispose = render(panel);
  assert.match(panel.textContent, /暂未开放/);
  assert.equal(panel.querySelector('button'), null);
  dispose();
  assert.equal(panel.childElementCount, 0);
  dom.window.close();
});

test('game limit and hidden pages prevent automatic submission', async t => {
  const limited = gameFixture(t, { used: 3 });
  const hidden = gameFixture(t, { hidden: true });
  limited.tick();
  hidden.tick();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(limited.sent[0].remaining, 0);
  assert.deepEqual(limited.binds, []);
  assert.deepEqual(hidden.sent, []);
  assert.deepEqual(hidden.binds, []);
});

test('notebook reads the activity prefix, normalizes and deduplicates codes', () => {
  assert.deepEqual(codesIn('三国杀OL周年庆 ab12cd34\n绑定码：AB12CD34\n我的码：QWERTY12'), ['AB12CD34', 'QWERTY12']);
});
