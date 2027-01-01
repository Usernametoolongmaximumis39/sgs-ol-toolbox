import { attachmentFrame } from './spine-layout.js';

const idleSamples = [0, .125, .25, .375, .5, .625, .75, .875];
const effectSlot = /^(?:effect|v?fx|v[xs])[/_-]/i;
const faceName = /^(?:(?:[a-z\d]+[-_]){0,2})?(?:tou|lian|head|face)(?:[-_]?\d{1,2})?$/i;
const compactFaceName = /^[a-z]{2,12}\d{0,2}(?:tou|lian|head|face)$/i;
const secondaryHead = /(?:^|[-_])(?:long|ma|lang|hu|niao|she|chuan|dragon|horse|wolf|tiger|bird|snake|boat)(?:[-_]|tou|lian)/i;
const faceMargin = .08;
const clamp = (value, min, max) => Math.max(min, Math.min(value, max));

// A native split or inset is a window onto the full card. Keep its zoom
// and move the window only when the sampled subject would cross an edge.
export function mobileClipOffset(start, size, fullSize, near, far) {
  if (size >= fullSize || !Number.isFinite(near + far)) return 0;
  const margin = Math.min(size * .04, Math.max(0, (size - far + near) / 2));
  if (near >= start + margin && far <= start + size - margin) return 0;
  return clamp((near + far - size) / 2, 0, fullSize - size) - start;
}

function withHeadwear(spine, skeleton, animation, rotation, face, head) {
  const { x, top, bottom, width } = face;
  // For a head travelling across the card the centre of its swept bounds
  // may belong to a weapon or its glow at a particular instant.
  const moving = face.named && face.right - face.left > width * 1.8;
  let headTop = top, trackedTop = top, transient = false;
  for (const phase of [0, .4, .8]) {
    skeleton.setToSetupPose();
    animation.apply(skeleton, -1, phase * animation.duration, false, null, 1, spine.MixBlend.setup, spine.MixDirection.mixIn);
    skeleton.updateWorldTransform();
    const current = moving && attachmentFrame(spine, head, rotation);
    const center = current ? current.x + current.width / 2 : x;
    for (const slot of skeleton.slots) {
      if (effectSlot.test(slot.data.name) || slot.getAttachment()?.worldVerticesLength > 1024) continue;
      const box = attachmentFrame(spine, slot, rotation);
      if (!box || box.y >= trackedTop || box.y < top - width * 1.35 || box.y + box.height < top - width * .32 ||
          box.width < width * .24 || box.width > width * 1.8 || box.height > (bottom - top) * 1.25 ||
          Math.abs(box.x + box.width / 2 - x) > width * .6) continue;
      // The narrow tip of a horn or plume can use the native overhang.
      const tip = /(?:jiao|horn|lingyu|feather)\d*$/i.test(slot.data.name) ? Math.min(width * .28, box.height * .25) : 0;
      if (box.y + tip < headTop) {
        headTop = box.y + tip;
        transient = current && slot.data.blendMode;
      }
      if (!current || (!slot.data.blendMode && Math.abs(box.x + box.width / 2 - center) <= current.width * .6)) {
        trackedTop = Math.min(trackedTop, box.y + tip);
      }
    }
  }
  if (transient && trackedTop < top - width * .12) {
    face.actionHeadTop = headTop;
    headTop = trackedTop;
    face.sweeping = true;
  }
  if (headTop < top - width * .12) face.headTop = headTop;
  return face;
}

// A mesh labelled as a face often includes the back of the head or a
// headpiece. Two small details on the face bone, each with a second layer
// at the same point, can give a more useful scale than its bounding box.
function eyePair(face, details) {
  const { cx, cy, width, height, slot } = face;
  const inside = details.filter(d => d.width <= width * .24 && d.height <= width * .22 &&
    Math.abs(d.cx - cx) <= width * .49 && Math.abs(d.cy - cy) <= height * .42);
  if (inside.length > 24) return;
  const matches = inside.filter(d => d.slot.bone === slot.bone && d.width >= width * .065 &&
    (face.named ? /yanbai|eye/i.test(d.slot.data.name) :
      inside.some(other => other !== d && Math.hypot(d.cx - other.cx, d.cy - other.cy) < width * .045)));
  for (const a of matches) for (const b of matches) {
    const dx = b.cx - a.cx, dy = b.cy - a.cy;
    if (dx < width * .19 || dx > width * .49 || Math.abs(dy) > dx * .72) continue;
    return [a.slot, b.slot];
  }
}

