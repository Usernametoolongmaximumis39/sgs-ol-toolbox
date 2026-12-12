import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createMarketServer } from './market-server.mjs';

const output = 'test-results/card-guide';
await mkdir(output, { recursive: true });
const market = await createMarketServer({ rootDir: 'release/market', port: 0 });
let browser;
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 850 }, hasTouch: true });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${market.url}/dev/index.html`);
  await page.waitForFunction(() => window[Symbol.for('sgs.ol.toolbox.core')]?.manager?.slots.get('cards')?.active &&
    document.querySelector('#event-log')?.textContent.includes('MsgGamePlayCardNtf'));
  await page.evaluate(() => window[Symbol.for('sgs.ol.toolbox.core')].themes.register({
    id: 'fixture.paper', name: '纸色演练', tokens: { bg: '#f3eee4', surface: '#fffaf0', raised: '#e9dfcb',
      text: '#332b22', muted: '#6f6049', accent: '#866027', border: '#c7bba4', scheme: 'light' },
  }, 'fixture'));
  const host = page.locator('[data-sgs-toolbox="core"]');
  const panel = host.locator('.sgs-card-settings'), open = panel.locator('.sgs-card-guide-open');
  const dialog = page.locator('[data-sgs-cards-overlay] dialog.sgs-card-guide');
  const field = key => dialog.locator(`[data-guide-field="${key}"]`);
  const action = key => dialog.locator(`[data-guide-action="${key}"]`);
  const option = (key, text) => field(key).getByText(text, { exact: true });
  const seat = dialog.locator('.sgs-card-seat-reveal[data-seat-id="4"]');
  const capture = name => page.screenshot({ path: `${output}/${name}.png`, animations: 'disabled' });
  const saved = () => panel.evaluate(node => [
    ...['明牌大小', '明牌不透明度'].map(label => node.querySelector(`[aria-label="${label}"] [aria-pressed="true"]`).textContent),
    node.querySelector('[data-setting="fourColors"]').checked,
  ]);
  async function checkPreview(columns, opacity) {
    const actual = await seat.evaluate(box => {
      let alpha = 1;
      for (let p = box; p && p.localName !== 'dialog'; p = p.parentElement) alpha *= Number(getComputedStyle(p).opacity);
      const cards = [...box.querySelectorAll('.sgs-card-mini')];
      return [cards.filter(card => card.offsetTop === cards[0].offsetTop).length, Math.round(alpha * 100)];
    });
    assert.deepEqual(actual, [columns, opacity]);
  }
  async function checkLayout(name) {
    await dialog.locator('img').first().evaluate(img => img.decode());
    const layout = await dialog.evaluate(async node => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      const box = node.getBoundingClientRect(), table = node.querySelector('.sgs-card-guide-table').getBoundingClientRect();
      const visible = [...node.querySelectorAll('button')].filter(b => b.offsetWidth);
      return {
        fits: box.left >= 0 && box.right <= innerWidth + 1 && box.top >= 0 && box.bottom <= innerHeight + 1 &&
          node.scrollWidth <= node.clientWidth + 1,
        preview: table.width > 0 && table.height > 0 && table.left >= box.left - 1 && table.right <= box.right + 1,
        clipped: visible.filter(b => b.scrollWidth > b.clientWidth + 1 || b.getBoundingClientRect().right > box.right + 1 ||
          b.getBoundingClientRect().left < box.left - 1).map(b => b.outerHTML.slice(0, 140)),
      };
    });
    await capture(name);
    assert.deepEqual(layout, { fits: true, preview: true, clipped: [] }, name);
  }

  await panel.locator('summary').click();
  for (const width of [248, 280, 420]) for (const light of [true, false]) for (const font of [-2, -1, 0, 2]) {
    const name = `${width}-${light ? 'light' : 'dark'}`;
    const layout = await host.evaluate((h, { width, light, font }) => {
      window[Symbol.for('sgs.ol.toolbox.core')].themes.select(light ? 'fixture.paper' : 'core.black-gold');
      h.style.setProperty('--sgs-font-offset', font + 'px');
      const shell = h.shadowRoot.querySelector('.shell');
      h.style.width = shell.style.width = width + 'px';
      const details = shell.querySelector('.sgs-card-settings');
      details.open = true;
      const button = details.querySelector('.sgs-card-guide-open');
      button.scrollIntoView({ block: 'center' });
      const b = button.getBoundingClientRect(), inner = details.getBoundingClientRect();
      return h.getBoundingClientRect().width === width && shell.getBoundingClientRect().width === width &&
        inner.width > 0 && inner.width <= width && b.left >= inner.left - 1 && b.right <= inner.right + 1 &&
        b.height >= 24 && button.scrollWidth <= button.clientWidth + 1 && button.scrollHeight <= button.clientHeight + 1;
    }, { width, light, font });
    assert.ok(layout, `entry ${name}, font ${font}`);
    if (font === 2) await host.screenshot({ path: `${output}/entry-${name}.png` });
    if (width === 280) {
      await open.click();
      await checkLayout(`desktop-${name}-font${font}`);
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
    }
  }

  const defaults = ['7', '80%', false];
  assert.deepEqual(await saved(), defaults);
  await open.press('Enter');
  assert.equal(await option('view', '近看').getAttribute('aria-pressed'), 'true');
  await action('suggest').click();
  await checkPreview(5, 80);
  await option('revealOpacity', '100%').click();
  await field('possible').press('ArrowRight');
  assert.equal(await seat.locator('.sgs-card-mini.is-possible').count(), 3);
  await checkLayout('suggested');
  await option('view', '全桌').click();
  await checkLayout('full-table');
  assert.equal(await dialog.locator('.sgs-card-seat-reveal:visible').count(), 7);
  await option('view', '近看').click();
  await action('reset').click();
  await checkPreview(7, 80);
  await field('count').press('End');
  assert.equal(await seat.locator('.sgs-card-mini').count(), 24);
  await option('revealColumns', '4').press('Space');
  await option('revealOpacity', '60%').click();
  await field('fourColors').press('Space');
  assert.equal(await field('fourColors').isChecked(), true);
  await checkPreview(4, 60);
  assert.deepEqual(await saved(), defaults);
  await seat.hover();
  await page.mouse.wheel(0, 100);
  await page.waitForFunction(box => box.scrollTop > 0, await seat.elementHandle());
  await capture('scroll');
  for (const compare of [true, false]) {
    await action('compare').click();
    assert.equal(await action('compare').getAttribute('aria-pressed'), String(compare));
    assert.equal(await action('apply').isDisabled(), compare);
    if (compare) await checkPreview(7, 80);
    else await checkPreview(4, 60);
  }
  await action('cancel').click();
  await dialog.waitFor({ state: 'hidden' });
  assert.deepEqual(await saved(), defaults);

  await open.tap();
  await field('count').press('End');
  await checkPreview(7, 80);
  for (const [width, height] of [[1024, 768], [768, 1024], [390, 844], [320, 568], [760, 460]]) {
    await page.setViewportSize({ width, height });
    for (const view of ['全桌', '近看']) {
      await option('view', view).tap();
      assert.equal(await option('view', view).getAttribute('aria-pressed'), 'true');
      await checkLayout(`${width}x${height}-${view}`);
      if (view === '近看' && width <= 768 && height > 560) {
        assert.equal(await dialog.locator('.sgs-card-seat-reveal:visible').count(), 2);
      }
    }
  }
  await option('revealColumns', '5').tap();
  await option('revealOpacity', '100%').tap();
  await field('fourColors').press('Space');
  await action('apply').tap();
  await dialog.waitFor({ state: 'hidden' });
  assert.deepEqual(await saved(), ['5', '100%', true]);
  await open.click();
  await field('count').press('End');
  await checkPreview(5, 100);
  await option('revealColumns', '8').click();
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.deepEqual(await saved(), ['5', '100%', true]);
  assert.deepEqual(errors, []);
  console.log('Card guide fixture passed: panel widths, themes, font sizes, touch layouts, preview, comparison, scroll, rollback and apply.');
} finally {
  await browser?.close();
  await market.close();
}
