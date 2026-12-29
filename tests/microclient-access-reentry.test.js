import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { createAccessVerifier } from '../microclient/access-host.cjs';
import { guardToolbox } from '../src/core/access-runtime.js';
import { ResourceScope } from '../src/core/resources.js';
import { ACCESS_TIMEOUT_MS } from '../src/shared/access-timeout.js';

const tick = () => new Promise(resolve => setImmediate(resolve));
const page = 'https://web.sanguosha.com/220/h5_2/index.php';
const request = id => ({ action: 'verify-access', code: String(id).padStart(10, '0') });

function fixture(t, { cancellable = true, beta = false } = {}) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'sgs-access-reentry-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const sender = { getURL: () => page };
  const sent = [];
  let active = 0, peak = 0;
  const download = (url, limit, timeout, { body }, setCancel) => {
    const data = JSON.parse(body);
    peak = Math.max(peak, ++active);
    return new Promise((resolve, reject) => {
      const call = { data, cancelled: false,
        finish: (allowed, extra) => resolve(Buffer.from(JSON.stringify({ nonce: data.nonce, allowed, ...extra }))) };
      sent.push(call);
      if (cancellable) setCancel(() => { call.cancelled = true; reject(Error('cancelled')); });
    }).finally(() => { active--; });
  };
  const create = () => createAccessVerifier(() => directory, download, async (_, bytes) => Buffer.from(bytes));
  let verify;
  if (beta) {
    const previous = globalThis.__SGS_TOOLBOX_BETA__;
    try { globalThis.__SGS_TOOLBOX_BETA__ = true; verify = create(); }
    finally {
      if (previous === undefined) delete globalThis.__SGS_TOOLBOX_BETA__;
      else globalThis.__SGS_TOOLBOX_BETA__ = previous;
    }
  } else verify = create();
  return { sender, sent, verify: input => verify(sender, input), peak: () => peak };
}

test('same webview reconnect receives a fresh account receipt and clears the pending state', async t => {
  const f = fixture(t);
  const win = new JSDOM('', { url: page }).window;
  const handlers = new Map(), scope = new ResourceScope(), states = [];
  t.after(() => { scope.dispose(); win.close(); });
  win.ServerProxy = { ConnId: 5, ConnectedSucess1: true, event() {},
    on(type, caller, fn) { handlers.set(type, fn); }, off(type) { handlers.delete(type); } };
  win.__SGS_TOOLBOX_USER_SETTINGS__ = f.verify;
  const login = () => handlers.get('ClientLoginRep')({ Protocol: { UserID: 123, Id: 20202, Result: 1 } });
  const ready = guardToolbox(win, { scope }, (session, getLogin, code, observe) => {
    session.add(observe(({ state }) => states.push(state)));
    return code;
  }, true);
  login();
  await tick();
  assert.equal(f.sent.length, 1);
  login();
  await tick();
  assert.equal(f.sent.length, 2);
  assert.equal(f.sent[0].cancelled, true);
  assert.notEqual(f.sent[1].data.nonce, f.sent[0].data.nonce);
  f.sent[1].finish(true);
  assert.equal(await ready, request(123).code);
  assert.equal(states.at(-1), 'verified');
  assert.equal(states.includes('temporary'), false);
  assert.equal(f.peak(), 1);
});

test('only the newest queued code is checked and a late success cannot authorize its replacement', async t => {
  const f = fixture(t, { cancellable: false });
  const first = assert.rejects(f.verify(request(123)));
  await tick();
  const superseded = assert.rejects(f.verify(request(456)));
  const latest = f.verify(request(789));
  await superseded;
  assert.equal(f.sent.length, 1);
  f.sent[0].finish(true);
  await first;
  await tick();
  assert.deepEqual(f.sent.map(row => row.data.code), [request(123).code, request(789).code]);
  f.sent[1].finish(false);
  assert.equal(await latest, false);
  assert.equal(f.peak(), 1);
});

test('a switch during device initialization never sends the abandoned code', async t => {
  const f = fixture(t);
  const first = assert.rejects(f.verify(request(123)));
  const latest = f.verify(request(456));
  await first;
  await tick();
  assert.deepEqual(f.sent.map(row => row.data.code), [request(456).code]);
  f.sent[0].finish(true);
  assert.equal(await latest, true);
});

test('an expired or navigated login cannot send a deferred verification', async t => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  for (const change of ['expired', 'navigated']) {
    const f = fixture(t, { cancellable: false });
    const first = assert.rejects(f.verify(request(123)));
    await tick();
    const queued = assert.rejects(f.verify(request(456)));
    if (change === 'expired') now += ACCESS_TIMEOUT_MS;
    else f.sender.getURL = () => 'https://web.sanguosha.com/login/index.html';
    f.sent[0].finish(true);
    await Promise.all([first, queued]);
    assert.equal(f.sent.length, 1);
  }
});

test('invalid requests do not displace a live check and beta polls keep their own challenge', async t => {
  const f = fixture(t, { beta: true });
  const first = assert.rejects(f.verify({ ...request(123), beta: 'request' }));
  await tick();
  await assert.rejects(f.verify(request(123)));
  await assert.rejects(f.verify({ ...request(123), beta: 'poll', extra: true }));
  await assert.rejects(f.verify({ __proto__: { beta: 'poll' }, ...request(123), extra: true }));
  assert.equal(f.sent[0].cancelled, false);
  const latest = f.verify({ ...request(123), beta: 'poll' });
  await first;
  await tick();
  assert.deepEqual(f.sent.map(row => row.data.beta), ['request', 'poll']);
  f.sent[1].finish(false, { beta: 'pending', token: 'ABC123', seconds: 58 });
  const result = await latest;
  assert.equal(result.beta, 'pending');
  assert.equal(result.token, 'ABC123');
  assert.equal(f.peak(), 1);
});
