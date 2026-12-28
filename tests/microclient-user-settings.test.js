import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { createUserSettings } from '../microclient/user-settings.cjs';
import { createAccessVerifier } from '../microclient/access-host.cjs';
import { ResourceScope } from '../src/core/resources.js';
import { verifyRuntime } from '../src/core/access-check.js';
import { openUserSettings, watchUserSettings } from '../src/core/microclient-user-settings.js';

function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'sgs-user-settings-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const files = path.join(directory, 'sgs-toolbox-user-settings');
  const restart = () => createUserSettings(() => directory);
  return { directory, files, restart, ...restart() };
}
const sender = () => ({ send() {}, isDestroyed: () => false });

const verifyAction = { action: 'verify-access', code: '0000000123' };
const game = () => ({ getURL: () => 'https://web.sanguosha.com/220/h5_2/index.php' });
const simulatedProtection = async (_, bytes) => Buffer.from(bytes).reverse();
function checkServer(requests) {
  return async (url, limit, timeout, { body, headers }) => {
    assert.equal(url, 'https://redeem.3gs.xyz/toolbox/access');
    assert.equal(headers.Origin, 'https://web.sanguosha.com');
    assert.equal(limit, 1024);
    assert.equal(timeout, 12_000);
    const data = JSON.parse(body);
    requests.push(data);
    return Buffer.from(JSON.stringify({ nonce: data.nonce, allowed: data.code === verifyAction.code }));
  };
}
test('access identity is shared by partitions and persists independently of settings', async t => {
  const f = fixture(t), sent = [];
  const restart = () => createAccessVerifier(() => f.directory, checkServer(sent), simulatedProtection);
  const verify = restart();
  assert.deepEqual(await Promise.all([verify(game(), verifyAction), verify(game(), { ...verifyAction, code: '0000000124' }),
    restart()(game(), verifyAction)]), [true, false, true]);
  const token = sent[0].device;
  assert.match(token, /^[a-f0-9]{64}$/);
  await restart()(game(), verifyAction);
  assert.equal(sent[3].device, token);
  assert.equal(new Set(sent.map(item => item.device)).size, 1);
  assert.equal(new Set(sent.map(item => item.nonce)).size, 4);
  assert.ok(sent.every(item => item.client === 'microclient'));
  assert.throws(() => f.request(sender(), { action: 'access-device' }));
  await assert.rejects(verify(game(), { ...verifyAction, device: token }));
  await assert.rejects(verify(game(), { ...verifyAction, code: '123' }));
  assert.equal(fs.existsSync(f.files), false);
});
test('a microclient refusal forwards only public appeal fields and never grants a session', async t => {
  const f = fixture(t);
  const notice = {state:'more',ref:'BAN-0123456789ABCDEF',until:1893456000,issue:123,basis:'manual',publicReason:'滥用反馈功能'};
  const verify = createAccessVerifier(() => f.directory, async (url, limit, timeout, { body, headers }) => {
    assert.equal(headers.Accept,'application/vnd.sgs.access.v2+json');
    const {nonce,device} = JSON.parse(body);
    return Buffer.from(JSON.stringify({nonce,allowed:false,notice:{...notice,device,reason:'private'}}));
  },simulatedProtection);
  const win = {__SGS_TOOLBOX_USER_SETTINGS__: request=>verify(game(),request)};
  assert.deepEqual(await verify(game(),verifyAction),{allowed:false,notice});
  let seen;
  assert.equal(await verifyRuntime(win,verifyAction.code,new AbortController().signal,true,null,n=>{seen=n;}),false);
  assert.deepEqual(seen,notice);
});
test('legacy device upgrade preserves namespace, unreadable files and wrong nonce fail closed', async t => {
  const f = fixture(t), sent = [];
  const file = path.join(f.directory, 'sgs-toolbox-access-device.json');
  const token = 'a'.repeat(64);
  fs.writeFileSync(file, JSON.stringify({ device: token }));
  const verify = protect => createAccessVerifier(() => f.directory, checkServer(sent), protect)(game(), verifyAction);
  await verify(simulatedProtection);
  assert.equal(fs.readFileSync(file, 'utf8').includes(token), false);
  await verify(simulatedProtection);
  assert.ok(sent.every(item => item.device === token && !item.client));
  await assert.rejects(verify(async () => { throw Error('unavailable'); }));
  const badReply = async () => Buffer.from('{"allowed":true,"nonce":"wrong"}');
  await assert.rejects(createAccessVerifier(() => f.directory, badReply, simulatedProtection)(game(), verifyAction));
  fs.writeFileSync(file, '{corrupt}');
  await assert.rejects(verify(simulatedProtection));
  assert.equal(fs.readFileSync(file, 'utf8'), '{corrupt}');
  assert.equal(sent.length, 2);
});
test('Windows DPAPI protects a fresh identity across host restarts', { skip: process.platform !== 'win32' }, async t => {
  const f = fixture(t), sent = [];
  for (let i = 0; i < 2; i++) await createAccessVerifier(() => f.directory, checkServer(sent))(game(), verifyAction);
  assert.equal(sent[0].device, sent[1].device);
  const saved = JSON.parse(fs.readFileSync(path.join(f.directory, 'sgs-toolbox-access-device.json')));
  assert.equal(saved.device, undefined);
  assert.equal(Buffer.from(saved.sealed, 'base64').includes(Buffer.from(sent[0].device, 'hex')), false);
});
const open = (code, legacy) => ({ action: 'open', code, legacy });
const set = (profile, key, value) => ({ action: 'set', binding: profile.binding, key: 'sgstoolbox:' + key, value });