// Mobile offsets place the portrait's focal point left of and below the
// centre of its design viewport. Compare landmarks in that coordinate system,
// including for rigs whose author numbered every attachment.
export function measureMobileSeatFace(spine, skeletonData, animation, rotation, authored, width = 146, height = 172) {
  if (!animation) return;
  const skeleton = new spine.Skeleton(skeletonData);
  function pose(phase) {
    skeleton.setToSetupPose();
    animation.apply(skeleton, -1, phase * animation.duration, false, null, 1, spine.MixBlend.setup, spine.MixDirection.mixIn);
    skeleton.updateWorldTransform();
  }
  pose(0);
  const candidates = [], details = [];
  const eyeBones = new Set(skeleton.slots.filter(slot => /yanbai|yanzhu|eye/i.test(slot.data.name)).map(slot => slot.bone));
  for (const slot of skeleton.slots) {
    const name = slot.data.name.split('/').at(-1);
    if (effectSlot.test(slot.data.name) || secondaryHead.test(name)) continue;
    const named = faceName.test(name) || (compactFaceName.test(name) && eyeBones.has(slot.bone) && name === slot.bone.data.name);
    if (!named && !authored) continue;
    const box = attachmentFrame(spine, slot, rotation);
    if (!box) continue;
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    if (!slot.data.blendMode) details.push({ slot, cx, cy, width: box.width, height: box.height });
    let score = 0;
    if (authored) {
      const w = box.width * authored.scale / width, h = box.height * authored.scale / height;
      const dx = .5 + (cx - authored.x) * authored.scale / width - .30;
      const dy = .5 + (cy - authored.y) * authored.scale / height - .62;
      if (Math.abs(dx) > (named ? .6 : .22) || Math.abs(dy) > (named ? .6 : .21) ||
          w < (named ? .045 : .085) || w > .64 || h < (named ? .05 : .08) || h > .63) continue;
      score = Math.hypot(dx / .065, dy / .068) + Math.abs(Math.log(w / .16)) +
        Math.abs(Math.log(h / .175)) + .8 * Math.abs(Math.log(box.height / box.width / 1.3));
    }
    candidates.push({ slot, named, score: score - (named ? 2 : 0), cx, cy, width: box.width, height: box.height });
  }
  candidates.sort((a, b) => a.score - b.score);
  let best = candidates[0];
  if (!best || (!best.named && best.score > 3.8)) return;
  // Overlapping pieces often represent the same head. Widely separated,
  // equally plausible figures are better served by the authored focal point.
  if (candidates.some(c => c.score < best.score + .12 &&
      Math.hypot(c.cx - best.cx, c.cy - best.cy) > best.width * .85)) return;
  // An offset can favour an anonymous lock of hair over its own head.
  // Require a direct bone relationship and two eyes on that named head.
  const anchor = best;
  if (!best.named) {
    const parent = candidates.find(c => c.named && c.slot.bone === best.slot.bone.parent &&
      c.slot.data.name === c.slot.bone.data.name && eyePair(c, details));
    if (parent) best = parent;
  }
  const eyes = eyePair(best, details);
  const spans = [];
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity, count = 0, totalWidth = 0;
  for (const phase of idleSamples) {
    pose(phase);
    const box = attachmentFrame(spine, best.slot, rotation);
    if (!box) continue;
    left = Math.min(left, box.x); top = Math.min(top, box.y);
    right = Math.max(right, box.x + box.width); bottom = Math.max(bottom, box.y + box.height);
    totalWidth += box.width;
    count++;
    if (eyes) {
      const a = attachmentFrame(spine, eyes[0], rotation), b = attachmentFrame(spine, eyes[1], rotation);
      if (a && b) spans.push(Math.hypot(a.x - b.x + (a.width - b.width) / 2, a.y - b.y + (a.height - b.height) / 2));
    }
  }
  if (count < idleSamples.length * .75) return;
  const region = best.slot.getAttachment()?.region;
  const face = { left, right, top, bottom, x: (left + right) / 2, y: (top + bottom) / 2,
    width: totalWidth / count, named: best.named, slotIndex: best.slot.data.index };
  // A normal-sized authored portrait already has a reliable scale. Avoid
  // zooming it just because a turned head foreshortens the spacing.
  if (authored && face.width * authored.scale < width * .15 && (!face.named || right - left > face.width * 1.8) &&
      spans.length >= idleSamples.length * .75 && Math.max(...spans) <= Math.min(...spans) * 1.5) {
    const span = spans.reduce((sum, value) => sum + value, 0) / spans.length;
    if (span < face.width * (face.named ? .3 : 1 / 3)) face.eyeSpan = span;
  }
  if (region?.width && region.height) {
    // Bound zoom by the actual number of texels available for the face.
    face.texelWidth = Math.sqrt(region.width * region.height * face.width / (bottom - top));
    face.page = region.page.name;
    // Moving the camera to the verified parent must not demote the
    // original focal page. It can also carry unrelated attack frames.
    if (anchor !== best) face.anchorPage = anchor.slot.getAttachment()?.region?.page?.name;
  }
  return withHeadwear(spine, skeleton, animation, rotation, face, best.slot);
}

