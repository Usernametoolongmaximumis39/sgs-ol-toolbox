import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { bundlePlugin, makePluginPackage } from './plugin-packages.mjs';

const pkg = await makePluginPackage(await bundlePlugin('invite-bind'));
const evidence = await mkdtemp(join(tmpdir(), 'sgs-invite-bind-'));
const browser = await chromium.launch({ executablePath: process.env.BROWSER_BIN || undefined });
try {
  const page = await browser.newPage({ viewport: { width: 420, height: 540 } });
  let requests = 0;
  page.on('request', () => { requests += 1; });
  for (const [width, dark] of [[248, true], [280, false], [420, true]]) {
    await page.setViewportSize({ width, height: 440 });
    await page.setContent(`<body style="margin:0;font:14px/1.4 sans-serif;background:${dark ? '#211e18' : '#fff'};color:${dark ? '#f4e7c8' : '#241f17'}"><main style="padding:8px"></main></body>`);
    await page.evaluate(code => {
      const existing = new Map([['state-v1', {
        myCode: 'ABCD1234',
        codes: [{ code: 'QWERTY12', note: '', boundAt: '2026-12-01', addedAt: 1 }],
      }]]);
      const scope = new AbortController();
      const plugin = new Function(code)();
      let cleanup;
      plugin.activate({
        document, window,
        native: { account: () => ({ id: '123' }) },
        game: { isInGame: () => false, getClass: () => null },
        scope: { signal: scope.signal, interval() {} },
        storage: { get: (key, fallback) => existing.get(key) ?? fallback, set: (key, value) => existing.set(key, value) },
        ui: { registerPanel: spec => { cleanup = spec.render(document.querySelector('main')); } },
      });
      window.closePreview = () => { cleanup(); cleanup(); scope.abort(); };
    }, pkg.code);
    assert.equal(await page.locator('main strong').first().textContent(), '自动互绑');
    assert.equal(await page.getByLabel('我的绑定码', { exact: true }).inputValue(), 'ABCD1234');
    assert.equal(await page.getByText('QWERTY12 · 2026-12-01').count(), 1);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    await page.keyboard.press('Tab');
    assert.equal(await page.getByLabel('互绑服务地址').evaluate(el => el === document.activeElement), true);
    await page.keyboard.press('Tab');
    assert.equal(await page.getByRole('button', { name: '同意共享绑定码并开启' }).evaluate(el => el === document.activeElement), true);
    await page.screenshot({ path: join(evidence, `invite-bind-${width}.png`), fullPage: true });
    await page.keyboard.press('Enter');
    assert.equal(await page.getByRole('button', { name: '关闭自动互绑' }).count(), 1);
    await page.keyboard.press('Enter');
    assert.equal(await page.getByRole('button', { name: '同意共享绑定码并开启' }).count(), 1);
    await page.evaluate(() => window.closePreview());
    assert.equal(await page.locator('main').evaluate(el => el.childElementCount), 0);
  }
  assert.equal(requests, 0);
  console.log('Browser checks passed. Screenshots:', evidence);
} finally {
  await browser.close();
}
