import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { guardToolbox } from '../src/core/access-runtime.js';
import { DENIAL_KEY, ACCESS_KEY, ACCESS_URL, checkAccess, checkEntryDevice, scriptIdentity, verifyRuntime } from '../src/core/access-check.js';
import { publicNotice } from '../src/core/access-notice.js';
import { ResourceScope } from '../src/core/resources.js';
import { ACCESS_FAILURE } from '../src/shared/access-failure.js';
import { ACCESS_TIMEOUT_MS, ACCESS_RECHECK_MS } from '../src/shared/access-timeout.js';

const tick = () => new Promise(resolve => setImmediate(resolve));
const notice = {state:'open', ref:'BAN-0123456789ABCDEF', until:1893456000, issue:null};
test('entry and login checks allow slow responses but ignore replies after 12 seconds', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fixture(t);
  f.win.localStorage.setItem(DENIAL_KEY, '1');
  let entered = false;
  checkEntryDevice(f.win, () => { entered = true; });
  f.start();
  f.login(123);
  await tick();
  assert.equal(f.pending.length, 2);
  t.mock.timers.tick(11_999);
  for (const request of f.pending) assert.equal(request.init.signal.aborted, false);
  t.mock.timers.tick(1);
  for (const request of f.pending) {
    assert.equal(request.init.signal.aborted, true);
    request.reply(true);
  }
  await tick();
  assert.equal(entered, false);
  assert.equal(f.grants.length, 0);
  checkEntryDevice(f.win, () => { entered = true; });
  f.renew();
  await tick();
  assert.equal(f.pending.length, 4);
  t.mock.timers.tick(8_000);
  for (const request of f.pending.slice(2)) request.reply(true);
  await tick();
  assert.equal(entered, true);
  assert.equal(f.grants.length, 1);
});
test('device-only denial can show a public draft before core startup and is removed on navigation', async t => {
  const {win,pending} = fixture(t);
  let entered = false;
  checkEntryDevice(win, ()=>{entered=true;});
  await tick();
  assert.equal(pending[0].data.code,'');
  pending[0].reply(false, undefined, notice);
  await tick();
  assert.equal(entered,false);
  const host = win.document.querySelector('[data-sgs-access]');
  assert.match(host.shadowRoot.querySelector('a').href, /issues\/new\?/);
  assert.equal(host.shadowRoot.querySelector('code').textContent, notice.ref);
  assert.equal(host.shadowRoot.querySelector('#appeal').hidden,true);
  host.shadowRoot.querySelector('.dismiss').click();
  assert.equal(host.isConnected,false);
  assert.equal(entered,false);
  win.dispatchEvent(new win.Event('pagehide'));
  assert.equal(host.isConnected,false);
});
test('unknown, malformed and final notices cannot authorize appeals', () => {
  for (const changes of [{state:'unknown'},{ref:notice.ref+'?code=1'},{state:'pending',issue:0},
    {until:null},{issue:3},{state:'more',issue:'10'}]) assert.equal(publicNotice({...notice,...changes}),null);
  for (const state of ['permanent','rejected']) assert.deepEqual(publicNotice({...notice,state}),{state});
  assert.deepEqual(publicNotice({...notice, link:'https://example.invalid', reason:'internal'}),notice);
  for (const basis of ['device','linked']) assert.deepEqual(
    publicNotice({...notice, basis, publicReason:'不可转发'}),{...notice,basis});
  for (const message of ['<span>', '123456789', 'a.com']) assert.deepEqual(
    publicNotice({...notice, basis:'manual', publicReason:message}),{...notice,basis:'manual'});
});
test('close removes all UI without ending verification or reopening after a reconnect', async t => {
  const f = fixture(t);
  f.win.localStorage.setItem(DENIAL_KEY, '1');
  const current = () => f.win.document.querySelector('[data-sgs-access]');
  f.start(); f.login(123); await tick();
  f.pending[0].reply(false,undefined,{...notice,basis:'manual',publicReason:'滥用反馈功能'});
  await tick();
  const root = current().shadowRoot;
  assert.equal(root.querySelector('.reason').textContent,'滥用反馈功能');
  root.querySelector('.dismiss').click();
  assert.equal(current(),null);
  f.win.dispatchEvent(new f.win.Event('offline'));
  f.renew(); await tick();
  f.pending[1].reply(false,undefined,notice);
  await tick();
  assert.equal(current(),null);
  assert.equal(f.grants.length,0);
  f.login(124); await tick();
  f.pending[2].reply(false);
  await tick();
  assert.match(current().shadowRoot.querySelector('.reason').textContent,/黑名单/);
  assert.equal(current().shadowRoot.querySelector('a,form,nav'),null);
  assert.equal(f.grants.length,0);
});
test('runtime preserves unsent text on an identical denial and clears stale notices on errors and logout', async t => {
  const f = fixture(t);
  f.win.localStorage.setItem(DENIAL_KEY, '1');
  f.start(); f.login(123);
  await tick();
  const current = () => f.win.document.querySelector('[data-sgs-access]');
  f.pending[0].reply(false,undefined,notice);
  await tick();
  const original = current();
  original.shadowRoot.querySelector('textarea').value = 'test';
  f.renew(); await tick();
  f.pending[1].reply(false,undefined,notice);
  await tick();
  assert.equal(current().shadowRoot.querySelector('textarea').value,'test');
  f.renew(); await tick();
  f.pending[2].reply(false,'bad',notice);
  await tick();
  assert.equal(current(),null);
  f.renew(); await tick();
  f.pending[3].reply(false,undefined,notice);
  await tick();
  assert.ok(current());
  f.handlers.get('ClientLogoutRep')();
  assert.equal(current(),null);
  assert.equal(f.grants.length,0);
});
test('script manager identity is independent of site storage and unavailable storage cannot silently downgrade', async t => {
  const {win, pending} = fixture(t);
  const manager = new Map();
  const load = () => scriptIdentity(win, key => manager.get(key), (key, value) => manager.set(key, value));
  const identity = load();
  const id = await identity();
  assert.match(id, /^[0-9a-f]{64}$/);
  const {signal} = new win.AbortController();
  for (let i = 0; i < 2; i++) {
    win.localStorage.clear();
    const verify = checkAccess(win, '0000000001', signal, load());
    await tick();
    assert.equal(pending[i].data.script, id);
    assert.notEqual(pending[i].data.device, id);
    pending[i].reply(true);
    assert.equal(await verify, true);
  }
  assert.notEqual(pending[0].data.device, pending[1].data.device);
  for (const bad of [scriptIdentity(win, () => 'broken', ()=>{}), scriptIdentity(win, ()=>{}, ()=>{}),
    scriptIdentity(win, async () => { throw Error(); }, ()=>{})]) {
    await assert.rejects(checkAccess(win, '0000000001', signal, bad));
  }
  assert.equal(pending.length,2);
});
test('microclient sends only the current code via IPC and refuses a non-boolean response', async t => {
  const {win, pending} = fixture(t);
  const {signal} = new win.AbortController();
  for (const reply of [true, false, 'allowed', {allowed:true}]) {
    win.__SGS_TOOLBOX_USER_SETTINGS__ = async message => {
      assert.deepEqual(message, {action:'verify-access', code:'0000000001'});
      return reply;
    };
    const check = verifyRuntime(win, '0000000001', signal, true);
    if (typeof reply === 'boolean') assert.equal(await check, reply);
    else await assert.rejects(check);
  }
  assert.equal(pending.length,0);
  assert.equal(win.localStorage.length,0);
});
function fixture(t, policy) {
  const win = new JSDOM('', {url:'https://web.sanguosha.com/220/h5_2/index.php'}).window;
  const scope = new ResourceScope(), api = { scope }, grants = [], pending = [];
  const handlers = new Map();
  win.ServerProxy = { ConnId: 5, ConnectedSucess1: true, event() {},
    on(type, caller, fn) { handlers.set(type, fn); }, off(type) { handlers.delete(type); } };
  win.console.warn = () => {};
  win.fetch = (url, init) => new Promise(resolve => {
    assert.equal(url, ACCESS_URL);
    const data = JSON.parse(init.body);
    pending.push({ data, init, reply: (allowed, nonce=data.nonce, notice) => resolve({status:200,json:async()=>({allowed,nonce,notice})}) });
  });
  const start = () => guardToolbox(win, api, (session, getLogin, code, observeVerification) => {
    grants.push({ code, session, observeVerification });
    api.manager = {};
    return api;
  }, false, undefined, policy);
  const login = (UserID, extra={}) => handlers.get('ClientLoginRep')({Protocol:{UserID, Id:20202,Result:1,...extra}});
  t.after(()=>{scope.dispose(); win.close();});
  return {win, api, pending, grants, start, login, handlers, renew:()=>win.dispatchEvent(new win.Event('online'))};
}

