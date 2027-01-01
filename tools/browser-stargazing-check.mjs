import assert from 'node:assert/strict';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { bundleCore } from './distribution-build.mjs';
import { bundlePlugin, makePluginPackage } from './plugin-packages.mjs';
import { tables } from '../src/plugins/stargazing/report.js';

const root = resolve(import.meta.dirname, '..');
const output = resolve(root, 'test-results/stargazing', process.argv.includes('--official') ? '' : 'fixture');
const packages = await Promise.all(['stargazing'].map(async id => makePluginPackage(await bundlePlugin(id, { root }))));
const { code } = await bundleCore({ root, edition: 'dev', packages });
const replay = process.argv.includes('--official');
const dir = resolve(output, 'official');
const fixture = Object.fromEntries(Object.keys(tables).map(k => [k, {}]));
const start = '20261219T000000,20261231T235959';
fixture.sys_h5_task = { TaskAll: { TaskNode: [
  { type: 1, duration: start, name: '锦盒藏珍' },
  { type: 1, duration: start, name: '兑换商店', quest_id: '10' },
] } };
fixture.sys_gs_dbs_fs_goodsbaseinfo = { root: { goodslist: { goods: [
  { ID: 10, name: '藏珍币', PicID: 213610 },
  { ID: 11, name: '武动乾坤*界甘宁', TypeID: 36, PicID: 30504 },
  { ID: 12, name: '已公告商品', SellTime: '2;20261218T000000;20261220T000000' },
  { ID: 13, name: '已经开始', SellTime: '2;20261216T145959;20261218T000000' },
  { ID: 14, name: '商城上架超长标题和说明可完整查看的周年特惠礼包', SellTime: '2;20261219T000200;20261231T235959' },
] } } };
fixture.ff_exchange_new = { root: { Common: [{ duration: start, id: 10, name: '锦盒藏珍', itemid: 10,
  goods: Array.from({ length: 38 }, (_, i) => ({ Id2: '11', counts: '1', exchangecount1: 1000 + i, limitcounts: 1 })) }] } };
const entry = (id, date) => '<a href="/news/' + id + '"><span class="list-text">活动</span></a>' +
  '<script>{"@type":"NewsArticle","url":"https://www.sanguosha.com/news/' + id + '","datePublished":"' + date + '"}</script>';
