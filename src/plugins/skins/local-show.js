import { findNativeListenerOwner } from '../../shared/native-manager.js';
import { isNativeNodeVisibleOnStage } from '../../shared/native-tree.js';
import { resolveSkinRuntime } from './runtime.js';

const GOODS = 'sys_gs_dbs_fs_goodsbaseinfo';
// The native SgxNoSuitID is a single "敬请期待" entry, not a wearable set.
const EMPTY_SHOW = 3051609;
const usableId = id => Number.isSafeInteger(id) && id > 0 && id !== EMPTY_SHOW;
const placeholder = name => typeof name === 'string' && /^(?:敬请期待|即将开放|暂未开放|待定|预留|占位)(?:[.。…！!\s\d]*)$/.test(name.trim());
export function usableShowRow(row) {
  const { type, data } = row || {};
  if (!data || placeholder(data.name) || placeholder(data.baseInfo?.name)) return false;
  if (type === 2) {
    const parts = data.AvatarItemIDList;
    return Array.isArray(parts) && parts.length > 0 && parts.every(usableId);
  }
  if (type === 0) return Array.isArray(data) && data.length > 0 &&
    data.every(id => Number.isSafeInteger(Number(id)) && Number(id) >= 0 && Number(id) !== Math.floor(EMPTY_SHOW / 100)) &&
    data.some(id => Number(id) > 0);
  return usableId(data.BaseID) && Boolean(data.baseInfo);
}
const owners = self => [self?._events?.UPDATE_SGX_SHOW].flat().map(h => h?.caller).filter(o => o && !o.destroyed);
const current = obj => [obj.bgId, obj.avatarId, obj.borderId];
const valid = ids => Array.isArray(ids) && ids.length === 3 && usableId(ids[1]) &&
  ids.every(id => Number.isSafeInteger(id) && id >= 0 && id <= 0xffffffff);

// Use the native goods decoder to create display records with zero inventory.
// Different rental durations of the same component share a FourID.
export function showCatalogue(config, sample) {
  const root = config?.root || config, rows = root?.goodslist?.goods;
  if (!Array.isArray(rows) || !sample?.encodeByIdAndNum) return;
  const aliases = new Map((root.abbreviation?.field || []).map(f => [f.Long, f.Short]));
  const field = (row, key) => row[key] ?? row[aliases.get(key)];
  const groups = new Map([12, 13, 14, 36].map(type => [type, new Map()]));
  for (const row of rows) {
    const type = Number(field(row, 'TypeID')), group = groups.get(type);
    if (!group) continue;
    const id = Number(field(row, 'ID'));
    if (!usableId(id) || placeholder(field(row, 'name'))) continue;
    const key = type === 36 ? parseInt(field(row, 'usedeffect'), 10) : Math.floor(id / 100);
    if (!key || group.get(key)?.baseInfo.isForeverProp) continue;
    const item = Object.create(Object.getPrototypeOf(sample));
    sample.encodeByIdAndNum.call(item, id, 0);
    if (item.baseInfo?.TypeID === type && !placeholder(item.baseInfo.name)) group.set(key, item);
  }
  return groups;
}

// Limit extra rows to synchronous enumeration on the wardrobe tab. Keep all
// ownership queries in the item renderer, shop and collection album intact.
function during(target, key, replace, run) {
  const own = Object.getOwnPropertyDescriptor(target, key), original = target[key];
  if (typeof original !== 'function') return run();
  const wrapper = replace(original.bind(target));
  target[key] = wrapper;
  try { return run(); }
  finally {
    if (target[key] === wrapper) {
      if (own) Object.defineProperty(target, key, own);
      else delete target[key];
    }
  }
}

function originalItem(manager, id, name) {
  const general = manager.GetOriSkinGeneralId(id);
  if (!general) return;
  return { BaseID: id, Count: 0, IsYuanHua: true, YuanHuaGeneralId: general, YuanHuaSkinID: id,
    baseInfo: manager.createOriSkinBaseInfo(id, name) };
}

