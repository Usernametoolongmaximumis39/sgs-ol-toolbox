// Format B only. Format A and older encodings live in the private reader.
export const GRID = 16, REPEATS = 5, TEXELS = 8;
function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let j = 0; j < 8; j++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
// B0..BF: two bits of version major, then two bits of observation status.
// Next two bytes hold minor (4 bits) and patch (12 bits), followed by CRC-32/ISO-HDLC.
export function packWatermark({ coreVersion, scriptStatus }) {
  const bytes = new Uint8Array(7);
  const view = new DataView(bytes.buffer);
  const match = /^(0|[1-3])\.(0|[1-9]\d?)\.(0|[1-9]\d{0,3})$/.exec(coreVersion);
  const version = match && +match[2] < 16 && +match[3] < 4096
    ? (+match[1] << 16) | (+match[2] << 12) | +match[3] : 0x3ffff;
  const status = scriptStatus === 'clear' ? 1 : scriptStatus === 'unknown' ? 2 : 0;
  bytes[0] = 0xb0 | ((version >>> 16) << 2) | status;
  view.setUint16(1, version & 0xffff);
  view.setUint32(3, crc32(bytes.subarray(0, 3)));
  return bytes;
}

// Each half of the tile contains the complete packet and pilots. Each symbol
// has opposite polarity in the other half. Random permutations separate the
// observations in both axes and keep the sum exactly zero for any packet.
function makeLayout() {
  let seed = 0x3bc4517d;
  const next = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed >>> 0; };
  const polarity = Uint8Array.from({ length: 128 }, () => next() & 1);
  const order = new Uint16Array(GRID * GRID);
  for (let half = 0; half < 2; half++) {
    const slots = Uint8Array.from(polarity, (_, i) => i);
    for (let i = slots.length - 1; i > 0; i--) {
      const j = next() % (i + 1);
      [slots[i], slots[j]] = [slots[j], slots[i]];
    }
    for (let i = 0; i < slots.length; i++) {
      const y = i >> 3, x = (i & 7) * 2 + ((y & 1) ^ half), slot = slots[i];
      order[y * GRID + x] = slot * 2 + (polarity[slot] ^ half);
    }
  }
  return order;
}
const layout = makeLayout();

// Biorthogonal length-eight Walsh word, one nibble per word. Sixteen
// reserved sites per half and the known high nibble B provide synchronization.
function walsh(nibble, chip) {
  let bits = nibble & chip;
  bits ^= bits >> 2;
  return ((bits ^ (bits >> 1) ^ (nibble >> 3)) & 1) === 0 ? 1 : -1;
}
export function watermarkPattern(fields) {
  const bytes = packWatermark(fields);
  return Int8Array.from(layout, entry => {
    const slot = entry >>> 1;
    const byte = bytes[slot >> 4] || 0;
    const nibble = slot & 8 ? byte & 15 : byte >>> 4;
    const symbol = slot < bytes.length * 16 ? walsh(nibble, slot & 7) : 1;
    return entry & 1 ? -symbol : symbol;
  });
}
export function texturePixels(nodes) {
  const side = GRID * TEXELS, rgba = new Uint8ClampedArray(side * side * 4);
  // A flat center gives JPEG chroma samples an area of consistent sign.
  // The cosine joins both plateaus with zero slope.
  const weights = Array.from({ length: TEXELS }, (_, i) => {
    const phase = (i + 0.5) / TEXELS;
    const t = Math.max(0, Math.min(1, (phase - 0.15) / 0.70));
    return (1 - Math.cos(Math.PI * t)) / 2;
  });
  const at = (x, y) => nodes[(y & (GRID - 1)) * GRID + (x & (GRID - 1))];
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const xx = x >> 3, yy = y >> 3, sx = weights[x & 7], sy = weights[y & 7];
    const a = at(xx, yy) * (1 - sx) + at(xx + 1, yy) * sx;
    const b = at(xx, yy + 1) * (1 - sx) + at(xx + 1, yy + 1) * sx;
    const v = (1 + a * (1 - sy) + b * sy) * 0.5;
    // With difference blending, green stays identical; all adjustments are
    // bounded even on black or saturated pixels. The balanced message varies
    // about a small constant red/blue offset. There is no gray veil.
    const i = (y * side + x) * 4;
    rgba[i] = Math.round(1 - v); rgba[i + 1] = 0;
    rgba[i + 2] = Math.round(3 * v); rgba[i + 3] = 255;
  }
  return rgba;
}
