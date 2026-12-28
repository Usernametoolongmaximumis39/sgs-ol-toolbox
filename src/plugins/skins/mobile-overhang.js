import { attachmentFrame } from './spine-layout.js';

// The mobile character track also contains scenery, animated light and full
// screen overlays. Only project pieces that cross the seat edge with the
// character. Keep the original skeleton and draw order inside the seat.
const scenery = /(?:^|[\/_.-])(?:bg|bj|beijing|background|qj|che|effect|eff|s?fx|vfx|vx|texture|guangquan|huoxing|htx|shuihua|yanwu|qiliu|huoyan|guangxian|suipian|xuehua|longfa)(?:$|[\/_.\d-])/i;
const figure = /(?:^|[\/_.-])(?:tou(?:fa|guan|kui|jiao)?|lian|fa|houfa|maozi|guan|lingyu|jiao|head|hair|helmet|hat|horn|feather|ear|erduo|hand|shou|wuqi|jian|dao|qiang|gong(?:fadai|lingdang)?|piaodai|weapon|sword|bow|ribbon)(?:$|[\/_.\d-])/i;
const helmet = /(?:^|[\/_.-])(?:toukui|touguan|helmet)(?:$|[\/_.\d-])/i;
export const mobileOverflowRatio = .28;

function slotRenderer(laya, layer) {
  const { actor, textures } = layer;
  const { skeleton } = actor;
  const sprite = new laya.Sprite();
  sprite.graphics = new laya.GraphicsSpine();
  const renderer = new laya.SpineSkeletonRenderer(false);
  const pose = { color: skeleton.color, drawOrder: [] };
  return { render(context, selected) {
    if (!actor.visible || !selected?.size) return;
    pose.drawOrder.length = 0;
    for (const slot of skeleton.drawOrder) if (selected.has(slot.getAttachment())) pose.drawOrder.push(slot);
    if (!pose.drawOrder.length) return;
    sprite.graphics.clear();
    renderer.draw(pose, -1, -1, sprite, textures);
    sprite.pos(actor.x, actor.y);
    sprite.scale(actor.scaleX, actor.scaleY);
    sprite.rotation = actor.rotation;
    sprite.render(context, 0, 0);
  }, dispose() { sprite.destroy(true); } };
}

// Some mobile artists put a second animated figure on the scenery track.
// Keep its own head and ears without admitting the scenery surrounding it.
function companionPrefixes(skeleton) {
  const names = new Set(skeleton.slots.map(slot => slot.data.name.toLowerCase()));
  return [...names].flatMap(name => {
    const head = /^(.+[-_])(?:tou|head)$/.exec(name);
    return head && [...names].some(part => part.startsWith(head[1] + 'erduo') || part.startsWith(head[1] + 'ear')) ? [head[1]] : [];
  });
}

// Sample the idle, never the active entrance/skill. Reuse these bounds across
// seat sizes. Rendering uses live Spine slots and does no pixel readback.
function idleParts(spine, layer, rotation, prefixes) {
  const skeleton = new spine.Skeleton(layer.actor.skeleton.data);
  const animation = skeleton.data.findAnimation(layer.idle);
  const parts = new Map();
  for (const phase of [0, .2, .4, .6, .8]) {
    skeleton.setToSetupPose();
    animation.apply(skeleton, -1, phase * animation.duration, false, null, 1, spine.MixBlend.setup, spine.MixDirection.mixIn);
    skeleton.updateWorldTransform();
    for (const slot of skeleton.slots) {
      const attachment = slot.getAttachment();
      if (!attachment || slot.data.blendMode || slot.color.a * attachment.color?.a < .1) continue;
      const name = slot.data.name;
      if (prefixes && !prefixes.some(prefix => name.toLowerCase().startsWith(prefix))) continue;
      if (scenery.test(name) || scenery.test(attachment.name) || scenery.test(slot.bone.data.name)) continue;
      const box = attachmentFrame(spine, slot, rotation);
      if (!box) continue;
      const part = parts.get(attachment) ?? { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity,
        companion: Boolean(prefixes), helmet: helmet.test(name),
        figure: figure.test(name) || figure.test(attachment.name) };
      part.left = Math.min(part.left, box.x);
      part.top = Math.min(part.top, box.y);
      part.right = Math.max(part.right, box.x + box.width);
      part.bottom = Math.max(part.bottom, box.y + box.height);
      parts.set(attachment, part);
    }
  }
  return parts;
}

