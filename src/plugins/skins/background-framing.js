import { rotatedFrame } from './spine-layout.js';
import { fitsSubject, frameError, matchFrame, referencePixels } from './art-registration.js';
import { animationBounds } from './yjcm-motion.js';

const sampleEdge = 256;
const minimumCoverage = .975;
const maximumColorError = 39;
const loopPhases = [0, .23, .48, .74];
const verificationPhases = [...loopPhases, .12, .36, .61, .86];

function seekLoop(layers) {
  const controls = layers.map(layer => {
    const track = layer.state?.getCurrent(0);
    if (track && typeof layer._update === 'function' && layer.timeKeeper) {
      const duration = track.animation.duration;
      return { duration, seek(time) {
        const limit = layer.timeKeeper.maxDelta;
        try {
          layer.timeKeeper.maxDelta = 0;
          track.trackTime = duration > 0 ? time % duration : 0;
          layer._forceFrame = true;
          layer._update();
        } finally { layer.timeKeeper.maxDelta = limit; }
      } };
    }
    if (layer.total > 1 && layer.player?.cacheFrameRate > 0) {
      const rate = layer.player.cacheFrameRate;
      return { duration: layer.total / rate, seek(time) { layer.index = Math.floor(time * rate) % layer.total; } };
    }
    if (layer.total === 1) return { duration: 0, seek() {} };
  });
  if (controls.some(control => !control)) return;
  const duration = Math.max(...controls.map(control => control.duration));
  return phase => { for (const control of controls) control.seek(phase * duration); };
}

function sceneBounds(layers, spine, rotation) {
  const boxes = layers.map(layer => animationBounds(layer, spine)).filter(Boolean).map(frame => rotatedFrame(frame, rotation));
  if (!boxes.length) return;
  const x = Math.min(...boxes.map(box => box.x)), y = Math.min(...boxes.map(box => box.y));
  return { x, y, width: Math.max(...boxes.map(box => box.x + box.width)) - x,
    height: Math.max(...boxes.map(box => box.y + box.height)) - y };
}

function capture(root, actor, frame, rotation, edge) {
  const { x, y, width, height } = frame;
  const scale = edge / Math.max(width, height);
  const w = Math.ceil(width * scale), h = Math.ceil(height * scale);
  let sample;
  try {
    actor.rotation = rotation;
    actor.scale(scale, scale);
    actor.pos(-x * scale, -y * scale);
    sample = root.drawToCanvas(w, h, 0, 0);
    return { pixels: sample.source.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h), scale };
  } finally { sample?.destroy(); }
}

function hasPaintedEdges({ data, width, height }) {
  const opaque = (x, y) => data[(y * width + x) * 4 + 3] >= 224;
  function edge(length, test) {
    let solid = 0;
    for (let i = 2; i < length - 2; i++) if (test(i)) solid++;
    return solid >= (length - 4) * .92;
  }
  return edge(width, x => opaque(x, 1)) && edge(width, x => opaque(x, height - 2)) &&
    edge(height, y => opaque(1, y)) && edge(height, y => opaque(width - 2, y));
}

// A moving highlight can cover a significant fraction of the point samples.
// Compare area averages as a second opinion, retaining spatial information.
function composition({ data, width, height, pixels }) {
  const columns = 18, rows = 9, count = columns * rows;
  const values = new Float32Array(count * 3), areas = new Uint16Array(count);
  const mean = [0, 0, 0];
  function add(u, v, index) {
    const cell = Math.floor(v * rows) * columns + Math.floor(u * columns);
    areas[cell]++;
    for (let c = 0; c < 3; c++) values[cell * 3 + c] += data[index + c];
  }
  if (pixels) {
    for (const { u, v, i } of pixels) add(u, v, i);
  } else {
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      add((x + .5) / width, (y + .5) / height, (y * width + x) * 4);
    }
  }
  for (let cell = 0; cell < count; cell++) {
    if (!areas[cell]) return;
    for (let c = 0; c < 3; c++) {
      values[cell * 3 + c] /= areas[cell];
      mean[c] += values[cell * 3 + c] / count;
    }
  }
  return { values, mean };
}

