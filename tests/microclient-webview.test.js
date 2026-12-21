import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { register } from '../microclient/accounts-host.cjs';
import { createTabWindows } from '../microclient/tab-windows.cjs';

test('login webviews require the exact game preload in both Electron preference formats', async t => {
  const app = new EventEmitter();
  const root = mkdtempSync(join(tmpdir(), '模拟 微端-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const shellFile = join(root, 'index_wd.html');
  const preload = join(root, 'script', 'electron_renderer.js');
  const preloadURL = pathToFileURL(preload).href;
  const other = join(root, 'other', 'electron_renderer.js');
  const src = 'https://web.sanguosha.com/login/air/client/h5/index';
  app.getPath = () => root;
  const host = register({ app, shellFile, ipcMain: { on() {}, handle() {} },
    channelState: () => ({ channels: [{ id: 1 }, { id: 3 }], running: 1 }) });
  const shell = new EventEmitter();
  shell.getType = () => 'window';
  shell.getURL = () => pathToFileURL(shellFile).href;
  shell.isDestroyed = () => false;
  shell.executeJavaScript = () => Promise.resolve();
  app.emit('web-contents-created', {}, shell);
  shell.emit('did-finish-load');
  await host.handle({ sender: shell, senderFrame: { url: shell.getURL(), parent: null } }, { action: 'tabs:select', tabId: 'primary' });
  function accepted(fields, params = {}) {
    let blocked = false;
    const preferences = { ...fields };
    shell.emit('will-attach-webview', { preventDefault() { blocked = true; } }, preferences, { src, ...params });
    assert.equal(preferences.backgroundThrottling, blocked ? undefined : false);
    return !blocked;
  }
  for (const fields of [{ preloadURL }, { preload }, { preload: preloadURL }, { preload, preloadURL }]) {
    assert.ok(accepted(fields), JSON.stringify(fields));
  }
  for (const fields of [{}, { preload: other }, { preloadURL: pathToFileURL(other).href },
    { preload: other, preloadURL }, { preload, preloadURL: pathToFileURL(other).href },
    { preload: 'script/electron_renderer.js' }, { preload: 'https://example.org/electron_renderer.js' },
    { preload: 'file:///%xx' }, { preload: 123 }]) {
    assert.ok(!accepted(fields), JSON.stringify(fields));
  }
  assert.ok(!accepted({ preload }, { partition: 'persist:other' }));
  assert.ok(!accepted({ preload }, { src: 'https://my.4399.com/yxsgs/wd-home' }));
});

test('tab and window shutdown release webContents once even without BrowserView lifecycle methods', () => {
  const removed = [], released = [];
  class BrowserView {
    constructor() {
      const id = views.push(this);
      this.webContents = {
        loadFile: async () => {},
        isDestroyed: () => id === 3 || released.includes(id),
        [id === 1 ? 'destroy' : 'close']: () => released.push(id),
      };
    }
    setBounds() {}
    setBackgroundColor() {}
  }
  const views = [];
  const window = Object.assign(new EventEmitter(), {
    isDestroyed: () => false, getContentSize: () => [800, 600],
    addBrowserView() {}, setTopBrowserView() {}, removeBrowserView(view) { removed.push(view); }
  });
  const tabs = createTabWindows({ BrowserView, session: { fromPartition: () => ({
    webRequest: { onBeforeRequest() {} }
  }) }, changed() {}, focusChanged() {} });
  tabs.start(window);
  const sync = ids => tabs.sync({ active: ids[0], tabs: ids.map(id => ({ id, open: true })) });
  sync(['a', 'b', 'c']);
  sync(['b', 'c']);
  assert.deepEqual(released, [1]);
  window.emit('close');
  tabs.dispose();
  assert.deepEqual(removed, views);
  assert.deepEqual(released, [1, 2]);
  for (const view of views) assert.equal(tabs.page(view.webContents), undefined);
});
