import { frameError, matchFrame, referencePixels } from './art-registration.js';
import { improvesSeatDetail, registeredMobilePortrait } from './mobile-portrait-registration.js';

const seatTemplate = { width: 138, height: 253, overhang: 32 };
const prepared = new WeakMap();
const artworkGuides = new WeakMap();
const noSeatOverhang = { top: 0, hasArtworkAbove: false };
const clamp = (value, low, high) => Math.max(low, Math.min(value, high));
export const nativeMobilePortraitFocus = Object.freeze({ x: .5, y: .33, width: .56, height: .30 });
export const wholeMobileArtwork = Object.freeze({ x: .5, y: .5, width: 1, height: 1, whole: true });

// The official seat PNGs include about 32 px of headdress above the card body.
// Keep the pixels and identify the row that belongs at the top of the OL card.
export function mobileSeatLayout(document, image, nativePortrait) {
  if (!nativePortrait) return noSeatOverhang;
  const { naturalWidth: width, naturalHeight: height } = image;
  if (!width || !height || Math.abs(height * seatTemplate.width / width - seatTemplate.height) > 20) return noSeatOverhang;
  if (prepared.has(image)) return prepared.get(image);

  const scale = width / seatTemplate.width;
  const sampleRows = seatTemplate.overhang + 10;
  const canvas = document.createElement('canvas');
  canvas.width = seatTemplate.width;
  canvas.height = sampleRows;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return noSeatOverhang;
  context.drawImage(image, 0, 0, width, sampleRows * scale, 0, 0, canvas.width, canvas.height);
  let sample;
  try { sample = context.getImageData(0, 0, canvas.width, canvas.height); }
  catch { return noSeatOverhang; }
  const header = mobileArtworkHeader(sample);
  let highCrest = header.hasArtworkAbove && mobilePreviewNeedsHeadroom(sample, header.top);
  if (highCrest) {
    // Competing evidence inside the native crop (a second face, hands or
    // another figure) makes moving the entire illustration unsafe.
    canvas.height = 96;
    context.drawImage(image, 0, -header.top, canvas.width, height / scale);
    try { highCrest = !hasInteriorPortraitPatch(context.getImageData(0, 0, canvas.width, canvas.height)); }
    catch { highCrest = false; }
  }
  const layout = header.top ? { ...header, top: Math.round(header.top * scale), highCrest } : noSeatOverhang;
  prepared.set(image, layout);
  return layout;
}

// A broad helmet alone is insufficient reason to displace the bottom of a
// portrait. Look for a continuous painted patch with internal horizontal
// features (light-dark-light or the reverse), independent of skin colour.
export function raisedPortraitFeatures({ width, height, data }, top, acceptWindow) {
  const start = Math.floor(top * .6), end = Math.min(height, top - 1, start + 9);
  const span = Math.round(width * .175), margin = Math.floor(width * .1);
  if (end - start < 5 || span < 3) return false;
  const solid = new Uint8Array(width), textured = new Uint8Array(width);
  let area = 0, features = 0;
  for (let x = margin; x < width - margin; x++) {
    let previous, rise = false, fall = false;
    for (let y = start; y < end; y++) {
      const i = 4 * (y * width + x);
      if (data[i + 3] < 192) { previous = undefined; continue; }
      solid[x]++;
      const light = data[i] * .299 + data[i + 1] * .587 + data[i + 2] * .114;
      if (previous !== undefined) {
        if (light > previous + 25) rise = true;
        if (light < previous - 25) fall = true;
      }
      previous = light;
    }
    if (rise && fall) textured[x] = 1;
    area += solid[x] - (solid[x - span] ?? 0);
    features += textured[x] - (textured[x - span] ?? 0);
    if (area >= span * (end - start) * .85 && features >= span / 3 &&
        (!acceptWindow || acceptWindow(x - span + 1, span, start))) return true;
  }
  return false;
}

function portraitTone(data, i) {
  const r = data[i], g = data[i + 1], b = data[i + 2];
  return data[i + 3] >= 192 && r > 95 && r - g >= 16 && g > .35 * r && b > .33 * r && b < 1.25 * g;
}

// A nearly solid patch the same size as the proposed upper focus is a veto,
// never a new anchor. Scan the unmodified portrait below the card rim.
export function hasInteriorPortraitPatch({ width, height, data }) {
  const span = Math.max(1, Math.round(width * .175)), threshold = span * span * .98;
  const start = Math.round(width * .14);
  const columns = new Uint16Array(width);
  for (let y = start; y < height; y++) {
    let sum = 0;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (portraitTone(data, i)) columns[x]++;
      if (y >= start + span && portraitTone(data, i - span * width * 4)) columns[x]--;
      sum += columns[x] - (x >= span ? columns[x - span] : 0);
      if (sum >= threshold) return true;
    }
  }
  return false;
}

