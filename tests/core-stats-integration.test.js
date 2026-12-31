import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { webcrypto } from 'node:crypto';
import { ref } from '../src/shared/shanhe-run/model-data.js';
import { itemKind } from '../src/shared/stats/item-kinds.js';
import { startCoreStats } from '../src/core/stats/index.js';
import { ResourceScope } from '../src/core/resources.js';
import { PluginManager } from '../src/core/plugins.js';
import { SessionJournal } from '../src/core/session.js';
import { Settings } from '../src/core/storage.js';
import { ThemeRegistry } from '../src/core/themes.js';
import { manifest } from '../src/plugins/shanhe-run/index.js';
import { createShell } from '../src/ui/shell.js';

function setup(t, coreStats) {
  const { window } = new JSDOM('<body></body>', {
    url: 'https://web.sanguosha.com/220/h5_2/index.php',
    pretendToBeVisual: true,
  });
  Object.defineProperty(window, 'crypto', { value: webcrypto });
  const scope = new ResourceScope();
  const settings = new Settings(window.localStorage);
  const themes = new ThemeRegistry(settings);
  const context = { window, document: window.document, game: {}, themes, notify() {} };
  const shell = createShell({ ...context, scope, settings });
  const manager = new PluginManager({
    journal: new SessionJournal(),
    settings,
    store: {
      async list() {
        return [];
      },
      async put() {},
    },
    context: { ...context, ui: shell },
    coreStats,
  });
  t.after(() => {
    manager.dispose();
    scope.dispose();
    window.close();
  });
  return { scope, context, manager, shell, themes };
}

test('shared item projection stays in sync without shipping the automation model in Lite', () => {
  for (const [id, row] of ref) assert.equal(itemKind(id), row.kind === '战法' ? 1 : row.kind === '技能' ? 3 : 2);
  assert.equal(itemKind(999), 2);
});

test('dev builds skip the journal, observer and invitations even in a matching game frame', (t) => {
  const { context, scope } = setup(t, true);
  let opened = false;
  Object.defineProperty(context.window, 'indexedDB', { get() { opened = true; } });
  assert.equal(startCoreStats({ ...context, scope, core: { channel: 'dev' }, runnerEnabled: () => true }), null);
  assert.equal(opened, false);
  assert(!context.document.querySelector('[data-shr-offer]'));
});

test('real settings shell owns only the stats view, even without plugins or a game login', async (t) => {
  const { scope, context, manager, shell, themes } = setup(t, true);
  const stats = startCoreStats({ ...context, scope, runnerEnabled: () => false });
  shell.setHandlers({
    manager,
    themes,
    mountStats: stats.mount,
    market: () => ({ baseUrl: 'http://127.0.0.1:17321' }),
    compat: {},
  });
  await manager.init();
  assert.deepEqual(manager.list(), []);
  const root = shell.shadow;
  root.querySelector('[data-category="manage"]').click();
  const click = (id) => root.querySelector('[data-management-tab="' + id + '"]').click();
  for (let i = 0; i < 3; i++) {
    click('settings');
    assert.equal(root.querySelectorAll('[data-shr-stats]').length, 1);
    assert.match(root.querySelector('[data-shr-stats]').textContent, /登录游戏后可设置/);
    assert(root.querySelector('[data-edge-behavior]'));
    click('market');
    assert(!root.querySelector('[data-shr-stats]'));
  }
  assert(!context.document.querySelector('[data-shr-offer]'));
  assert.equal(
    startCoreStats({ ...context, scope, window: { location: { origin: 'https://example.org' } } }),
    null
  );
});

test('legacy shanhe automation keeps its own account and manager APIs, with only one reporter', async (t) => {
  for (const coreStats of [true, false]) {
    const { manager } = setup(t, coreStats);
    for (const [id, patch] of [
      ['shanhe-run', 9],
      ['shanhe-run', 10],
      ['shanhe-run', 11],
      ['shanhe-run', 12],
      ['shanhe-run', 13],
      ['shanhe-run', 14],
      ['other', 13],
    ]) {
      let api;
      const slot = manager.makeSlot(
        {
          manifest: { ...manifest, id, version: '0.2.' + patch },
          activate(ctx) {
            api = ctx.native;
          },
        },
        { id, enabled: true }
      );
      await manager.activate(slot);
      assert.equal(typeof api.account, 'function');
      assert.equal(typeof api.manager, 'function');
      assert.equal(typeof api.observe, coreStats && id === 'shanhe-run' && patch <= 13 ? 'undefined' : 'function');
      manager.deactivate(slot);
    }
  }
});