export function enumerateShow(method, manager, runtime, groups, run) {
  if (method === 'updateSuitShowView') {
    return during(manager, 'GetBagSuitNum', original => function (...args) {
      return during(manager, 'hasItem', () => id => usableId(Number(id)), () => original(...args))
        .filter(data => usableShowRow({ type: 2, data }));
    }, run);
  }
  if (method === 'updateOneShowView') {
    return during(manager, 'getMySgxListOnlyoneByType', original => (type, ...args) =>
      during(runtime.goodsManager, 'GetGoodsListByType', get => kind => {
        const items = get(kind) || [], group = groups.get(kind);
        if (kind !== type || !group) return items;
        const owned = new Set(items.map(item => Math.floor(item.BaseID / 100)));
        return items.concat([...group].filter(([id]) => !owned.has(id)).map(([, item]) => item));
      }, () => original(type, ...args)), run);
  }
  return during(manager, 'getMySkinShowListByType', original => (...args) =>
    during(runtime.skinManager, 'GetSkinListBySkinID', get => id => {
      const owned = get(id), item = groups.get(36).get(Number(id));
      return owned?.length || !item ? owned : [item];
    }, () => during(manager, 'getMyOriSkinShowByGeneral', get => (general, quality, search) => {
      const item = get(general, quality, search);
      if (item || !general || (quality && quality !== 5) || !manager.IsOriSkinGeneral(general.ItemID)) return item;
      const name = '原画·' + general.FullSpecifyNameNoColor;
      if (!search || name.includes(search)) return originalItem(manager, manager.GetOriSkinId(general.ItemID), name);
    }, () => original(...args))), run);
}

function bindWardrobe(ctx, view, manager, runtime, catalogue, account, active, refresh) {
  const box = view.sgxUserShowObj, click = ctx.window.Laya.Event.CLICK;
  const { saveBtn, collectionBtn } = box, label = saveBtn.label;
  const releases = [], patch = (target, key, factory) => {
    if (typeof target[key] === 'function') releases.push(ctx.scope.patch(target, key, factory));
  };
  const originalsKey = 'showOriginals:' + account;
  const originals = () => ctx.settings.get(originalsKey, []);
  const saved = () => ctx.settings.get('show:' + account);
  const equipped = () => {
    const ids = saved(), user = box.userData;
    return valid(ids) ? ids : [user.BackgroundShopItemID, user.AvatarShopItemID, user.BorderShopItemID];
  };
  function save() {
    if (!active() || !valid(current(box))) return;
    ctx.settings.set('show:' + account, current(box));
    box.previewDirty = false;
    box.UpdateBtnState();
    refresh();
  }
  function collect(event) {
    if (!active()) return;
    if (!box.IsOriSkinShow) return box.onClickCollectBtn(event);
    const id = box.avatarId, ids = originals();
    ctx.settings.set(originalsKey, ids.includes(id) ? ids.filter(n => n !== id) : [id, ...ids]);
    box.UpdateBtnState();
    if (view.pageIndex === 0) view.UpdateCollectShowView();
  }
  // Laya retains the handler registered at construction, even if a method
  // is replaced later. Detach those exact handlers before showing extra rows.
  saveBtn.off(click, box, box.onClickSaveBtn);
  saveBtn.on(click, box, save);
  collectionBtn.off(click, box, box.onClickCollectBtn);
  collectionBtn.on(click, box, collect);
  saveBtn.label = '本地使用';
  patch(box, 'onClickSaveBtn', () => save);
  for (const key of ['WearTempShow', 'SendSkinShowSave', 'SendSuitSave']) patch(box, key, () => () => {});
  patch(box, 'ExistChange', () => () => {
    const ids = equipped();
    return current(box).some((id, i) => (i || !box.IsSkinShow) && id !== ids[i]);
  });
  patch(box, 'UpdateBtnState', original => function () {
    original.call(this);
    if (this.IsOriSkinShow) {
      collectionBtn.visible = true;
      const skin = 'sgx_collect_btn_' + (originals().includes(this.avatarId) ? 1 : 0);
      collectionBtn.InitSkin(skin, skin, skin, skin);
    }
  });
  function restorePreview() {
    if (!active()) return;
    [box.bgId, box.avatarId, box.borderId] = equipped();
    box.previewDirty = false;
    box.ShowDress(...current(box));
    box.UpdateBtnState();
  }
  patch(box, 'initAvatarShow', () => () => {
    if (box.previewDirty && box.ExistChange()) box.UpdateBtnState();
    else restorePreview();
  });
  patch(view, 'updateItems', original => function (...args) {
    if (active() && Array.isArray(this.bagDatas)) this.bagDatas = this.bagDatas.filter(usableShowRow);
    if (this.pageIndex === 0 && active()) {
      const items = originals().map(id => originalItem(manager, id, '原画皮肤秀')).filter(Boolean);
      this.bagDatas.unshift(...items.map(data => ({ type: 1, data })));
    }
    return original.apply(this, args);
  });
  // The panel recycles rows while scrolling. Native hover-out also reapplies
  // the ownership tint, so clear it after the normal expiry/time calculation.
  const colored = new WeakSet();
  function color(row) {
    row.userAvatar?.SetGray?.(false);
    row.userAvatar?.SetSkinShowGray?.(false);
  }
  patch(view.panel, 'drawRenderers', original => function (...args) {
    const result = original.apply(this, args);
    for (const row of this.CurDrawRenderers || []) {
      if (!row || colored.has(row)) continue;
      colored.add(row);
      patch(row, 'setGrayAndTimeByFourId', setGray => function (...params) {
        const value = setGray.apply(this, params);
        color(this);
        return value;
      });
      color(row);
      row.userAvatar?.UpdateShow?.();
    }
    return result;
  });
  for (const key of ['updateOneShowView', 'updateSuitShowView', 'updateSkinShowView']) {
    patch(view, key, original => function (...args) {
      const run = () => original.apply(this, args);
      const groups = catalogue();
      return active() && groups ? enumerateShow(key, manager, runtime, groups, run) : run();
    });
  }
  const redraw = () => {
    if (view.pageIndex === 0) view.UpdateCollectShowView();
    else view.onClickTabBtn();
  };
  const dispose = () => {
    for (const release of releases.reverse()) release();
    if (box.destroyed || view.destroyed) return;
    saveBtn.off(click, box, save);
    collectionBtn.off(click, box, collect);
    saveBtn.label = label;
    box.previewDirty = false;
    saveBtn.on(click, box, box.onClickSaveBtn);
    collectionBtn.on(click, box, box.onClickCollectBtn);
    box.initAvatarShow();
    view.updateUsing?.();
    redraw();
  };
  try { restorePreview(); redraw(); }
  catch (error) { dispose(); throw error; }
  function updateMarkers(ids) {
    const four = id => Math.floor(id / 100), parts = ids.map(four);
    const skin = manager.IsSkinShow(ids[1]);
    for (const row of view.panel.CurDrawRenderers || []) {
      if (!row?.ShowUse) continue;
      if (row.goodVO) {
        const slot = ({ 12: 0, 14: 1, 13: 2 })[row.goodVO.baseInfo?.TypeID];
        row.ShowUse((!skin || slot === 2) && parts[slot] === four(row.goodVO.BaseID));
      } else if (row.skinVO) row.ShowUse(skin && four(row.skinVO.BaseID) === parts[1]);
      else if (row.collectVO?.length === 1) row.ShowUse(skin && Number(row.collectVO[0]) === parts[1]);
      else if (row.collectVO?.length === 3) row.ShowUse(!skin && row.collectVO.every(id => parts.includes(Number(id))));
    }
  }
  return { dispose, restorePreview, redraw, updateMarkers };
}

