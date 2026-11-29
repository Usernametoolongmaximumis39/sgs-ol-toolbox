import { attachmentFrame } from './spine-layout.js';

const idleSamples = [0, .125, .25, .375, .5, .625, .75, .875];
const framedIdleSamples = [0, .2, .4, .6, .8];
const faceName = /^(?:(?:[a-z\d]+[-_]){0,2})?(?:tou|lian|head|face)(?:[-_]?\d{1,2})?$/i;
const compactFaceName = /^[a-z]{2,12}\d{0,2}(?:tou|lian|head|face)$/i;
const secondaryHead = /(?:^|[-_])(?:long|ma|lang|hu|niao|she|chuan|dragon|horse|wolf|tiger|bird|snake|boat)(?:[-_]|tou|lian)/i;
const faceMargin = .08;
const clamp = (value, min, max) => Math.max(min, Math.min(value, max));

function withHeadwear(spine, skeleton, animation, rotation, face) {
  const { x, top, bottom, width } = face;
  let headTop = top;
  for (const phase of [0, .4, .8]) {
    skeleton.setToSetupPose();
    animation.apply(skeleton, -1, phase * animation.duration, false, null, 1, spine.MixBlend.setup, spine.MixDirection.mixIn);
    skeleton.updateWorldTransform();
    for (const slot of skeleton.slots) {
      if (/^(?:effect|fx|vx)[\/_-]/i.test(slot.data.name) || slot.getAttachment()?.worldVerticesLength > 1024) continue;
      const box = attachmentFrame(spine, slot, rotation);
      if (!box || box.y >= headTop || box.y < top - width * 1.35 || box.y + box.height < top - width * .32 ||
          box.width < width * .24 || box.width > width * 1.8 || box.height > (bottom - top) * 1.25 ||
          Math.abs(box.x + box.width / 2 - x) > width * .6) continue;
      headTop = box.y;
    }
  }
  if (headTop < top - width * .12) face.headTop = headTop;
  return face;
}

export function measureMobileSeatFace(spine, actor, rotation, slotName, authored, width, height) {
  const animation = actor.state.getCurrent(0)?.animation;
  if (!animation || (!slotName && !authored)) return;
  const skeleton = new spine.Skeleton(actor.skeleton.data);
  const eyeBones = new Set(slotName ? [] : skeleton.slots
    .filter(slot => /yanbai|yanzhu|eye/i.test(slot.data.name)).map(slot => slot.bone));
  const slots = slotName ? [skeleton.findSlot(slotName)].filter(Boolean) : skeleton.slots.filter(({ data, bone }) => {
    const name = data.name.split('/').at(-1);
    return !secondaryHead.test(name) && (faceName.test(name) || (compactFaceName.test(name) && eyeBones.has(bone)));
  });
  if (!slots.length || slots.length > 32) return;
  const measurements = slots.map(slot => ({
    slot, left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity, count: 0, totalWidth: 0,
  }));
  for (const time of slotName ? framedIdleSamples : idleSamples) {
    skeleton.setToSetupPose();
    animation.apply(skeleton, -1, time * animation.duration, false, null, 1, spine.MixBlend.setup, spine.MixDirection.mixIn);
    skeleton.updateWorldTransform();
    for (const measured of measurements) {
      const frame = attachmentFrame(spine, measured.slot, rotation);
      if (!frame) continue;
      measured.left = Math.min(measured.left, frame.x);
      measured.top = Math.min(measured.top, frame.y);
      measured.right = Math.max(measured.right, frame.x + frame.width);
      measured.bottom = Math.max(measured.bottom, frame.y + frame.height);
      measured.count++;
      measured.totalWidth += frame.width;
    }
  }
  const candidates = [];
  for (const { slot, left, top, right, bottom, count, totalWidth } of measurements) {
    if (!count) continue;
    const face = { left, top, right, bottom, x: (left + right) / 2, y: (top + bottom) / 2, width: totalWidth / count };
    if (slotName) return withHeadwear(spine, skeleton, animation, rotation, face);
    const dx = Math.abs(face.x - authored.x) * authored.scale / width;
    const dy = Math.abs(face.y - authored.y) * authored.scale / height;
    const relativeWidth = face.width * authored.scale / width;
    if (count < idleSamples.length * .75 || dx > .65 || dy > .65 || relativeWidth < .035 || relativeWidth > .65) continue;
    candidates.push({ face, name: slot.data.name, distance: Math.hypot(dx, dy) });
  }
  candidates.sort((a, b) => a.distance - b.distance);
  const best = candidates[0];
  // Overlapping pieces can be alternate attachments for the same head. If two
  // separate figures fit the authored camera equally well, keep it as the guide.
  if (best && !candidates.some(({ face, distance }) => distance < best.distance + .09 &&
      (Math.abs(face.x - best.face.x) * authored.scale > width * .14 ||
       Math.abs(face.y - best.face.y) * authored.scale > height * .14))) {
    const family = name => name.replace(/[-_]?\d+$/, '');
    const group = family(best.name);
    if (group !== best.name && candidates.filter(({ name }) => family(name) === group).length >= 4) {
      best.face.fragmented = true;
    }
    return withHeadwear(spine, skeleton, animation, rotation, best.face);
  }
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

export function mobileSeatCandidates(frame, width, height, preferred, face, authored, composition) {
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
  const targetY = composition === 'group' ? .35 : .37;
  const targetWidth = composition === 'group' ? .145 : composition === 'foreground' ? .32 : .23;
  function addPortrait(placement, keep) {
    const { x, y, scale } = placement;
    const projectedX = .5 + (faceX - x) * scale / width;
    const projectedY = .5 + (faceY - y) * scale / height;
    // A full backdrop alone cannot make a crop usable if it excludes its subject.
    if (projectedX < .16 || projectedX > .84 || projectedY < .13 || projectedY > .73) return;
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
    const crown = Math.max(0, (composition === 'foreground' ? -.05 : .018) - centerY + headroom);
    return Math.abs(centerX - targetX) * 1.1 + Math.abs(centerY - targetY) * .8 +
      Math.abs(ratio - targetWidth) + Math.max(0, ratio - .33) * 2 +
      clip * 5 + crown * 1.8 - keep;
  }
  const originalCenterX = .5 + (faceX - original.x) * original.scale / width;
  const originalCenterY = .5 + (faceY - original.y) * original.scale / height;
  const originalWidth = face.width * original.scale / referenceWidth;
  const ordinary = originalCenterX >= .41 && originalCenterX <= .55 && originalCenterY >= .29 &&
    originalCenterY <= .42 && Math.abs(originalWidth - targetWidth) <= .025;
  addPortrait(original, ordinary ? .11 : 0);
  addPortrait(covered);
  if (authored) addPortrait(authored);
  const zoomLimit = preferred.scale * (face.fragmented ? 1.55 : 3);
  for (const ratio of [.145, .17, .19, .21, .23, .25, .28, .30, .32, .34, .36, .38, .41, .44, .47]) {
    const scale = ratio * referenceWidth / face.width;
    if (scale < preferred.scale * .28 || scale > zoomLimit) continue;
    for (const focusY of [.245, .27, .30, .315, .33, .35, .37, .39, .42, .46]) {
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