// A patterned crest can look as detailed as an eye. Before shifting an
// unanchored preview, corroborate the same feature window on both sides
// of the card rim. Colour alone never selects a subject or changes a seat.
export function mobilePreviewNeedsHeadroom(sample, top) {
  const { width, height, data } = sample;
  const end = Math.min(height, top + 9);
  if (end <= top) return false;
  const crossing = new Int8Array(width).fill(-1);
  function painted(x, from, to) {
    let count = 0;
    for (let y = from; y < to; y++) {
      const i = (y * width + x) * 4;
      if (portraitTone(data, i)) count++;
    }
    return count > (to - from) * .4;
  }
  return raisedPortraitFeatures(sample, top, (left, span, start) => {
    let overlap = 0;
    for (let x = left; x < left + span; x++) {
      if (crossing[x] < 0) crossing[x] = Number(painted(x, start, top) && painted(x, top, end));
      overlap += crossing[x];
    }
    return overlap >= span / 2;
  });
}

// The mobile template has rounded shoulders. With a wide helmet a single
// row need not gain 16% coverage, so look for the transition across several
// rows. A full illustration, even at the same aspect ratio, has no such rim.
export function mobileArtworkHeader(sample) {
  const { data, width, height } = sample;
  let { top, hasArtworkAbove } = seatArtworkHeader(sample);
  const rim = seatTemplate.overhang;
  function covered(y, threshold) {
    let count = 0;
    for (let i = y * width * 4 + 3, end = i + width * 4; i < end; i += 4) if (data[i] >= threshold) count++;
    return count / width;
  }
  if (!top && height >= rim + 8 && covered(0, 24) < .2 && covered(rim + 7, 220) >= .96 &&
      covered(rim - 5, 16) < .83 && covered(rim, 128) >= .84 && covered(rim + 1, 128) >= .9) {
    top = covered(rim - 1, 128) >= .85 ? rim - 1 : rim;
    hasArtworkAbove = covered(rim - 5, 128) > .05;
  }
  // A crest can itself span the card. Require sustained coverage below
  // the rim, including on resampled masks where the step spans several rows.
  if (height >= rim + 8 && (!top || top < rim - 5 && covered(rim - 3, 128) < .84) &&
      covered(0, 128) < .7 && covered(rim - 10, 128) < .92 && covered(rim + 7, 64) >= .9) {
    for (let y = rim - 4; y <= rim + 5; y++) {
      if (covered(y, 64) < .85 || covered(y + 1, 64) < .85 || covered(y + 2, 64) < .85) continue;
      top = y;
      hasArtworkAbove = covered(y - 5, 128) > .05;
      break;
    }
  }
  // A translucent wash can be nearly invisible to the opaque-row detector
  // yet form a straight band on a dark game board. Keep it inside the card.
  if (hasArtworkAbove) {
    let wideRows = 0;
    for (let y = 0; y < top - 2; y++) {
      const visible = covered(y, 16);
      const wash = visible >= .92 || (visible > .78 && covered(y, 128) < .22);
      wideRows = wash ? wideRows + 1 : 0;
      // A thin crossbar on a staff can span the portrait away from the rim.
      if (wideRows >= 5 || (wideRows >= 3 && y === top - 3)) return { top, hasArtworkAbove: false };
    }
  }
  return top ? { top, hasArtworkAbove } : noSeatOverhang;
}

// Both publishers use transparent space above a mostly opaque seat panel.
// The first dense row precedes the fully opaque rectangle at rounded corners.
export function seatArtworkHeader({ data, width, height }) {
  const coverage = new Uint16Array(height);
  let bestRow = 0, bestDifference = width * .16;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] >= 128) coverage[y]++;
    }
    const difference = coverage[y] - coverage[y - 1];
    if (y >= 4 && coverage[y] >= width * .85 && difference > bestDifference) {
      bestRow = y;
      bestDifference = difference;
    }
  }
  // A full-bleed illustration can have the same aspect ratio. Verify the
  // authored boundary rather than removing the top from every tall image.
  return bestRow ? {
    top: bestRow,
    hasArtworkAbove: coverage.subarray(0, bestRow - 2).some(pixels => pixels >= 2),
  } : noSeatOverhang;
}

