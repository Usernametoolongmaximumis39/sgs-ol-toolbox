import assert from 'node:assert/strict';
import test from 'node:test';
import { compareRows, watchStars } from '../src/plugins/stargazing/watch.js';
import { catalogueSnapshot, compareCatalogue } from '../src/plugins/stargazing/catalogue.js';
import { watchCatalogue, catalogueSummary } from '../src/plugins/stargazing/catalogue-watch.js';
import { collection } from '../src/plugins/stargazing/collection.js';
import { ResourceScope } from '../src/core/resources.js';
import { announced, article, indexNotice, listing } from '../src/plugins/stargazing/notices.js';
import { project, schedule, findEntries as select } from '../src/plugins/stargazing/report.js';
import { findEntries, normalizeReport } from './fixtures/stargazing-legacy.js';
import { createGameAssetDownloads, mobileSkinRequest, toolboxDownloadRequest } from '../src/core/mobile-skin-download.js';
import { STARGAZING_REPORT } from '../src/shared/stargazing-source.js';

const catalogue = (characters, skills, skins = [{ skinID: 101, name: '仁君降世*刘备' }]) => catalogueSnapshot(
  { GameCharacters: { character: characters } }, { root: { manu: { item: skins } } }, { GameSpells: { spell: skills } });
const liu = { a: 1, b: '刘备', j: 31, k: 32 };
const spells = [{ a: 31, c: '仁德', o: '摸一张牌。', b: '2,3' }, { a: 32, c: '激将', o: '旧描述' }];

