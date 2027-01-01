import { frameError } from './art-registration.js';

// Some seat cut-outs are rotated relative to the illustration. Fit one
// similarity transform to the whole portrait, never individual body parts.
function coarseTransform(sample, reduction, width, height, pixels, rows) {
  const { width: w, height: h, data } = sample;
  const min = reduction * 1.12, max = Math.min(w / width * 1.35, h / height * 1.4);
  const points = [];
  for (let row = 5; row < rows - 4; row++) {
    for (let col = 2; col < 14; col++) {
      const i = 4 * (row * 16 + col);
      if (pixels[i + 3] > 235) points.push({
        x: width * ((col + .5) / 16 - .5), y: height * ((row + .5) / rows - .5), i,
      });
    }
  }
  if (points.length < 160 || max < min) return;
  const offsets = new Int32Array(points.length);
  const sparse = points.filter((_, i) => i % 7 === 0);
  let best;
  function scan(scale, angle, seed, step, list) {
    if (scale < min || scale > max) return;
    const a = Math.cos(angle) * scale, b = Math.sin(angle) * scale;
    let x0 = 0, y0 = 0, x1 = w - 1, y1 = h - 1;
    // Offsets and the bounds of legal centres are shared by all translations.
    for (let i = 0; i < list.length; i++) {
      const { x, y } = list[i];
      const u = Math.round(a * x - b * y), v = Math.round(b * x + a * y);
      x0 = Math.max(x0, -u);
      y0 = Math.max(y0, -v);
      x1 = Math.min(x1, w - 1 - u);
      y1 = Math.min(y1, h - 1 - v);
      offsets[i] = 4 * (v * w + u);
    }
    if (seed) {
      x0 = Math.max(x0, seed.x - 3 * step);
      x1 = Math.min(x1, seed.x + 3 * step);
      y0 = Math.max(y0, seed.y - 3 * step);
      y1 = Math.min(y1, seed.y + 3 * step);
    }
    let bestSum = (best?.error ?? 40) * list.length * 3;
    for (let y = y0; y <= y1; y += step) for (let x = x0; x <= x1; x += step) {
      const base = 4 * (y * w + x);
      let sum = 0;
      for (let k = 0; k < list.length && sum < bestSum; k++) {
        const j = base + offsets[k], i = list[k].i;
        sum += Math.min(300, Math.abs(pixels[i] - data[j]) + Math.abs(pixels[i + 1] - data[j + 1]) +
          Math.abs(pixels[i + 2] - data[j + 2]));
      }
      if (sum < bestSum) {
        bestSum = sum;
        best = { x, y, scale, angle, error: sum / (3 * list.length) };
      }
    }
  }
  const degree = Math.PI / 180;
  for (let scale = min; scale < max; scale *= 1.17) {
    for (let t = -60; t <= 60; t += 10) scan(scale, t * degree, null, Math.max(3, Math.round(scale * 9)), sparse);
  }
  for (const [zoom, degrees, step] of [[.05, 3, 2], [.02, 1, 1], [.007, .35, 1]]) {
    if (!best) return;
    const seed = best;
    best = undefined;
    for (let z = -2; z <= 2; z++) for (let t = -2; t <= 2; t++) {
      scan(seed.scale * (1 + z * zoom), seed.angle + t * degrees * degree, seed, step, points);
    }
  }
  if (best?.error <= 26) return best;
}

// Refine in source pixels so a small angular error cannot shift the eyes.
function refineTransform(best, { width, height, data }, targets, portraitWidth) {
  function align(x, y, scale, angle) {
    const a = Math.cos(angle) * scale, b = Math.sin(angle) * scale;
    let sum = 0;
    for (let i = 0; i < targets.length; i++) {
      const p = targets[i], sx = Math.floor(x + a * p.x - b * p.y), sy = Math.floor(y + b * p.x + a * p.y);
      const j = 4 * (sy * width + sx);
      if (sx < 0 || sy < 0 || sx >= width || sy >= height || data[j + 3] < 224) sum += 300;
      else sum += Math.min(300, Math.abs(data[j] - p.r) + Math.abs(data[j + 1] - p.g) + Math.abs(data[j + 2] - p.b));
      if (sum >= best.error) return;
    }
    best = { x, y, scale, angle, error: sum };
  }
  for (const step of [.05, .025, .0125, .006, .003, .0015]) {
    const seed = best, delta = step * portraitWidth * seed.scale * .44;
    for (let z = -1; z <= 1; z++) for (let t = -1; t <= 1; t++) {
      for (let r = -1; r <= 1; r++) for (let c = -1; c <= 1; c++) {
        align(seed.x + c * delta, seed.y + r * delta, seed.scale * (1 + z * step), seed.angle + t * step);
      }
    }
  }
  return best;
}