function sampleArtwork(document, image) {
  const scale = Math.min(1, 256 / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return;
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

export function mobilePortraitFocus(document, image, head, nativePortrait = false) {
  const sample = sampleArtwork(document, image);
  if (!sample) return;
  const retry = [];
  function anchor(match, part) {
    return { x: (match.x + match.width / 2) / sample.width, y: (match.y + match.height / 2) / sample.height,
      width: match.width / part / sample.width, height: match.height / part / sample.height };
  }
  for (const inset of [0, .14]) {
    const part = 1 - inset * 2;
    const reference = referencePixels(document, head, { x: head.naturalWidth * inset, y: head.naturalHeight * inset,
      width: head.naturalWidth * part, height: head.naturalHeight * part });
    if (!reference) continue;
    const match = matchFrame(sample, reference, undefined, 0, .08);
    const limit = Math.min(inset ? 18 : 24, reference.errorLimit * .82);
    const minimum = nativePortrait ? sample.width * part * .22 : 0;
    if (!match || match.error > limit) continue;
    if (match.width < minimum) retry.push({ reference, part, minimum, limit });
    else return anchor(match, part);
  }
  // Only exclude tiny detail matches after both original references have
  // failed. A good inner match must retain its original subpixel alignment.
  for (const { reference, part, minimum, limit } of retry) {
    const match = matchFrame(sample, reference, undefined, minimum, .08);
    if (match && match.error <= limit) return anchor(match, part);
  }
}

// Composite icons may rearrange the people, even reversing left and right.
// Only use these local matches for the narrow viewport. The full portrait
// and its registered high resolution replacement keep their authored framing.
export function mobileSplitSubjects(document, image, icon) {
  const sample = sampleArtwork(document, image);
  if (!sample) return;
  function patch(left, top, w, h, small = false) {
    const ref = referencePixels(document, icon, { x: icon.naturalWidth * left, y: icon.naturalHeight * top,
      width: icon.naturalWidth * w, height: icon.naturalHeight * h });
    if (!ref) return;
    const match = matchFrame(sample, ref, undefined, sample.width * (small ? .13 : w * .5), .16);
    if (!match) return;
    const x = (match.x + match.width / 2) / sample.width, y = (match.y + match.height / 2) / sample.height;
    const width = match.width / sample.width;
    if (small) return width <= .22 && match.error < Math.min(14, ref.errorLimit * .60) ? { x, y, width } : undefined;
    const limit = h <= .4 ? 18.5 : width > .4 ? 23 : 20;
    if (width <= .56 && y <= .69 && match.error <= Math.min(limit, ref.errorLimit * .78)) return { x, y, width };
  }
  const halves = [.06, .54].map(x => patch(x, .18, .4, .62));
  const subjects = registeredSubjects(sample, halves, patch);
  if (subjects) return subjects;
  return mobileIconSubjects(sampleArtwork(document, icon), halves, patch, sample.height);
}

function registeredSubjects(sample, halves, patch) {
  // A single fragment can belong to a helmet, cape or weapon. Only leave
  // the centre if there is independent upper-face contrast on that side.
  // Never use colour to locate a face on its own.
  function corroborate(part) {
    const { data, width, height } = sample;
    const bands = [0, 0, 0, 0, 0];
    for (let y = Math.floor(height * .16); y < height * .36; y++) {
      for (let x = 1; x < width; x++) {
        const i = (y * width + x) * 4;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        if (data[i + 3] < 224 || r < 130 || g > r * .95 || g < r * .58 || b > g * 1.05 || b < r * .38) continue;
        bands[Math.floor(x * 5 / width)] += Math.abs(g - data[i - 3]) + Math.abs(g - data[i - width * 4 + 1]);
      }
    }
    const strength = part.x < .5 ? bands[0] + bands[1] : bands[3] + bands[4];
    const opposite = part.x < .5 ? bands[3] + bands[4] : bands[0] + bands[1];
    const peak = part.x < .5 ? Math.max(bands[0], bands[1]) : Math.max(bands[3], bands[4]);
    if (part.y <= .4 && peak > bands[2] * 1.15 &&
        strength > Math.max(width * height * .2, bands[2] * 1.35, opposite * .6)) {
      return [{ ...part, x: clamp(part.x, .35, .65) }];
    }
  }
  const parts = halves.filter(Boolean);
  // The rear figure in a collage may occupy only an upper corner of its
  // icon half. A left/right reversal plus vertical separation rules out a
  // continuous face before either subject can change a half-seat.
  if (parts.length === 1) {
    const part = parts[0];
    const reversed = halves[0] ? part.x > .6 : part.x < .4;
    if (reversed && part.y > .26) {
      const other = patch(halves[0] ? .6 : .02, .12, .38, .44);
      if (other && other.y < .24 && part.y - other.y > .16 &&
          (halves[0] ? other.x < .4 : other.x > .6)) return [part, other];
    }
  }
  // A two-person icon can shrink both faces and place them one above the
  // other on the same side of the seat. Require two independent, precise
  // matches before treating the combined span as a single narrow crop.
  if (parts.length < 2 || parts.every(part => part.width < .24)) {
    const [a, b] = [.06, .54].map(x => patch(x, .18, .4, .62, true));
    if (a && b && (a.x - .5) * (b.x - .5) > 0 && Math.max(a.y, b.y) < .65 &&
        Math.abs(a.y - b.y) > .2 && Math.abs(a.x - b.x) < .19) {
      const left = Math.min(a.x - a.width / 2, b.x - b.width / 2);
      const right = Math.max(a.x + a.width / 2, b.x + b.width / 2);
      if (left < .24 || right > .76) return [{ x: (left + right) / 2, width: right - left, y: Math.min(a.y, b.y) }];
    }
  }
  if (parts.length === 2) {
    const [a, b] = parts;
    // Coherent halves are evidence for one continuous head. Do not split it.
    const dy = Math.abs(a.y - b.y);
    if (dy < .065 && Math.abs(b.x - a.x - .6 * (a.width + b.width)) < .09 &&
        (dy * sample.height < 3 || b.x - a.x < .4)) return;
    // If both centres already fit the middle of the half-seat, keep both.
    if (Math.max(Math.abs(a.x - .5), Math.abs(b.x - .5)) < .2) return;
    if (Math.abs(a.x - b.x) >= .23) return parts.sort((a, b) => a.x - b.x);
  }
  // Smaller corner patches survive icon collages and clipped edges. A
  // centrally aligned interior takes precedence over a fragment of one face.
  const center = patch(.19, .19, .62, .62);
  if (center && Math.abs(center.x - .5) >= .12 && center.width <= .47) return corroborate(center);
  if (center && center.width <= .43 && center.y <= .5) return;
  if (parts.length === 1 && Math.abs(parts[0].x - .5) >= .145 && parts[0].y <= .55) {
    const part = parts[0];
    if (halves[0]?.x > .7 || halves[1]?.x < .3) return [part];
    return corroborate(part);
  }
  if (!center || Math.abs(center.x - .5) > .1 || parts.some(part => part.y > .55)) {
    for (const [x, y, size] of [[.55, .1, .4], [.05, .1, .4], [.7, .7, .3], [0, .7, .3]]) {
      const corner = patch(x, y, size, size);
      if (corner && Math.abs(corner.x - .5) >= .18 && corner.y <= .5) return corroborate(corner);
    }
  }
}

// A single profile can run off one edge of a square icon. Two profiles
// can also sit at opposite edges with a helmet in the middle. Only inspect
// the icon after ordinary registration failed to yield a half-seat guide.
export function mobileIconSubjects(icon, halves, patch, sampleHeight) {
  if (!icon || icon.width !== icon.height || icon.width < 40) return;
  const { width, height, data } = icon;
  function band(center, top, bottom) {
    const left = Math.round((center - .135) * width), right = Math.round((center + .135) * width);
    const first = Math.round(top * height), last = Math.round(bottom * height);
    let warm = 0, light = 0, detail = 0;
    for (let y = first; y < last; y++) for (let x = left; x < right; x++) {
      const i = (y * width + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2];
      if (data[i + 3] < 224) continue;
      // Ignore yellow armour. A bright sky has less texture than the headgear above it.
      if (portraitTone(data, i) && g - b < r - g) warm++;
      light += g;
      detail += Math.abs(g - data[i + width * 4 + 1]);
    }
    const count = (right - left) * (last - first);
    return { warm: warm / count, light: light / count, detail: detail / count };
  }
  const [left, middle, right] = [.17, .5, .83].map(x => ({
    top: band(x, 0, .25), mid: band(x, .25, .70), low: band(x, .45, .86),
  }));
  const pair = [left, right].every(p => p.mid.warm > .10 + Math.max(.20, middle.mid.warm, p.top.warm));
  const profile = (p, other) => p.low.warm > .2 && other.low.warm < .1 && p.low.detail > p.top.detail &&
    p.low.light > Math.max(p.top.light, middle.low.light, other.low.light) + 40;
  const [a, b] = pair ? [.01, .74].map(x => patch(x, .2, .25, .5)) : halves;
  if (!a || !b || a.x >= .375 || b.x <= .625) return;
  const dy = Math.abs(a.y - b.y), span = b.x - a.x;
  if (Math.max(dy, Math.abs(a.width - b.width)) >= .06) return;
  // Both patches must register. Keep co-visible or continuous faces together,
  // and limit the pan in either direction to one eighth of the full seat.
  const near = { ...a, x: .375 }, far = { ...b, x: .625 };
  if (pair) {
    if (span > .5 && dy * sampleHeight >= 3) return [near, far];
  } else if (span < .4) {
    if (profile(left, right)) return [near];
    if (profile(right, left)) return [far];
  }
}

export function mobileSplitSubject(focus, start, width, fullWidth) {
  if (!focus?.subjects?.length || width > fullWidth * .65) return;
  // One isolated patch must account for at least half the usable clip
  // after the same 4% margin on each side as mobileClipOffset. A small
  // ornament cannot move the whole view away from its original centre.
  const [first] = focus.subjects;
  if (focus.subjects.length === 1 && Number.isFinite(first.width) &&
      first.width * fullWidth < Math.ceil(width * (1 - 2 * .04) / 2)) return;
  return start > 0 ? focus.subjects.at(-1) : focus.subjects[0];
}

// A wide painting may place two groups around an empty, bright centre.
// Compare the actual upper panel with both flanks before splitting the view.
export function mobileLandscapeGuide(document, image) {
  const guide = { x: .5, y: .42, width: .24, height: .48 };
  const sample = sampleArtwork(document, image);
  if (!sample) return guide;
  const { data, width, height } = sample;
  const half = height / width * .29;
  function band(x) {
    let light = 0, squared = 0, count = 0;
    for (let y = Math.floor(height * .15); y < height * .42; y++) {
      for (let j = Math.floor(width * (x - half * .24)); j < width * (x + half * .24); j++) {
        const i = (y * width + j) * 4;
        const value = (data[i] + data[i + 1] + data[i + 2]) / 3;
        light += value;
        squared += value * value;
        count++;
      }
    }
    return { mean: light / count, variance: squared / count - (light / count) ** 2 };
  }
  const middle = band(.5);
  const subjects = [{ x: .5 - half }, { x: .5 + half }];
  if (subjects.every(({ x }) => {
    const side = band(x);
    return side.mean + 28 < middle.mean && side.variance > middle.variance * 1.3;
  })) guide.subjects = subjects;
  return guide;
}

export function portraitSilhouette({ width, height, data }) {
  const rows = new Uint16Array(height);
  let visible = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) if (data[(y * width + x) * 4 + 3] >= 128) rows[y]++;
    visible += rows[y];
  }
  const first = rows.findIndex(count => count > width * .10);
  const last = height - rows.reverse().findIndex(count => count > width * .10);
  if (visible >= width * height * .85 || first < 0 || last <= first + 4) return;
  // Ignore narrow weapons and particles above the figure. The median
  // of its painted upper body also accommodates profiles and leaning poses.
  const span = last - first, columns = new Uint16Array(width);
  let weight = 0;
  for (let y = Math.floor(first + .12 * span); y < first + .34 * span; y++) {
    for (let x = 0; x < width; x++) if (data[(y * width + x) * 4 + 3] >= 128) { columns[x]++; weight++; }
  }
  if (!weight) return;
  let middle = 0, left = 0;
  while (middle + 1 < width && left + columns[middle] < weight / 2) {
    left += columns[middle];
    middle++;
  }
  return { x: (middle + .5) / width, y: (first + span * .25) / height,
    width: Math.min(1, span * .38 / width), height: span * .38 / height };
}

