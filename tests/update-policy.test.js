import test from 'node:test';
import assert from 'node:assert/strict';
import { updateState, watchUpdates } from '../src/core/update-policy.js';
import { ResourceScope } from '../src/core/resources.js';
import { updateGuard } from '../src/core/update-guard.js';
import { GITHUB_MARKET_URL, PUBLIC_UPDATE_URL } from '../src/core/distribution.js';

test('beta rechecks at 48 hours without shortening the offline or upgrade grace periods', () => {
  const hour = 3600000, now = 1800000000000, current = '0.7.22';
  const saved = {checked:now,first:now,target:'0.7.23',since:now};
  assert.equal(updateState(saved,current,now+48*hour-1,undefined,true).due,false);
  assert.equal(updateState(saved,current,now+48*hour,undefined,true).due,true);
  assert.equal(updateState(saved,current,now+48*hour,undefined,true).reason,'');
  assert.equal(updateState(saved,current,now+48*hour).due,false);
  assert.equal(updateState(saved,current,now+7*24*hour,undefined,true).reason,'offline');
  assert.equal(updateState(saved,current,now+30*24*hour,'0.7.25',true).reason,'upgrade');
});

for (const fallback of [false, true]) test('offline guard recovers before mounting via ' + (fallback ? 'GitHub fallback' : 'plain version'), async t => {
  const scope = new ResourceScope(), win = new EventTarget(), changes = [], calls = [];
  t.after(() => scope.dispose());
  const key = 'sgstoolbox:updatePolicy.v1.public';
  const saved = new Map([[key, JSON.stringify({ first: Date.now() - 8 * 86400000 })]]);
  Object.assign(win, {
    document: new EventTarget(), navigator: { onLine: true },
    localStorage: { getItem: k => saved.get(k), setItem: (k, v) => saved.set(k, v) },
    fetch: async url => {
      calls.push(url);
      if (url === PUBLIC_UPDATE_URL + '/version.txt') return new Response(fallback ? 'not a version' : '0.6.565\n');
      if (fallback && url === GITHUB_MARKET_URL + '/catalog.json')
        return Response.json({ schemaVersion: 1, core: { version: '0.6.565' }, plugins: [] });
      throw Error('offline');
    }
  });
  updateGuard(win).watch(scope, reason => changes.push(reason));
  await new Promise(setImmediate);
  assert.deepEqual(changes, ['offline', '']);
  assert.ok(JSON.parse(saved.get(key)).checked);
  assert.equal(calls[0], PUBLIC_UPDATE_URL + '/version.txt');
  if (fallback) assert(calls.includes(GITHUB_MARKET_URL + '/catalog.json'));
  else assert.equal(calls.length, 1);
});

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