test('only the native main account can open a runtime and old grants cannot follow a switch', async t => {
  const f = fixture(t);
  f.win.localStorage.setItem(DENIAL_KEY, "1");
  f.win.__SGS_TOOLBOX_DEMO__ = {self:{ClientId:500}};
  const ready = f.start();
  f.login(500, {FromSocket2:true});
  await tick();
  assert.equal(f.pending.length,0);
  f.login(123);
  await tick();
  f.login(456);
  await tick();
  const [old, current] = f.pending;
  assert.equal(old.init.signal.aborted,true);
  assert.equal(old.data.device,current.data.device);
  old.reply(true);
  current.reply(true,'wrong');
  await tick();
  assert.equal(f.grants.length,0);
  f.renew();
  await tick();
  f.pending[2].reply(true);
  assert.equal(await ready,f.api);
  assert.equal(f.grants[0].code,'0000000456');
  f.handlers.get('ClientLogoutRep')();
  assert.equal(f.grants[0].session.closed,true);
  assert.equal(f.api.manager,undefined);
  f.api.scope.dispose();
  assert.equal(f.handlers.size,0);
});

test('denied refresh, storage failure, invalid identity and unmount all fail closed', async t => {
  const f = fixture(t);
  f.win.UserData = {self:{ClientId:77}};
  const ready=f.start();
  await tick();
  f.pending[0].reply(true);
  await ready;
  f.win.dispatchEvent(new f.win.StorageEvent("storage", {key:ACCESS_KEY}));
  await tick();
  f.pending[1].reply(false);
  await tick();
  assert.equal(f.grants[0].session.closed,true);
  f.win.localStorage.setItem(ACCESS_KEY,'invalid');
  f.renew();
  await tick();
  assert.equal(f.pending.length,2);
  f.win.localStorage.removeItem(ACCESS_KEY);
  f.win.UserData.self.ClientId=0;
  f.renew();
  await tick();
  assert.equal(f.pending.length,2);
  f.win.UserData.self.ClientId=88;
  f.renew();
  await tick();
  f.api.scope.dispose();
  f.pending[2].reply(true);
  await tick();
  assert.equal(f.grants.length,1);
});