test('图鉴首份快照静默，按编号识别新将和新皮肤，未开放、重名和重复道具不混淆', () => {
  const first = catalogue([liu], spells);
  assert.deepEqual(compareCatalogue(null, first), []);
  const second = catalogue([liu, { id: 2, name: '刘备', SpecifyName: '谋', spellId1: 33, spellId6: 34 }],
    [...spells, { id: 33, name: '新技', desc: '效果' }],
    [{ skinID: 101, name: '改名' }, { skinID: 102, name: '同名', baseID: 2 }, { skinID: '102', name: '同名', baseID: 3 }]);
  const rows = compareCatalogue(first, second);
  assert.deepEqual(rows.map(r => [r.kind, r.name]), [['新武将', '谋刘备'], ['新皮肤', '同名']]);
  assert.match(rows[0].changes[0].after, /新技 #33\n效果/);
  assert.match(rows[0].changes[1].after, /#34/);
  assert.equal(catalogueSummary(rows), '新武将 1 · 新皮肤 1');
  assert.deepEqual(compareCatalogue(structuredClone(second), second), []);
  assert.deepEqual(compareCatalogue(second, first), []);
});

test('图鉴比较武将实际挂载的技能，忽略换序、样式、语音、未挂载技能和商店日期', () => {
  const first = catalogue([liu], spells);
  const second = catalogue([{ ...liu, j: 32, k: '31', l: 31 }], [
    { ...spells[0], o: '  <font color="red">摸一张牌。</font>', b: '3,2', v: '提示' },
    spells[1], { a: 56, c: '其他技能' },
  ], [{ skinID: 101, name: '仁君降世*刘备', SellTime: '20261218T150000' }]);
  assert.deepEqual(compareCatalogue(first, second), []);
  const third = catalogue([{ ...liu, j: 33 }], [...spells, { a: 33, c: '仁德', o: '摸两张牌。' }]);
  const [row] = compareCatalogue(second, third);
  assert.equal(row.kind, '技能变更');
  assert.deepEqual(row.changes.map(c => c.label), ['移除技能', '新增技能']);
  assert.match(row.changes[0].before, /仁德 #31/);
  assert.match(row.changes[1].after, /仁德 #33/);
});

test('图鉴保留旧文和新文，衍生循环终止，共用技能按受影响的武将计数', () => {
  const generals = [liu, { a: 3, b: '关羽', j: 32 }];
  const prev = catalogue(generals, [spells[0], { ...spells[1], m: '35' }, { a: 35, c: '衍生', m: 32 }]);
  const next = catalogue(generals, [{ ...spells[0], c: '新名称', b: '4', aa: '国战效果' },
    { ...spells[1], m: '35', o: '新描述' }, { a: 35, c: '衍生', m: 32, o: '追加效果' }]);
  const rows = compareCatalogue(prev, next);
  assert.equal(catalogueSummary(rows), '技能变更 2');
  assert.deepEqual(rows[0].changes.map(c => c.label), ['技能名 #31', '新名称 #31 · 类型编号', '新名称 #31 · 国战', '激将 #32', '衍生 #35']);
  assert.deepEqual(rows[1].changes[0], { label: '激将 #32', before: '旧描述', after: '新描述' });
});

test('图鉴未就绪或已挂载技能缺失时拒绝推进，允许首次见到只配置了编号的技能', () => {
  assert.throws(() => catalogue([], spells), /武将/);
  assert.throws(() => catalogue([liu], spells, []), /皮肤/);
  assert.throws(() => catalogue([liu], []), /技能/);
  assert.throws(() => catalogue([{ ...liu, k: '未知' }], spells), /编号/);
  const full = catalogue([liu], spells), partial = catalogue([liu], [spells[0]]);
  assert.throws(() => compareCatalogue(full, partial), /缺少已收录的技能 #32/);
  assert.equal(compareCatalogue(partial, full)[0].changes[0].label, '补充技能资料');
});

test('图鉴核对共用请求，切号、停用后取消旧读取且不提交', async () => {
  const scope = new ResourceScope(), calls = [], saved = [];
  let id = '1';
  const watcher = watchCatalogue({
    native: { account: () => ({ id }) }, scope, document: {}, storage: { prefix: 'test:' },
    window: { get indexedDB() { saved.push(1); } },
    game: { loadConfigData(name, { signal }) {
      calls.push({ name, signal });
      return new Promise(resolve => signal.addEventListener('abort', () => resolve({})));
    } },
  }, 300000, count => assert.equal(count, 0));
  watcher.tick('1');
  const close = watcher.open(() => {});
  await watcher.refresh();
  assert.equal(calls.length, 3);
  close();
  id = '2';
  watcher.tick('2');
  assert.equal(calls.length, 6);
  assert.ok(calls[0].signal.aborted && !calls[3].signal.aborted);
  scope.dispose();
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(calls.every(c => c.signal.aborted));
  assert.deepEqual(saved, []);
});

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

test('独立皮肤排期和仅有道具的皮肤不会进入观星活动、搜索、未读或提醒', () => {
  const data = structuredClone(sample);
  const initial = project(data, now);
  const baseline = compareRows(initial).snapshot;
  data.cha_gs_dbs_fs_skininfo = { root: { manu: { item: [
    { name: '雾隐狸颜*清河公主', skinID: 49805, baseID: 6197509, SellTime: '20261218T150000;20301231T235959' },
  ] } } };
  data.sys_gs_dbs_fs_goodsbaseinfo.root.goodslist.goods.push(
    { a: 6200009, b: '力撼天地*神典韦', TypeID: 36, PicID: 22901, usedeffect: '22901', period: 315360000, PropPosID: 4 },
    { a: 7074701, b: '力撼天地*神典韦', TypeID: 124, usedeffect: '22901' });
  const rows = project(data, now);
  assert.deepEqual(rows, initial);
  assert.equal(compareRows(rows, baseline).added.size, 0);
  assert.deepEqual(select(rows, '', '神典韦'), []);
  assert.deepEqual(select(rows, '', '清河公主'), []);
});

test('观星以收藏配置识别同期上新，返场、缺日期、同名水晶及未读提醒各自独立', () => {
  const data = structuredClone(sample);
  data.sys_gs_dbs_fs_goodsbaseinfo.root.goodslist.goods.push(
    { a: 6, b: '族陆昙', TypeID: 25, PicID: 762 },
    { a: 7, b: '武动乾坤*界甘宁', TypeID: 124, usedeffect: 30504 });
  data.ff_exchange_new.root.Common[0].goods[0].Id2 = '2;6;7';
  const previous = compareRows(project(data, now)).snapshot;
  data.character = { GameCharacters: { character: [{ a: 762, q: '20261218T180000' }] } };
  const skin = { skinID: 30504, SellTime: '20191115T100000;20301231T235959', UpdateTime: '2;20261219T150000;0' };
  data.cha_gs_dbs_fs_skininfo = { root: { manu: { item: [skin] } } };
  const rows = project(data, now);
  assert.deepEqual(rows[0].items.map(i => i.launch), [undefined, Date.parse('2026-12-18T18:00:00+08:00'), Date.parse('2026-12-19T15:00:00+08:00')]);
  assert.equal(compareRows(rows, previous).added.size, 0);
  skin.SellTime = '20261219T100000;20301231T235959';
  skin.UpdateTime = '2;20260230T100000;0';
  data.character.GameCharacters.character[0].q = '1';
  assert.deepEqual(project(data, now)[0].items.map(i => !!i.launch), [true, false, false]);
});

test('观星仅按当前账号核对武将、皮肤、水晶和表情，未完成或异常读取保留待确认', () => {
  let id = '1';
  const managers = {
    GameGeneralManager: { HasGeneral: n => n === 762 && id === '1', SelfGeneralDict: { count: 1 } },
    GameGoodsManager: { selfBagFinished: true, GetGoodsNumByBaseID: n => n === 7 ? 0 : 1 },
    GeneralSkinManager: { GetSkinListBySkinID: n => n === 30504 ? [{ Count: 1 }] : [] },
  };
  const native = { account: () => ({ id }), manager: name => managers[name] };
  const hero = { kind: '武将', hero: 76200, launch: now }, skin = { kind: '皮肤', hero: 30504 };
  const crystal = { kind: '动态水晶', hero: 30504, id: 7 };
  const labels = collection(native);
  assert.deepEqual(labels(hero), ['上新', '已拥有']);
  assert.deepEqual(labels(skin), ['已拥有']);
  assert.deepEqual(labels({ kind: '皮肤', hero: 30505 }), ['未拥有']);
  assert.deepEqual(labels(crystal), ['未拥有']);
  assert.deepEqual(labels({ kind: '表情', id: 9 }), ['已拥有']);
  assert.deepEqual(labels({ id: 10 }), []);
  id = '2';
  assert.deepEqual(collection(native)(hero), ['上新', '未拥有']);
  managers.GameGeneralManager.SelfGeneralDict.count = 0;
  assert.deepEqual(collection(native)(hero), ['上新', '待确认']);
  for (const result of [null, [{}], [{ Count: -1 }], [{ Count: null }]]) {
    managers.GeneralSkinManager.GetSkinListBySkinID = () => result;
    assert.deepEqual(collection(native)(skin), ['待确认']);
  }
  managers.GeneralSkinManager.GetSkinListBySkinID = () => { throw Error(); };
  assert.deepEqual(collection(native)(skin), ['待确认']);
  managers.GameGoodsManager.selfBagFinished = false;
  assert.deepEqual(collection(native)(crystal), ['待确认']);
  id = '';
  assert.deepEqual(collection(native)(hero), ['上新', '待确认']);
});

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

test('绘卷按方案累计层数，商店不因跨期同名或其他活动同奖而漏项', () => {
  const rows = project({ ...sample, ff_chess: { root: {
    NewChess: [{ PlanId2: '4', MaxFloors: 10 }, { PlanId2: 4, MaxFloors: '15' }],
    Common: [4, 6].map(PlanID2 => ({ PlanID2, name: '绘卷' + PlanID2, duration2: duration, itemid: '100016,1' })),
  } } }, now);
  const scrolls = rows.filter(r => r.group === '琳琅绘卷');
  assert.match(scrolls.find(r => r.name === '绘卷4').limit, /×12$/);
  assert.equal(scrolls.find(r => r.name === '绘卷6').limit, '保底未知');
  const shop = { ...scrolls[0], category: '兑换', group: '祈福商店', name: '祢衡', items: [{ name: '祢衡' }] };
  assert.equal(announced(shop, [notice('12.14-12.25 祈福商店', '祢衡')], now), false);
  assert.equal(announced(shop, [notice('12月19日登录奖励', '祢衡')], now), false);
  assert.equal(announced(shop, [notice('12月19日祈福商店')], now), true);
});

test('本期奖品按龙珠主奖、当前掉落组与寻宝阁原生奖池取名，旧宣传图不串期', async () => {
  const { readSchedule } = await import('../src/plugins/stargazing/report.js');
  const data = structuredClone(sample);
  const goods = data.sys_gs_dbs_fs_goodsbaseinfo.root.goodslist.goods;
  goods.push({ a: 9071801, b: '谋鲁肃', TypeID: 25, PicID: 718 },
    { a: 9075301, b: '界张松', TypeID: 25, PicID: 753 });
  data.ff_tiangong = { root: {
    Common: [{ Id: 534, Duration2: duration, Name: '冬至龙珠', Itemid: '21362701,1', bigrewards: 718, Page: 59 }],
    Drop: [{ Id: 59, ItemId: 9075301 }, { Id: 80, ItemId: 2 }, { Id: 80, ItemId: 9071801 }],
  } };
  const ad = { duration, name: '寻宝阁', pic: 'web_xunbaoge20261219' };
  data.sys_h5_task.TaskAll.Lobbyad = [ad];
  const preview = project(data, now).find(r => r.group === '寻宝阁');
  assert.deepEqual(preview.items.map(x => x.name), ['界张松']);
  assert.equal(preview.contents.length, 8);
  assert.equal(preview.token.id, 21337401);
  assert.equal(project(data, now).find(r => r.group === '祈愿台').token.id, 21362701);
  assert.deepEqual(select([preview], '', '9020101'), []);
  assert.equal(preview.reference, true);
  data.ff_tiangong.root.Common[0].gailvURL = 'https://www.sanguosha.com/publicity/detail2/20261215_7661_0415.html';
  data.ff_tiangong.root.Drop.push({ Id: 80, ItemId: 9075301 });
  assert.equal(select(project(data, now), '活动', '冬至 界张松').length, 1);
  data.ff_tiangong.root.Drop.pop();
  assert.equal(announced(preview, [notice('12.5-12.31 寻宝阁')], now), false);
  assert.equal(announced(preview, [notice('12月19日寻宝阁')], now), true);
  ad.pic = 'web_xunbaoge_other';
  assert.equal(project(data, now).find(r => r.group === '寻宝阁').items.length, 0);
  const _events = {
    decodeClientSecretMutiInfoRep: { caller: { GetNowAwardDropInfo: id => id === 534 && { DropGroupId: 80 } } },
    decodeClientXunBaoGeConfigResp: [{ caller: { GetActIds: () => [1],
      GetActCfgById: () => ({ duration3: duration, dropDatas: [{ itemid: 2 }, { itemid: 1, count: 5 }, { itemid: 1, count: 8 }] }) } }],
  };
  const original = Date.now;
  try {
    Date.now = () => Date.parse('2026-12-20T00:00:00+08:00');
    const report = await readSchedule({ getServerProxy: () => ({ _events }), loadConfigData: name => data[name] || {} }, new AbortController().signal);
    assert.equal(report.rows.some(r => ['寻宝阁','祈愿台'].includes(r.group)), false);
    assert.deepEqual(report.prizes.map(r => r.items.map(x => x.name)), [['谋鲁肃','武动乾坤*界甘宁'], ['武动乾坤*界甘宁']]);
    assert.ok(report.prizes.every(r => !r.limit));
    assert.deepEqual(report.prizes[1].contents.map(x => x.count), [5, 8]);
    assert.ok(!report.prizes[1].reference);
  } finally { Date.now = original; }
});

test('分区参考活动公告顺序，奖池和商店在常规上架之前', async () => {
  const { sectionPriority } = await import('../src/plugins/stargazing/report.js');
  const order = ['祈福商店', '奇珍商店', '寻宝阁', '琳琅绘卷', '祈愿台', '玉玺兑换', '限时上架', '商城表情'];
  const priority = group => sectionPriority({ group, category: '商城' });
  assert.deepEqual([...order].reverse().sort((a, b) => priority(a) - priority(b)), order);
});

test('武将任务按同期入口聚合，任务表乱序、筛选掉升阶任务也不拆组', async () => {
  const { compareSections } = await import('../src/plugins/stargazing/report.js');
  const data = structuredClone(sample);
  const [TimeStart, TimeEnd] = duration.split(',');
  data.sys_h5_task.TaskAll.TaskNode = [
    ['活跃福利', '4'], ['甲将', '2;1'], ['其他任务', '3'], ['乙将', '6;5'],
  ].map(([name, quest_id]) => ({ name, quest_id, duration }));
  data.sys_h5_quest = { root: { Task: [
    [5, '完成对局'], [3, '其他'], [1, '完成对局'], [4, '登录'],
    [2, '【甲将】升五阶'], [6, '获胜', '使用武将【乙将】获胜'],
  ].map(([Id, Name, Desc]) => ({ Id, Name, Desc, TimeStart, TimeEnd })) } };
  const tasks = project(data, now).filter(r => r.category === '任务');
  assert.deepEqual(tasks.filter(r => r.name !== '获胜' && !r.name.includes('升五阶')).sort(compareSections)
    .map(r => r.group), ['活跃福利', '甲将', '乙将', '其他任务']);
  assert.equal(tasks.find(r => r.group === '甲将' && r.name === '完成对局').questOrder, 1);
  assert.ok(compareSections(tasks[0], { ...tasks[0], start: tasks[0].start + 1000, sectionOrder: 0 }) < 0);
});

test('跨期将池及军典不误伤玉玺和官阶任务，同日无关公告也不命中', () => {
  const start = schedule(duration, now).start;
  const exchange = { start, category: '兑换', group: '玉玺兑换', event: '玉玺兑换',
    name: '清河公主', items: [{ name: '清河公主' }], costs: [{ name: '传世玉玺' }] };
  const task = { start, category: '任务', group: '擎天柱石', name: '左护军', items: [{ name: '招募令' }] };
  for (const date of ['12.1-12.31', '12.19-12.25']) {
    assert.equal(announced(exchange, [notice(date + '排位赛将池', '清河公主')], now), false);
    assert.equal(announced(task, [notice(date + '军典', '左护军领取招募令')], now), false);
  }
  assert.equal(announced(exchange, [notice('12月19日玉玺兑换')], now), true);
  assert.equal(announced(exchange, [notice('12月19日活动公告', '排位将池包含清河公主')], now), false);
  assert.equal(announced(task, [notice('12月19日擎天柱石', '左护军领取奖励')], now), true);
});

test('礼包按确定返还数量展开，保留旧两列格式，排除随机掉落和无效数量', () => {
  const data = structuredClone(sample);
  const gift = data.sys_gs_dbs_fs_goodsbaseinfo.root.goodslist.goods[2];
  const contents = raw => {
    gift.returngoods = raw;
    return project(data, now).find(x => x.name === gift.b).contents.map(x => [x.id, x.count]);
  };
  assert.deepEqual(contents('1;1,2,10000;2,3,10000;3,0,10000;4,1,5000;'), [[1,2],[2,3]]);
  assert.deepEqual(contents('1,2;2,3'), [[1,2],[2,3]]);
  assert.deepEqual(contents('2;1,2,10000'), []);
});

test('夺宝分开处理同名不同编号，合并同编号四角与兑换，不展示日常掉落', () => {
  const data = structuredClone(sample);
  data.sys_gs_dbs_fs_goodsbaseinfo.root.goodslist.goods.push(
    { a: 30, b: '同名皮肤' }, { a: 31, b: '同名皮肤', fragment: 70 },
    { a: 32, b: '动态包', fragment: 180 }, { a: 33, b: '手气卡' });
  const [BeginTime, EndTime] = duration.split(',');
  data.sys_h5_dbs_clientserverpub = { client: { DuoBao: [{ item: { BeginTime, EndTime, DropId: -8, ExchangeId: 9 } }] } };
  data.sys_server_item_drops_templete_config = { AllDrop: { DropTemplete: { DropGroup: {
    DropItem: [[8,30],[8,32],[8,33],[8,30],[9,31],[9,32],[10,1]].map(([a,d]) => ({a,d})),
  } } } };
  const rows = project(data, now).filter(x => x.group === '夺宝行动');
  assert.deepEqual(rows.map(x => [x.items[0].id, !!x.route, x.costs[0]?.count]), [[30,true,undefined],[32,true,180],[31,false,70]]);
  assert.equal(select(rows, '', '四角 180').length, 1);
  assert.equal(announced(rows[1], [notice('12月19日夺宝行动')], now), true);
  assert.equal(announced(rows[1], [notice('12月19日其他活动', '动态包')], now), false);
});

test('占星秘宝只剩一档也展示，宝箱区分可选奖励和关联奖励', () => {
  const data = structuredClone(sample);
  data.ff_dbs_lottery_new = { root: { ShopGoods: { timeRange: '1;' + duration, Id: 2, counts: 2, exchangecount: 150 } } };
  data.sys_treasure_chest = { root: { Common: { duration, itemid: 3, name: '测试宝箱',
    rewards: [{ counts: 20, rewardstype: 2, goodsid2: '1,3', goodsid1: '2,1;3,10' }] } } };
  const rows = project(data, now);
  assert.equal(select(rows, '兑换', '占星秘宝 星石币 150')[0].items[0].count, 2);
  const chest = rows.find(r => r.group === '测试宝箱');
  assert.equal(chest.choice, true);
  assert.deepEqual(chest.items.map(x=>x.id), [2,1]);
  assert.match(chest.detail, /关联奖励：锦盒玉筹 ×10/);
  assert.equal(project(data, chest.start).some(r => ['测试宝箱','占星秘宝'].includes(r.group)), false);
});

test('跨源对照按数量和重复次数匹配，单列误过滤、无档期与礼包差异', async () => {
  const { compare } = await import('../tools/stargazing-compare.mjs');
  const rows = project(sample, now);
  const offer = { 时间: '12月19日', 奖励: '武动乾坤*界甘宁', 说明: '消耗·藏珍币*1000,限1次' };
  const report = { sections: [
    { title: '兑换', rows: [{ ...offer, 说明: '消耗·藏珍币*10000' }, offer, offer] },
    { title: '限购礼包', rows: [{ 名称: '锦盒玉筹', 时间: '12月19日', 价格: '200元宝', 说明: '甲;乙' }, { 名称: '占位' }] },
  ] };
  const result = compare(report, rows, [notice('12月19日锦盒藏珍')], now);
  assert.deepEqual(result.missing.map(x => x.说明), ['消耗·藏珍币*10000', offer.说明]);
  assert.equal(result.filtered.length, 2);
  assert.equal(result.undated.length, 1);
  assert.equal(result.bundles.length, 1);
});
