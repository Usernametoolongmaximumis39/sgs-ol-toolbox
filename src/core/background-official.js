import { backgroundImageMethod, backgroundBoneMethod } from '../shared/background-layer.js';
import { ResourceScope } from './resources.js';
import { read } from '../shared/safe-read.js';

export function followOfficialBackground({ game, layer, dispatcher, eligible, onApplied }) {
  // Both Classic clients register this class. These methods read the wallpaper
  // preference and render it on the shared layer without creating a scene.
  const scene = game.getClass?.('TableGameScene')?.prototype;
  if (typeof scene?.OnNormalWallPaperChange !== 'function' || typeof scene.SetWallPaperById !== 'function' ||
      typeof dispatcher?.on !== 'function' || typeof dispatcher.off !== 'function') return null;
  const image = backgroundImageMethod(layer);
  const bone = backgroundBoneMethod(layer);
  const spine = 'SetBgLiveEffect';
  if (typeof layer[image] !== 'function') return null;

  const scope = new ResourceScope();
  let native = layer.liveEffectPath ? { method: spine, args: [layer.liveEffectPath] }
    : layer.effectPath ? { method: bone, args: [layer.effectPath, 'play', layer.bgEffectType, layer.effectClearBg, layer.bgEffect?.AnimteMode] }
    : { method: image, args: [layer.bg?.skin, undefined, layer.isWideBg] };
  let rendered = false, writing = false, selectedId;
  const canWrite = () => !scope.closed && !layer.destroyed && eligible();
  const onUsed = (id, url) => {
    if (url) return;
    // The native model uses 24 when the account has no cached selection.
    const wallpaper = id == null ? 24 : Number(id);
    if (!Number.isSafeInteger(wallpaper) || wallpaper <= 0 || wallpaper === selectedId || !read(canWrite)) return;
    rendered = false;
    writing = true;
    try {
      read(() => scene.SetWallPaperById(wallpaper));
      if (rendered) { selectedId = wallpaper; onApplied(); }
    } finally { writing = false; }
  };
  const dispose = restore => {
    scope.dispose();
    if (!restore || selectedId === undefined || layer.destroyed) return;
    layer[native.method]?.(...native.args);
    // An originally empty layer has no image completion event to retire animation.
    if (native.method === image && !native.args[0]) layer.RemovebgEffect?.();
  };
  try {
    for (const method of [image, bone, spine]) {
      if (typeof layer[method] !== 'function') continue;
      scope.patch(layer, method, original => function (...args) {
        if (writing) {
          const result = Reflect.apply(original, this, args);
          rendered = true;
          return result;
        }
        native = { method, args };
        if (selectedId !== undefined && read(canWrite)) return;
        selectedId = undefined;
        return Reflect.apply(original, this, args);
      });
    }
    const usedEvent = dispatcher.constructor?.BACKGROUND_USEDID_GOT || 'BACKGROUND_USEDID_GOT';
    for (const event of [usedEvent, 'SELECT_WALLPAPER']) {
      dispatcher.on(event, scope, onUsed);
      scope.add(() => dispatcher.off(event, scope, onUsed));
    }
  } catch (error) {
    dispose(true);
    throw error;
  }
  return { layer, dispatcher, dispose, request: () => scene.OnNormalWallPaperChange(),
    get activeOverride() { return selectedId === undefined ? null : native; } };
}
