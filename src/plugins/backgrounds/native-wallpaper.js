import { ResourceScope } from '../../core/resources.js';
import { isNativeNodeMounted } from '../../shared/native-tree.js';
import { panelViewport } from '../../shared/panel-viewport.js';
import { createBackgroundPane } from './native-pane.js';
import { bindOfficialWallpaper } from './official-wallpaper.js';
import { fitNativeThemeList } from './native-wallpaper-layout.js';

const customTab = 3;

function findWallpaperToolbar(stage) {
  const queue = stage ? [stage] : [];
  for (let i = 0; i < queue.length; i++) {
    const node = queue[i];
    if (!node || node.destroyed || node.visible === false) continue;
    if (typeof node.onClickSkin === 'function' && typeof node.stageclickHandler === 'function') return node;
    if (Array.isArray(node._children)) {
      for (const child of node._children) {
        if (queue.length >= 4000) break;
        queue.push(child);
      }
    }
  }
  return null;
}

function wallpaperIn(toolbar) {
  const owner = toolbar?.wallPaperUI;
  if (owner && owner.parent === toolbar && !owner.destroyed && owner.visible !== false && owner.bg &&
    Array.isArray(owner.wallPaperItems) && typeof owner.SettingAllModePaper === 'function' &&
    typeof owner.initList === 'function') return owner;
  return null;
}

function clientProjection(laya, doc) {
  const stage = laya.stage;
  const rendered = laya.Render?.canvas;
  const canvas = rendered?.source ?? rendered ?? doc.getElementById('layaCanvas');
  const rect = canvas?.getBoundingClientRect?.();
  if (!laya.Point || !rect?.width || !rect.height || !stage.width || !stage.height) return null;
  const point = (node, x, y) => {
    const position = node.localToGlobal(new laya.Point(x, y), true);
    let u = position.x / stage.width, v = position.y / stage.height;
    if (typeof stage.toParentPoint === 'function' && canvas.width > 0 && canvas.height > 0) {
      const scaled = stage.toParentPoint(position);
      u = scaled.x / canvas.width;
      v = scaled.y / canvas.height;
    }
    const rotation = ((stage.canvasDegree ?? 0) % 360 + 360) % 360;
    if (rotation === 90) [u, v] = [1 - v, u];
    else if (rotation === 270) [u, v] = [v, 1 - u];
    else if (rotation === 180) [u, v] = [1 - u, 1 - v];
    return { x: rect.left + u * rect.width, y: rect.top + v * rect.height };
  };
  function project(node, x, y, w, h) {
    const a = point(node, x, y), b = point(node, x + w, y), c = point(node, x, y + h);
    return { left: a.x, top: a.y, width: Math.hypot(b.x - a.x, b.y - a.y),
      height: Math.hypot(c.x - a.x, c.y - a.y), rotation: Math.atan2(b.y - a.y, b.x - a.x) };
  }
  return { point, project, rect };
}

function distanceToViewportEdge(start, end, step, min, max) {
  if (step > 1e-6) return (max - Math.max(start, end)) / step;
  if (step < -1e-6) return (Math.min(start, end) - min) / -step;
  return Infinity;
}

function wallpaperHeightLimit(laya, owner, win, projection) {
  const top = owner.localToGlobal(new laya.Point(0, 0), true).y;
  const scale = owner.localToGlobal(new laya.Point(0, 1), true).y - top;
  const stageHeight = scale > 0 ? (laya.stage.height - top) / scale : Infinity;
  let visibleHeight = stageHeight;
  if (projection) {
    const { point, rect } = projection;
    const view = panelViewport(win);
    const left = point(owner, 0, 0), right = point(owner, owner.width, 0), down = point(owner, 0, 1);
    // The Laya canvas can be taller than the visible WebView. On a rotated
    // canvas the popup's local height instead runs along the viewport width.
    visibleHeight = Math.min(visibleHeight,
      distanceToViewportEdge(left.x, right.x, down.x - left.x, Math.max(rect.left, view.left), Math.min(rect.right, view.right)),
      distanceToViewportEdge(left.y, right.y, down.y - left.y, Math.max(rect.top, view.top), Math.min(rect.bottom, view.bottom)));
  }
  const tabHeight = Math.max(4, (owner.mainTabs ?? owner.tabGroup)?.height ?? 0);
  return Math.floor(Math.min((owner.panelHeight ?? Infinity) + 30, visibleHeight - tabHeight));
}

