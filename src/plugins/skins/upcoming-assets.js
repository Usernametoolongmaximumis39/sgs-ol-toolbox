import { read } from '../../shared/safe-read.js';

const BASE = 'https://web.sanguosha.com/220/h5_2/';

export function previewArtPath(skinId, view = 'thumb') {
  if (!Number.isSafeInteger(skinId) || skinId <= 0) return '';
  const dir = { thumb: 'skinWin', art: 'big/static' }[view];
  return typeof dir === 'string' ? `res/runtime/pc/general/${dir}/${skinId}${view === 'thumb' ? 'p' : ''}.png` : '';
}

export function previewArtUrl(ctx, skinId, view = 'thumb') {
  return officialAssetUrl(ctx, previewArtPath(skinId, view));
}

export function officialAssetUrl(ctx, path) {
  if (!/^res\/runtime\/pc\/general\/(?:skinWin\/\d+p|(?:big|seat)\/static\/\d+)\.png$/.test(path)) return '';
  // The native image compares its skin string with the resolved request URL.
  const laya = ctx.window.Laya ?? ctx.window.laya;
  const url = read(() => new URL(laya.URL.formatURL(path), BASE));
  return url?.origin === 'https://web.sanguosha.com' && !url.username && !url.password && url.pathname.endsWith('/' + path)
    ? url.href : BASE + path;
}
