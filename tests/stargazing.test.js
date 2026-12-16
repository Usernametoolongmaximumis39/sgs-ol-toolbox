import assert from 'node:assert/strict';
import test from 'node:test';
import { compareRows, watchStars } from '../src/plugins/stargazing/watch.js';
import { ResourceScope } from '../src/core/resources.js';
import { announced, article, indexNotice, listing } from '../src/plugins/stargazing/notices.js';
import { project, schedule, findEntries as select } from '../src/plugins/stargazing/report.js';
import { findEntries, normalizeReport } from './fixtures/stargazing-legacy.js';
import { createGameAssetDownloads, mobileSkinRequest, toolboxDownloadRequest } from '../src/core/mobile-skin-download.js';
import { STARGAZING_REPORT } from '../src/shared/stargazing-source.js';

test('观星报表按来源栏目与字段顺序显示，并筛选跨字段关键词', () => {
  const report = normalizeReport({
    updatedAt: '2026/11/20 20:00:00',
    sections: [
      { kind: 'table', title: '兑换', columns: ['时间', '说明', '奖励', '编号'], rows: [
        { 奖励: '皇甫嵩', 说明: '限购####消耗如意结', 时间: '11月21日', 编号: 0 },
        { 奖励: '传世玉玺', 说明: '消耗同心结' },
      ] },
      { kind: 'skins', title: '皮肤', items: [
        { name: '谋诸葛亮', full: 'https://gx.95chong.cn/new.png' },
        { name: '<script>原样显示</script>', full: 'javascript:alert(1)' },
      ] },
    ],
  });
  assert.equal(report.updatedAt, '2026/11/20 20:00:00');
  assert.deepEqual(report.sections[0].rows, [
    ['11月21日', '限购\n消耗如意结', '皇甫嵩', '0'],
    ['', '消耗同心结', '传世玉玺', ''],
  ]);
  assert.equal(report.sections[1].items[0].url, 'https://gx.95chong.cn/new.png');
  assert.deepEqual(report.sections[1].items[1], { name: '<script>原样显示</script>', url: '' });
  assert.deepEqual(findEntries(report.sections, -1, '  兑换  皇甫嵩 ')[0].rows, report.sections[0].rows.slice(0, 1));
  assert.equal(findEntries(report.sections, -1, '诸葛亮')[0].title, '皮肤');
  assert.deepEqual(findEntries(report.sections, 0, '诸葛亮'), []);
  assert.deepEqual(findEntries(report.sections, 1, '').map(section => section.title), ['皮肤']);
  assert.deepEqual(normalizeReport({ sections: [] }), { updatedAt: '', sections: [] });
  for (const sections of [null, [{ kind: 'unknown', title: '栏' }], [{ kind: 'table', title: '栏', columns: ['说明'], rows: [[]] }]]) {
    assert.throws(() => normalizeReport({ sections }), /报表格式有变化/);
  }
});

test('跨域通道只允许固定站点和完整报表，且保留移动版皮肤的独立边界', () => {
  assert.equal(toolboxDownloadRequest(STARGAZING_REPORT).limit, 1024 * 1024);
  for (const value of [STARGAZING_REPORT + '?id=1', STARGAZING_REPORT + '#anchor', STARGAZING_REPORT + '/', STARGAZING_REPORT.replace('https:', 'http:')]) {
    assert.throws(() => toolboxDownloadRequest(value));
  }
  assert.throws(() => toolboxDownloadRequest(STARGAZING_REPORT, 2 * 1024 * 1024), /完整报告/);
  assert.throws(() => toolboxDownloadRequest(STARGAZING_REPORT, undefined, { suffix: 3 }), /完整报告/);
  assert.throws(() => mobileSkinRequest(STARGAZING_REPORT), /允许范围/);
});

test('观星读取回退仅发送匿名 GET，检查状态、大小和 JSON', async () => {
  let response = new Response('{"sections":[]}');
  const win = { setTimeout, clearTimeout, async fetch(url, options) {
    assert.equal(url, STARGAZING_REPORT);
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    assert.equal(options.referrerPolicy, 'no-referrer');
    assert.equal(options.cache, 'no-store');
    return response;
  } };
  const { readStargazingReport } = createGameAssetDownloads(win);
  assert.deepEqual(await readStargazingReport(), { sections: [] });
  response = new Response('Unavailable', { status: 503 });
  await assert.rejects(readStargazingReport(), /HTTP 503/);
  response = new Response('x'.repeat(1024 * 1024 + 1));
  await assert.rejects(readStargazingReport(), /超过下载上限/);
  response = new Response('<html>');
  await assert.rejects(readStargazingReport(), /无法读取的报表/);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(readStargazingReport({ signal: controller.signal }), /已取消/);
});