// A close-up suitable for idle can cut off the far end of an action. Keep
// the verified head and slot, but let the caller test a wider composition
// using the same motion envelope and the normal background coverage checks.
export function mobileActionFace(face) {
  if (!face?.eyeSpan && !face?.sweeping) return;
  const { eyeSpan, sweeping, actionHeadTop, ...action } = face;
  if (sweeping) action.headTop = actionHeadTop;
  return action;
}

function backgroundCenter(preferred, size, start, length, scale) {
  const half = size / (2 * scale);
  const low = start + half, high = start + length - half;
  return low <= high ? clamp(preferred, low, high) : start + length / 2;
}

function subjectCenter(focus, size, start, length, scale, faceStart, faceEnd) {
  const half = size / (2 * scale), safe = half * (1 - faceMargin * 2);
  const low = faceEnd - safe, high = faceStart + safe;
  if (low >= high) return (faceStart + faceEnd) / 2;
  const desired = clamp((faceStart + faceEnd) / 2 + (.5 - focus) * size / scale, low, high);
  // Let the backdrop move the camera a little without pushing the face away
  // from its focal point.
  const slack = size * .08 / scale;
  const sharedLow = Math.max(low, start + half, desired - slack);
  const sharedHigh = Math.min(high, start + length - half, desired + slack);
  return sharedLow <= sharedHigh ? clamp(desired, sharedLow, sharedHigh) : desired;
}