test('profile file keys normalize OL user codes, survive restart and merge individual writes', t => {
  const { request, restart, files } = fixture(t);
  const a = sender(), b = sender();
  const first = request(a, open('123', { 'sgstoolbox:theme': '"old"' }));
  const second = request(b, open('0000000123', { 'sgstoolbox:theme': '"other"' }));
  assert.deepEqual(first.values, second.values);
  request(a, set(first, 'fontSize', '"small"'));
  request(b, set(second, 'cards:fourColors', 'true'));
  request(b, set(second, 'theme', null));
  assert.deepEqual(fs.readdirSync(files), ['0000000123.json']);
  assert.deepEqual(restart().request(sender(), open('123')).values,
    { 'sgstoolbox:fontSize': '"small"', 'sgstoolbox:cards:fourColors': 'true' });
  const third = request(a, open('456'));
  assert.deepEqual(third.values, {});
  assert.throws(() => request(a, set(first, 'fontSize', '"large"')));
  assert.throws(() => request(b, set(third, 'fontSize', '"large"')));
});

test('the first populated legacy import reaches already open tabs of the same account', t => {
  const { request, forget } = fixture(t);
  const changes = [];
  const peer = () => ({ ...sender(), send: (channel, change) => changes.push({ channel, ...change }) });
  const current = peer(), closed = peer();
  const { binding } = request(current, open('42', {}));
  request(peer(), open('43'));
  request(closed, open('42'));
  forget(closed);
  const legacy = { 'sgstoolbox:theme': '"gold"', 'sgstoolbox:fontSize': '"large"' };
  assert.throws(() => request(peer(), open('42', { ...legacy, 'sgstoolbox:invalid': 'true' })));
  assert.deepEqual(changes, []);
  const imported = request(peer(), open('0000000042', legacy));
  assert.deepEqual(imported.values, legacy);
  request(peer(), open('42', { 'sgstoolbox:theme': '"silver"' }));
  assert.deepEqual(changes, Object.entries(legacy).map(([key, value]) => ({
    channel: 'sgs-toolbox:user-settings-changed:v1', binding, key, value
  })));
});

