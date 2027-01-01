import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, relative, extname } from 'node:path';
import { chromium } from 'playwright';
import { createMarketServer } from './market-server.mjs';
import { routeFixturePackages } from './browser-package-fixture.mjs';
import { bundlePlugin, makePluginPackage } from './plugin-packages.mjs';
const output = resolve('test-results/seckill-browser'); await mkdir(output, { recursive: true });
const server = await createMarketServer({ port: 0 }), errors = [], checks = [], screenshots = [];
let browser;
try {
  for (const channel of ['chrome', 'msedge', undefined]) { try { browser = await chromium.launch({ ...(channel ? { channel } : {}), headless: true }); break; } catch {} }
  assert.ok(browser, 'Chromium browser available');
  const context = await browser.newContext({ viewport: { width: 1120, height: 900 }, deviceScaleFactor: 1, hasTouch: true });
  await context.route('**/*', async route => {
    const url = new URL(route.request().url()), base = resolve('release/market'), file = resolve(base, '.' + decodeURIComponent(url.pathname)), rel = relative(base, file);
    if (url.origin !== server.url || rel.startsWith('..') || !['.html', '.js', '.json', '.css', '.svg'].includes(extname(file))) return route.abort();
    try { await route.fulfill({ body: await readFile(file), contentType: ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json' })[extname(file)] }); }
    catch { await route.fulfill({ status: 404, body: 'not found' }); }
  });
  const bundle = await bundlePlugin('seckill'), pkg = await makePluginPackage(bundle), upgrade = await makePluginPackage(bundle, bundle.manifest.version + '-local');
  await routeFixturePackages(context, server.url, [upgrade]);
  const page = await context.newPage(); page.on('pageerror', e => errors.push(e.message));
  await page.goto(`${server.url}/dev/seckill.html`);
  await page.waitForFunction(() => window[Symbol.for('sgs.ol.toolbox.core')]?.manager);
  const host = page.locator('[data-sgs-toolbox="core"]'), root = host.locator('[data-seckill]');
  async function checkLayout(view = '') {
    const compact = view === 'empty', trial = view === 'trial', pair = view === 'pair';
    const prefix = view ? view + '-' : '';
    const themes = {
      dark: { bg: '#201e1a', surface: '#2c2922', raised: '#393329', text: '#eee3cc', muted: '#b7aa8c', accent: '#dbba70', border: '#665b42', danger: '#e57575', scheme: 'dark' },
      light: { bg: '#f4f0e6', surface: '#fffcf4', raised: '#e8dfcc', text: '#302b24', muted: '#706658', accent: '#8c6528', border: '#c6b897', danger: '#a83338', scheme: 'light' },
    };
    for (const [theme, tokens] of Object.entries(themes)) for (const width of [248, 280, 420]) {
      await host.evaluate((node, { width, tokens }) => { node.style.width = node.shadowRoot.querySelector('.shell').style.width = width + 'px'; node.style.top = '16px'; node.style.left = '24px'; node.style.right = 'auto';
        node.dataset.themeScheme = tokens.scheme;
        for (const [key, value] of Object.entries(tokens)) node.style.setProperty('--sgs-' + key, value); }, { width, tokens });
      await page.evaluate(theme => { document.body.style.background = theme === 'light' ? '#e9e4da' : '#172025'; }, theme);
      await page.waitForTimeout(120);
      for (const offset of [-2, -1, 0, 2]) {
        await host.evaluate((node, offset) => node.style.setProperty('--sgs-font-offset', offset + 'px'), offset);
        if (pair) await details.scrollIntoViewIfNeeded();
        if (view === 'review') {
          await retry.scrollIntoViewIfNeeded();
          assert.ok(await review.evaluate(node => [node, ...node.querySelectorAll('button,.sk-order,.sk-orders')].every(el =>
            el.clientWidth && el.scrollWidth <= el.clientWidth + 1 && (el.tagName !== 'BUTTON' || el.offsetHeight >= 30))));
        }
        assert.ok(await root.evaluate((node, { width, compact, trial, pair }) => {
          const host = node.getRootNode().host.getBoundingClientRect(), panel = node.getBoundingClientRect();
          const shell = node.getRootNode().querySelector('.shell').getBoundingClientRect();
          const fields = node.querySelector('.sk-general-form').getBoundingClientRect();
          const actions = [...node.querySelectorAll('.sk-status button:not([hidden])')].map(button => button.getBoundingClientRect());
          if (pair && ![...node.querySelectorAll('.sk-status, .sk-goods, .sk-row, .sk-row small')].every(element =>
            element.clientWidth > 0 && element.scrollWidth <= element.clientWidth + 1)) return false;
          if (trial) {
            const section = node.querySelector('.sk-trial'), modes = [...section.querySelectorAll('.sgs-segments button')];
            const rect = section.getBoundingClientRect();
            if (modes.length !== 3 || !modes.every(button => button.offsetHeight >= 28 && button.scrollWidth <= button.clientWidth + 1) ||
              ![...section.querySelectorAll('input, button, strong, .sk-trial-head span')].every(element => {
                const bounds = element.getBoundingClientRect();
                return bounds.width && bounds.left >= rect.left - 1 && bounds.right <= rect.right + 1;
              })) return false;
          }
          return host.width === width && shell.width === width && node.scrollWidth <= node.clientWidth + 1 && panel.left >= host.left && panel.right <= host.right &&
            (compact ? !fields.width && actions.length === 2 && actions[0].right <= actions[1].left : fields.left >= panel.left && fields.right <= panel.right) &&
            actions.every(r => r.width >= 30 && r.height >= 30 && r.right <= panel.right);
        }, { width, compact, trial, pair }), `${theme} ${width}px ${offset}px: plugin or general form exceeds its panel`);
        if (prefix && width === 248 && offset !== 0) {
          const file = resolve(output, `${prefix}${theme}-${width}-font${offset}.png`); await host.screenshot({ path: file }); screenshots.push(file);
        }
      }
      await host.evaluate(node => node.style.setProperty('--sgs-font-offset', '0px'));
      assert.equal(await root.getByRole('switch').evaluate(node => getComputedStyle(node).appearance), 'none');
      const file = resolve(output, `${prefix}${theme}-${width}.png`); await host.screenshot({ path: file }); screenshots.push(file);
    }
  }
  await host.locator('[data-category=automation]').click(); await root.waitFor();
  assert.deepEqual(await page.evaluate(() => window[Symbol.for('sgs.ol.toolbox.core')].manager.list().map(p => p.id)), ['seckill']);
  assert.equal(await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.requests.length), 0);
  assert.equal(await root.getByRole('switch').isChecked(), false);
  const edit = root.getByRole('button', { name: '设置购买条件' });
  const refresh = root.getByRole('button', { name: '刷新秒杀列表' });
  const offers = await page.evaluateHandle(() => window.__SGS_TOOLBOX_DEMO__.manager.CurrentSecKills);
  await page.evaluate(() => { window.__SGS_TOOLBOX_DEMO__.manager.CurrentSecKills = []; });
  await root.getByText('秒杀列表暂无商品').waitFor();
  const body = root.locator('.sk-general, .sk-options, .sk-custom, .sk-tags, .sgs-fold');
  assert.ok(await body.evaluateAll(nodes => nodes.length >= 5 && nodes.every(node => !node.getClientRects().length)));
  assert.equal(await root.locator('.sk-row').count(), 0);
  assert.ok(await refresh.isEnabled());
  assert.ok(await root.getByText(/扣除游戏货币/).isVisible());
  await checkLayout('empty');
  await edit.press('Enter');
  await root.locator('.sk-general').waitFor();
  assert.equal(await edit.getAttribute('aria-expanded'), 'true');
  assert.equal(await root.locator('.sgs-fold').isVisible(), false);
  await root.getByRole('textbox', { name: '元宝标价' }).fill('3888');
  await edit.click();
  assert.equal(await root.locator('.sk-general').isVisible(), false);
  await page.evaluate(list => {
    window.__SGS_TOOLBOX_DEMO__.manager.CurrentSecKills = [{ ...list[0], BuyEndTime: undefined }];
  }, offers);
  await root.getByText('商品数据未就绪').waitFor();
  assert.ok(await root.locator('.sk-options').isHidden());
  await page.evaluate(list => {
    const start = list[0].BuyTime;
    window.__SGS_TOOLBOX_DEMO__.manager.CurrentSecKills = [{ ...list[0], BuyTime: start - 100, BuyEndTime: start }];
  }, offers);
  await root.getByText('本场秒杀已结束').waitFor();
  assert.ok(await root.locator('.sk-options').isHidden());
  await page.evaluate(list => {
    window.__SGS_TOOLBOX_DEMO__.manager.CurrentSecKills = [{ ...list[0], BuyTime: list[0].BuyTime + 100 }];
  }, offers);
  await root.locator('.sk-options').waitFor();
  assert.equal(await root.getByRole('textbox', { name: '元宝标价' }).inputValue(), '3888');
  assert.ok(await edit.isHidden());
  await page.evaluate(list => { window.__SGS_TOOLBOX_DEMO__.manager.CurrentSecKills = list; }, offers);
  await root.getByText(/秒杀商品 · 14 项/).waitFor();
  await offers.dispose();
  checks.push('empty, invalid and expired lists collapse, keyboard opens conditions, upcoming offers restore the form without requests');
  await root.getByRole('button', { name: '绘卷毛笔：仅 3 支装', exact: true }).focus(); await page.keyboard.press('Enter');
  assert.equal(await root.getByRole('button', { name: '绘卷毛笔：仅 3 支装', exact: true }).getAttribute('aria-pressed'), 'true');
  assert.equal(await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.requests.length), 0);
  await root.getByRole('switch').focus(); await page.keyboard.press('Space');
  await page.waitForFunction(() => window.__SGS_TOOLBOX_DEMO__.requests.some(r => r[0] === 'buy'));
  const details = root.locator('details.sgs-fold'); await details.locator('summary').click();
  await root.getByText('本场已抢到', { exact: false }).waitFor();
  assert.equal(await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.requests.filter(r => r[0] === 'buy').length), 1);
  await root.getByRole('textbox', { name: '自定义秒杀关键词' }).fill('超长自定义关键词用于窄面板换行检查龙珠'); await root.getByRole('button', { name: '添加关键词', exact: true }).click();
  await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.rename());
  await root.getByRole('button', { name: '刷新秒杀列表', exact: true }).click();
  await checkLayout();
  checks.push('isolated plugin, default-off, keyboard selection/power, confirmed purchase, custom keyword, six themed width screenshots');
  // Unknown result remains pending across core reload and ordinary panel collapse.
  await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.result('unknown'));
  await root.getByRole('button', { name: '功勋：不限数量', exact: true }).click();
  await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.advance(3100));
  await page.waitForFunction(() => window.__SGS_TOOLBOX_DEMO__.requests.filter(r => r[0] === 'buy').length === 2);
  await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.advance(1300));
  await root.getByText('结果未确认，等待库存核实', { exact: false }).first().waitFor();
  const count = await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.requests.filter(r => r[0] === 'buy').length);
  const pendingOffers = await page.evaluateHandle(() => window.__SGS_TOOLBOX_DEMO__.manager.CurrentSecKills.splice(0));
  await details.waitFor({ state: 'hidden' });
  assert.ok(await root.getByRole('switch').isChecked());
  assert.match(await root.getByRole('status').innerText(), /购买结果未确认/);
  await page.evaluate(list => { window.__SGS_TOOLBOX_DEMO__.manager.CurrentSecKills = list; }, pendingOffers);
  await pendingOffers.dispose();
  await details.getByText('结果未确认，等待库存核实', { exact: false }).first().waitFor();
  assert.ok(await root.getByRole('button', { name: '删除关键词 超长自定义关键词用于窄面板换行检查龙珠' }).isVisible());
  checks.push('removing products keeps power and pending payment feedback visible, restoring them preserves keyword selection');
  await page.evaluate(async ({ pkg, upgrade }) => { const m = window[Symbol.for('sgs.ol.toolbox.core')].manager;
    await m.install(pkg); await m.disable('seckill'); await m.enable('seckill'); await m.reload('seckill'); await m.install(upgrade); await m.rollback('seckill'); }, { pkg, upgrade });
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.requests.filter(r => r[0] === 'buy').length), count);
  assert.equal(await page.evaluate(() => window[Symbol.for('sgs.ol.toolbox.core')].manager.list()[0].version), bundle.manifest.version);
  const subscriptions = await page.evaluate(() => Object.fromEntries(Object.entries(window.__SGS_TOOLBOX_DEMO__.proxy._events).map(([k, v]) => [k, v.length])));
  assert.equal(subscriptions.DbsCBuyShopogoodsRep, 1);
  await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.advance(16000));
  const review = root.locator('.sk-review');
  await review.waitFor();
  await review.locator('summary').press('Enter');
  await review.getByText(/皮肤包 ×1/).waitFor();
  const retry = review.getByRole('button', { name: '未扣款，允许重试' });
  await checkLayout('review');
  page.once('dialog', async dialog => { assert.match(dialog.message(), /再次扣款/); await dialog.dismiss(); });
  await retry.press('Enter');
  assert.equal(await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.requests.filter(r => r[0] === 'buy').length), count);
  page.once('dialog', dialog => dialog.accept());
  await retry.click();
  await page.waitForFunction(n => window.__SGS_TOOLBOX_DEMO__.requests.filter(r => r[0] === 'buy').length === n + 1, count);
  await review.waitFor({ state: 'hidden' });
  const removed = await page.evaluateHandle(() => {
    const game = window.__SGS_TOOLBOX_DEMO__; game.advance(16000); return game.manager.CurrentSecKills.splice(0);
  });
  await review.locator('summary').click();
  await review.getByText(/皮肤包 ×1/).waitFor();
  page.once('dialog', dialog => dialog.accept());
  await review.getByRole('button', { name: '本场跳过' }).tap();
  await review.waitFor({ state: 'hidden' });
  await page.evaluate(list => { window.__SGS_TOOLBOX_DEMO__.manager.CurrentSecKills = list; }, removed);
  await removed.dispose();
  await root.getByText(/本场已跳过/).waitFor({ state: 'attached' });
  assert.equal(await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.requests.filter(r => r[0] === 'buy').length), count + 1);
  checks.push('pending review after reload: cancel, explicit retry once, skip removed offer, no repeat when it reappears');
  await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.switchAccount(42)); await page.waitForTimeout(400);
  await root.getByText('等待商品列表同步').waitFor();
  assert.ok(await root.locator('.sk-options').isHidden());
  await edit.click();
  assert.equal(await root.getByRole('textbox', { name: '元宝标价' }).inputValue(), '');
  assert.equal(await root.getByRole('switch').isChecked(), false); assert.equal(await root.getByRole('button', { name: '删除关键词 超长自定义关键词用于窄面板换行检查龙珠' }).count(), 0);
  await page.evaluate(() => {
    const game = window.__SGS_TOOLBOX_DEMO__;
    game.result('success');
    game.proxy.event('decodeClientNewSeckillInfoRep');
  });
  await root.getByRole('button', { name: '功勋：不限数量', exact: true }).click();
  await root.getByRole('button', { name: '皮肤包：不限数量', exact: true }).click();
  const generalPrice = root.getByRole('textbox', { name: '元宝标价' });
  await generalPrice.fill('6666');
  await root.getByRole('textbox', { name: '武将名（选填）' }).fill('马承');
  await generalPrice.press('Enter');
  await generalPrice.fill('3888');
  await root.getByRole('button', { name: '添加武将条件', exact: true }).click();
  assert.equal(await root.getByRole('button', { name: '删除武将条件 马承 · 6666 元宝' }).count(), 1);
  assert.equal(await root.getByRole('button', { name: '删除武将条件 全部武将 · 3888 元宝' }).count(), 1);
  await root.getByRole('switch').click();
  await page.waitForFunction(() => window.__SGS_TOOLBOX_DEMO__.requests.some(row => row[0] === 'buy' && row[1] === 42 && row[4] === 9));
  await root.locator('.sk-row').filter({ hasText: '马承 ×1' }).filter({ hasNotText: '界马承' }).getByText('本场已抢到', { exact: false }).waitFor({ state: 'attached' });
  await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.advance(3100));
  await page.waitForFunction(() => window.__SGS_TOOLBOX_DEMO__.requests.some(row => row[0] === 'buy' && row[1] === 42 && row[4] === 10));
  await root.locator('.sk-row').filter({ hasText: '杨艳' }).getByText(/本场已抢到/).waitFor({ state: 'attached' });
  assert.deepEqual(await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.requests.filter(row => row[0] === 'buy' && row[1] === 42).map(row => row[4])), [9, 10]);
  const generalFile = resolve(output, 'general-prices-248.png');
  await host.evaluate(node => { node.style.width = node.shadowRoot.querySelector('.shell').style.width = '248px'; });
  assert.equal(await root.evaluate(node => node.scrollWidth > node.clientWidth + 1), false);
  await host.screenshot({ path: generalFile }); screenshots.push(generalFile);
  await root.getByRole('switch').click();
  await page.evaluate(() => {
    const game = window.__SGS_TOOLBOX_DEMO__;
    game.advance(3100); // Finish the prior general purchase's cooldown on the simulated clock.
    game.showTrials();
  });
  await root.getByText(/秒杀商品 · 3 项/).waitFor();
  const trials = root.locator('.sk-trial'), named = trials.getByRole('button', { name: '指定武将' });
  const trialInput = trials.getByRole('textbox', { name: '体验卡武将名' });
  assert.equal(await trials.getByRole('button', { name: '关闭' }).getAttribute('aria-pressed'), 'true');
  await named.press('Enter');
  await trials.getByRole('button', { name: '添加体验卡武将 孙翎鸾' }).click();
  await trials.getByRole('button', { name: '移除体验卡武将 孙翎鸾' }).click();
  assert.equal(await root.locator('.sk-row[data-selected=true]').count(), 0);
  await trialInput.fill('族诸葛果（１天）'); await trialInput.press('Enter');
  await trials.getByRole('button', { name: '移除体验卡武将 族诸葛果' }).waitFor();
  await root.getByText(/秒杀商品 · 3 项 · 已选 1 项/).waitFor();
  await trials.scrollIntoViewIfNeeded();
  await checkLayout('trial');
  const cardBuys = () => page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.requests.filter(r => r[0] === 'buy' && r[2] === 3001).map(r => r[4]));
  await root.getByRole('switch').click();
  await root.getByRole('status').filter({ hasText: /等待开抢：族诸葛果/ }).waitFor();
  assert.deepEqual(await cardBuys(), []);
  await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.advance(60000));
  const confirmed = name => root.locator('.sk-row').filter({ hasText: name }).getByText(/本场已抢到/).waitFor({ state: 'attached' });
  await confirmed('族诸葛果');
  await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.advance(3100));
  await page.waitForTimeout(450);
  assert.deepEqual(await cardBuys(), [23]);
  await trials.getByRole('button', { name: '全部' }).click();
  await confirmed('孙翎鸾');
  await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.advance(3100));
  await confirmed('谋张星彩');
  assert.deepEqual(await cardBuys(), [23, 21, 22]);
  await named.click();
  await trials.getByRole('button', { name: '移除体验卡武将 族诸葛果' }).waitFor();
  checks.push('trial cards default off, add/remove by suggestion and pasted name, no early debit, named then all buy the three 500-silver items once each');
  await page.setViewportSize({ width: 900, height: 340 });
  await trials.scrollIntoViewIfNeeded();
  const lowFile = resolve(output, 'low-height.png'); await host.screenshot({ path: lowFile }); screenshots.push(lowFile);
  // Hold the first reply and the game clock. A different card in the same
  // activity should be sent by the normal poll before the first stock recheck.
  await page.setViewportSize({ width: 1120, height: 900 });
  await page.evaluate(() => {
    const game = window.__SGS_TOOLBOX_DEMO__;
    game.switchAccount(43); game.showTrials(); game.advance(60000); game.result('unknown');
  });
  await root.getByText('等待商品列表同步').waitFor();
  await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.proxy.event('decodeClientNewSeckillInfoRep'));
  await named.click();
  for (const name of ['孙翎鸾', '谋张星彩']) await trials.getByRole('button', { name: '添加体验卡武将 ' + name }).click();
  await root.getByText(/秒杀商品 · 3 项 · 已选 2 项/).waitFor();
  if (!await details.evaluate(node => node.open)) await details.locator('summary').click();
  await root.getByRole('switch').click();
  await page.waitForFunction(() => window.__SGS_TOOLBOX_DEMO__.requests.some(r => r[0] === 'buy' && r[1] === 43 && r[4] === 21));
  await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.result('success'));
  await confirmed('谋张星彩');
  const pairBuys = () => page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.requests.filter(r => r[0] === 'buy' && r[1] === 43).map(r => r[4]));
  assert.deepEqual(await pairBuys(), [21, 22]);
  await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.advance(3200));
  await root.getByRole('status').filter({ hasText: '已抢到 1 项，1 项待核实' }).waitFor();
  await details.locator('.sk-row').filter({ hasText: '孙翎鸾' }).getByText(/等待库存核实/).waitFor();
  await checkLayout('pair');
  await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.proxy.event('DbsCBuyShopogoodsRep', { Protocol: { GoodsBaseID: 21, Result: 1 } }));
  await confirmed('孙翎鸾');
  await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.advance(31000));
  await root.getByRole('status').filter({ hasText: '当前目标已完成' }).waitFor();
  assert.deepEqual(await pairBuys(), [21, 22]);
  checks.push('two selected cards in one activity: second confirmed before first stock check, late first reply reconciled without duplicate orders');
  await page.evaluate(() => { const game = window.__SGS_TOOLBOX_DEMO__; game.result('unknown'); });
  await trials.getByRole('button', { name: '添加体验卡武将 族诸葛果' }).click();
  await page.waitForFunction(() => window.__SGS_TOOLBOX_DEMO__.requests.some(r => r[0] === 'buy' && r[1] === 43 && r[4] === 23));
  await page.evaluate(() => {
    const game = window.__SGS_TOOLBOX_DEMO__; game.advance(16000);
    game.proxy.event('decodeClientNewSeckillStockRep', { Protocol: { Data: { ProtoObj: {
      act_id: 3001, stock_info: [{ item_id: 1000103, my_buy_cnt: 1 }] } } } });
  });
  await confirmed('族诸葛果');
  assert.deepEqual(await pairBuys(), [21, 22, 23]);
  checks.push('late stock packet confirms the exact third card without a purchase reply or change to cached counts');
  await page.evaluate(() => {
    const game = window.__SGS_TOOLBOX_DEMO__; game.advance(60000); game.showTrials(); game.advance(60000);
  });
  await page.waitForFunction(() => window.__SGS_TOOLBOX_DEMO__.requests.filter(r => r[0] === 'buy' && r[1] === 43).length >= 4);
  await root.getByRole('switch').click();
  const beforeNext = await page.evaluate(() => {
    const game = window.__SGS_TOOLBOX_DEMO__;
    game.advance(7 * 86400000); game.showTrials();
    return game.requests.filter(r => r[0] === 'stock').length;
  });
  await root.getByRole('switch').click(); await refresh.click();
  await root.getByRole('status').filter({ hasText: /等待开抢/ }).waitFor();
  assert.ok(await review.isHidden());
  assert.equal(await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.requests.filter(r => r[0] === 'stock').length), beforeNext);
  await page.evaluate(() => { const game = window.__SGS_TOOLBOX_DEMO__; game.result('success'); game.advance(60000); });
  await confirmed('孙翎鸾');
  assert.deepEqual(await pairBuys(), [21, 22, 23, 21, 21]);
  checks.push('a week-old unconfirmed order is excluded on refresh and the same item in a new sale can be bought');
  await page.evaluate(async () => { const api = window[Symbol.for('sgs.ol.toolbox.core')]; await api.manager.uninstall('seckill'); });
  assert.equal(await root.count(), 0);
  assert.equal(await page.evaluate(() => window.__SGS_TOOLBOX_DEMO__.proxy._events.DbsCBuyShopogoodsRep.length), 0);
  checks.push('pending debit survives install/disable/enable/reload/upgrade/rollback; subscriptions do not accumulate; account defaults off; uninstall cleans listeners');
  checks.push('two exact general prices, optional complete name, and no purchase of another name, an owned general or same-price skin');
  assert.deepEqual(errors, []);
  await writeFile(resolve(output, 'report.json'), JSON.stringify({ environment: 'offline Chrome synthetic game fixture; not official live gameplay', checks, screenshots, errors }, null, 2));
  console.log(JSON.stringify({ checks, screenshots, errors }, null, 2));
} catch (e) { console.error('Browser checks failed; page errors:', errors); throw e; }
finally { await browser?.close(); await server.close(); }