const now = Date.parse('2026-12-16T15:00:00+08:00');
const duration = '20261219T000000,20261231T235959';
const sample = {
  sys_gs_dbs_fs_goodsbaseinfo: { root: { abbreviation: { field: [{ Short: 'a', Long: 'ID' }, { Short: 'b', Long: 'name' }] },
    goodslist: { goods: [
      { a: 1, b: '藏珍币' }, { a: 2, b: '武动乾坤*界甘宁', TypeID: 36, PicID: 30504 },
      { a: 3, b: '锦盒玉筹', SellTime: '2;20261219T000100;20261231T235959', yuanbao: 200, shopvisual: 3 },
      { a: 4, b: '表情蔡文姬爱心(永久)', SellTime: '2;20261219T000200;20351231T235959' },
      { a: 5, b: '进行中', SellTime: '2;20261216T150000;20261231T235959' },
    ] } } },
  sys_h5_shop: { root: { itemtips: [{ a: 3, e: '可在「活动·锦盒藏珍」中消耗' }] } },
  ff_exchange_new: { root: { Common: [{ duration, id: 928, itemid: 1,
    goods: [{ Id2: '2', counts: 1, exchangecount1: 1000, limitcounts: 1 }] }] } },
  sys_h5_task: { TaskAll: { TaskNode: [
    { name: '锦盒藏珍', duration, type: 4 },
    { name: '兑换商店', duration, type: 4, quest_id: '928' },
  ] } },
  sys_ss_gamelabel_config: { Root: { LimitModel: [28, 85].map(modelid => ({
    modelid, time: '20261220T100000,20261229T235959', desc1: '限时界将', tips: '蔡瑁、张松限时加盟国战将池',
  })) } },
};
const notice = (title, ...parts) => indexNotice(title, parts, now - 1000);
const filtered = (...docs) => project(sample, now).filter(r => !announced(r, docs, now)).map(r => r.name);

test('按北京时间精确到秒，剔除已经开场、非法日期、倒置档期、循环和占位', () => {
  assert.equal(schedule('20261216T150001,20261217T000000', now).start, now + 1000);
  for (const raw of ['20261216T150000,20261231T235959', '20261216T145959,20261231T235959',
    '20270230T000000,20270320T235959', '20981001T000000,20981002T235959', '20261221,20261219', '3;20261220;20261221']) {
    assert.equal(schedule(raw, now), undefined);
  }
  assert.deepEqual(project(sample, Date.parse('2026-12-20T10:00:00+08:00')), []);
});

test('按活动关联商店、图片和数量，重叠模式只显示一次，跨字段搜索', () => {
  const rows = project(sample, now);
  assert.equal(rows.length, 4);
  assert.equal(rows[0].event, '锦盒藏珍');
  assert.equal(rows[0].limit, '限兑 1 次');
  assert.equal(rows[0].items[0].hero, 30504);
  assert.equal(rows[1].costs[0].count, 200);
  assert.equal(rows[2].end, null);
  assert.deepEqual(select(rows, '兑换', '藏珍币 甘宁 1000'), [rows[0]]);
  assert.deepEqual(select(rows, '商城', '甘宁'), []);
  assert.equal(rows.at(-1).name, '国战限时将池');
});

test('预告只剔除该档已披露的活动和对应兑换，保留同日其他安排', () => {
  const known = notice('12.19-12.31 锦盒藏珍限时开放');
  const shop = notice('活动预告', '12月19日商城新增表情上架');
  const mode = notice('12月20日国战将池调整');
  assert.deepEqual(filtered(known), ['表情蔡文姬爱心(永久)', '国战限时将池']);
  assert.deepEqual(filtered(notice('12月19日锦盒藏珍活动公告')), filtered(known));
  assert.deepEqual(filtered(known, shop), ['国战限时将池']);
  assert.deepEqual(filtered(known, shop, mode), []);
  assert.deepEqual(filtered(notice('12.19-12.25 活动公告', '祈福 祈愿 商城上架')), ['国战限时将池']);
  assert.deepEqual(filtered({ ...known, published: now + 1 }), filtered());
  assert.deepEqual(filtered(notice('12.14-12.18 锦盒藏珍', '12月18日24点截止')), filtered());
  assert.deepEqual(filtered(notice('周年福利', '12月5日至12月13日锦盒藏珍', '12月19日其他玩法')), filtered());
  assert.deepEqual(filtered(notice('12.5-12.13 周年', '12月5日签到 武动乾坤*界甘宁 12月4日-12月27日 官阶冲刺')), filtered());
});

