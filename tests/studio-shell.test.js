import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createShell } from '../src/ui/shell.js';
import { ResourceScope } from '../src/core/resources.js';
import { Settings } from '../src/core/storage.js';
import { PluginManager } from '../src/core/plugins.js';
import { SessionJournal } from '../src/core/session.js';
import { ThemeRegistry } from '../src/core/themes.js';

function fixture(t, options = {}) {
  const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://offline.invalid/' });
  const { window: win } = dom;
  const settings = new Settings(win.localStorage), scope = new ResourceScope();
  const context = { window: win, document: win.document, settings, scope };
  const shell = createShell({ ...context, ...options });
  const { host, shadow } = shell;
  const get = selector => shadow.querySelector(selector);
  const themes = new ThemeRegistry(settings);
  const handlers = { manager: { list: () => [] }, market: () => null, themes };
  t.after(() => { scope.dispose(); dom.window.close(); });
  return { ...context, handlers, shell, host, shadow, get, themes };
}

const settle = () => new Promise(resolve => setImmediate(resolve));
const startup = { batchStartup: true, deferStartupMarket: true };

test('常用回到已挂载的功能保留原表单和各自的阅读位置，主动搜索定位不丢编辑值', t => {
  let id = 10;
  const { shell, get, shadow, settings, handlers } = fixture(t, { getFeedbackAccount: () => ({id}) });
  let renders = 0, releases = 0;
  shell.setHandlers(handlers, startup);
  for (const key of ['first','second']) shell.registerPanel({
    pluginId:key, id:key+':main', category:'game', title:key, pluginPriority:key === 'first' ? 99 : 1,
    render(node) {
      renders++;
      node.innerHTML = '<details><summary>查看详情</summary><input value="原值"></details>';
      return () => { releases++; };
    }
  });
  const first = get('[data-plugin-group=first] input');
  const second = get('[data-plugin-group=second] input');
  const content = get('.content');
  const before = [renders,releases];
  const back = key => shell.showPlugin(key,'game');
  back('first');
  first.closest('details').open = true;
  first.value = '输入到一半';
  first.setSelectionRange(1,4);
  content.scrollTop = 176;
  back('first');
  assert.equal(content.scrollTop,176);
  back('second');
  assert.equal(content.scrollTop,0);
  second.value = '也没提交';
  content.scrollTop = 64;
  assert(back('first').contains(first));
  assert.equal(content.scrollTop,176);
  assert.equal(first.value,'输入到一半');
  assert.equal(first.closest('details').open,true);
  assert.equal(shell.showPlugin('first','game','input'),first);
  assert.equal(shadow.activeElement,first);
  assert.deepEqual([first.selectionStart,first.selectionEnd],[1,4]);
  back('second');
  assert.equal(second.value,'也没提交');
  assert.equal(content.scrollTop,64);
  assert.deepEqual([renders,releases],before);
  assert.equal(settings.get('openPluginGroup:game:battle'),undefined);
  id = 11;
  back('first');
  assert(!first.isConnected);
  assert.equal(get('[data-plugin-group=first] input').value,'原值');
  assert.equal(content.scrollTop,0);
  back('second');
  assert.equal(content.scrollTop,0);
});