export function mobileEdgeParts(parts, face, placement, width, height) {
  const { x, y, scale } = placement;
  const top = y - height / (2 * scale);
  const selected = new Set();
  const raised = [];
  let left = Infinity, right = -Infinity, depth = 0, helmetDepth = 0;
  for (const [key, part] of parts) {
    const w = (part.right - part.left) * scale, h = (part.bottom - part.top) * scale;
    const above = (top - part.top) * scale;
    if (above <= 0 || (part.left - x) * scale >= width / 2 || (part.right - x) * scale <= -width / 2) continue;
    // The companion is a separately identified figure. Its ears, fur and
    // neck move as a group and need not intersect the principal face.
    if (part.companion) {
      selected.add(key);
      continue;
    }
    if (above > height * (part.figure ? .48 : .24)) continue;
    // Anonymous meshes must touch the head. A pole or a curtain can be
    // narrow and still run the entire height of the scene.
    const nearHead = part.right > face.left && part.left < face.right && part.bottom > face.top;
    if (part.figure ? w > width || h > height * 1.12 :
      !nearHead || w > width * .73 || h > height * .78 ||
        Math.abs(part.left + part.right - face.left - face.right) * scale > width * .46) continue;
    if (part.bottom <= top) {
      if (part.figure) raised.push([key, part]);
      continue;
    }
    selected.add(key);
    depth = Math.max(depth, above);
    if (nearHead && part.helmet) helmetDepth = Math.max(helmetDepth, above);
    if (nearHead && w > width * .1 && above < height * .10) {
      left = Math.min(left, part.left);
      right = Math.max(right, part.right);
    }
  }
  // A tassel can be a separate attachment, entirely above the rim. It
  // needs an adjoining part that actually crosses the edge, not a particle.
  for (const [key, part] of raised) {
    for (const anchor of selected) {
      const other = parts.get(anchor);
      if (!other.figure || other.bottom <= top || other.top > part.bottom ||
          other.right < part.left || other.left > part.right) continue;
      selected.add(key);
      depth = Math.max(depth, (top - part.top) * scale);
      break;
    }
  }
  // Only recenter a crest that barely breaks the edge or runs out of
  // headroom. Preserve the scale, and verify both tracks at the new crop.
  const center = ((face.top + face.bottom) / 2 - top) * scale;
  let lift = 0;
  if (helmetDepth > height * mobileOverflowRatio) {
    lift = Math.min(0, Math.max(height * .25 - helmetDepth, center - height * .47));
  } else if (depth <= height * .105 && (right - left) * scale >= width * .30 &&
      left < face.left + .25 * (face.right - face.left) && right > face.left + .75 * (face.right - face.left)) {
    // Keep enough of a pair of narrow horns visible in either half seat.
    // Larger faces reach the forehead margin sooner than small ones.
    lift = Math.max(0, Math.min(height * .12, (face.top - top) * scale - height * .10, center - height * .25));
  }
  return { selected, lift };
}

export function createMobileOverhang(laya, spine, layers, rotation) {
  if (!laya.GraphicsSpine || !laya.SpineSkeletonRenderer) return;
  const prefixes = companionPrefixes(layers[0].actor.skeleton);
  const parts = idleParts(spine, layers[1], rotation);
  if (prefixes.length) for (const [key, part] of idleParts(spine, layers[0], rotation, prefixes)) parts.set(key, part);
  const companion = prefixes.length && slotRenderer(laya, layers[0]);
  const character = slotRenderer(laya, layers[1]);
  return {
    companion: Boolean(companion),
    plan(face, placement, width, height) { return mobileEdgeParts(parts, face, placement, width, height); },
    render(context, selected) {
      if (companion) companion.render(context, selected);
      character.render(context, selected);
    },
    dispose() {
      if (companion) companion.dispose();
      character.dispose();
    },
  };
}
