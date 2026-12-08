import { ResourceScope } from '../../core/resources.js';
import { findBackgroundLayer } from '../../shared/background-layer.js';
import { read } from '../../shared/safe-read.js';
import { isShanheBattle } from '../../shared/shanhe-scenes.js';
import { isShanheWallpaperPending, shanheWallpaperSelection } from '../../shared/shanhe-wallpaper.js';

function chapterCoveredAnimation(pending) {
  return pending && pending.layer.bg === pending.bg && pending.bg.skin === pending.url &&
    pending.bg.texture?.url === pending.url && !pending.layer.bgLiveEffect && !pending.layer.bgEffect;
}

// Replay the native SELECT_WALLPAPER handler. The official setter skips the current ID.
export function createBackgroundPreference(ctx) {
  let entry = null, error = '';
  const listeners = new Set();
  const scene = () => ctx.game.getScene?.();
  const account = () => ctx.game.getSelf?.()?.ClientId ?? null;
  function publishError(value = '') { if (error !== value) { error = value; for (const fn of listeners) fn(); } }
  function cancelJob(current) { current.job?.dispose(); current.job = null; }
  function clearEntry() { if (entry) { entry.scope.dispose(); entry = null; } publishError(); }
  function valid(current) {
    return !ctx.scope.signal.aborted && !current.scope.closed && entry === current
      && scene() === current.scene && !current.scene.destroyed && account() === current.account
      && ctx.game.getDispatcher?.() === current.dispatcher;
  }
  const weather = current => current.scene.currentWeatherWallPaper > 0;
  function ready(current) {
    const selection = shanheWallpaperSelection(current.scene, current.dispatcher);
    return isShanheWallpaperPending(current.scene, selection) ? null : selection;
  }
  function apply(current) {
    if (!valid(current) || !current.needed) return;
    if (weather(current)) return;
    const official = ready(current);
    if (!official) return;
    // This is the exact callback captured by the native button's selection event.
    // It reads the native saved selection, then uses normal native ID loading.
    // Do not call the Rogue scene's wallpaper hook, which forces the chapter ID.
    current.needed = false; current.applying = true;
    try {
      current.loadingChapter = null;
      const restored = ctx.backgrounds?.restoreBattleSelection?.(current.scene);
      if (restored === 'starting') { current.needed = true; return; }
      current.custom = restored === true;
      if (current.custom) { publishError(); return; }
      const layer = read(() => findBackgroundLayer(ctx.window?.Laya?.stage));
      const bg = layer?.bg;
      const pendingUrl = bg?.skin && bg.texture?.url !== bg.skin ? bg.skin : null;
      Reflect.apply(official.method, official.caller, []);
      // The native still's COMPLETE destroys live/effect players. Remember
      // only the image already loading when the selection left a player active.
      if (pendingUrl && bg.skin === pendingUrl && (layer.bgLiveEffect || layer.bgEffect)) {
        current.loadingChapter = { layer, bg, url: pendingUrl };
      }
      if (valid(current)) publishError();
    } catch (error) {
      if (valid(current)) publishError(error?.stack || String(error));
    } finally { current.applying = false; }
  }
  function schedule(current, delay = 200, completedChapter = null) {
    if (!valid(current) || (!current.needed && !completedChapter)) return;
    cancelJob(current);
    if (weather(current) || !ready(current)) return;
    const job = new ResourceScope(); current.job = job;
    const run = () => {
      if (current.job !== job) return;
      current.job = null; job.dispose();
      if (chapterCoveredAnimation(completedChapter)) current.needed = true;
      apply(current);
    };
    // Let the native chapter dispatch finish, then bind a saved custom
    // selection before the next paint, including a texture prepared on the map.
    if (ctx.backgrounds?.current && !completedChapter) queueMicrotask(run);
    else job.timeout(run, delay);
  }
  function attach(currentScene, dispatcher) {
    const local = new ResourceScope();
    const current = { scene: currentScene, dispatcher, account: account(), scope: local, job: null,
      needed: true, applying: false, custom: false, fight: null, loadingChapter: null };
    entry = current;
    local.add(() => cancelJob(current));
    const listen = (event, fn) => {
      dispatcher.on(event, current, fn);
      local.add(() => dispatcher.off(event, current, fn));
    };
    listen('BACKGROUND_LOAD_COMPLETE', () => {
      if (current.applying || !valid(current)) return;
      const pending = current.loadingChapter;
      current.loadingChapter = null;
      if (current.needed) schedule(current, 0);
      else if (chapterCoveredAnimation(pending)) schedule(current, 0, pending);
    });
    listen('BACKGROUND_USEDID_GOT', (...args) => {
      // Chapter IDs arrive as scalars, while the saved background sends [id, ""].
      if (args.length !== 1 || !['number', 'string'].includes(typeof args[0]) || !(Number(args[0]) > 0) || current.applying || !valid(current)) return;
      current.needed = true; schedule(current);
    });
    listen('UPDATE_ROGUE_INFO', data => {
      if (!valid(current) || !(Number(data?.fight_id) > 0)) return;
      const fight = String(data.round_id ?? '') + ':' + String(data.fight_id);
      if (current.fight === fight) return;
      current.fight = fight; current.needed = true; schedule(current);
    });
    listen('SELECT_WALLPAPER', () => {
      if (!valid(current)) return;
      current.needed = false; current.loadingChapter = null; cancelJob(current); publishError();
    });
    return current;
  }
  function refresh() {
    if (ctx.scope.signal.aborted) return;
    const current = scene();
    if (!isShanheBattle(current) || current.destroyed) {
      clearEntry(); return;
    }
    const dispatcher = ctx.game.getDispatcher?.();
    if (!dispatcher?.on || !dispatcher?.off) { clearEntry(); return; }
    if (!entry || entry.scene !== current || entry.dispatcher !== dispatcher || entry.account !== account()) {
      clearEntry(); attach(current, dispatcher);
    }
    if (entry.needed && !entry.job) schedule(entry);
  }
  ctx.scope.add(ctx.backgrounds?.subscribe?.(() => {
    if (!entry?.custom || entry.applying || !valid(entry)) return;
    entry.needed = true; schedule(entry, 0);
  }));
  ctx.scope.add(() => { listeners.clear(); clearEntry(); });
  refresh();
  return { refresh, get error() { return error; }, subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); } };
}