test('同分类新增、撤销和重启其他组时，原按钮、延迟点击、焦点、选择范围与滚动不丢失', async t => {
  const { shell, handlers, get, shadow, window, document } = fixture(t);
  shell.setHandlers(handlers, startup);
  let mounted = 0, disposed = 0, delayed = 0;
  const close = shell.registerPanel({
    id: 'cards:trial', pluginId: 'cards', title: '卡牌', category: 'game', pluginPriority: 20,
    render(node) {
      mounted++;
      node.innerHTML = '<details open><summary>已展开</summary><input value="一二三四"><button data-card>桃</button></details>';
      const cell = node.querySelector('[data-card]');
      let timer;
      cell.onclick = () => {
        timer = window.setTimeout(() => { if (cell.isConnected) delayed++; }, 0);
      };
      return () => { disposed++; window.clearTimeout(timer); };
    },
  });
  const content = get('.content'), cell = get('[data-card]'), field = get('details input');
  const header = get('.plugin-header'), heading = get('[data-plugin-toggle=cards]');
  const removed = [];
  const mutations = new window.MutationObserver(changes => {
    for (const change of changes) for (const node of change.removedNodes) if (node.contains(cell)) removed.push(node);
  });
  mutations.observe(content, { childList: true, subtree: true });
  t.after(() => mutations.disconnect());
  cell.click();
  field.focus(); field.setSelectionRange(1, 3); content.scrollTop = 234;
  const other = (id, priority) => shell.registerPanel({
    id: id + ':panel', pluginId: id, title: id, category: 'game', pluginPriority: priority,
    render(node) { node.append(document.createElement('div')); shell.refreshPlugins(); },
  });
  const release = other('later', 60), earlier = other('early', 10);
  release(); shell.refreshPlugins();
  const returned = other('later', 60);
  for (let i = 0; i < 5; i++) shell.refreshPlugins();
  await new Promise(resolve => window.setTimeout(resolve, 5));
  assert.equal(delayed, 1); assert.deepEqual(removed, []);
  assert.equal(get('[data-card]'), cell); assert(cell.closest('details').open);
  assert.equal(shadow.activeElement, field); assert.equal(content.scrollTop, 234);
  assert.deepEqual([field.selectionStart, field.selectionEnd], [1, 3]);
  assert.equal(get('.plugin-header'), header); assert.equal(get('[data-plugin-toggle=cards]'), heading);
  assert.equal(heading.getAttribute('aria-current'), 'true');
  const order = () => [...header.querySelectorAll('[data-plugin-toggle]')].map(node => node.dataset.pluginToggle);
  assert.deepEqual(order(), ['early', 'cards', 'later']);
  assert.deepEqual([...content.querySelectorAll('[data-plugin-group]')].map(node => node.dataset.pluginGroup), order());
  const ids = [...content.querySelectorAll('.plugin-body')].map(node => node.id);
  assert.equal(new Set(ids).size, ids.length);
  heading.focus(); earlier(); returned(); shell.refreshPlugins();
  assert.equal(shadow.activeElement, heading); assert.deepEqual(order(), ['cards']);
  assert.equal(mounted, 1); assert.equal(disposed, 0);
  close(); assert.equal(disposed, 1); assert.equal(get('[data-card]'), null);
  assert(get('.empty')); assert.equal(get('.plugin-header'), null);
});

test('未安装、注册、安装异常与恢复只替换受影响的占位和面板', t => {
  const { shell, handlers, get, shadow } = fixture(t);
  const issues = handlers.manager.bundledInstallIssues = new Map();
  const spec = { id: 'optional:body', pluginId: 'optional', category: 'game', title: '选装插件', pluginPriority: 10 };
  shell.setHandlers({ ...handlers, fullPluginPanels: [spec] }, startup);
  const stop = shell.registerPanel({
    id: 'cards:body', pluginId: 'cards', title: '卡牌', category: 'game', pluginPriority: 20,
    render(node) { node.innerHTML = '<input data-current>'; },
  });
  const field = get('[data-current]'), header = get('.plugin-header');
  field.focus();
  const placeholder = get('[data-market-placeholder]');
  assert.match(placeholder.textContent, /未安装/);
  shell.refreshPlugins();
  assert.equal(get('[data-market-placeholder]'), placeholder);
  let mounted = 0, cleaned = 0;
  const release = shell.registerPanel({ ...spec, render(node) {
    mounted++; node.textContent = '可操作';
    return () => { cleaned++; };
  } });
  assert.equal(get('[data-market-placeholder]'), null);
  assert.equal(get('[data-panel-id="optional:body"]').textContent, '可操作');
  issues.set('optional', new Error('演练安装异常'));
  shell.refreshPlugins();
  assert.match(get('[data-market-placeholder]').textContent, /安装异常/);
  assert.equal(get('[data-panel-id="optional:body"]'), null);
  assert.deepEqual([mounted, cleaned], [1, 1]);
  issues.clear(); shell.refreshPlugins();
  assert.equal(get('[data-market-placeholder]'), null);
  assert.equal(get('[data-panel-id="optional:body"]').textContent, '可操作');
  release();
  assert.match(get('[data-market-placeholder]').textContent, /未安装/);
  assert.deepEqual([mounted, cleaned], [2, 2]);
  assert.equal(get('.plugin-header'), header);
  assert.equal(shadow.activeElement, field);
  assert.equal(get('[data-current]'), field);
  assert.equal(get('[data-plugin-toggle=cards]').getAttribute('aria-current'), 'true');
  stop();
});

