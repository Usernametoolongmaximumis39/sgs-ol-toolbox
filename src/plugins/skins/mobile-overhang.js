import { attachmentFrame } from './spine-layout.js';
import { guardMobileLayerComposite } from './mobile-layer-composite.js';

// The mobile character track also contains scenery, animated light and full
// screen overlays. Only project pieces that cross the seat edge with the
// character. Keep the original skeleton and draw order inside the seat.
const scenery = /(?:^|[\/_.-])(?:bg|bj|beijing|background|qj|che|effect|eff|s?fx|vfx|vx|texture|guangquan|huoxing|htx|shuihua|yanwu|qiliu|huoyan|guangxian|suipian|xuehua|longfa)(?:$|[\/_.\d-])/i;
const figure = /(?:^|[\/_.-])(?:tou(?:fa|guan|kui|jiao)?|lian|fa|houfa|maozi|guan|lingyu|jiao|head|hair|helmet|hat|horn|feather|ear|erduo|hand|shou|wuqi|jian|dao|qiang|gong(?:fadai|lingdang)?|piaodai|weapon|sword|bow|ribbon)(?:$|[\/_.\d-])/i;
const helmet = /(?:^|[\/_.-])(?:toukui|touguan|helmet)(?:$|[\/_.\d-])/i;
export const mobileOverflowRatio = .28;

// Atlas clipping renumbers vertices in triangle order. The original Spine
// hullLength is then stale, even if the number of vertices did not change.
// Cancel shared edges once, preserving the cheap sequential walk only when
// the surviving boundary is still the original ring of indices.
function meshBoundary(mesh) {
  if (!mesh.triangles) return;
  const edges = new Set(), indices = mesh.triangles;
  for (let i = 0; i < indices.length; i += 3) {
    let a = indices[i+2];
    for (let j = i; j < i + 3; j++) {
      const b = indices[j];
      const edge = Math.min(a, b) * 65536 + Math.max(a, b);
      if (!edges.delete(edge)) edges.add(edge);
      a = b;
    }
  }
  if (edges.size && edges.size * 2 === mesh.hullLength && edges.has(edges.size - 1)) {
    let i = 1;
    while (i < edges.size && edges.has((i - 1) * 65536 + i)) i++;
    if (i === edges.size) return;
  }
  const boundary = new Uint32Array(edges.size * 2);
  let i = 0;
  for (const edge of edges) {
    boundary[i++] = (edge >>> 16) * 2;
    boundary[i++] = (edge & 65535) * 2;
  }
  return boundary;
}

// The idle envelope is only a broad phase. A diagonal ribbon may cross the
// rim outside the viewport, and two parts can occupy the same position at
// different times. Project the current outline into horizontal spans. Keep
// the work buffers for the next pose; never read back the rendered canvas.
function edgeProjection(spine, rotation, placement, width, height) {
  const { x, y, scale } = placement;
  const ox = width / 2 - x * scale, oy = height / 2 - y * scale;
  const cos = Math.cos(rotation * Math.PI / 180) * scale;
  const sin = Math.sin(rotation * Math.PI / 180) * scale;
  const rows = Math.ceil(height * mobileOverflowRatio) + 1;
  const buffers = new WeakMap();
  const visible = new Set(), floating = [], connected = [];
  function project(slot, key) {
    const mesh = key instanceof spine.MeshAttachment;
    let part = buffers.get(key);
    if (!part) {
      part = { key, vertices: new Float32Array(mesh ? key.worldVerticesLength : 8),
        boundary: mesh && meshBoundary(key),
        left: new Float32Array(rows), right: new Float32Array(rows) };
      buffers.set(key, part);
    }
    const { vertices, boundary, left, right } = part;
    if (mesh) key.computeWorldVertices(slot, 0, vertices.length, vertices, 0, 2);
    else key.computeWorldVertices(slot.bone, vertices, 0, 2);
    const n = boundary ? boundary.length : key.hullLength || vertices.length;
    left.fill(Infinity);
    right.fill(-Infinity);
    let px = 0, py = 0;
    for (let i = 0; i < n; i += 2) {
      if (boundary || !i) {
        const prev = boundary ? boundary[i] : n - 2;
        px = ox + vertices[prev] * cos + vertices[prev+1] * sin;
        py = vertices[prev+1] * cos - vertices[prev] * sin - oy;
      }
      const j = boundary ? boundary[i+1] : i;
      const ax = ox + vertices[j] * cos + vertices[j+1] * sin;
      const ay = vertices[j+1] * cos - vertices[j] * sin - oy;
      const start = Math.max(0, Math.ceil(Math.min(py, ay)));
      const end = Math.min(rows - 1, Math.max(py, ay));
      for (let r = start; r <= end; r++) {
        const u = ay === py ? ax : px + (ax - px) * (r - py) / (ay - py);
        left[r] = Math.min(left[r], u);
        right[r] = Math.max(right[r], u);
      }
      px = ax;
      py = ay;
    }
    if (left[0] < width && right[0] > 0) {
      connected.push(part);
      visible.add(key);
    } else floating.push(part);
  }
  function touches(a, b) {
    for (let r = 1; r < rows; r++) {
      if (Math.max(0, a.left[r], b.left[r]) <= Math.min(width, a.right[r], b.right[r])) return true;
    }
    return false;
  }
  return (layers, selected) => {
    visible.clear();
    floating.length = connected.length = 0;
    for (const { actor } of layers) {
      if (!actor.visible) continue;
      for (const slot of actor.skeleton.drawOrder) {
        const key = slot.getAttachment();
        if (selected.has(key) && slot.color.a * key.color.a >= .1) project(slot, key);
      }
    }
    // Grow from the rim so that attached tassels and companion ears can
    // extend beyond it, even when their slot precedes the root in draw order.
    for (const anchor of connected) {
      for (let i = floating.length - 1; i >= 0; i--) {
        if (!touches(anchor, floating[i])) continue;
        const [part] = floating.splice(i, 1);
        visible.add(part.key);
        connected.push(part);
      }
    }
    return visible;
  };
}

