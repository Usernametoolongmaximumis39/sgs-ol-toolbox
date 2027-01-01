import { ResourceScope } from '../../core/resources.js';
import { read } from '../../shared/safe-read.js';
import { cachedNativeWindow, isMountedWindowNode } from '../../shared/window-cache.js';
import { resolveWindowOpener } from './window-opener.js';
import { previewArtPath, previewArtUrl } from './upcoming-assets.js';

export { previewArtPath, previewArtUrl };

const WINDOW = 'BigSkinWindow';

// BigSkinWindow handles scaling, its frame, texture lifetime and click-to-close.
// Unlike SkinInfoWindow it never asks the server for acquisition routes.
export function createUpcomingArt(ctx, owner, notify) {
  const laya = ctx.window.Laya ?? ctx.window.laya;
  const account = () => read(() => ctx.native?.account?.().id ?? ctx.game.getSelf().ClientId);
  const visible = () => !ctx.scope.signal.aborted && isMountedWindowNode(laya?.stage, owner);
  let active;
  const reset = () => active?.release();

  function open(entry) {
    const { skinId, name } = entry;
    const id = account();
    if (!id || !visible() || !previewArtPath(skinId)) return;
    if (active?.skinId === skinId && active.current()) return;
    reset();
    const dispatcher = read(() => ctx.game.getDispatcher());
    const lookup = () => cachedNativeWindow(dispatcher, WINDOW);
    const other = lookup();
    if (other) { notify('请先关闭已打开的原画。'); return; }
    const openWindow = resolveWindowOpener(dispatcher);
    const token = {}, session = new ResourceScope(), loading = new ResourceScope();
    const url = previewArtUrl(ctx, skinId, 'art');
    let popup;
    const owns = () => popup && popup.args?.[2] === token && !popup.destroyed && !popup.closeing && popup === lookup();
    const current = () => !session.closed && visible() && account() === id &&
      (!popup || (owns() && dispatcher === read(() => ctx.game.getDispatcher()) &&
        (!popup.skinImg || isMountedWindowNode(laya.stage, popup))));
    function closeWindow() {
      if (!popup) return;
      dispatcher.off('windowPreClose', token, onClose);
      const mine = owns() && popup;
      popup = null;
      if (mine) mine.Close?.(true);
    }
    const release = ctx.scope.add(() => {
      active = null;
      session.dispose();
    });
    active = { skinId, current, release };
    session.add(closeWindow);
    session.add(() => loading.dispose());
    function onClose(windowName) {
      if (windowName === WINDOW) release();
    }
    function loaded() {
      if (loading.closed) return;
      if (!current()) return release();
      loading.dispose();
    }
    function missing(message = '暂无原画') {
      if (loading.closed) return;
      if (!current()) return release();
      loading.dispose();
      release();
      notify('「' + name.replace('*', ' · ') + '」' + message);
    }
    const onError = () => missing();
    function show(windowName) {
      if (windowName !== WINDOW || loading.closed) return;
      if (!current()) return release();
      dispatcher.off('OPENED_WINDOW', token, show);
      const image = popup.skinImg;
      if (typeof image?.on !== 'function' || typeof image.off !== 'function') return missing('原画窗口暂不可用。');
      image.on('error', token, onError);
      image.on('complete', token, loaded);
      loading.add(() => { image.off('error', token, onError); image.off('complete', token, loaded); });
      try { image.skin = url; }
      catch { onError(); }
    }
    loading.timeout(() => missing('原画加载超时，请稍后重试。'), 30000);
    // Never open an untraceable window or write to another caller's image.
    if (other === undefined || !openWindow || typeof dispatcher.on !== 'function' || typeof dispatcher.off !== 'function') {
      return missing('原画窗口暂不可用。');
    }
    // Show stores args synchronously even when the client still needs to load
    // the window atlas. ID 0 leaves the image empty. Only fill our own popup.
    read(() => openWindow(WINDOW, 0, 1, token));
    popup = lookup();
    if (!owns()) { release(); if (visible() && account() === id) notify('原画窗口暂不可用。'); return; }
    if (session.closed) return closeWindow();
    if (!current()) return release();
    dispatcher.on('windowPreClose', token, onClose);
    if (popup.skinImg) show(WINDOW);
    else {
      dispatcher.on('OPENED_WINDOW', token, show);
      loading.add(() => dispatcher.off('OPENED_WINDOW', token, show));
    }
  }

  return { open, reset };
}
