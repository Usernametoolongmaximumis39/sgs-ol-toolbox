import { read } from '../shared/safe-read.js';

const effects = layer => [layer.bgEffect, layer.lastEffect, layer.bgLiveEffect, layer.lastLiveEffect].filter(Boolean);
const layoutKeys = ['width', 'height', 'x', 'y', 'scaleX', 'scaleY', 'scale'];
const usable = (node, texture) => texture && !texture.destroyed && !texture.bitmap?.destroyed &&
  node.constructor?.EmptyTexture !== texture && texture !== node.defalutTex;

// Capture before installing the framing hook. Retain references only for
// this binding; the client is still free to release its images and effects.
export function rememberBackground(layer) {
  return read(() => ({
    skin: layer.bg?.skin, wide: layer.isWideBg, texture: layer.bg?.texture,
    effect: layer.liveEffectPath || layer.effectPath, effects: effects(layer),
    layout: layer.updateBgSize,
    bounds: Object.fromEntries(layoutKeys.filter(key => Number.isFinite(layer.bg?.[key])).map(key => [key, layer.bg[key]])),
  }));
}

function originalBounds(layer, frame, wide) {
  // Run the client's own sizing math against an isolated layout target. This
  // handles resize and wide tables without firing any live layer hooks.
  const bounds = { ...frame.bounds };
  const bg = {
    size(width, height) { this.width = width; this.height = height; },
    posInteger(x, y) { this.x = x; this.y = y; },
    scale(x, y) { this.scaleX = x; this.scaleY = y; },
  };
  Reflect.apply(frame.layout, { bg, isWideBg: wide, classicSize: layer.classicSize, wideSize: layer.wideSize }, []);
  if (Number.isFinite(bg.scale) && 'scaleX' in bounds) bg.scaleX = bg.scaleY = bg.scale;
  for (const key of layoutKeys) if (key in bounds && Number.isFinite(bg[key])) bounds[key] = bg[key];
  return bounds;
}

export function prepareBackgroundImage(tx, layer, frame, laya, image, effect) {
  if (!frame) throw new Error('未记录原版背景，请等待游戏切换场景后重试');
  const current = effects(layer);
  const dynamic = effect || ((!image || image[0] === frame.skin) && frame.effect);
  const retained = dynamic ? frame.effects.filter(node => !node.destroyed && current.includes(node)) : [];
  if (dynamic && (frame.effect !== dynamic || !retained.length)) {
    throw new Error('原版动态背景已释放，请恢复游戏背景后再截图');
  }
  for (const node of current) if (!node.destroyed && !retained.includes(node)) tx.hide(node);

  const bg = layer.bg;
  const url = image ? image[0] : frame.skin;
  if (!bg || bg.destroyed) {
    if (dynamic && !url) return;
    throw new Error('原版背景图层暂不可用，请等待游戏加载后重试');
  }
  const flush = () => {
    if (bg.render && !bg.render.destroyed && !bg.destroyed && bg.invalidateUpdateFlag !== false) bg.update?.();
  };
  tx.defer(flush);
  // Never assign skin: that setter can cancel pending loads, clear textures,
  // emit COMPLETE and retire an animation. Only borrow an existing texture.
  let texture = url === frame.skin && frame.texture;
  if (!usable(bg, texture) && url) texture = laya?.loader?.getRes?.(url);
  if (usable(bg, texture)) {
    const bounds = originalBounds(layer, frame, image ? image[2] : frame.wide);
    tx.set(bg, 'texture', texture);
    for (const [key, value] of Object.entries(bounds)) tx.set(bg, key, value);
  } else if (dynamic && !url) tx.hide(bg);
  else throw new Error('原版背景纹理暂不可用，请恢复游戏背景后再截图');
  flush();
}