export function mobileArtworkGuide(document, image) {
  if (artworkGuides.has(image)) return artworkGuides.get(image);
  let guide = wholeMobileArtwork;
  try {
    const sample = sampleArtwork(document, image);
    if (sample) {
      const figure = portraitSilhouette(sample);
      if (figure) {
        // Fading capes and weapons bias the median. Keep a near-central
        // silhouette centred when only half the painted card is visible.
        guide = Math.abs(figure.x - .5) < .1 ? { ...figure, subjects: [{ x: .5 }] } : figure;
      } else if (image.naturalWidth >= 146 && image.naturalHeight >= 172 && sample.height > sample.width) {
        guide = { x: .5, y: .45, width: .56, height: .4 };
      }
    }
  } catch { /* Preserve the full artwork when canvas pixels are unavailable. */ }
  artworkGuides.set(image, guide);
  return guide;
}

export function staticMobilePlacement(width, height, imageWidth, imageHeight, top, focus) {
  if (focus.whole) {
    const scale = Math.min(1, width / imageWidth, height / imageHeight);
    return { scale, x: (width - imageWidth * scale) / 2, y: (height - imageHeight * scale) / 2, underlayScale: 0 };
  }
  const cover = Math.max(width / imageWidth, height / (imageHeight - top));
  const faceWidth = focus.width * imageWidth;
  // An official icon includes hair and neck. Give its central features room
  // above the shoulders without enlarging the source beyond useful detail.
  const desired = Math.min(width, height * 146 / 172) * .43 / faceWidth;
  // A denser copy of the same seat must not raise the original zoom limit.
  const scale = Math.min(Math.max(cover, Math.min(desired, cover * 1.6, focus.nativeScale ?? 1)),
    width * .94 / (.62 * faceWidth), height * .92 / (.62 * focus.height * imageHeight));
  function offset(size, extent, center, radius, preferred) {
    const room = size - extent;
    const near = Math.max(Math.min(0, room), size * .03 + radius - center);
    const far = Math.min(Math.max(0, room), size * .97 - radius - center);
    return near <= far ? clamp(preferred, near, far) : clamp(preferred, Math.min(0, room), Math.max(0, room));
  }
  const cx = focus.x * imageWidth * scale, cy = focus.y * imageHeight * scale;
  const x = offset(width, imageWidth * scale, cx, faceWidth * scale * .31, width * .48 - cx);
  const y = offset(height, imageHeight * scale, cy, focus.height * imageHeight * scale * .31, top ? -top * scale : height * .36 - cy);
  const underlayScale = y > -top * scale + .5 || imageWidth * scale < width - .5 ||
    (imageHeight - top) * scale < height - .5 ? cover : 0;
  return { scale, x, y, underlayScale };
}

