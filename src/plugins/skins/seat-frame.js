import { read } from '../../shared/safe-read.js';

// Leave the native rank ornament at the foot of the portrait. Fade through the
// sides, not at a nine-slice seam (the curls extend past the bottom corners).
function softenFrame(laya, source) {
  const scale = source.xScale ?? 1;
  const width = source.width * scale, height = source.height * scale;
  if (![1, 2].includes(scale) || !Number.isInteger(width) || !Number.isInteger(height) ||
      width < 40 || height < 40 || width > 512 || height > 640 || source.offsetX || source.offsetY ||
      !source.bitmap || source.bitmap.destroyed || !source.uv || source.destroyed) return;

  // Atlas dimensions are logical pixels. Read only the bottom third, at
  // source resolution, without ever writing into the client's shared bitmap.
  const top = Math.floor(height * .68), stride = width * 4;
  const sample = new laya.Texture(source.bitmap, source.uv, width, height);
  let pixels;
  try {
    sample.width = width;
    sample.height = height;
    pixels = sample.getPixels(0, top, width, height - top);
  } finally {
    sample.bitmap = null;
    sample.destroy();
  }
  if (pixels?.length !== stride * (height - top)) return;
  const rgba = new Uint8Array(stride * height);
  for (let row = top; row < height; row++) {
    const t = Math.min(1, (row - top) / (height * .28));
    const opacity = .88 * t * t * (3 - 2 * t);
    // The Laya texture readback is premultiplied, including antialiased gold.
    const start = row * stride, from = start - top * stride;
    for (let i = 0; i < stride; i++) rgba[start + i] = Math.round(pixels[from + i] * opacity);
  }
  const bitmap = new laya.Texture2D(width, height, laya.TextureFormat?.R8G8B8A8, false);
  try {
    bitmap.setPixels(rgba);
    const view = new laya.Texture(bitmap);
    view.width = view.sourceWidth = source.width;
    view.height = view.sourceHeight = source.height;
    view.xScale = scale;
    return view;
  } catch (error) {
    bitmap.destroy();
    throw error;
  }
}

function redraw(frame) {
  if (frame.destroyed || frame.render?.destroyed) return;
  frame.NeedChangeGrid = true;
  if (frame.render && frame.drawed) frame.drawTexture();
  return true;
}

// Only interpose at this selfCover's native subtexture factory. The actual
// texture, grade, draw order, alpha, frame geometry and hit areas stay native.
function attach(scope, laya, frame) {
  const views = new Map();
  let drawnBitmap, released = false, nativeOnly = false;
  const unpatch = scope.patch(frame, 'createTextrue', native => function (...rect) {
    const source = !nativeOnly && !released && this === frame && this.texture;
    if (source) {
      // Original, silver and gold can alternate on the same seat. Never
      // read back the atlas nine times per draw or on the periodic refresh.
      if (!views.has(source)) views.set(source, read(() => softenFrame(laya, source)));
      const view = views.get(source);
      drawnBitmap = view?.bitmap;
      if (view) {
        const slice = read(() => laya.Texture.createFromTexture(view, ...rect));
        if (slice) return slice;
      }
    }
    return Reflect.apply(native, this, rect);
  });
  const release = scope.add(() => {
    released = true;
    unpatch();
    read(() => redraw(frame));
    for (const view of views.values()) if (view) read(() => view.destroy());
    views.clear();
    drawnBitmap = undefined;
  });
  if (!read(() => redraw(frame))) {
    release();
    return;
  }
  return { frame, release, screenshot(tx) {
    if (!drawnBitmap || frame.destroyed || frame.render?.destroyed) return;
    tx.defer(() => { nativeOnly = false; redraw(frame); });
    nativeOnly = true;
    redraw(frame);
  }, active() {
    // Drop obsolete atlas entries after a native resource reload. Keep
    // commands that are still being drawn alive until the next update.
    if (views.size > 3) for (const [source, view] of views) {
      if (source === frame.texture || view && view.bitmap === drawnBitmap) continue;
      views.delete(source);
      if (view) read(() => view.destroy());
      if (views.size <= 3) break;
    }
    // SetGeneralGrade changes texture before the queued grid redraw. Until
    // then the previous commands are still correct and must stay visible.
    return Boolean(drawnBitmap && !drawnBitmap.destroyed && frame.Cmds?.length === 9 &&
      frame.Cmds.every(cmd => cmd.texture?.bitmap === drawnBitmap));
  } };
}

export function createSeatFrame(scope, laya) {
  let binding;
  function update(frame) {
    if (binding && (binding.frame !== frame || frame.destroyed || frame.render?.destroyed)) {
      binding.release();
      binding = undefined;
    }
    if (!frame || scope.closed || frame.destroyed || frame.render?.destroyed ||
        typeof frame.createTextrue !== 'function' || typeof frame.drawTexture !== 'function' ||
        !laya.Texture?.createFromTexture) return false;
    binding ??= read(() => attach(scope, laya, frame));
    return binding?.active() ?? false;
  }
  update.screenshot = tx => binding?.screenshot(tx);
  return update;
}
