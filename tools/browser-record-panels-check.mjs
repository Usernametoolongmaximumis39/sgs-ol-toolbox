import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { chromium } from 'playwright';
import { selectInfoPlugin } from './browser-info-select.mjs';
import { setLedgerWidth } from './browser-ledger-width.mjs';
import { createMarketServer } from './market-server.mjs';

const out = resolve('test-results/record-panels');
await mkdir(out, { recursive: true });
const server = await createMarketServer({ port: 0 });
const errors = [], checks = [], layouts = [], screens = [], screenshots = [], externalViews = [];
let browser;

async function shot(target, name) {
  await target.screenshot({ path: resolve(out, name + '.png'), animations: 'disabled' });
  screenshots.push(name);
}

async function checkEntry(id, host, button) {
  await host.evaluate(el => Object.assign(el.style, { top: '15px', left: '25px', right: 'auto' }));
  for (const width of [248, 280, 420]) {
    await setLedgerWidth(host, width);
    for (const offset of [-2, -1, 0, 2]) {
      await host.evaluate((el, value) => el.style.setProperty('--sgs-font-offset', value + 'px'), offset);
      await button.scrollIntoViewIfNeeded();
      const layout = await button.evaluate(el => {
        const range = document.createRange(), tree = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        const lines = new Set();
        while (tree.nextNode()) {
          if (!tree.currentNode.textContent.trim()) continue;
          range.selectNodeContents(tree.currentNode);
          for (const rect of range.getClientRects()) lines.add(Math.round(rect.top));
        }
        const box = el.getBoundingClientRect(), shell = el.getRootNode().querySelector('.shell').getBoundingClientRect();
        return { lines: lines.size, buttonWidth: box.width, font: getComputedStyle(el).fontSize,
          fits: el.scrollWidth <= el.clientWidth + 1 && box.left >= shell.left - 1 && box.right <= shell.right + 1 };
      });
      layouts.push({ id, width, offset, ...layout });
      assert.ok(layout.fits && layout.lines === 1, JSON.stringify(layouts.at(-1)));
      if (width === 248 && offset === 2) await shot(host, id + '-entry-248');
    }
  }
  await host.evaluate(el => el.style.removeProperty('--sgs-font-offset'));
}

async function checkScreen(page, panel, id, width, height) {
  await page.setViewportSize({ width, height });
  const size = await panel.evaluate(el => {
    const root = el.shadowRoot;
    const rect = root.querySelector('#desk').getBoundingClientRect();
    const visibleRows = [...root.querySelectorAll('#grid tbody tr')].filter(row => {
      const box = row.getBoundingClientRect();
      return box.height > 0 && box.top >= 0 && box.bottom <= rect.bottom;
    }).length;
    const clipped = [...root.querySelectorAll('#grid th')].filter(th => th.scrollWidth > th.clientWidth + 1);
    return { deskWidth: Math.round(rect.width), visibleRows, overflow: el.scrollWidth > el.clientWidth + 1,
      clippedHeaders: clipped.map(th => th.textContent) };
  });
  screens.push({ id, width, height, ...size });
  assert.deepEqual(size.clippedHeaders, [], JSON.stringify(screens.at(-1)));
  assert.ok(!size.overflow && size.deskWidth >= width * .93 && size.visibleRows >= Math.floor((height - 360) / 36),
    JSON.stringify(screens.at(-1)));
  await shot(page, id + '-' + width + (width === 1366 ? '-light' : ''));
}

