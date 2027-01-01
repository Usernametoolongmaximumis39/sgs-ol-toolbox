import { attachmentFrame } from './spine-layout.js';
import { mobileExitOffset } from './mobile-exit-framing.js';

const offsets = new WeakMap();
const steps = 24;

// The card is stationary for the entire action. Only rescue a sustained cut,
// and only if one translation can keep both ends of the path in the card.
function correction(size, near, far, cuts) {
  if (cuts < steps / 6) return 0;
  const margin = size * .03;
  const low = margin - near, high = size - margin - far;
  if (low > high) return;
  const delta = Math.max(low, Math.min(0, high));
  if (Math.abs(delta) <= size * .30) return delta;
}

function sample(spine, character, plan, rotation, face, { placement, width, height }, verify) {
  const source = character.face;
  const data = character.template.skeletonData;
  const idle = data.findAnimation(character.idle), action = data.findAnimation(plan.character);
  if (!idle || !(action?.duration > 0)) return;
  const skeleton = new spine.Skeleton(data);
  const head = skeleton.slots[source.slotIndex];
  if (!head || head.data.blendMode) return;
  const { scale } = placement;
  const x = width / 2 - placement.x * scale, y = height / 2 - placement.y * scale;
  function pose(animation, time) {
    skeleton.setToSetupPose();
    animation.apply(skeleton, -1, time, false, null, 1, spine.MixBlend.setup, spine.MixDirection.mixIn);
    skeleton.updateWorldTransform();
    return attachmentFrame(spine, head, rotation);
  }
  const start = pose(idle, 0);
  if (!start) return;
  const attachment = head.getAttachment();
  // For numbered rigs the independently matched icon must actually lie on
  // the measured head. A guessed focal point or anonymous strand is unsafe.
  if (!source.named && (!/^\d+$/.test(head.data.name) || face === source ||
      !(face.width > start.width * .45 && face.width <= start.width &&
        face.left >= start.x && face.right <= start.x + start.width &&
        face.top >= start.y && face.bottom <= start.y + start.height))) return;

  const others = skeleton.slots.filter(s => s !== head && /(?:tou|lian|head|face)[-_]?\d*$/i.test(s.data.name));
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity, across = 0, vertical = 0;
  for (let i = 0; i <= steps; i++) {
    const box = pose(action, action.duration * i / steps);
    if (!box || head.getAttachment() !== attachment || head.color.a * attachment.color.a < .85 ||
        box.width < start.width * .65 || box.width > start.width * 1.5 ||
        box.height < start.height * .65 || box.height > start.height * 1.5) return;
    if (spine.ClippingAttachment && skeleton.slots.some(s => s.getAttachment() instanceof spine.ClippingAttachment)) return;
    const l = x + box.x * scale, t = y + box.y * scale, w = box.width * scale, h = box.height * scale;
    const r = l + w, b = t + h;
    // Preserve exits, deliberate close-ups and two-person compositions.
    if (l >= width || r <= 0 || t >= height || b <= 0) {
      return mobileExitOffset(spine, character, plan, rotation, { placement, width, height }, verify);
    }
    for (const other of others) {
      const part = attachmentFrame(spine, other, rotation);
      if (!part || part.width < box.width * .6 || part.height < box.height * .6) continue;
      const cx = x + (part.x + part.width / 2) * scale, cy = y + (part.y + part.height / 2) * scale;
      if (cx > 0 && cx < width && cy > 0 && cy < height && Math.hypot(cx - l - w / 2, cy - t - h / 2) > w * .8) return;
    }
    left = Math.min(left, l); right = Math.max(right, r);
    top = Math.min(top, t); bottom = Math.max(bottom, b);
    // Head meshes often include hair or a helmet. For a numbered attachment,
    // also require the icon-matched area itself to cross the edge.
    if (Math.max(-l, r - width) > w * .4 && (source.named ||
        l + w * (face.left - start.x) / start.width < 0 || l + w * (face.right - start.x) / start.width > width)) across++;
    if (Math.max(-t, b - height) > h * .4 && (source.named ||
        t + h * (face.top - start.y) / start.height < 0 || t + h * (face.bottom - start.y) / start.height > height)) vertical++;
  }
  const dx = correction(width, left, right, across), dy = correction(height, top, bottom, vertical);
  if (!Number.isFinite(dx + dy) || !(dx || dy)) return;
  // Validate the new camera against the moving backdrop alone. A static
  // underlay at the idle position would otherwise hide real edge gaps.
  if (verify?.({ x: placement.x - dx / scale, y: placement.y - dy / scale, scale })) return { x: dx, y: dy };
}

export function mobileEffectOffset(spine, character, plan, rotation, face, seat, verify) {
  if (plan?.key !== 'mobile:special' || !seat?.placement || !face || !Number.isInteger(character?.face?.slotIndex)) return;
  const key = seat.placement;
  if (!offsets.has(key)) {
    let value;
    try { value = sample(spine, character, plan, rotation, face, seat, verify); }
    catch { /* Incomplete runtimes can still play the original action. */ }
    offsets.set(key, value);
  }
  return offsets.get(key);
}