// Propagate the actual rim upward. Only sample columns open above the
// shoulder, so the hair and headdress cannot streak across the background.
// Blur progressively farther from the painting, not at the join.
export function extendPreviewRim({ data, width, height }, rim) {
  if (rim < 3 || rim + 3 >= height) return false;
  let previous = -1;
  const row = rim * width * 4;
  for (let x = 0; x < width; x++) {
    const i = row + 4 * x;
    if (data[i - 3 * width * 4 + 3] > 100 || data[i + width * 4 + 3] < 230 ||
        data[i + 2 * width * 4 + 3] < 230) continue;
    for (let c = 0; c < 3; c++) {
      const colour = (data[i + width * 4 + c] + data[i + 2 * width * 4 + c]) / 2;
      const from = previous < 0 ? colour : data[row + previous * 4 + c];
      for (let j = previous + 1; j <= x; j++) {
        data[row + j * 4 + c] = from + (colour - from) * (j - previous) / (x - previous);
      }
    }
    previous = x;
  }
  if (previous < 0) return false;
  for (let x = 0; x < width; x++) {
    const i = row + x * 4;
    if (x > previous) data.copyWithin(i, i - 4, i);
    data[i + 3] = 255;
  }
  // Continue under both rounded corners. The original picture covers this
  // entire strip except where its alpha mask rounds off the shoulders.
  for (let y = rim + 1; y < height; y++) data.copyWithin(y * width * 4, row, row + width * 4);
  for (let y = rim - 1; y >= 0; y--) {
    const radius = Math.ceil((rim - y) / 6);
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const a = Math.max(-x, -radius), b = Math.min(width - x - 1, radius);
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let k = a; k <= b; k++) sum += data[i + (width + k) * 4 + c];
        data[i + c] = sum / (b - a + 1);
      }
      data[i + 3] = 255;
    }
  }
  return true;
}

