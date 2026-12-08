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
    // Rogue clears waitFightId when it resolves the chapter wallpaper. Its two
    // scene listeners can already restore the saved selection during the mulligan.
    if (selection && scene.waitFightId === false && scene.gameManager) {
      return Boolean(scene.destroyed || scene.initialized === false);
    }
    return isShanheBattlePending(scene);
  } catch {
    return true;
  }
}