test('policy change releases active runtime, records only after authorization and never overrides a denial', async t => {
  let update;
  const sessions = [];
  const f = fixture(t, {
    watch(scope, change) { update = reason => change(reason, {}); update(''); },
    record(scope) { sessions.push(scope); }
  });
  const ready = f.start();
  f.login(123);
  await tick();
  f.pending[0].reply(true);
  await ready;
  update('offline');
  assert.equal(f.grants[0].session.closed, true);
  await tick();
  assert.equal(f.pending.length, 1);
  assert.equal(sessions.length, 1);
  assert.equal(f.api.manager, undefined);
  update('');
  assert.equal(sessions[0].closed, true);
  await tick();
  assert.equal(f.pending.length, 1);
  assert.equal(f.grants.length, 2);
  // A connectivity event alone does not expire a successful update check.
  f.win.dispatchEvent(new f.win.Event('offline'));
  assert.equal(f.grants[1].session.closed, false);
  assert.equal(sessions.length, 1);
  update('offline');
  assert.equal(f.grants[1].session.closed, true);
  assert.equal(sessions.length, 2);
  f.renew();
  await tick();
  assert.equal(f.pending.length, 1);
  assert.equal(sessions[1].closed, false);
  // A changed device forces a fresh decision even in record-only mode.
  f.win.dispatchEvent(new f.win.StorageEvent('storage', {key:ACCESS_KEY}));
  await tick();
  assert.equal(sessions[1].closed, true);
  assert.equal(f.pending.length, 2);
  f.pending[1].reply(false);
  await tick();
  assert.equal(sessions[1].closed, true);
  update('');
  update('offline');
  f.win.dispatchEvent(new f.win.Event('offline'));
  assert.equal(sessions.length, 2);
  assert.equal(f.grants.length, 2);
  assert.equal(f.api.manager, undefined);
});

