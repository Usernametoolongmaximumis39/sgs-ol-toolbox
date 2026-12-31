import { tokenItemId } from './guild-shop.js';
import { findExchangeViews } from './exchange-native.js';
import { isNativeNodeMounted } from '../../shared/native-tree.js';
import { read } from '../../shared/safe-read.js';
import { watchNativeWindowEvents } from '../../shared/window-cache.js';

const DISCOVERY_INTERVAL = 1500;

function shopIsVisible(shop, stage) {
  for (let node = shop, depth = 0; node && depth++ < 64; node = node.parent) {
    if (node.destroyed || node.visible === false || node.alpha < .99) return false;
    if (node === stage) return true;
    // The purchase window and the shop's enclosing window share a native layer. The modal mask
    // blocks the whole shop, including controls outside the purchase window.
    for (const name of ['GuildShopExchangeWindow', 'GuildLingPaiRecordWindow', 'NormalShopBuyWindow', 'ConfirmBuyWindow', 'GiftPackShopBuyWindow', 'DressShopBuyWindow']) {
      const purchase = node.parent?.getChildByName?.(name);
      if (purchase && !purchase.destroyed && purchase.visible) return false;
    }
  }
  return false;
}

function itemId(item, shop) {
  if (Array.isArray(shop.guildShopList)) {
    if (!item.itemData || item.goodsinfo !== item.itemData.goodsinfo) return;
    return tokenItemId(item.itemData);
  }
  if (!Array.isArray(shop.itemUIs)) return item.limitInfo?.ItemID;
  const data = item.ItemData;
  return item.PriceType === 1 && data?.item_id === data?.goodsinfo?.ID ? data?.item_id : undefined;
}

// Native silver and guild cards leave a strip below the icon. Flat draw items have
// coordinates local to the page, not their own Laya Sprite transforms.
function anchor(L, shop, item) {
  const point = Array.isArray(shop.itemUIs) || Array.isArray(shop.guildShopList)
    ? new L.Point(item.x + 5, item.y + item.height - 22)
    : new L.Point(item.x + item.width - 52, item.y + 3);
  return shop.localToGlobal?.(point);
}

function position(button, point, rect, stage) {
  const scale = Math.min(rect.width / stage.width, rect.height / stage.height);
  const left = `${rect.left + point.x * rect.width / stage.width}px`;
  const top = `${rect.top + point.y * rect.height / stage.height}px`;
  if (button.style.left !== left) button.style.left = left;
  if (button.style.top !== top) button.style.top = top;
  if (button.getAttribute('role') === 'switch') {
    const transform = scale < 1 ? `scale(${scale.toFixed(3)})` : '';
    if (button.style.transform !== transform) button.style.transform = transform;
  }
}