export function mobileCardPreview(document, { image, seatTop, focus, hasArtworkAbove, highCrest }) {
  if (!focus) return image;
  const width = 192, height = 256;
  const sourceWidth = image.naturalWidth ?? image.width, sourceHeight = image.naturalHeight ?? image.height;
  const frame = staticMobilePlacement(width, height, sourceWidth, sourceHeight, seatTop, focus);
  // The detail canvas has no overhang pass. With no verified face anchor,
  // preserve the protruding silhouette instead of cutting into a high face.
  const preserveTop = hasArtworkAbove && highCrest && seatTop && (focus === nativeMobilePortraitFocus || focus.subjects);
  if (preserveTop) {
    frame.y = 0;
    frame.underlayScale = 0;
  }
  const canvas = document.createElement('canvas');
  // Keep the matched source pixels available even when CSS enlarges the preview.
  const density = Math.min(1536 / height, Math.max(1, 1 / frame.scale));
  canvas.width = Math.round(width * density);
  canvas.height = Math.round(height * density);
  const ctx = canvas.getContext('2d');
  if (!ctx) return image;
  ctx.scale(canvas.width / width, canvas.height / height);
  ctx.imageSmoothingQuality = 'high';
  if (preserveTop) {
    const background = document.createElement('canvas');
    const rim = Math.round(seatTop * seatTemplate.width / sourceWidth);
    background.width = seatTemplate.width;
    background.height = rim + 10;
    const colors = background.getContext('2d', { willReadFrequently: true });
    if (colors) {
      colors.imageSmoothingQuality = 'high';
      colors.drawImage(image, 0, 0, background.width, sourceHeight * background.width / sourceWidth);
      let sampled = false;
      try {
        const pixels = colors.getImageData(0, 0, background.width, background.height);
        if (extendPreviewRim(pixels, rim)) {
          colors.putImageData(pixels, 0, 0);
          sampled = true;
        }
      } catch { /* Missing pixel access: keep the original two-side fallback. */ }
      if (sampled) {
        ctx.drawImage(background, frame.x, 0, sourceWidth * frame.scale,
          background.height * sourceWidth * frame.scale / background.width);
      } else {
        background.width = 2;
        background.height = 1;
        const inset = Math.ceil(sourceWidth * .085);
        for (const side of [0, 1]) {
          colors.drawImage(image, side ? sourceWidth - inset * 2 : inset, seatTop + inset, inset, inset, side, 0, 1, 1);
        }
        ctx.drawImage(background, 0, 0, width, (seatTop + inset + 1) * frame.scale);
      }
    }
  }
  if (frame.underlayScale) {
    const w = sourceWidth * frame.underlayScale;
    ctx.drawImage(image, (width - w) / 2, -seatTop * frame.underlayScale, w, sourceHeight * frame.underlayScale);
  }
  ctx.drawImage(image, frame.x, frame.y, sourceWidth * frame.scale, sourceHeight * frame.scale);
  return canvas;
}

