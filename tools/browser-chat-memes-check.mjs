import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { bundlePlugin, makePluginPackage } from './plugin-packages.mjs';

const output = new URL('../test-results/chat-memes/', import.meta.url);
const pkg = await makePluginPackage(await bundlePlugin('chat-memes'));
let browser;
for (const channel of ['chrome', 'msedge', undefined]) {
  try { browser = await chromium.launch(channel ? { channel } : {}); break; } catch {}
}
assert.ok(browser, '需要可运行的 Chromium 浏览器');
try {
  const page = await browser.newPage({ viewport: { width: 264, height: 500 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setContent('<main style="--sgs-text:#eee4d3;--sgs-raised:#333126;--sgs-border:#62543a;--sgs-accent:#dfbd76;background:#211f1a;padding:8px"></main>');
  await page.evaluate(code => {
    const input = { text: '' };
    window.sends = [];
    window.messages = [];
    window.gameChat = { chatInput: input, visible: false,
      sendHandler() { window.sends.push(input.text); input.text = ''; } };
    const scope = { listen(node, type, fn) {
      node.addEventListener(type, fn);
      return () => node.removeEventListener(type, fn);
    } };
    new Function(code)().activate({
      document, scope, game: { getScene: () => ({ chatViewUI: window.gameChat }) },
      notify: message => window.messages.push(message),
      ui: { registerPanel(spec) { window.unmount = spec.render(document.querySelector('main')); } },
    });
  }, pkg.code);
  const first = page.getByRole('button').first();
  assert.equal(await page.getByRole('button').count(), 55);
  await first.click();
  assert.deepEqual(await page.evaluate(() => window.sends), []);
  assert.match(await page.evaluate(() => window.messages.at(-1)), /打开游戏聊天/);
  await page.evaluate(() => {
    window.gameChat.visible = true;
    window.gameChat.chatInput.text = '保留这条草稿';
  });
  await first.press('Enter');
  assert.equal(await page.evaluate(() => window.gameChat.chatInput.text), '保留这条草稿');
  assert.equal(await page.evaluate(() => window.sends.length), 0);
  await page.evaluate(() => { window.gameChat.chatInput.text = ''; });
  await first.press('Enter');
  assert.deepEqual(await page.evaluate(() => window.sends), [await first.textContent()]);
  assert.equal(await page.evaluate(() => window.messages.length), 2);
  for (const width of [220, 264, 470]) {
    await page.setViewportSize({ width, height: 500 });
    assert.ok(await page.locator('.memes-grid').evaluate(node => node.scrollWidth <= node.clientWidth));
  }
  await page.setViewportSize({ width: 264, height: 500 });
  await mkdir(output, { recursive: true });
  await page.screenshot({ path: fileURLToPath(new URL('panel.png', output)) });
  await page.evaluate(() => window.unmount());
  assert.equal(await page.getByRole('button').count(), 0);
  assert.deepEqual(errors, []);
  console.log('聊天热梗通过窄栏、键盘发送、草稿保护与卸载检查');
} finally {
  await browser.close();
}