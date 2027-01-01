import { attachmentFrame } from './spine-layout.js';

// Invoke inside the original per-placement cache, only after a full exit.
// The small second pass uses an independent skeleton, never the live track.
export function mobileExitOffset(spine, character, plan, rotation, seat, verify) {
  if (plan?.key !== 'mobile:special' || !character.face?.named || !seat?.placement || !verify) return;
  const { width, height, placement } = seat;
  const { scale } = placement;
  const data = character.template.skeletonData;
  const idle = data.findAnimation(character.idle), motion = data.findAnimation(plan.character);
  if (!idle || !(motion?.duration > 0)) return;
  const skeleton = new spine.Skeleton(data);
  const slot = skeleton.slots[character.face.slotIndex];
  if (!slot || slot.data.blendMode) return;
  const others = skeleton.slots.filter(s => s !== slot && /(?:tou|lian|head|face)[-_]?\d*$/i.test(s.data.name));
  function pose(anim, phase) {
    skeleton.setToSetupPose();
    anim.apply(skeleton, -1, phase * anim.duration, false, null, 1, spine.MixBlend.setup, spine.MixDirection.mixIn);
    skeleton.updateWorldTransform();
    return attachmentFrame(spine, slot, rotation);
  }
  const ref = pose(idle, 0), attachment = slot.getAttachment();
  if (!ref) return;
  const ox = width / 2 - placement.x * scale, oy = height / 2 - placement.y * scale;
  // Reject isolated flashes and actions where the actor never returns.
  let outside = 0;
  for (let i = 1; i < 8; i++) {
    const b = pose(motion, i / 8);
    if (!b) return;
    const l = ox + b.x * scale, t = oy + b.y * scale;
    if (l >= width || l + b.width * scale <= 0 || t >= height || t + b.height * scale <= 0) outside++;
  }
  if (outside < 2 || outside > 4) return;

  const steps = Math.max(40, Math.min(144, Math.ceil(motion.duration * 30)));
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  let minWidth = Infinity, minHeight = Infinity, count = 0, runs = 0, last;
  const companions = [];
  for (let i = 0; i <= steps; i++) {
    const b = pose(motion, i / steps);
    if (!b || slot.bone.active === false || slot.getAttachment() !== attachment ||
        slot.color.a * attachment.color.a < .85 || skeleton.slots.some(s =>
          spine.ClippingAttachment && s.getAttachment() instanceof spine.ClippingAttachment)) return;
    const w = b.width * scale, h = b.height * scale;
    const l = ox + b.x * scale, t = oy + b.y * scale, r = l + w, bottomY = t + h;
    const cx = l + w / 2, cy = t + h / 2;
    const gap = Math.max(Math.max(-r, l - width) / w, Math.max(-bottomY, t - height) / h);
    if (gap >= 1 || (i === 0 || i === steps) && (l < 0 || t < 0 || r > width || bottomY > height)) return;
    if (last && (Math.hypot((last.cx - cx) / Math.min(w, last.w), (last.cy - cy) / Math.min(h, last.h)) > 1 ||
        Math.abs(Math.log(w / last.w)) > .25 || Math.abs(Math.log(h / last.h)) > .25)) return;
    if (gap >= 0) {
      count++;
      if (!last?.outside) runs++;
    }
    last = { cx, cy, w, h, outside: gap >= 0 };
    for (const other of others) {
      const box = attachmentFrame(spine, other, rotation);
      if (!box || box.width < b.width * .6 || box.height < b.height * .6) continue;
      const x = ox + (box.x + box.width / 2) * scale, y = oy + (box.y + box.height / 2) * scale;
      if (Math.hypot(x - cx, y - cy) > w * .8) companions.push({ x, y, w: box.width * scale, h: box.height * scale });
    }
    left = Math.min(left, l); top = Math.min(top, t);
    right = Math.max(right, r); bottom = Math.max(bottom, bottomY);
    minWidth = Math.min(minWidth, w); minHeight = Math.min(minHeight, h);
  }
  // Require one sustained excursion, then retain the largest possible zoom.
  if (runs !== 1 || count < steps / 6 || count > steps / 2) return;
  const zoom = Math.min(1, width * .94 / (right - left), height * .94 / (bottom - top));
  if (minWidth * zoom < width * .145 || minHeight * zoom < height * .15) return;
  function shift(size, near, far) {
    const low = (size / 2 - near) * zoom - size * .47;
    const high = (size / 2 - far) * zoom + size * .47;
    return Math.max(low, Math.min(0, high));
  }
  const x = shift(width, left, right), y = shift(height, top, bottom);
  if (Math.abs(x) > width * .3 || Math.abs(y) > height * .3) return;
  function visible(cx, cy, w, h) {
    const area = Math.max(0, Math.min(width, cx + w / 2) - Math.max(0, cx - w / 2)) *
      Math.max(0, Math.min(height, cy + h / 2) - Math.max(0, cy - h / 2));
    return area > .4 * w * h;
  }
  if (companions.some(p => visible(p.x, p.y, p.w, p.h) ||
      visible(width / 2 + x + (p.x - width / 2) * zoom, height / 2 + y + (p.y - height / 2) * zoom,
        p.w * zoom, p.h * zoom))) return;
  const fitted = scale * zoom;
  const camera = { x: placement.x - x / fitted, y: placement.y - y / fitted, scale: fitted };
  if (verify(camera)) return { x, y, zoom };
}

// The caller owns createIdleSample. Pass in the actual background track when
// present. For a continuing idle track test its complete cycle independently.
export function coveredActionBackdrop(createSample, background, plan, camera, width, height) {
  const data = background.template.skeletonData;
  const action = plan.background && data.findAnimation(plan.background);
  const use = action?.duration > 0 ? { ...background, idle: plan.background } : background;
  const sample = createSample([use]);
  if (!sample) return false;
  try {
    const factor = Math.min(1, 172 / Math.max(width, height));
    const w = Math.round(width * factor), h = Math.round(height * factor), scale = camera.scale * factor;
    for (let i = 0; i <= 12; i++) {
      const pixels = sample.read(i / 12, w / 2 - camera.x * scale, h / 2 - camera.y * scale, scale, w, h);
      if (!pixels?.data || pixels.data.length !== w * h * 4) return false;
      for (let j = 3; j < pixels.data.length; j += 4) if (pixels.data[j] < 240) return false;
    }
    return true;
  } finally { sample.dispose(); }
}