test('only active bindings may write preferences, never credentials, records, or a different user’s keys', t => {
  const { request, forget, files } = fixture(t), a = sender();
  for (const bad of ['0', '0000000000', '4294967296', '../12', 42, '', null]) {
    assert.throws(() => request(a, open(bad)));
  }
  const p = request(a, open('42'));
  for (const key of ['feedback-inbox:token:42', 'social:friends:0000000042', 'ledger:balance:42',
    'daily-rewards:account:42:attempts', 'skins:localSkin.43.12', 'gaizhu:account:44:options-v1', '__proto__']) {
    assert.throws(() => request(a, set(p, key, '1')));
  }
  assert.throws(() => request(a, set(p, 'theme', 'oops')));
  forget(a);
  assert.throws(() => request(a, set(p, 'fontSize', '"large"')));
  assert.equal(fs.existsSync(files), false);
});

test('a damaged profile is preserved and cannot be overwritten by the next legacy import', t => {
  const { request, files } = fixture(t), a = sender();
  request(a, open('42', { 'sgstoolbox:theme': '"gold"' }));
  const file = path.join(files, '0000000042.json');
  fs.writeFileSync(file, '{damaged}');
  assert.throws(() => request(sender(), open('42', { 'sgstoolbox:theme': '"silver"' })));
  assert.equal(fs.readFileSync(file, 'utf8'), '{damaged}');
});

test('legacy preferences import once per partition, preserving explicitly owned options on account switch', async t => {
  const { request, files } = fixture(t), page = sender();
  const { window: win } = new JSDOM('', { url: 'https://web.sanguosha.com/' });
  t.after(() => win.close());
  const local = win.localStorage;
  win.__SGS_TOOLBOX_USER_SETTINGS__ = async message => request(page, message);
  const load = code => {
    const scope = new ResourceScope();
    t.after(() => scope.dispose());
    return openUserSettings({ win, scope, local, code, report: assert.fail });
  };
  local.setItem('sgstoolbox:fontSize', '"large"');
  local.setItem('sgstoolbox:skins:localSkin.23.6', '13');
  local.setItem('sgstoolbox:feedback-inbox:token:42', '"private"');
  const anonymous = await load('');
  assert.equal(anonymous.get('fontSize'), undefined);
  assert.equal(fs.existsSync(files), false);
  const a = await load('0000000042');
  assert.equal(a.get('fontSize'), 'large');
  a.set('fontSize', 'tiny');
  assert.equal(local.getItem('sgstoolbox:fontSize'), '"large"');
  const b = await load('0000000023');
  assert.equal(b.get('fontSize'), undefined);
  assert.equal(b.namespace('skins').get('localSkin.23.6'), 13);
  const first = fs.readFileSync(path.join(files, '0000000042.json'), 'utf8');
  assert.doesNotMatch(first, /private|localSkin/);
  assert.equal((await load('0000000042')).get('fontSize'), 'tiny');
});

test('a login notification alone cannot claim a profile and superseded reads cannot mount', async t => {
  const scope = new ResourceScope(), calls = [], mounted = [];
  t.after(() => scope.dispose());
  let login, check;
  const win = { __SGS_TOOLBOX_USER_SETTINGS__: ({ code }) => new Promise(resolve => calls.push({ code, resolve })) };
  const ready = watchUserSettings({ win, scope, game: { getLoginAccount: () => login },
    getAccount: () => ({ id: '' }), sceneWatch: { watch() {} }, journal: { subscribe(fn) { check = fn; } },
    mount(_, settings) { mounted.push(settings.get('theme')); return {}; } });
  check({ type: 'ClientLoginRep', payload: { userID: 41 } });
  assert.equal(calls.length, 0);
  for (const id of ['42', '43', '43']) { login = { id }; check({ type: 'ClientLoginRep' }); }
  assert.deepEqual(calls.map(item => item.code), ['0000000042', '0000000043']);
  for (const call of calls.reverse()) call.resolve({ values: { 'sgstoolbox:theme': JSON.stringify(call.code) } });
  await ready;
  assert.deepEqual(mounted, ['0000000043']);
});