function compareComposition(original, sample) {
  let error = 0, xx = 0, yy = 0, xy = 0;
  for (let i = 0; i < original.values.length; i++) {
    const x = original.values[i] - original.mean[i % 3];
    const y = sample.values[i] - sample.mean[i % 3];
    error += Math.abs(original.values[i] - sample.values[i]);
    xx += x * x;
    yy += y * y;
    xy += x * y;
  }
  return { error: error / original.values.length, similarity: xy / Math.sqrt(xx * yy) };
}

function mobileBackupFrame(candidates, reference, sample) {
  if (!candidates.length) return;
  const original = composition(reference);
  if (!original) return;
  // Insist on a subject in the upper part of the painting, consistent colour
  // structure throughout the loop and a covered frame even between key poses.
  for (const candidate of candidates) {
    let total = 0, valid = true;
    for (const phase of verificationPhases) {
      const pixels = sample(candidate, phase);
      if (!hasPaintedEdges(pixels)) { valid = false; break; }
      let gaps = 0;
      for (let i = 3; i < pixels.data.length; i += 4) if (pixels.data[i] < 224) gaps++;
      if (gaps > pixels.width * pixels.height * .001) { valid = false; break; }
      const { error, similarity } = compareComposition(original, composition(pixels));
      if (!(similarity >= .55 && error <= maximumColorError)) { valid = false; break; }
      total += error;
    }
    if (valid && total <= verificationPhases.length * reference.errorLimit) return { ...candidate, recovered: true };
  }
}

// Some stills show only one person from the animated group, or omit an
// entire moving foreground. In those cases RGB registration is unreliable.
// Intersect the painted areas over the loop instead. Use integral counts to
// reject a whole window in constant time, including holes in its interior.
export function paintedWindow(mask, width, height, focus, maxWidth) {
  const stride = width + 1, sum = new Uint32Array(stride * (height + 1));
  for (let y = 0; y < height; y++) {
    let count = 0;
    for (let x = 0; x < width; x++) {
      if (mask[y * width + x]) count++;
      sum[(y + 1) * stride + x + 1] = sum[y * stride + x + 1] + count;
    }
  }
  const cx = focus.x + focus.width / 2, cy = focus.y + focus.height / 2;
  // Prefer the widest usable view, then a small shift towards the actor.
  // Keep a lower subject in place when standing companions share the scene.
  const aimY = cy > height / 2 ? .6 : .24;
  for (let w = Math.floor(maxWidth); w >= maxWidth * .48; w -= 3) {
    const h = Math.round(w * 9 / 16);
    if (focus.width > w * .35 || focus.height > h * .58) break;
    let best, least = Infinity;
    const right = Math.min(width - w, Math.floor(cx - w * .12));
    const bottom = Math.min(height - h, Math.floor(cy - Math.max(h * .095, focus.height * .25)));
    for (let y = Math.max(0, Math.ceil(cy - h * .67)); y <= bottom; y++) {
      const dy = ((cy - y) / h - aimY) ** 2 + ((y + h / 2 - height / 2) / h) ** 2;
      for (let x = Math.max(0, Math.ceil(cx - w * .88)); x <= right; x++) {
        const i = y * stride + x, j = i + h * stride;
        if (sum[j + w] - sum[j] - sum[i + w] + sum[i]) continue;
        const score = dy + ((cx - x) / w - .5) ** 2 + ((x + w / 2 - width / 2) / w) ** 2;
        if (score < least) {
          least = score;
          best = { x, y, width: w, height: h };
        }
      }
    }
    if (best) return best;
  }
}

