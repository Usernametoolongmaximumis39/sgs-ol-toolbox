import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const output = 'test-results/shanhetu-settlement';
const cachedClient = process.env.SGS_SHANHETU_SETTLEMENT_CLIENT;
await mkdir(output, { recursive: true });
const bundle = (await build({
  stdin: {
    contents: `
      import { ResourceScope } from './src/core/resources.js';
      import { createRogueResultDismiss } from './src/plugins/shanhetu/native-windows.js';
      window.mountResultDismiss = dispatcher => {
        const scope = new ResourceScope();
        const refresh = createRogueResultDismiss({ window, scope, game: { getDispatcher: () => dispatcher } });
        refresh();
        return () => scope.dispose();
      };
    `,
    resolveDir: process.cwd(),
  },
  bundle: true, write: false, format: 'iife',
})).outputFiles[0].text;

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio'] });
const entry = 'https://web.sanguosha.com/220/h5_2/index_210000.php';
const report = [];
try {
  for (const viewport of [{ width: 1632, height: 955 }, { width: 1280, height: 720 }]) {
    const context = await browser.newContext({ viewport });
    await context.routeWebSocket('**/*', socket => socket.close());
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (cachedClient && url.pathname === '/220/h5_2/sgsGame_a.sgs') return route.fulfill({ path: cachedClient });
      return url.protocol === 'https:' && /(?:^|\.)sanguosha\.com$/i.test(url.hostname) && route.request().method() === 'GET'
        ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    assert.equal((await page.goto(entry, { waitUntil: 'domcontentloaded' })).status(), 200);
    await page.waitForFunction(() => {
      if (!window.Laya?.stage || !Laya.ClassUtils.getClass('RogueLike1v1ZhanJiWindow')) return false;
      const queue = [Laya.stage];
      for (const node of queue) {
        if (node.SceneName === 'LoginScene' && node.initialized) { window.login = node; return true; }
        queue.push(...(node._children || []));
      }
      return false;
    });
    await page.evaluate(() => {
      const name = 'RogueLike1v1ZhanJiWindow';
      const manager = Object.values(login.ged._events).flat().map(record => record?.caller)
        .find(owner => typeof owner?.GetWindowData === 'function' && typeof owner.GetWindow === 'function');
      const win = manager.GetWindow(name, false);
      const base = Object.getPrototypeOf(Laya.ClassUtils.getClass(name).prototype);
      window.calls = [];
      window.result = win;
      // Load the original art and Laya input tree. The fixture supplies only
      // a result marker and records callbacks instead of leaving a real game.
      win.onClickClose = () => calls.push(['close']);
      win.onShowShare = () => calls.push(['share']);
      win.enterWindow = function () { base.enterWindow.call(this); this.msgGameOver = {}; };
      window.events = [];
      login.ged.A(name, {});
    });
    await page.waitForFunction(() => result.baseInfoSp?.textureList?.some(item => {
      return [item._events?.click].flat().some(handler => handler?.caller === result && handler.method === result.onClickClose);
    }), null, { timeout: 15000 });
    await page.evaluate(() => {
      const layers = [login.ged, ...Object.values(login.ged._events).flat().map(entry => entry?.caller)];
      layers.find(layer => typeof layer?.HideConfirmWin === 'function')?.HideConfirmWin();
    });
    const info = await page.evaluate(() => {
      const w = result;
      const nodes = { window: w, modal: w.modalBg, content: w.contentSprite, base: w.baseInfoSp, result: w.resultSp, share: w.shareBtn };
      const identify = node => Object.entries(nodes).find(([, target]) => target === node)?.[0] ?? node?.name ?? node?.constructor?.name;
      for (const [label, node] of Object.entries(nodes)) node?.on(Laya.Event.CLICK, {}, event => events.push([label, identify(event.target), event.stageX, event.stageY]));
      const closeTarget = w.baseInfoSp.textureList.find(node =>
        [node._events?.click].flat().some(handler => handler?.caller === w && handler.method === w.onClickClose));
      const again = w.againBtn;
      again.on(Laya.Event.CLICK, {}, () => calls.push(['again']));
      const canvas = Laya.Render.canvas.getBoundingClientRect();
      const targets = { middle: [w.width / 2, w.height * .64], upper: [w.width * .85, w.height * .15],
        lowerLeft: [w.width * .10, w.height * .94], hint: [closeTarget.x + closeTarget.width / 2, closeTarget.y + closeTarget.height / 2],
        again: [again.x + again.width / 2, again.y + again.height / 2], share: [w.shareBtn.x + w.shareBtn.width / 2, w.shareBtn.y + w.shareBtn.height / 2] };
      const clicks = Object.fromEntries(Object.entries(targets).map(([key,[x,y]]) => {
        const p = w.baseInfoSp.localToGlobal(new Laya.Point(x,y));
        return [key,[canvas.left + p.x / Laya.stage.width * canvas.width, canvas.top + p.y / Laya.stage.height * canvas.height]];
      }));
      return { dimensions: [w.width, w.height], closeTarget: [closeTarget.x, closeTarget.y, closeTarget.width, closeTarget.height], clicks };
    });
    const checkClicks = async () => {
      const samples = {};
      for (const [name, [x, y]] of Object.entries(info.clicks)) {
        await page.evaluate(() => { result.msgGameOver = {}; });
        await page.mouse.click(x, y, { delay: 50 });
        samples[name] = await page.evaluate(() => ({ events: events.splice(0), calls: calls.splice(0).flat() }));
      }
      return samples;
    };
    const stock = await checkClicks();
    assert.deepEqual(stock.hint.calls, ['close']);
    assert.deepEqual(stock.again.calls, ['close', 'again']);
    assert.deepEqual(stock.share.calls, ['share']);
    assert.ok(stock.middle.events.length > 0, 'native canvas accepted the pointer');
    await page.addScriptTag({ content: bundle });
    await page.evaluate(() => { window.stopDismiss = mountResultDismiss(login.ged); });
    const fixed = await checkClicks();
    for (const name of ['upper', 'middle', 'lowerLeft', 'hint']) {
      assert.deepEqual(fixed[name].calls, ['close'], `${viewport.width} ${name}`);
    }
    assert.deepEqual(fixed.again.calls, stock.again.calls);
    assert.deepEqual(fixed.share.calls, stock.share.calls);
    await page.evaluate(() => { result.shareMaskSp.visible = true; });
    await page.mouse.click(...info.clicks.middle, { delay: 50 });
    assert.deepEqual(await page.evaluate(() => calls.splice(0)), []);
    await page.evaluate(() => { result.shareMaskSp.visible = false; stopDismiss(); });
    await page.mouse.click(...info.clicks.middle, { delay: 50 });
    assert.deepEqual(await page.evaluate(() => calls.splice(0).flat()), stock.middle.calls);
    assert.deepEqual(errors, []);
    const screenshot = `${output}/result-${viewport.width}.png`;
    await page.screenshot({ path: screenshot });
    report.push({ viewport, info, stock, fixed, screenshot });
    await context.close();
  }
  await writeFile(`${output}/report.json`, JSON.stringify({ passed: true, report }, null, 2));
  console.log(`山河图 1v1 原生结算点击演练通过 ${output}/report.json`);
} finally { await browser.close(); }