function attachHistory(ctx, laya, owner, options) {
  const toolbar = owner.parent, stage = laya.stage, tabs = owner.tabGroup;
  if (typeof tabs?.InitUi !== 'function' || typeof tabs.GetButtonByValue !== 'function'
    || typeof owner.onResetTabPos !== 'function') return null;
  const template = tabs.BtnList?.find(button => button.value === 0)?.WholeData;
  if (!template || tabs.GetButtonByValue(customTab)) return null;
  const originalWidth = tabs.btnWidth;
  const count = tabs.BtnList.filter(button => button.visible).length + 1;
  const width = Math.floor((owner.width - 2 * tabs.x - (count - 1) * tabs.gap) / count);
  if (!(width > 0)) return null;
  const scope = new ResourceScope();
  const toggles = new Map();
  let tab, pane, lastNativeTab = tabs.SelectedValue;
  function restoreToggles() {
    for (const [node, visible] of toggles) if (!node.destroyed && node.visible === false) node.visible = visible;
    toggles.clear();
  }
  scope.add(() => {
    restoreToggles();
    if (owner.destroyed || tabs.destroyed) return;
    const inserted = tab ?? tabs.GetButtonByValue(customTab);
    if (tabs.SelectedValue === customTab) {
      tabs.SelectedValue = lastNativeTab;
      if (!backgroundPage()) owner.RefreList?.();
    }
    const index = tabs.BtnList.indexOf(inserted);
    if (index >= 0) tabs.BtnList.splice(index, 1);
    if (inserted && !inserted.destroyed) inserted.destroy(true);
    if (tabs.btnWidth === width) tabs.BtnWidth = originalWidth;
    tabs.layout();
  });
  const visible = () => isNativeNodeMounted(owner, stage, 64, true);
  const backgroundPage = () => !owner.mainTabs || owner.mainTabs.SelectedValue === 0;
  const current = () => visible() && backgroundPage() && tabs.visible !== false && tabs.SelectedValue === customTab;
  const closeNative = () => {
    if (visible() && toolbar.wallPaperUI === owner) {
      if (typeof toolbar.stageclickHandler === 'function') toolbar.stageclickHandler({ target: stage });
      else owner.visible = false;
    }
    layout();
  };
  function layout() {
    const projection = visible() && clientProjection(laya, ctx.document);
    if (!projection || !backgroundPage() || tabs.visible === false) { pane.layout(null, null); return; }
    const { project } = projection;
    const tabRect = () => project(tab, 0, 0, tab.width, tab.height);
    if (!current()) { pane.layout(tabRect(), null); return; }
    const height = wallpaperHeightLimit(laya, owner, ctx.window, projection);
    if (height > 0 && height !== owner.bg.height) {
      owner.height = owner.bg.height = height;
      owner.onResetTabPos();
    }
    // New clients put the background subtabs inside the top of the frame.
    const top = owner.mainTabs ? Math.max(6, tabs.y + tabs.height + 4) : 6;
    pane.layout(tabRect(), height > top + 8 ? project(owner, 5, top, owner.width - 10, height - top - 7) : null);
  }

  try {
    tabs.BtnWidth = width;
    tabs.InitUi([{ ...template, label: '自定义背景', value: customTab }]);
    tab = tabs.GetButtonByValue(customTab);
    if (!tab) { scope.dispose(); return null; }
    tab.name = 'ChangeBgSkinBtn';
    pane = createBackgroundPane(ctx, scope, { ...options, closeNative, isCurrent: current,
      selectTab: () => { if (visible() && tabs.SelectedValue !== customTab) tabs.SelectedValue = customTab; } });
    scope.add(ctx.backgrounds.subscribe(reason => { if (current()) pane.refresh(reason); }));
    if (owner.mainTabs && typeof owner.setBackgroundVisible === 'function') {
      scope.patch(owner, 'setBackgroundVisible', original => function (show) {
        const result = Reflect.apply(original, this, arguments);
        if (!show) pane.layout(null, null);
        return result;
      });
    }
    if (typeof owner.refreshVisibleSkinBackgrounds === 'function') {
      scope.patch(owner, 'refreshVisibleSkinBackgrounds', original => function (...args) {
        return current() ? false : Reflect.apply(original, this, args);
      });
    }
    scope.patch(owner, 'initList', original => function (...args) {
      if (tabs.SelectedValue !== customTab) {
        lastNativeTab = tabs.SelectedValue;
        restoreToggles();
        const result = Reflect.apply(original, this, args);
        layout();
        return result;
      }
      // Switching back from bubbles or cards leaves the background tabs hidden.
      // The current client owns both its scrolling panel and its tab visibility.
      if (owner.mainTabs && typeof owner.setBackgroundVisible === 'function') owner.setBackgroundVisible(true);
      for (const node of [owner.allmodeSelectBox, owner.modeSelectTxt]) {
        if (!node) continue;
        if (!toggles.has(node)) toggles.set(node, node.visible);
        node.visible = false;
      }
      for (const node of [...owner.wallPaperItems, owner.panel, owner.livePanel, owner.themePanel, owner.noSkinWallSpr, owner.loadMoreBg, owner.loadMoreTxt]) {
        if (node) node.visible = false;
      }
      layout();
    });
    layout();
    return { owner, stage, visible, layout, dispose: () => scope.dispose() };
  } catch (error) {
    scope.dispose();
    throw error;
  }
}

