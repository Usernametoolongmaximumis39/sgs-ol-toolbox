import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { releaseHistory } from '../src/ui/release-history-data.js';
import { baselines, compareReleases, mergeReleases } from '../src/ui/release-history-model.js';
import { createReleaseHistory } from '../src/ui/release-history.js';
import { activate } from '../src/plugins/local.release-history/index.js';
import { ResourceScope } from '../src/core/resources.js';
import { compilePackage, verifyPackage } from '../src/core/packages.js';
import { bundlePlugin, makePluginPackage } from '../tools/plugin-packages.mjs';

const item = (tag, body = '变更说明') => ({ tag_name: tag, published_at: '2026-12-14T20:01:00Z', body });

test('official release comparisons follow real release boundaries and include each transition once', () => {
  assert.equal(compareReleases(releaseHistory, '0.6.532')[0].previous, '0.6.527');
  assert.equal(compareReleases(releaseHistory, '0.6.551')[0].previous, '0.6.536');
  assert.deepEqual(baselines(releaseHistory, '0.6.551'), ['0.6.536', '0.6.532', '0.6.527', '0.6.518', '0.6.510']);
  assert.deepEqual(compareReleases(releaseHistory, '0.6.551', '0.6.532').map(r => r.version), ['0.6.551', '0.6.536']);
  assert.deepEqual(compareReleases(releaseHistory, '0.6.551', '0.6.533'), []);
  assert.deepEqual(compareReleases(releaseHistory, '0.6.532', '0.6.551'), []);
  assert.deepEqual(compareReleases(releaseHistory, '0.6.551', '0.6.551'), []);
  assert.deepEqual(compareReleases(releaseHistory.slice(1), '0.6.551'), []);
  for (const r of releaseHistory) {
    assert.match(r.date, /^\d{4}-\d\d-\d\d$/);
    assert(r.items.length);
    for (const [kind, headline, detail] of r.items) {
      assert(['新增', '优化', '修复'].includes(kind)); assert(headline && detail);
    }
  }
});

test('synchronization orders stable releases numerically and preserves the detailed offline copy', () => {
  const merged = mergeReleases([item('v0.6.551'), item('v0.6.1000'), item('v0.6.999'),
    { ...item('v0.6.998'), draft: true }, { ...item('v0.6.997'), prerelease: true },
    item('v0.6.990-alpha'), item('https://example.com')]);
  assert.equal(merged[0].previous, '0.6.999');
  assert.equal(merged[1].previous, '0.6.551');
  assert.equal(merged[0].date, '2026-12-15');
  assert.deepEqual(merged.slice(2), releaseHistory);
  assert.throws(() => mergeReleases({}));
  assert.throws(() => mergeReleases([item('not-a-release')]));
});

test('sync preserves the original text and only classifies unambiguous items', () => {
  const text = ['新增素材检查', '修复手牌选中状态', '皮肤管理改进配音试听', '修正显示并新增按钮', '其他说明'];
  const [row] = mergeReleases([item('v0.6.552', text.map(t => '- ' + t).join('\n')), item('v0.6.551')]);
  assert.deepEqual(row.items.map(i => i[0]), ['新增', '修复', '优化', '发布说明', '发布说明']);
  assert.deepEqual(row.items.map(i => i[2]), text);
});

test('the plugin shows a single summary for an upgrade, never on install, reload or rollback', () => {
  const messages = [], settings = new Map();
  const load = version => activate({ core: { version }, settings, ui: { registerPanel() {} },
    notify: message => messages.push(message) });
  load('0.6.532'); load('0.6.532');
  assert.equal(messages.length, 0);
  load('0.6.551'); load('0.6.551'); load('0.6.532');
  assert.deepEqual(messages, ['工具箱 0.6.551 本版新增 4 项、修复 1 项、优化 1 项，详见「信息 → 更新日志」。']);
});

function fixture(t) {
  const dom = new JSDOM('<main></main>', { url: 'https://example.org/' });
  const { window: win } = dom, root = win.document.querySelector('main');
  t.after(() => win.close());
  return { win, root, select: (node, value) => { node.value = value; node.dispatchEvent(new win.Event('change')); } };
}