test('access reminder is per login, survives retries and clears on recovery', async t => {
  const f = fixture(t), prompts = [], states = [];
  f.win.Laya = {stage:{ged:{_events:{}, ShowTextPrompt: text => prompts.push(text)}}};
  f.start();
  f.login(123);
  await tick();
  const first = f.grants[0];
  first.session.add(first.observeVerification(value => states.push(value)));
  f.pending[0].reply(true, 'wrong');
  await tick();
  assert.equal(states.at(-1).state, 'temporary');
  assert.ok(states.at(-1).until > Date.now());
  assert.match(prompts[0], /联网校验暂未完成/);
  f.renew();
  await tick();
  f.pending[1].reply(true, 'wrong');
  await tick();
  assert.equal(prompts.length, 1);
  f.renew();
  await tick();
  f.pending[2].reply(true);
  await tick();
  assert.deepEqual(states.map(item => item.state), ['pending','temporary','verified']);
  f.login(456);
  await tick();
  assert.equal(first.session.closed, true);
  f.grants[1].observeVerification(value => states.push(value))();
  assert.equal(states.at(-1).state, 'pending');
});

test('a stuck transport times out, allows one shared manual retry and ignores the late reply', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  const f = fixture(t), states = [];
  Object.defineProperty(f.win.navigator, 'onLine', {value:false});
  f.start(); f.login(123); await tick();
  const first = f.grants[0], key = 'sgs-toolbox-access-failure-v1.' + first.code;
  first.session.add(first.observeVerification(value => states.push(value)));
  t.mock.timers.tick(ACCESS_TIMEOUT_MS);
  await tick();
  assert.equal(f.pending[0].init.signal.aborted, true);
  const temporary = states.at(-1);
  assert.equal(temporary.failure, ACCESS_FAILURE.timeout);
  const since = f.win.localStorage.getItem(key);
  assert.ok(since);
  const retry = temporary.retry();
  assert.equal(temporary.retry(), retry);
  await tick();
  assert.equal(f.pending.length, 2);
  assert.notEqual(f.pending[1].data.nonce, f.pending[0].data.nonce);
  f.pending[1].reply(true,'bad');
  await retry;
  assert.equal(f.win.localStorage.getItem(key), since);
  assert.equal(states.at(-1).failure, ACCESS_FAILURE.receipt);
  assert.equal(temporary.retry(), undefined);
  const again = states.at(-1).retry();
  await tick();
  f.pending[2].reply(true);
  await again;
  f.pending[0].reply(false);
  await tick();
  assert.equal(states.at(-1).state, 'verified');
  assert.equal(typeof states.at(-1).retry, 'function');
  assert.equal(temporary.retry(), undefined);
  assert.equal(f.win.localStorage.getItem(key), null);
  assert.equal(f.win.localStorage.getItem(DENIAL_KEY), null);
  assert.equal(first.session.closed, false);
  assert.equal(f.grants.length, 1);
});

