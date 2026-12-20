import test from 'node:test';
import assert from 'node:assert/strict';
import { updateState, watchUpdates } from '../src/core/update-policy.js';
import { ResourceScope } from '../src/core/resources.js';

const day = 86400000, start = 1700000000000;
const step = (saved, days, version, current = '1.0.0') => updateState(saved, current, start + days * day, version);
test('seven days without a valid response, including first run, then recovery', () => {
  const first = step(null, 0);
  assert.equal(first.due, true);
  assert.equal(step(first.state, 6, 'invalid').reason, '');
  assert.equal(step(first.state, 7).reason, 'offline');
  const recovered = step(first.state, 8, '1.0.0');
  assert.equal(recovered.reason, '');
  assert.equal(step(recovered.state, 14).due, false);
  assert.equal(step(recovered.state, 15).reason, 'offline');
});
test('new releases and network retries cannot postpone the original deadline', () => {
  const pending = step(null, 0, '1.1.0').state;
  const next = step(pending, 29, '1.2.0');
  assert.equal(next.reason, '');
  assert.equal(step(next.state, 30, '1.2.0').reason, 'upgrade');
  assert.equal(step(next.state, 30, undefined, '1.1.0').reason, '');
  assert.equal(step(next.state, 40, undefined, '1.2.0').reason, 'offline');
});
test('foreground checks retry on reconnect and ignore results after disposal', async t => {
  const scope = new ResourceScope(), win = new EventTarget(), changes = [];
  t.after(() => scope.dispose());
  Object.assign(win, { document: new EventTarget(), navigator: { onLine: false } });
  let saved, now = start, reply;
  watchUpdates({ scope, win, current:'1.0.0', now:()=>now, key:'test',
    settings:{ get:()=>saved, set:(_,v)=>{saved=v;} },
    check:()=>new Promise(resolve=>{reply=resolve;}), change:r=>changes.push(r) });
  now += 7 * day;
  win.dispatchEvent(new Event('pageshow'));
  win.navigator.onLine = true;
  win.dispatchEvent(new Event('online'));
  await new Promise(setImmediate);
  reply('1.0.0');
  await new Promise(setImmediate);
  assert.deepEqual(changes, ['', 'offline', '']);
  now += 7 * day;
  win.dispatchEvent(new Event('pageshow'));
  await new Promise(setImmediate);
  scope.dispose();
  reply('1.0.0');
  await new Promise(setImmediate);
  assert.equal(changes.at(-1), 'offline');
});
