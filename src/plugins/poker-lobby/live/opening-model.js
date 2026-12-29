import { openingOrder, thresholds, weightBytes } from './opening-weights.js';

export function pickOpening(candidates, cloud = false) {
  if (!Array.isArray(candidates) || new Set(candidates).size !== candidates.length
    || !candidates.length || !candidates.every(id => openingOrder.includes(id))) return null;
  const best = openingOrder.find(id => candidates.includes(id));
  // 云端连打把孙策放到太史慈之后。训练专窗仍使用原始选将表。
  if (!cloud || best !== 8039) return best;
  const cutoff = openingOrder.indexOf(8031);
  return openingOrder.find((id, i) => i <= cutoff && id !== best && candidates.includes(id)) ?? best;
}

// Only a complete pre-auction hand. Late bottom cards, skill-created
// duplicates and an incomplete suit cannot be scored as a fresh deal.
export function openingFeatures(general, hand) {
  if (!openingOrder.includes(general) || !Array.isArray(hand) || hand.length !== 17) return null;
  const x = new Uint8Array(128), counts = new Uint8Array(18), seen = new Uint8Array(80);
  x[general - 8000] = 32;
  for (const card of hand) {
    const { suit, rank } = card ?? {};
    if (!Number.isInteger(rank) || rank < 3 || rank > 17 || !Number.isInteger(suit)
      || (rank > 15 ? suit !== 5 : suit < 1 || suit > 4) || card.virtual || card.wildSkill || card.hidden) return null;
    const code = (suit - 1) * 16 + rank - 3;
    if (seen[code]) return null;
    seen[code] = 1;
    x[49 + (rank - 3) * 4 + counts[rank]++] = 32;
    if (suit <= 4) x[108 + suit] += 4;
  }
  if (counts[16] && counts[17]) x[113] = 32;
  x[114] = 4 * (counts[15] + 2 * counts[16] + 3 * counts[17]);
  for (let r = 3; r <= 15; r++) {
    const n = counts[r];
    if (n) x[114 + n] += 4;
    if (r <= 10 && n === 1) x[125] += 4;
  }
  for (let level = 1; level <= 3; level++) {
    const goal = [0, 5, 3, 2][level];
    let run = 0;
    for (let r = 3; r <= 14; r++) {
      run = counts[r] >= level ? run + 1 : 0;
      x[118 + level] = Math.max(x[118 + level], run * 4);
      if (run >= goal) x[121 + level] += 4;
    }
  }
  x[126] = x[110] + x[112];
  x[127] = 4 * (counts[14] + counts[15] + counts[16] + counts[17]);
  return x;
}

let network;
function weights() {
  if (network) return network;
  const bytes = Uint8Array.from(atob(weightBytes), c => c.charCodeAt(0));
  if (bytes.length !== 32728) throw Error('开局权重大小有误');
  network = new DataView(bytes.buffer);
  return network;
}

export function auctionEstimate(general, hand) {
  const x = openingFeatures(general, hand);
  if (!x) return null;
  const net = weights();
  let offset = 0, h = Float64Array.from(x, value => value / 32);
  for (const length of [160, 64, 3]) {
    const out = new Float64Array(length);
    for (let i = 0; i < length; i++) {
      const bias = net.getFloat32(offset, true), scale = net.getFloat32(offset + 4, true);
      offset += 8;
      let dot = 0;
      for (let j = 0; j < h.length; j++) dot += h[j] * net.getInt8(offset++);
      const v = dot * scale + bias;
      out[i] = (length === 3 ? 1 : v) / (1 + Math.exp(-v));
    }
    h = out;
  }
  if (!h.every(p => Number.isFinite(p) && p >= 0 && p <= 1)) return null;
  const [lord, after, before] = h;
  return { lord, after, before, gap: lord - (after + before) / 2 };
}

export function openingBid(general, hand, grab) {
  if (typeof grab !== 'boolean') return null;
  try {
    const estimate = auctionEstimate(general, hand);
    return estimate ? estimate.gap > thresholds[Number(grab)] : null;
  } catch {
    return null;
  }
}