function attach(ctx, laya, owner, options) {
  const scope = new ResourceScope(), stage = laya.stage;
  const visible = () => isNativeNodeMounted(owner, stage, 64, true);
  let history;
  try {
    let fit;
    const refresh = bindOfficialWallpaper(ctx, laya, owner, scope, visible, {
      deferThemeClick: () => fit?.deferThemeClick(), allowThemeClick: () => fit?.allowThemeClick(),
    });
    const refreshAfter = original => function (...args) {
      const result = Reflect.apply(original, this, args);
      refresh();
      return result;
    };
    scope.patch(owner, 'initList', refreshAfter);
    // The native "show more" click expands the flat list without initList.
    if (typeof owner.showItems === 'function') scope.patch(owner, 'showItems', refreshAfter);
    refresh();
    try { history = attachHistory(ctx, laya, owner, options); }
    catch (error) { ctx.notify('背景历史菜单接入失败：' + (error?.message || error)); }
    scope.add(() => history?.dispose());
    fit = fitNativeThemeList(laya, owner, scope, visible,
      () => wallpaperHeightLimit(laya, owner, ctx.window, clientProjection(laya, ctx.document)));
    return { owner, stage, visible, layout() { fit.layout(); history?.layout(); }, dispose: () => scope.dispose() };
  } catch (error) {
    scope.dispose();
    throw error;
  }
}

export function createNativeWallpaper(ctx, options) {
  const { window: win, document: doc, scope } = ctx;
  // Only look through the stage after an interaction or a scene transition.
  // Once attached, layout checks only the detected popup and its ancestors.
  let attachment, toolbar, frame = null;
  function detach() { attachment?.dispose(); attachment = null; }
  function maintain() {
    if (!attachment) return;
    const { owner, stage } = attachment;
    if ((win.Laya ?? win.laya)?.stage !== stage || owner.destroyed || owner.parent?.wallPaperUI !== owner) detach();
    else attachment.layout();
  }
  function discover() {
    frame = null;
    if (scope.closed) return;
    maintain();
    if (attachment?.visible()) return;
    const laya = win.Laya ?? win.laya;
    if (!isNativeNodeMounted(toolbar, laya?.stage, 64, true)) toolbar = findWallpaperToolbar(laya?.stage);
    const owner = wallpaperIn(toolbar);
    if (!owner || attachment?.owner === owner) return;
    detach();
    try { attachment = attach(ctx, laya, owner, options); }
    catch (error) { ctx.notify('自定义背景菜单接入失败：' + (error?.message || error)); }
  }
  function schedule() {
    if (!scope.closed && frame === null && win.requestAnimationFrame && (win.Laya ?? win.laya)?.stage) {
      frame = win.requestAnimationFrame(discover);
    }
  }
  scope.listen(doc, 'pointerup', schedule, { capture: true, passive: true });
  scope.listen(doc, 'click', schedule, { capture: true, passive: true });
  scope.add(ctx.game?.onSceneChange?.(() => { detach(); toolbar = null; schedule(); }));
  scope.interval(maintain, 120);
  scope.add(() => { if (frame !== null) win.cancelAnimationFrame(frame); detach(); });
  discover();
}
