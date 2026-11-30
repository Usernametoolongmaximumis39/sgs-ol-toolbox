import { ResourceScope } from '../../core/resources.js';

// Replay the native SELECT_WALLPAPER handler. The official setter skips the current ID.
export function createBackgroundPreference(ctx) {
  let entry = null, error = '';
  const listeners = new Set();
  const scene = () => ctx.game.getScene?.();
  const account = () => ctx.game.getSelf?.()?.ClientId ?? null;
  const name = current => current && (current.SceneName || current.sceneName || current.name);
  function publishError(value = '') { if (error !== value) { error = value; for (const fn of listeners) fn(); } }
  function cancelJob(current) { current.job?.dispose(); current.job = null; }
  function clearEntry() { if (entry) { entry.scope.dispose(); entry = null; } publishError(); }
  function valid(current) {
    return !ctx.scope.signal.aborted && !current.scope.closed && entry === current
      && scene() === current.scene && !current.scene.destroyed && account() === current.account
      && ctx.game.getDispatcher?.() === current.dispatcher;
  }
  const wallpaperOwner = current => current.scene.wallPaper ?? current.scene;
  const weather = current => wallpaperOwner(current).currentWeatherWallPaper > 0;
  function handler(current, event) {
    const entries = current.dispatcher._events?.[event];
    const owner = wallpaperOwner(current);
    return (Array.isArray(entries) ? entries : [entries]).find(value => value?.caller === owner && typeof value.method === 'function');
  }
  function ready(current) { return handler(current, 'BACKGROUND_USEDID_GOT') && handler(current, 'SELECT_WALLPAPER'); }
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
      Reflect.apply(official.method, official.caller, []);
      if (valid(current)) publishError();
    } catch (error) {
      if (valid(current)) publishError(error?.stack || String(error));
    } finally { current.applying = false; }
  }
  function schedule(current, delay = 200) {
    if (!valid(current) || !current.needed) return;
    cancelJob(current);
    if (weather(current) || !ready(current)) return;
    const job = new ResourceScope(); current.job = job;
    job.timeout(() => {
      if (current.job !== job) return;
      current.job = null; job.dispose(); apply(current);
    }, delay);
  }
  function attach(currentScene, dispatcher) {
    const local = new ResourceScope();
    const current = { scene: currentScene, dispatcher, account: account(), scope: local, job: null,
      needed: true, applying: false, fight: null };
    entry = current;
    local.add(() => cancelJob(current));
    const listen = (event, fn) => {
      dispatcher.on(event, current, fn);
      local.add(() => dispatcher.off(event, current, fn));
    };
    listen('BACKGROUND_LOAD_COMPLETE', () => {
      if (!current.applying && valid(current) && current.needed) schedule(current, 0);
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
      current.needed = false; cancelJob(current); publishError();
    });
    return current;
  }
  function refresh() {
    if (ctx.scope.signal.aborted) return;
    const current = scene();
    if (name(current) !== 'RogueLikeGameScene' || current.destroyed) {
      clearEntry(); return;
    }
    const dispatcher = ctx.game.getDispatcher?.();
    if (!dispatcher?.on || !dispatcher?.off) { clearEntry(); return; }
    if (!entry || entry.scene !== current || entry.dispatcher !== dispatcher || entry.account !== account()) {
      clearEntry(); attach(current, dispatcher);
    }
    if (entry.needed && !entry.job) schedule(entry);
  }
  ctx.scope.add(() => { listeners.clear(); clearEntry(); });
  refresh();
  return { refresh, get error() { return error; }, subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); } };
}
