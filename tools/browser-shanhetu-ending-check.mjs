import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { openSettlementClient } from './shanhetu-settlement-client.mjs';

const output = 'test-results/shanhetu-ending';
await mkdir(output, { recursive: true });
const bundle = (await build({
  stdin: { resolveDir: process.cwd(), contents: `
    import { ResourceScope } from './src/core/resources.js';
    import { createRogueEndingDismiss } from './src/plugins/shanhetu/native-windows.js';
    window.mountEnding = dispatcher => {
      const scope = new ResourceScope();
      const refresh = createRogueEndingDismiss({ scope, window, game: { getDispatcher: () => dispatcher } });
      refresh(); refresh();
      return () => scope.dispose();
    };` },
  bundle: true, write: false, format: 'iife',
})).outputFiles[0].text;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio'] });
const samples = [];
try {
  for (const viewport of [{ width: 1842, height: 929 }, { width: 1280, height: 720 }]) {
    const { context, page, errors } = await openSettlementClient(browser, viewport, 'RogueZhanJiWindow');
    await page.evaluate(() => {
      const name = 'RogueZhanJiWindow';
      const manager = Object.values(login.ged._events).flat().map(h => h?.caller).find(m => typeof m?.GetWindowData === 'function' && m.GetWindow);
      const w = window.result = manager.GetWindow(name, false);
      const base = Object.getPrototypeOf(Laya.ClassUtils.getClass(name).prototype);
      window.advances = 0;
      // Supply an ending without an account or a real game-over message.
      // Keep its original layout, textures, footer dispatch and closeView.
      w.enterWindow = function () {
        base.enterWindow.call(this);
        this.resultData = { resultId: 3, bWin: true, score: 1234 };
        window.showArt = (callback = () => window.advances++) => this.mulEndingView.ShowResultInfo(this.resultData, callback);
        showArt();
      };
      login.ged.A(name, {});
    });
    await page.waitForFunction(() => {
      const v = result.mulEndingView;
      return v?.endingVo?.EndingName === '商贾之魁' && v.bg.texture?.width > 700 && v.titleImg.texture?.width > 100;
    });
    const info = await page.evaluate(() => {
      Object.values(login.ged._events).flat().map(h => h?.caller).find(m => typeof m?.HideConfirmWin === 'function')?.HideConfirmWin();
      const v = result.mulEndingView, b = v.bg, btn = v.closeBtn;
      const canvas = Laya.Render.canvas.getBoundingClientRect();
      function client(x, y) {
        const p = v.localToGlobal(new Laya.Point(x, y));
        return [canvas.x + p.x / Laya.stage.width * canvas.width, canvas.y + p.y / Laya.stage.height * canvas.height];
      }
      return { nativeHint: v.closeTxt.text, footerHeight: btn.height, name: v.endingVo.EndingName,
        points: { center: client(v.width / 2, v.height / 2),
          right: client(b.x + b.width * .95, b.y + b.height * .45),
          footer: client(btn.x + btn.width / 2, btn.y + btn.height / 2) } };
    });
    const screenshot = `${output}/ending-${viewport.width}.png`;
    await page.evaluate(() => new Promise(resolve => Laya.timer.frameOnce(3, null, resolve)));
    await page.screenshot({ path: screenshot });
    const check = async point => {
      await page.evaluate(() => { window.advances = 0; showArt(); });
      await page.mouse.click(...info.points[point], { delay: 40 });
      return page.evaluate(() => ({ advances, artVisible: result.mulEndingView.visible, windowOpen: !!result.parent }));
    };
    const stays = { advances: 0, artVisible: true, windowOpen: true };
    const advancesOnce = { advances: 1, artVisible: false, windowOpen: true };
    const stock = {};
    for (const point of Object.keys(info.points)) stock[point] = await check(point);
    assert.deepEqual(stock.center, stays);
    assert.deepEqual(stock.right, stays);
    assert.deepEqual(stock.footer, advancesOnce);
    await page.addScriptTag({ content: bundle });
    await page.evaluate(() => { window.stopEnding = mountEnding(login.ged); });
    const fixed = {};
    for (const point of Object.keys(info.points)) {
      fixed[point] = await check(point);
      assert.deepEqual(fixed[point], advancesOnce, `${viewport.width} ${point}`);
    }
    await page.mouse.click(...info.points.center);
    assert.equal(await page.evaluate(() => advances), 1, 'second click does not advance the score sheet');
    await page.evaluate(() => {
      const v = result.mulEndingView;
      const cover = window.cover = v.addChild(new Laya.Sprite());
      cover.size(v.width, v.height); cover.mouseEnabled = true;
      cover.on('click', cover, () => { window.childClicked = true; });
    });
    assert.deepEqual(await check('center'), stays);
    assert.equal(await page.evaluate(() => window.childClicked), true);
    await page.evaluate(() => { cover.destroy(); stopEnding(); });
    assert.deepEqual(await check('center'), stays);
    assert.deepEqual(await check('footer'), advancesOnce);
    // Exercise the client's real next step once with animation resources.
    await page.evaluate(() => {
      window.stopEnding = mountEnding(login.ged);
      const after = result.afterPlayEffect;
      result.afterPlayEffect = function () { after.call(this); window.finished = true; };
      showArt(result.playAllEffect.bind(result));
    });
    await page.mouse.click(...info.points.center);
    await page.waitForFunction(() => window.finished === true, null, { timeout: 20000 });
    assert.equal(await page.evaluate(() => !result.mulEndingView.visible && !!result.parent), true);
    assert.deepEqual(errors, []);
    samples.push({ viewport, info, stock, fixed, nativeAnimationFinished: true, screenshot });
    await context.close();
  }
  await writeFile(`${output}/report.json`, JSON.stringify({ passed: true, samples }, null, 2));
  console.log(`山河图结局插画点击演练通过 ${output}/report.json`);
} finally { await browser.close(); }
