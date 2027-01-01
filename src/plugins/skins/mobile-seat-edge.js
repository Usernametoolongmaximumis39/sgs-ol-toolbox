// The first drawable plate and a whole-stage clip can end inside a rotated
// seat. Measure their true top edge, not the rotated bounding rectangle.
function topEdge(quad, camera, width, height, rotation) {
  const cos = Math.cos(rotation * Math.PI / 180) * camera.scale;
  const sin = Math.sin(rotation * Math.PI / 180) * camera.scale;
  const points = [];
  for (let i = 0; i < 8; i += 2) {
    const x = quad[i], y = quad[i + 1];
    points.push([width / 2 - camera.x * camera.scale + x * cos + y * sin,
      height / 2 - camera.y * camera.scale + x * sin - y * cos]);
  }
  const [[x, y], [r, s], [u, v], [l, b]] = points;
  if (!(x < 0 && r > width && u > width && l < 0)) return;
  const slope = (s - y) / (r - x);
  const left = y - slope * x, right = left + slope * width;
  const depth = b - y - slope * (l - x);
  if (!(Math.abs(slope) <= .65 && Math.min(left, right) + depth > height &&
    Math.abs(v - s - slope * (u - r) - depth) < 1)) return;
  return { left, right, depth };
}

// Only axis-aligned source rectangles have an unambiguous pair of upper
// vertices. Preserve the bottom corners, UVs and all native clip slots.
function edgeLayer(spine, layer, clip) {
  const { actor } = layer, slot = actor.skeleton?.slots?.[0], source = slot?.getAttachment?.();
  if (!source || slot !== actor.skeleton.drawOrder[0] || slot.data.blendMode) return;
  if (clip) {
    if (!spine.ClippingAttachment || !(source instanceof spine.ClippingAttachment) ||
      source.bones || source.endSlot !== slot.data || !/^all$/i.test(slot.data.name)) return;
  } else if (!(source instanceof spine.RegionAttachment) || !/^(?:bj|beijing|background|bg)$/i.test(slot.data.name)) return;
  const key = clip ? 'vertices' : 'offset', points = source[key];
  if (points?.length !== 8) return;
  const top = Math.max(points[1], points[3], points[5], points[7]);
  const bottom = Math.min(points[1], points[3], points[5], points[7]);
  const order = Array.from([0, 2, 4, 6]).sort((a, b) => points[b+1] - points[a+1] ||
    (points[a+1] === top ? 1 : -1) * (points[a] - points[b]));
  const [a, b, c, d] = order;
  if (!(top > bottom && points[b+1] === top && points[c+1] === bottom &&
    points[a] === points[d] && points[b] === points[c])) return;
  const skeleton = new spine.Skeleton(actor.skeleton.data), idle = skeleton.data.findAnimation(layer.idle);
  function quad(animation) {
    if (!animation) return;
    skeleton.setToSetupPose();
    animation.apply(skeleton, -1, animation.duration / 2, false, null, 1, spine.MixBlend.setup, spine.MixDirection.mixIn);
    skeleton.updateWorldTransform();
    const first = skeleton.drawOrder[0], xy = new Float32Array(8);
    if (first.getAttachment() !== source || first.deform?.length || first.color.a < .99) return;
    if (clip) source.computeWorldVertices(first, 0, 8, xy, 0, 2);
    else source.computeWorldVertices(first.bone, xy, 0, 2);
    return order.flatMap(i => [xy[i], xy[i + 1]]);
  }
  const base = quad(idle);
  if (!base) return;
  const special = !clip && skeleton.data.animations.find(animation => /^teshu$/i.test(animation.name));
  const action = special && quad(special);
  let previous = 0;
  const get = slot.getAttachment;
  return (camera, width, height, rotation, face) => {
    const edge = camera && topEdge(base, camera, width, height, rotation);
    let fraction = 0;
    if (edge) {
      const near = Math.min(edge.left, edge.right), far = Math.max(edge.left, edge.right);
      if (clip) {
        const y = height / 2 - camera.y * camera.scale;
        // Require proof that this outer mask actually crosses the crest and
        // still leaves the complete face and sides inside its original bounds.
        if (near > 0 && far < height * .25 && near > y + face.headTop * camera.scale &&
          far < y + face.top * camera.scale) fraction = (far + 1) / edge.depth;
      } else if (camera.cover && near > height * .012 && far < height * .04) {
        fraction = (far + height * .02) / edge.depth;
      } else if (camera.cover && action && far > -height * .04 && far < height * .03) {
        const moving = topEdge(action, camera, width, height, rotation);
        const gap = moving && Math.max(moving.left, moving.right);
        if (gap > height * .035 && gap < height * .12) fraction = (gap + height * .045) / moving.depth;
      }
    }
    if (fraction > (clip ? .25 : .07)) fraction = 0;
    if (fraction === previous) return;
    const last = slot.getAttachment;
    // Isolate the live slot from the archive, offstage samples, and attacks
    // that share the template. Recompute from the original on every resize.
    if (fraction) {
      const copy = Object.create(source), values = points.slice();
      values[a+1] = values[b+1] = top + (top - bottom) * fraction;
      copy[key] = values;
      slot.getAttachment = function () {
        const original = get.call(this);
        return original === source ? copy : original;
      };
    } else slot.getAttachment = get;
    const renderer = actor.skeletonRenderer;
    // A vertex replay can skip both state.apply and the world transform.
    // Re-sample only a pure cached pose. Don't update the track, mix or
    // dispatch its events again when a seat changes size.
    const track = renderer?._lastReplayEntry && actor.state?.getCurrent?.(actor.trackIndex ?? 0);
    renderer?.disableVertexCacheSharing?.();
    renderer?.invalidateVertexCache?.();
    // play() already submitted this pose. A paused armature won't issue a
    // new draw after a fit. Rebuild just its graphics without ticking Spine.
    if (renderer?.draw && actor.graphics?.clear && layer.textures) {
      const redraw = () => {
        actor.graphics.clear();
        renderer.draw(actor.skeleton, -1, -1, actor, layer.textures, undefined, undefined, actor._cullRect);
      };
      try {
        if (track?.animation && !track.mixingFrom && !track.reverse && track.getAnimationTime) {
          const time = track.getAnimationTime();
          track.animation.apply(actor.skeleton, time, time, false, null, 1,
            spine.MixBlend.setup, spine.MixDirection.mixIn);
          actor.skeleton.updateWorldTransform();
        }
        redraw();
      } catch {
        // Recover the last drawable attachment and allow a later fit to retry.
        slot.getAttachment = last;
        renderer.invalidateVertexCache?.();
        redraw();
        return;
      }
    }
    previous = fraction;
  };
}

export function createMobileSeatEdge(spine, layers, rotation, face) {
  const plate = edgeLayer(spine, layers[0], false);
  const mask = rotation && face?.headTop !== undefined ? edgeLayer(spine, layers[1], true) : undefined;
  return (camera, width, height) => {
    plate?.(camera, width, height, rotation, face);
    mask?.(camera, width, height, rotation, face);
  };
}
