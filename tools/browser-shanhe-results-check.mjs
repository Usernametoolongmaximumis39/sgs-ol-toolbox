import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { bundlePlugin, makePluginPackage } from './plugin-packages.mjs';
import {
  fixtureAccount,
  loadTest,
  offlineStatsPage,
  openStats,
  resultsOffer,
} from './browser-shanhe-stats-check.mjs';
import { hash, resultsRevision } from '../src/shared/stats/store.js';
import { emptyHill } from '../src/shared/stats/hill.js';

const pkg = await makePluginPackage(await bundlePlugin('shanhe-run'));
const out = process.argv[2];
if (out) await mkdir(out, { recursive: true });

async function verifyRemoteStop(browser) {
  const {page, errors} = await offlineStatsPage(browser);
  const ctx = page.context();
  try {
    await loadTest(page, null);
    await page.evaluate(() => {
      const original = window.fetch;
      window.fetch = (url, opts) => String(url).endsWith('/v1/submit')
        ? new Promise((resolve,reject) => {
            window.held = true;
            opts.signal.addEventListener('abort', () => {
              window.cancelled = true;
              reject(new DOMException('aborted','AbortError'));
            });
          }) : original(url,opts);
    });
    await resultsOffer(page).agree.click();
    await page.waitForFunction(()=>window.held);
    const other = await ctx.newPage();
    other.setDefaultTimeout(10000);
    await loadTest(other,null);
    const panel = other.locator('[data-shr-stats]');
    await panel.locator(':scope > summary').click();
    await panel.getByText('停止并撤回统计').click();
    await panel.getByRole('button', { name: '确认撤回', exact: true }).click();
    await page.waitForFunction(()=>window.cancelled,null,{timeout:3000});
    await panel.getByText('服务器已确认撤回',{exact:false}).first().waitFor({state:'attached'});
    assert.deepEqual(errors,[]);
    console.log('PASS remote withdrawal aborts held submission');
  } finally { await ctx.close(); }
}

async function verifyLeadership(browser, fallback) {
  const { page: first, requests, events, errors } = await offlineStatsPage(browser);
  const context = first.context();
  try {
    if (fallback)
      await context.addInitScript(() => Object.defineProperty(navigator, 'locks', { value: undefined }));
    await first.clock.install({ time: new Date('2026-01-10T04:00:00Z') });
    await loadTest(first, null);
    const offer = resultsOffer(first);
    await offer.agree.waitFor();
    assert.equal(await first.evaluate(() => !!navigator.locks?.request), !fallback);
    const second = await context.newPage();
    second.setDefaultTimeout(10500);
    second.on('pageerror', (e) => errors.push(e.message.slice(0, 120)));
    await loadTest(second, null);
    const status = (page, text) =>
      page.locator('[data-shr-stats]').getByText(text, { exact: false }).first().waitFor({ state: 'attached' });
    await status(second, '仅本机使用');
    await first.clock.runFor(2200);
    assert.equal(await resultsOffer(second).host.count(), 0);
    assert.equal(requests.length, 0);
    await offer.agree.click();
    await status(first, '上次成功');
    await second.clock.runFor(12000);
    await status(second, '其他页面上报');
    await second.evaluate(() => window.demo.rank('1670800122'));
    await first.evaluate(() => window.demo.rank('1670800121'));
    await status(first, '竞技回执 1 条，待送 0 条');
    assert.deepEqual(await first.evaluate(() => window.demo.end()), [0, 0, 0]);
    await second.clock.runFor(4200);
    await status(second, '已开启云端自动上报');
    await second.evaluate(() => window.demo.rank('1670800123'));
    await status(second, '竞技回执 2 条，待送 0 条');
    const refs = await Promise.all(['1670800121', '1670800123'].map((id) => hash(globalThis, 'battle', id)));
    assert.deepEqual(events.flatMap((m) => m.matches.map((row) => row.ref)), refs);
    assert(events.every((event) => event.token === events[0].token));
    assert.equal(await resultsOffer(second).host.count(), 0);
    const panel = await openStats(second);
    await panel.getByText('停止并撤回统计').click();
    await panel.getByRole('button', { name: '确认撤回', exact: true }).click();
    await status(second, '服务器已确认撤回');
    assert.deepEqual(await second.evaluate(() => window.demo.end()), [0, 0, 0]);
    assert.deepEqual(errors, []);
    console.log('PASS two tabs, single owner, takeover via ' + (fallback ? 'IndexedDB leases' : 'Web Locks'));
  } finally {
    await context.close();
  }
}

