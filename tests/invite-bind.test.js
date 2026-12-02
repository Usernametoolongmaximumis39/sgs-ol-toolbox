import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createAutoInviteBind } from '../src/plugins/invite-bind/automatic.js';
import { codesIn } from '../src/plugins/invite-bind/notebook.js';
import { initializePool, updatePool } from '../services/invite-bind/match-pool.mjs';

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
    poll: (code, remaining = 3, owner = code) => updatePool(sql, { op: 'poll', code, owner, remaining }, now),
    leave: (code, owner = code) => updatePool(sql, { op: 'leave', code, owner }, now),
    report: (code, pair, result, owner = code) => updatePool(sql, { op: 'report', code, owner, pair, result }, now),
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

const MATCH = 'a51ab5ba-6f3a-40be-89d1-57831e5a70de';
function gameFixture(t, { used = 0, result = 0, hidden = false, act = 123 } = {}) {
  let tick;
  const scope = new AbortController();
  const key = 'auto-invite-bind-v2:123';
  const origin = 'https://pairing.example';
  const settings = new Map([[key, { enabled: true, origin, act }]]);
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
  createAutoInviteBind({
    native: { account: () => ({ id: '123' }) },
    game: { getClass: () => ({ prototype: { get mgr() { return manager; } } }), isInGame: () => false },
    scope: { signal: scope.signal, interval: fn => { tick = fn; } },
    storage: { get: (id, fallback) => settings.get(id) ?? fallback, set: (id, value) => settings.set(id, value) },
    document: { hidden },
    window: { crypto, Laya: { stage: { _children: [view] } }, async fetch(url, options) {
      assert.equal(url, origin + '/v2/invite-bind');
      assert.equal(options.credentials, 'omit');
      const body = JSON.parse(options.body);
      sent.push(body);
      return { ok: true, async json() {
        return body.op === 'poll'
          ? { ok: true, state: 'matched', code: 'AAAA0002', pair: MATCH }
          : { ok: true, state: 'recorded' };
      } };
    } },
  }, origin);
  t.after(() => scope.abort());
  return { tick, key, settings, binds, sent, get handler() { return handler; } };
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
  assert.equal(f.sent[1].result, 'unknown');
  assert.equal(f.settings.get(f.key).enabled, false);
  assert.equal(f.settings.get(f.key).review, true);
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