test('the compatibility plugin imports offline and keeps comparison and search across remounts', async t => {
  const { root, win, select } = fixture(t);
  const bundle = await bundlePlugin('local.release-history');
  const pkg = await makePluginPackage(bundle);
  const module = compilePackage(await verifyPackage(pkg, { requireContract: true }));
  const scope = new ResourceScope();
  let panel, requests = 0;
  win.fetch = () => { requests++; throw Error('offline'); };
  module.activate({ core: { version: '0.6.532' }, window: win, scope, ui: { registerPanel: p => { panel = p; } } });
  const remove = panel.render(root);
  assert.equal(requests, 0);
  assert.equal(root.querySelector('.rl-overview').textContent, '本版更新 0.6.532对比上版 0.6.527');
  assert.equal(root.querySelector('.rl-tools').open, false);
  assert.deepEqual([...root.querySelectorAll('.rl-tag')].map(node => node.textContent), ['新增', '修复', '修复', '优化', '优化']);
  assert.match(root.textContent, /许劭/);
  const fixes = root.querySelector('[data-type="修复"]');
  fixes.click();
  assert.equal(fixes.getAttribute('aria-pressed'), 'true');
  assert.equal(root.querySelectorAll('article').length, 2);
  fixes.click(); assert.equal(root.querySelectorAll('article').length, 5);
  root.querySelector('.rl-head button:last-child').click();
  assert.equal(root.querySelectorAll('.rl-title').length, 2);
  assert.equal(root.querySelectorAll('article').length, 10);
  assert.match(root.textContent, /默认关闭。.*500 银两/);
  assert.match(root.textContent, /皮肤管理 0.4.143 → 0.4.153/);
  const search = root.querySelector('input');
  search.value = '晏如'; search.dispatchEvent(new win.Event('input'));
  assert.equal(root.querySelectorAll('article').length, 1);
  remove(); assert.equal(root.childElementCount, 0);
  panel.render(root); assert.equal(root.querySelector('input').value, '晏如');
  const [base, goal] = root.querySelectorAll('select');
  select(base, '0.6.536');
  assert.match(root.textContent, /没有找到/);
  select(goal, '0.6.527');
  assert.equal(base.value, '0.6.518');
  root.querySelector('.rl-head button').click();
  assert.equal(goal.value, '0.6.532'); assert.equal(root.querySelector('input').value, '');
  scope.dispose(); assert.equal(root.childElementCount, 0);
});

test('unknown versions are explicit, remote notes are inert and sync never installs anything', async t => {
  const { win, root } = fixture(t);
  const mount = createReleaseHistory(win, '0.6.552');
  const dispose = mount(root);
  assert.match(root.textContent, /尚未收录/);
  assert.equal(root.querySelectorAll('article').length, 0);
  const sync = root.querySelector('.rl-actions button');
  win.fetch = async () => ({ ok: false });
  await sync.onclick();
  assert.match(root.textContent, /同步失败/);
  let request;
  win.fetch = async (url, options) => {
    request = { url, options };
    return { ok: true, json: async () => [item('v0.6.552', '- <img src=x onerror=alert(1)> [外链](https://example.com)'), item('v0.6.551')] };
  };
  await sync.onclick();
  assert.equal(request.options.credentials, 'omit');
  assert.equal(request.options.referrerPolicy, 'no-referrer');
  assert.equal(request.options.redirect, 'error');
  assert.match(request.url, /^https:\/\/api.github.com\/repos\//);
  assert.equal(root.querySelectorAll('img,script').length, 0);
  assert.match(root.textContent, /0.6.551 → 0.6.552/);
  assert.match(root.textContent, /<img/);
  assert([...root.querySelectorAll('a')].every(a => a.hostname === 'github.com'));
  dispose();
});

test('disposing while fetching aborts the single active request and discards late results', async t => {
  const { win, root } = fixture(t);
  const mount = createReleaseHistory(win, '0.6.551');
  const dispose = mount(root);
  const pending = Promise.withResolvers();
  let calls = 0, signal;
  win.fetch = (_url, opts) => { calls++; signal = opts.signal; return pending.promise; };
  const button = root.querySelector('.rl-actions button');
  const first = button.onclick();
  await button.onclick(); assert.equal(calls, 1);
  dispose(); assert(signal.aborted);
  pending.resolve({ ok: true, json: async () => [item('v0.6.600'), item('v0.6.551')] });
  await first;
  const remove = mount(root);
  assert.doesNotMatch(root.textContent, /0.6.600/); remove();
});
