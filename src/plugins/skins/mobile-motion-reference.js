import { matchFrame, referencePixels } from './art-registration.js';
import { attachmentFrame } from './spine-layout.js';
import { nativeMobilePortraitFocus } from './mobile-portrait-layout.js';

const catalogues = new WeakMap();
const iconPart = .72;

function rememberReference(document, entry, key, image, box) {
  if (!entry.download || !key) return;
  let recent = catalogues.get(entry.download);
  if (!recent) catalogues.set(entry.download, recent = new Map());
  if (recent.has(key)) return recent.get(key);
  const inset = (1 - iconPart) / 2;
  const reference = referencePixels(document, image, {
    x: box.x + box.width * inset, y: box.y + box.height * inset,
    width: box.width * iconPart, height: box.height * iconPart,
  });
  if (!reference || reference.errorLimit < 8) return;
  recent.set(key, reference);
  if (recent.size > 3) recent.delete(recent.keys().next().value);
  return reference;
}

export function rememberMobileHead(document, entry, image) {
  const width = image.naturalWidth, height = image.naturalHeight;
  if (!(width > 0 && height > 0 && Math.abs(width / height - 1) < .15)) return;
  return rememberReference(document, entry, entry.head, image, { x: 0, y: 0, width, height });
}

export function rememberMobilePortraitHead(document, entry, image) {
  const width = image.naturalWidth, height = image.naturalHeight;
  if (!entry.nativePortrait || !width || !height) return;
  const guide = nativeMobilePortraitFocus;
  return rememberReference(document, entry, entry.portrait, image, {
    x: width * (guide.x - guide.width / 2), y: height * (guide.y - guide.height / 2),
    width: width * guide.width, height: height * guide.height,
  });
}

export async function mobileHeadReference(win, entry, signal) {
  async function read(key, capture) {
    const cached = catalogues.get(entry.download)?.get(key);
    if (cached) return cached;
    const bytes = await entry.download(key, { signal, limit: 2 * 1024 * 1024 });
    if (signal.aborted) return;
    const url = win.URL.createObjectURL(new win.Blob([bytes]));
    try {
      const image = new win.Image();
      image.src = url;
      await image.decode();
      if (!signal.aborted) return capture(win.document, entry, image);
    } finally { win.URL.revokeObjectURL(url); }
  }
  if (!signal.aborted && entry.head?.startsWith('ui/icon/')) {
    const icon = await read(entry.head, rememberMobileHead).catch(() => undefined);
    if (icon) return icon;
  }
  if (!signal.aborted && entry.nativePortrait && entry.portrait?.startsWith('ui/face/')) {
    return read(entry.portrait, rememberMobilePortraitHead);
  }
}

function upperBodyDetail(parts, x, y, width) {
  if (parts.length > 512) return {};
  const candidates = [];
  for (const part of parts) {
    const aspect = part.height / part.width;
    if (part.width < .05 * width || part.width > .21 * width || aspect < .88 || aspect > 1.92 ||
        part.y < y - .22 * width || part.y > y + .13 * width) continue;
    // Facial features are usually drawn over their base, often on a child bone.
    let features = 0, related = 0;
    for (const next of parts) {
      if (next.index <= part.index || next.width < part.width * .03 || next.width > part.width * .65 ||
          next.height > part.height * .5 || Math.abs(next.x - part.x) > part.width * .5 ||
          next.y < part.y - part.height * .4 || next.y > part.y + part.height * .46) continue;
      features++;
      let bone = next.bone;
      for (let depth = 0; bone && depth < 4; depth++, bone = bone.parent) {
        if (bone === part.bone) { related++; break; }
      }
    }
    if (!features) continue;
    const distance = (Math.abs(part.x - x) * 1.2 + Math.abs(part.y - y) * 4.5) / width;
    const score = 2 * Math.log2(1 + features) + .7 * Math.log2(1 + related) - distance -
      2.2 * Math.abs(Math.log(aspect / 1.35)) - 2.8 * Math.abs(Math.log(part.width / (width * .105)));
    if (score >= 1.5) candidates.push({ part, score });
  }
  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];
  if (!best) return {};
  const part = best.part;
  const ambiguous = candidates.some(other => best.score - other.score < .25 &&
    Math.hypot(other.part.x - part.x, other.part.y - part.y) > part.width);
  if (ambiguous) return { ambiguous };
  const scale = .16 * 146 / part.width;
  return { detail: { x: part.x + .20 * 146 / scale, y: part.y - .12 * 172 / scale, scale } };
}

