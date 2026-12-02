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
  await page.clock.install({ time: new Date(2026, 11, 2, 23, 58) });
  let requests = 0;
  page.on('request', () => { requests += 1; });
  for (const [width, dark] of [[248, true], [280, false], [420, true]]) {
    await page.setViewportSize({ width, height: 440 });
    await page.clock.setSystemTime(new Date(2026, 11, 2, 23, 58));
    await page.setContent(`<body style="margin:0;font:14px/1.4 sans-serif;background:${dark ? '#211e18' : '#fff'};color:${dark ? '#f4e7c8' : '#241f17'};--sgs-surface:${dark ? '#2c2922' : '#eee5d6'};--sgs-text:${dark ? '#f4e7c8' : '#241f17'}"><div id="host"></div></body>`);
    await page.evaluate(code => {
      const existing = new Map([['state-v1', {
        myCode: 'ABCD1234',
        codes: ['QWERTY12', 'QWERTY13', 'QWERTY14', 'QWERTY15'].map((code, i) => ({
          code, note: '', boundAt: i < 3 ? '2026-12-02' : '', addedAt: 1,
        })),
      }]]);
      const scope = new AbortController();
      const plugin = new Function(code)();
      const shadow = document.querySelector('#host').attachShadow({ mode: 'open' });
      const main = document.createElement('main');
      main.style.padding = '8px';
      shadow.append(main);
      let cleanup;
      let storageWrites = 0;
      plugin.activate({
        document, window,
        native: { account: () => ({ id: '123' }) },
        game: { isInGame: () => false, getClass: () => null },
        scope: { signal: scope.signal, interval() {} },
        storage: {
          get: (key, fallback) => existing.get(key) ?? fallback,
          set: (key, value) => { storageWrites++; existing.set(key, value); },
        },
        ui: { registerPanel: spec => {
          window.mountPreview = () => { cleanup = spec.render(main); };
          window.mountPreview();
        } },
      });
      window.closePreview = () => {
        const detached = main.querySelector('button[data-action="remove"]');
        const before = storageWrites;
        cleanup();
        cleanup();
        detached.click();
        return storageWrites - before;
      };
      window.endPreview = () => scope.abort();
    }, pkg.code);
    assert.equal(await page.getByText(/自动互绑暂未开放/).count(), 1);
    assert.equal(await page.getByLabel('我的绑定码', { exact: true }).inputValue(), 'ABCD1234');
    assert.equal(await page.getByText('QWERTY12 · 2026-12-02').count(), 1);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    const paste = page.getByLabel('粘贴绑定码或码池（可多行）');
    assert.equal(await paste.evaluate(el => getComputedStyle(el).backgroundColor), dark ? 'rgb(44, 41, 34)' : 'rgb(238, 229, 214)');
    assert.equal(await paste.evaluate(el => el.getRootNode() instanceof ShadowRoot), true);
    await page.keyboard.press('Tab');
    assert.equal(await page.getByLabel('我的绑定码', { exact: true }).evaluate(el => el === el.getRootNode().activeElement), true);
    await page.keyboard.press('Tab');
    assert.equal(await page.getByRole('button', { name: '保存绑定码' }).evaluate(el => el === el.getRootNode().activeElement), true);
    assert.equal(await page.getByRole('button', { name: '标记已绑', exact: true }).isDisabled(), true);
    await page.clock.fastForward('04:00');
    assert.equal(await page.getByText(/剩余 3\/3/).count(), 1);
    assert.equal(await page.getByRole('button', { name: '标记已绑', exact: true }).isEnabled(), true);
    const row = page.getByRole('listitem').filter({ hasText: 'QWERTY12' });
    await row.getByRole('button', { name: '删除' }).click();
    await paste.fill('QWERTY12');
    await page.getByRole('button', { name: '导入', exact: true }).click();
    assert.match(await row.textContent(), /2026-12-02/);
    await row.getByRole('button', { name: '撤销标记' }).click();
    assert.match(await row.textContent(), /待绑/);
    await page.screenshot({ path: join(evidence, `invite-bind-${width}.png`), fullPage: true });
    for (let i = 0; i < 3; i++) {
      assert.equal(await page.evaluate(() => window.closePreview()), 0);
      assert.equal(await page.locator('main').evaluate(el => el.childElementCount), 0);
      if (i < 2) {
        await page.evaluate(() => window.mountPreview());
        assert.equal(await page.locator('main style').count(), 1);
      }
    }
    await page.evaluate(() => window.endPreview());
  }
  assert.equal(requests, 0);
  console.log('Browser checks passed. Screenshots:', evidence);
} finally {
  await browser.close();
}
