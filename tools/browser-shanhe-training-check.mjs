import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { bundlePlugin, makePluginPackage } from './plugin-packages.mjs';
import { loadTest, offlineStatsPage, resultsOffer, openStats } from './browser-shanhe-stats-check.mjs';
import { trainingRevision } from '../src/shared/stats/training.js';
const pkg = await makePluginPackage(await bundlePlugin('shanhe-run'));
const folder = process.argv[2];
if (folder) await mkdir(folder, { recursive: true });
const browser = await chromium.launch({ headless: true, ...(process.env.SGS_BROWSER?.includes('\\') || process.env.SGS_BROWSER?.includes('/') ? { executablePath: process.env.SGS_BROWSER } : { channel: process.env.SGS_BROWSER || 'chrome' }) });
try {
  const { page, events, requests, errors } = await offlineStatsPage(browser);
  const { host, agree } = resultsOffer(page),
    stats = page.locator('[data-shr-stats]');
  const training = host.getByRole('button', { name: '同意战绩与 AI 训练', exact: true });
  const stop = async () => assert.deepEqual(await page.evaluate(() => window.demo.end()), [0, 0, 0]);
  const records = () => events.filter((m) => m.training);
  const advance = async (n) => {
    for (let i = 0; i < n; i++) {
      await page.clock.runFor(3200);
      await page.waitForTimeout(65);
    }
  };
  await page.clock.install({ time: new Date('2026-12-22T06:00:00Z') });
  await loadTest(page, pkg);
  await training.waitFor();
  await training.evaluate((b) => b.click());
  await page.evaluate(() => window.demo.fight());
  await advance(1);
  assert.equal(await host.count(), 0);
  await page.evaluate(() => window.demo.map());
  await advance(1);
  await training.waitFor();
  assert.equal(requests.length, 0);
  if (folder) await page.screenshot({ path: resolve(folder, 'ai-choice.png') });
  await training.click();
  await stats.locator('.shr-numbers').filter({ hasText: '上次成功' }).waitFor({ state: 'attached' });
  assert.equal(records().length, 0);
  await stop();
  // Training must also run from the core alone, including with settings unmounted.
  await loadTest(page, null);
  await stats.locator('.shr-numbers').filter({ hasText: '上次成功' }).waitFor({ state: 'attached' });
  assert.equal(await host.count(), 0);
  await page.evaluate(() => {
    window.demo.closeSettings();
    window.demo.map();
  });
  assert.equal(await stats.count(), 0);
  await page.clock.runFor(850);
  await page.evaluate(() => {
    window.demo.reward();
    window.demo.fight(10);
    window.demo.solo('888000200');
    window.demo.rank('888000201');
    window.demo.rank('888000201');
    window.demo.lord('888000202', true, false);
    window.demo.lord('888000203', false, true);
  });
  await advance(16);
  const grouped = new Map();
  for (const m of records()) {
    assert.equal(m.notice, trainingRevision);
    assert.equal(m.token, events[0].token);
    if (!grouped.has(m.ref)) grouped.set(m.ref, []);
    grouped.get(m.ref)[m.index] = m;
  }
  assert.equal(grouped.size, 4);
  assert(records().length > 4);
  const summary = [];
  for (const chunks of grouped.values()) {
    const { total, mode, seat, outcome } = chunks[0];
    assert.equal(total, chunks.length);
    const rows = chunks.flatMap((c) => c.events);
    for (const type of [1, 2, 4, 5, 6, 7, 8, 9, 12])
      assert(
        rows.some((row) => row[0] === type),
        'missing ' + type
      );
    assert.deepEqual(rows[0], [1, seat]);
    assert.deepEqual(rows.at(-1).slice(0, 3), [12, seat, outcome]);
    const has = (...expected) => rows.some((r) => JSON.stringify(r) === JSON.stringify(expected));
    const other = seat === 0 ? 1 : 0;
    assert(has(13, other, 71) && has(14, other, 81));
    assert(has(11, 255, 255, 3, 2, 1, 57) && has(11, 255, 255, 5, 2, 1));
    for (const [src, dst, id] of [
      [5, 2, 67],
      [1, 3, 68],
      [5, 6, 69],
      [5, 7, 70],
    ])
      assert(has(11, 255, 255, src, dst, 1, id));
    assert.equal(rows.filter((r) => r[0] === 11 && r[3] === 5 && r[4] === 2 && r.length === 6).length, 2);
    assert(has(11, 255, 255, 2, 5, 1));
    assert(!rows.some((r) => r[0] === 4 && r[1] !== seat));
    assert.equal(rows.filter((r) => r[0] === 18).length, mode === 1 ? 1 : 0);
    assert.equal(rows.filter((r) => r[0] === 19).length, mode === 35 ? 1 : 0);
    if (mode === 1) assert(has(18, seat, 2079, 2079, 2070, 2013));
    if (mode === 35) assert(has(19, seat, 2));
    if (mode === 1) {
      assert(has(15, seat, 6, 1, 4084));
      assert(has(16, seat, 1, 2012) && has(16, seat, 2, 999) && has(16, seat, 3, 881));
    } else if (mode === 26) {
      assert(has(17, seat, 21, 22) && has(2, other, 0));
      assert(rows.some((r) => r[0] === 2 && r[1] === other && r[2] > 0));
    } else assert(has(17, seat, 31, 32));
    summary.push([mode, seat, outcome]);
  }
  assert.deepEqual(summary.sort(), [
    [1, 0, 0],
    [26, 0, 0],
    [35, 1, 1],
    [35, 2, 0],
  ]);
  assert(!/PERSONAL_SAMPLE|978632155|PRIVATE_FIELD|22558891|88800020|88881[1-5]/.test(JSON.stringify(records())));
  await page.evaluate(() => window.demo.remount());
  await openStats(page);
  await stats.getByText('今日已收 4 局', { exact: false }).waitFor();
  await stats.getByText('停止并撤回统计').click();
  await stats.getByRole('button', { name: '确认撤回', exact: true }).click();
  await stats.getByText('服务器已确认撤回', { exact: false }).waitFor();
  const after = requests.length;
  await page.evaluate(() => window.demo.fight());
  await advance(2);
  assert.equal(requests.length, after);
  await stats.getByText('设置三项战绩上报').click();
  await agree.click();
  await advance(2);
  await page.evaluate(() => window.demo.fight());
  await advance(3);
  assert.equal(records().length, [...grouped.values()].flat().length);
  const old = records().length;
  const upgrade = stats.getByText('设置 AI 训练记录');
  await upgrade.click();
  assert.equal(await host.locator('h2').innerText(), '同时分享对局用于 AI 训练？');
  await page.keyboard.press('Escape');
  await upgrade.click();
  await training.click();
  await advance(2);
  await page.evaluate(() => window.demo.fight());
  await advance(4);
  assert(records().length > old);
  assert.deepEqual(errors, []);
  await stop();
  const partner = await offlineStatsPage(browser);
  const game = await loadTest(partner.page, null, 'microclient', undefined, true);
  const dialog = resultsOffer(game);
  await dialog.agree.waitFor();
  assert.equal(partner.requests.length, 0);
  await dialog.agree.click();
  await game.locator('.shr-numbers').filter({ hasText: '上次成功' }).waitFor({ state: 'attached' });
  assert(partner.events.some((m) => m.platform === 'microclient'));
  assert(!partner.events.some((m) => m.training));
  assert.deepEqual(partner.errors, []);
  assert.deepEqual(await game.evaluate(() => window.demo.end()), [0, 0, 0]);
  console.log('PASS isolated 4399 portal with embedded Classic game frame and results-only consent');
  console.log(
    'PASS core-only training with settings unmounted, three modes, four records, split transport, consent, reload, opt-out, withdrawal, upgrade. Network mocked.'
  );
} finally {
  await browser.close();
}
