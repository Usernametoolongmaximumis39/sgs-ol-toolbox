import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { guardToolbox } from '../src/core/access-runtime.js';
import { DENIAL_KEY, ACCESS_URL } from '../src/core/access-check.js';
import { ResourceScope } from '../src/core/resources.js';
import snapshot from '../src/core/access-data.js';
import {createHash, createCipheriv, generateKeyPairSync, sign, randomBytes} from 'node:crypto';
const salt = 'fixture', code = '0000000123';
const key = randomBytes(32), iv = randomBytes(12);
const cipher = createCipheriv('aes-256-gcm',key,iv);
const data = Buffer.concat([iv,cipher.update(JSON.stringify([createHash('sha256').update(salt+code).digest('hex')])),cipher.final(),cipher.getAuthTag()]).toString('base64');
const pair = generateKeyPairSync('ec',{namedCurve:'prime256v1'});
Object.assign(snapshot,{salt,data,key:key.toString('base64'),pub:pair.publicKey.export({format:'jwk'}),
  sig:sign('sha256',Buffer.from(salt+data),{key:pair.privateKey,dsaEncoding:'ieee-p1363'}).toString('base64')});
const tick = () => new Promise(resolve=>setTimeout(resolve,50));
function fixture(t, policy) {
  const win = new JSDOM('', {url:'https://web.sanguosha.com/220/h5_2/index.php'}).window;
  Object.defineProperty(win.crypto, 'subtle', {value:globalThis.crypto.subtle});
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
  const start = () => guardToolbox(win, api, (session, getLogin, code) => {
    grants.push({ code, session });
    api.manager = {};
    return api;
  }, false, undefined, policy);
  const login = (UserID, extra={}) => handlers.get('ClientLoginRep')({Protocol:{UserID, Id:20202,Result:1,...extra}});
  t.after(()=>{scope.dispose(); win.close();});
  return {win, api, pending, grants, start, login, handlers, renew:()=>win.dispatchEvent(new win.Event('online'))};
}
function offline(t, id, saved={}) {
  const f=fixture(t);
  Object.assign(f.win.localStorage,saved);
  Object.defineProperty(f.win.navigator,'onLine',{value:false,writable:true});
  // Simulate an actual outage separately from the OS hint. No requests
  // reach the mock server until the connection is restored.
  const deliver = f.win.fetch;
  f.failed = 0;
  f.win.fetch = async () => { f.failed++; throw new TypeError('offline'); };
  f.win.addEventListener('online', () => { f.win.fetch = deliver; }, {once:true});
  f.start(); f.login(id);
  return f;
}
test('ordinary offline start, blocked switch, restart and deferred device check',async t=>{
  const f=offline(t,456);
  await tick();
  assert.equal(f.grants.length,1);
  assert.equal(f.failed,1);
  assert.ok(f.win.localStorage.getItem('sgs-toolbox-access-failure-v1.0000000456'));
  f.login(123); await tick();
  assert.equal(f.grants[0].session.closed,true);
  assert.equal(f.grants.length,1);
  assert.equal(f.pending.length,0);
  assert.equal(f.failed,2);
  assert.ok(f.win.document.querySelector('[data-sgs-access]'));
  assert.equal(f.win.localStorage.getItem(DENIAL_KEY),'1');
  const saved={...f.win.localStorage};
  assert.ok(!JSON.stringify(saved).includes(code));
  const g=offline(t,456,saved);
  await tick();
  assert.equal(g.grants.length,0);
  g.win.navigator.onLine=true; g.renew(); await tick();
  assert.equal(g.pending[0].data.code,code);
  g.pending[0].reply(false); await tick();
  assert.equal(g.grants.length,0);
  assert.equal(g.win.localStorage.getItem(DENIAL_KEY),'1');
});
test('false OS offline hint cannot suppress the actual login check or a snapshot recheck',async t=>{
  const f=fixture(t);
  Object.defineProperty(f.win.navigator,'onLine',{value:false});
  f.start(); f.login(456); await tick();
  assert.equal(f.pending[0].data.code,'0000000456');
  f.pending[0].reply(true); await tick();
  assert.equal(f.win.localStorage.getItem('sgs-toolbox-access-failure-v1.0000000456'),null);
  f.login(123); await tick();
  assert.equal(f.grants[0].session.closed,true);
  assert.equal(f.pending[1].data.code,code);
  assert.equal(f.grants.length,1);
  f.pending[1].reply(false); await tick();
  assert.equal(f.grants.length,1);
  assert.equal(f.win.localStorage.getItem(DENIAL_KEY),'1');
});
test('invalid receipt never unlocks, confirmed release restores offline use',async t=>{
  const f=offline(t,123);
  await tick();
  assert.equal(f.grants.length,0);
  f.win.navigator.onLine=true; f.renew(); await tick();
  f.pending[0].reply(true,'wrong'); await tick();
  assert.equal(f.grants.length,0);
  f.renew(); await tick();
  f.pending[1].reply(true); await tick();
  assert.equal(f.grants.length,1);
  const g=offline(t,123,{...f.win.localStorage});
  await tick();
  assert.equal(g.grants.length,1);
});
test('a release of the queued account does not authorize a different login',async t=>{
  const f=offline(t,123); await tick();
  f.login(456); await tick();
  f.win.navigator.onLine=true; f.renew(); await tick();
  assert.equal(f.pending[0].data.code,code);
  f.pending[0].reply(true); await tick();
  assert.equal(f.pending[1].data.code,'0000000456');
  assert.equal(f.grants.length,0);
  f.pending[1].reply(true); await tick();
  assert.equal(f.grants[0].code,'0000000456');
});
test('automatic retry rechecks a held account before separately checking the active login',async t=>{
  t.mock.timers.enable({apis:['Date','setInterval'],now:1800000000000});
  const f=fixture(t);
  f.start(); f.login(123); await tick();
  f.pending[0].reply(true,'wrong'); await tick();
  f.login(456); await tick();
  assert.equal(f.pending[1].data.code,code);
  f.pending[1].reply(true,'wrong'); await tick();
  t.mock.timers.tick(30000); await tick();
  assert.equal(f.pending[2].data.code,code);
  assert.equal(f.grants.length,0);
  f.pending[2].reply(true); await tick();
  assert.equal(f.pending[3].data.code,'0000000456');
  assert.equal(f.grants.length,0);
  f.pending[3].reply(true); await tick();
  assert.equal(f.grants[0].code,'0000000456');
});