const list = entry('20261215_0000_0000', '2026-12-15 10:00:00') + entry('20261101_0000_0000', '2026-11-01 00:00:00');
const html = '<h3 class="detail-title">12月18日活动</h3><p class="detail-date">2026-12-15 10:00:00</p><div class="detai-content">已公告商品</div>';
const data = replay ? JSON.parse(await readFile(resolve(dir, 'data.json'), 'utf8')) : fixture;
const pages = {};
if (replay) {
  const { readdir } = await import('node:fs/promises');
  for (const name of await readdir(dir)) if (name.endsWith('.html')) {
    const key = name.slice(0, -5).replace(/^news-(\d)$/, '?page=$1').replace(/^news-/, '/').replace(/^news$/, '').replace(/^(\d)/, '/$1');
    pages[key] = await readFile(resolve(dir, name), 'utf8');
  }
}
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  await mkdir(output, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 850 }, hasTouch: true });
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  // Synthetic accounts belong on the offline dev host. Keep the isolated
  // userscript bridge and the official announcement / artwork URLs intact.
  const gamePage = 'http://127.0.0.1:17321/dev/stargazing.html';
  const images = [];
  let collectionDemo = false;
  await page.route('**/*', async route => {
    const url = route.request().url();
    if (url === gamePage) return route.fulfill({ contentType: 'text/html', body: '<!doctype html><body style="background:#393127"></body>' });
    if (url.startsWith('https://web.sanguosha.com/220/h5_2/res/runtime/pc/')) {
      images.push(url);
      if (replay || collectionDemo) {
        const file = resolve(root, 'test-results/stargazing/official', url.split('h5_2/')[1].replaceAll('/', '_'));
        const bytes = await readFile(file).catch(() => null);
        if (bytes) return route.fulfill({ body: bytes, contentType: 'image/png' });
      }
    }
    return route.abort();
  });
  await page.goto(gamePage);
  await page.clock.setFixedTime(new Date('2026-12-16T15:00:00+08:00'));
  await page.evaluate(configs => { window.Laya = { stage: {} }; window.CtrUtil = { AllDatas: configs }; }, data);
  const cdp = await page.context().newCDPSession(page);
  const { frameTree } = await cdp.send('Page.getFrameTree');
  const { executionContextId } = await cdp.send('Page.createIsolatedWorld', { frameId: frameTree.frame.id, worldName: 'sgs-stargazing-check' });
  async function isolate(expression) {
    const value = await cdp.send('Runtime.evaluate', { expression, contextId: executionContextId, returnByValue: true });
    assert.equal(value.exceptionDetails, undefined);
    return value.result.value;
  }
  await isolate(`
    globalThis.pages = ${JSON.stringify(pages)};
    globalThis.calls = [];
    globalThis.responseMode = 'success';
    globalThis.GM_xmlhttpRequest = options => {
      const call = { url: options.url, method: options.method, anonymous: options.anonymous, redirect: options.redirect, range: options.headers?.Range, aborted: false };
      calls.push(call);
      const timer = setTimeout(() => {
        if (responseMode === 'error') return options.onerror();
        const path = options.url.slice('https://www.sanguosha.com/news'.length);
        const body = ${replay} ? pages[path] : path.includes('_') ? ${JSON.stringify(html)} : ${JSON.stringify(list)};
        const updated = responseMode === 'published' && path.includes('_')
          ? body.replace('已公告商品', '已公告商品<h2>12月19日活动公告</h2>12月19日锦盒藏珍和商城上架超长标题和说明可完整查看的周年特惠礼包')
          : body;
        const bytes = new TextEncoder().encode(updated);
        options.onload({ status: 200, finalUrl: options.url, response: bytes.buffer });
      }, responseMode === 'slow' ? 1500 : 20);
      return { abort() { call.aborted = true; clearTimeout(timer); options.onabort(); } };
    };
    ${code}
  `);
  await page.waitForFunction(() => window[Symbol.for('sgs.ol.toolbox.core')]?.manager?.list().some(plugin => plugin.id === 'stargazing' && plugin.active));
  await page.getByRole('tab', { name: '工具' }).click();
  const trigger = page.getByRole('button', { name: '打开观星' });
  assert.equal(await isolate('calls.length'), 0, 'install and tools panel do not make requests');
  assert.equal(await page.getByRole('button', { name: '皮肤前瞻', exact: true }).count(), 0);
  await page.screenshot({ path: resolve(output, 'tools.png') });
  await trigger.press('Enter');
  const dialog = page.getByRole('dialog', { name: '自助观星' });
  const search = dialog.getByRole('searchbox');
  const category = dialog.getByRole('combobox', { name: '选择栏目' });
  const refresh = dialog.getByRole('button', { name: '刷新观星报告' });
  assert.equal(await dialog.getByRole('link', { name: '官网公告' }).getAttribute('href'), 'https://www.sanguosha.com/news');
  const ready = () => dialog.getByRole('status').filter({ hasText: '已核对' }).waitFor();
  await ready();
  const cards = dialog.locator('.entry');
  assert.doesNotMatch(await category.textContent(), /皮肤前瞻|即将上线|暂无排期/);
  const filter = name => dialog.getByRole('group', { name: '按上新和拥有状态筛选' }).getByRole('button', { name, exact: true });
  assert.equal(await cards.count(), replay ? 37 : 39);
  const jump = dialog.getByRole('combobox', { name: '跳转到分区' });
  await jump.selectOption({ index: 2 });
  assert.equal(await dialog.locator('section').nth(1).locator('.entry').first().evaluate(b => b.matches(':focus')), true);
  await jump.selectOption({ index: 1 });
  assert.doesNotMatch(await dialog.innerText(), /已公告商品|已经开始/);
  await search.fill('甘宁 藏珍币 1000');
  assert.equal(await cards.count(), replay ? 2 : 1); // 同名的皮肤和动态水晶分两档
  await cards.first().press('Enter');
  const preview = dialog.locator('.preview');
  await preview.waitFor();
  assert.match(await preview.innerText(), /藏珍币 ×1000/);
  if (replay) {
    await preview.locator('img').evaluate(img => img.decode());
    await page.screenshot({ path: resolve(output, 'detail.png') });
  } else await preview.locator('.missing').waitFor();
  await page.keyboard.press('Escape');
  await preview.waitFor({ state: 'hidden' });
  await category.selectOption('商城');
  assert.equal(await dialog.getByText('没有符合关键词的条目').count(), 1);
  await search.fill('');
  assert.ok(await cards.count() > 0);
  await isolate("responseMode = 'error'");
  await refresh.click();
  await dialog.getByRole('alert').waitFor();
  assert.match(await dialog.getByRole('status').innerText(), /核对未完成/);
  assert.equal(await cards.count(), 0);
  await isolate("responseMode = 'success'");
  await refresh.click();
  await ready();
  assert.equal(await category.inputValue(), '商城');
  await page.evaluate(() => window[Symbol.for('sgs.ol.toolbox.core')].shell.render());
  assert.equal(await category.inputValue(), '商城', 'the open dialog survives a sidebar redraw');
  await category.selectOption('');
  await cards.first().waitFor();
  if (replay) await cards.first().locator(':scope > .thumb img').evaluate(img => img.decode());
  const layouts = [];
  for (const [name, width, height, hudWidth, size, theme] of [
    ['desktop-dark', 1280, 850, 280, 0, 'core.black-gold'],
    ['desktop-light', 1280, 850, 420, 2, 'themes.ricepaper'],
    ['ipad-portrait', 768, 1024, 248, -2, 'themes.ricepaper'],
    ['ipad-landscape', 1024, 768, 280, 2, 'core.black-gold'],
    ['ipad-split', 375, 540, 280, -1, 'core.black-gold'],
    ['narrow-low', 300, 310, 248, 2, 'core.black-gold'],
  ]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(({ hudWidth, size, theme }) => {
      const core = window[Symbol.for('sgs.ol.toolbox.core')];
      core.themes.select(theme);
      const host = document.querySelector('[data-sgs-toolbox="core"]');
      host.style.width = hudWidth + 'px';
      host.style.setProperty('--sgs-font-offset', size + 'px');
    }, { hudWidth, size, theme });
    const layout = await dialog.evaluate(element => {
      const rect = element.getBoundingClientRect();
      const content = element.querySelector('.content');
      const footer = element.querySelector('footer');
      const hud = element.getRootNode().host.getRootNode().host;
      const header = element.querySelector('header');
      const options = [...header.querySelectorAll('.collection button')];
      return {
        headerFits: header.scrollHeight <= header.clientHeight + 1 && header.scrollWidth <= header.clientWidth + 1,
        buttonsFit: options.length === 4 && options.every(b => b.clientHeight >= 26 && b.scrollWidth <= b.clientWidth + 1
          && b.offsetTop === options[0].offsetTop && parseFloat(getComputedStyle(b).lineHeight) * 2 > b.clientHeight),
        x: rect.x, y: rect.y, right: rect.right, bottom: rect.bottom,
        contentHeight: content.clientHeight, contentWidth: content.clientWidth, scrollWidth: content.scrollWidth,
        footerBottom: footer.getBoundingClientRect().bottom, font: getComputedStyle(element).fontSize,
        bg: getComputedStyle(element).backgroundColor, scrolls: content.scrollHeight > content.clientHeight,
        hudWidth: hud.clientWidth, innerWidth: hud.shadowRoot.querySelector('.shell').clientWidth,
      };
    });
    assert.ok(layout.x >= 0 && layout.y >= 0 && layout.right <= width && layout.bottom <= height, name);
    assert.ok(layout.contentHeight > 40 && layout.scrolls && layout.scrollWidth <= layout.contentWidth, name);
    assert.ok(layout.headerFits && layout.buttonsFit, JSON.stringify({ name, ...layout }));
    assert.ok(layout.footerBottom <= layout.bottom && layout.bottom - layout.footerBottom <= 2, name);
    assert.equal(layout.font, `${(width >= 900 ? 15 : 13) + size}px`, name);
    assert.ok(Math.abs(layout.hudWidth - hudWidth) <= 2 && layout.innerWidth <= hudWidth, name);
    layouts.push({ name, ...layout });
    await page.screenshot({ path: resolve(output, name + '.png') });
  }
  assert.notEqual(layouts[0].bg, layouts[1].bg, 'open dialog follows live theme changes');
  if (!replay) {
    await isolate("responseMode = 'published'");
    await refresh.click();
    await ready();
    assert.equal(await cards.count(), 0, 'newly announced items disappear even before opening');
    await dialog.getByText(/暂无尚未开场/).waitFor();
  } else {
    await page.setViewportSize({ width: 1280, height: 850 });
    await dialog.locator('.content').evaluate(el => { el.scrollTop = el.scrollHeight; });
    await page.screenshot({ path: resolve(output, 'more.png') });
  }
  await isolate("responseMode = 'slow'");
  await refresh.click();
  await page.keyboard.press('Escape');
  assert.equal(await dialog.count(), 0);
  assert.equal(await trigger.evaluate(button => button.getRootNode().activeElement === button), true);
  await page.waitForTimeout(50);
  assert.equal(await isolate('calls.at(-1).aborted'), true, 'Escape cancels the request');
  if (!replay) {
    await page.setViewportSize({ width: 1000, height: 740 });
    await isolate("responseMode = 'success'");
    const login = async id => page.evaluate(id => {
      window.__SGS_TOOLBOX_DEMO__ = { self: id ? { ClientId: id, NickName: '观星' + id } : null };
      document.dispatchEvent(new Event('visibilitychange'));
    }, id);
    const baseline = (id, size, unread) => page.waitForFunction(({ id, size, unread }) => {
      const v = JSON.parse(localStorage.getItem('sgstoolbox:stargazing:account:' + id + ':stars-v1'));
      return v?.keys.length === size && v.unread.length === unread;
    }, { id, size, unread });
    const toast = page.locator('.toast').filter({ hasText: '观星新增' });
    await login(43);
    await baseline(43, 39, 0);
    await login(41);
    await baseline(41, 39, 0);
    assert.equal(await dialog.count(), 0);
    assert.equal(await toast.count(), 0);
    await login(0);
    await page.evaluate(() => window.CtrUtil.AllDatas.ff_exchange_new.root.Common[0].goods.splice(0, 6));
    await login(41);
    await baseline(41, 33, 0);
    assert.equal(await toast.count(), 0, 'deletions do not notify');
    await login(0);
    await page.evaluate(() => {
      const data = window.CtrUtil.AllDatas;
      data.ff_exchange_new.root.Common[0].goods.splice(0, 5);
      data.sys_gs_dbs_fs_goodsbaseinfo.root.goodslist.goods.push({
        ID: 17, name: '锦盒玉筹', PicID: 213609, SellTime: '2;20261219T000100;20261231T235959',
      });
    });
    await page.getByRole('tab', { name: '管理' }).click();
    await login(43);
    await baseline(43, 29, 1);
    await page.getByRole('button', { name: '折叠面板' }).click();
    await page.screenshot({ path: resolve(output, 'reminder.png') });
    const calls = await isolate('calls.length');
    await toast.click();
    await ready();
    const checkReportTheme = async name => {
      await page.screenshot({ path: resolve(output, name + '.png') });
      const colors = await dialog.evaluate(el => {
        const { bg, text } = window[Symbol.for('sgs.ol.toolbox.core')].themes.current.tokens;
        const probe = document.createElement('div');
        probe.style.backgroundColor = bg;
        probe.style.color = text;
        document.body.append(probe);
        const read = node => [getComputedStyle(node).backgroundColor, getComputedStyle(node).color];
        const result = { actual: read(el), expected: read(probe) };
        probe.remove();
        return result;
      });
      assert.deepEqual(colors.actual, colors.expected, name);
    };
    await checkReportTheme('toast-open');
    const originalTheme = await page.evaluate(() => window[Symbol.for('sgs.ol.toolbox.core')].themes.current.id);
    const selectTheme = id => page.evaluate(id => window[Symbol.for('sgs.ol.toolbox.core')].themes.select(id), id);
    await selectTheme(originalTheme === 'core.black-gold' ? 'themes.ricepaper' : 'core.black-gold');
    await checkReportTheme('toast-switched');
    await selectTheme(originalTheme);
    assert.equal(await isolate('calls.length'), calls);
    await baseline(43, 29, 0);
    assert.equal(await toast.count(), 0);
    assert.equal(await page.locator('button.compact-summary-row').count(), 0);
    await dialog.getByRole('button', { name: '关闭自助观星' }).click();
    await page.getByRole('button', { name: '放大面板' }).click();
    await page.getByRole('tab', { name: '工具' }).click();
    await login(41);
    await baseline(41, 29, 1);
    assert.match(await toast.innerText(), /新增 1 条/);
    assert.match(await trigger.innerText(), /新增 1 条/);
    await page.screenshot({ path: resolve(output, 'login.png') });
    await login(42);
    await baseline(42, 29, 0);
    assert.doesNotMatch(await trigger.innerText(), /新增/);
    await login(41);
    await trigger.filter({ hasText: '新增 1 条' }).waitFor();
    assert.equal(await toast.count(), 0, 'same content does not notify again on login');
    const beforeOpen = await isolate('calls.length');
    await page.getByRole('button', { name: '折叠面板' }).click();
    await page.locator('button.compact-summary-row').filter({ hasText: '观星' }).click();
    await ready();
    await checkReportTheme('summary-open');
    assert.equal(await isolate('calls.length'), beforeOpen);
    await baseline(41, 29, 0);
    assert.equal(await dialog.locator('.entry .new').count(), 1);
    await search.fill('锦盒玉筹');
    await cards.first().locator('.missing').waitFor();
    await page.screenshot({ path: resolve(output, 'new.png') });
    collectionDemo = true;
    await search.fill('');
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.evaluate(start => {
      const data = window.CtrUtil.AllDatas;
      window.GameGeneralManager = { HasGeneral: id => id === 73 };
      window.GeneralSkinManager = { GetSkinListBySkinID: id => id === 30504 && window.__SGS_TOOLBOX_DEMO__.self?.ClientId === 41 ? [{ Count: 1 }] : [] };
      window.GameGoodsManager = { selfBagFinished: true, GetGoodsNumByBaseID: () => 0 };
      data.character = { GameCharacters: { character: [{ a: 631, b: '蔡瑁', q: '20261218T180000' }, { a: 73, b: '刘协', q: '1' }] } };
      data.cha_gs_dbs_fs_skininfo = { root: { manu: { item: [{ skinID: 31505, name: '武动乾坤*界许褚', baseID: 20,
        SellTime: '20261219T000000;20301231T235959' }] } } };
      data.sys_gs_dbs_fs_goodsbaseinfo.root.goodslist.goods.push(
        { ID: 18, name: '蔡瑁', TypeID: 25, PicID: 631 }, { ID: 19, name: '刘协', TypeID: 25, PicID: 73 },
        { ID: 20, name: '武动乾坤*界许褚', TypeID: 36, PicID: 31505 },
        { ID: 21, name: '武动乾坤*界张辽', TypeID: 36, PicID: 31405 },
        { ID: 22, name: '武动乾坤*界甘宁', TypeID: 124, usedeffect: 30504 },
        { ID: 23, name: '武将礼包', SellTime: '2;20261219T000200;20261231T235959', returngoods: '18,1;19,1' });
      data.ff_exchange_new.root.Common[0].goods = ['18', '19', '11', '20', '21', '22', '11;20'].map(Id2 => ({
        Id2, counts: '1;1', exchangecount1: 1000, limitcounts: 1,
      }));
      data.ff_tiangong = { root: { Common: [{ Id: 1, Duration2: start, Name: '冬至龙珠', bigrewards: 73 }] } };
    }, start);
    await refresh.click();
    await ready();
    assert.doesNotMatch(await category.textContent(), /皮肤前瞻|皮肤图鉴/);
    assert.equal(await dialog.getByRole('heading', { name: '皮肤图鉴' }).count(), 0);
    await search.fill('界许褚');
    assert.equal(await cards.count(), 2, 'only the two exchanges can list this skin');
    assert.match(await cards.first().innerText(), /武动乾坤 · 界许褚.*上新/s);
    await cards.first().click();
    assert.match(await preview.innerText(), /开放 2026-12-19 00:00/);
    await page.keyboard.press('Escape');
    await search.fill('');
    await category.selectOption('兑换');
    assert.equal(await cards.count(), 7);
    assert.equal(await cards.locator('[data-state="上新"]').count(), 3);
    assert.match(await cards.last().innerText(), /未拥有 1.*已拥有 1/s);
    await cards.first().locator('img,.missing').first().waitFor();
    await page.screenshot({ path: resolve(output, 'collection.png') });
    await page.setViewportSize({ width: 375, height: 740 });
    await page.evaluate(() => window[Symbol.for('sgs.ol.toolbox.core')].themes.select('themes.ricepaper'));
    await page.screenshot({ path: resolve(output, 'collection-narrow.png') });
    assert.ok(await dialog.locator('.badges').evaluateAll(lines => lines.every(line => line.scrollWidth <= line.clientWidth + 1)));
    await filter('上新').press('Enter');
    assert.equal(await cards.count(), 3);
    await page.screenshot({ path: resolve(output, 'launch.png') });
    await page.setViewportSize({ width: 1280, height: 800 });
    await cards.first().press('Enter');
    assert.match(await preview.innerText(), /开放 2026-12-18 18:00/);
    await page.keyboard.press('Escape');
    await filter('未拥有').click();
    assert.equal(await cards.count(), 5);
    await search.fill('界甘宁');
    assert.equal(await cards.count(), 1);
    assert.match(await cards.first().innerText(), /动态水晶/);
    await filter('已拥有').click();
    assert.equal(await cards.count(), 2);
    await search.fill('');
    await category.selectOption('本期奖品');
    assert.match(await cards.first().innerText(), /刘协.*已拥有/s);
    await category.selectOption('商城');
    await cards.first().click();
    assert.equal(await preview.locator('.part .badge').count(), 3);
    await page.screenshot({ path: resolve(output, 'bundle.png') });
    await page.keyboard.press('Escape');
    await category.selectOption('兑换');
    await search.fill('界甘宁');
    await login(42);
    await ready();
    assert.equal(await cards.count(), 0, 'stale ownership must not survive a change of account');
    await filter('全部').click();
    assert.equal(await cards.locator('[data-state="已拥有"]').count(), 0);
    await dialog.getByRole('button', { name: '关闭自助观星' }).click();
    await page.getByRole('button', { name: '放大面板' }).click();
    assert.doesNotMatch(await trigger.innerText(), /新增/);
    await login(0);
    // A catalogue update has no dependency on activity dates or the news site.
    const changes = page.getByRole('button', { name: /^武将与皮肤/ });
    const report = page.getByRole('dialog', { name: '武将与皮肤', exact: true });
    const closeChanges = report.getByRole('button', { name: '关闭武将与皮肤' });
    const check = report.getByRole('button', { name: '刷新武将与皮肤' });
    const latest = () => report.getByRole('status').filter({ hasText: '款皮肤' }).waitFor();
    await changes.press('Enter');
    await report.getByText(/请先登录游戏/).waitFor();
    await isolate("responseMode = 'error'");
    await page.evaluate(() => {
      window.resourceVersion = '2026121601';
      const data = window.CtrUtil.AllDatas;
      data.character = { GameCharacters: { character: [{ a: 631, b: '蔡瑁', j: 100, k: 103 }] } };
      data.cha_spell = { GameSpells: { spell: [
        { a: 100, c: '演练技能', o: '出牌阶段限一次，你可以摸一张牌，然后将一张手牌交给其他角色。' },
        { a: 101, c: '密诏', o: '你可以将所有手牌交给一名其他角色。' },
        { a: 103, c: '旧技能', o: '你摸一张牌。' },
      ] } };
      data.cha_gs_dbs_fs_skininfo = { root: { manu: { item: [{ skinID: 31505, name: '武动乾坤*界许褚' }] } } };
    });
    await login(51);
    await latest();
    await report.getByText(/已建立本机快照/).waitFor();
    await closeChanges.click();
    assert.doesNotMatch(await changes.innerText(), /新增/);
    await login(0);
    await page.clock.setFixedTime(new Date('2026-12-18T15:00:00+08:00'));
    await page.evaluate(() => {
      const data = window.CtrUtil.AllDatas;
      window.resourceVersion = '2026121801';
      data.character.GameCharacters.character.push({ a: 73, b: '刘协', j: 101 });
      data.character.GameCharacters.character[0].k = 104;
      data.cha_spell.GameSpells.spell.push({ a: 104, c: '新技能', o: '你可以弃置一张牌。' });
      data.cha_spell.GameSpells.spell[0].o = '出牌阶段限一次，你可以摸两张牌，然后将一张手牌交给其他角色。';
      data.cha_gs_dbs_fs_skininfo.root.manu.item.push({ skinID: 30504, name: '武动乾坤*界甘宁' });
    });
    await page.getByRole('button', { name: '折叠面板' }).click();
    await login(51);
    const alert = page.locator('.toast').filter({ hasText: '新武将 1 · 新皮肤 1 · 技能变更 1' });
    await alert.waitFor();
    const compact = page.locator('button.compact-summary-row').filter({ hasText: '武将与皮肤' });
    await compact.waitFor();
    await page.screenshot({ path: resolve(output, 'catalogue-alert.png') });
    await login(52);
    await alert.waitFor({ state: 'hidden' });
    await compact.waitFor({ state: 'hidden' });
    await login(51);
    await compact.waitFor();
    assert.equal(await alert.count(), 0, 'restoring unread does not send a second toast');
    await compact.press('Enter');
    await latest();
    await compact.waitFor({ state: 'hidden' });
    assert.equal(await report.locator('.entry').count(), 3);
    assert.match(await report.innerText(), /新武将.*刘协.*密诏.*新皮肤.*界甘宁.*技能变更.*蔡瑁.*改前.*摸一张.*改后.*摸两张.*移除技能.*旧技能.*新增技能.*新技能/s);
    assert.deepEqual(await report.locator('mark').allTextContents(), ['一', '两']);
    await page.evaluate(() => window[Symbol.for('sgs.ol.toolbox.core')].themes.select('core.black-gold'));
    await page.screenshot({ path: resolve(output, 'catalogue.png') });
    await report.getByRole('button', { name: '技能变更', exact: true }).press('Enter');
    assert.equal(await report.locator('.entry').count(), 1);
    const find = report.getByRole('searchbox');
    await find.fill('蔡瑁 旧技能');
    assert.equal(await report.locator('.entry').count(), 1);
    await find.fill('刘协');
    assert.equal(await report.locator('.entry').count(), 0);
    await find.fill('');
    await page.evaluate(() => window[Symbol.for('sgs.ol.toolbox.core')].themes.select('themes.ricepaper'));
    for (const [width, height] of [[768, 1024], [375, 640], [300, 310]]) {
      await page.setViewportSize({ width, height });
      const layout = await report.evaluate(el => {
        const header = el.querySelector('header'), content = el.querySelector('.content');
        return [header.scrollWidth <= header.clientWidth + 1, content.scrollWidth <= content.clientWidth + 1,
          content.clientHeight > 40, [...header.querySelectorAll('button')].every(b => b.scrollWidth <= b.clientWidth + 1 && b.clientHeight >= 26)];
      });
      assert.ok(layout.every(Boolean), JSON.stringify({ width, height, layout }));
      await page.screenshot({ path: resolve(output, 'catalogue-' + width + '.png') });
    }
    await page.setViewportSize({ width: 375, height: 740 });
    await report.getByRole('button', { name: '新皮肤', exact: true }).tap();
    await report.locator('.entry').tap();
    await report.getByRole('dialog', { name: /界甘宁原画/ }).waitFor();
    await page.keyboard.press('Escape');
    await report.getByRole('button', { name: '全部', exact: true }).click();
    await check.click();
    await latest();
    assert.equal(await report.locator('.entry').count(), 3, 'a repeat check preserves the last batch');
    await page.evaluate(() => { window.CtrUtil.AllDatas.cha_spell.GameSpells.spell[0].o = '改为摸三张牌。'; });
    await page.evaluate(() => { window.resourceVersion = '2026121501'; });
    await check.click();
    await report.getByRole('alert').filter({ hasText: '资源版本较旧' }).waitFor();
    assert.doesNotMatch(await report.innerText(), /改为摸三/);
    await page.evaluate(() => {
      window.resourceVersion = '2026121901';
      window.savedSpells = window.CtrUtil.AllDatas.cha_spell;
      window.CtrUtil.AllDatas.cha_spell = {};
    });
    await check.click();
    await report.getByRole('alert').filter({ hasText: '技能配置' }).waitFor();
    assert.equal(await report.locator('.entry').count(), 3, 'failed reads preserve the last successful result');
    await closeChanges.click();
    await page.getByRole('button', { name: '放大面板' }).click();
    await login(0);
    await page.evaluate(() => { window.CtrUtil.AllDatas.cha_spell = window.savedSpells; });
    await login(51);
    await changes.filter({ hasText: '新增 1 条' }).waitFor();
    await page.screenshot({ path: resolve(output, 'catalogue-trigger.png') });
    await page.locator('.toast').filter({ hasText: '技能变更 1' }).click();
    await latest();
    assert.equal(await report.locator('.entry').count(), 1);
    assert.match(await report.innerText(), /改前.*摸两张.*改后.*改为摸三张/s);
    await closeChanges.click();
    await changes.filter({ hasNotText: '新增' }).waitFor();
    await login(0);
    await isolate("responseMode = 'success'");
    await page.clock.setFixedTime(new Date('2026-12-16T15:00:00+08:00'));
    await login(60);
    await changes.click();
    await latest();
    await closeChanges.click();
    await page.waitForFunction(() => !!localStorage.getItem('sgstoolbox:stargazing:account:60:stars-v1'));
    await login(0);
    await page.evaluate(() => {
      const data = window.CtrUtil.AllDatas;
      data.sys_gs_dbs_fs_goodsbaseinfo.root.goodslist.goods.push({
        ID: 91, name: '新增测试商品', PicID: 213609, SellTime: '2;20261219T000300;20261231T235959',
      });
      data.cha_gs_dbs_fs_skininfo.root.manu.item.push({ skinID: 30505, name: '同日收录*界甘宁' });
    });
    await login(60);
    await toast.filter({ hasText: '新皮肤 1' }).waitFor();
    assert.match(await trigger.innerText(), /新增 1 条/);
    assert.match(await changes.innerText(), /新增 1 条/);
    await page.screenshot({ path: resolve(output, 'catalogue-both.png') });
    await toast.click();
    await latest();
    assert.match(await report.innerText(), /同日收录/);
    await closeChanges.click();
    await changes.filter({ hasNotText: '新增' }).waitFor();
    assert.match(await trigger.innerText(), /新增 1 条/);
    await trigger.click();
    await ready();
    assert.equal(await dialog.locator('.entry .new').count(), 1);
    await page.keyboard.press('Escape');
    await login(0);
    await isolate("responseMode = 'slow'");
  }
  await trigger.click();
  await dialog.waitFor();
  await page.waitForTimeout(50);
  await page.evaluate(() => window[Symbol.for('sgs.ol.toolbox.core')].manager.disable('stargazing'));
  assert.equal(await dialog.count(), 0);
  await page.waitForTimeout(40);
  const calls = await isolate('calls');
  assert.ok(calls.length >= 12);
  assert.ok(calls.every(call => call.url.startsWith('https://www.sanguosha.com/news') && call.method === 'GET' && call.anonymous && call.redirect === 'error' && !call.range));
  assert.ok(images.length > 0);
  assert.equal(calls.at(-1).aborted, true, 'disable cancels the request');
  assert.deepEqual(errors, []);
  await writeFile(resolve(output, 'result.json'), JSON.stringify({ layouts, calls }, null, 2));
  console.log('自助观星 Chromium 演练通过：' + output);
} finally {
  await browser.close();
}