// Recentring a high face can move the old seat panel above the new one.
// Its straight shoulders are background, not a second headdress. Start the
// opaque gallery panel at the projected rim, preserving the actual outline
// without stretching the mask or changing the resolution of the picture.
export function registeredSeatMask(ctx, portrait, x, y, scale, top, focus, cropWidth) {
  const { width, height } = ctx.canvas;
  const w = portrait.naturalWidth * scale, h = portrait.naturalHeight * scale;
  let rim = Math.round(top * cropWidth / portrait.naturalWidth);
  const oldRim = y + top * scale;
  const span = Math.min(width, x + w) - Math.max(0, x);
  let repair = false;
  if (top >= 6 && span > 0 && span < width * .85 && oldRim < rim) {
    // A high face can lower the picture until part of the transparent
    // header is inside the seat. Keep that part fully painted too.
    const frame = staticMobilePlacement(146, 172, width, height, rim, focus);
    const edge = Math.min(rim, Math.round(-frame.y / frame.scale));
    if (edge - oldRim >= 2 * width / seatTemplate.width && edge >= 4 * width / seatTemplate.width) {
      rim = oldRim > 4 * scale ? Math.round(oldRim) : edge;
      repair = true;
    }
  }
  if (!repair || oldRim > 4 * scale) {
    ctx.drawImage(portrait, x, y, w, h);
    if (repair) ctx.clearRect(0, 0, width, 4); // A thin printed gallery border is not part of the crest.
  }
  ctx.fillRect(0, rim, width, height);
}

// A rounded corner ends within a few pixels. If a cut-out remains open
// farther inside, an aligned gallery image can back just the missing pixels.
export function openSeatShoulder({ width, height, data }, top) {
  const inset = Math.ceil(width * .035);
  const bottom = Math.min(height, top + Math.ceil(width * .55));
  let missing = 0;
  for (let y = top + inset; y < bottom; y++) {
    for (let x = inset; x < width - inset; x++) {
      if (data[(y * width + x) * 4 + 3] >= 128) continue;
      if (Math.min(x, width - 1 - x) + .5 > width * .2) return false;
      missing++;
    }
  }
  return missing > width * width * .001;
}

// A different pose above the verified head/body patches can hide a second
// person. Compare just the painted pixels in the raised silhouette with the
// interior. A uniformly different colour grade is not a local mismatch.
export function displacedSeatCrest({ width, height, data }, replacement, top) {
  const stride = width * 4;
  function difference(start, end) {
    let error = 0, count = 0;
    for (let i = stride * start; i < stride * end; i += 4) {
      if (data[i + 3] < 224 || replacement.data[i + 3] < 224) continue;
      for (let c = 0; c < 3; c++) error += Math.abs(data[i + c] - replacement.data[i + c]);
      count++;
    }
    if (count >= width * (end - start) * .12) return error / (3 * count);
  }
  const raised = difference(0, top);
  const inside = difference(2 * top, height);
  return raised > 30 && raised > 1.5 * inside;
}

function preserveUnmatchedCrest(document, portrait, output, rim) {
  const mask = document.createElement('canvas');
  const scale = seatTemplate.width / portrait.naturalWidth;
  const top = Math.round(rim * scale);
  mask.width = seatTemplate.width;
  mask.height = 4 * top;
  const ctx = mask.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  const read = (image, width, height) => {
    ctx.clearRect(0, 0, mask.width, mask.height);
    ctx.drawImage(image, 0, 0, mask.width, height * mask.width / width);
    return ctx.getImageData(0, 0, mask.width, mask.height);
  };
  const { canvas } = output;
  const replacement = read(canvas, canvas.width, canvas.height);
  const original = read(portrait, portrait.naturalWidth, portrait.naturalHeight);
  if (!displacedSeatCrest(original, replacement, top)) return;
  const fade = ctx.createLinearGradient(0, top * 1.5, 0, top * 2);
  fade.addColorStop(0, '#000');
  fade.addColorStop(1, 'transparent');
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, mask.width, mask.height);
  output.drawImage(mask, 0, 0, canvas.width, mask.height * canvas.width / mask.width);
}

