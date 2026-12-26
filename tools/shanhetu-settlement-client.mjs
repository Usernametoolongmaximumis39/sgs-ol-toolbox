import assert from 'node:assert/strict';

// Read-only resource replay on a fresh login page. No account or game socket.
export async function openSettlementClient(browser, viewport, className) {
  const context = await browser.newContext({ viewport });
  const cachedClient = process.env.SGS_SHANHETU_SETTLEMENT_CLIENT;
  await context.routeWebSocket('**/*', socket => socket.close());
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.protocol !== 'https:' || !/(?:^|\.)sanguosha\.com$/i.test(url.hostname) || route.request().method() !== 'GET') return route.abort();
    if (cachedClient && url.pathname === '/220/h5_2/sgsGame_a.sgs') return route.fulfill({ path: cachedClient });
    return route.continue();
  });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  assert.equal((await page.goto('https://web.sanguosha.com/220/h5_2/index_210000.php', { waitUntil: 'domcontentloaded' })).status(), 200);
  await page.waitForFunction(name => {
    if (!window.Laya?.stage || !Laya.ClassUtils.getClass(name)) return false;
    const queue = [Laya.stage];
    for (const node of queue) {
      if (node.SceneName === 'LoginScene' && node.initialized) { window.login = node; return true; }
      queue.push(...(node._children || []));
    }
    return false;
  }, className);
  return { context, page, errors };
}
