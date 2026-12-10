import { isShanheBattlePending } from './shanhe-scenes.js';

export function shanheWallpaperSelection(scene, dispatcher) {
  const handler = event => {
    const entries = dispatcher?._events?.[event];
    return (Array.isArray(entries) ? entries : [entries]).find(entry =>
      entry?.caller === scene && typeof entry.method === 'function');
  };
  return handler('BACKGROUND_USEDID_GOT') && handler('SELECT_WALLPAPER');
}

export function isShanheWallpaperPending(scene, selection) {
  try {
    if (scene.destroyed || scene.initialized === false) return true;
    // The native manager marks selection complete before opening the mulligan.
    // The chapter wallpaper's fight ID can arrive independently of that prompt.
    const manager = scene.gameManager;
    if (selection && manager && (scene.waitFightId === false || manager.chooseGeneralComplete === true)) return false;
    return isShanheBattlePending(scene);
  } catch {
    return true;
  }
}