async function verifyExport(id, page, host, panel, downloads) {
  const ledger = id === 'ledger';
  const dialog = host.locator('dialog.plugin-runtime-permission[data-trusted][data-permission=files]');
  assert.equal(await dialog.count(), 0, 'viewing local records should not require file permission');
  await panel.locator('#search').fill(ledger ? '元宝' : '刘备');
  const count = ledger ? 2 : 18;
  await panel.locator('#grid tbody tr').nth(count - 1).waitFor();
  await panel.locator('#grid tbody tr').nth(count).waitFor({ state: 'detached' });
  assert.match(await panel.locator('#summary').innerText(), ledger ? /筛选结果 2 \// : /战绩 18 局 · 出框 18 局/);
  await panel.locator('#reload').click();
  await panel.locator('#grid tbody tr').nth(count - 1).waitFor();
  assert.equal(await panel.locator('#grid tbody tr').count(), count);
  const save = panel.locator('#excel');
  await save.click();
  await dialog.locator('[data-decision=dismiss]').click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(downloads.length, 0);
  await save.click();
  const file = page.waitForEvent('download');
  await dialog.locator('[data-decision=once]').click();
  const download = await file;
  assert.match(download.suggestedFilename(), /\.xlsx$/);
  const path = resolve(out, id + '.xlsx');
  await download.saveAs(path);
  const zip = unzipSync(await readFile(path));
  const sheet = strFromU8(zip['xl/worksheets/sheet1.xml']);
  const names = strFromU8(zip['xl/workbook.xml']);
  assert.equal((sheet.match(/<row /g) || []).length, count + 1);
  assert.match(names, ledger ? /收支汇总/ : /武将统计/);
  if (ledger) {
    assert.match(sheet, /元宝/);
    assert.match(sheet, /<v>100<\/v>/);
    assert.match(sheet, /<v>-100<\/v>/);
    assert.doesNotMatch(sheet, /祈福灯|周年龙珠/);
  } else {
    assert.match(sheet, /刘备/);
    assert.match(sheet, /地主/);
    assert.doesNotMatch(sheet, /农民/);
  }
  assert.equal(downloads.length, 1);
  checks.push({ id, filename: download.suggestedFilename(), filteredRows: count, dismissedDownload: false });
  if (ledger) {
    const [balances] = await Promise.all([
      page.waitForEvent('download'),
      panel.locator('#wallet').getByRole('button', { name: '余额 Excel' }).click(),
    ]);
    const target = resolve(out, 'balances.xlsx');
    await balances.saveAs(target);
    const rows = strFromU8(unzipSync(await readFile(target))['xl/worksheets/sheet1.xml']);
    assert.match(rows, /演练账号甲/);
    assert.match(rows, /元宝/);
    assert.match(rows, /<v>88888<\/v>/);
    assert.match(rows, /传世玉玺/);
    assert.equal(downloads.length, 2);
    checks.push({ id, filename: balances.suggestedFilename(), balances: (rows.match(/<row /g) || []).length - 1 });
  }
  await panel.locator('#reset').click();
  await panel.locator('#size').selectOption('30');
  await panel.locator('#next').click();
  await panel.getByText('2 / 2', { exact: true }).waitFor();
  const [all] = await Promise.all([page.waitForEvent('download'), save.click()]);
  const target = resolve(out, id + '-all.xlsx');
  await all.saveAs(target);
  const details = strFromU8(unzipSync(await readFile(target))['xl/worksheets/sheet1.xml']);
  const exportedRows = (details.match(/<row /g) || []).length - 1;
  assert.equal(exportedRows, ledger ? 37 : 36);
  checks.push({ id, exportedFromPage: 2, exportedRows });
  for (const [width, height] of [[820, 1024], [320, 700]]) {
    await page.setViewportSize({ width, height });
    await panel.locator('#rows').waitFor();
    assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1), id + ' at ' + width);
    await shot(page, id + '-' + width);
  }
  await page.setViewportSize({ width: 1366, height: 768 });
  await panel.locator('#grid').waitFor();
}