test('升级中的默认组恢复原位置，已在临时面板操作、换组、切号和停用时不抢回选择', t => {
  let id = 'A';
  const { shell, handlers, get, shadow, settings } = fixture(t, { getFeedbackAccount: () => ({ id }) });
  const records = ['ledger', 'next', 'last'].map(id => ({ id, active: true, enabled: true }));
  handlers.manager.list = () => records;
  shell.setHandlers(handlers, startup);
  const register = (id, priority) => shell.registerPanel({
    id: id + ':body', pluginId: id, category: 'info', title: id, pluginPriority: priority,
    render(node) { node.innerHTML = '<input data-source="' + id + '">'; },
  });
  let off = register('ledger', 10);
  register('next', 20); register('last', 30);
  const toInfo = () => {
    get('[data-category=tools]').click();
    get('[data-category=info]').click();
  };
  const selected = () => get('.plugin-toggle[aria-current=true]')?.dataset.pluginToggle;
  const restart = action => {
    toInfo();
    assert.equal(selected(), 'ledger');
    get('.content').scrollTop = 85;
    off(); records[0].active = false; shell.refreshPlugins();
    assert.equal(selected(), 'next');
    get('.content').scrollTop = 34;
    action?.();
    records[0].enabled = true;
    off = register('ledger', 10);
    records[0].active = true; shell.refreshPlugins();
  };
  restart();
  assert.equal(selected(), 'ledger'); assert.equal(get('.content').scrollTop, 85);
  assert.equal(settings.get('openPluginGroup:info:'), undefined);
  restart(() => { id = 'B'; });
  assert.equal(selected(), 'next'); assert.equal(get('.content').scrollTop, 34);
  restart(() => { records[0].enabled = false; shell.refreshPlugins(); });
  assert.equal(selected(), 'next');
  restart(() => {
    const input = get('[data-source=next]');
    input.focus(); input.click();
  });
  assert.equal(selected(), 'next'); assert.equal(shadow.activeElement, get('[data-source=next]'));
  assert.equal(settings.get('openPluginGroup:info:'), undefined);
  restart(() => get('[data-plugin-toggle=last]').click());
  assert.equal(selected(), 'last'); assert.equal(settings.get('openPluginGroup:info:'), 'last');
});

test('外观插件增减时内置字号和主题工坊不重建，管理页焦点不变', t => {
  const { shell, handlers, get, shadow } = fixture(t);
  shell.setHandlers(handlers);
  get('[data-category=manage]').click();
  get('[data-management-tab=appearance]').click();
  const field = get('[data-font-size=large]'), workshop = get('#core-theme-workshop');
  const tabs = get('.management-tabs'), header = get('.plugin-header');
  assert(field && workshop && tabs && header);
  field.focus();
  for (let i = 0; i < 3; i++) {
    const release = shell.registerPanel({
      id: 'look:body', pluginId: 'look', category: 'appearance', title: '皮肤设置',
      render(node) { node.textContent = '可操作'; },
    });
    shell.refreshPlugins();
    assert.equal(get('[data-panel-id="look:body"]').textContent, '可操作');
    assert.equal(shadow.activeElement, field);
    release();
    assert.equal(get('[data-plugin-toggle=look]'), null);
    assert.equal(get('.management-tabs'), tabs);
    assert.equal(get('.plugin-header'), header);
    assert.equal(get('#core-theme-workshop'), workshop);
    assert.equal(get('[data-font-size=large]'), field);
    assert.equal(shadow.activeElement, field);
  }
});