async function verifyWithdrawalChannel(browser) {
  const { page: first, events, errors } = await offlineStatsPage(browser);
  const context = first.context();
  try {
    // Simulate the storage-restricted launchers. After enrollment, freeze the
    // recording tab's periodic checks so only the broadcast can wake it.
    await context.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', { get() { throw new Error('disabled'); } });
      window.invalidations = [];
      const listener = new BroadcastChannel('sgs-core-stats-withdraw-v1');
      listener.onmessage = ({ data }) => window.invalidations.push(data);
    });
    await first.clock.install({ time: new Date('2026-01-10T04:00:00Z') });
    await loadTest(first, null);
    await resultsOffer(first).agree.click();
    const status = (page, text) =>
      page.locator('[data-shr-stats]').getByText(text, { exact: false }).first().waitFor({ state: 'attached' });
    await status(first, '上次成功');
    const other = await context.newPage();
    await loadTest(other, null);
    await status(other, '其他页面上报');
    await first.clock.pauseAt(new Date('2026-01-10T04:01:00Z'));
    assert(await first.evaluate(() => window.demo.observing() > 0));
    const panel = other.locator('[data-shr-stats]');
    await panel.locator(':scope > summary').click();
    await panel.getByText('停止并撤回统计', { exact: true }).click();
    await panel.getByRole('button', { name: '确认撤回', exact: true }).click();
    await status(other, '服务器已确认撤回');
    await first.waitForFunction(() => window.demo.observing() === 0, undefined, { polling: 50, timeout: 4000 });
    assert.deepEqual(await first.evaluate(() => window.invalidations), ['withdraw']);
    assert.equal(events.filter((m) => m.keys).length, 1);
    assert.deepEqual(errors, []);
    console.log('PASS shared withdrawal channel, no localStorage, recording tab clock paused');
  } finally {
    await context.close();
  }
}