// A few antialiased pixels can make an otherwise safe camera crop the
// forehead. Never treat empty areas or broadly translucent paint as an edge.
export function hasOnlySoftEdges({ data }) {
  let loss = 0;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 128) return false;
    loss += 255 - data[i];
  }
  return data.length > 0 && loss <= .001 * 255 * data.length / 4;
}

function mobilePaintedFrame(motion, reference, layers, sample) {
  const { preferredFrame, subject, rotation, designFocus } = motion;
  if (!preferredFrame || layers.length !== 2 || !(subject || designFocus)) return;
  const box = rotatedFrame(subject ?? designFocus, -rotation);
  const scene = { x: -1152, y: -648, width: 2304, height: 1296 };
  const width = 288, height = 162, mask = new Uint8Array(width * height), holes = new Uint8Array(mask.length);
  for (const phase of verificationPhases) {
    const { data } = sample(scene, phase, width);
    for (let i = 0; i < mask.length; i++) {
      if (data[i * 4 + 3] < 224) mask[i] = 1;
      if (data[i * 4 + 3] < 128) holes[i] = 1;
    }
  }
  const focus = {
    x: (box.x - scene.x) / 8, y: (box.y - scene.y) / 8,
    width: box.width / 8, height: box.height / 8,
  };
  const maxWidth = preferredFrame.height * Math.min(reference.aspect, 16 / 9);
  const view = paintedWindow(mask, width, height, focus, maxWidth / 8);
  if (!view) return;
  const toFrame = v => ({ x: scene.x + v.x * 8, y: scene.y + v.y * 8, width: v.width * 8, height: v.height * 8 });
  let frame = toFrame(view), backing = false;
  const center = focus.y + focus.height / 2;
  if (center < view.y + .13 * view.height && motion.setBacking) {
    const plate = paintedWindow(holes, width, height, focus, maxWidth / 8);
    if (plate && center >= plate.y + .13 * plate.height) {
      const candidate = toFrame(plate);
      if (verificationPhases.every(phase => hasOnlySoftEdges(sample(candidate, phase, 256)))) {
        frame = candidate;
        backing = true;
      }
    }
  }
  // A fully opaque landscape can pass even if its character is missing.
  // Require an independently painted foreground in the expected position.
  const background = layers[0], visible = background.visible;
  try {
    background.visible = false;
    for (const phase of loopPhases) {
      const { data, width: w, height: h } = sample(frame, phase, 128);
      const x = (box.x + box.width / 2 - frame.x) * w / frame.width;
      const y = (box.y + box.height / 2 - frame.y) * h / frame.height;
      let total = 0, near = 0;
      for (let i = 0; i < w * h; i++) {
        if (data[4 * i + 3] < 160) continue;
        total++;
        if (Math.abs(i % w - x) < w * .13 && Math.abs(Math.floor(i / w) - y) < h * .17) near++;
      }
      if (total < w * h * .025 || near < w * h * .006) return;
    }
  } finally { background.visible = visible; }
  if (backing) {
    // Use the authored background alone behind soft edges. Check the final
    // composite at every phase before allowing it to replace the still.
    const character = layers[1], shown = character.visible;
    try {
      character.visible = false;
      if (!motion.setBacking(sample(frame, 0, 320), frame)) return;
    } finally { character.visible = shown; }
    for (const phase of verificationPhases) {
      const pixels = sample(frame, phase, 256);
      if (!hasPaintedEdges(pixels)) return;
      for (let i = 3; i < pixels.data.length; i += 4) if (pixels.data[i] < 224) return;
    }
  }
  return { frame, rotation: 0, recovered: true };
}