test('实际插件异常重启只释放自己的面板，当前组的惰性页签和取消注册仍有效', async t => {
  const { window, document, settings, shell, get, shadow, themes, handlers } = fixture(t);
  const journal = new SessionJournal();
  const manager = new PluginManager({
    journal, settings, store: { list: async () => [], put: async () => {} },
    context: { window, document, game: {}, themes, ui: shell },
    onChange() { shell.refreshPlugins(); },
  });
  t.after(() => manager.dispose());
  let activation = 0, mounted = 0, disposed = 0, tabs, childDisposed = 0;
  manager.registerBuiltin({
    manifest: { id: 'sibling', name: '后台组', version: '1.0.0', apiVersion: 1, categories: ['game'] },
    activate(ctx) {
      activation++;
      ctx.ui.registerPanel({ id: 'body', title: '演练面板', category: 'game', render() {
        mounted++; return () => { disposed++; };
      } });
      if (activation === 1) ctx.subscribe(() => { throw new Error('演练自动重启'); });
    },
  });
  shell.setHandlers({ ...handlers, manager }, startup);
  await manager.init();
  const parent = shell.registerPanel({
    id: 'cards:body', pluginId: 'cards', title: '卡牌', category: 'game', groupTabs: true,
    render(node, options) { tabs = options.groupTabs; node.innerHTML = '<input data-live><div data-slot></div>'; },
  });
  const child = shell.registerPanel({
    id: 'query:body', pluginId: 'query', title: '组合查询', category: 'game', groupWith: 'cards', groupTab: true,
    render(node) { node.textContent = '只挂一次'; return () => { childDisposed++; }; },
  });
  const field = get('[data-live]'), slot = get('[data-slot]'), previous = tabs;
  get('[data-plugin-toggle=cards]').click(); field.focus();
  const baseline = [mounted, disposed];
  journal.push('sample', {}); await manager.tail;
  assert.equal(activation, 2);
  assert.deepEqual([mounted, disposed], [baseline[0] + 1, baseline[1] + 1]);
  assert.equal(tabs, previous); assert.equal(shadow.activeElement, field); assert(field.isConnected);
  assert.equal(tabs[0].mount(slot), tabs[0].mount(slot));
  assert.equal(slot.childElementCount, 1);
  await manager.disable('sibling'); assert.equal(mounted, disposed);
  assert.equal(get('[data-plugin-toggle=sibling]'), null); assert(field.isConnected);
  child(); assert.equal(childDisposed, 1); assert.equal(tabs.length, 0); assert(!field.isConnected);
  parent(); assert.equal(childDisposed, 1);
});

test('批量启动只渲染一次当前分类，插件通知不反复重建设置或反馈草稿', async t => {
  const { window, document, settings, shell, shadow, get, themes, handlers } = fixture(t);
  const calls = [], changes = [];
  const manager = new PluginManager({
    journal: new SessionJournal(), settings, store: { list: async () => [] },
    context: { window, document, game: {}, themes, ui: shell },
    onChange() { changes.push(manager.initializing); shell.refreshPlugins(); },
  });
  t.after(() => manager.dispose());
  for (let i = 0; i < 20; i++) {
    const category = i < 4 ? 'game' : 'tools';
    manager.registerBuiltin({
      manifest: { id: 'item-' + i, name: '测试插件 ' + i, version: '1.0.0', apiVersion: 1, categories: [category] },
      activate(ctx) {
        ctx.ui.registerPanel({ id: 'main', title: '演练面板', category, render() { calls.push([i, manager.initializing]); } });
      },
    });
  }
  shell.setHandlers({ ...handlers, manager }, startup);
  await manager.init();
  assert.equal(manager.list().length, 20);
  assert(manager.list().every(row => row.active && !row.error));
  assert.deepEqual(changes, [false]);
  assert.deepEqual(calls, [[0, false], [1, false], [2, false], [3, false]]);
  get('[data-feedback]').click();
  const field = get('.feedback-form textarea');
  field.value = '保留反馈草稿'; field.focus(); field.setSelectionRange(1, 4);
  shell.refreshPlugins();
  assert.equal(shadow.activeElement, field);
  assert.equal(field.value, '保留反馈草稿');
  assert.deepEqual([field.selectionStart, field.selectionEnd], [1, 4]);
  assert.equal(get('.feedback-form textarea'), field);
});

