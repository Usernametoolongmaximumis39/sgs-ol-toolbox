// Run from the repository root with Playwright Chromium or SGS_BROWSER_PATH.
// Exercise the real workshop, registry, digest checks and PNG decoder offline.
// Only the game hand and the final Laya texture upload are simulated.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { regularIndex, extendedIndex, pages } from '../src/plugins/card-styles-extra/golden/resources.js';
import { cardAssetPath } from './public-card-assets.mjs';
import { createMarketServer } from './market-server.mjs';

const bundle = await build({ stdin: { contents: `
  export { CardStyleRegistry } from './src/core/card-styles.js';
  export { ResourceScope } from './src/core/resources.js';
  export { Settings } from './src/core/storage.js';
  export { createShell } from './src/ui/shell.js';
  export { ThemeRegistry, BLACK_GOLD } from './src/core/themes.js';
  export { FLOW_THEMES } from './src/plugins/themes-flow/palettes.js';
  export { activate } from './src/plugins/card-styles-extra/index.js';`, resolveDir: process.cwd() },
  bundle: true, write: false, format: 'iife', globalName: 'Golden',
  define: { __SGS_TOOLBOX_DEVELOPMENT__: 'true', __SGS_TOOLBOX_EDITION__: '"dev"' } });
const regular = 'card-styles-extra.golden', extended = regular + '-extended';
const browser = await chromium.launch({ executablePath: process.env.SGS_BROWSER_PATH, headless: true });
let market;
try {
  market = await createMarketServer();
  const origin = market.url + '/';
  const files = new Set([regularIndex, extendedIndex, ...pages].map(spec => origin + cardAssetPath(spec.url)));
  const served = new Set();
  market.server.on('request', (req, res) => {
    if (req.url.startsWith('/card-art/')) res.on('finish', () => {
      if (res.statusCode === 200) served.add(market.url + req.url);
    });
  });
  const page = await browser.newPage({ viewport: { width: 840, height: 780 }, reducedMotion: 'reduce' });
  const errors = [], requests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', req => { if (req.url().includes('/card-art/')) requests.push(req.url()); });
  // Only the corrupt response is injected. All successful responses must come
  // from the real market at the plugin's unmodified development URLs.
  await page.route(origin + cardAssetPath(pages[0].url), route => route.fulfill({ body: 'damaged' }), { times: 1 });
  await page.goto(origin + 'health');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.evaluate(() => {
    const { CardStyleRegistry, ResourceScope, Settings, createShell, ThemeRegistry, FLOW_THEMES } = Golden;
    const scope = new ResourceScope(), settings = new Settings(localStorage, 'golden-check:');
    window.Laya = {
      Texture2D: class { loadImageSource(image) { this.image = image; } },
      Texture: class { constructor(bitmap) { this.bitmap = bitmap; } destroy() { this.destroyed = true; } },
    };
    const original = {}, rank = {}, suit = {};
    const hand = ['Sha', 'AoZhanShaShan', 'Activity2026', ''].map(name => ({
      theCard: { ResName: name, IsEmpty: !name }, isNewCardUI: true,
      bmpFace: { texture: original }, bmpFace2: { visible: true }, bmpName: { visible: true },
      bmpNumber: { texture: rank }, bmpFlower: { texture: suit },
      getCardFaceBaseTexture() {}, updateNewCardFace() { this.bmpFace2.visible = true; },
      SetCardFace() { this.bmpFace.texture = original; this.updateNewCardFace(); },
    }));
    const game = { getSelfSeatUI: () => ({ cardContainer: { cardUis: hand } }) };
    const registry = new CardStyleRegistry({ window, document, game, settings, scope });
    Golden.activate({ core: { distribution: 'dev' }, cardStyles: {
      register: style => registry.register(style, 'card-styles-extra'),
    } });
    const shell = createShell({ window, document, scope, settings });
    const themes = new ThemeRegistry(settings, tokens => shell.applyTheme(tokens), FLOW_THEMES);
    shell.setHandlers({ cardStyles: registry, themes, manager: { list: () => [] }, market: () => null });
    window.check = { registry, shell, themes, scope, hand, original, rank, suit };
  });
  const host = page.locator('[data-sgs-toolbox="core"]');
  await host.locator('[data-category="manage"]').click();
  await host.getByRole('button', { name: '外观', exact: true }).click();
  await host.locator('[aria-controls="core-card-style-workshop"]').click();
  const option = (side, id) => host.locator(`[data-card-side="${side}"][data-card-style="${id}"]`);
  assert.equal(await option('face', 'card-styles-extra.gold').count(), 1);
  assert.equal(await option('back', extended).count(), 0);
  for (const button of [option('face', regular), option('face', extended), option('back', regular)]) {
    assert.equal(await button.getAttribute('aria-pressed'), 'false');
    await button.locator('img').evaluate(image => image.decode());
  }
  await mkdir('test-results', { recursive: true });
  for (const width of [248, 280, 420]) {
    await page.evaluate(width => {
      check.shell.host.style.width = width + 'px';
      const theme = width === 280 ? Golden.FLOW_THEMES.find(t => t.tokens.scheme === 'light') : Golden.BLACK_GOLD;
      check.themes.select(theme.id);
    }, width);
    assert(await host.locator('.card-style-choices').evaluateAll(nodes =>
      nodes.length >= 2 && nodes.every(node => node.clientWidth > 0 && node.scrollWidth <= node.clientWidth)));
    await option('face', extended).scrollIntoViewIfNeeded();
    await host.screenshot({ path: 'test-results/golden-' + width + '.png' });
  }
  const state = () => page.evaluate(() => check.hand.map(ui => {
    if (ui.bmpNumber.texture !== check.rank || ui.bmpFlower.texture !== check.suit) throw Error('rank/suit changed');
    const applied = ui.bmpFace.texture !== check.original;
    if (!ui.theCard.IsEmpty && ui.bmpName.visible === applied) throw Error('wrong overlay state');
    return applied;
  }));
  await option('back', regular).press('Space');
  await page.waitForFunction(() => check.hand[3].bmpFace.texture !== check.original);
  assert.deepEqual(await state(), [false, false, false, true]);
  assert.deepEqual(requests, []);
  await page.setViewportSize({ width: 840, height: 1350 });
  await option('back', regular).scrollIntoViewIfNeeded();
  await host.screenshot({ path: 'test-results/golden-back.png' });
  await page.setViewportSize({ width: 840, height: 500 });
  await option('face', regular).press('Enter');
  const retry = host.getByRole('button', { name: '重新加载卡面' });
  await retry.waitFor();
  assert.match(await page.evaluate(() => check.registry.status), /SHA-256/);
  assert.deepEqual(await state(), [false, false, false, true]);
  await retry.click();
  const loaded = count => page.waitForFunction(n =>
    check.registry.atlases.get(check.registry.selection.face)?.data?.frames.size === n, count);
  await loaded(135);
  assert.deepEqual(await state(), [true, false, false, true]);
  const before = requests.length;
  await option('back', '').click();
  assert.deepEqual(await state(), [true, false, false, false]);
  await option('back', regular).click();
  await page.waitForFunction(() => check.hand[3].bmpFace.texture !== check.original);
  assert.equal(requests.length, before, 'changing only the back must not reload face pages');
  await page.evaluate(id => {
    check.oldPages = [...check.registry.atlases.get(id).data.pages];
    check.oldFace = check.hand[0].bmpFace.texture;
    check.oldBack = check.hand[3].bmpFace.texture;
  }, regular);
  await option('face', extended).click();
  await loaded(221);
  assert.deepEqual(await state(), [true, true, false, true]);
  assert.equal(await option('back', regular).getAttribute('aria-pressed'), 'true');
  assert.deepEqual(new Set(requests), files);
  assert.deepEqual(served, files);
  const result = await page.evaluate(() => ({
    atlases: [...check.registry.atlases.keys()],
    disposed: check.oldPages.every(p => p.width === 0 && p.height === 0),
    faceDestroyed: check.oldFace.destroyed,
    backUnchanged: check.oldBack === check.hand[3].bmpFace.texture && !check.oldBack.destroyed,
  }));
  assert.deepEqual(result, { atlases: [extended], disposed: true, faceDestroyed: true, backUnchanged: true });
  console.log('Market files verified', served.size, result);
  await option('face', '').click();
  assert.equal(await page.evaluate(() => check.registry.atlases.size), 0);
  assert.deepEqual(await state(), [false, false, false, true]);
  await option('back', '').click();
  assert.deepEqual(await state(), [false, false, false, false]);
  await page.evaluate(() => check.scope.dispose());
  assert.deepEqual(errors, []);
  console.log('Golden workshop passed: 135/221, independent back, offline previews, corruption/retry, native restore.');
} finally {
  await browser.close();
  await market?.close();
}
