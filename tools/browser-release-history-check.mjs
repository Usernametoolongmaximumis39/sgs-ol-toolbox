// Offline test of the actual shell, compatibility package and keyboard controls.
// SGS_HISTORY_FIXTURE can point to a separate checkout of an older Lite core.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { bundlePlugin, makePluginPackage } from './plugin-packages.mjs';
import { FLOW_THEMES } from '../src/plugins/themes-flow/palettes.js';

const pkg = await makePluginPackage(await bundlePlugin('local.release-history'));
const browser = await chromium.launch({ executablePath: process.env.SGS_BROWSER_PATH, headless: true });
await mkdir('test-results', { recursive: true });
async function check(compat, microclient) {
  const cwd = compat && process.env.SGS_HISTORY_FIXTURE || process.cwd();
  const bundle = await build({ stdin: { contents: `
    export { createShell } from './src/ui/shell.js';
    export { Settings } from './src/core/storage.js';
    export { ResourceScope } from './src/core/resources.js';
    export { PluginManager } from './src/core/plugins.js';
    export { SessionJournal } from './src/core/session.js';
    export { CORE_VERSION } from './src/core/version.js';
    export { ThemeRegistry, BLACK_GOLD } from './src/core/themes.js';`, resolveDir: cwd },
    bundle: true, write: false, format: 'iife', globalName: 'Fixture',
    define: { __SGS_TOOLBOX_EDITION__: '"lite"', __SGS_TOOLBOX_MICROCLIENT__: String(microclient) } });
  const page = await browser.newPage({ viewport: { width: 800, height: 1000 }, reducedMotion: 'reduce' });
  const errors = [], unexpected = [];
  page.setDefaultTimeout(4500);
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    if (route.request().url() === 'http://localhost/') return route.fulfill({ contentType: 'text/html', body: '<body></body>' });
    unexpected.push(route.request().url()); return route.abort();
  });
  await page.goto('http://localhost/');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const current = await page.evaluate(async packet => {
    const { createShell, Settings, ResourceScope, PluginManager, SessionJournal, CORE_VERSION, ThemeRegistry } = Fixture;
    const scope = new ResourceScope(), settings = new Settings(localStorage, 'history-test:');
    const shell = createShell({ document, window, settings, scope });
    const themes = new ThemeRegistry(settings, tokens => shell.applyTheme(tokens));
    const rows = new Map();
    const manager = new PluginManager({ journal: new SessionJournal(), settings,
      store: { async list() { return [...rows.values()]; }, async put(row) { rows.set(row.id, structuredClone(row)); } },
      context: { window, document, settings, ui: shell, core: { version: CORE_VERSION, distribution: 'lite' } },
    });
    await manager.init();
    shell.setHandlers({ manager, market: () => null, themes });
    if (packet) await manager.install(packet);
    window.fixture = { shell, manager, scope, themes };
    return CORE_VERSION;
  }, compat ? pkg : null);
  const host = page.locator('[data-sgs-toolbox="core"]');
  await host.locator(compat ? '[data-category="info"]' : '[data-category="manage"]').click();
  const log = host.locator('.release-log');
  if (!compat) {
    await host.locator('[data-management-tab="settings"]').click();
    await log.locator(':scope > summary').press('Enter');
  }
  await log.locator('.rl-entry').first().waitFor();
  assert.match(await log.locator('.rl-overview').innerText(), /本版更新.*0\.6\./);
  assert.equal(await log.locator('.rl-tools').getAttribute('open'), null);
  assert.equal(await log.locator('.rl-tag').first().innerText(), '新增');
  for (const width of [248, 280, 420]) {
    await page.evaluate(px => { fixture.shell.host.style.width = px + 'px'; }, width);
    assert(await log.evaluate(n => n.scrollWidth <= n.clientWidth + 1), 'log fits ' + width);
    await host.screenshot({ path: `test-results/release-${compat ? 'package' : microclient ? 'micro' : 'settings'}-${width}.png` });
  }
  await page.evaluate(light => {
    fixture.themes.register(light, light.id.split('.')[0]);
    fixture.themes.select(light.id);
    fixture.shell.host.style.width = '280px';
  }, FLOW_THEMES.find(t => t.tokens.scheme === 'light'));
  assert(await log.evaluate(n => n.scrollWidth <= n.clientWidth + 1), 'light theme fits');
  await log.locator('[data-type="修复"]').press('Enter');
  assert.equal(await log.locator('.rl-tag').first().innerText(), '修复');
  await host.screenshot({ path: `test-results/release-${compat ? 'package' : microclient ? 'micro' : 'settings'}-light.png` });
  await log.locator('[data-type="修复"]').click();
  await log.locator('.rl-tools summary').press('Enter');
  const search = log.getByRole('searchbox');
  await search.waitFor();
  assert.equal(await log.getByLabel('对比到').inputValue(), current);
  if (current === '0.6.532') await log.locator('.rl-head button:last-child').click();
  else await log.getByLabel('从哪个版本').selectOption('0.6.532');
  assert.equal(await log.locator('.rl-title').count(), 2);
  await search.fill('晏如'); assert.equal(await log.locator('article').count(), 1);
  if (!compat && !microclient) {
    await host.locator('[data-management-tab="market"]').click();
    await search.waitFor();
    assert.equal(await search.inputValue(), '晏如');
    assert.equal(await host.locator('[data-core-upgrade]').count(), 1);
  }
  if (compat) {
    await page.evaluate(id => fixture.manager.uninstall(id), pkg.manifest.id);
    assert.equal(await log.count(), 0);
  }
  await page.evaluate(() => { fixture.manager.dispose(); fixture.scope.dispose(); });
  assert.deepEqual(errors, []); assert.deepEqual(unexpected, []);
  console.log(current, compat ? 'import' : microclient ? 'microclient' : 'settings + market', 'passed');
  await page.close();
}
try {
  await check(false, false);
  await check(true, false);
  await check(false, true);
} finally { await browser.close(); }
