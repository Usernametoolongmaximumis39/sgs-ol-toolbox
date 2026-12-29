import { markOlCard, olVariant, warmOlPortrait } from './ol-variants.js';
import { olArtValues, withVisualValues } from './local-presentation.js';
import { createNativeCatalogueButton } from './native-catalogue-button.js';
import { isNativeNodeMounted as isVisible } from '../../shared/native-tree.js';
import { read } from '../../shared/safe-read.js';
import { cachedNativeWindow, watchNativeWindowEvents } from '../../shared/window-cache.js';

const GENERAL_INFO = 'GeneralInfoWindow';
const DISCOVERY_INTERVAL = 1750;

function skinList(view) {
  const title = view?.skinTitle;
  const name = view?.generalInfo?.ItemNameSimpleNoColor;
  const id = Number(view?.generalId);
  if (!title || !view.titltTxt || !view.panel || typeof view.showSkins !== 'function' ||
      !Number.isSafeInteger(id) || id <= 0 || !name) return null;
  // This title draws the background, the general's name, then the owned count.
  const label = title.textureList?.find(node => node !== view.titltTxt && node.text === name);
  return label ? { title, label, id, name } : null;
}

function findSkinList(root) {
  const queue = root ? [root] : [];
  for (let i = 0; i < queue.length && i < 4000; i++) {
    const view = queue[i];
    if (!view || view.destroyed || view.visible === false) continue;
    const list = skinList(view);
    if (list) return { view, ...list };
    if (Array.isArray(view._children)) queue.push(...view._children.slice(0, 4000 - queue.length));
  }
  return null;
}