// Register the official seat against the larger illustration. Alternate
// paintings and differently posed portraits must pass the same pixel tests.
export function detailedSeatPortrait(document, portrait, illustration, focus, retryHead = false, retryRotated = false) {
  const width = portrait.naturalWidth, height = portrait.naturalHeight;
  if (illustration.naturalWidth < width * 1.12 || illustration.naturalHeight < height * 1.12) return;
  const sample = sampleArtwork(document, illustration);
  const body = { x: width * .10, y: height * .27, width: width * .80, height: height * .60 };
  const reference = referencePixels(document, portrait, body);
  if (!sample || !reference) return;
  const reduction = sample.width / illustration.naturalWidth;
  // Either the costume or the face can be the stronger registration seed.
  // Always verify both patches at the same transform, with identical limits.
  const head = { x: width * .19, y: height * .16, width: width * .62, height: height * .34 };
  const headReference = referencePixels(document, portrait, head);
  if (!headReference) return;
  function register(box, ref) {
    const match = matchFrame(sample, ref, undefined, box.width * reduction * 1.12);
    if (!match) return;
    const scale = match.width / box.width;
    const x = match.x - box.x * scale, y = match.y - box.y * scale;
    const check = (patch, target) => frameError(sample, target, { x: x + patch.x * scale,
      y: y + patch.y * scale, width: patch.width * scale, height: patch.height * scale });
    const torso = check(body, reference);
    if (torso.coverage < .92 || torso.error > Math.min(19, reference.errorLimit * .75)) return;
    const face = check(head, headReference);
    if (face.coverage < .95 || face.error > Math.min(22, headReference.errorLimit * .80)) return;
    return { x, y, scale };
  }
  const primary = register(body, reference);
  const transform = primary ?? (retryHead && register(head, headReference));
  if (!transform) {
    if (!retryRotated) return;
    const canvas = registeredMobilePortrait(document, portrait, illustration, sample,
      [[body, reference, 16, .75, .92], [head, headReference, 18, .80, .95]]);
    if (canvas) return { canvas, focus: focus && { ...focus, nativeScale: width / canvas.width } };
    return;
  }
  const { x, y, scale } = transform;
  const density = scale / reduction;
  const originalX = x / reduction, originalY = y * illustration.naturalHeight / sample.height;
  const originalWidth = width * density, originalHeight = height * density;
  let cropX = originalX, cropY = originalY, cropWidth = originalWidth;
  let framedFocus = focus;
  const top = focus ? mobileSeatLayout(document, portrait, true).top : 0;
  // A head-only recovery provides extra pixels, not a new crop. Recentring
  // its old body rectangle can carry a straight strip above the card rim.
  const reframe = primary && focus;
  if (reframe) {
    const faceX = originalX + originalWidth * focus.x, faceY = originalY + originalHeight * focus.y;
    const targetRatio = .49 + Math.max(0, focus.width - .73) * .72;
    const available = Math.min(illustration.naturalWidth, illustration.naturalHeight * width / height);
    cropWidth = Math.min(available, Math.max(originalWidth * .85, originalWidth * focus.width / targetRatio));
    cropX = clamp(faceX - cropWidth * .48, 0, illustration.naturalWidth - cropWidth);
    cropY = clamp(faceY - cropWidth * (top / width + .36 * 172 / 146), 0, illustration.naturalHeight - cropWidth * height / width);
    framedFocus = { x: (faceX - cropX) / cropWidth, y: (faceY - cropY) / (cropWidth * height / width),
      width: focus.width * originalWidth / cropWidth, height: focus.height * originalWidth / cropWidth };
  }
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(cropWidth);
  canvas.height = Math.round(cropWidth * height / width);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingQuality = 'high';
  // Keep the native silhouette above the card. Inside it the registered
  // painting can extend beyond the old, tightly cropped seat portrait.
  if (reframe) registeredSeatMask(ctx, portrait, originalX - cropX, originalY - cropY, density, top, framedFocus, cropWidth);
  else {
    ctx.drawImage(portrait, originalX - cropX, originalY - cropY, originalWidth, originalHeight);
    if (focus) framedFocus = { ...focus, nativeScale: width / canvas.width };
  }
  ctx.globalCompositeOperation = 'source-atop';
  ctx.drawImage(illustration, -cropX, -cropY);
  if (!primary && !focus) {
    const header = mobileSeatLayout(document, portrait, true);
    if (header.hasArtworkAbove) preserveUnmatchedCrest(document, portrait, ctx, header.top);
  }
  // Reframed seats compare different parts of the painting. For a direct
  // replacement the same patch is visible, so even a strong registration
  // must not discard half the line energy of the original at display size.
  const sharper = reframe || improvesSeatDetail(document, portrait, canvas, primary ? .5 : 1.10);
  if (!focus && originalX >= 4 && originalY >= 4 &&
      originalX + originalWidth <= illustration.naturalWidth - 4 &&
      originalY + originalHeight <= illustration.naturalHeight - 4) {
    const rim = mobileSeatLayout(document, portrait, true).top;
    const source = rim && sampleArtwork(document, portrait);
    if (source && openSeatShoulder(source, Math.round(rim * source.height / height))) {
      // A rejected resolution upgrade must never replace the painted area.
      if (!sharper) {
        canvas.width = width;
        canvas.height = height;
        ctx.drawImage(portrait, 0, 0);
      }
      const edge = Math.round(rim * canvas.height / height);
      const depth = Math.min(height - rim, Math.ceil(width * .55));
      ctx.globalCompositeOperation = 'destination-over';
      ctx.drawImage(illustration, originalX, originalY + rim * density, originalWidth, depth * density,
        0, edge, canvas.width, Math.round(depth * canvas.height / height));
      return { canvas };
    }
  }
  if (!sharper) return;
  return { canvas, focus: framedFocus };
}
