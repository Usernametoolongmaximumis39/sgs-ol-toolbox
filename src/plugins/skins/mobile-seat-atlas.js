import { attachmentFrame } from './spine-layout.js';

// Repacking one complete layer remains limited to eight Mi-texels.
const width = 2048, height = 4096;
const gutter = 1;

// Allocate a strip of shelves by descending height. Keep the layout
// deterministic, and decline oversized or unusually fragmented atlases.
export function packSeatRegions(regions, boost) {
  if (!regions.length || !(boost > 0 && boost <= 1)) return;
  const items = regions.map(part => {
    const fraction = Math.max(part.minimum, Math.min(1, part.priority * boost));
    return { part, w: Math.ceil(part.sw * fraction), h: Math.ceil(part.sh * fraction) };
  });
  items.sort((a, b) => b.h - a.h || b.w - a.w);
  let bottom = 0;
  const shelves = [];
  for (const item of items) {
    if (!(item.w > 0 && item.h > 0)) return;
    const w = item.w + 2 * gutter, h = item.h + 2 * gutter;
    if (w > width) return;
    let row;
    for (const shelf of shelves) {
      if (shelf.x + w <= width && (!row || shelf.x > row.x)) row = shelf;
    }
    if (!row) {
      if (bottom + h > height) return;
      shelves.push(row = { x: 0, y: bottom });
      bottom += h;
    }
    item.x = row.x + gutter;
    item.y = row.y + gutter;
    row.x += w;
  }
  return { items, width, height: bottom };
}

function idlePriorities(spine, data, animation, rotation, face) {
  const priorities = new Map(), pose = new spine.Skeleton(data);
  for (const phase of [0, .25, .5, .75]) {
    pose.setToSetupPose();
    animation.apply(pose, -1, phase * animation.duration, false, null, 1, spine.MixBlend.setup, spine.MixDirection.mixIn);
    pose.updateWorldTransform();
    for (const slot of pose.slots) {
      const attachment = slot.getAttachment();
      if (slot.data.blendMode || !attachment?.region || slot.color.a * attachment.color.a < .25) continue;
      const box = attachmentFrame(spine, slot, rotation);
      if (!box) continue;
      const dx = Math.max(box.x - face.right, face.left - box.x - box.width, 0);
      const dy = Math.max(box.y - face.bottom, face.top - box.y - box.height, 0);
      const near = Math.hypot(dx, dy) <= face.width * 1.25;
      const detail = Math.max(box.width, box.height) <= face.width * 4;
      const priority = (near ? 1 : .7) * (detail ? 1 : .65);
      priorities.set(attachment.region, Math.max(priority, priorities.get(attachment.region) ?? 0));
    }
  }
  return priorities;
}

export function planSeatAtlas(spine, data, animation, rotation, face, pages, scales, spare = 0) {
  if (!face?.page || Math.min(...scales) >= .6 || Math.max(...scales) < 1) return;
  const priorities = idlePriorities(spine, data, animation, rotation, face);
  const parts = new Map();
  for (const skin of data.skins) for (const { slotIndex, attachment } of skin.getAttachments()) {
    const r = attachment.region;
    if (!r || !attachment.uvs) continue;
    // Blinks, expressions and substitutions can fall between sampled poses.
    // Keep every attachment of the identified slot at its original density.
    const landmark = Number.isInteger(face.slotIndex) && slotIndex === face.slotIndex;
    if (parts.has(r)) {
      parts.get(r).attachments.add(attachment);
      if (landmark) {
        parts.get(r).minimum = 1;
        parts.get(r).landmark = true;
      }
      continue;
    }
    const index = pages.indexOf(r.page);
    if (index < 0 || parts.size >= 2048) return;
    const rotated = r.degrees === 90 || r.degrees === 270;
    const sx = Math.round(r.u * r.page.width), sy = Math.round(r.v * r.page.height);
    const sw = rotated ? r.height : r.width, sh = rotated ? r.width : r.height;
    if (![sx, sy, sw, sh].every(Number.isInteger) || sx < 0 || sy < 0 || sw < 1 || sh < 1 ||
        sx + sw > r.page.width || sy + sh > r.page.height) return;
    // A page shared with the head may also hold unique action frames.
    // Never fund idle upgrades by reducing other attachments.
    const priority = priorities.get(r) ?? 0;
    const minimum = landmark ? 1 : scales[index];
    parts.set(r, { r, attachments: new Set([attachment]), sx, sy, sw, sh, minimum, priority,
      original: scales[index], landmark });
  }
  if (!parts.size) return;
  const regions = Array.from(parts.values());
  // Some Spine runtimes encode 270-degree regions differently. Verify
  // the final, clipped UVs, including every attachment sharing a region.
  for (const { r, sx, sy, sw, sh, attachments } of regions) for (const { uvs } of attachments) {
    for (let i = 0; i < uvs.length; i += 2) {
      const u = uvs[i] * r.page.width - sx, v = uvs[i + 1] * r.page.height - sy;
      if (!(u >= -.001 && u <= sw + .001 && v >= -.001 && v <= sh + .001)) return;
    }
  }
  for (const boost of [1, .9, .8, .7, .6, .5, .4]) {
    if (!regions.some(p => p.priority * boost > p.minimum + .12)) break;
    const plan = packSeatRegions(regions, boost);
    if (plan) return plan;
  }
  // Dense sheets have no packing space. Keep all original pages intact
  // and promote only visible, undersampled normal-blend attachments using
  // the unused portion of the two layers' combined texture budget.
  if (spare < width * 16 || pages.some(p => p.name === 'seat.png')) return;
  const refocused = face.anchorPage && face.anchorPage !== face.page;
  const wanted = regions.filter(p => p.priority > p.minimum + .1 || refocused && p.landmark && p.original < 1);
  for (const priority of [.4, .7, 1, Infinity]) {
    for (const boost of [1, .85, .7, .6, .5, .4]) {
      const items = wanted.filter(p => p.landmark || p.priority >= priority && p.priority * boost > p.original + .1);
      const plan = packSeatRegions(items, boost);
      if (plan && plan.width * plan.height <= spare) return { ...plan, extra: true };
    }
  }
}

export function seatAtlasCanvas(doc, plan) {
  const canvas = doc.createElement('canvas');
  canvas.width = plan.width;
  canvas.height = plan.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingQuality = 'high';
  return {
    canvas,
    add(page, image) {
      for (const { part, x, y, w, h } of plan.items) {
        const { r, sx, sy, sw, sh } = part;
        if (page === r.page) ctx.drawImage(image, sx, sy, sw, sh, x, y, w, h);
      }
    },
    bind(texture) {
      // UVs here have already been rotated, clipped and untrimmed by Spine.
      // Apply only a page-space affine map; never touch weighted vertices.
      const page = { width: plan.width, height: plan.height, texture, name: 'seat.png' };
      for (const { part, x, y, w, h } of plan.items) {
        const { r, attachments, sx, sy, sw, sh } = part;
        for (const a of attachments) {
          const uv = a.uvs.slice();
          for (let i = 0; i < uv.length; i += 2) {
            uv[i] = (x + (uv[i] * r.page.width - sx) * w / sw) / page.width;
            uv[i + 1] = (y + (uv[i + 1] * r.page.height - sy) * h / sh) / page.height;
          }
          a.uvs = uv;
        }
        r.page = page;
        r.texture = texture;
        r.x = x;
        r.y = y;
        r.u = x / page.width;
        r.v = y / page.height;
        r.u2 = (x + w) / page.width;
        r.v2 = (y + h) / page.height;
      }
      return page.name;
    },
  };
}
