import { rotatedFrame } from './spine-layout.js';
import { fitsSubject, frameError, matchFrame, referencePixels } from './art-registration.js';
import { animationBounds } from './yjcm-motion.js';

const sampleEdge = 256;
const minimumCoverage = .975;
const maximumColorError = 39;
const loopPhases = [0, .23, .48, .74];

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
  function validate(frame, rotation) {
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
  return (x, y, width, height) => {
    const cover = Math.max(width / frame.width, height / frame.height);
    // A narrow or very wide viewport would cut into the subject area of the
    // matched composition. Retain the still rather than zooming in that far.
    if (strictViewport && (width < frame.width * cover * .72 || height < frame.height * cover * .72)) return false;
    // The reduced readback can filter a thin seam at the edge of a texture.
    const scale = cover * 1.02;
    actor.rotation = rotation;
    actor.scale(scale, scale);
    actor.pos(x + (width - frame.width * scale) / 2 - frame.x * scale,
      y + (height - frame.height * scale) / 2 - frame.y * scale);
    return true;
  };
}
