'use strict';

const path = require('path');
const { readJSON, writeJSON } = require('./runtime-cache.cjs');

// Window sizes are expressed in physical pixels, including on scaled displays.
const presets = [
  [640, 480], [800, 600], [1024, 768], [1280, 720], [1366, 768], [1600, 900],
  [1920, 1080], [1920, 1200], [2560, 1440], [2560, 1600], [3440, 1440], [3840, 2160]
].map(([width, height]) => ({ id: width + 'x' + height, width, height }));
const byId = new Map(presets.map(preset => [preset.id, preset]));

function savedSize(id) {
  const match = typeof id === 'string' && /^([1-9]\d{2,3})x([1-9]\d{2,3})$/.exec(id);
  if (!match) return null;
  const width = Number(match[1]), height = Number(match[2]);
  // Older builds offered a larger list. Keep a saved size from that range usable.
  return width >= 640 && width <= 7680 && height >= 480 && height <= 4320 ? { id, width, height } : null;
}

function createWindowPreferences({ app, screen }) {
  const file = () => path.join(app.getPath('userData'), 'sgs-toolbox-window-prefs.json');
  let window;

  function selected() {
    const mode = readJSON(file(), 4096)?.startupSize;
    const fixed = savedSize(mode);
    return { mode: mode === 'screen' || fixed ? mode : 'auto', fixed };
  }
  function dimensions() {
    const display = screen.getDisplayMatching(window.getBounds());
    const scale = display.scaleFactor || 1;
    const size = { width: Math.round(display.size.width * scale), height: Math.round(display.size.height * scale) };
    return { display, scale, size };
  }
  const fits = (preset, size) => !!preset && preset.width <= size.width && preset.height <= size.height;

  function state() {
    const { size } = dimensions();
    const { mode, fixed } = selected();
    const screenId = size.width + 'x' + size.height;
    const visible = presets.filter(preset => fits(preset, size) && (preset.id !== screenId || preset.id === mode));
    if (fits(fixed, size) && !byId.has(mode)) {
      visible.push(fixed);
      visible.sort((a, b) => a.width * a.height - b.width * b.height || a.width - b.width);
    }
    return { selected: mode, screen: size, available: !fixed || fits(fixed, size), presets: visible };
  }
  function apply(mainWindow) {
    window = mainWindow;
    const { display, scale, size } = dimensions();
    const { mode, fixed } = selected();
    const preset = mode === 'screen' ? size : fixed;
    if (fits(preset, size)) {
      const { x, y } = display.bounds;
      const width = Math.round(preset.width / scale);
      const height = Math.round(preset.height / scale);
      window.setBounds({ x: x + Math.floor((display.size.width - width) / 2),
        y: y + Math.floor((display.size.height - height) / 2), width, height });
      return;
    }
    const width = Math.round(Math.max(1400, size.width / 2) / scale);
    const height = Math.round(Math.max(820, size.height / 2) / scale);
    window.setSize(Math.min(width, display.size.width), Math.min(height, display.size.height));
    window.center();
  }
  function handle(request) {
    if (request.action === 'window:settings') return state();
    if (request.action !== 'window:set-startup-size') throw new Error('未知的窗口设置');
    const { mode } = request;
    if (mode === selected().mode) return state();
    if (mode !== 'auto' && mode !== 'screen' && !fits(savedSize(mode), dimensions().size)) {
      throw new Error('此分辨率不适用于当前屏幕');
    }
    writeJSON(file(), { startupSize: mode });
    return state();
  }
  return { apply, handle, owns: sender => Boolean(window && window.webContents === sender) };
}

module.exports = { createWindowPreferences };
