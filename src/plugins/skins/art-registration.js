const referenceWidth = 36;
const maximumColorError = 39;

export function referencePixels(document, image, box = { x: 0, y: 0, width: image.naturalWidth, height: image.naturalHeight }) {
  const canvas = document.createElement('canvas');
  canvas.width = referenceWidth;
  canvas.height = Math.max(8, Math.round(referenceWidth * box.height / box.width));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  ctx.drawImage(image, box.x, box.y, box.width, box.height, 0, 0, canvas.width, canvas.height);
  const { width, height, data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const pixels = [], mean = [0, 0, 0];
  let totalWeight = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (data[i + 3] < 224) continue;
      // Weigh local details so large areas of sky or mist cannot steer the match.
      const right = i + (x + 1 < width ? 4 : -4);
      const below = i + (y + 1 < height ? width * 4 : -width * 4);
      let contrast = 0;
      for (let channel = 0; channel < 3; channel++) {
        contrast += Math.abs(data[i + channel] - data[right + channel]) +
          Math.abs(data[i + channel] - data[below + channel]);
      }
      const weight = 1 + Math.min(2, contrast / 144);
      pixels.push({ u: (x + .5) / width, v: (y + .5) / height, i, weight });
      for (let channel = 0; channel < 3; channel++) mean[channel] += data[i + channel] * weight;
      totalWeight += weight;
    }
  }
  if (pixels.length < width * height * .85) return;
  const average = mean.map(value => value / totalWeight);
  const flatError = pixels.reduce((sum, { i, weight }) => sum + weight * Math.min(100,
    (Math.abs(data[i] - average[0]) + Math.abs(data[i + 1] - average[1]) + Math.abs(data[i + 2] - average[2])) / 3), 0) / totalWeight;
  return { data, pixels, aspect: box.width / box.height, errorLimit: Math.min(maximumColorError, flatError * .94) };
}

export function frameError(sample, reference, { x, y, width, height }, stride = 1) {
  const colors = reference.data, target = reference.pixels, source = sample.data;
  let error = 0, totalWeight = 0, missing = 0;
  for (let j = 0; j < target.length; j += stride) {
    const { u, v, i, weight } = target[j];
    const sx = Math.floor(x + u * width), sy = Math.floor(y + v * height);
    if (sx < 0 || sy < 0 || sx >= sample.width || sy >= sample.height) {
      error += 100 * weight; totalWeight += weight; missing++;
      continue;
    }
    const k = (sy * sample.width + sx) * 4;
    const delta = (Math.abs(colors[i] - source[k]) + Math.abs(colors[i + 1] - source[k + 1]) +
      Math.abs(colors[i + 2] - source[k + 2])) / 3;
    totalWeight += weight;
    if (source[k + 3] < 224) {
      missing++;
      error += 100 * weight;
    } else error += Math.min(100, delta) * weight;
  }
  return { error: error / totalWeight, coverage: 1 - missing / Math.ceil(target.length / stride) };
}

// Register the original illustration against the painted composite. These coordinates
// are in the reduced render, and get mapped back to the shared skeleton coordinates.
export function fitsSubject(frame, subject) {
  if (!subject) return true;
  const { x, y, width, height } = frame;
  return subject.x >= x + width * .035 && subject.x + subject.width <= x + width * .965 &&
    subject.y >= y + height * .06 && subject.y + subject.height <= y + height * .94 &&
    subject.width <= width * .28 && subject.height <= height * .43;
}

export function matchFrame(sample, reference, subject, minimumWidth, minimumFraction = .22) {
  const maxWidth = Math.min(sample.width, sample.height * reference.aspect);
  let best;
  function consider(x, y, width, stride) {
    const frame = { x, y, width, height: width / reference.aspect };
    if (x < 0 || y < 0 || x + width > sample.width || y + frame.height > sample.height) return;
    if (width < minimumWidth || !fitsSubject(frame, subject)) return;
    const { error, coverage } = frameError(sample, reference, frame, stride);
    if (coverage >= .92 && (!best || error < best.error)) best = { ...frame, error };
  }
  // The coarse grid can contain tens of thousands of frames. All columns
  // share the same row offsets and vice versa. Prepare the stride-7 samples
  // once, retaining their exact order and weights for ties and near-ties.
  const points = reference.pixels.filter((_, i) => i % 7 === 0);
  const count = points.length, colors = reference.data, source = sample.data;
  const totalWeight = points.reduce((sum, point) => sum + point.weight, 0);
  const xs = new Uint32Array((Math.ceil(sample.width / 3) + 1) * count);
  const ys = new Uint32Array(count);
  let bestSum = Infinity;
  function score(offset) {
    let sum = 0, missing = 0;
    for (let j = 0; j < count; j++) {
      const { i, weight } = points[j];
      const k = ys[j] + xs[offset + j];
      if (source[k + 3] < 224) {
        missing++;
        if (1 - missing / count < .92) return;
        sum += 100 * weight;
      } else {
        const delta = (Math.abs(colors[i] - source[k]) + Math.abs(colors[i + 1] - source[k + 1]) +
          Math.abs(colors[i + 2] - source[k + 2])) / 3;
        sum += Math.min(100, delta) * weight;
      }
      // Every remaining term is non-negative. Only a strict improvement wins.
      if (sum >= bestSum) return;
    }
    return sum;
  }
  for (let width = maxWidth; width >= Math.max(12, maxWidth * minimumFraction, minimumWidth); width /= 1.2) {
    const height = width / reference.aspect;
    // All subsequent frames are smaller, regardless of their position.
    if (subject && (subject.width > width * .28 || subject.height > height * .43)) break;
    const maxX = sample.width - width, maxY = sample.height - height;
    if (maxY < 0) continue;
    const step = Math.max(3, width * .105);
    const columns = Math.max(1, Math.ceil(maxX / step)), rows = Math.max(1, Math.ceil(maxY / step));
    for (let column = 0; column <= columns; column++) {
      const x = column * maxX / columns;
      for (let j = 0; j < count; j++) xs[column * count + j] = Math.floor(x + points[j].u * width) * 4;
    }
    for (let row = 0; row <= rows; row++) {
      const y = row * maxY / rows;
      if (y + height > sample.height) continue;
      for (let j = 0; j < count; j++) ys[j] = Math.floor(y + points[j].v * height) * sample.width * 4;
      for (let column = 0; column <= columns; column++) {
        const x = column * maxX / columns;
        if (x + width > sample.width || subject && !fitsSubject({ x, y, width, height }, subject)) continue;
        const sum = score(column * count);
        if (sum === undefined) continue;
        const error = sum / totalWeight;
        if (!best || error < best.error) {
          bestSum = sum;
          best = { x, y, width, height, error };
        }
      }
    }
  }
  if (!best) return;
  for (const fraction of [.054, .018]) {
    const seed = best;
    best = undefined;
    const step = Math.max(.75, seed.width * fraction);
    for (let zoom = -2; zoom <= 2; zoom++) {
      const width = Math.min(maxWidth, seed.width + step * zoom);
      if (width <= 12) continue;
      for (let row = -2; row <= 2; row++) {
        for (let column = -2; column <= 2; column++) {
          const x = Math.max(0, Math.min(sample.width - width, seed.x + step * (column - zoom / 2)));
          const y = Math.max(0, Math.min(sample.height - width / reference.aspect, seed.y + step * (row - zoom / (2 * reference.aspect))));
          consider(x, y, width, fraction > .02 ? 3 : 1);
        }
      }
    }
    best ??= seed;
  }
  return best;
}
