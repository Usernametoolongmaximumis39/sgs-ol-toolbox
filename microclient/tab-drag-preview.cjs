'use strict';

const markup = '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'">' + `
<style>
  html, body { margin:0; width:100%; height:100%; overflow:hidden }
  body { box-sizing:border-box; display:grid; grid-template-rows:29px minmax(0,1fr); border:1px solid #a48555;
         border-radius:8px; background:#1a1713; color:#f2ddb0; opacity:.94; font:12px/29px "Microsoft YaHei",sans-serif }
  header { padding:0 12px; background:#30271c; overflow:hidden; white-space:nowrap; text-overflow:ellipsis }
  img { width:100%; height:100%; object-fit:contain }
</style><header></header><img alt="">`;
const url = 'data:text/html;charset=UTF-8,' + encodeURIComponent(markup);

function createTabDragPreview({ BrowserWindow, screen, dockAt }) {
  let current;

  function markDock(drag, dock) {
    const previous = drag.dock;
    if (previous && previous.contents !== dock?.contents && !previous.contents.isDestroyed()) {
      void previous.contents.executeJavaScript('window.__SGS_TAB_DOCK_PREVIEW__?.()').catch(() => {});
    }
    drag.dock = dock;
    if (!dock || (previous?.contents === dock.contents && previous.x === dock.x && previous.y === dock.y)) return;
    if (!dock.contents.isDestroyed()) {
      void dock.contents.executeJavaScript(`window.__SGS_TAB_DOCK_PREVIEW__?.(${dock.x},${dock.y})`).catch(() => {});
    }
  }

  function stop(shell, id) {
    const drag = current;
    if (!drag || (shell && drag.shell !== shell) || (id && drag.id !== id)) return;
    current = null;
    clearInterval(drag.timer);
    markDock(drag, null);
    if (drag.preview && !drag.preview.isDestroyed()) drag.preview.destroy();
  }

  function previewBounds(drag, point, area) {
    const width = Math.min(drag.width, 480, area.width - 24);
    const height = Math.min(29 + Math.round(width * drag.aspect), area.height - 24);
    const right = area.x + area.width;
    const bottom = area.y + area.height;
    const x = point.x + 18 + width <= right ? point.x + 18 : point.x - width - 18;
    const y = point.y + 18 + height <= bottom ? point.y + 18 : point.y - height - 18;
    return { x: Math.max(area.x, Math.min(x, right - width)), y: Math.max(area.y, Math.min(y, bottom - height)), width, height };
  }

  function createWindow(drag, bounds) {
    const preview = new BrowserWindow({ ...bounds, show: false, frame: false, transparent: true, focusable: false,
      resizable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, backgroundColor: '#00000000',
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
    drag.preview = preview;
    preview.setIgnoreMouseEvents(true);
    void preview.loadURL(url).then(async () => {
      if (current !== drag || preview.isDestroyed()) return;
      await preview.webContents.executeJavaScript(`document.querySelector('header').textContent = ${JSON.stringify(drag.title)}`);
      drag.ready = true;
    }).catch(() => { if (current === drag) stop(); });
  }

  async function frame(drag, width, now) {
    const contents = drag.game();
    if (drag.capturing || now < drag.nextFrame || !contents || contents.isDestroyed()) return;
    drag.capturing = true;
    drag.nextFrame = now + 85;
    try {
      const image = await contents.capturePage();
      if (current !== drag || drag.preview.isDestroyed() || image.isEmpty()) return;
      const size = Math.min(width, image.getSize().width);
      const bytes = image.resize({ width: size, quality: 'good' }).toJPEG(73);
      if (drag.lastImage?.equals(bytes)) return;
      await drag.preview.webContents.executeJavaScript(`document.querySelector('img').src = 'data:image/jpeg;base64,${bytes.toString('base64')}'`);
      drag.lastImage = bytes;
    } catch (_) { /* The guest can navigate between successive preview frames. */ }
    finally { drag.capturing = false; }
  }

  function step(drag) {
    if (drag.shell.isDestroyed() || drag.window.isDestroyed() || drag.window.isMinimized() || !drag.window.isVisible()) { stop(); return; }
    const point = screen.getCursorScreenPoint();
    const now = Date.now();
    const moved = point.x !== drag.lastPoint?.x || point.y !== drag.lastPoint?.y;
    if (moved) { drag.lastPoint = point; drag.lastMove = now; }
    if (now - drag.lastMove > 20_000) { stop(); return; }
    const dock = dockAt(drag, point);
    markDock(drag, dock);
    const source = drag.window.getContentBounds();
    const outside = point.x < source.x - 8 || point.x > source.x + source.width + 8 || point.y < source.y - 8 || point.y > source.y + 54;
    if (dock || !outside) {
      if (drag.preview?.isVisible()) drag.preview.hide();
      return;
    }
    const bounds = previewBounds(drag, point, screen.getDisplayNearestPoint(point).workArea);
    if (!drag.preview) {
      createWindow(drag, bounds);
    } else if (drag.ready) {
      if (moved || !drag.preview.isVisible()) drag.preview.setBounds(bounds);
      if (!drag.preview.isVisible()) drag.preview.showInactive();
      void frame(drag, bounds.width, now);
    }
  }

  return {
    start(source) {
      stop();
      const [width, height] = source.window.getContentSize();
      const drag = { ...source, width, aspect: Math.max(1, height - 80) / width, nextFrame: 0, lastMove: Date.now() };
      current = drag;
      drag.timer = setInterval(() => {
        try { step(drag); } catch (_) { if (current === drag) stop(); }
      }, 16);
      drag.timer.unref();
    },
    stop
  };
}

module.exports = { createTabDragPreview };
