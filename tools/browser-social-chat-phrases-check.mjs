import assert from 'node:assert/strict';
import { mkdir, stat } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { chromium } from 'playwright';
import { BLACK_GOLD } from '../src/core/themes.js';

const output = 'test-results/social/chat-phrases';
const themes = {
  dark: BLACK_GOLD.tokens,
  light: { ...BLACK_GOLD.tokens, scheme: 'light', bg: '#f7f3eb', surface: '#fffcf5',
    raised: '#efe8db', text: '#332a20', muted: '#615548', border: '#a6957d', accent: '#76551b', danger: '#93241f' },
};
const origin = 'http://127.0.0.1:17321';
const assets = resolve('release/market');
let browser;
try {
  browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width: 1000, height: 760 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    const file = resolve(assets, '.' + decodeURIComponent(url.pathname));
    if (url.origin !== origin || !file.startsWith(assets + sep)) return route.abort();
    if (!(await stat(file).catch(() => null))?.isFile()) return route.fulfill({ status: 404 });
    return route.fulfill({ path: file });
  });
  await page.goto(origin + '/dev/index.html');
  await page.waitForFunction(() => window[Symbol.for('sgs.ol.toolbox.core')]?.manager?.list().some(item => item.id === 'social' && item.active));
  await page.evaluate(() => {
    const stage = window.Laya?.stage ?? {};
    window.Laya ??= {};
    window.Laya.stage ??= stage;
    const chat = { parent: stage, currentShowChanel: 3, maxChars: 30 };
    const bar = { parent: chat, visible: true };
    const input = { parent: bar, text: '', visible: true, displayedInStage: true };
    const sends = [];
    chat.chatInput = input;
    chat.sendHandler = function () {
      sends.push([this.currentShowChanel, this.chatInput.text]);
      this.chatInput.text = '';
    };
    window.__SGS_TOOLBOX_DEMO__.scene.chatViewUI = chat;
    window.phraseFixture = { chat, bar, input, sends };
  });

  const host = page.locator('[data-sgs-toolbox="core"]');
  await host.locator('[data-category="tools"]').click();
  const group = host.locator('[data-plugin-group="social"]');
  if (!await group.locator('.sgs-social-phrases').isVisible()) await host.locator('[data-plugin-toggle="social"]').first().evaluate(node => node.click());
  const section = group.locator('.sgs-social-phrases');
  const heading = section.locator('summary');
  const list = section.locator('.phrase-list');
  const first = list.getByRole('button').first();
  const feedback = section.getByRole('status');
  assert.equal(await section.evaluate(node => node.open), false);
  await heading.press('Enter');
  assert.equal(await list.getByRole('button').count(), 55);

  await page.evaluate(() => { window.phraseFixture.chat.currentShowChanel = 0; });
  await first.click();
  assert.match(await feedback.textContent(), /诏令/);
  await page.evaluate(() => { window.phraseFixture.chat.currentShowChanel = 1; });
  await first.click();
  assert.match(await feedback.textContent(), /系统频道/);
  await page.evaluate(() => { window.phraseFixture.chat.currentShowChanel = 3; window.phraseFixture.bar.visible = false; });
  await first.press('Enter');
  assert.match(await feedback.textContent(), /展开/);
  await page.evaluate(() => { window.phraseFixture.bar.visible = true; window.phraseFixture.input.text = '原来的草稿'; });
  await first.press('Enter');
  assert.match(await feedback.textContent(), /草稿/);
  assert.equal(await page.evaluate(() => window.phraseFixture.input.text), '原来的草稿');
  assert.deepEqual(await page.evaluate(() => window.phraseFixture.sends), []);
  await page.evaluate(() => { window.phraseFixture.input.text = ''; });
  await first.focus();
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  assert.deepEqual(await page.evaluate(() => window.phraseFixture.sends), [[3, await first.textContent()]]);

  await mkdir(output, { recursive: true });
  for (const [theme, tokens] of Object.entries(themes)) {
    await page.evaluate(tokens => window[Symbol.for('sgs.ol.toolbox.core')].shell.applyTheme(tokens), tokens);
    for (const width of [248, 280, 420]) {
      for (const offset of [-2, -1, 0, 2]) {
        await host.evaluate((node, { width, offset }) => {
          Object.assign(node.style, { width: width + 'px', left: '30px', right: 'auto', top: '20px' });
          node.style.setProperty('--sgs-font-offset', offset + 'px');
        }, { width, offset });
        const layout = await list.evaluate(node => {
          const { shadowRoot } = document.querySelector('[data-sgs-toolbox="core"]');
          const shell = shadowRoot.querySelector('.shell').getBoundingClientRect();
          const bounds = node.getBoundingClientRect();
          return { shellWidth: shell.width, withinShell: bounds.left >= shell.left && bounds.right <= shell.right,
            horizontalOverflow: node.scrollWidth > node.clientWidth, scrollable: node.scrollHeight > node.clientHeight,
            font: parseFloat(getComputedStyle(node.firstElementChild).fontSize),
            clientWidth: node.clientWidth, scrollWidth: node.scrollWidth };
        });
        assert.ok(Math.abs(layout.shellWidth - width) <= 2, JSON.stringify(layout));
        assert.ok(layout.withinShell && !layout.horizontalOverflow && layout.scrollable, JSON.stringify(layout));
        assert.equal(layout.font, 12 + offset);
        if (offset === 2) await section.screenshot({ path: output + '/' + theme + '-' + width + '.png' });
      }
    }
  }
  await page.setViewportSize({ width: 1024, height: 430 });
  await list.getByRole('button').last().scrollIntoViewIfNeeded();
  assert.ok(await list.evaluate(node => node.scrollTop > 0));

  const staleButton = await first.elementHandle();
  await page.evaluate(() => window[Symbol.for('sgs.ol.toolbox.core')].manager.disable('social'));
  assert.equal(await section.count(), 0);
  await staleButton.evaluate(node => node.click());
  assert.equal(await page.evaluate(() => window.phraseFixture.sends.length), 1);
  await page.evaluate(() => window[Symbol.for('sgs.ol.toolbox.core')].manager.enable('social'));
  assert.equal(await section.count(), 1);
  assert.equal(await section.evaluate(node => node.open), false);
  assert.deepEqual(errors, []);
  console.log('好友与聊天快捷台词通过发送、键盘长按、停用重启及 24 组宽度、字号和主题检查');
} finally {
  await browser?.close();
}
