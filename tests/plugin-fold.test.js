import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createShell } from '../src/ui/shell.js';
import { ResourceScope } from '../src/core/resources.js';
import { Settings } from '../src/core/storage.js';

test('opening a group closes its peers without disposing panels or changing another page', t => {
  const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://example.test' });
  const scope = new ResourceScope(), settings = new Settings(dom.window.localStorage);
  const shell = createShell({ window: dom.window, document: dom.window.document, settings, scope });
  t.after(() => { scope.dispose(); dom.window.close(); });
  let disposals = 0;
  for (const [id, pluginId, category] of [['a', 'one', 'game'], ['b', 'one', 'game'], ['c', 'two', 'game'], ['d', 'one', 'tools']]) {
    shell.registerPanel({ id, pluginId, pluginName: pluginId, category, render(node) {
      node.textContent = id; return () => { disposals++; };
    } });
  }
  const groups = shell.shadow.querySelectorAll('.plugin-group');
  const toggles = shell.shadow.querySelectorAll('.plugin-switcher .plugin-toggle');
  assert.deepEqual([...toggles].map(node => node.dataset.pluginToggle), ['one', 'two']);
  assert.ok([...toggles].every((node, i) => node.getAttribute('aria-controls') === groups[i].querySelector('.plugin-body').id));
  assert.ok(toggles[1].compareDocumentPosition(groups[0]) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].querySelector('.plugin-body').children.length, 2);
  const before = disposals;
  toggles[0].click();
  assert.equal(groups[0].querySelector('.plugin-body').hidden, true);
  assert.equal(groups[1].querySelector('.plugin-body').hidden, false);
  assert.equal(disposals, before);
  toggles[0].click();
  assert.equal(groups[0].querySelector('.plugin-body').hidden, false);
  assert.equal(groups[1].querySelector('.plugin-body').hidden, true);
  assert.equal(disposals, before);
  shell.shadow.querySelector('[data-category=tools]').click();
  assert.equal(shell.shadow.querySelector('.plugin-body').hidden, false);
  shell.shadow.querySelector('.plugin-toggle').click();
  shell.shadow.querySelector('[data-category=game]').click();
  assert.equal(shell.shadow.querySelector('.plugin-body').hidden, false);
  assert.equal(shell.shadow.querySelector('[data-plugin-group=two] .plugin-body').hidden, true);
});

test('a legacy open peer switches in one click and survives a background catalog refresh', async t => {
  const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://example.test' });
  const scope = new ResourceScope(), settings = new Settings(dom.window.localStorage);
  const shell = createShell({ window: dom.window, document: dom.window.document, settings, scope });
  t.after(() => { scope.dispose(); dom.window.close(); });
  const market = { getCatalog: async () => ({ core: { version: '99.0.0' }, plugins: [] }) };
  shell.setHandlers({ manager: { list: () => [] }, market: () => market }, { deferStartupMarket: true });
  for (const id of ['first', 'second']) shell.registerPanel({
    id, category: 'game', render(node) { node.append(dom.window.document.createElement('input')); },
  });
  const { shadow } = shell;
  const second = shadow.querySelector('[data-plugin-toggle=second]');
  const input = shadow.querySelector('[data-plugin-group=second] input');
  const content = shadow.querySelector('.content');
  assert.equal(second.getAttribute('aria-expanded'), 'true');
  assert.equal(second.getAttribute('aria-current'), 'false');
  content.scrollTop = 240;
  second.click();
  assert.equal(content.scrollTop, 0);
  assert.equal(second.getAttribute('aria-current'), 'true');
  assert.equal(shadow.querySelectorAll('.plugin-body:not([hidden])').length, 1);
  assert.equal(input.closest('.plugin-body').hidden, false);
  input.value = '编辑中';
  await shell.startMarketUpdates();
  assert.equal(shadow.querySelector('[data-update-hint]').hidden, false);
  assert.equal(shadow.querySelector('[data-plugin-group=second] input'), input);
  assert.equal(input.value, '编辑中');
  second.click();
  assert.equal(shadow.querySelectorAll('.plugin-body:not([hidden])').length, 0);
  shell.render();
  assert.equal(shadow.querySelectorAll('.plugin-body:not([hidden])').length, 0);
});
