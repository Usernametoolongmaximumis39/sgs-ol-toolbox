import { readSavedPackage } from './storage.js';

const PLUGIN_ID = 'poker-lobby';
const KEY = Symbol.for('sgs.ol.toolbox.poker-classic-notice');
const SCENE_CHANGED = 'EXECUTE_SWITCH_SCENE';
const POKER_SCENES = new Set(['PokerDdzScene', 'PokerTableGameScene']);
const MESSAGE = '你也可以在经典版游玩三国斗地主。';

async function start(win, bundled) {
  if (win[KEY]) return;
  const record = await readSavedPackage(win.indexedDB, PLUGIN_ID);
  const saved = record?.active ?? record?.previous;
  if (win[KEY] || record?.uninstalled || record?.enabled === false ||
    (!bundled && saved?.manifest?.id !== PLUGIN_ID)) return;

  const owner = {};
  win[KEY] = owner;
  let dispatcher, shown = false;
  function onScene(name) {
    if (!POKER_SCENES.has(name)) { shown = false; return; }
    if (shown) return;
    shown = true;
    dispatcher.ShowTextPrompt(MESSAGE);
  }

  function connect() {
    // The native scene manager adds the current scene directly to SceneLayer.
    const layer = win.Laya?.stage?.getChildByName?.('SceneLayer');
    const native = layer?.ged;
    if (typeof native?.ShowTextPrompt !== 'function' || typeof native.on !== 'function' ||
      typeof native.off !== 'function' || !native._events?.SHOW_TEXT_PROMPT) return;
    dispatcher = native;
    win.clearInterval(timer);
    dispatcher.on(SCENE_CHANGED, owner, onScene);
    const scene = layer.numChildren > 0 ? layer.getChildAt(layer.numChildren - 1) : null;
    if (scene?.visible !== false && scene?.initialized !== false) onScene(scene?.SceneName);
  }

  const timer = win.setInterval(connect, 500);
  win.addEventListener('pagehide', event => {
    if (event.persisted) return;
    win.clearInterval(timer);
    dispatcher?.off(SCENE_CHANGED, owner, onScene);
    delete win[KEY];
  });
  connect();
}

// This page entry is bundled separately from the core and runs without the
// userscript download bridge, package evaluation or toolbox UI.
void start(window, __SGS_TOOLBOX_POKER_BUNDLED__).catch(() => {});
