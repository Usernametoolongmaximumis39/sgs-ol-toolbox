import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { bundlePlugin, makePluginPackage } from './plugin-packages.mjs';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href
  : 'playwright');
const pkg = await makePluginPackage(await bundlePlugin('invite-bind'));
const evidence = await mkdtemp(join(tmpdir(), 'sgs-invite-bind-'));
const browser = await chromium.launch({ executablePath: process.env.BROWSER_BIN || undefined });
try {
  const page = await browser.newPage();
  const errors = [];
  let requests = 0;
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', () => { requests += 1; });
  for (const [width, dark] of [[248, true], [280, false], [420, true]]) {
    await page.setViewportSize({ width, height: 440 });
    await page.setContent(`<body style="margin:0;font:14px/1.4 sans-serif;background:${dark ? '#211e18' : '#fff'};color:${dark ? '#f4e7c8' : '#241f17'};--sgs-surface:${dark ? '#2c2922' : '#eee5d6'};--sgs-text:${dark ? '#f4e7c8' : '#241f17'}"><div id="host"></div></body>`);
    await page.evaluate(code => {
      const RealDate = window.Date;
      let time = new RealDate(2026, 11, 2, 23, 58).getTime();
      window.Date = class extends RealDate {
        constructor(...args) { super(...(args.length ? args : [time])); }
        static now() { return time; }
      };
      window.jumpToTomorrow = () => { time += 4 * 60_000; };
      const state = {
        myCode: 'ABCD1234',
        history: { ABCD1234: '2026-12-02' },
        codes: ['QWERTY12', 'QWERTY13', 'QWERTY14', 'QWERTY15', 'ABCD1234'].map((code, i) => ({
          code, boundAt: i < 3 || i === 4 ? '2026-12-02' : '',
        })),
      };
      const plugin = new Function(code)();
      const shadow = document.querySelector('#host').attachShadow({ mode: 'open' });
      const main = document.createElement('main');
      main.style.padding = '8px';
      shadow.append(main);
      window.notebook = main;
      let cleanup;
      let storageWrites = 0;
      plugin.activate({
        document, window, native: { account: () => ({ id: "" }) },
        scope: { interval() {}, signal: new AbortController().signal },
        storage: {
          get: () => state,
          set: (_key, value) => { storageWrites++; Object.assign(state, value); },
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
        document.dispatchEvent(new Event('visibilitychange'));
        return storageWrites - before;
      };
      window.restoreClock = () => { window.Date = RealDate; };
    }, pkg.code);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    assert.equal(await page.evaluate(() => getComputedStyle(notebook.querySelector('textarea')).backgroundColor),
      dark ? 'rgb(44, 41, 34)' : 'rgb(238, 229, 214)');
    assert.equal(await page.evaluate(() => notebook.querySelector('input').value), 'ABCD1234');
    assert.equal(await page.evaluate(() => notebook.querySelectorAll('[data-code="ABCD1234"]').length), 0);
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => notebook.querySelector('input') === notebook.getRootNode().activeElement), true);
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => notebook.getRootNode().activeElement.textContent), '保存绑定码');
    assert.equal(await page.evaluate(() => notebook.querySelector('[data-code="QWERTY15"]').disabled), true);
    await page.evaluate(() => jumpToTomorrow());
    await page.waitForFunction(() => notebook.textContent.includes('剩余 3/3'));
    const imported = await page.evaluate(() => {
      const paste = notebook.querySelector('textarea');
      const click = label => Array.from(notebook.querySelectorAll('button')).find(node => node.textContent === label).click();
      notebook.querySelector('[data-code="QWERTY12"][data-action="remove"]').click();
      paste.value = 'QWERTY12';
      click('导入');
      return notebook.querySelector('[data-code="QWERTY12"]').parentElement.textContent;
    });
    assert.match(imported, /2026-12-02/);
    await page.evaluate(() => notebook.querySelector('[data-code="QWERTY12"][data-action="mark"]').focus());
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => notebook.getRootNode().activeElement.textContent), '标记已绑');
    await page.keyboard.press('Space');
    assert.equal(await page.evaluate(() => notebook.getRootNode().activeElement.textContent), '撤销标记');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => notebook.getRootNode().activeElement.dataset.action), 'remove');
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => notebook.getRootNode().activeElement.dataset.code), 'QWERTY15');
    const own = await page.evaluate(() => {
      const click = label => Array.from(notebook.querySelectorAll('button')).find(node => node.textContent === label).click();
      notebook.querySelector('textarea').value = 'MINE0001';
      click('导入');
      notebook.querySelector('[data-code="MINE0001"][data-action="mark"]').click();
      const before = notebook.textContent.includes('剩余 1/3');
      notebook.querySelector('input').value = 'MINE0001';
      click('保存绑定码');
      return [before, notebook.textContent.includes('剩余 2/3'), notebook.querySelector('[data-code="MINE0001"]') === null];
    });
    assert.deepEqual(own, [true, true, true]);
    await page.screenshot({ path: join(evidence, `invite-bind-${width}.png`), fullPage: true });
    for (let i = 0; i < 3; i++) {
      assert.equal(await page.evaluate(() => closePreview()), 0);
      assert.equal(await page.evaluate(() => notebook.childElementCount), 0);
      if (i < 2) {
        await page.evaluate(() => mountPreview());
        assert.equal(await page.evaluate(() => notebook.querySelectorAll('style').length), 1);
      }
    }
    await page.evaluate(() => restoreClock());
  }
  assert.deepEqual(errors, []);
  assert.equal(requests, 0);
  console.log(`Browser checks passed (${await browser.version()}). Screenshots: ${evidence}`);
} finally {
  await browser.close();
}
