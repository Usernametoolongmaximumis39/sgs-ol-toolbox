'use strict';

const { createTabDragPreview } = require('./tab-drag-preview.cjs');

function closeContents(contents) {
  if (!contents || contents.isDestroyed()) return;
  if (typeof contents.close === 'function') contents.close();
  else contents.destroy();
}

function createTabWindows({ BrowserView, BrowserWindow, screen, session, shellFile, preload, changed, focusChanged, closed }) {
  const pages = new Map();
  const owners = new WeakMap();
  let main, focused, shellSession, mainTab = null;
  let shuttingDown = false;
  const preview = createTabDragPreview({ BrowserWindow, screen, dockAt(drag, point) {
    if (!pages.get(drag.id)?.floating) return null;
    const { x, y, width, height } = drag.window.getContentBounds();
    if (point.x >= x && point.x < x + width && point.y >= y && point.y < y + height) return null;
    const marker = mergePoint(point);
    const contents = marker && visible();
    return contents ? { ...marker, contents } : null;
  } });

  function live(window) {
    return window && !window.isDestroyed();
  }

  function resize(window) {
    if (!live(window)) return;
    const [width, height] = window.getContentSize();
    for (const page of pages.values()) {
      if (page.window !== window) continue;
      page.view.setBounds({ x: window === main && page.id !== mainTab ? width : 0, y: 0, width, height });
    }
  }

  function observe(window) {
    window.on('resize', () => resize(window));
    for (const event of ['maximize', 'unmaximize']) window.on(event, changed);
    window.on('focus', () => { focused = window; focusChanged(); });
    for (const event of ['blur', 'show', 'hide', 'minimize', 'restore']) window.on(event, focusChanged);
    for (const event of ['enter-full-screen', 'leave-full-screen']) window.on(event, () => { resize(window); changed(); });
  }

  function adopt(page, window) {
    if (page.window === window) return;
    const previous = page.window;
    if (live(previous)) previous.removeBrowserView(page.view);
    try { window.addBrowserView(page.view); }
    catch (error) {
      if (live(previous)) { previous.addBrowserView(page.view); resize(previous); }
      throw error;
    }
    page.window = window;
    resize(window);
  }

  function dispose(page) {
    preview.stop(null, page.id);
    pages.delete(page.id);
    const contents = page.view.webContents;
    owners.delete(contents);
    if (live(page.window)) page.window.removeBrowserView(page.view);
    // BrowserView itself doesn't expose a destruction API on every client.
    closeContents(contents);
    if (page.floating && live(page.window)) page.window.destroy();
  }

  function start(window) {
    if (main || !live(window)) return false;
    main = focused = window;
    observe(main);
    main.on('close', () => {
      shuttingDown = true;
      preview.stop();
      for (const page of pages.values()) dispose(page);
    });
    return true;
  }

  function makePage(id) {
    if (!shellSession) {
      shellSession = session.fromPartition('sgs-toolbox-window-shells');
      shellSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_request, callback) => callback({ cancel: true }));
    }
    const view = new BrowserView({ webPreferences: {
      webviewTag: true, backgroundThrottling: false, nodeIntegration: true, webSecurity: false,
      contextIsolation: false, enableRemoteModule: true, nativeWindowOpen: true, plugins: true, sandbox: true, preload,
      session: shellSession
    } });
    const page = { id, view, window: null, floating: false, ready: false };
    pages.set(id, page);
    owners.set(view.webContents, page);
    adopt(page, main);
    view.setBackgroundColor('#1a1713');
    view.webContents.loadFile(shellFile).catch(error => {
      if (pages.get(id) === page) console.error('[工具箱微端] 标签外壳加载失败', error.message);
    });
    return page;
  }

  function showMain() {
    const page = pages.get(mainTab);
    if (!live(main)) return;
    // Offscreen tabs retain their last viewport size and stay attached to the same window.
    resize(main);
    if (page) main.setTopBrowserView(page.view);
  }

  function sync(layout) {
    if (!live(main) || shuttingDown) return;
    const ids = layout.tabs.filter(tab => tab.open).map(tab => tab.id);
    for (const [id, page] of pages) if (!ids.includes(id)) dispose(page);
    for (const id of ids) if (!pages.has(id)) makePage(id);
    const visible = ids.filter(id => !pages.get(id).floating);
    const selectedIndex = ids.indexOf(layout.active);
    mainTab = visible.includes(layout.active) ? layout.active :
      ids.slice(0, selectedIndex).reverse().find(id => visible.includes(id)) ?? visible[0] ?? null;
    showMain();
  }

  function detach(id, point = screen.getCursorScreenPoint()) {
    const page = pages.get(id);
    if (!page?.ready || page.floating || shuttingDown) return false;
    const display = screen.getDisplayNearestPoint(point);
    const source = page.window.getContentBounds();
    const sourceScale = screen.getDisplayMatching(source).scaleFactor || 1;
    const scale = sourceScale / (display.scaleFactor || 1);
    const { workArea: area } = display;
    const width = Math.round(source.width * scale);
    const height = Math.round(source.height * scale);
    const x = Math.min(Math.max(area.x, point.x - 130), area.x + Math.max(0, area.width - width));
    let y = Math.min(Math.max(area.y, point.y - 15), area.y + Math.max(0, area.height - height));
    // Keep the source title bar reachable even when both windows fill one screen.
    if (x < source.x + source.width && x + width > source.x && y < source.y + 30 && y + height > source.y) {
      y = Math.min(source.y + 38, area.y + area.height - 30);
    }
    const window = new BrowserWindow({ x, y, width, height, useContentSize: true, frame: false, show: false,
      title: '三国杀OL 微端', backgroundColor: '#1a1713', autoHideMenuBar: true,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
    window.setMenu(null);
    observe(window);
    window.on('close', event => {
      if (shuttingDown || pages.get(id) !== page || !page.floating) return;
      event.preventDefault();
      setImmediate(() => { if (pages.get(id) === page && page.floating) closed(id); });
    });
    try { adopt(page, window); }
    catch (error) { window.destroy(); throw error; }
    page.floating = true;
    window.show();
    focusChanged();
    return true;
  }

  function merge(id) {
    const page = pages.get(id);
    if (!page?.floating || !live(main) || shuttingDown) return false;
    const previous = page.window;
    adopt(page, main);
    page.floating = false;
    if (live(previous)) previous.destroy();
    main.show();
    return true;
  }

  function mergePoint(cursor = screen.getCursorScreenPoint()) {
    if (!live(main) || !main.isVisible() || main.isMinimized() || main.isFullScreen()) return null;
    const { x, y, width } = main.getContentBounds();
    const at = { x: cursor.x - x, y: cursor.y - y };
    return at.x >= 0 && at.x < width - 65 && at.y >= 0 && at.y < 30 ? at : null;
  }

  function windowFor(contents) {
    if (live(main) && main.webContents === contents) return main;
    return owners.get(contents)?.window;
  }

  function activeFor(contents) {
    const page = owners.get(contents);
    return page?.floating ? page.id : mainTab;
  }
  function visible() {
    return pages.get(mainTab)?.view.webContents ?? (live(main) ? main.webContents : null);
  }

  return { start, sync, detach, merge, mergePoint, windowFor, activeFor,
    page: contents => owners.get(contents), main: () => main, isFloating: id => pages.get(id)?.floating === true,
    isVisible(contents) {
      const page = owners.get(contents);
      return !page || page.floating || page.id === mainTab;
    },
    startPreview(shell, id, title, game) {
      const page = pages.get(id);
      if (!page?.ready || !live(page.window) || windowFor(shell) !== page.window || shuttingDown) return;
      preview.start({ shell, id, title, game, window: page.window });
    },
    stopPreview: preview.stop,
    visible,
    focused: () => live(focused) && focused.isFocused() ? focused : null,
    focus(id, label = false) {
      const page = pages.get(id);
      if (live(page?.window)) {
        page.window.focus();
        const contents = page.view.webContents;
        contents.focus();
        if (label && page.ready) {
          const selector = '.sgs-game-tab[data-tab-id=' + JSON.stringify(id) + '] [role=tab]';
          void contents.executeJavaScript(`document.querySelector(${JSON.stringify(selector)})?.focus()`).catch(() => {});
        }
      }
    },
    activeTab(window) {
      return window === main ? mainTab : [...pages.values()].find(page => page.window === window)?.id ?? null;
    },
    dispose() {
      shuttingDown = true;
      preview.stop();
      for (const page of pages.values()) dispose(page);
    }
  };
}

module.exports = { createTabWindows, closeContents };
