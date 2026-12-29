import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { verifyRuntime } from '../src/core/access-check.js';
import { ACCESS_TIMEOUT_MS } from '../src/shared/access-timeout.js';
import { buildMicroclientRuntimePreload } from '../tools/build-microclient.mjs';

test('packaged access IPC waits for the full login deadline without extending ordinary account requests', async t => {
  const preload = await buildMicroclientRuntimePreload(resolve(import.meta.dirname, '..'));
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const location = new URL('https://web.sanguosha.com/220/h5_2/index.php');
  const messages = new EventEmitter(), replies = [];
  const win = {
    location,
    addEventListener: (type, fn) => messages.on(type, fn),
    removeEventListener: (type, fn) => messages.off(type, fn),
    postMessage(data, origin) { queueMicrotask(() => messages.emit('message', { data, origin, source: win })); },
  };
  win.top = win.self = win;
  const page = vm.createContext({ window: win, location, crypto, setTimeout, clearTimeout });
  const ipcRenderer = {
    sendSync: channel => channel === 'sgs-toolbox:source:v1' ? 'void 0;' : null,
    invoke(channel, request) {
      assert.equal(channel, 'sgs-toolbox:user-settings:v1');
      return new Promise(reply => replies.push({ action: request.action, reply }));
    },
  };
  const webFrame = { executeJavaScript: async source => vm.runInContext(source, page) };
  vm.runInNewContext(preload.toString(), { window: win, console, location, URL, require(id) {
    assert.equal(id, 'electron');
    return { ipcRenderer, webFrame };
  } });
  const tick = () => new Promise(resolve => setImmediate(resolve));
  const verify = () => verifyRuntime(win, '0000000123', new AbortController().signal, true);
  const base = messages.listenerCount('message');
  const settings = assert.rejects(win.__SGS_TOOLBOX_USER_SETTINGS__({ action: 'open' }), /账号设置响应超时/);
  const login = verify().catch(error => error.message);
  await tick();
  assert.deepEqual(replies.map(r => r.action), ['open', 'verify-access']);
  t.mock.timers.tick(4999);
  assert.equal(messages.listenerCount('message'), base + 2);
  t.mock.timers.tick(1);
  await settings;
  assert.equal(messages.listenerCount('message'), base + 1);
  t.mock.timers.tick(3000);
  replies[1].reply(true);
  assert.equal(await login, true);

  const denial = verify();
  await tick();
  t.mock.timers.tick(ACCESS_TIMEOUT_MS - 1);
  replies[2].reply(false);
  assert.equal(await denial, false);

  const timeout = assert.rejects(verify(), /核验响应超时/);
  await tick();
  t.mock.timers.tick(ACCESS_TIMEOUT_MS);
  await timeout;
  assert.equal(messages.listenerCount('message'), base);
  replies[3].reply(true);
  await tick();
  assert.equal(messages.listenerCount('message'), base);
});