test('官网文章只处理可核实的发布时间和正文，忽略脚本和页脚，拒绝截断', () => {
  const id = '20261211_0000_1234';
  const list = '<a href="/news/' + id + '"><span class="list-text">活动</span></a>' +
    '<script>{"@type":"NewsArticle","url":"https://www.sanguosha.com/news/' + id + '","datePublished":"2026-12-16 14:00:00"}</script>';
  const [entry] = listing(list);
  assert.equal(entry.published, now - 3600000);
  const html = '<h3 class="detail-title">12月19日预告</h3><p class="detail-date">2026-12-16 14:00:00</p>' +
    '<script>蔡文姬表情</script><div class="detai-content"><div>锦盒藏珍</div></div>商城表情上架';
  assert.deepEqual(filtered(article(html, entry)), ['表情蔡文姬爱心(永久)', '国战限时将池']);
  assert.throws(() => listing(list.replace('list-text', 'other')), /列表不完整/);
  assert.throws(() => article(html.split('</div>')[0], entry), /正文不完整/);
  assert.throws(() => article(html.replace('14:00', '15:00'), entry), /不符/);
});

test('官网仅允许固定列表和文章编号，禁用重定向、分段和非官网地址', async () => {
  const root = 'https://www.sanguosha.com/news';
  for (const path of ['', '?page=2', '/notice', '/activity', '/information', '/20261216_1111_2222']) {
    assert.equal(toolboxDownloadRequest(root + path).label, '官网公告');
  }
  for (const bad of ['?page=6', '/foo', '/notice?u=1', '/20261216_1111_2222#frag', '/../../admin']) {
    assert.throws(() => toolboxDownloadRequest(root + bad));
  }
  assert.throws(() => toolboxDownloadRequest(root, 1));
  assert.throws(() => toolboxDownloadRequest(root, undefined, { suffix: 5 }));
  const { readOlNews } = createGameAssetDownloads({ setTimeout, clearTimeout, async fetch(url, options) {
    assert.equal(url, root);
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    assert.equal(options.referrerPolicy, 'no-referrer');
    return new Response('partial', { status: 206 });
  } });
  await assert.rejects(readOlNews(), /HTTP 206/);
  await assert.rejects(readOlNews('/login'));
});

test('首次静默记录，减少、重排、调价、限次和选项减少不提醒，未读只保留仍在的新增内容', () => {
  const rows = project(sample, now);
  const first = compareRows(rows, null);
  assert.equal(first.added.size, 0);
  const changed = { ...rows[0], limit: '限兑 5 次', costs: [{ ...rows[0].costs[0], count: 999 }] };
  const reduced = compareRows([rows[3], changed], first.snapshot);
  assert.equal(reduced.added.size, 0);
  const mixed = compareRows([rows[1]], reduced.snapshot);
  assert.equal(mixed.added.size, 1);
  assert.equal(mixed.marked.size, 1);
  const again = compareRows([rows[1]], mixed.snapshot);
  assert.equal(again.added.size, 0);
  assert.equal(again.marked.size, 1);
  assert.equal(compareRows([], again.snapshot).marked.size, 0);
  const pool = rows[3];
  assert.equal(compareRows([{ ...pool, items: [] }], first.snapshot).added.size, 0);
  assert.equal(compareRows([{ ...pool, items: pool.items.slice(1) }], first.snapshot).added.size, 0);
  assert.equal(compareRows([{ ...pool, items: [...pool.items, { name: '刘协' }] }], first.snapshot).added.size, 1);
  assert.equal(compareRows(rows, { keys: [], unread: [] }).added.size, rows.length);
});

test('上线读取和弹窗共用请求，切换账号或停用会取消旧请求，失败不写基准', async t => {
  const scope = new ResourceScope(), document = new EventTarget(), signals = new Set();
  t.after(() => scope.dispose());
  let id = '', calls = 0, failed = false;
  const watcher = watchStars({
    scope, document, window: globalThis, native: { account: () => ({ id }) },
    ui: { registerCompactSummary: () => () => {} },
    storage: { set() { assert.fail('不能写入未完成的核对结果'); } },
    notify() { assert.fail('不能为失败或过期请求提示新增'); },
    game: {
      loadConfigData: async name => sample[name] || {},
      readOlNews(path, { signal }) {
        calls++;
        signals.add(signal);
        return new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('已取消'))));
      },
    },
  }, () => {});
  assert.equal(calls, 0);
  id = '41';
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(calls, 4);
  const close = watcher.open(state => { if (state.failure) failed = true; });
  assert.equal(calls, 4);
  watcher.refresh();
  assert.equal(calls, 4);
  close();
  id = '42';
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(calls, 8);
  assert.equal([...signals][0].aborted, true);
  scope.dispose();
  await new Promise(resolve => setImmediate(resolve));
  assert.ok([...signals].every(s => s.aborted));
  assert.equal(failed, false);
});