export function mobileSeatCandidates(frame, width, height, preferred, face, authored, companion, tallCrop = false) {
  const original = fitMobileSeat(frame, width, height, preferred, face, authored);
  const covered = fitMobileSeat(frame, width, height, preferred);
  const candidates = [], seen = new Map();
  function add(placement, score) {
    const { x, y, scale } = placement;
    const key = [x.toFixed(2), y.toFixed(2), scale.toFixed(4)].join('/');
    const existing = seen.get(key);
    if (existing) {
      existing.score = Math.min(existing.score, score);
      return;
    }
    const candidate = { x, y, scale, score };
    seen.set(key, candidate);
    candidates.push(candidate);
  }
  if (!face) {
    // Keep the official focal point when the rig has no reliable face. The
    // alpha check can still reject a crop that pushes the figure off the card.
    add(original, .08);
    const guide = authored ?? preferred;
    for (const zoom of [.82, .92, 1, 1.12, 1.28, 1.46, 1.65]) {
      const scale = guide.scale * zoom;
      const penalty = Math.abs(Math.log(zoom)) * .3;
      const placement = { ...guide, scale };
      add(placement, penalty);
      add(fitMobileSeat(frame, width, height, placement), .12 + penalty);
      for (const offset of [-.15, .15]) {
        add({ ...placement, x: placement.x + offset * width / scale }, .09 + penalty);
        add({ ...placement, y: placement.y + offset * height / scale }, .09 + penalty);
      }
    }
    add(covered, .23);
    return candidates.sort((a, b) => a.score - b.score);
  }

  const referenceWidth = Math.min(width, height * 146 / 172);
  const faceX = (face.left + face.right) / 2;
  const faceY = (face.top + face.bottom) / 2;
  const targetX = .47;
  const targetY = companion ? .35 : .37;
  const authoredSize = Math.max(face.width, (face.bottom - face.top) * .9) * (authored?.scale ?? 0) / referenceWidth;
  const headHeight = face.bottom - (face.headTop ?? face.top);
  const upperBodyRoom = .54 * 172 / 146 * face.width / headHeight;
  // At design size aim for about twelve pixels between visible eye centres.
  // Preserve the texture limit, the full motion envelope and companion shots.
  const eyeRatio = !companion && face.eyeSpan > 0 ? face.eyeSpan / face.width : 0;
  const detailWidth = eyeRatio ? .083 / eyeRatio : 0;
  const moving = face.sweeping || (eyeRatio && face.named);
  const targetWidth = companion ? .145 : clamp(Math.max(Math.min(authoredSize * 1.55, upperBodyRoom), detailWidth), .23, .32);
  const textureLimit = face.texelWidth ? face.texelWidth / face.width *
    (tallCrop ? Math.min(1, height / 172) : referenceWidth / 146) : Infinity;
  function addPortrait(placement, keep) {
    const { x, y, scale } = placement;
    const projectedX = .5 + (faceX - x) * scale / width;
    const projectedY = .5 + (faceY - y) * scale / height;
    // A full backdrop alone cannot make a crop usable if it excludes its subject.
    const halfX = (face.right - face.left) * scale / (2 * width);
    const halfY = (face.bottom - face.top) * scale / (2 * height);
    const ratio = face.width * scale / referenceWidth;
    if (scale > textureLimit || ratio < .135 || ratio > (tallCrop ? .50 : .38) || projectedX - halfX < .035 ||
        projectedX + halfX > .965 || projectedY - halfY < .025 || projectedY + halfY > .90 ||
        projectedY < .15 || projectedY > .54) return;
    add(placement, score(placement, keep));
  }
  function score(placement, keep = 0) {
    const { x, y, scale } = placement;
    const centerX = .5 + (faceX - x) * scale / width;
    const centerY = .5 + (faceY - y) * scale / height;
    const ratio = face.width * scale / referenceWidth;
    const halfX = (face.right - face.left) * scale / (2 * width);
    const halfY = (face.bottom - face.top) * scale / (2 * height);
    const headroom = face.headTop === undefined ? halfY + face.width * scale / height * .66 :
      (faceY - face.headTop) * scale / height;
    const clip = Math.max(0, .065 - centerX + halfX, centerX + halfX - .935,
      .045 - centerY + halfY, centerY + halfY - .92);
    // Leave a modest part of a tall crest for the existing overhang rather
    // than lowering the eyes as a side effect of enlarging a small subject.
    const crestRoom = eyeRatio && face.bottom - face.top < face.width * 2 ? .07 : 0;
    const crown = Math.max(0, .018 - centerY + headroom - crestRoom);
    return Math.abs(centerX - targetX) * 1.1 + Math.abs(centerY - targetY) * .8 +
      Math.abs(ratio - targetWidth) + Math.max(0, ratio - .33) * 2 +
      clip * 5 + crown * 1.8 + (eyeRatio ? Math.max(0, .08 - ratio * eyeRatio) * 4 : 0) +
      (moving && !companion ? Math.max(0, 2 * halfX - .60) * 3 : 0) - keep;
  }
  const originalCenterX = .5 + (faceX - original.x) * original.scale / width;
  const originalCenterY = .5 + (faceY - original.y) * original.scale / height;
  const originalWidth = face.width * original.scale / referenceWidth;
  const ordinary = originalCenterX >= .41 && originalCenterX <= .55 && originalCenterY >= .29 &&
    originalCenterY <= .42 && Math.abs(originalWidth - targetWidth) <= .025;
  addPortrait(original, ordinary ? .11 : 0);
  addPortrait(covered);
  if (authored) addPortrait(authored);
  const zoomLimit = Math.min(preferred.scale * 3, textureLimit);
  // A tall crop may require a larger fraction of its *width* to retain the
  // same face height as a normal card. Try this only after normal framing fails.
  const sizes = tallCrop ? [.36, .39, .41, .44, .47, .49] :
    [.145, .17, .19, .21, .23, .25, .28, .30, .32, .34, .36, .38];
  const rows = tallCrop ? [.19, .22, .25, .29, .33, .37, .41, .45] : [.245, .27, .30, .315, .33, .35, .37, .39, .42, .46];
  for (const ratio of sizes) {
    const scale = ratio * referenceWidth / face.width;
    if (scale < preferred.scale * .28 || scale > zoomLimit) continue;
    for (const focusY of rows) {
      for (const focusX of [.44, .46, .47, .49, .51]) {
        const placement = {
          x: faceX + (.5 - focusX) * width / scale,
          y: faceY + (.5 - focusY) * height / scale,
          scale,
        };
        addPortrait(placement);
      }
    }
  }
  return candidates.sort((a, b) => a.score - b.score);
}