test('manual verification is local to a login and a fresh refusal still stops the session', async t => {
  const f = fixture(t);
  f.start(); f.login(123); await tick();
  f.pending[0].reply(true,'bad'); await tick();
  let retry;
  f.grants[0].observeVerification(value => { retry = value.retry; })();
  f.login(456); await tick();
  assert.equal(retry(), undefined);
  f.pending[1].reply(true,'bad'); await tick();
  assert.equal(retry(), undefined);
  assert.equal(f.pending.length, 2);
  f.grants[1].observeVerification(value => { retry = value.retry; })();
  const check = retry(); await tick();
  assert.equal(f.pending[2].data.code, '0000000456');
  f.pending[2].reply(false);
  await check;
  assert.equal(f.grants[1].session.closed, true);
  assert.equal(f.win.localStorage.getItem(DENIAL_KEY), '1');
  assert.equal(retry(), undefined);
});

test('retry just before expiry does not extend temporary use while the reply is pending', async t => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const f = fixture(t);
  f.start(); f.login(123); await tick();
  f.pending[0].reply(true,'bad'); await tick();
  let temporary;
  f.grants[0].observeVerification(value => { temporary = value; })();
  now = temporary.until - 1;
  const retry = temporary.retry(); await tick();
  const key = 'sgs-toolbox-access-failure-v1.0000000123';
  f.win.localStorage.removeItem(key);
  f.win.dispatchEvent(new f.win.StorageEvent('storage', {key}));
  now++;
  f.win.dispatchEvent(new f.win.Event('offline'));
  assert.equal(f.grants[0].session.closed, true);
  assert.equal(f.api.manager, undefined);
  assert.equal(f.pending[1].init.signal.aborted, false);
  f.pending[1].reply(true); await retry;
  assert.equal(f.grants.length, 2);
  assert.ok(f.api.manager);
});

test('temporary verification reports fixed reasons without raw exceptions or response text', async t => {
  const f = fixture(t);
  const secret = 'secret-account-id';
  f.win.fetch = async () => { throw Error(secret); };
  f.start(); f.login(123); await tick();
  let result;
  f.grants[0].session.add(f.grants[0].observeVerification(value => { result = value; }));
  assert.equal(result.failure, ACCESS_FAILURE.network);
  assert.ok(!JSON.stringify(result).includes(secret));
  for (const [status, reason] of [[429,'busy'],[503,'service'],[200,'receipt']]) {
    f.win.fetch = async () => new Response(secret, {status});
    await result.retry();
    assert.equal(result.failure, ACCESS_FAILURE[reason]);
    assert.ok(!JSON.stringify(result).includes(secret));
  }
  f.win.localStorage.setItem(ACCESS_KEY, secret);
  await result.retry();
  assert.equal(result.failure, ACCESS_FAILURE.storage);
  assert.ok(!JSON.stringify(result).includes(secret));
});

