import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { ResourceScope } from '../src/core/resources.js';
import { Settings } from '../src/core/storage.js';
import { createShell } from '../src/ui/shell.js';

function fixture(t) {
  const { window } = new JSDOM('<body></body>', { url: 'https://offline.invalid/' });
  const { document } = window, scope = new ResourceScope();
  t.after(() => { scope.dispose(); window.close(); });
  const shell = createShell({ window, document, scope, settings: new Settings(window.localStorage) });
  return { window, document, scope, shell, content: shell.shadow.querySelector('.content') };
}

test('HUD 字号适配对同一批逐层挂载的控件只查找一次子树样式', async t => {
  const { window, document, content } = fixture(t);
  await Promise.resolve();
  const panel = document.createElement('section');
  let scans = 0;
  const prototype = window.Element.prototype, query = prototype.querySelectorAll;
  prototype.querySelectorAll = function (selector) {
    if (selector === 'style') scans++;
    return query.call(this, selector);
  };
  content.append(panel);
  for (let i = 0; i < 100; i++) {
    const row = document.createElement('label');
    panel.append(row);
    row.append(document.createElement('span'), document.createElement('input'));
  }
  const sheet = document.createElement('style');
  sheet.textContent = '.panel{font-size:14px}';
  panel.append(sheet);
  await new Promise(setImmediate);
  assert.equal(sheet.textContent, '.panel{font-size:calc(14px + var(--sgs-font-offset, 0px))}');
  assert.equal(scans, 1);
});

test('HUD 样式可在离线构建后挂入、直接挂入、同批移动和原地更新，释放后停止处理', async t => {
  const { document, scope, content } = fixture(t);
  const group = document.createElement('section');
  group.innerHTML = '<div><style>b{font:600 12px sans-serif}</style></div>';
  const nested = group.querySelector('style'), moved = document.createElement('style');
  const direct = document.createElement('style');
  moved.textContent = 'u{font-size:11px}';
  direct.textContent = 'i{font-size:13px}';
  content.append(group, direct);
  group.append(moved);
  content.append(moved);
  await Promise.resolve();
  assert.equal(nested.textContent, 'b{font:600 calc(12px + var(--sgs-font-offset, 0px)) sans-serif}');
  assert.equal(moved.textContent, 'u{font-size:calc(11px + var(--sgs-font-offset, 0px))}');
  assert.equal(direct.textContent, 'i{font-size:calc(13px + var(--sgs-font-offset, 0px))}');
  nested.textContent = 'b{font-size:15px}';
  nested.textContent = 'b{font-size:16px}';
  await new Promise(setImmediate);
  assert.equal(nested.textContent, 'b{font-size:calc(16px + var(--sgs-font-offset, 0px))}');
  scope.dispose();
  nested.textContent = 'b{font-size:18px}';
  await new Promise(setImmediate);
  assert.equal(nested.textContent, 'b{font-size:18px}');
});

test('市场刷新时只读一轮卡片位置，目录暂时为空时只查询一次新列表', async t => {
  const { shell, content } = fixture(t);
  const plugins = Array.from({ length: 24 }, (_, i) => ({
    id: 'sample' + i, name: '示例' + i, version: '1.0.0', author: 'dev', categories: ['game'],
  }));
  const client = { baseUrl: 'http://127.0.0.1:17321', async getCatalog() { return { plugins }; } };
  shell.setHandlers({ manager: { list: () => [] }, market: () => client }, { deferStartupMarket: true });
  shell.shadow.querySelector('[data-open-market]').click();
  await shell.startMarketUpdates();
  const selector = '[data-catalog-key]', query = content.querySelectorAll.bind(content);
  const cards = [...query(selector)];
  assert.equal(cards.length, plugins.length);
  let scans = 0, rects = 0;
  content.querySelectorAll = key => { if (key === selector) scans++; return query(key); };
  content.getBoundingClientRect = () => { rects++; return { top: 20 }; };
  cards.forEach((card, i) => {
    card.getBoundingClientRect = () => { rects++; return { top: 20 + i * 60, bottom: 80 + i * 60 }; };
  });
  [...query('button')].find(button => button.textContent === '连接 / 刷新市场').click();
  assert.ok(content.querySelector('[data-market-catalog=loading]'));
  assert.equal(scans, 2);
  assert.equal(rects, 1 + plugins.length);
  await new Promise(setImmediate);

  // The first item ends above the viewport, the next disappears. The
  // remaining anchor keeps its old vertical offset after the list changes.
  const current = [...query(selector)];
  current.forEach((card, i) => {
    card.getBoundingClientRect = () => ({ top: -40 + i * 60, bottom: 20 + i * 60 });
  });
  current[1].dataset.catalogKey = 'removed';
  content.scrollTop = 300;
  shell.render();
  assert.equal(content.scrollTop, 220);
});
