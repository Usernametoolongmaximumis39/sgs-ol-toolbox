// Laya uses 16-bit draw indices. Keep intermediate geometry within that
// range too, and bound the extra buffers retained by each skeleton.
const meshLimit = 65535;
const bufferLimit = 16 * 1024 * 1024;
function oversized() { throw new Error('移动版动画裁剪网格过大'); }

// Spine converts the untrimmed mesh UVs to page UVs using the original size,
// packing offsets and rotation. The omitted transparent margin then points
// into other sprites on that page. Clip triangles in page space once, before
// building armatures. Moving just their UVs would stretch the remaining art.
function clipMesh(mesh, remaining) {
  const { region, uvs, triangles, worldVerticesLength: originalLength } = mesh;
  if (!region?.page || !uvs?.length || originalLength !== uvs.length || !triangles?.length) return 0;
  const { page, width, height, degrees = 0 } = region;
  const turned = degrees === 90 || degrees === 270;
  const left = Math.fround(region.u), top = Math.fround(region.v);
  const right = Math.fround(region.u + (turned ? height : width) / page.width);
  const bottom = Math.fround(region.v + (turned ? width : height) / page.height);
  if (!(right > left && bottom > top)) return 0;
  let outside = false;
  for (let i = 0; i < uvs.length; i += 2) {
    if (uvs[i] < left || uvs[i] > right || uvs[i + 1] < top || uvs[i + 1] > bottom) {
      outside = true;
      break;
    }
  }
  if (!outside) return 0;
  if (originalLength > meshLimit * 2 || triangles.length > meshLimit) oversized();

  // Each new vertex is a fixed interpolation of two earlier vertices.
  // Adjacent triangles share their crossing, even when wound oppositely.
  const points = Array.from(uvs), steps = [];
  let indices = Array.from(triangles);
  function clip(axis, bound, sign) {
    const crossings = new Map(), next = [];
    function crossing(a, b) {
      if (a > b) [a, b] = [b, a];
      const key = a * 65536 + b;
      const cached = crossings.get(key);
      if (cached !== undefined) return cached;
      const start = points[a * 2 + axis], end = points[b * 2 + axis];
      const t = (bound - start) / (end - start);
      const id = points.length / 2;
      if (id >= meshLimit) oversized();
      const other = 1 - axis, x = points[a * 2 + other], y = points[b * 2 + other];
      const value = x + (y - x) * t;
      points.push(axis ? value : bound, axis ? bound : value);
      steps.push(a * 2, b * 2, t);
      crossings.set(key, id);
      return id;
    }
    for (let i = 0; i < indices.length; i += 3) {
      const polygon = [];
      let a = indices[i + 2], da = (points[a * 2 + axis] - bound) * sign;
      for (let j = i; j < i + 3; j++) {
        const b = indices[j], db = (points[b * 2 + axis] - bound) * sign;
        if (da * db < 0) polygon.push(crossing(a, b));
        if (db >= 0) polygon.push(b);
        a = b;
        da = db;
      }
      if (polygon.length >= 3) next.push(polygon[0], polygon[1], polygon[2]);
      if (polygon.length === 4) next.push(polygon[0], polygon[2], polygon[3]);
      if (next.length > meshLimit) oversized();
    }
    indices = next;
  }
  clip(0, left, 1);
  clip(0, right, -1);
  clip(1, top, 1);
  clip(1, bottom, -1);

  // Discard vertices in transparent margins so getBounds and seat framing
  // see the same geometry as Laya. Keep the original rig and deform arrays.
  const output = [], source = [], remap = new Map();
  for (let i = 0; i < indices.length; i++) {
    const id = indices[i];
    if (!remap.has(id)) {
      remap.set(id, source.length);
      source.push(id * 2);
      output.push(points[id * 2], points[id * 2 + 1]);
    }
    indices[i] = remap.get(id);
  }
  const bytes = (points.length + output.length + source.length) * 4 + (steps.length + indices.length) * 8;
  if (bytes > remaining) oversized();
  const world = new Float32Array(points.length);
  mesh.computeWorldVertices = clippedVertices(mesh.computeWorldVertices, originalLength, world,
    new Float64Array(steps), new Uint32Array(source));
  mesh.triangles = indices;
  mesh.uvs = new Float32Array(output);
  mesh.worldVerticesLength = output.length;
  return bytes;
}

// Only this template's mesh is adapted. Spine evaluates the weighted and
// animated source vertices first, including linked meshes and slot deforms.
function clippedVertices(compute, originalLength, world, steps, source) {
  return function (slot, start, count, vertices, offset, stride) {
    compute.call(this, slot, 0, originalLength, world, 0, 2);
    for (let i = 0, j = originalLength; i < steps.length; i += 3, j += 2) {
      const a = steps[i], b = steps[i + 1], t = steps[i + 2];
      world[j] = world[a] + (world[b] - world[a]) * t;
      world[j + 1] = world[a + 1] + (world[b + 1] - world[a + 1]) * t;
    }
    for (let i = start / 2, end = (start + count) / 2; i < end; i++, offset += stride) {
      vertices[offset] = world[source[i]];
      vertices[offset + 1] = world[source[i] + 1];
    }
  };
}

export function prepareMobileAtlasRegions(spine, skeletonData) {
  const visited = new Set();
  let remaining = bufferLimit;
  for (const skin of skeletonData.skins ?? []) {
    for (const { attachment } of skin.getAttachments()) {
      if (attachment instanceof spine.MeshAttachment && !visited.has(attachment)) {
        visited.add(attachment);
        remaining -= clipMesh(attachment, remaining);
      }
    }
  }
}
