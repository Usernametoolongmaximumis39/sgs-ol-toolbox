import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { createUserSettings } from '../microclient/user-settings.cjs';
import { ResourceScope } from '../src/core/resources.js';
import { openUserSettings, watchUserSettings } from '../src/core/microclient-user-settings.js';

function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'sgs-user-settings-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const files = path.join(directory, 'sgs-toolbox-user-settings');
  const restart = () => createUserSettings(() => directory);
  return { files, restart, ...restart() };
}
const sender = () => ({ send() {}, isDestroyed: () => false });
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