test('未启用快捷页也能注册、重入渲染、定位、显式切换和卸载原有面板', async t => {
  const { shell, settings, get, host, shadow } = fixture(t);
  let renders = 0, cleaned = 0;
  const panel = {
    category: 'tools', id: 'sample:tools', pluginId: 'sample', title: '演练面板',
    render(node) {
      renders++;
      node.innerHTML = '<details class="sgs-card-settings"><summary>设置</summary><button data-target>查看</button></details>';
      shell.refreshPlugins();
      return () => { cleaned++; };
    },
  };
  const off = shell.registerPanel(panel);
  assert.equal(renders, 0);
  settings.set('openPluginGroup:tools:', 'original');
  get('[data-collapse]').click();
  const button = shell.showPlugin('sample', 'tools', '[data-target]');
  assert.equal(shadow.activeElement, button); assert.equal(button.closest('details').open, true);
  assert.equal(host.hasAttribute('data-collapsed'), false);
  assert.equal(settings.get('openPluginGroup:tools:'), 'original');
  assert.equal(renders, 2); assert.equal(cleaned, 1);
  await settle();
  assert.equal(renders, 2);
  get('[data-plugin-toggle=sample]').click();
  assert.equal(get('.plugin-body').hidden, true);
  const body = shell.showPlugin('sample', 'tools');
  assert.equal(shadow.activeElement, body);
  assert.equal(get('.content').scrollTop, 0);
  assert.equal(shell.showPlugin('sample', 'not-a-category'), null);
  assert.equal(shell.showPlugin('missing', 'tools'), null);
  off(); assert.equal(cleaned, renders);
  const next = shell.registerPanel({ ...panel });
  off(); assert(get('[data-panel-id="sample:tools"]'));
  next();
  assert.equal(cleaned, renders);
  assert.equal(get('[data-panel-id="sample:tools"]'), null);
  assert.match(shell.coreStyles(), /--sgs-font-offset/);
});

test('快捷页切换至插件、外观、来源、反馈和市场后焦点可用', async t => {
  const { shell, document, get, handlers, host, shadow } = fixture(t);
  const calls = [];
  const desk = {
    close(focus) { assert.equal(focus, false); host.removeAttribute('data-quick'); },
    sourceLine() { const row = document.createElement('button'); row.dataset.sourceLine = ''; return row; },
    organize(content, cleanups, category) {
      assert.equal(content, get('.content'));
      if (get('.plugin-group')) assert(get('.plugin-header'));
      calls.push('open:' + category);
      cleanups.push(() => calls.push('leave:' + category));
    },
    attach(panel, body) { assert(body.isConnected); calls.push('attach:' + panel.id); },
    focusMarket(id) { calls.push('market:' + id); get('.plugin-search').focus(); return true; },
  };
  shell.setHandlers({ ...handlers, desk }, startup);
  shell.registerPanel({ id: 'paint:panel', pluginId: 'paint', category: 'appearance', title: '界面样式',
    render(node) { node.innerHTML = '<button data-paint>调整样式</button>'; } });
  host.dataset.quick = 'search';
  assert.equal(shell.showPlugin('paint', 'appearance', '[data-paint]'), get('[data-paint]'));
  assert.equal(host.hasAttribute('data-quick'), false);
  assert.equal(get('[data-management-tab=appearance]').classList.contains('active'), true);
  assert(calls.includes('attach:paint:panel')); assert(calls.includes('open:appearance'));
  assert.equal(shadow.activeElement, get('[data-paint]'));
  host.dataset.quick = 'home'; get('[data-category=info]').click();
  assert(calls.includes('leave:appearance')); assert(get('[data-source-line]'));
  assert.equal(host.hasAttribute('data-quick'), false);
  host.dataset.quick = 'widgets'; get('[data-feedback]').click();
  assert(get('.settings-group [data-source-line]'));
  assert.equal(host.hasAttribute('data-quick'), false);
  assert.equal(shadow.activeElement, get('.feedback-form textarea'));
  host.dataset.quick = 'origin'; shell.findPlugin('paint'); await settle();
  assert.equal(host.hasAttribute('data-quick'), false);
  assert.equal(shadow.activeElement, get('.plugin-search'));
  assert.equal(get('.plugin-search').value, 'paint');
  assert(calls.includes('market:paint'));
});

