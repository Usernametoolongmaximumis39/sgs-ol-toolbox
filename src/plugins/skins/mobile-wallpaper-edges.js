// At an even texel boundary, a one-pixel gutter shares a mip-1 sample
// with the nearest two-pixel block of the neighbouring region. Restrict
// readback to large ordinary background quads with one such neighbour.
function bounds(region) {
  const { x, y, width, height, degrees } = region;
  return degrees === 90 || degrees === 270 ? [x, y, height, width] : [x, y, width, height];
}

function candidate(region, peers) {
  const rect = bounds(region), [x, y, width, height] = rect;
  const page = region.page;
  if (!rect.every(Number.isInteger) || Math.min(width, height) < 128 || Math.max(width, height) < 512 ||
      x < 0 || y < 0 || x + width > page.width || y + height > page.height) return;
  let edge;
  for (const horizontal of [true, false]) for (const start of [true, false]) {
    const length = horizontal ? width : height, left = horizontal ? x : y;
    const line = (horizontal ? y : x) + (start ? 0 : horizontal ? height : width);
    if (length < 512 || line % 2 || line < 2 || line + 2 > (horizontal ? page.height : page.width)) continue;
    const adjacent = peers.some(([u, v, w, h]) => {
      const limit = (horizontal ? v : u) + (start ? horizontal ? h : w : 0);
      const lo = horizontal ? u : v, hi = lo + (horizontal ? w : h);
      return limit === line + (start ? -1 : 1) && Math.min(left + length, hi) - Math.max(left, lo) >= length * .75;
    });
    if (!adjacent) continue;
    if (edge) return;
    edge = { rect, horizontal, start, length, line, left };
  }
  return edge;
}

// Inspect one ten-texel strip, ordered from the adjacent sprite through
// the gutter to eight inner texels. Never cut a painted pixel or a corner.
function transparentRun(canvas, image, edge) {
  const { horizontal, start, length, line, left } = edge;
  const first = line - (start ? 2 : 8);
  const width = canvas.width = horizontal ? length : 10;
  const height = canvas.height = horizontal ? 10 : length;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  ctx.drawImage(image, horizontal ? left : first, horizontal ? first : left, width, height, 0, 0, width, height);
  const bytes = ctx.getImageData(0, 0, width, height).data;
  if (bytes.length !== width * height * 4) return;
  function alpha(i, offset) {
    const j = start ? offset : 9 - offset;
    return bytes[(horizontal ? j * width + i : i * width + j) * 4 + 3];
  }
  let lo = 0, hi = 0, begin = 0;
  for (let i = 0; i <= length; i++) {
    let clear = i < length;
    for (let j = 1; j < 10 && clear; j++) clear = alpha(i, j) === 0;
    if (clear) continue;
    if (i - begin > hi - lo) { lo = begin; hi = i; }
    begin = i + 1;
  }
  if (hi - lo < length * .75) return;
  let opaque = 0;
  for (let i = lo; i < hi; i++) if (alpha(i, 0) >= 128) opaque++;
  if (opaque >= (hi - lo) * .8) return { ...edge, lo: lo + 4, hi: hi - 4 };
}

// Split the original affine quad into a grid and omit one transparent
// strip two texels deep. Derive UVs and local vertices from the same
// page coordinates so packed rotation, trim, slot colour and motion stay
// intact. Do not modify the region or any shared texture or mip level.
function clippedQuad(spine, source, edge) {
  const { region, offset, uvs } = source;
  if (offset?.length !== 8 || uvs?.length !== 8 || !offset.every(Number.isFinite)) return;
  const { rect: [x, y, w, h], horizontal, start, lo, hi } = edge;
  const page = region.page, corners = new Map();
  for (let i = 0; i < 8; i += 2) {
    const u = uvs[i] * page.width - x, v = uvs[i + 1] * page.height - y;
    if ((u !== 0 && u !== w) || (v !== 0 && v !== h)) return;
    corners.set((u ? 1 : 0) + (v ? 2 : 0), i);
  }
  if (corners.size !== 4) return;
  const a = corners.get(0), b = corners.get(1), c = corners.get(2);
  const xs = horizontal ? [0, lo, hi, w] : [0, start ? 2 : w - 2, w];
  const ys = horizontal ? [0, start ? 2 : h - 2, h] : [0, lo, hi, h];
  const vertices = [], coords = [], triangles = [];
  for (const v of ys) for (const u of xs) {
    for (let k = 0; k < 2; k++) {
      const origin = offset[a + k];
      vertices.push(origin + (offset[b + k] - origin) * u / w + (offset[c + k] - origin) * v / h);
    }
    coords.push((x + u) / page.width, (y + v) / page.height);
  }
  for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) {
    if ((horizontal ? i : j) === 1 && (horizontal ? j : i) === (start ? 0 : 1)) continue;
    const p = j * xs.length + i;
    triangles.push(p, p + 1, p + xs.length + 1, p + xs.length + 1, p + xs.length, p);
  }
  const mesh = new spine.MeshAttachment(source.name);
  mesh.path = source.path;
  mesh.region = region;
  mesh.color.setFromColor(source.color);
  mesh.worldVerticesLength = vertices.length;
  mesh.vertices = new Float32Array(vertices);
  mesh.uvs = new Float32Array(coords);
  mesh.triangles = triangles;
  return mesh;
}

// Run only on full-size, mipmapped wallpaper background pages before
// building the actor. All caches and substitutions belong to this load.
export function prepareWallpaperEdges(spine, data, page, image, atlas, doc) {
  if (!spine?.MeshAttachment || !spine.RegionAttachment || !data?.skins || !atlas?.regions ||
      image.naturalWidth !== page.width || image.naturalHeight !== page.height) return;
  const peers = atlas.regions.filter(region => region.page === page).map(bounds);
  if (peers.length > 2048) return;
  const scanned = new Map(), changes = [];
  let canvas;
  for (const skin of data.skins) {
    if (typeof skin.setAttachment !== 'function') continue;
    for (const { attachment, slotIndex, name } of skin.getAttachments()) {
      const region = attachment.region;
      if (!(attachment instanceof spine.RegionAttachment) || region?.page !== page ||
          data.slots[slotIndex].blendMode !== 0) continue;
      if (!scanned.has(region)) {
        const edge = candidate(region, peers);
        scanned.set(region, edge && transparentRun(canvas ??= doc.createElement('canvas'), image, edge));
      }
      const edge = scanned.get(region);
      if (!edge) continue;
      const mesh = clippedQuad(spine, attachment, edge);
      if (mesh) changes.push({ skin, slotIndex, name, mesh });
    }
  }
  for (const { skin, slotIndex, name, mesh } of changes) skin.setAttachment(slotIndex, name, mesh);
}
