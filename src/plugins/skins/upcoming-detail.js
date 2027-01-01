import { ResourceScope } from '../../core/resources.js';
import { read } from '../../shared/safe-read.js';
import { cachedNativeWindow, isMountedWindowNode } from '../../shared/window-cache.js';
import { createUpcomingArt, previewArtUrl } from './upcoming-art.js';
import { bindUpcomingVoice } from './upcoming-voice.js';
import { bindPreviewMotion, previewMotionFields } from './upcoming-motion.js';
import { resolveWindowOpener } from './window-opener.js';

const DETAIL = 'SkinInfoWindow';

function bindPreview(ctx, popup, row, vo, session, current, notify) {
  const { upcoming: entry } = row, image = popup.skinImg;
  const laya = ctx.window.Laya ?? ctx.window.laya;
  // The game binds these handlers when creating its buttons. No acquisition
  // queries or item operations belong to a preview, even on a forced click.
  for (const key of ['reqGetWays', 'showGetWays', 'composeBtnClick', 'decomposeSecPWWindow']) {
    session.patch(popup, key, () => () => {});
  }
  popup.isOpenWallSkin = false;
  bindUpcomingVoice(ctx, popup, entry, session, current, notify);
  bindPreviewMotion(popup, row, vo, session, current, notify);
  const compose = popup.showComposeOpt, right = popup.showRightInfo;
  function showButtons() {
    // An officer shortcut would otherwise replace the disabled compose action.
    popup.isOfficer = null;
    compose.call(popup);
  }
  if (!row.artOnly) {
    session.patch(popup, 'showComposeOpt', () => showButtons);
    return;
  }
  // These panels take their positions from the frame once, on creation.
  // The catalogue does not supply an aspect ratio for an unlisted painting.
  const loading = new ResourceScope();
  session.add(() => loading.dispose());
  const dynamic = popup.showDynamicOpt;
  for (const key of ['showComposeOpt', 'showRightInfo', 'showDynamicOpt']) session.patch(popup, key, () => () => {});
  function finish() {
    loading.dispose();
    if (popup.loadEff) popup.loadEff.visible = false;
    if (row.motion) dynamic?.call(popup);
    showButtons();
    // The stock panel reads RoleDesc and skills without checking for a hero.
    if (popup.generalinfo?.ItemID) right.call(popup);
  }
  const big = createUpcomingArt(ctx, popup, notify);
  session.add(big.reset);
  const button = popup.maxBgBtn, original = popup.showMaxSkinWindow;
  const click = laya.Event?.CLICK ?? 'click';
  function enlarge() {
    if (current() && !row.artMissing) big.open(entry);
  }
  // Init bound the method by reference before enterWindow. Route only this
  // instance's existing magnifier to the native large-image window.
  if (button?.off && button.on && typeof original === 'function') {
    button.off(click, popup, original);
    button.on(click, popup, enlarge);
    session.add(() => {
      if (!button.destroyed) { button.off(click, popup, enlarge); button.on(click, popup, original); }
    });
  }
  function missing() {
    if (!current() || loading.closed) return;
    row.artMissing = true;
    if (typeof popup.updateMaxBtn === 'function') session.patch(popup, 'updateMaxBtn', () => () => {});
    finish();
    for (const node of [button, popup.maxTex]) if (node) node.visible = false;
    if (popup.showMaxBtnEffect) laya.timer?.clear?.(popup, popup.showMaxBtnEffect);
    popup.clearMaxBtnEffect?.();
    notify('「' + entry.name.replace('*', ' · ') + '」暂无原画');
  }
  function loaded() {
    if (!current() || loading.closed) return;
    const texture = image.source ?? image.texture;
    const width = texture?.sourceWidth || texture?.width, height = texture?.sourceHeight || texture?.height;
    if (!(width > 0 && height > 0)) return finish();
    const wide = width / height > 1.6, banner = !wide && width > height;
    if (wide !== popup.is169 || banner !== popup.isHor) {
      popup.is169 = row.skinBaseVo.Is169 = wide;
      popup.isHor = row.skinBaseVo.IsBanner = banner;
      popup.updateSkinInfo();
    }
    finish();
  }
  image.on('error', row, missing);
  image.on('complete', row, loaded);
  loading.add(() => { image.off('error', row, missing); image.off('complete', row, loaded); });
  loading.timeout(missing, 30000);
}