test('repeated foreground events do not duplicate checks, long pauses cause one catch-up per interval', async t => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const f = fixture(t);
  const doc = f.win.document;
  Object.defineProperty(doc, 'hidden', {value:false});
  const foreground = () => doc.dispatchEvent(new f.win.Event('visibilitychange'));
  const ready = f.start();
  f.login(123);
  await tick();
  f.pending[0].reply(true);
  await ready;
  for (const delay of [30000,60000,ACCESS_RECHECK_MS-90001]) {
    now += delay;
    foreground();
    f.renew();
    await tick();
    assert.equal(f.pending.length, 1);
    assert.equal(f.grants[0].session.closed, false);
  }
  for (const delay of [1,3600000,86400000]) {
    now += delay;
    const count = f.pending.length;
    foreground();
    f.renew();
    foreground();
    await tick();
    assert.equal(f.pending.length, count+1);
    assert.equal(f.grants.length, 1);
    assert.equal(f.grants[0].session.closed, false);
    f.pending.at(-1).reply(true);
    await tick();
    foreground();
    await tick();
    assert.equal(f.pending.length,count+1);
  }
  f.handlers.get('ClientLogoutRep')();
  assert.equal(f.grants[0].session.closed, true);
  f.login(123);
  await tick();
  assert.equal(f.pending.length, 5);
  const failedAt = now;
  f.pending.at(-1).reply(true, 'wrong');
  await tick();
  let receipt;
  f.grants[1].observeVerification(value => { receipt = value; })();
  assert.equal(receipt.state, 'temporary');
  assert.equal(receipt.until, failedAt + 7 * 86400000);
  assert.match(receipt.reminder, /联网校验暂未完成/);
  now += 3600000;
  foreground();
  await tick();
  assert.equal(f.pending.length, 6);
  f.pending.at(-1).reply(true,'wrong');
  await tick();
  assert.equal(f.grants.length, 2);
  assert.equal(f.grants[1].session.closed, false);
  now = failedAt + 7 * 86400000 - 1;
  foreground();
  await tick();
  assert.equal(f.pending.length, 7);
  f.pending.at(-1).reply(true,'wrong');
  await tick();
  assert.equal(f.grants[1].session.closed, false);
  now += 1;
  foreground();
  assert.equal(f.pending.length, 7);
  assert.equal(f.grants[1].session.closed, true);
  assert.equal(f.api.manager, undefined);
});

test('automatic checks run without user events, retry with backoff, recover and stop on denial', async t => {
  t.mock.timers.enable({apis:['setInterval']});
  let now = 1800000000000;
  t.mock.method(Date,'now',()=>now);
  const f = fixture(t), states = [], key = 'sgs-toolbox-access-failure-v1.0000000123';
  f.start(); f.login(123); await tick();
  f.grants[0].session.add(f.grants[0].observeVerification(value => states.push(value)));
  const advance = async delay => {
    const n=f.pending.length;
    now+=delay-1;
    t.mock.timers.tick(500); await tick();
    assert.equal(f.pending.length,n);
    now++;
    t.mock.timers.tick(500); await tick();
    assert.equal(f.pending.length,n+1);
    assert.equal(new Set(f.pending.map(entry=>entry.data.nonce)).size,n+1);
  };
  f.pending[0].reply(true); await tick();
  const verified = states.at(-1);
  await advance(1800000);
  assert.equal(states.at(-1),verified);
  const concurrent = verified.retry();
  assert.equal(f.pending.length,2);
  f.pending[1].reply(true,'wrong'); await concurrent;
  const first = f.win.localStorage.getItem(key);
  assert.equal(Number(first),Date.now());
  assert.equal(verified.retry(),undefined);
  for (const wait of [30000,120000,300000,900000,900000]) {
    await advance(wait);
    assert.equal(f.win.localStorage.getItem(key),first);
    assert.equal(f.grants.length,1);
    f.pending.at(-1).reply(true,'wrong'); await tick();
  }
  await advance(900000);
  f.pending.at(-1).reply(true); await tick();
  assert.equal(f.win.localStorage.getItem(key),null);
  assert.deepEqual(states.map(item=>item.state),['pending','verified','temporary','verified']);
  assert.equal(f.grants[0].session.closed,false);
  await advance(1800000);
  f.pending.at(-1).reply(true,'wrong'); await tick();
  await advance(30000);
  f.pending.at(-1).reply(false); await tick();
  assert.equal(f.grants[0].session.closed,true);
  assert.equal(f.win.localStorage.getItem(DENIAL_KEY),'1');
  const last=f.pending.length;
  now+=3600000;
  t.mock.timers.tick(500); await tick();
  assert.equal(f.pending.length,last);
});

