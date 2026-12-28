import { frameError, matchFrame, referencePixels } from './art-registration.js';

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
  const layout = header.top ? { ...header, top: Math.round(header.top * scale) } : noSeatOverhang;
  prepared.set(image, layout);
  return layout;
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

export function mobilePortraitFocus(document, image, head) {
  const sample = sampleArtwork(document, image);
  if (!sample) return;
  for (const inset of [0, .14]) {
    const part = 1 - inset * 2;
    const reference = referencePixels(document, head, { x: head.naturalWidth * inset, y: head.naturalHeight * inset,
      width: head.naturalWidth * part, height: head.naturalHeight * part });
    if (!reference) continue;
    const match = matchFrame(sample, reference, undefined, 0, .08);
    if (match && match.error <= Math.min(inset ? 18 : 24, reference.errorLimit * .82)) {
      return { x: (match.x + match.width / 2) / sample.width, y: (match.y + match.height / 2) / sample.height,
        width: match.width / part / sample.width, height: match.height / part / sample.height };
    }
  }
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
    if (sample) guide = portraitSilhouette(sample) ?? wholeMobileArtwork;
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
  const scale = Math.min(Math.max(cover, Math.min(desired, cover * 1.6, 1)),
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

export function mobileCardPreview(document, { image, seatTop, focus }) {
  if (!focus) return image;
  const width = 192, height = 256;
  const sourceWidth = image.naturalWidth ?? image.width, sourceHeight = image.naturalHeight ?? image.height;
  const frame = staticMobilePlacement(width, height, sourceWidth, sourceHeight, seatTop, focus);
  const canvas = document.createElement('canvas');
  // Keep the matched source pixels available even when CSS enlarges the preview.
  const density = Math.min(1536 / height, Math.max(1, 1 / frame.scale));
  canvas.width = Math.round(width * density);
  canvas.height = Math.round(height * density);
  const ctx = canvas.getContext('2d');
  if (!ctx) return image;
  ctx.scale(canvas.width / width, canvas.height / height);
  ctx.imageSmoothingQuality = 'high';
  if (frame.underlayScale) {
    const w = sourceWidth * frame.underlayScale;
    ctx.drawImage(image, (width - w) / 2, -seatTop * frame.underlayScale, w, sourceHeight * frame.underlayScale);
  }
  ctx.drawImage(image, frame.x, frame.y, sourceWidth * frame.scale, sourceHeight * frame.scale);
  return canvas;
}

// Register the official seat against the larger illustration. Alternate
// paintings and differently posed portraits must pass the same pixel tests.
export function detailedSeatPortrait(document, portrait, illustration, focus) {
  const width = portrait.naturalWidth, height = portrait.naturalHeight;
  if (illustration.naturalWidth < width * 1.12 || illustration.naturalHeight < height * 1.12) return;
  const sample = sampleArtwork(document, illustration);
  const body = { x: width * .10, y: height * .27, width: width * .80, height: height * .60 };
  const reference = referencePixels(document, portrait, body);
  if (!sample || !reference) return;
  const reduction = sample.width / illustration.naturalWidth;
  const match = matchFrame(sample, reference, undefined, body.width * reduction * 1.12);
  if (!match || match.error > Math.min(19, reference.errorLimit * .75)) return;
  const scale = match.width / body.width;
  const x = match.x - body.x * scale, y = match.y - body.y * scale;
  // Check the head independently of the clothes and the scenery around it.
  const head = { x: width * .19, y: height * .16, width: width * .62, height: height * .34 };
  const headReference = referencePixels(document, portrait, head);
  if (!headReference) return;
  const check = frameError(sample, headReference, { x: x + head.x * scale, y: y + head.y * scale,
    width: head.width * scale, height: head.height * scale });
  if (check.coverage < .95 || check.error > Math.min(22, headReference.errorLimit * .80)) return;
  const density = scale / reduction;
  const originalX = x / reduction, originalY = y * illustration.naturalHeight / sample.height;
  const originalWidth = width * density, originalHeight = height * density;
  let cropX = originalX, cropY = originalY, cropWidth = originalWidth;
  let framedFocus = focus;
  const top = focus ? mobileSeatLayout(document, portrait, true).top : 0;
  if (focus) {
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
  ctx.drawImage(portrait, originalX - cropX, originalY - cropY, originalWidth, originalHeight);
  // Keep the native silhouette above the card. Inside it the registered
  // painting can extend beyond the old, tightly cropped seat portrait.
  if (focus) ctx.fillRect(0, Math.round(top * cropWidth / width), canvas.width, canvas.height);
  ctx.globalCompositeOperation = 'source-atop';
  ctx.drawImage(illustration, -cropX, -cropY);
  return { canvas, focus: framedFocus };
}
