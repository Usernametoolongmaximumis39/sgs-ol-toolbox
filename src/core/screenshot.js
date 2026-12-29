import { toCanvas } from 'html-to-image';
import { MICROCLIENT } from './distribution.js';
import { isTyping, matchesShortcut } from '../shared/keyboard-shortcut.js';
export { isTyping, matchesShortcut, shortcutFromEvent, shortcutLabel } from '../shared/keyboard-shortcut.js';

export const DEFAULT_SCREENSHOT_SHORTCUT = { code: 'KeyS', ctrl: true, shift: true, alt: false, meta: false };

export function gameCanvas(win) {
  const rendered = win.Laya?.Render?.canvas, source = rendered?.source ?? rendered;
  const canvas = source?.getBoundingClientRect ? source : win.document.getElementById('layaCanvas');
  if (!canvas || !canvas.width || !canvas.height) throw new Error('尚未找到游戏有效画面');
  const rect = canvas.getBoundingClientRect();
  if (!(rect.width > 0 && rect.height > 0)) throw new Error('游戏画面尚未显示');
  // Axis-aligned game canvas; the client uses this rectangle for its letterboxed viewport.
  return { canvas, rect };
}

// Preparation, offscreen render and rollback share one JS turn. Never yield
// to Laya's next frame, a loader, or the game's networking while masked.
export function hideNativeOverlays(stage, prepare) {
  const undo = [];
  let closed = false;
  const defer = fn => {
    if (closed) throw new Error('本次截图已结束');
    undo.push(fn);
  };
  // Text and flat renderers normally update their draw commands next frame.
  const flush = (node, key) => {
    if (!node || node.destroyed) return;
    if (/^(?:text|font|fontSize|bold|color|stroke|strokeColor|italic|align|valign|underline|width|height)$/.test(key)) node.typeset?.();
    if (key === 'label') node._text?.typeset?.();
    if (node.drawed && node.render && !node.render.destroyed && node.invalidateUpdateFlag === true &&
        (typeof node.drawTexture === 'function' || typeof node.drawText === 'function')) node.update?.();
  };
  const set = (node, key, value) => {
    if (!node || node.destroyed) return;
    const previous = node[key];
    if (Object.is(previous, value)) return;
    const own = Object.prototype.hasOwnProperty.call(node, key);
    // Register before invoking a Laya setter. Some change their internal
    // field before throwing. An inherited data property must stay inherited.
    defer(() => {
      if (node.destroyed) return;
      if (!own && Object.prototype.hasOwnProperty.call(node, key)) delete node[key];
      else node[key] = previous;
      flush(node, key);
    });
    node[key] = value;
    flush(node, key);
  };
  const hide = node => set(node, 'visible', false);
  const restore = () => {
    if (closed) return;
    closed = true;
    let failure;
    while (undo.length) {
      try { undo.pop()(); } catch (error) { failure ||= error; }
    }
    if (failure) throw failure;
  };
  try {
    prepare?.({ set, hide, defer, flush });
    const queue = stage ? [stage] : [], seen = new Set();
    for (let i = 0; i < queue.length; i++) {
      const node = queue[i];
      if (!node || node.destroyed || seen.has(node)) continue;
      seen.add(node);
      if (/^(?:sgs|toolbox)-/.test(node.name)) { hide(node); continue; }
      if (Array.isArray(node._children)) queue.push(...node._children);
      // Classic draws some labels outside the regular Laya child list.
      for (const key of ['drawContaniers', 'textureList', 'Childs']) {
        const list = Object.getOwnPropertyDescriptor(node, key)?.value;
        if (Array.isArray(list)) queue.push(...list);
      }
    }
    restore.changed = undo.length > 0;
    return restore;
  } catch (error) { restore(); throw error; }
}

export function captureNative(win, canvas, hide, prepare) {
  const doc = win.document, stage = win.Laya?.stage;
  const restore = hide ? hideNativeOverlays(stage, prepare) : () => {};
  let rendered;
  try {
    const output = doc.createElement('canvas');
    const width = Math.round(stage?.width || canvas.width), height = Math.round(stage?.height || canvas.height);
    if (!(width > 0 && height > 0 && width * height <= 33554432)) throw new Error('游戏画面尺寸无效或过大');
    output.width = width; output.height = height;
    const context = output.getContext('2d');
    if (typeof stage?.drawToCanvas !== 'function') {
      // A normal 2D canvas is sufficient in tests/older clients; WebGL needs a fresh render.
      if (restore.changed || !canvas.getContext('2d')) throw new Error('当前游戏引擎不支持截图，请刷新游戏后重试');
      context.drawImage(canvas, 0, 0, width, height); return output;
    }
    rendered = stage.drawToCanvas(width, height, 0, 0);
    const target = rendered?._ctx?._targets;
    if (target?.getData) {
      const pixels = target.getData(0, 0, width, height);
      if (!pixels || pixels.length < width * height * 4) throw new Error('游戏画面读取失败');
      const data = context.createImageData(width, height), stride = width * 4;
      // Laya's render texture uses a bottom-left framebuffer origin.
      for (let y = 0; y < height; y++) data.data.set(pixels.subarray((height - 1 - y) * stride, (height - y) * stride), y * stride);
      context.putImageData(data, 0, 0);
    } else {
      const source = rendered?.source ?? rendered?._source;
      if (!source) throw new Error('游戏画面读取失败');
      context.drawImage(source, 0, 0, width, height);
    }
    if (stage.bgColor) {
      context.globalCompositeOperation = 'destination-over'; context.fillStyle = stage.bgColor;
      context.fillRect(0, 0, width, height); context.globalCompositeOperation = 'source-over';
    }
    return output;
  } finally { try { rendered?.destroy?.(); } finally { restore(); } }
}