function slotRenderer(laya, layer) {
  const { actor, textures } = layer;
  const { skeleton } = actor;
  const sprite = new laya.Sprite();
  sprite.graphics = new laya.GraphicsSpine();
  const renderer = guardMobileLayerComposite(new laya.SpineSkeletonRenderer(false));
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

// Hair and ears of a second figure can cross the rim while its head stays
// off screen. Track the named head through the existing idle samples.
function foregroundHeads(skeleton) {
  const groups = new Map();
  for (const slot of skeleton.slots) {
    const ear = /^(.+[-_])(?:ear|erduo)(?:$|[_.\d-])/i.exec(slot.data.name);
    if (ear) groups.set(ear[1].toLowerCase(), { left: Infinity, right: -Infinity, phases: new Set() });
  }
  if (!groups.size) return;
  const owners = new Map();
  for (const slot of skeleton.slots) {
    const match = /^(.+[-_])(?:(tou|lian|head|face)$|(?:ear|erduo|fa|houfa|toufa|hair)(?:$|[_.\d-]))/i.exec(slot.data.name);
    const group = match && groups.get(match[1].toLowerCase());
    if (group) owners.set(slot, { group, head: Boolean(match[2]) });
  }
  return owners;
}

const idlePhases = [0, .2, .4, .6, .8];

// Sample the idle, never the active entrance/skill. Reuse these bounds across
// seat sizes. Rendering uses live Spine slots and does no pixel readback.
function idleParts(spine, layer, rotation, prefixes) {
  const skeleton = new spine.Skeleton(layer.actor.skeleton.data);
  const animation = skeleton.data.findAnimation(layer.idle);
  const parts = new Map();
  const owners = !prefixes && foregroundHeads(skeleton);
  for (const phase of idlePhases) {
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
      const owner = owners && owners.get(slot);
      if (owner?.head) {
        const cx = box.x + box.width / 2;
        owner.group.left = Math.min(owner.group.left, cx);
        owner.group.right = Math.max(owner.group.right, cx);
        owner.group.phases.add(phase);
      } else if (owner) part.owner = owner.group;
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
  // Keep framing identical. Only the out-of-card replay is filtered.
  for (const key of selected) {
    const owner = parts.get(key).owner;
    if (owner?.phases.size === idlePhases.length && ((owner.right - x) * scale < -width / 2 || (owner.left - x) * scale > width / 2)) {
      selected.delete(key);
    }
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
  const projections = new WeakMap();
  const tracks = companion ? layers.slice(0, 2) : [layers[1]];
  return {
    companion: Boolean(companion),
    plan(face, placement, width, height) {
      const plan = mobileEdgeParts(parts, face, placement, width, height);
      if (plan.selected.size) projections.set(plan.selected, edgeProjection(spine, rotation, placement, width, height));
      return plan;
    },
    render(context, selected) {
      if (!selected?.size) return;
      selected = projections.get(selected)(tracks, selected);
      if (companion) companion.render(context, selected);
      character.render(context, selected);
    },
    dispose() {
      if (companion) companion.dispose();
      character.dispose();
    },
  };
}