export function createUpcomingDetail(ctx, owner, notify) {
  const laya = ctx.window.Laya ?? ctx.window.laya;
  const account = () => read(() => ctx.native?.account?.().id ?? ctx.game.getSelf().ClientId);
  const visible = () => !ctx.scope.signal.aborted && isMountedWindowNode(laya?.stage, owner);
  let active;
  const reset = () => active?.release();

  function open(card) {
    const { upcoming: entry, skinBaseVo: source } = card;
    const id = account(), url = previewArtUrl(ctx, entry.skinId, 'art');
    if (!id || !url || !visible()) return;
    if (active?.entry === entry && active.current()) return;
    reset();
    const dispatcher = read(() => ctx.game.getDispatcher());
    const lookup = () => cachedNativeWindow(dispatcher, DETAIL);
    const openWindow = resolveWindowOpener(dispatcher);
    const other = lookup();
    if (other) { notify('请先关闭已打开的皮肤详情。'); return; }
    if (other === undefined || !openWindow || !dispatcher.on || !dispatcher.off) {
      notify('暂时无法打开游戏皮肤详情，请重新进入皮肤管理。');
      return;
    }
    const session = new ResourceScope(), row = { ...card };
    const options = { hideComposeSection: false };
    // Use the game's disabled button states. Never write capabilities to a
    // shared presale VO or feed the preview back into the inventory.
    const vo = card.artOnly ? {
      ...source, skinname: entry.name, SkinBigUrl: () => url, Is169: true, IsBanner: false,
      CanCompose: false, CanDecompose: false,
      // Use the compact native voice panel without a separate portrait.
      IsNewSkinSystem: true, SkinSeatUrl: '', SpellEffectData: [],
      ...previewMotionFields(row.motion),
    } : Object.create(source, {
      CanCompose: { value: false }, CanDecompose: { value: false },
    });
    let popup, entered = false;
    const owns = () => popup && popup === lookup() && popup.args?.[0] === row && popup.args[1] === options &&
      !popup.destroyed && !popup.closeing;
    const current = () => !session.closed && visible() && account() === id && owns() &&
      dispatcher === read(() => ctx.game.getDispatcher());
    const release = ctx.scope.add(() => {
      active = null;
      session.dispose();
      // The native destroy method needs the controls created in Init. A cold
      // window still loading its atlas will close itself at the guard below.
      if (owns() && entered) popup.Close?.(true);
    });
    active = { entry, current, release };
    const closing = name => { if (name === DETAIL) release(); };
    dispatcher.on('windowPreClose', row, closing);
    session.add(() => dispatcher.off('windowPreClose', row, closing));
    // Both hot and cold native windows first test !isGeneral && !skinBaseVo
    // inside enterWindow. Bind to the exact cached instance at that point.
    // Returning null makes the game close before any inventory or route query.
    Object.defineProperty(row, 'skinBaseVo', { configurable: true, get() {
      popup ??= lookup();
      if (!current() || !popup.skinImg?.on || !popup.skinImg.off) return null;
      bindPreview(ctx, popup, row, vo, session, current, notify);
      entered = true;
      Object.defineProperty(row, 'skinBaseVo', { value: vo, configurable: true, enumerable: true });
      return vo;
    } });
    try {
      openWindow(DETAIL, row, options);
      popup ??= lookup();
      if (!current()) release();
    } catch (error) {
      release();
      if (visible() && account() === id) notify('皮肤详情加载失败：' + error.message);
    }
  }
  return {
    open, reset, get opened() { return Boolean(active); },
    check() { if (active && !active.current()) reset(); },
  };
}