// The native show renderer clears its previous layers on each avatar switch.
// Keep the live account display intact underneath a display-only child.
function localShowLayer(ctx, node) {
  const layers = [node.avatarShowSp, node.skinShowSp];
  if (!ctx.ui?.onOriginalScreenshot || !layers.every(part => part?.parent === node && !part.destroyed) ||
      !node.addChild || node.width <= 0 || node.height <= 0 || typeof node.constructor?.prototype?.UpdateAvatarShow !== 'function') return;
  let display;
  const visible = layers.map(part => part.visible);
  try {
    display = new node.constructor(node, node.width, node.height);
    display.name = 'sgs-local-show';
    display.mouseEnabled = display.mouseChildren = false;
  } catch {
    display?.destroy?.();
    return;
  }
  return { display,
    hideOriginal() {
      for (const part of layers) if (!part.destroyed) part.visible = false;
    },
    screenshot(tx) {
      tx.hide(display);
      layers.forEach((part, i) => tx.set(part, 'visible', visible[i]));
    },
    dispose() {
      layers.forEach((part, i) => {
        if (!part.destroyed && part.visible === false) part.visible = visible[i];
      });
      if (!display.destroyed) display.destroy();
    },
  };
}

export function createLocalShow(ctx) {
  let self, wardrobe, binding, config, pending, groups, previous, owner, retryAt = 0;
  let watching, stopWatching;
  const painted = new Map();
  ctx.ui?.onOriginalScreenshot?.(tx => {
    const stage = (ctx.window.Laya ?? ctx.window.laya)?.stage;
    // The wardrobe has rebuilt its catalogue. Opening or repopulating it can
    // submit requests, so don't attempt it during a synchronous capture.
    if (binding && isNativeNodeVisibleOnStage(wardrobe, stage)) {
      throw new Error('请先退出本地三国秀衣橱再截取原版画面。');
    }
    for (const [node, layer] of painted) {
      if (node.data !== self || !isNativeNodeVisibleOnStage(node, stage)) continue;
      if (!layer) throw new Error('当前三国秀无法还原，请关闭本地三国秀后再截图。');
      layer.screenshot(tx);
    }
  });
  function clear() {
    stopWatching?.();
    watching = stopWatching = null;
    const old = binding;
    binding = wardrobe = previous = null;
    old?.dispose();
    for (const [node, layer] of painted) {
      if (layer) layer.dispose();
      else if (!node.destroyed && node.data === self) node.RefreshShow();
    }
    painted.clear();
    self = groups = null;
  }
  const enabled = () => ctx.settings.get('localShow', true) === true && !ctx.game.isReplay?.();
  function refresh() {
    const user = enabled() && ctx.game.getSelf?.(), account = user && ctx.native.account().id;
    if (self && (self !== user || account !== owner || String(self.ClientId) !== account)) clear();
    if (!account || String(user.ClientId) !== account) return;
    self = user;
    owner = account;
    // Attach before a freshly opened view can receive its first click.
    const type = ctx.game.getClass?.('SgxView')?.prototype;
    if (type && type !== watching && typeof type.Init === 'function') {
      stopWatching?.();
      watching = type;
      stopWatching = ctx.scope.patch(type, 'Init', original => function (...args) {
        const result = original.apply(this, args);
        refresh();
        return result;
      });
    }
    const nodes = owners(user);
    const view = nodes.find(o => o.sgxUserShowObj?.userData === user && o.sgxUserShowObj.saveBtn && o.panel);
    if (wardrobe && wardrobe !== view) { binding.dispose(); binding = wardrobe = null; }
    const ids = ctx.settings.get('show:' + account);
    const saved = valid(ids);
    if (!saved && previous) { clear(); return; }
    // No wardrobe or local override to draw. Avoid probing the skin and
    // inventory managers on every timer tick during normal play.
    if (!view && !saved) return;
    const direct = findNativeListenerOwner(ctx.game.getServerProxy?.(), ['ClientSanguoxiuTypeCountRep', 'ClientSgxSkinFormInfoResp'],
      o => typeof o?.GetBagSuitNum === 'function');
    const runtime = view || !direct ? resolveSkinRuntime(ctx.game) : null;
    const manager = direct || findNativeListenerOwner(runtime.goodsManager, ['BAG_ADD_PROP'],
      o => typeof o?.GetBagSuitNum === 'function');
    if (!manager) return;
    if (saved) {
      for (const [node, layer] of painted) if (node.data !== user || !nodes.includes(node) || layer?.display.destroyed) {
        layer?.dispose();
        painted.delete(node);
      }
      for (const node of nodes) {
        if (node.data !== user || !node.RefreshShow || !node.UpdateAvatarShow || !node.UpdateSkinShow) continue;
        if (!painted.has(node)) painted.set(node, localShowLayer(ctx, node));
        const layer = painted.get(node), display = layer?.display ?? node;
        if (manager.IsSkinShow(ids[1])) {
          display.UpdateSkinShow(ids[1]);
          display.UpdateSkinShowBorder?.(ids[2]);
        } else display.UpdateAvatarShow(...ids);
        layer?.hideOriginal();
      }
      if (previous !== ids.join()) binding?.restorePreview();
      binding?.updateMarkers(ids);
      previous = ids.join();
    }
    if (!view || !runtime.ready || binding && groups) return;
    if (!binding) {
      const active = () => enabled() && ctx.game.getSelf() === user && ctx.native.account().id === account && !view.destroyed;
      binding = bindWardrobe(ctx, view, manager, runtime, () => groups, account, active, refresh);
      wardrobe = view;
    }
    if (groups) return;
    config ||= ctx.game.getConfigData?.(GOODS);
    if (!config && !pending && ctx.game.loadConfigData && Date.now() >= retryAt) {
      pending = ctx.game.loadConfigData(GOODS).then(data => { config = data; })
        .catch(() => { retryAt = Date.now() + 30000; }).finally(() => { pending = null; });
    }
    if (!config) return;
    const bag = runtime.goodsManager;
    groups ||= showCatalogue(config, bag.GetGoodsByBaseID(user.AvatarShopItemID) ||
      [14, 12, 13, 36].map(type => bag.GetGoodsListByType(type)?.[0]).find(Boolean));
    if (groups) binding.redraw();
  }
  ctx.scope.interval(refresh, 350);
  ctx.scope.add(clear);
  return refresh;
}
