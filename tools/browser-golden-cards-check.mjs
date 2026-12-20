// Run from the repository root with Playwright Chromium or SGS_BROWSER_PATH.
// Defaults to the pinned repository. Set SGS_GOLDEN_ASSETS to test local files instead.
// Only the game hand and the final Laya texture upload are simulated.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { root, regularIndex, extendedIndex, pages, regularPreview, extendedPreview, backAsset } from '../src/plugins/card-styles-extra/golden/resources.js';
import { basename, resolve } from 'node:path';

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
try {
  const files = new Set([regularIndex, extendedIndex, ...pages, backAsset, regularPreview, extendedPreview].map(spec => spec.url));
  const page = await browser.newPage({ viewport: { width: 840, height: 780 }, reducedMotion: 'reduce' });
  const errors = [], requests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('requestfailed', req => {
    if (files.has(req.url())) console.log('Request failed', basename(req.url()), req.failure()?.errorText);
  });
  page.on('response', res => {
    if (files.has(res.url())) console.log('Asset response', basename(res.url()), res.status());
  });
  await page.route('https://example.org/', route => route.fulfill({ contentType: 'text/html', body: '<body></body>' }));
  const damage = new Set([pages[0].url, backAsset.url]);
  await page.route(root + '**', async route => {
    const url = route.request().url();
    requests.push(url);
    assert.equal(route.request().headers().range, undefined, 'avoid duplicate range transfers for external pages');
    if (!files.has(url)) return route.abort();
    if (damage.delete(url)) return route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, body: 'damaged' });
    if (!process.env.SGS_GOLDEN_ASSETS) return route.continue();
    return route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' },
      path: resolve(process.env.SGS_GOLDEN_ASSETS, basename(url)) });
  });
  await page.goto('https://example.org/');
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
    assert.equal(await button.locator('img').count(), 0);
    assert.match(await button.innerText(), /MiB|KiB/);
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
  assert.deepEqual(requests, []);
  assert.match(await host.locator('.card-style-workshop').innerText(), /dafeiyu-6668\/sgs-golden-cards/);
  await option('back', regular).press('Space');
  const retryBack = host.getByRole('button', { name: '重新加载卡背' });
  await retryBack.waitFor();
  assert.deepEqual(await state(), [false, false, false, false]);
  await retryBack.click();
  await page.waitForFunction(() => check.hand[3].bmpFace.texture !== check.original);
  assert.deepEqual(await state(), [false, false, false, true]);
  assert.deepEqual(requests, [backAsset.url, backAsset.url]);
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
  const loaded = async count => {
    await page.waitForFunction(() => {
      const entry = check.registry.atlases.get(check.registry.selection.face);
      return entry && !entry.loading;
    }, null, { timeout: 485000 });
    const result = await page.evaluate(() => {
      const entry = check.registry.atlases.get(check.registry.selection.face);
      return { count: entry.data?.frames.size, error: entry.error };
    });
    assert.equal(result.count, count, result.error || 'unexpected number of decoded frames');
  };
  await loaded(135);
  assert.deepEqual(await state(), [true, false, false, true]);
  const before = requests.length;
  await option('back', '').click();
  assert.deepEqual(await state(), [true, false, false, false]);
  await option('back', regular).click();
  await page.waitForFunction(() => check.hand[3].bmpFace.texture !== check.original);
  assert.deepEqual(requests.slice(before), [backAsset.url], 'changing only the back must not reload face pages');
  await page.evaluate(id => {
    check.oldPages = [...check.registry.atlases.get(id).data.pages];
    check.oldFace = check.hand[0].bmpFace.texture;
    check.oldBack = check.hand[3].bmpFace.texture;
  }, regular);
  const switching = requests.length;
  await option('face', extended).click();
  await loaded(221);
  assert.deepEqual(new Set(requests.slice(switching)), new Set([
    extendedIndex.url, extendedPreview.url, ...pages.slice(5).map(spec => spec.url),
  ]), 're-use the five verified common sheets');
  assert.deepEqual(await state(), [true, true, false, true]);
  assert.equal(await option('back', regular).getAttribute('aria-pressed'), 'true');
  assert.deepEqual(new Set(requests), files);
  await option('face', extended).locator('img').evaluate(img => img.decode());
  assert.equal(damage.size, 0);
  const result = await page.evaluate(() => ({
    atlases: [...check.registry.atlases.keys()],
    disposed: check.oldPages.every(p => p.width === 0 && p.height === 0),
    faceDestroyed: check.oldFace.destroyed,
    backUnchanged: check.oldBack === check.hand[3].bmpFace.texture && !check.oldBack.destroyed,
  }));
  assert.deepEqual(result, { atlases: [extended], disposed: true, faceDestroyed: true, backUnchanged: true });
  console.log(process.env.SGS_GOLDEN_ASSETS ? 'Local fixture' : 'Live GitHub', files.size, result);
  await option('face', '').click();
  assert.equal(await page.evaluate(() => check.registry.atlases.size), 0);
  assert.deepEqual(await state(), [false, false, false, true]);
  await option('back', '').click();
  assert.deepEqual(await state(), [false, false, false, false]);
  assert.equal(await page.evaluate(() => check.registry.pictures.size), 0);
  await page.evaluate(() => check.scope.dispose());
  assert.deepEqual(errors, []);
  console.log('Golden workshop passed: 135/221, independent back, on-demand downloads, corruption/retry, native restore.');
} finally {
  await browser.close();
}