export function createGeneralSkinsEntry(ctx, openYjcm, openMobile, local) {
  const theme = ctx.ui.nativeTheme;
  let entry, previousStage, previousOwner, lastDiscovery = -Infinity, queued = false;
  ctx.ui?.onOriginalScreenshot?.(tx => entry?.screenshot(tx));
  const bindWindows = watchNativeWindowEvents(ctx.scope, null, queueCheck);
  function queueCheck() {
    if (queued || ctx.scope.signal.aborted) return;
    queued = true;
    ctx.scope.timeout(() => { queued = false; check(true); }, 0);
  }
  function attach(laya, list) {
    const { stage } = laya, { view, title, label, id, name } = list;
    let closePicker;
    function active() {
      return !ctx.scope.signal.aborted && isVisible(view, stage) && view.skinTitle === title &&
        Number(view.generalId) === id && view.generalInfo?.ItemNameSimpleNoColor === name;
    }
    let extra, releasePreview, clearItems;
    function resetPreview() {
      releasePreview?.();
      releasePreview = null;
    }
    function syncVariant() {
      const items = view.baseSkinItems;
      if (!local || !Array.isArray(items) || extra && items.includes(extra)) return;
      const source = items.find(item => olVariant(item.baseData?.skinBaseVo)?.visual.generalID === id);
      if (!source) return;
      const option = olVariant(source.baseData.skinBaseVo);
      const card = new source.constructor();
      const row = Object.create(source.baseData, { skinBaseVo: { value: option.vo } });
      // The original click handler may send an equip request.
      card.changeBigSkin = () => {
        if (!active()) return;
        const owner = cachedNativeWindow(ctx.game.getDispatcher(), GENERAL_INFO);
        if (!owner?.bigSkin?.NewChangeSkin) return;
        resetPreview();
        releasePreview = ctx.scope.patch(owner.bigSkin, 'NewChangeSkin', original => function (skin, ...args) {
          const play = () => Reflect.apply(original, this, [skin, ...args]);
          if (!active() || Number(skin) !== option.variant) {
            resetPreview();
            return play();
          }
          return withVisualValues(olArtValues(option.visual), play);
        });
        owner.currentSkinId = option.variant;
        owner.bigSkin.NewChangeSkin(option.variant, local.cardMotion(option.id, true));
        owner.currentSkinState = owner.bigSkin.CurrentSkinState;
        local.rememberOl(option.visual);
      };
      card.showSkinInfo = card.changeBigSkin;
      const draw = card.Draw;
      if (draw) card.Draw = function (...args) {
        const result = Reflect.apply(draw, this, args);
        markOlCard(this);
        return result;
      };
      const releases = [];
      for (const item of items) {
        if (!item.changeSkin) continue;
        releases.push(ctx.scope.patch(item, 'changeSkin', original => function (...args) {
          resetPreview();
          if (active()) local.forgetOl(id, option.id);
          return Reflect.apply(original, this, args);
        }));
      }
      clearItems?.();
      clearItems = () => releases.forEach(release => release());
      const index = items.length;
      view.panel.addChild(card);
      card.updateInfo(row);
      card.pos(32 + (32 + card.width) * (index % 4),
        title.height + 14 + (14 + card.height) * Math.floor(index / 4));
      items.push(card);
      extra = card;
      view.panel.UpdateDrawContent();
    }
    const entries = [];
    for (const [open, buttonName, text, width] of [
      [openYjcm, 'sgs-yjcm-general-skins', '一将成名皮肤', openMobile ? 86 : 102],
      [openMobile, '__sgsSkinToolMobileGeneralEntry', '移动版皮肤', 76],
    ]) {
      if (!open) continue;
      const action = createNativeCatalogueButton(laya, title, theme, { name: buttonName, text, width, height: 24, fontSize: 12 }, () => {
        if (!active()) return;
        paint();
        closePicker?.();
        closePicker = open({ general: { id, name, isSelf: true }, initialQuery: view.generalInfo.showName || name });
      });
      entries.push(action);
    }
    function update() {
      const gap = 6;
      const totalWidth = entries.reduce((width, { button }) => width + button.width, 0) + gap * (entries.length - 1);
      const card = view.baseSkinItems?.[0];
      // The title's local coordinates inherit the native window's scale.
      const cardLeft = card && card.parent === title.parent ? card.x - title.x : NaN;
      const nameLeft = label.x - totalWidth - 9;
      let left = Math.round(Number.isFinite(cardLeft) ? Math.min(cardLeft, nameLeft) : nameLeft);
      const visible = left >= 0;
      for (const { button } of entries) {
        button.pos(left, Math.round((title.height - button.height) / 2));
        button.visible = visible;
        if (!visible && stage.focus === button) stage.focus = null;
        left += button.width + gap;
      }
    }
    const paint = () => entries.forEach(action => action.paint());
    const offTheme = theme.watch(paint);
    const offKeys = ctx.scope.listen(ctx.window, 'keydown', event => {
      if (!active() || !entries[0]?.button.visible || !isVisible(title, stage) || event.defaultPrevented ||
          event.composedPath()[0]?.closest?.('input,select,textarea,button,[contenteditable]')) return;
      const index = entries.findIndex(({ button }) => stage.focus === button);
      if (index >= 0 && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        entries[index].choose();
      } else if (event.key === 'Tab' && (index >= 0 || (!stage.focus && !event.shiftKey))) {
        const next = entries[index + (event.shiftKey ? -1 : 1)];
        if (next) event.preventDefault();
        stage.focus = next?.button ?? null;
        paint();
      }
    });
    paint();
    update();
    syncVariant();
    return { active, screenshot(tx) {
      if (!active()) return;
      if (releasePreview) throw new Error('请先退出本地皮肤预览再截取原版画面。');
      tx.hide(extra);
      for (const { button } of entries) tx.hide(button);
    }, update() { syncVariant(); update(); }, dispose() {
      resetPreview();
      clearItems?.();
      const items = view.baseSkinItems;
      if (extra && items?.includes(extra)) {
        items.splice(items.indexOf(extra), 1);
        extra.destroy(true);
        view.panel?.UpdateDrawContent?.();
      }
      closePicker?.();
      offTheme();
      offKeys();
      for (const action of entries) action.dispose();
    } };
  }
  let warmedOwner, warmedId;
  function check(forceDiscovery = false) {
    if (ctx.scope.signal.aborted || !theme?.surface || ctx.document?.hidden) return;
    if (entry?.active()) { entry.update(); return; }
    const replaced = !!entry;
    entry?.dispose();
    entry = null;
    const laya = ctx.window.Laya ?? ctx.window.laya;
    if (!laya?.Sprite || !laya.Text) return;
    const stage = laya.stage, dispatcher = read(() => ctx.game?.getDispatcher?.()) ?? null;
    bindWindows(dispatcher);
    const owner = cachedNativeWindow(dispatcher, GENERAL_INFO);
    const mounted = isVisible(owner, stage, 64);
    const general = mounted && owner.generalInfo?.ItemID;
    if (general && (owner !== warmedOwner || general !== warmedId)) warmOlPortrait(laya, general);
    warmedOwner = owner;
    warmedId = general;
    const changed = stage !== previousStage || owner !== previousOwner;
    previousStage = stage; previousOwner = owner;
    if (!forceDiscovery && !changed && !replaced && Date.now() - lastDiscovery < DISCOVERY_INTERVAL) return;
    lastDiscovery = Date.now();
    const list = (mounted && findSkinList(owner)) || findSkinList(stage);
    if (list) entry = attach(laya, list);
  }
  if (ctx.game?.onSceneChange) ctx.scope.add(ctx.game.onSceneChange(queueCheck));
  if (ctx.document?.addEventListener) {
    ctx.scope.listen(ctx.document, 'visibilitychange', queueCheck);
    // Switching tabs inside GeneralInfoWindow does not open another window.
    ctx.scope.listen(ctx.document, 'click', () => {
      if (previousOwner && isVisible(previousOwner, previousStage, 64)) queueCheck();
    }, true);
  }
  ctx.scope.interval(() => check(), 350);
  ctx.scope.add(() => entry?.dispose());
  check();
}
