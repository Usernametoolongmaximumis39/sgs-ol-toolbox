// SetSkin disposes the old animation and may start a resource request. Keep the
// native seated portrait before that call, never run SetSkin during a capture.
export const portraitLayers = ['skinTex', 'skinBigSps', 'spineSkeleon', 'skeleton', 'skeletonBg', 'skeletonTop', 'tempStaticSkin'];
export const hiddenPortraitLayers = new WeakMap();

const usable = texture => texture && !texture.destroyed && !texture.bitmap?.destroyed &&
  !/EmptyImg/i.test(texture.url ?? '') && texture.getIsReady?.() !== false;

export function rememberNativePortrait(target, original, previous) {
  const { avatar, general } = target;
  const frame = previous?.nativePortrait;
  if (frame?.general === general && frame.id === original.id && frame.form === original.form) return frame;
  if (avatar.skinItemID !== original.id || avatar.skinBaseVO?.olOriginal || !avatar.skinTex) return;
  const { texture, x, visible } = avatar.skinTex;
  return { general, id: original.id, form: original.form, texture, x,
    visible: hiddenPortraitLayers.get(avatar.skinTex)?.visible ?? visible };
}

export function revealNativePortrait(tx, avatar) {
  for (const key of portraitLayers) {
    const layer = avatar[key], saved = hiddenPortraitLayers.get(layer);
    if (saved && !layer.destroyed && layer.visible === false) tx.set(layer, 'visible', saved.visible);
  }
}

export function drawNativePortrait(tx, win, choice, original) {
  const { target: { avatar, general }, applied, nativePortrait: frame } = choice;
  const layer = avatar.skinTex;
  if (avatar.visible === false || avatar.skinItemID !== applied.id) return;
  const motionOnly = original.id === applied.id && original.form === applied.form && !applied.variant;
  if (motionOnly && original.dynamic === applied.dynamic) return;
  const matches = frame?.general === general && frame.id === original.id && frame.form === original.form;
  let texture = motionOnly ? layer?.texture : matches && frame.texture;
  if (!usable(texture) && matches && frame.texture?.url) {
    // A loader may have replaced a texture while the local art was displayed.
    texture = (win.Laya ?? win.laya)?.loader?.getRes?.(frame.texture.url);
  }
  if (!layer || layer.destroyed || !usable(texture)) {
    throw new Error('原版武将立绘未就绪，请恢复游戏皮肤后再截图。');
  }
  for (const key of portraitLayers) {
    if (key !== 'skinTex' && avatar[key] && !avatar[key].destroyed) tx.hide(avatar[key]);
  }
  if (matches && Number.isFinite(frame.x)) tx.set(layer, 'x', frame.x);
  tx.set(layer, 'texture', texture);
  tx.set(layer, 'visible', !matches || frame.visible !== false);
}
