import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { bundlePlugin, makePluginPackage } from './plugin-packages.mjs';

const pkg = await makePluginPackage(await bundlePlugin('shanhe-run'));
const browser = await chromium.launch({ headless: true, ...(process.env.SGS_BROWSER?.includes('\\') || process.env.SGS_BROWSER?.includes('/') ? { executablePath: process.env.SGS_BROWSER } : { channel: process.env.SGS_BROWSER || 'chrome' }) });
try {
  const page = await browser.newPage({ viewport: { width: 380, height: 780 } });
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  await page.setContent('<meta charset="utf-8"><style>body{background:#17232b;color:#f6ebd7;--sgs-raised:#23333e;--sgs-border:#57626a;--sgs-accent:#e3b76b;--sgs-text:#f6ebd7;padding:12px}</style><main></main>');
  await page.evaluate(code => {
    const plugin = new Function(code)(), stage = {}, proxy = { ConnectedSucess1: true };
    const wm = { WindowInstanceDict: new Map() }, dispatcher = { _events: { OPEN_WINDOW: { caller: wm } } };
    const scene = { SceneName: 'RogueLikeBigMapScene', parent: stage, PveMgr: {
      SeasonVo: { seasonId: 6 }, NowDiffType: 0, NowDiffId: 1, CommonData: { power: 0 }, IsRogueLikeDiffOpen: () => true,
    }, startBtn: {}, joinBtnClick() { throw Error('unexpected start'); } };
    window.Laya = { stage }; window.GameContext = { IsPveRoguelike: true, IsPvpRoguelike: false };
    const cleanup = [];
    window.dispose = () => cleanup.reverse().forEach(fn => fn());
    plugin.activate({ window, document, scope: { add(fn) { cleanup.push(fn); return fn; } },
      game: { getScene: () => scene, getDispatcher: () => dispatcher, getServerProxy: () => proxy, getSelf: () => ({ ClientId: 17 }) },
      ui: { registerPanel(p) { p.render(document.querySelector('main')); } } });
    window.ready = () => { scene.PveMgr.CommonData.power = 1; };
  }, pkg.code);
  const root = page.locator('.shr');
  assert.equal(await root.locator('[name=unit]').inputValue(), 'battle');
  assert.equal(await root.locator('[name=target]').inputValue(), '1');
  if (process.argv[2]) await root.screenshot({ path: process.argv[2] });
  await root.locator('button[data-live]').focus();
  await page.keyboard.press('Enter');
  assert.match(await root.innerText(), /不足/);
  await page.evaluate(() => window.ready());
  await root.locator('[name=heroes]').fill('甲，25');
  await root.locator('[name=missing]').selectOption('limit');
  assert.equal(await root.locator('[name=swaps]').isVisible(), true);
  await root.locator('button[data-live]').focus();
  await page.keyboard.press('Space');
  assert.ok(await root.locator('[name=unit]').isDisabled());
  await page.keyboard.press('Enter');
  assert.match(await root.innerText(), /手动停止/);
  await page.setViewportSize({ width: 300, height: 520 });
  assert.equal(await page.evaluate(() => document.body.scrollWidth <= innerWidth), true);
  await page.evaluate(() => window.dispose());
  assert.equal(await root.count(), 0);
  assert.deepEqual(errors, []);
  console.log('OK: package render, start/stop with keyboard, refresh cap, 300px layout, cleanup');
} finally { await browser.close(); }