export function fitMobileSeat(frame, width, height, preferred, face, authored) {
  const { scale } = preferred;
  const x = backgroundCenter(preferred.x, width, frame.x, frame.width, scale);
  const y = backgroundCenter(preferred.y, height, frame.y, frame.height, scale);
  if (face) {
    // Small margins in the existing shot are sufficient to keep it. A new
    // composition reserves more room for movement over the idle loop.
    const safeX = width * .46 / scale, safeY = height * .46 / scale;
    const referenceWidth = height * 146 / 172;
    const targetWidth = Math.min(width, referenceWidth);
    const faceOffsetX = ((face.left + face.right) / 2 - x) * scale;
    const faceCenterY = ((face.top + face.bottom) / 2 - y) * scale + height / 2;
    const smallAndMisplaced = face.width * scale < referenceWidth * .18 &&
      (faceCenterY > height * .54 || (faceCenterY > height * .41 && Math.abs(faceOffsetX) > width * .19));
    if (!smallAndMisplaced && face.left >= x - safeX && face.right <= x + safeX &&
        face.top >= y - safeY && face.bottom <= y + safeY) {
      return { x, y, scale };
    }
    const targetFaceWidth = targetWidth * (smallAndMisplaced ? .21 : .19);
    const zoomBase = smallAndMisplaced ? Math.max(scale, authored?.scale ?? 0) : authored?.scale ?? scale;
    const fittedScale = Math.min(Math.max(scale, targetFaceWidth / face.width), zoomBase * 1.35,
      width * (1 - faceMargin * 2) / (face.right - face.left),
      height * (1 - faceMargin * 2) / (face.bottom - face.top));
    return {
      x: subjectCenter(.47, width, frame.x, frame.width, fittedScale, face.left, face.right),
      y: subjectCenter(.38, height, frame.y, frame.height, fittedScale, face.top, face.bottom),
      scale: fittedScale, verifyCoverage: true,
    };
  }
  // Without a reliable subject anchor, a large pan risks losing the figure
  // altogether. Use the authored camera when forcing a full backdrop does that.
  if (authored && (Math.abs(x - authored.x) * scale > width * .36 || Math.abs(y - authored.y) * scale > height * .36)) {
    return { ...authored, verifyCoverage: true };
  }
  return { x, y, scale };
}