test('插件目录延迟到达时不抢占用户新打开的快捷页', async t => {
  const { shell, handlers, host, shadow, document } = fixture(t);
  let finish;
  const client = { baseUrl: 'http://localhost', getCatalog: () => new Promise(resolve => { finish = resolve; }) };
  const focused = [];
  const desk = {
    close() { host.removeAttribute('data-quick'); },
    focusMarket(id) { focused.push(id); shadow.querySelector('.plugin-search').focus(); return true; },
  };
  shell.setHandlers({ ...handlers, desk, market: () => client }, startup);
  shell.findPlugin('ledger'); await settle();
  const input = document.createElement('input');
  host.dataset.quick = 'search'; shadow.append(input); input.focus(); input.value = '账本';
  finish({ core: { version: '0.0.1' }, plugins: [] }); await settle();
  assert.deepEqual(focused, []); assert.equal(shadow.activeElement, input);
  assert.equal(input.value, '账本');
});

test('连续移动合并到下一帧，快速松开即时采用最后坐标，销毁时取消余下帧', t => {
  const { window: win, scope, host, get, settings } = fixture(t);
  const queued = new Map();
  let sequence = 0;
  win.requestAnimationFrame = callback => { queued.set(++sequence, callback); return sequence; };
  win.cancelAnimationFrame = key => queued.delete(key);
  Object.defineProperties(host, {
    offsetLeft: { get: () => parseInt(host.style.left) },
    offsetTop: { get: () => parseInt(host.style.top) },
    offsetHeight: { get: () => 350 },
  });
  host.style.left = '120px'; host.style.top = '40px';
  host.getBoundingClientRect = () => ({ left: host.offsetLeft, right: host.offsetLeft + 280, top: host.offsetTop,
    bottom: host.offsetTop + 350, width: 280, height: 350 });
  const send = (target, type, x, y) => {
    const event = new win.MouseEvent(type, { buttons: 1, clientX: x, clientY: y, bubbles: true, composed: true });
    Object.defineProperty(event, 'pointerId', { value: 7 });
    target.dispatchEvent(event);
  };
  send(get('.brand'), 'pointerdown', 150, 50);
  for (const x of [175, 195, 230, 255]) send(win, 'pointermove', x, 90);
  assert.equal(queued.size, 1); assert.equal(host.offsetLeft, 120);
  send(win, 'pointerup', 353, 190);
  assert.equal(queued.size, 0);
  assert.deepEqual(settings.get('position'), { x: 323, y: 180 });
  send(get('.brand'), 'pointerdown', 356, 195); send(win, 'pointermove', 400, 200);
  assert.equal(queued.size, 1); scope.dispose(); assert.equal(queued.size, 0);
  assert.deepEqual(settings.get('position'), { x: 323, y: 180 });
});