// In an oversized match a second, opaque plate may be visible just under
// the ground. Look for a sudden row discontinuity on both sides, not texture
// detail, before using a slightly smaller part of the same verified frame.
function hasGroundSeam({ data, width, height }) {
  const rows = [];
  for (let y = height - 6; y < height; y++) {
    let left = 0, right = 0;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4, j = i - 4 * width;
      const delta = Math.abs(data[i] - data[j]) + Math.abs(data[i + 1] - data[j + 1]) + Math.abs(data[i + 2] - data[j + 2]);
      if (delta > 96) {
        if (x < width / 2) left++;
        else right++;
      }
    }
    rows.push(Math.min(left, right));
  }
  return rows.some((v, i) => i >= 2 && v > width * .11 && v > 3 * Math.max(rows[i - 1], rows[i - 2]));
}

export function frameSkinBackground(win, motion, image, strictViewport = true) {
  if (!(image.naturalWidth > image.naturalHeight)) return;
  const reference = referencePixels(win.document, image);
  if (!reference) return;
  const actor = motion.actor;
  const layers = Array.from({ length: actor.numChildren }, (_, index) => actor.getChildAt(index));
  const seek = layers.length && seekLoop(layers);
  if (!seek) return;
  const laya = win.Laya ?? win.laya, root = new laya.Sprite();
  root.addChild(actor);
  let camera;
  const fallback = [];
  function remember(frame, rotation) {
    if (!motion.preferredFrame || !motion.subject) return;
    const subject = rotatedFrame(motion.subject, rotation - motion.rotation);
    if (!fitsSubject(frame, subject) || subject.y + subject.height / 2 > frame.y + frame.height * .45) return;
    fallback.push({ frame, rotation });
  }
  function validate(frame, rotation) {
    remember(frame, rotation);
    let best = Infinity;
    for (const phase of loopPhases) {
      seek(phase);
      const { pixels } = capture(root, actor, frame, rotation, 144);
      const { error, coverage } = frameError(pixels, reference, { x: 0, y: 0, width: pixels.width, height: pixels.height });
      if (coverage < minimumCoverage || !hasPaintedEdges(pixels)) return;
      best = Math.min(best, error);
    }
    if (best <= reference.errorLimit && (!camera || best < camera.error)) camera = { frame, rotation, error: best };
  }
  try {
    motion.setPlaying(false);
    if (motion.authoredFrame) validate(motion.authoredFrame, 0);
    const preferred = motion.preferredFrame;
    // The centered mobile wide design is only a seed. The still and several
    // rendered poses have to confirm it, just like a frame found by searching.
    if (!camera && preferred && Math.abs(preferred.width / preferred.height - reference.aspect) < .03) {
      validate(preferred, 0);
    }
    if (!camera || (!motion.authoredFrame && camera.error > 31)) {
      for (const rotation of new Set([0, motion.rotation || 0])) {
        seek(0);
        const bounds = sceneBounds(layers, win.spine, rotation);
        if (!bounds) continue;
        const { pixels, scale } = capture(root, actor, bounds, rotation, sampleEdge);
        const subject = motion.subject && rotatedFrame(motion.subject, rotation - motion.rotation);
        const match = matchFrame(pixels, reference, subject && {
          x: (subject.x - bounds.x) * scale, y: (subject.y - bounds.y) * scale,
          width: subject.width * scale, height: subject.height * scale,
        }, (preferred?.width ?? 0) * scale * .58);
        if (!match || match.error > maximumColorError) continue;
        const frame = { x: bounds.x + match.x / scale, y: bounds.y + match.y / scale,
          width: match.width / scale, height: match.height / scale };
        validate(frame, rotation);
        if (!camera || camera.rotation !== rotation) {
          // A rig may slightly uncover the edge as it moves. Test a modest
          // inset against the still before giving up the full-screen shot.
          const inset = { x: frame.x + frame.width * .03, y: frame.y + frame.height * .03,
            width: frame.width * .94, height: frame.height * .94 };
          if (fitsSubject(inset, subject)) validate(inset, rotation);
        }
      }
    }
    if (!camera && preferred && motion.subject) {
      const width = Math.min(preferred.width, preferred.height * reference.aspect);
      const height = width / reference.aspect;
      const sameAspect = Math.abs(preferred.width / preferred.height - reference.aspect) < .03;
      if (!sameAspect) remember({ x: -width / 2, y: -height / 2, width, height }, 0);
      // The painted lower boundary sometimes moves inside the design frame.
      // Test a small inset, then move its lower edge up by another 2.5%.
      const inset = { x: -width * .48, y: -height * .48, width: width * .96, height: height * .96 };
      remember(inset, 0);
      remember({ ...inset, y: inset.y - height * .025 }, 0);
      camera = mobileBackupFrame(fallback, reference, ({ frame, rotation }, phase) => {
        seek(phase);
        return capture(root, actor, frame, rotation, 180).pixels;
      });
    }
    if (!camera && preferred) {
      camera = mobilePaintedFrame(motion, reference, layers, (frame, phase, edge) => {
        seek(phase);
        return capture(root, actor, frame, 0, edge).pixels;
      });
    }
    if (preferred && camera?.frame.height > preferred.height * 1.02 && motion.subject) {
      const { frame, rotation } = camera;
      const inset = { x: frame.x + frame.width * .022, y: frame.y + frame.height * .022,
        width: frame.width * .956, height: frame.height * .956 };
      if (fitsSubject(inset, rotatedFrame(motion.subject, rotation - motion.rotation))) {
        seek(0);
        const h = frame.height / 1.02, w = h * 16 / 9;
        const view = { x: frame.x + (frame.width - w) / 2, y: frame.y + (frame.height - h) / 2, width: w, height: h };
        if (hasGroundSeam(capture(root, actor, view, rotation, 256).pixels)) camera.frame = inset;
      }
    }
  } finally {
    try { seek(0); } finally {
      actor.removeSelf();
      actor.scale(1, 1);
      actor.pos(0, 0);
      actor.rotation = 0;
      root.destroy(true);
    }
  }
  if (!camera) return;
  const { frame, rotation } = camera;
  const subject = motion.preferredFrame && motion.subject && rotatedFrame(motion.subject, rotation - motion.rotation);
  return (x, y, width, height) => {
    const cover = Math.max(width / frame.width, height / frame.height);
    // A narrow or very wide viewport would cut into the subject area of the
    // matched composition. Retain the still rather than zooming in that far.
    if (strictViewport && (width < frame.width * cover * .72 || height < frame.height * cover * .72)) return false;
    // The reduced readback can filter a thin seam at the edge of a texture.
    const scale = cover * 1.02;
    // Filling a wide screen from a taller illustration crops equal amounts
    // above and below. Move that crop only inside the already verified image,
    // retaining the safety margin at the top and the original zoom.
    const spare = (frame.height * cover - height) / 2;
    let down = 0, across = 0;
    if (subject && spare >= height * .04) {
      const top = (height - frame.height * scale) / 2 + (subject.y - frame.y) * scale;
      if (top < height * .025 && top + subject.height * scale > 0) {
        down = Math.min(spare, height * .09, height * .05 - top);
      }
    }
    // A side character in a group illustration can be the selected hero.
    // For recovered frames, use the verified horizontal overscan to keep
    // the measured head at least a tenth of the screen from either edge.
    if (camera.recovered && subject) {
      const extra = Math.max(0, (frame.width * cover - width) / 2);
      const left = (width - frame.width * scale) / 2 + (subject.x - frame.x) * scale;
      const right = width - left - subject.width * scale;
      across = Math.min(extra, Math.max(0, width * .1 - left)) - Math.min(extra, Math.max(0, width * .1 - right));
    }
    actor.rotation = rotation;
    actor.scale(scale, scale);
    actor.pos(x + (width - frame.width * scale) / 2 - frame.x * scale + across,
      y + (height - frame.height * scale) / 2 - frame.y * scale + down);
    return true;
  };
}
