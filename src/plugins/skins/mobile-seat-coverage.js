// Use the registered character and background together. A foreground prop
// can fill a gap that no background-only crop could cover. Keep a spread of
// candidates instead of spending all readbacks on adjacent camera positions.
export function compositeCrops(candidates, losses, width, height) {
  const ranked = candidates.map((camera, i) => {
    const loss = losses[i];
    return { camera, loss, cost: camera.score + loss.area * 12 + loss.edge * .95 };
  }).filter(item => item.loss.area <= .16).sort((a, b) => a.cost - b.cost);
  const out = [];
  for (const { camera } of ranked) {
    if (out.some(p => Math.abs(p.scale / camera.scale - 1) < .04 &&
      Math.abs(p.x - camera.x) * camera.scale < width * .035 &&
      Math.abs(p.y - camera.y) * camera.scale < height * .035)) continue;
    out.push(camera);
    if (out.length === 5) break;
  }
  const fullest = ranked.reduce((best, item) => !best || best.loss.area > item.loss.area ? item : best, null);
  if (fullest && !out.includes(fullest.camera)) out.push(fullest.camera);
  return out;
}

// Distinguish marginal gaps from an empty card or missing central artwork.
// A transparent seam through the face cannot be repaired with edge colours.
export function mobileSeatLoss({ width, height, data }) {
  let area = 0, middle = 0, run = 0, longest = 0;
  const left = width * .21, right = width * .79, top = height * .16, bottom = height * .81;
  for (let y = 0; y < height; y++) {
    run = 0;
    for (let x = 0; x < width; x++) {
      const alpha = data[(y * width + x) * 4 + 3];
      if (alpha >= 250) { run = 0; continue; }
      area += 255 - alpha;
      if (x >= left && x < right && y >= top && y < bottom) {
        middle += 255 - alpha;
        if (alpha < 128) longest = Math.max(longest, ++run);
        else run = 0;
      }
    }
  }
  const total = width * height * 255;
  return { area: area / total, center: middle / total, longest: longest / width };
}

// A broad strip is more conspicuous than a corner of the same area. Move
// the view into the scenery where room remains above the entire face.
export function insetTopStrip(camera, face, height, pixels) {
  const room = height * .48 + (face.top - camera.y) * camera.scale;
  if (room < 1 || !pixels) return;
  const { width: w, height: h, data } = pixels;
  let rows = 0;
  while (rows < h * .08) {
    let missing = 0;
    for (let x = 0; x < w; x++) if (data[(rows * w + x) * 4 + 3] < 128) missing++;
    if (missing < w * .45) break;
    rows++;
  }
  if (rows < 2 || rows >= h * .08) return;
  const shift = Math.min(room, (rows + 1) * height / h);
  return { ...camera, y: camera.y + shift / camera.scale };
}

// Build a tiny opaque continuation from the background alone. Only visible
// through missing pixels. No duplicate face and no moving the two rigs apart.
export function edgeColours({ width, height, data }) {
  const pixels = new Uint8ClampedArray(data);
  const queue = new Uint32Array(width * height);
  let n = 0;
  for (let i = 0; i < queue.length; i++) {
    const solid = pixels[4 * i + 3] >= 224;
    pixels[4 * i + 3] = solid ? 255 : 0;
    if (solid) queue[n++] = i;
  }
  if (n < queue.length * .25) return;
  function extend(from, to) {
    if (pixels[to * 4 + 3]) return;
    for (let c = 0; c < 4; c++) pixels[to * 4 + c] = pixels[from * 4 + c];
    queue[n++] = to;
  }
  for (let i = 0; i < n; i++) {
    const j = queue[i];
    if (j >= width) extend(j, j - width);
    if (j + width < queue.length) extend(j, j + width);
    if (j % width) extend(j, j - 1);
    if ((j + 1) % width) extend(j, j + 1);
  }
  return pixels;
}

export function createSeatBacking(win, laya, sample) {
  if (!sample || !laya.Texture || !win.document) return;
  const pixels = edgeColours(sample);
  if (!pixels) return;
  const canvas = win.document.createElement('canvas');
  canvas.width = sample.width;
  canvas.height = sample.height;
  const context = canvas.getContext('2d');
  if (!context) return;
  sample.data.set(pixels);
  context.putImageData(sample, 0, 0);
  const bitmap = new laya.Texture2D(canvas.width, canvas.height, undefined, false);
  try {
    bitmap.loadImageSource(canvas, true);
    const texture = new laya.Texture(bitmap);
    return { texture, dispose() { texture.destroy(); bitmap.destroy(); } };
  } catch {
    bitmap.destroy();
  }
}