test('expired access stays paused across failures and automatically resumes on a valid reply', async t => {
  t.mock.timers.enable({apis:['Date','setInterval'],now:1800000000000});
  const f=fixture(t), key='sgs-toolbox-access-failure-v1.0000000123';
  const prompts = [];
  f.win.Laya = {stage:{ged:{_events:{}, ShowTextPrompt: text => prompts.push(text)}}};
  const first=String(Date.now()-7*86400000);
  f.win.localStorage.setItem(key,first);
  const ready=f.start();
  f.login(123); await tick();
  f.pending[0].reply(true,'wrong'); await tick();
  assert.equal(f.grants.length,0);
  t.mock.timers.tick(30000); await tick();
  assert.equal(f.pending.length,2);
  assert.equal(f.grants.length,0);
  assert.equal(f.win.localStorage.getItem(key),first);
  assert.deepEqual(prompts, ['工具箱已暂停。' + ACCESS_FAILURE.receipt + '。将自动重试。']);
  f.pending[1].reply(true); await tick();
  assert.equal(f.grants.length,1);
  assert.equal(await ready,f.api);
  assert.equal(f.win.localStorage.getItem(key),null);
});

test('a shared expiry before the first reply does not diagnose a network failure', async t => {
  const f = fixture(t), prompts = [];
  f.win.Laya = {stage:{ged:{_events:{}, ShowTextPrompt: text => prompts.push(text)}}};
  f.start(); f.login(123); await tick();
  const key = 'sgs-toolbox-access-failure-v1.0000000123';
  const newValue = String(Date.now()-7*86400000);
  f.win.localStorage.setItem(key, newValue);
  f.win.dispatchEvent(new f.win.StorageEvent('storage', {key,newValue}));
  f.win.dispatchEvent(new f.win.Event('offline'));
  assert.deepEqual(prompts, ['工具箱已暂停。联网核验尚未完成。将自动重试。']);
  f.pending[0].reply(true); await tick();
  assert.ok(f.api.manager);
});

test('expiry forwards only the safe previous failure to native recording mode', async t => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const notices = [];
  const f = fixture(t, {
    watch(scope, change) { change('', {}); },
    record(scope, login, reason, state, message) { notices.push(message); }
  });
  f.win.fetch = async () => { throw Error('private exception details'); };
  const ready = f.start();
  f.login(123);
  await ready;
  now += 7 * 86400000;
  f.win.dispatchEvent(new f.win.Event('offline'));
  await tick();
  assert.equal(f.grants[0].session.closed, true);
  assert.deepEqual(notices, [ACCESS_FAILURE.network + '。将自动重试。']);
});

test('a rate limit waits two minutes and manual success replaces the pending retry', async t => {
  let now = Date.now();
  t.mock.method(Date,'now',()=>now);
  const f = fixture(t), deliver = f.win.fetch;
  const wake = () => f.win.dispatchEvent(new f.win.Event('offline'));
  f.win.fetch = async()=>new Response('',{status:429});
  f.start(); f.login(123); await tick();
  f.win.fetch = deliver;
  now+=119999; f.renew(); wake(); await tick();
  assert.equal(f.pending.length,0);
  now++; wake(); await tick();
  assert.equal(f.pending.length,1);
  f.pending[0].reply(true,'wrong'); await tick();
  let state;
  f.grants[0].session.add(f.grants[0].observeVerification(value=>{state=value;}));
  const job = state.retry(); await tick();
  f.pending[1].reply(true); await job;
  now+=120000; wake(); await tick();
  assert.equal(state.state,'verified');
  assert.equal(f.pending.length,2);
  const manual = state.retry(); await tick();
  assert.equal(f.pending.length,3);
  f.pending[2].reply(true); await manual;
  assert.equal(state.checkedAt,now);
  f.handlers.get('ClientLogoutRep')();
  now+=3600000; wake(); await tick();
  assert.equal(f.pending.length,3);
});