// A larger file can contain a soft painting. Compare the aligned seat and
// the original at the same display width before accepting the replacement.
function seatDetail(ctx, image, width, height) {
  const size = ctx.canvas.width;
  ctx.clearRect(0, 0, size, ctx.canvas.height);
  ctx.drawImage(image, 0, 0, size, height * size / width);
  const { data } = ctx.getImageData(0, 0, size, ctx.canvas.height);
  const light = i => data[i] * .299 + data[i + 1] * .587 + data[i + 2] * .114;
  let energy = 0, count = 0;
  const stride = size * 4;
  for (let y = Math.ceil(size * .37); y < ctx.canvas.height - 1; y++) {
    for (let x = Math.ceil(size * .21); x < size * .79; x++) {
      const i = (y * size + x) * 4;
      if (data[i + 3] < 224) continue;
      const edge = 4 * light(i) - light(i - 4) - light(i + 4) - light(i - stride) - light(i + stride);
      energy += edge * edge;
      count++;
    }
  }
  return count ? energy / count : 0;
}

// Extra registration paths must improve the drawing at seat scale. Merely
// increasing the bitmap size can soften details or replace painted edges.
export function improvesSeatDetail(document, portrait, result, minimumRatio = 1.10) {
  const sample = document.createElement('canvas');
  sample.width = 146;
  sample.height = 132;
  const ctx = sample.getContext('2d', { willReadFrequently: true });
  if (!ctx) return false;
  const original = seatDetail(ctx, portrait, portrait.naturalWidth, portrait.naturalHeight);
  const replacement = seatDetail(ctx, result, result.width, result.height);
  return replacement > original * minimumRatio;
}

export function registeredMobilePortrait(document, portrait, illustration, sample, patches) {
  const { naturalWidth: width, naturalHeight: height } = portrait;
  const { naturalWidth: artWidth, naturalHeight: artHeight } = illustration;
  // Limit readback to a single 8 MiB buffer, and only process seat-shaped inputs.
  if (artWidth * artHeight > 2 * 1024 * 1024 || height / width < 1.65 || height / width > 2) return;
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = Math.round(16 * height / width);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(portrait, 0, 0, canvas.width, canvas.height);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const reduction = sample.width / artWidth;
  const seed = coarseTransform(sample, reduction, width, height, pixels, canvas.height);
  if (!seed) return;
  canvas.width = artWidth;
  canvas.height = artHeight;
  ctx.drawImage(illustration, 0, 0);
  const targets = [];
  for (const [rect, ref] of patches) {
    for (let i = 0; i < ref.pixels.length; i += 7) {
      const p = ref.pixels[i];
      targets.push({ x: rect.x + p.u * rect.width - width / 2, y: rect.y + p.v * rect.height - height / 2,
        r: ref.data[p.i], g: ref.data[p.i + 1], b: ref.data[p.i + 2] });
    }
  }
  const fit = refineTransform({ x: (seed.x + .5) / reduction, y: (seed.y + .5) * artHeight / sample.height,
    scale: seed.scale / reduction, angle: seed.angle, error: Infinity },
  ctx.getImageData(0, 0, artWidth, artHeight), targets, width);
  if (fit.scale < 1.12 || height * fit.scale > 1536) return;
  canvas.width = Math.round(width * fit.scale);
  canvas.height = Math.round(height * fit.scale);
  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(-fit.angle);
  // The gallery may include a thin printed border. Leave its outer pixels
  // to the original seat instead of rotating a bright line across the face.
  const inset = 4, innerWidth = artWidth - 2 * inset, innerHeight = artHeight - 2 * inset;
  ctx.drawImage(illustration, inset, inset, innerWidth, innerHeight,
    inset - fit.x, inset - fit.y, innerWidth, innerHeight);
  ctx.restore();
  // Verify before compositing: a missing patch cannot pass using the old seat.
  const aligned = ctx.getImageData(0, 0, canvas.width, canvas.height);
  for (const [rect, ref, limit, factor, coverage] of patches) {
    const check = frameError(aligned, ref, { x: rect.x * canvas.width / width, y: rect.y * canvas.height / height,
      width: rect.width * canvas.width / width, height: rect.height * canvas.height / height });
    if (check.coverage < coverage || check.error > Math.min(limit, ref.errorLimit * factor)) return;
  }
  const result = document.createElement('canvas');
  result.width = canvas.width;
  result.height = canvas.height;
  const output = result.getContext('2d');
  if (!output) return;
  output.drawImage(portrait, 0, 0, result.width, result.height);
  output.globalCompositeOperation = 'source-atop';
  output.drawImage(canvas, 0, 0);
  if (!improvesSeatDetail(document, portrait, result)) return;
  return result;
}
