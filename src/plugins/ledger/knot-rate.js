import { cachedNativeWindow, isMountedWindowNode } from '../../shared/window-cache.js';
import { read } from '../../shared/safe-read.js';
import { findNativeListenerOwner } from '../../shared/native-manager.js';
import { integer } from './model.js';

const supportsExchange = m => m && !m.destroyed && typeof m.GetExchangeTimes === 'function';
function exchangeManager(ctx, dispatcher) {
  // The window manager and activity manager share the classic client's live manager list.
  const owner = findNativeListenerOwner(dispatcher, ['OPEN_WINDOW'], m => m?.WindowInstanceDict);
  const managers = owner?.constructor?.managerList;
  const activity = Array.isArray(managers) && managers.find(supportsExchange);
  if (activity) return activity;
  const current = read(() => ctx.game.getActivityManager());
  if (supportsExchange(current)) return current;
  return ctx.native.manager('ActivityManager', 'ClientExchangeInfoNtf', supportsExchange)
    || ctx.native.manager('ActivityManager', 28004, supportsExchange);
}

// The shop ID differs from the prayer round. Product IDs repeat across shops.
export function knotRate(balance, times, shop, exchange) {
  if (!integer(times) || !times || !integer(balance.count) || !exchange ||
      !shop?.goods?.length || Number(shop.itemid) !== balance.id || !(Number(shop.id) > 0)) return '—';
  let total = balance.count;
  for (const product of shop.goods) {
    const amount = exchange.GetExchangeTimes(Number(shop.id), Number(product.Id));
    if (!integer(amount)) return '—';
    if (!amount) continue;
    const cost = Number(product.exchangecount1);
    if (!integer(cost) || !cost) return '—';
    total += cost * amount;
  }
  return integer(total) ? (100 * total / times).toFixed(2) + '%' : '—';
}

export function createKnotRate(ctx, knotBalance) {
  let row, config, nativeShop, loading = false, retryAt = 0;
  // These are flat draw commands and do not appear in Laya's _children.
  ctx.ui?.onOriginalScreenshot?.(tx => {
    if (row && !row.task.destroyed) for (const part of row.parts) if (!part.destroyed) tx.hide(part);
  });
  function clear() {
    if (!row) return;
    const { task, parts } = row;
    row = null;
    if (!task.destroyed) for (const part of parts) read(() => task.removeDrawChild(part, true));
  }
  async function loadShop() {
    if (loading || Date.now() < retryAt) return;
    loading = true;
    try { config = await ctx.game.loadConfigData('ff_exchange_new'); }
    catch { retryAt = Date.now() + 5000; }
    finally { loading = false; }
  }
  function refresh() {
    const stage = (ctx.window.Laya ?? ctx.window.laya)?.stage;
    const dispatcher = stage && ctx.game.getDispatcher();
    const win = stage && cachedNativeWindow(dispatcher, 'BlessNewWindowView');
    const task = win?.taskUI, round = Number(task?.roundID);
    if (!round || !isMountedWindowNode(stage, task) || Number(win.selectId) !== round ||
        !task.timesTitleNumTxt || !task.timesTitleTxt || !task.bgTex || task.bgTex.visible === false) return clear();
    const balance = knotBalance(round);
    if (!balance) return clear();
    const shown = String(win.tongxinTxt?.text ?? '').trim();
    const count = /^\d+$/.test(shown) ? Number(shown) : balance.count;
    // The shop view retains the full price list, including other pages and tabs.
    // Keep only public prices when it closes. Read personal amounts anew each tick.
    const view = cachedNativeWindow(dispatcher, 'BlessNewShopWindow');
    const vo = view?.blessExchangeVO;
    if (Number(view?.roundID) === round && Number(vo?.itemid) === balance.id && vo.id > 0) {
      const goods = vo.goods?.length ? vo.goods : vo.GoodQZs;
      if (goods?.length) nativeShop = { round, id: vo.id, itemid: balance.id, goods };
    }
    let shop = nativeShop?.round === round && nativeShop.itemid === balance.id ? nativeShop : null;
    if (!shop) {
      config ||= read(() => ctx.game.getConfigData('ff_exchange_new'));
      if (!config) void loadShop();
      shop = config?.root?.Common?.find(s => Number(s.type) === 3 && Number(s.pram) === round && Number(s.itemid) === balance.id);
    }
    const exchange = exchangeManager(ctx, dispatcher);
    const { bgTex: bg, timesTitleTxt: title, timesTitleNumTxt: num } = task;
    const times = Number(String(num.text).replace(/[,，]/g, '').trim() || NaN);
    let value = !integer(times) ? '待次数' : !times ? '—' : !integer(count) ? '待余额'
      : !shop ? '请开商店' : !exchange ? '待记录' : knotRate({ id: balance.id, count }, times, shop, exchange);
    if (times > 0 && value === '—') value = '待明细';
    if (row?.task !== task || row.bg !== bg) {
      clear();
      const parts = [];
      row = { task, bg, parts };
      const back = new bg.constructor(bg.texture);
      task.addDrawChild(back);
      parts.push(back);
      for (const [sample, text] of [[title, '出节率:'], [num, value]]) {
        const label = sample.constructor.Create(task, text, sample.fontSize, sample.color, bg.width, bg.height, sample.font);
        parts.push(label);
        label.align = 'left';
        label.valign = 'middle';
      }
    }
    const [back, caption, rate] = row.parts;
    if (rate.text !== value) rate.text = value;
    const y = bg.y - bg.height - 2;
    back.size(bg.width, bg.height);
    back.posInteger(bg.x, y);
    caption.posInteger(title.x, y);
    rate.posInteger(num.x, y);
  }
  function tick() {
    if (ctx.scope.signal.aborted) return;
    try { refresh(); } catch { clear(); }
  }
  ctx.scope.add(clear);
  ctx.scope.interval(tick, 500);
  tick();
  return tick;
}
