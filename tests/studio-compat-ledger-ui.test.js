import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { ResourceScope } from '../src/core/resources.js';
import { mountPluginUI } from '../src/ui/plugin-ui.js';
import { openDetails } from '../src/plugins/ledger/ui.js';

function fixture(t) {
  const {window} = new JSDOM('', {url:'https://game.test/'});
  const scope = new ResourceScope();
  t.after(() => { scope.dispose(); window.close(); });
  const state = {who:{id:'88001'},records:[],loading:false,error:''};
  const ctx = {
    window, document:window.document, scope,
    native:{account:() => state.who},
    themes:{subscribe:() => () => {}},
  };
  ctx.ui = mountPluginUI(ctx, () => ctx);
  const updates = new Set(), downloads = [];
  const controller = {
    subscribe(fn) { updates.add(fn); return () => updates.delete(fn); },
    view:() => state, load() {}, refreshLocal:async () => true,
  };
  window.URL.createObjectURL = () => 'blob:https://game.test/ledger';
  window.URL.revokeObjectURL = () => {};
  window.HTMLAnchorElement.prototype.click = function() { downloads.push(this.download); };
  const dialog = openDetails(ctx, controller);
  const button = label => [...dialog.root.querySelectorAll('button')].find(b => b.textContent === label);
  const save = button('导出筛选日志');
  const issue = dialog.root.querySelector('details.error');
  return {
    window, controller, dialog, save, issue, downloads,
    retry:async () => { save.click(); await new Promise(resolve => setImmediate(resolve)); },
    clear:() => button('清除筛选').click(),
    update(patch) { Object.assign(state,patch); for (const fn of updates) fn(); },
  };
}

test('本机重读失败后，导出范围提示保留到下一次成功，常规账本错误始终可查', async t => {
  const {controller, issue, downloads, retry, clear, update} = fixture(t);
  const refresh = controller.refreshLocal;
  const details = '读取中止 ' + '明细'.repeat(300);
  controller.refreshLocal = async () => { throw new Error(details); };
  await retry();
  assert.deepEqual(downloads,['账本-88001.json']);
  assert.equal(issue.hidden,false);
  const summary = issue.querySelector('summary');
  assert.equal(summary.textContent,'导出可能不完整 · 查看详情');
  assert.equal(summary.getAttribute('aria-live'),'polite');
  issue.open = true;
  clear();
  update({error:'另有一笔写入未完成'});
  const p = issue.querySelector('p');
  assert.match(p.textContent,/文件仅包含当前窗口已加载且符合筛选的记录，可能缺少其他窗口的新流水/);
  assert.ok(p.textContent.includes(details));
  assert.ok(p.textContent.includes('另有一笔写入未完成'));
  const last = p.firstChild;
  update({});
  assert.equal(last,p.firstChild);
  assert.equal(issue.open,true);
  controller.refreshLocal = refresh;
  await retry();
  assert.deepEqual(downloads,['账本-88001.json','账本-88001.json']);
  assert.equal(issue.hidden,false);
  assert.equal(summary.textContent,'账本异常 · 查看完整详情');
  assert.equal(p.textContent,'另有一笔写入未完成');
  update({error:''});
  assert.equal(issue.hidden,true);
  assert.equal(p.textContent,'');
});

test('下载失败保留原因，切换账号和切回后均清除上次提示', async t => {
  const {controller, window, issue, downloads, retry, clear, update} = fixture(t);
  const create = window.URL.createObjectURL;
  window.URL.createObjectURL = () => { throw Error('此浏览器禁止创建下载文件'); };
  await retry();
  clear();
  assert.equal(issue.hidden,false);
  assert.deepEqual(downloads,[]);
  assert.equal(issue.querySelector('summary').textContent,'账本导出失败 · 查看详情');
  assert.match(issue.textContent,/此浏览器禁止创建下载文件/);
  window.URL.createObjectURL = create;
  await retry();
  assert.equal(issue.hidden,true);
  controller.refreshLocal = async () => { throw Error('甲号临时记录'); };
  await retry();
  assert.match(issue.textContent,/甲号临时记录/);
  update({who:{id:'88002'}});
  assert.equal(issue.hidden,true);
  assert.doesNotMatch(issue.textContent,/甲号/);
  update({who:{id:'88001'}});
  assert.equal(issue.hidden,true);
  assert.deepEqual(downloads,['账本-88001.json','账本-88001.json']);
});

for (const action of ['切号','关闭']) test('导出读取过程中'+action+'，迟到的错误不下载文件或重现旧提示', async t => {
  const {controller,dialog,issue,downloads,save,update} = fixture(t);
  let fail,reads=0;
  controller.refreshLocal = () => new Promise((resolve,reject) => { reads++; fail=reject; });
  save.click();
  assert.ok(save.disabled);
  save.click();
  assert.equal(reads,1);
  if (action === '切号') update({who:{id:'88002'}});
  else dialog.dispose();
  fail(Error('旧账号的读取错误'));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(downloads,[]);
  assert.equal(issue.hidden,true);
  assert.doesNotMatch(issue.textContent,/旧账号/);
  if (action === '切号') assert.equal(save.disabled,false);
  else assert.equal(dialog.root.isConnected,false);
});

test('读取迟迟未返回时切回原账号，旧请求不得导出新会话或覆盖再次导出的结果', async t => {
  const {controller,issue,downloads,save,update} = fixture(t);
  const pending = [];
  controller.refreshLocal = () => new Promise((resolve,reject) => pending.push({resolve,reject}));
  save.click();
  update({who:{id:'88002'}});
  update({who:{id:'88001'}});
  save.click();
  pending[0].reject(Error('过期的读取错误'));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(downloads,[]);
  assert.equal(issue.hidden,true);
  assert.equal(pending.length,2);
  assert.equal(save.disabled,true);
  pending[1].resolve(true);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(downloads,['账本-88001.json']);
  assert.equal(save.disabled,false);
  assert.equal(issue.hidden,true);
});
