import { skinVoiceFormKey } from './cross-voice.js';
import { frameSkinBackground } from './background-framing.js';
import { loadMobileMotion } from './mobile-effects.js';
import { createSeatBacking } from './mobile-seat-coverage.js';
import { loadMobileArtwork } from './mobile-skins.js';
import { loadYjcmArtwork } from './yjcm.js';
import { loadYjcmBackgroundMotion } from './yjcm-motion.js';

// Fallback landmark for rigs with anonymous or ambiguous face slots.
// Project the mobile seat's focal point onto the authored canvas. The
// wallpaper still has to show a moving character close to that point.
function mobileDesignFocus(layout) {
  if (!layout || !(layout.scale > 0) ||
      ![layout.scale, layout.offsetX, layout.offsetY, layout.rotation].every(Number.isFinite)) return;
  const { scale, offsetX, offsetY } = layout;
  const x = (-offsetX - .2 * 146 * 410 / 172) / scale;
  const y = (offsetY + .12 * 410) / scale;
  return { x: x - 32 / scale, y: y - 36 / scale, width: 64 / scale, height: 72 / scale };
}

async function backgroundReference(win, entry, signal, imageUrl) {
  let temporary;
  try {
    if (!imageUrl) {
      // Older cores do not pass the saved local image to the loader.
      const artwork = entry.mobileMotion ? loadMobileArtwork : loadYjcmArtwork;
      const blob = await artwork(win, entry, signal);
      if (!blob || signal.aborted) return;
      temporary = win.URL.createObjectURL(blob);
    }
    const image = new win.Image();
    image.src = imageUrl || temporary;
    await image.decode();
    return image;
  } finally {
    if (temporary) win.URL.revokeObjectURL(temporary);
  }
}

export function registerSkinBackgroundMotion(ctx, local) {
  ctx.backgrounds?.registerSkinMotion?.(async (key, signal, { imageUrl, referenceImage, quality } = {}) => {
    const [kind, general, id, form] = JSON.parse(key);
    if (kind !== 'cross' && kind !== 'mobile') return;
    if (signal.aborted || ctx.window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const source = kind === 'mobile' ? local.mobile : local.yjcm;
    const catalogue = source.current ?? await source.load();
    if (signal.aborted) return;
    const skin = catalogue.findSkin(id, general);
    if (!skin) return;
    const entry = catalogue.skinForms(skin).find((entry, index) => skinVoiceFormKey(entry, index + 1) === form);
    if (!(entry?.mobileMotion || entry?.motion)) return;
    const win = ctx.window;
    // Older cores keep the prior resolution behavior and expose no control.
    const backgroundQuality = quality ?? (entry.mobileMotion ? 'low' : 'high');
    const [loaded, reference] = await Promise.allSettled([
      entry.mobileMotion ? loadMobileMotion(win, entry, signal, backgroundQuality) : loadYjcmBackgroundMotion(win, entry.motion, signal, backgroundQuality),
      referenceImage ?? backgroundReference(win, entry, signal, imageUrl),
    ]);
    if (loaded.status === 'rejected') throw loaded.reason;
    const motion = loaded.value;
    if (!motion) return;
    let backing;
    function release() {
      signal.removeEventListener('abort', release);
      backing?.dispose();
      backing = undefined;
    }
    function dispose() {
      try { motion.dispose(); } finally { release(); }
    }
    function setBacking(sample, frame) {
      backing = createSeatBacking(win, win.Laya ?? win.laya, sample);
      if (!backing) return false;
      signal.addEventListener('abort', release, { once: true });
      motion.actor.graphics.drawTexture(backing.texture, frame.x, frame.y, frame.width, frame.height);
      return true;
    }
    try {
      if (signal.aborted) { motion.dispose(); return; }
      if (reference.status !== 'fulfilled' || !reference.value) throw new Error('横版构图参考不可用');
      const scene = entry.mobileMotion
        ? { ...motion, designFocus: mobileDesignFocus(entry.mobileMotionLayout), setBacking } : motion;
      const fit = frameSkinBackground(win, scene, reference.value, Boolean(imageUrl));
      if (!fit) throw new Error('此形态的动态画面无法可靠铺满');
      return { ...motion, fit, dispose };
    } catch (error) {
      dispose();
      throw error;
    }
  }, { quality: true });
}
