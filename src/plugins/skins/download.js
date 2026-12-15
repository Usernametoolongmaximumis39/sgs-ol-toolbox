import { findSkinDetail, isSkinDetail, watchSkinDetail } from '../../shared/skin-detail.js';
import { advancedSkinOption } from '../../shared/skin-options.js';
import { createSkinDetailAction } from '../../shared/skin-detail-action.js';
import { read } from '../../shared/info-runtime.js';
import { cachedNativeWindow, isMountedWindowNode } from '../../shared/window-cache.js';
import { OL_FILES, OL_ROOT } from './ol-assets.js';

const SKIN_INFO = 'SkinInfoWindow';

export function createSkinDownload(ctx) {
  const doc = ctx.document, win = ctx.window;
  const action = createSkinDetailAction(ctx, 'download', download);
  let owner = null, observed = null, busy = false, dispatcher = null, unwatch = null, queued = false;
  let failedSkin, failure = '';
  const caller = {};
  function queueRefresh(name) {
    if (name !== SKIN_INFO || queued) return;
    queued = true;
    Promise.resolve().then(() => { queued = false; refresh(); });
  }
  const onOpen = packet => queueRefresh(packet?.WindowName);
  function watchDispatcher(next) {
    if (next === dispatcher) return;
    unwatch?.(); unwatch = null; dispatcher = next;
    if (typeof next?.on !== 'function' || typeof next.off !== 'function') return;
    next.on('OPEN_WINDOW', caller, onOpen);
    next.on('OPENED_WINDOW', caller, queueRefresh);
    unwatch = () => {
      next.off('OPEN_WINDOW', caller, onOpen);
      next.off('OPENED_WINDOW', caller, queueRefresh);
    };
  }
  const hide = action.hide;
  ctx.scope.add(() => { observed?.dispose(); unwatch?.(); });
  function refresh() {
    if (ctx.scope.signal.aborted) return;
    try {
      if (!advancedSkinOption(ctx.settings, 'quickDownload')) { watchDispatcher(null); hide(); return; }
      const laya = win.Laya ?? win.laya, stage = laya?.stage;
      watchDispatcher(stage ? read(() => ctx.game.getDispatcher()) ?? null : null);
      const cached = cachedNativeWindow(dispatcher, SKIN_INFO);
      const next = cached === undefined ? findSkinDetail(stage)
        : isMountedWindowNode(stage, cached) && isSkinDetail(cached) ? cached : null;
      if (next !== owner) { observed?.dispose(); action.release(); owner = next; observed = owner ? watchSkinDetail(ctx.scope, owner, hide) : null; }
      if (!owner || observed?.closing || !owner.skinData?.skinBaseVo?.SkinBigUrl) { hide(); return; }
      const title = failedSkin === owner.skinData.skinBaseVo ? failure : '保存当前皮肤的官方原画文件';
      action.show(owner, '下载皮肤原图', title, { disabled: busy });
    } catch { hide(); }
  }
  async function download(detail) {
    refresh(); if (!action.visible || busy || detail !== owner) return;
    const vo = owner.skinData.skinBaseVo, state = owner.juexingState || 1;
    busy = true; failedSkin = null; refresh();
    try {
      const laya = win.Laya ?? win.laya;
      const raw = vo.SkinBigUrl(state);
      const url = new URL(laya.URL?.formatURL ? laya.URL.formatURL(raw) : raw, doc.baseURI);
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw Error('官方原画地址无效');
      const file = raw.startsWith(OL_ROOT) && OL_FILES.get(raw.slice(OL_ROOT.length));
      let blob;
      if (file && ctx.skinWindows?.loadArt) {
        const bytes = await ctx.skinWindows.loadArt(raw, file.sha256, file.bytes);
        blob = new win.Blob([bytes], { type: 'image/png' });
      } else {
        const response = await win.fetch(url.href, { signal: ctx.scope.signal, credentials: 'omit' });
        if (!response.ok) throw Error('原画下载失败：HTTP ' + response.status);
        blob = await response.blob();
      }
      if (ctx.scope.signal.aborted || !advancedSkinOption(ctx.settings, 'quickDownload')) return;
      if (!blob.size || (blob.type && !blob.type.startsWith('image/'))) throw Error('官方路径未返回图片文件');
      const ext = /\.(png|jpe?g|webp|gif|avif)$/i.exec(url.pathname)?.[1] || ({'image/png':'png','image/webp':'webp','image/jpeg':'jpg'}[blob.type]) || 'jpg';
      const objectURL = win.URL.createObjectURL(blob), a = doc.createElement('a');
      const release = ctx.scope.add(() => win.URL.revokeObjectURL(objectURL));
      a.href = objectURL; a.download = ((vo.skinname || '皮肤') + '_' + vo.skinID + '_' + state).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_') + '.' + ext;
      doc.body.append(a); a.click(); a.remove(); ctx.scope.timeout(release, 30000);
      ctx.notify('已发起皮肤原图保存');
    } catch (error) {
      if (!ctx.scope.signal.aborted) {
        failedSkin = vo; failure = String(error?.stack || error);
        ctx.notify('皮肤原图下载失败：' + error.message);
      }
    }
    finally { busy = false; refresh(); }
  }
  ctx.scope.interval(refresh, 180); refresh();
  return refresh;
}