const browser = await chromium.launch({ headless: true, ...(process.env.SGS_BROWSER?.includes('\\') || process.env.SGS_BROWSER?.includes('/') ? { executablePath: process.env.SGS_BROWSER } : { channel: process.env.SGS_BROWSER || 'chrome' }) });
try {
  const { page, requests, events, errors } = await offlineStatsPage(browser);
  const { host, agree, local } = resultsOffer(page);
  const stats = page.locator('[data-shr-stats]');
  const noOffer = () => host.waitFor({ state: 'detached' });
  const dispose = async () => assert.deepEqual(await page.evaluate(() => window.demo.end()), [0, 0, 0]);
  const receipt = (text) => stats.locator('.shr-numbers').filter({ hasText: text }).waitFor({ state: 'attached' });
  // Keep the whole exercise within one Beijing day, including across page reloads.
  await page.clock.install({ time: new Date('2026-01-10T04:00:00Z') });
  // First run is the independent core, with no plugin installed and no logged-in player.
  await loadTest(page, null, 'browser', 0);
  await page.clock.runFor(5000);
  assert.equal(await host.count(), 0);
  await page.evaluate((id) => window.demo.account(id), fixtureAccount);
  await agree.waitFor();
  await agree.evaluate((button) => button.click());
  assert.equal(await host.count(), 1);
  await page.evaluate(() => {
    window.demo.remount();
    window.demo.fight();
    window.demo.rank('1670800100');
  });
  await page.clock.runFor(5000);
  assert.equal(await host.count(), 0);
  assert.equal(requests.length, 0);
  await page.evaluate(() => window.demo.screen('Lobby'));
  await page.clock.runFor(1300);
  assert(await agree.isVisible());
  assert(await local.isVisible());
  const dialog = host.getByRole('dialog');
  for (const [width, height] of [
    [248, 390],
    [520, 720],
  ]) {
    await page.setViewportSize({ width, height });
    assert(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth + 1 && d.offsetHeight <= innerHeight));
    if (out) await page.screenshot({ path: resolve(out, 'offer-' + width + '.png') });
  }
  assert.equal(requests.length, 0);
  await agree.tap();
  await noOffer();
  await receipt('上次成功');
  assert.equal(events.length, 1);
  const { day, token } = events[0];
  assert.deepEqual(events[0].hill, emptyHill());
  assert.deepEqual(events[0].matches, []);

  // Adding the runner must not repeat consent, subscribe twice or require the settings view.
  await dispose();
  await loadTest(page, pkg);
  await receipt('上次成功');
  assert.equal(await host.count(), 0);
  await page.evaluate(() => window.demo.remount());
  assert.equal(await stats.count(), 1);
  await page.locator('.open').click();
  await page.locator('.shr').getByText('生成运行摘要').click();
  await page.evaluate(() => {
    window.demo.closeSettings();
    window.demo.solo('1670800101');
    window.demo.rank('1670800102');
    window.demo.rank('1670800102');
    window.demo.lord('1670800103');
    window.demo.lord('1670800104', false, true);
    window.demo.fight();
  });
  assert.equal(await stats.count(), 0);
  await page.clock.runFor(5000);
  await page.evaluate(() => window.demo.remount());
  await receipt('竞技回执 3 条，待送 0 条');
  await openStats(page);
  await receipt('今日排位 1 胜 0 负 0 平');
  await receipt('今日斗地主 1 胜 1 负 0 平');
  await receipt('评分合计 2468 分（1 轮）');
  if (out) await stats.screenshot({ path: resolve(out, 'results.png') });

  // Removing the plugin must not interrupt the core or replay previous settlements.
  await dispose();
  await loadTest(page, null);
  await receipt('竞技回执 3 条');
  await page.evaluate(() => {
    window.demo.lord('1670800103');
    window.demo.rank('1670800105');
  });
  await receipt('竞技回执 4 条，待送 0 条');
  await receipt('今日排位 2 胜 0 负 0 平');
  assert.deepEqual(events.at(-1).hill, { ...emptyHill(), seen: 1, w: 1, clear: 1, scored: 1, points: 2468 });
  for (const event of events) {
    assert.equal(event.notice, resultsRevision);
    assert.equal(event.token, token);
    assert.equal(event.day, day);
    assert.deepEqual(
      [event.accept, event.overseas, event.usage, event.battle, event.shanhe],
      [true, true, false, true, true]
    );
    assert.deepEqual(event.plugins, {});
  }
  const matches = events.flatMap((body) => body.matches);
  assert.equal(matches.length, 4);
  for (const [id, mode, row] of [
    ['1670800102', 26, [0, 0, 1, 0]],
    ['1670800103', 35, [1, 0, 7, 1]],
    ['1670800104', 35, [2, 1, 8, 0]],
    ['1670800105', 26, [0, 0, 1, 0]],
  ]) {
    const ref = await hash(globalThis, 'battle', id);
    assert.deepEqual(
      matches.find((item) => item.ref === ref),
      { ref, mode, rows: [row] }
    );
  }
  assert(!/PERSONAL_SAMPLE|978632155|PRIVATE_FIELD|22558891|167080010\d/.test(JSON.stringify(events)));

  const beforeSwitch = requests.length;
  await page.evaluate(() => window.demo.account(978632156));
  await page.evaluate(() => window.demo.screen('Lobby'));
  await local.click();
  await noOffer();
  await openStats(page);
  const reopen = stats.getByRole('button', { name: '设置三项战绩上报' });
  await reopen.click();
  await agree.waitFor();
  await page.keyboard.press('Escape');
  await noOffer();
  await page.evaluate(() => {
    window.demo.fight();
    window.demo.rank('1670800106');
  });
  await page.clock.runFor(5000);
  await dispose();
  await loadTest(page, pkg, 'browser', 978632156);
  await openStats(page);
  await reopen.waitFor();
  assert.equal(await host.count(), 0);
  await page.evaluate((id) => window.demo.account(id), fixtureAccount);
  await receipt('竞技回执 4 条');
  assert.equal(await host.count(), 0);
  assert.equal(requests.length, beforeSwitch);
  await stats.getByText('停止并撤回统计').click();
  await stats.getByRole('button', { name: '确认撤回', exact: true }).click();
  await stats.getByText('服务器已确认撤回', { exact: false }).waitFor();
  assert.deepEqual(events.at(-1), { keys: [{ day, token }] });

  const afterRemoval = requests.length;
  await dispose();
  await loadTest(page, pkg);
  await openStats(page);
  await reopen.waitFor();
  assert.equal(await host.count(), 0);
  await page.evaluate(() => {
    window.demo.fight();
    window.demo.rank('1670800107');
  });
  await page.clock.runFor(5000);
  await dispose();
  assert.equal(requests.length, afterRemoval);

  // An old journal has no toolbox-wide permission. Seed only this isolated browser context.
  const legacy = 978632157;
  const key = await hash(globalThis, 'shanhe-run-local-only', String(legacy));
  await page.evaluate(
    ([key, rev]) =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('sgs-shanhe-run-sharing-v1', 1);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction('accounts', 'readwrite');
          tx.onabort = () => reject(tx.error);
          tx.oncomplete = () => resolve();
          const permit = {
            rev,
            epoch: 'd'.repeat(64),
            at: Date.now(),
            accept: true,
            overseas: true,
            usage: false,
            battle: true,
            shanhe: true,
          };
          tx.objectStore('accounts').add({ permit, decision: 1, delivered: 0, days: [] }, key);
          db.close();
        };
      }),
    [key, resultsRevision]
  );
  await loadTest(page, null, 'browser', legacy);
  await openStats(page);
  const migrate = stats.getByRole('button', { name: '同意工具箱独立上报', exact: true });
  await migrate.waitFor();
  await migrate.evaluate((button) => button.click());
  await page.evaluate(() => window.demo.rank('1670800111'));
  await page.clock.runFor(6000);
  assert.equal(requests.length, afterRemoval);
  assert.equal(await host.count(), 0);
  await dispose();

  // A running plugin still honors the old scope. Turning it off pauses collection immediately.
  const beforeLegacy = events.length;
  await loadTest(page, pkg, 'browser', legacy);
  await receipt('上次成功');
  await openStats(page);
  await page.evaluate(() => window.demo.rank('1670800112'));
  await receipt('竞技回执 1 条，待送 0 条');
  const paused = requests.length;
  await page.evaluate(() => {
    window.demo.disableRunner();
    window.demo.rank('1670800113');
  });
  await stats.getByText('旧统计已暂停', { exact: false }).waitFor();
  await page.clock.runFor(6000);
  assert.equal(requests.length, paused);
  assert.equal(await page.locator('[data-plugin-group="shanhe-run"]').count(), 0);

  // A trusted change alters only when the existing permit applies, retaining its scope and token.
  await migrate.click();
  await stats.getByText('已开启云端自动上报', { exact: false }).waitFor();
  await page.evaluate(() => window.demo.rank('1670800114'));
  await receipt('竞技回执 2 条，待送 0 条');
  await dispose();
  await loadTest(page, null, 'browser', legacy);
  await openStats(page);
  await receipt('竞技回执 2 条');
  assert.equal(await migrate.count(), 0);
  const legacyReports = events.slice(beforeLegacy);
  const refs = await Promise.all(['1670800112', '1670800114'].map((id) => hash(globalThis, 'battle', id)));
  assert.deepEqual(legacyReports.flatMap((m) => m.matches.map((row) => row.ref)), refs);
  for (const m of legacyReports) {
    assert.equal(m.token, legacyReports[0].token);
    assert.equal(m.notice, resultsRevision);
    assert.equal(m.usage, false);
    assert(!m.training && m.matches.every((row) => row.rows.length === 1));
  }
  await stats.getByText('停止并撤回统计').click();
  await stats.getByRole('button', { name: '确认撤回', exact: true }).click();
  await stats.getByText('服务器已确认撤回', { exact: false }).waitFor();
  assert.deepEqual(events.at(-1), { keys: [{ day, token: legacyReports[0].token }] });
  await dispose();
  assert.deepEqual(errors, []);
  console.log('PASS old permission pauses without a runner, trusted migration only, same scope and credentials');
  console.log(
    'PASS independent core, runner added and removed, trusted consent, reload, ranked, landlord, farmer, Shanhe, deduplication, mode filtering, per-account refusal and withdrawal; all network mocked.'
  );
  await verifyLeadership(browser, false);
  await verifyLeadership(browser, true);
  await verifyRemoteStop(browser);
  await verifyWithdrawalChannel(browser);
} finally {
  await browser.close();
}