function pngBlob(output) {
  return new Promise((resolve, reject) => output.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG 截图生成失败')), 'image/png'));
}

export function captureGameImage(win, game, { hideUI = true, stampScreenshot, prepare } = {}) {
  const { canvas, rect } = gameCanvas(win);
  // Fail synchronously on a missing original, before starting a clipboard
  // operation. A rejected ClipboardItem could otherwise mask the actual cause.
  if (hideUI) return pngBlob(captureNative(win, canvas, true, prepare));
  const stamp = stampScreenshot?.();
  return composeOverlays(win, captureNative(win, canvas, false), rect, stamp);
}

async function composeOverlays(win, output, rect, stamp) {
  const ctx = output.getContext('2d');
  // DOM overlays are omitted from the copy, never removed from the live game.
  const layerOrder = host => Math.max(Number(win.getComputedStyle(host).zIndex) || 0,
    ...[...(host.shadowRoot?.children || [])].filter(child => !child.classList.contains('toast')).map(child => Number(win.getComputedStyle(child).zIndex) || 0));
  const hosts = [...win.document.querySelectorAll('[data-sgs-toolbox]')]
    .sort((a, b) => layerOrder(a) - layerOrder(b));
  for (const host of hosts) {
    const css = win.getComputedStyle(host);
    if (css.display === 'none' || css.visibility === 'hidden') continue;
    const box = host.getBoundingClientRect(), fullViewport = !box.width || !box.height;
    const width = fullViewport ? win.innerWidth : box.width, height = fullViewport ? win.innerHeight : box.height;
    const x = fullViewport ? 0 : box.left, y = fullViewport ? 0 : box.top;
    if (x >= rect.right || y >= rect.bottom || x + width <= rect.left || y + height <= rect.top) continue;
    const layer = await toCanvas(host, { width, height, pixelRatio: 1, skipFonts: true,
      filter: node => !['STYLE', 'SCRIPT'].includes(node.tagName) && !node.classList?.contains('toast'),
      style: { position: 'relative', left: '0', top: '0', right: 'auto', bottom: 'auto', margin: '0', transform: 'none' } });
    ctx.drawImage(layer, (x - rect.left) * output.width / rect.width, (y - rect.top) * output.height / rect.height,
      width * output.width / rect.width, height * output.height / rect.height);
  }
  stamp?.(output, ctx);
  return pngBlob(output);
}

export function createScreenshotController({ window: win, game, settings, scope, notify, stampScreenshot,
  getAccount, cardStyles, backgrounds }) {
  let busy = false;
  const hooks = new Set();
  scope.add(() => hooks.clear());
  function onOriginalScreenshot(fn) {
    if (!scope.closed) hooks.add(fn);
    return () => hooks.delete(fn);
  }
  function prepare(tx) {
    backgrounds?.prepareOriginalScreenshot?.(tx);
    cardStyles?.prepareOriginalScreenshot?.(tx);
    for (const fn of hooks) fn(tx);
  }
  async function copy(withId) {
    if (busy || scope.closed) return false;
    busy = true;
    try {
      if (!win.ClipboardItem || !win.navigator.clipboard?.write) throw new Error('浏览器不支持图片剪贴板，请使用 HTTPS 页面和新版 Chrome / Edge');
      let id = '';
      if (withId) {
        try {
          const current = getAccount?.()?.id;
          if (/^[1-9]\d*$/.test(current) && Number.isSafeInteger(Number(current))) id = String(current);
        } catch { /* Screenshot alone remains useful during login transitions. */ }
      }
      // Start clipboard write within the click/key gesture, before rendering awaits.
      const image = captureGameImage(win, game, { hideUI: withId || settings.get('screenshotHideUI', true), stampScreenshot, prepare });
      image.catch(() => {});
      // Chromium 85 accepts Blob values only; promise-valued ClipboardItem
      // entries were added in later Chromium versions.
      const data = { 'image/png': MICROCLIENT ? await image : image };
      if (id) data['text/plain'] = new win.Blob(['三国杀OL ID：' + id], { type: 'text/plain' });
      if (scope.closed) return false;
      await win.navigator.clipboard.write([new win.ClipboardItem(data)]);
      if (!scope.closed) notify(!withId ? '游戏截图已复制到剪贴板' : id
        ? '原版截图和游戏 ID 已复制到剪贴板' : '未读取到游戏 ID，已仅复制原版截图');
      return true;
    } catch (error) {
      if (!scope.closed) notify(error?.name === 'NotAllowedError' ? '无法复制截图：请允许此页面访问剪贴板，再点击截图重试' : `截图失败：${error?.message || error}`);
      return false;
    } finally { busy = false; }
  }
  const capture = () => copy(false);
  scope.listen(win.document, 'keydown', event => {
    if (event.defaultPrevented || event.repeat || event.isComposing || isTyping(event)) return;
    if (!matchesShortcut(event, settings.get('screenshotShortcut', DEFAULT_SCREENSHOT_SHORTCUT))) return;
    event.preventDefault(); event.stopPropagation(); void capture();
  });
  return { capture, onOriginalScreenshot, captureForTaoyuan: () => copy(true) };
}