export function createExchangeUI(ctx, controller, adapter, silver, guild) {
  const doc = ctx.document, controls = new Map(), owners = new Map(), root = doc.createElement('div');
  root.dataset.shopAutoExchange = '';
  const style = doc.createElement('style');
  style.textContent = `[data-shop-auto-exchange]{position:fixed;inset:0;pointer-events:none;z-index:10020}
    [data-shop-auto-exchange] button{position:absolute;pointer-events:auto;box-sizing:border-box;height:24px;min-width:62px;padding:0 8px;display:flex;align-items:center;justify-content:center;gap:5px;border:1px solid #63583e;border-radius:12px;background:linear-gradient(#302c24,#191a1b);box-shadow:0 2px 5px #0007,inset 0 1px #ffffff0a;color:#bcb5a5;font:11px/22px 'Microsoft YaHei',sans-serif;cursor:pointer;white-space:nowrap}
    [data-shop-auto-exchange] button[aria-checked=true]{border-color:#b99b5d;color:#f1d797;background:linear-gradient(#4a3e25,#29251e)}
    [data-shop-auto-exchange] button:focus-visible{outline:2px solid #f1d797;outline-offset:2px}
    [data-shop-auto-exchange] button:disabled{cursor:default;opacity:.55}
    [data-shop-auto-exchange] button[hidden]{display:none}
    [data-shop-auto-exchange] .exchange-mark{font-size:12px;width:12px;text-align:center}
    [data-shop-auto-exchange] button[role=switch]{transform-origin:top left;height:22px;min-width:0;width:62px;gap:3px;padding:0 3px;line-height:20px;touch-action:manipulation}
    [data-shop-auto-exchange] [role=switch] .exchange-mark{width:21px;height:12px;border-radius:6px;background:#101214;box-shadow:inset 0 0 0 1px #716952}
    [data-shop-auto-exchange] [role=switch] .exchange-mark:after{content:'';display:block;width:8px;height:8px;border-radius:50%;margin:2px;background:#bcb5a5}
    [data-shop-auto-exchange] [role=switch][aria-checked=true] .exchange-mark:after{background:#f1d797;transform:translateX(9px)}
    [data-shop-auto-exchange] button:hover:not(:disabled){border-color:#e1c382}`;
  root.append(style); doc.body.append(root);
  const accounts = new WeakMap();
  let shops = [], previousStage, lastDiscovery = -Infinity, queued = false;
  const bindWindows = watchNativeWindowEvents(ctx.scope, null, queueDiscovery);
  function queueDiscovery() {
    if (queued || ctx.scope.signal.aborted) return;
    queued = true;
    ctx.scope.timeout(() => { queued = false; refresh(true); }, 0);
  }
  function refresh(forceDiscovery = false) {
    if (ctx.scope.signal.aborted) return;
    const L = ctx.window.Laya ?? ctx.window.laya, stage = adapter.ready?.() === false ? null : L?.stage;
    bindWindows(stage ? read(() => ctx.game?.getDispatcher?.()) ?? null : null);
    if (stage !== previousStage) { previousStage = stage; lastDiscovery = -Infinity; shops = []; }
    if (!doc.hidden && stage && (forceDiscovery || Date.now() - lastDiscovery >= DISCOVERY_INTERVAL)) {
      lastDiscovery = Date.now();
      shops = findExchangeViews(stage, read(() => ctx.game?.getClass?.('ShopYLPropNormalView')));
    }
    const visibleShops = doc.hidden ? [] : shops.filter(shop => shopIsVisible(shop, stage));
    if (!visibleShops.length) {
      // Keep mounted shops under a native modal; they can resume as soon as it closes.
      for (const [item, button] of controls) {
        if (isNativeNodeMounted(owners.get(item), stage, 64)) button.hidden = true;
        else { button.remove(); controls.delete(item); owners.delete(item); }
      }
      if (!controls.size) stopFollowing();
      return;
    }
    const canvas = L?.Render?.canvas || doc.querySelector('canvas'), rect = canvas?.getBoundingClientRect?.();
    const seen = new Set();
    if (rect?.width && stage?.width) for (const shop of visibleShops) {
      const money = Array.isArray(shop.itemUIs), tokens = Array.isArray(shop.guildShopList);
      const extra = tokens ? guild : money ? silver : null;
      if ((money || tokens) && !extra) continue;
      const api = extra?.adapter ?? adapter, control = extra?.controller ?? controller;
      const state = api.snapshot(), rows = new Map(state.rows.map(row => [row.id, row])), view = control.view();
      const unit = tokens ? '公会令牌' : money ? '银两' : '地主豆';
      const price = item => tokens ? item.goodsinfo.gouyu : item.ItemData.goodsinfo.tongqian;
      for (const item of money ? shop.itemUIs : shop.itemList) {
        if (!item || item.visible === false || item.destroyed) continue;
        const id = itemId(item, shop), row = rows.get(id);
        if (!row || (extra ? price(item) !== row.price : !item.goodsinfo)) continue;
        const point = anchor(L, shop, item);
        if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
        seen.add(item);
        let button = controls.get(item);
        if (!button) {
          button = doc.createElement('button'); button.type = 'button'; button.setAttribute('role', extra ? 'switch' : 'checkbox');
          if (money) button.dataset.silver = '';
          if (tokens) button.dataset.guildToken = '';
          button.innerHTML = '<span class="exchange-mark" aria-hidden="true"></span><span class="exchange-label"></span>';
          button.addEventListener('click', event => {
            event.stopPropagation();
            if (!shopIsVisible(shop, (ctx.window.Laya ?? ctx.window.laya)?.stage)) return;
            const current = itemId(item, shop);
            if (!current || item.destroyed || item.visible === false || button.hidden || button.disabled ||
                String(current) !== button.dataset.itemId || api.account() !== accounts.get(button)) return;
            if (extra) {
              const live = api.snapshot();
              if (tokens && !live.officer && !control.selected(current)) return;
              if (!live.rows.some(r => r.id === current && r.price === price(item))) return;
            }
            control.toggle(current, !control.selected(current));
            refresh();
          });
          for (const event of ['pointerdown', 'mousedown', 'dblclick']) button.addEventListener(event, e => e.stopPropagation());
          root.append(button); controls.set(item, button); owners.set(item, shop);
        }
        const selected = control.selected(id), limit = extra ? row.limit : item.limitInfo.MaxBuyCount;
        const period = { 1: '日', 2: '周', 3: '月' }[extra ? row.period : item.limitInfo.MaxBuyType];
        const name = extra ? row.name : item.goodsinfo.name;
        button.dataset.itemId = String(id);
        accounts.set(button, api.account());
        button.hidden = false;
        button.disabled = !accounts.get(button) || !period || !(limit > 0) || tokens && !state.officer && !selected;
        button.setAttribute('aria-checked', String(selected));
        button.setAttribute('aria-label', `${name || '商品'}自动兑换`);
        button.title = period ? `每${row.interval > 1 ? row.interval : ''}${period}限购 ${limit} 份，每份消耗 ${row.price} ${unit}。按账号保存，选中后等待 5 秒，自动买至限购上限。余额不足时先买可负担的份数，余额变化后再检查。再次点击可取消未发送的购买。` : '无周期限购，不支持自动兑换';
        if (tokens) button.title = state.officer
          ? `每${period}限购 ${limit} 份，每份消耗 ${row.price} 公会令牌，不使用元宝。按账号和公会保存。5 秒后按余额和游戏限额分批购买，关闭商店后仍会继续。再次点击可取消后续购买。`
          : '只有会长和副会长可以使用公会令牌。';
        if (!extra) button.querySelector('.exchange-mark').textContent = selected ? '✓' : '+';
        button.querySelector('.exchange-label').textContent = view.countdown?.id === id ? `${view.countdown.seconds}秒` : selected ? '已选' : '自动';
        position(button, point, rect, stage);
      }
    }
    for (const [item, button] of controls) if (!seen.has(item)) { button.remove(); controls.delete(item); owners.delete(item); }
    if (controls.size) scheduleFollow();
    else stopFollowing();
  }
  // Visibility and positioning follow the native frame, independently of the
  // slower business-data poll. Flat items have no display lifecycle of their own.
  let frame;
  const requestFrame = typeof ctx.window.requestAnimationFrame === 'function'
    ? callback => ctx.window.requestAnimationFrame(callback) : callback => setTimeout(callback, 16);
  const cancelFrame = typeof ctx.window.cancelAnimationFrame === 'function'
    ? id => ctx.window.cancelAnimationFrame(id) : id => clearTimeout(id);
  function scheduleFollow() {
    if (frame === undefined && !doc.hidden && !ctx.scope.signal.aborted) frame = requestFrame(followWindow);
  }
  function stopFollowing() {
    if (frame !== undefined) { cancelFrame(frame); frame = undefined; }
  }
  const followWindow = () => {
    frame = undefined;
    const L = ctx.window.Laya ?? ctx.window.laya, stage = L?.stage;
    const visibility = new Map();
    let rect, hasMountedShop = false;
    for (const [item, button] of controls) {
      const shop = owners.get(item);
      if (!visibility.has(shop)) {
        const mounted = isNativeNodeMounted(shop, stage, 64);
        visibility.set(shop, mounted && shopIsVisible(shop, stage));
        hasMountedShop ||= mounted;
      }
      const hidden = item.destroyed || item.visible === false || !visibility.get(shop) ||
        String(itemId(item, shop)) !== button.dataset.itemId;
      if (button.hidden !== hidden) button.hidden = hidden;
      if (!hidden && rect === undefined) {
        const canvas = L?.Render?.canvas || doc.querySelector('canvas');
        rect = canvas?.getBoundingClientRect?.() ?? null;
      }
      if (!button.hidden && rect?.width && stage?.width) {
        const point = anchor(L, shop, item);
        if (point) position(button, point, rect, stage);
      }
    }
    if (hasMountedShop) scheduleFollow();
  };
  if (ctx.game?.onSceneChange) ctx.scope.add(ctx.game.onSceneChange(queueDiscovery));
  ctx.scope.listen(doc, 'visibilitychange', () => {
    if (doc.hidden) stopFollowing();
    else queueDiscovery();
  });
  ctx.scope.add(() => { stopFollowing(); controls.clear(); owners.clear(); root.remove(); });
  return { refresh };
}
