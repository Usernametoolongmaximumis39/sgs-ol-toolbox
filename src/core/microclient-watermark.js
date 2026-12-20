import { gameCanvas } from './screenshot.js';
import { GRID, REPEATS, TEXELS, watermarkPattern, texturePixels } from './microclient-watermark-code.js';

export function createMicroclientWatermark({ window: win, scope, coreVersion }) {
  const doc = win.document, overlay = doc.createElement('div');
  overlay.setAttribute('aria-hidden', 'true');
  Object.assign(overlay.style, { position: 'fixed', zIndex: '2147483647', pointerEvents: 'none',
    display: 'none', mixBlendMode: 'difference', backgroundRepeat: 'repeat' });
  // Fail transparent on engines without the blend operation. Never draw the
  // opaque near-black source texture with ordinary source-over compositing.
  if (!win.CSS?.supports('mix-blend-mode', 'difference')) return () => null;
  let pending = null, scriptStatus = 'incomplete', observedAt = -Infinity;
  let signature, tile, displayed, bounds;
  function updateScriptStatus() {
    try { gameCanvas(win); } catch { return; }
    const id = Array.from(win.crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
    pending = id;
    win.postMessage({ type: 'sgs-toolbox-watermark-status', id }, win.location.origin);
  }
  scope.listen(win, 'message', event => {
    const data = event.data;
    if (event.source !== win || event.origin !== win.location.origin ||
        data?.type !== 'sgs-toolbox-watermark-status-result' || !pending || data.id !== pending) return;
    pending = null;
    scriptStatus = ['clear', 'unknown'].includes(data.result?.scriptStatus) ? data.result.scriptStatus : 'incomplete';
    observedAt = Date.now();
  });
  function currentTile() {
    const status = Date.now() - observedAt < 6000 ? scriptStatus : 'incomplete';
    if (status === signature) return tile;
    const nodes = watermarkPattern({ coreVersion, scriptStatus: status });
    tile = doc.createElement('canvas');
    tile.width = tile.height = GRID * TEXELS;
    const ctx = tile.getContext('2d'), pixels = ctx.createImageData(tile.width, tile.height);
    pixels.data.set(texturePixels(nodes));
    ctx.putImageData(pixels, 0, 0);
    signature = status;
    return tile;
  }
  function refresh() {
    if (!doc.body) { overlay.style.display = 'none'; return; }
    let rect;
    try { ({ rect } = gameCanvas(win)); }
    catch { overlay.style.display = 'none'; return; }
    const tex = currentTile();
    if (tex !== displayed) {
      overlay.style.backgroundImage = 'url(' + tex.toDataURL() + ')';
      displayed = tex;
    }
    const key = [rect.left, rect.top, rect.width, rect.height].join('/');
    if (bounds !== key) {
      const size = rect.width / REPEATS + 'px';
      Object.assign(overlay.style, { left: rect.left + 'px', top: rect.top + 'px',
        width: rect.width + 'px', height: rect.height + 'px', backgroundSize: size + ' ' + size });
      bounds = key;
    }
    if (!overlay.isConnected) doc.body.append(overlay);
    overlay.style.display = 'block';
  }
  scope.listen(win, 'resize', refresh);
  scope.listen(doc, 'visibilitychange', () => { refresh(); updateScriptStatus(); });
  scope.interval(refresh, 500);
  scope.interval(updateScriptStatus, 2000);
  scope.add(() => overlay.remove());
  updateScriptStatus();
  refresh();
  return function prepareScreenshotStamp() {
    try { gameCanvas(win); } catch { return null; }
    const tex = currentTile();
    return (canvas, ctx) => {
      ctx.save();
      try {
        const pattern = ctx.createPattern(tex, 'repeat');
        const scale = canvas.width / (REPEATS * tex.width);
        pattern.setTransform({ a: scale, d: scale });
        ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'difference';
        if (ctx.globalCompositeOperation !== 'difference') return;
        ctx.fillStyle = pattern;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      } finally { ctx.restore(); }
    };
  };
}
