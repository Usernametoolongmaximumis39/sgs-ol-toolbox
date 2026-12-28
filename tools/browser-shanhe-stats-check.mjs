import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { bundlePlugin, makePluginPackage } from './plugin-packages.mjs';
const origin = 'https://stats.invalid';

const fixture = 'https://web.sanguosha.com/220/h5_2/index_120116.php?client=120116';
export const fixtureAccount = 978632155;
export async function loadTest(page, pkg, platform = 'browser', account = fixtureAccount, embedded = false) {
  const script = await build({
    entryPoints: [resolve(import.meta.dirname, 'shanhe-stats-scene.js')],
    plugins: [{ name: 'mock-stats-domain', setup(api) {
      api.onLoad({ filter: /[\\/]stats[\\/]config\.js$/ }, () => ({
        contents: 'export const origin = ' + JSON.stringify(origin) + ';',
      }));
    } }],
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    target: 'chrome85',
  });
  await page.route(fixture, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html>
    <html lang="zh-CN"><meta charset="utf-8"><style>
    html,body{margin:0;font:14px/1.5 "Microsoft YaHei",sans-serif;color:var(--sgs-text);background:var(--sgs-bg)}
    :root{--sgs-bg:#201e1a;--sgs-raised:#332f27;--sgs-surface:#292620;--sgs-border:#685a41;--sgs-text:#f8ecd6;--sgs-muted:#c7b693;--sgs-accent:#e9c476;--sgs-danger:#ff9c91;--sgs-font:"Microsoft YaHei",sans-serif}
    :root.light{--sgs-bg:#fffdf9;--sgs-raised:#fff;--sgs-surface:#f8f5ed;--sgs-border:#c1b89f;--sgs-text:#292521;--sgs-muted:#665c4c;--sgs-accent:#6a481b;--sgs-danger:#982d17}
    </style><body><div data-sgs-toolbox="core"></div></body></html>`,
    })
  );
  let game = page;
  if (embedded) {
    const parent = 'https://my.4399.com/yxsgs/wd-home';
    await page.route(parent, (route) =>
      route.fulfill({
        contentType: 'text/html',
        body:
          '<style>body{margin:0}</style><iframe style="border:0;width:100vw;height:100vh" src="' +
          fixture +
          '"></iframe>',
      })
    );
    await page.goto(parent);
    game = page.frame({ url: fixture });
    assert(game);
  } else await page.goto(fixture);
  await game.addScriptTag({ content: script.outputFiles[0].text });
  await game.evaluate(([value, mode, id]) => window.mountTest(value, mode, id), [pkg, platform, account]);
  assert.equal(await game.locator('[data-core-settings] [data-shr-stats]').count(), 1);
  assert.equal(await game.locator('[data-plugin-group] [data-shr-stats]').count(), 0);
  assert.equal(await game.locator('[data-plugin-group="shanhe-run"] .shr').count(), pkg ? 1 : 0);
  return game;
}
export async function openStats(page) {
  const part = page.locator('[data-shr-stats]');
  const toggle = part.locator(':scope > summary');
  await toggle.focus();
  await page.keyboard.press('Enter');
  await part
    .getByText('仅本机使用', { exact: false })
    .or(part.getByText('已开启云端自动上报', { exact: false }))
    .or(part.getByText('旧统计已暂停', { exact: false }))
    .first()
    .waitFor();
  return part;
}
export async function choose(page, keys = ['usage', 'battle', 'shanhe']) {
  const part = page.locator('[data-shr-stats]');
  const join = part.getByText('参与并自动上报', { exact: true });
  assert(await join.isDisabled());
  for (const key of [...keys, 'accept', 'overseas']) {
    const field = part.locator('[data-shr-option="' + key + '"]');
    await field.focus();
    await page.keyboard.press('Space');
    assert(await field.isChecked());
    if (key !== 'overseas') assert(await join.isDisabled());
  }
  assert(await join.isEnabled());
  return join;
}

export function resultsOffer(page) {
  const host = page.locator('[data-shr-offer]');
  return {
    host,
    agree: host.getByRole('button', { name: '仅上报战绩', exact: true }),
    local: host.getByRole('button', { name: '仅本机使用', exact: true }),
  };
}

// loadTest owns the page fixture. Every other request must hit a mock or be aborted.
export async function offlineStatsPage(browser) {
  const ctx = await browser.newContext({
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    offline: true,
    reducedMotion: 'reduce',
    hasTouch: true,
    serviceWorkers: 'block',
    viewport: { width: 280, height: 640 },
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(10500);
  const requests = [],
    events = [],
    errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 120)));
  await ctx.route('**/*', (r) => {
    const request = r.request();
    requests.push(request.url());
    if (!['submit', 'withdraw', 'feedback'].some((name) => request.url() === origin + '/v1/' + name)) {
      errors.push('unexpected request');
      return r.abort();
    }
    const headers = {
      'Access-Control-Allow-Origin': new URL(fixture).origin,
      'Access-Control-Allow-Methods': 'POST',
      'Access-Control-Allow-Headers': 'Content-Type',
    };
    if (request.method() === 'OPTIONS') return r.fulfill({ status: 204, headers });
    const m = request.postDataJSON();
    const operation = m.keys ? 'withdraw' : m.op ? 'feedback' : 'submit';
    if (request.method() !== 'POST' || request.url() !== origin + '/v1/' + operation) {
      errors.push('unexpected operation');
      return r.abort();
    }
    events.push(m);
    return r.fulfill({
      status: 200,
      headers,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        recorded: m.training ? 1 : m.matches?.length || 0,
        complete: m.training ? m.index + 1 === m.total : undefined,
        removed: m.keys?.length || 0,
        ticket: m.op === 'erase' ? null : { topic: m.topic || 'privacy', reply: '测试答复' },
      }),
    });
  });
  return { page, requests, events, errors };
}

async function run() {
  const pkg = await makePluginPackage(await bundlePlugin('shanhe-run'));
  const out = process.argv[2] === '--no-artifacts' ? null : resolve(process.argv[2] || 'test-results/qa-shanhe');
  if (out) await mkdir(out, { recursive: true });
  const browser = await chromium.launch({ headless: true, ...(process.env.SGS_BROWSER?.includes('\\') || process.env.SGS_BROWSER?.includes('/') ? { executablePath: process.env.SGS_BROWSER } : { channel: process.env.SGS_BROWSER || 'chrome' }) });
  try {
    const { page, requests, events, errors } = await offlineStatsPage(browser);
    await loadTest(page, pkg);
    const offer = resultsOffer(page);
    const screen = (name, playing) => page.evaluate(([n, p]) => window.demo.screen(n, p), [name, playing]);
    const quiet = async () => {
      await page.waitForTimeout(1200);
      assert.equal(await offer.host.count(), 0);
      assert.equal(requests.length, 0);
    };
    const invite = () => page.evaluate(() => {
      const node = document.createElement('div');
      node.dataset.sgsToolbox = 'battle-contribution';
      document.body.append(node);
    });
    const dismiss = () => page.evaluate(() => document.querySelector('[data-sgs-toolbox="battle-contribution"]').remove());
    await screen('GameScene');
    await quiet();
    await screen('Lobby', true);
    await quiet();
    await screen('RogueLikeGameScene');
    await quiet();
    await invite();
    await screen('RogueLikeBigMapScene');
    await quiet();
    await dismiss();
    await offer.local.waitFor();
    assert.equal(await offer.host.locator('h2').innerText(), '选择要自动上报的数据');
    assert.match(await offer.host.locator('header').innerText(), /三国杀 OL 工具箱 · 可选统计/);
    assert.match(await offer.host.locator('article').textContent(), /自动跨境上传至「对局研习台」.*手动游戏.*https:\/\/stats\.invalid/s);
    await invite();
    await offer.host.waitFor({ state: 'detached', timeout: 1200 });
    await dismiss();
    await offer.local.waitFor();
    await screen('GameScene');
    await offer.host.waitFor({ state: 'detached', timeout: 1200 });
    await screen('Lobby');
    await offer.local.tap();
    await offer.host.waitFor({ state: 'detached' });
    assert.equal(requests.length, 0);
    const stats = await openStats(page);
    await screen('GameScene');
    await invite();
    await stats.getByRole('button', { name: '设置三项战绩上报', exact: true }).tap();
    await offer.local.waitFor({ timeout: 900 });
    await page.keyboard.press('Escape');
    await offer.host.waitFor({ state: 'detached' });
    await dismiss();
    await screen('Lobby');
    await quiet();
    console.log('PASS deferred invitations, competing invitation, active battle and explicit settings override');
    assert.equal(await stats.locator('input[role=switch]').count(), 5);
    assert.equal(await stats.locator('input:checked').count(), 0);
    await stats.getByText('数据范围与撤回方式').click();
    await stats.getByText('联系对局研习台').tap();
    const hill = stats.locator('[data-shr-option="shanhe"]');
    await stats.getByText('山河图', { exact: true }).tap();
    assert(await hill.isChecked());
    await stats.getByText('山河图', { exact: true }).tap();
    assert(!(await hill.isChecked()));
    assert.equal(events.length, 0);
    for (const width of [248, 280, 420])
      for (const size of [12, 14, 16, 18])
        for (const light of [true, false]) {
          await page.setViewportSize({ width, height: 390 });
          const layout = await page.evaluate(
            ({ light, size }) => {
              document.documentElement.classList.toggle('light', light);
              document.body.style.fontSize = size + 'px';
              const host = document.querySelector('[data-sgs-toolbox]');
              const root = host.shadowRoot;
              const panel = root.querySelector('[data-shr-stats]');
              const issues = [];
              for (const node of root.querySelectorAll(
                'label,summary,small,button,p,select,input,textarea,strong'
              )) {
                const rect = node.getBoundingClientRect();
                if (!rect.height) continue;
                if (
                  rect.left < 0 ||
                  rect.right > innerWidth + 1 ||
                  (node.matches('button,summary') && rect.height < 30)
                )
                  issues.push(node.localName + ':' + (node.textContent || '').slice(0, 16));
                if (
                  node.matches('[data-shr-stats] button') &&
                  rect.height > parseFloat(getComputedStyle(node).lineHeight) * 1.2 + 12
                )
                  issues.push('wrap ' + node.textContent);
              }
              return {
                issues,
                width: host.getBoundingClientRect().width,
                inner: panel.getBoundingClientRect().width,
                scroll: Math.max(panel.scrollWidth - panel.clientWidth, host.scrollWidth - host.clientWidth),
              };
            },
            { size, light }
          );
          assert.equal(layout.width, width);
          assert.equal(layout.inner, width - 20);
          assert(layout.scroll <= 1);
          assert.deepEqual(layout.issues, [], JSON.stringify({ width, size, light, layout }));
          if (out && size === 18 && width === 248)
            await page.screenshot({
              path: resolve(out, light ? 'narrow-light.png' : 'narrow-dark.png'),
              fullPage: true,
            });
        }
    await page.setViewportSize({ width: 320, height: 750 });
    await page.evaluate(() => {
      document.body.style.fontSize = '14px';
      window.scrollTo(0, 0);
    });
    await stats.getByText('联系对局研习台').click();
    await stats.getByText('数据范围与撤回方式').click();
    if (out) await stats.screenshot({ path: resolve(out, 'options.png') });
    await page.evaluate(() => {
      window.demo.fight();
      window.demo.rank('1554777812');
    });
    await page.locator('.shr').getByText('生成运行摘要').click();
    assert.equal(events.length, 0);
    const join = await choose(page);
    await join.evaluate((el) => el.click());
    assert.equal(events.length, 0);
    await join.click();
    await stats.getByText('上次成功', { exact: false }).first().waitFor();
    assert.equal(events[0].hill.w, 0);
    assert.equal(events[0].matches.length, 0);
    assert.deepEqual(events[0].plugins, {});
    await page.evaluate(() => window.demo.remount());
    await openStats(page);
    await page.locator('.open').click();
    await page.locator('.shr').getByText('生成运行摘要').click();
    await page.evaluate(() => window.demo.fight());
    await stats.getByText('整轮 1 胜', { exact: false }).waitFor();
    await page.evaluate(() => window.demo.rank('1649557809'));
    await stats.getByText('竞技回执 1 条', { exact: false }).first().waitFor();
    assert.equal(events.at(-1).hill.w, 1);
    assert.equal(events.at(-1).hill.clear, 1);
    assert.deepEqual(events.at(-1).plugins, { 'shanhe-run': [1, 1] });
    assert(!/PERSONAL_SAMPLE|978632155|PRIVATE_FIELD|22558891|1649557809/.test(JSON.stringify(events)));
    await stats.getByText('评分合计 2468 分', { exact: false }).first().waitFor();
    if (out) await stats.screenshot({ path: resolve(out, 'offline-receipt.png') });
    for (const width of [248, 280, 420]) {
      await page.setViewportSize({ width, height: 390 });
      assert(await stats.evaluate((node) => node.scrollWidth <= node.clientWidth + 1));
    }
    await page.setViewportSize({ width: 320, height: 750 });
    // Positive control for the mode excluded by the one-click results scope.
    await page.evaluate(() => window.demo.solo('1649557810'));
    await stats.getByText('竞技回执 2 条', { exact: false }).first().waitFor();
    assert.equal(events.at(-1).matches[0].mode, 44);
    const stop = stats.getByText('停止并撤回统计');
    const confirm = stats.getByRole('button', { name: '确认撤回', exact: true });
    const beforeStop = requests.length;
    await stop.click();
    await confirm.evaluate((el) => el.click());
    await stats.getByRole('button', { name: '取消', exact: true }).click();
    await stop.click();
    await page.keyboard.press('Escape');
    await stop.waitFor();
    assert.equal(requests.length, beforeStop);
    await stop.click();
    await confirm.click();
    await stats.getByText('服务器已确认撤回', { exact: false }).waitFor();
    await stats.getByText('联系对局研习台').click();
    await stats.getByText('同意并发送反馈').click();
    await stats.getByText('测试答复', { exact: false }).waitFor();
    await stats.getByText('删除反馈').click();
    await stats.getByText('反馈已删除', { exact: false }).waitFor();
    assert.deepEqual(await page.evaluate(() => window.demo.end()), [0, 0, 0]);
    assert.deepEqual(errors, []);
    console.log(
      'PASS independent core settings alongside automation, 24 layouts, touch and keyboard, local choice, custom enrollment, ranked and solo, run, feedback, removal, disposal; all network mocked.'
    );
  } finally {
    await browser.close();
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await run();
