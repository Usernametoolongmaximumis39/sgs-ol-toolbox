import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';

const out = 'test-results/invite-bind';
await mkdir(out, { recursive: true });

const bundle = await build({
  stdin: {
    contents: "export {default as plugin} from './src/plugins/invite-bind/index.js';"
      + "export {ResourceScope} from './src/core/resources.js';"
      + "export {mountPluginUI} from './src/ui/plugin-ui.js';",
    resolveDir: process.cwd(),
  },
  bundle: true, write: false, format: 'iife', globalName: 'Check',
});

// 浏览器选择：优先本机 Chrome，其次 Edge，最后退回 playwright 自带内核。
// 面板是纯 DOM，不需要游戏客户端，所以只要能起一个 chromium 内核就行。
async function launchBrowser() {
  const edge = [
    `${process.env['ProgramFiles(x86)'] ?? ''}\\Microsoft\\Edge\\Application\\msedge.exe`,
    `${process.env.ProgramFiles ?? ''}\\Microsoft\\Edge\\Application\\msedge.exe`,
  ].find(candidate => candidate && existsSync(candidate));
  for (const options of [
    { channel: 'chrome', headless: true },
    ...(edge ? [{ executablePath: edge, headless: true }] : []),
    { headless: true },
  ]) {
    try {
      return await chromium.launch(options);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

let lastError;
const browser = await chromium.launch({ channel: 'chrome', headless: true }).catch(async () => launchBrowser());
try {
  const page = await browser.newPage({ viewport: { width: 600, height: 520 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setContent('<main style="box-sizing:border-box;padding:12px;max-height:520px;overflow:auto"></main>');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });

  await page.evaluate(() => {
    const scope = new Check.ResourceScope();
    const store = new Map();
    const ctx = {
      window, document, scope,
      storage: {
        get: (key, fallback) => (store.has(key) ? store.get(key) : fallback),
        set: (key, value) => { store.set(key, value); },
      },
      settings: { get: (key, fallback) => fallback, set() {} },
      notify() {},
      __store: store,
    };
    ctx.ui = {
      ...Check.mountPluginUI(ctx, () => ctx),
      registerPanel(panel) { scope.add(panel.render(document.querySelector('main'))); },
    };
    window.__ctx = ctx;
    window.__scope = scope;
    Check.plugin.activate(ctx);
  });

  const panel = page.locator('.invite-bind');
  assert.equal(await panel.count(), 1, '面板应挂载到容器里');

  // 1）我的绑定码：非法输入被拒，合法输入保存并回显
  await page.locator('.invite-bind input').fill('12345678');
  await page.getByRole('button', { name: '保存' }).click();
  assert.match(await panel.textContent(), /8 位字母数字/, '纯数字应被拒绝');
  await page.locator('.invite-bind input').fill('atdurwts');
  await page.getByRole('button', { name: '保存' }).click();
  assert.match(await panel.textContent(), /已保存 ATDURWTS/);
  assert.equal(await page.locator('.invite-bind input').inputValue(), 'ATDURWTS', '输入框归一成大写');

  // 2）粘贴整段聊天记录：只收 8 位含字母的码，自己的码跳过
  await page.locator('.invite-bind textarea').fill('我的码 ATDURWTS\n帮绑 ABC12345\n重复 abc12345\n20261129');
  await page.getByRole('button', { name: '解析并加入' }).click();
  const items = page.locator('.invite-bind li');
  assert.equal(await items.count(), 1, '只收别人的一个码');
  assert.match(await items.first().textContent(), /ABC12345/, '清单里出现别人的码');
  assert.match(await panel.textContent(), /今天已绑 0\/3 · 剩余 3/, '初始名额');

  // 3）标记已绑 → 名额递减；用完 3 个后按钮禁用
  await page.locator('.invite-bind li').first().fill('').catch(() => {});
  await page.evaluate(() => {
    const ctx = window.__ctx;
    const state = ctx.storage.get('state-v1');
    state.codes.push({ code: 'BBBBBBBB', note: '', boundAt: '', addedAt: 1 });
    state.codes.push({ code: 'CCCCCCCC', note: '', boundAt: '', addedAt: 2 });
    state.codes.push({ code: 'DDDDDDDD', note: '', boundAt: '', addedAt: 3 });
    ctx.storage.set('state-v1', state);
    // 重新挂载以读到新增数据
    window.__scope.dispose();
    const scope = new Check.ResourceScope();
    const next = { ...ctx, scope };
    next.ui = { ...Check.mountPluginUI(next, () => next), registerPanel: panel => scope.add(panel.render(document.querySelector('main'))) };
    window.__scope = scope;
    Check.plugin.activate(next);
  });
  for (let index = 0; index < 3; index++) {
    await page.getByRole('button', { name: '标记已绑' }).first().click();
  }
  assert.match(await panel.textContent(), /今天已绑 3\/3 · 剩余 0/, '三个名额用完');
  const disabled = await page.getByRole('button', { name: '标记已绑' }).last().isDisabled();
  assert.equal(disabled, true, '名额用完后按钮禁用');

  // 4）撤销还名额
  await page.getByRole('button', { name: '撤销' }).first().click();
  assert.match(await panel.textContent(), /剩余 1/, '撤销后名额回来');

  // 5）复制按钮：焦点与存在性（剪贴板在无权限环境可能失败，只验证反馈文案）
  const copyButton = page.getByRole('button', { name: '复制互绑宣言' });
  await copyButton.focus();
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), '复制互绑宣言', '键盘可聚焦');
  await copyButton.click();
  assert.match(await panel.textContent(), /已复制|复制失败/, '复制后给出反馈');

  // 6）三种宽度不横向溢出
  for (const width of [248, 280, 420]) {
    await page.evaluate(value => { document.querySelector('main').style.width = value + 'px'; }, width);
    const overflow = await page.locator('main').evaluate(node => node.scrollWidth - node.clientWidth);
    assert.ok(overflow <= 1, `${width}px 下不应横向溢出（溢出 ${overflow}px）`);
    await page.screenshot({ path: `${out}/${width}.png` });
  }

  // 7）卸载后节点清干净、无页面错误
  await page.evaluate(() => window.__scope.dispose());
  assert.equal(await page.locator('.invite-bind').count(), 0, '停用后应移除面板');
  assert.deepEqual(errors, []);

  await writeFile(`${out}/report.json`, JSON.stringify({
    passed: true,
    widths: [248, 280, 420],
    checks: ['面板挂载', '码校验', '整段解析去重', '每日名额', '撤销', '键盘焦点', '卸载清理'],
    limitations: ['剪贴板在无权限环境可能不可用，只验证反馈文案', '未连接官服，不涉及游戏界面'],
  }, null, 2));
  console.log('browser-invite-bind-check 通过');
} finally {
  await browser.close();
}
