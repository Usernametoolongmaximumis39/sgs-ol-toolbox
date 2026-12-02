import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { THEMES } from '../src/core/theme-palettes.js';

const output = path.resolve('test-results/shanhetu-first-move');
const engine = process.env.SGS_LAYA_CORE || path.join(process.env.TEMP, 'sgsres/game/laya.core.min.js');
const fixture = await build({
  entryPoints: ['tests/fixtures/shanhetu-browser.js'], bundle: true, write: false, format: 'iife', globalName: 'ShanheCheck',
});
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 850 } });
const host = page.locator('[data-sgs-toolbox=core]');
const errors = [], screenshots = [];
page.on('pageerror', error => errors.push(error.message));
page.setDefaultTimeout(12000);
async function capture(name) {
  const file = path.join(output, name + '.png');
  await page.screenshot({ path: file });
  screenshots.push(file);
}

function mapHasFirstMove(expected) {
  const names = new Map([[101, []], [102, []]]);
  function walk(node, city) {
    const id = /^shanhe-(?:detail-)?card-(10[12])$/.exec(node.name || '');
    if (id) city = Number(id[1]);
    if (city && node._shanheKind === 'name') names.get(city).push(node.text);
    for (let index = 0; index < node.numChildren; index++) walk(node.getChildAt(index), city);
  }
  walk(Laya.stage, null);
  const [fight, event] = names.values();
  return fight.some(text => text.startsWith('魏延') && !text.includes('奋勇') && text.includes('先行') === expected)
    && fight.some(text => text.includes('奋勇') && !text.includes('先行'))
    && event.some(text => text.includes('赵云') && text.includes('先行') === expected);
}

try {
  const url = 'http://127.0.0.1:17321/shanhe-first-move-check';
  await page.route('**/*', route => route.request().url() === url
    ? route.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><html><body style="margin:0;background:#182421"></body></html>' })
    : route.abort());
  await page.goto(url);
  await page.addScriptTag({ path: engine });
  await page.addScriptTag({ content: fixture.outputFiles[0].text });
  await page.evaluate(() => {
    ShanheCheck.setup();
    const scene = shanheFixture.demo.scene, map = scene.cityView;
    scene.size(1200, 850);
    map.size(1100, 740);
    map.scrollRect = new Laya.Rectangle(0, 0, 1100, 740);
    map.cityItemDic.forEach((id, city) => {
      city.CityId = id;
      city.cityImg.textureWidth = city.width;
      city.cityImg.textureHeight = city.height;
    });
  });
  await page.addScriptTag({ path: 'release/market/dev/app.js' });
  await host.locator('.sh-chapter').waitFor();

  const regular = host.locator('[data-key=node-101]');
  const event = host.locator('[data-key=node-102]');
  const regularSummary = regular.locator('summary');
  const eventSummary = event.locator('summary');
  await page.waitForFunction(mapHasFirstMove, true);
  assert.match(await regularSummary.textContent(), /魏延（先行）/);
  assert.match(await eventSummary.textContent(), /赵云（先行）/);

  const setPanelSize = (width, offset) => host.evaluate((node, { width, offset }) => {
    Object.assign(node.style, { width: width + 'px', left: 1190 - width + 'px', top: '20px', right: 'auto' });
    node.style.setProperty('--sgs-font-offset', offset + 'px');
  }, { width, offset });
  for (const width of [248, 280, 420]) {
    for (const offset of [-2, -1, 0, 2]) {
      await setPanelSize(width, offset);
      assert.equal(await host.locator('.content').evaluate(node => node.scrollWidth <= node.clientWidth), true);
    }
    await capture('map-' + width);
  }

  await regularSummary.click();
  await eventSummary.click();
  assert.deepEqual(await regular.locator('.sh-general > b').allTextContents(), ['魏延（先行）', '魏延·奋勇 · 2阶段']);
  assert.deepEqual(await event.locator('.sh-general > b').allTextContents(), ['赵云（先行）']);
  await capture('details-420');

  await page.evaluate(theme => {
    const { themes } = window[Symbol.for('sgs.ol.toolbox.core')];
    if (!themes.list().some(item => item.id === theme.id)) themes.register(theme, 'themes');
    themes.select(theme.id);
    Laya.stage.bgColor = '#eee9dc';
    document.body.style.background = '#eee9dc';
  }, THEMES.find(theme => theme.id === 'themes.ricepaper'));
  await setPanelSize(248, 2);
  await page.setViewportSize({ width: 1200, height: 460 });
  const firstEnemy = event.locator('.sh-general > b');
  await firstEnemy.scrollIntoViewIfNeeded();
  assert.equal(await host.getAttribute('data-theme-scheme'), 'light');
  assert.equal(await host.locator('.content').evaluate(node => node.scrollTop > 0 && node.scrollWidth <= node.clientWidth), true);
  await capture('details-light-low-248');

  await page.setViewportSize({ width: 1200, height: 850 });
  await page.evaluate(() => {
    const { manager } = shanheFixture;
    manager.allDatas.seasonData.difficulty = 1;
    manager.event('CLIENT_ROGUE_ALL_DATA_REP');
  });
  await page.waitForFunction(mapHasFirstMove, false);
  assert.doesNotMatch(await regular.textContent(), /先行/);
  assert.doesNotMatch(await event.textContent(), /先行/);
  await capture('map-ineligible');
  assert.deepEqual(errors, []);
  await writeFile(path.join(output, 'browser-report.json'), JSON.stringify({
    checks: ['普通战斗与奇遇战斗的地图和侧栏标识', '变身阶段不重复标注', '切换到不满足先行条件的难度后移除标识', '三档宽度、四档字号、浅深主题和低高度滚动'],
    screenshots, errors, environment: 'Chromium 和 Laya，本地模拟对局',
  }, null, 2));
} catch (error) {
  await page.screenshot({ path: path.join(output, 'failure.png') });
  console.error(await page.evaluate(() => {
    const cards = [];
    function walk(node) {
      if (/shanhe|toolbox/.test(node.name || '')) cards.push([node.name, node._shanheAccessibleText]);
      for (let index = 0; index < node.numChildren; index++) walk(node.getChildAt(index));
    }
    if (window.Laya?.stage) walk(Laya.stage);
    return cards;
  }));
  throw error;
} finally {
  await browser.close();
}