test('new denial tears down loaded plugins and blocks the next start until cleared', async t => {
  const f = fixture(t);
  f.start();
  f.login(123);
  await tick();
  assert.ok(f.api.manager);
  f.pending[0].reply(false, undefined, {...notice,basis:'device'});
  await tick();
  assert.equal(f.grants[0].session.closed, true);
  assert.equal(f.api.manager, undefined);
  assert.equal(f.win.localStorage.getItem(DENIAL_KEY), '1');
  f.login(456);
  await tick();
  assert.equal(f.grants.length, 1);
  f.pending[1].reply(true);
  await tick();
  assert.equal(f.grants.length, 2);
  assert.equal(f.win.localStorage.getItem(DENIAL_KEY), null);
});
test('switching during initialization never verifies the abandoned account', async t => {
  const f = fixture(t);
  const starts = [];
  const ready = guardToolbox(f.win, f.api, session => new Promise(resolve => {
    starts.push({session, resolve});
  }));
  f.login(123);
  await tick();
  assert.equal(f.pending.length, 0);
  f.login(456);
  await tick();
  assert.equal(starts[0].session.closed, true);
  starts[0].resolve(f.api);
  await tick();
  assert.equal(f.pending.length, 0);
  starts[1].resolve(f.api);
  await tick();
  assert.equal(f.pending.length, 1);
  assert.equal(f.pending[0].data.code, '0000000456');
  f.pending[0].reply(true);
  assert.equal(await ready, f.api);
});

test('signed Full window preserves temporary access across stale failures until server expiry', async t => {
  const { fullStamp } = await import('../tools/full-time.mjs');
  const { WEEK } = await import('../src/shared/full-time.js');
  const stamp = await fullStamp(false);
  globalThis.__SGS_TOOLBOX_FULL_STAMP__ = stamp;
  t.after(() => { delete globalThis.__SGS_TOOLBOX_FULL_STAMP__; });
  t.mock.timers.enable({ apis: ['setInterval'] });
  const key = 'sgs-toolbox-access-failure-v1.0000000123';
  const first = String(Date.now() - 2 * WEEK);
  let policy, records = 0;
  const f = fixture(t, {
    watch(scope, change) { policy = change; change('offline', {}); },
    record() { records++; },
  });
  f.win.TimerManager = { LocalStaticServerTime: (stamp.at + WEEK - 60000) / 1000 };
  f.win.localStorage.setItem(key, first);
  f.start(); f.login(123); await tick();
  f.pending[0].reply(true, 'wrong'); await tick();
  let receipt;
  f.grants[0].observeVerification(value => { receipt = value; })();
  assert.equal(receipt.state, 'temporary');
  assert.equal(f.win.localStorage.getItem(key), first);
  assert.equal(records, 0);
  policy('upgrade', {});
  assert.equal(f.api.manager, undefined);
  policy('offline', {});
  assert.ok(f.api.manager);
  f.win.TimerManager.LocalStaticServerTime += 60;
  t.mock.timers.tick(500); await tick();
  assert.equal(f.api.manager, undefined);
  assert.ok(records);
  f.renew(); await tick();
  f.pending[1].reply(true); await tick();
  assert.equal(f.api.manager, undefined);
  policy('', {});
  assert.ok(f.api.manager);
});

test('explicit denial wins inside signed Full grace', async t => {
  const { fullStamp } = await import('../tools/full-time.mjs');
  const stamp = await fullStamp(false);
  globalThis.__SGS_TOOLBOX_FULL_STAMP__ = stamp;
  t.after(() => { delete globalThis.__SGS_TOOLBOX_FULL_STAMP__; });
  const f = fixture(t);
  f.win.TimerManager = { LocalStaticServerTime: stamp.at / 1000 + 60 };
  f.start(); f.login(123); await tick();
  f.pending[0].reply(false); await tick();
  assert.equal(f.win.localStorage.getItem(DENIAL_KEY), '1');
  assert.equal(f.api.manager, undefined);
});
