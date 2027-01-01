import { findSkinDetail, isSkinDetail, watchSkinDetail } from '../../shared/skin-detail.js';
import { advancedSkinOption } from '../../shared/skin-options.js';
import { createSkinDetailAction } from '../../shared/skin-detail-action.js';
import { read } from '../../shared/info-runtime.js';
import { requestNative } from '../../shared/request-native.js';
import { cachedNativeWindow, isMountedWindowNode } from '../../shared/window-cache.js';
import { OL_FILES, OL_ROOT } from './ol-assets.js';
import { previewArtPath } from './upcoming-assets.js';

const SKIN_INFO = 'SkinInfoWindow';

// SkinInfoWindow uses the general's artwork for originals. A dynamic original
// can also have a skin model, but switching original forms uses the general.
function currentArt(detail) {
  const data = detail.skinData, vo = data?.skinBaseVo;
  if (data?.artOnly) {
    if (data.artMissing || typeof vo?.SkinBigUrl !== 'function' ||
        !data.upcoming?.skinId || vo.skinID !== data.upcoming.skinId) return null;
    return { source: vo, state: 1, name: data.upcoming.name, id: vo.skinID, preview: data.upcoming };
  }
  const mode = detail.curOriSkinMode || 1;
  if (data?.isGeneral && (!vo?.SkinBigUrl || mode > 1)) {
    const general = detail.generalinfo;
    const raw = mode === 1 ? general?.GeneralBigImgUrl : general?.GeneralBigImgUrlEtc?.(mode);
    if (!raw) return null;
    return { source: general, state: mode, raw, name: (general.ItemNameSimpleNoColor || '武将') + '原皮',
      id: data.generalID || general.Id };
  }
  if (typeof vo?.SkinBigUrl !== 'function') return null;
  return { source: vo, state: detail.juexingState || 1, name: vo.skinname || '皮肤', id: vo.skinID };
}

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
      const art = owner && !observed?.closing && currentArt(owner);
      if (!art) { hide(); return; }
      const title = failedSkin === art.source ? failure : '保存当前皮肤的官方原画文件';
      action.show(owner, '下载皮肤原图', title, { disabled: busy });
      return art;
    } catch { hide(); }
  }
  async function download(detail) {
    const art = refresh();
    if (!art || !action.visible || busy || detail !== owner) return;
    const account = ctx.native?.account?.().id, watched = observed;
    const current = () => {
      if (ctx.scope.signal.aborted || ctx.permissions?.has?.('files') === false || ctx.native?.account?.().id !== account) return false;
      const next = refresh();
      return next && action.visible && detail === owner && watched === observed && art.source === next.source &&
        art.id === next.id && art.state === next.state && art.raw === next.raw && art.preview === next.preview;
    };
    busy = true; failedSkin = null; refresh();
    try {
      const permission = requestNative(ctx, 'files', '将当前皮肤的官方原画保存为本机图片。', () => true);
      if ((permission !== true && !await permission) || !current()) return;
      const laya = win.Laya ?? win.laya;
      const raw = art.raw ?? art.source.SkinBigUrl(art.state);
      // The preview VO returns an already resolved official static PNG.
      const url = new URL(!art.preview && laya.URL?.formatURL ? laya.URL.formatURL(raw) : raw, doc.baseURI);
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw Error('官方原画地址无效');
      if (art.preview) {
        const path = previewArtPath(art.id, 'art');
        if (!path || url.origin !== 'https://web.sanguosha.com' || !url.pathname.endsWith('/' + path)) throw Error('官方原画地址无效');
      }
      const file = raw.startsWith(OL_ROOT) && OL_FILES.get(raw.slice(OL_ROOT.length));
      let blob;
      if (file && ctx.skinWindows?.loadArt) {
        const bytes = await ctx.skinWindows.loadArt(raw, file.sha256, file.bytes);
        blob = new win.Blob([bytes], { type: 'image/png' });
      } else {
        const response = await win.fetch(url.href, { signal: ctx.scope.signal, credentials: 'omit', redirect: art.preview ? 'error' : 'follow' });
        if (art.preview && response.status === 404) {
          if (current()) ctx.notify('该皮肤暂无原画。');
          return;
        }
        if (!response.ok) throw Error('原画下载失败：HTTP ' + response.status);
        blob = await response.blob();
        if (art.preview) {
          const signature = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
          if (![137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => byte === signature[i])) throw Error('官方路径未返回 PNG 原画');
        }
      }
      if (!current()) return;
      if (!blob.size || (blob.type && !blob.type.startsWith('image/'))) throw Error('官方路径未返回图片文件');
      const ext = /\.(png|jpe?g|webp|gif|avif)$/i.exec(url.pathname)?.[1] || ({'image/png':'png','image/webp':'webp','image/jpeg':'jpg'}[blob.type]) || 'jpg';
      const objectURL = win.URL.createObjectURL(blob), a = doc.createElement('a');
      const release = ctx.scope.add(() => win.URL.revokeObjectURL(objectURL));
      a.href = objectURL; a.download = (art.name + '_' + art.id + '_' + art.state).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_') + '.' + ext;
      doc.body.append(a); a.click(); a.remove(); ctx.scope.timeout(release, 30000);
      ctx.notify('已发起皮肤原图保存');
    } catch (error) {
      if (current()) {
        failedSkin = art.source; failure = String(error?.stack || error);
        ctx.notify('皮肤原图下载失败：' + error.message);
      }
    }
    finally { busy = false; refresh(); }
  }
  ctx.scope.interval(refresh, 180); refresh();
  return refresh;
}