async function checkPlugin(id) {
  const ledger = id === 'ledger';
  const url = server.url + (ledger ? '/dev/ledger.html' : '/dev/info.html?plugin=appearances');
  const entry = ledger ? '大屏账本' : '大屏战绩';
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await context.route('**/*', route => {
    const address = new URL(route.request().url());
    if (address.pathname.startsWith('/ledger/') || address.pathname === '/dev/records.html') externalViews.push(address.pathname);
    if (address.origin !== server.url) return route.abort();
    if (address.pathname.startsWith('/res/runtime/')) return route.fulfill({
      contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="12" fill="#bf9957"/></svg>',
    });
    return route.continue();
  });
  const page = await context.newPage(), downloads = [];
  page.setDefaultTimeout(15000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('popup', () => externalViews.push('popup'));
  page.on('filechooser', () => externalViews.push('filechooser'));
  page.on('download', d => downloads.push(d.suggestedFilename()));
  try {
    await page.goto(url);
    await page.waitForFunction(() => window[Symbol.for('sgs.ol.toolbox.core')]?.manager);
    await page.evaluate(async plugin => {
      const { manager } = window[Symbol.for('sgs.ol.toolbox.core')];
      const { sha256 } = manager.list().find(row => row.id === plugin);
      await manager.setPermission(plugin, 'files', 'ask', sha256);
    }, id);
    const host = page.locator('[data-sgs-toolbox="core"]'), panel = page.locator('[data-sgs-toolbox="records-panel"]');
    await host.locator('[data-category=info]').click();
    await selectInfoPlugin(host, id);
    const button = host.getByRole('button', { name: entry, exact: true });
    await button.waitFor();
    if (ledger) {
      await host.getByText('传世玉玺', { exact: true }).first().waitFor();
      await page.getByRole('button', { name: '模拟收入与消耗各100' }).click();
      await page.evaluate(() => {
        const demo = window.__SGS_TOOLBOX_DEMO__;
        for (let i = 0; i < 33; i++) demo.hint([21356801, 20260001, 21337401, 21272501][i % 4], i + 1);
        demo.draw();
      });
      await host.getByText('周年龙珠 50 次', { exact: true }).waitFor();
    } else {
      await host.getByText('0 条出框 · 0 条战绩已保存', { exact: true }).waitFor();
      await page.evaluate(() => {
        const demo = window.__SGS_TOOLBOX_DEMO__;
        for (let i = 0; i < 18; i++) { demo.round(); demo.round([2, 3, 4], 2); }
      });
      await host.getByText('36 条出框 · 36 条战绩已保存', { exact: true }).waitFor();
    }
    await checkEntry(id, host, button);
    await button.press('Enter');
    await panel.locator('#grid tbody tr').nth(20).waitFor();
    assert.match(await panel.locator('#owner').innerText(), /演练账号甲 · 41/);
    assert.equal(await panel.count(), 1);
    await checkScreen(page, panel, id, 1920, 1080);
    await panel.locator('#reload').click();
    await panel.locator('#grid tbody tr').nth(20).waitFor();
    await checkScreen(page, panel, id, 2560, 1440);
    await panel.getByRole('button', { name: '查看第 1 条详情', exact: true }).click();
    await panel.locator('#detail[open] li').first().waitFor();
    await page.keyboard.press('Escape');
    await panel.locator('#detail').waitFor({ state: 'hidden' });
    assert.ok(await panel.isVisible(), 'Escape should close the selected record before the large panel');
    await page.evaluate(() => {
      const { themes } = window[Symbol.for('sgs.ol.toolbox.core')];
      themes.register({ id: 'qa.light', name: '浅色演练', tokens: {
        bg: '#f8f5ed', surface: '#efeadf', raised: '#fffaf0', text: '#30291c', muted: '#6b6150',
        accent: '#88620e', border: '#c0b49b', danger: '#ad2f27', scheme: 'light', motion: '0s',
      } }, 'qa');
      themes.select('qa.light');
    });
    await checkScreen(page, panel, id, 1366, 768);
    await verifyExport(id, page, host, panel, downloads);
    await panel.locator('#close').click();
    await panel.waitFor({ state: 'detached' });
    await host.getByRole('button', { name: ledger ? '详细账本' : '查看详情', exact: true }).click();
    const detail = page.locator(ledger ? '.sgs-ledger-detail' : '[data-sgs-toolbox="appearance-details"]');
    await detail.getByRole('button', { name: entry, exact: true }).click();
    await panel.locator('#grid tbody tr').first().waitFor();
    await page.keyboard.press('Escape');
    await panel.waitFor({ state: 'detached' });
    assert.ok(await detail.isVisible(), 'Escape should only dismiss the topmost view');
    await detail.getByRole('button', { name: ledger ? '关闭账本' : '关闭统计详情', exact: true }).click();
    await button.click();
    await panel.locator('#grid tbody tr').first().waitFor();
    await page.evaluate(() => {
      const d = window.__SGS_TOOLBOX_DEMO__;
      d.self.ClientId = 42;
      d.self.NickName = '演练账号乙';
    });
    await panel.waitFor({ state: 'detached' });
    if (!ledger) await host.getByText('0 条出框 · 0 条战绩已保存', { exact: true }).waitFor();
    await button.click();
    await panel.locator('#empty').waitFor();
    assert.match(await panel.locator('#owner').innerText(), /演练账号乙 · 42/);
    assert.equal(await panel.locator('#grid tbody tr').count(), 0);
    assert.equal(await panel.locator('#excel').isDisabled(), true);
    await page.evaluate(plugin => window[Symbol.for('sgs.ol.toolbox.core')].manager.disable(plugin), id);
    await panel.waitFor({ state: 'detached' });
    assert.equal(page.url(), url);
    assert.equal(context.pages().length, 1);
    assert.deepEqual(externalViews, []);
    assert.deepEqual(errors, []);
  } catch (error) {
    await shot(page, id + '-error').catch(() => {});
    console.error({ id, errors, externalViews });
    throw error;
  } finally { await context.close(); }
}

try {
  for (const channel of ['chrome', 'msedge', undefined]) {
    try { browser = await chromium.launch({ channel, headless: true }); break; } catch {}
  }
  assert.ok(browser);
  for (const id of ['ledger', 'appearances']) await checkPlugin(id);
  const report = { browser: browser.version(), checks, layouts, screens, screenshots, externalViews, errors };
  await writeFile(resolve(out, 'report.json'), JSON.stringify(report, null, 2));
  console.log('工具箱内战绩与账本模拟演练通过', checks, layouts.length, '项入口尺寸检查');
} finally {
  await browser?.close();
  await server.close();
}