export function foregroundSearchGuide(spine, data, animation, rotation) {
  const skeleton = new spine.Skeleton(data);
  animation.apply(skeleton, -1, 0, false, null, 1, spine.MixBlend.setup, spine.MixDirection.mixIn);
  skeleton.updateWorldTransform();
  const parts = [];
  for (const slot of skeleton.drawOrder) {
    if (/^(?:effect|v?fx|vx)[/_-]/i.test(slot.data.name) || slot.data.blendMode !== spine.BlendMode.Normal) continue;
    const box = attachmentFrame(spine, slot, rotation);
    if (!box) continue;
    parts.push({ x: box.x + box.width / 2, y: box.y + box.height / 2, width: box.width, height: box.height,
      index: parts.length, bone: slot.bone, weight: Math.sqrt(box.width * box.height) });
  }
  if (parts.length < 3) return;
  // Small accessories should not outvote the body, nor should a single cape
  // or painted plate determine the centre of an otherwise unlabelled rig.
  parts.sort((a, b) => a.weight - b.weight);
  const cap = parts[Math.floor(parts.length / 2)].weight * 2;
  let total = 0;
  for (const part of parts) {
    part.weight = Math.min(cap, part.weight);
    total += part.weight;
  }
  function percentile(axis, fraction) {
    let remaining = total * fraction;
    for (const part of parts) if ((remaining -= part.weight) <= 0) return part[axis];
    return parts[parts.length - 1][axis];
  }
  parts.sort((a, b) => a.x - b.x);
  const x = percentile('x', .5), width = percentile('x', .90) - percentile('x', .10);
  parts.sort((a, b) => a.y - b.y);
  // The upper fifth of the figure leaves room for hair above the face.
  const y = percentile('y', .18), height = percentile('y', .85) - percentile('y', .04);
  const extent = Math.max(320, width, height) * 1.25;
  const scale = 224 / (extent * 1.65);
  return { x: x + .20 * 146 / scale, y: y - .12 * 172 / scale, scale, ...upperBodyDetail(parts, x, y, 146 / scale) };
}

export function locateMobileHead(read, guide, authored) {
  // Search the painted pose around the publisher's focal area. The icon can
  // identify the main character even in a crowd of entirely unnamed pieces.
  const scale = authored.scale * 1.65, size = 224;
  const left = authored.x - .2 * 146 / authored.scale - size / (2 * scale);
  const top = authored.y + .12 * 172 / authored.scale - size / (2 * scale);
  const poses = [];
  for (const phase of [0, .5]) {
    const pixels = read(phase, -left * scale, -top * scale, scale, size, size);
    if (!pixels) return;
    const match = matchFrame(pixels, guide, undefined, 0, .06);
    if (!match || match.error > Math.min(24, guide.errorLimit * .78)) continue;
    poses.push({ x: left + (match.x + match.width / 2) / scale, y: top + (match.y + match.height / 2) / scale,
      width: match.width / (scale * iconPart), error: match.error });
  }
  const [first, second] = poses;
  if (!first || (!second && first.error > Math.min(15, guide.errorLimit * .55))) return;
  if (second && (Math.hypot(first.x - second.x, first.y - second.y) > first.width * .45 ||
      Math.abs(Math.log(first.width / second.width)) > .32)) return;
  const width = first.width * .65;
  return { x: first.x, y: first.y, width,
    left: Math.min(first.x, second?.x ?? first.x) - width / 2, right: Math.max(first.x, second?.x ?? first.x) + width / 2,
    top: Math.min(first.y, second?.y ?? first.y) - width * .58, bottom: Math.max(first.y, second?.y ?? first.y) + width * .58 };
}
