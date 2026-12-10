import { ResourceScope } from '../../core/resources.js';
import { isShanheBattle } from '../../shared/shanhe-scenes.js';

export function createBackgroundPreference(ctx) {
  let entry = null, error = '';
  const listeners = new Set();
  const scene = () => ctx.game.getScene?.();
  const account = () => ctx.game.getSelf?.()?.ClientId ?? null;
  function publishError(value = '') { if (error !== value) { error = value; for (const fn of listeners) fn(); } }
  function clearEntry() { if (entry) { entry.scope.dispose(); entry = null; } publishError(); }
  function valid(current) {
    return !ctx.scope.signal.aborted && !current.scope.closed && entry === current
      && scene() === current.scene && !current.scene.destroyed && account() === current.account
      && ctx.game.getDispatcher?.() === current.dispatcher;
  }
  function schedule(current) {
    if (!valid(current) || current.queued || !ctx.backgrounds?.current) return;
    current.queued = true;
    // The game restores its own wallpaper. Apply the toolbox selection only
    // after the native dispatch returns, so other fight listeners finish first.
    queueMicrotask(() => {
      try {
        if (!valid(current) || !ctx.backgrounds.current || current.scene.currentWeatherWallPaper > 0) return;
        current.needed = false;
        current.needed = ctx.backgrounds.restoreBattleSelection?.(current.scene) === 'starting';
        if (valid(current)) publishError();
      } catch (error) {
        if (valid(current)) publishError(error?.stack || String(error));
      } finally {
        current.queued = false;
      }
    });
  }
  function attach(currentScene, dispatcher) {
    const local = new ResourceScope();
    const current = { scene: currentScene, dispatcher, account: account(), scope: local,
      needed: true, queued: false, fight: null };
    entry = current;
    const listen = (event, fn) => {
      dispatcher.on(event, current, fn);
      local.add(() => dispatcher.off(event, current, fn));
    };
    const wallpaperChanged = () => { current.needed = true; schedule(current); };
    listen('BACKGROUND_LOAD_COMPLETE', wallpaperChanged);
    listen('BACKGROUND_USEDID_GOT', wallpaperChanged);
    listen('UPDATE_ROGUE_INFO', data => {
      if (!valid(current) || !(Number(data?.fight_id) > 0)) return;
      const fight = String(data.round_id ?? '') + ':' + String(data.fight_id);
      if (current.fight === fight) return;
      current.fight = fight; wallpaperChanged();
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
    if (entry.needed) schedule(entry);
  }
  ctx.scope.add(() => { listeners.clear(); clearEntry(); });
  refresh();
  return { refresh, get error() { return error; }, subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); } };
}
