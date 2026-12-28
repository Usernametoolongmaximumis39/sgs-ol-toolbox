import { read } from '../../shared/safe-read.js';
import { detailedSeatPortrait, seatArtworkHeader } from './mobile-portrait-layout.js';

const prepared = new WeakMap();

export function cropPortrait(doc, image, { x, y, width, height }) {
  const canvas = doc.createElement('canvas');
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  canvas.getContext('2d').drawImage(image, x, y, width, height, 0, 0, canvas.width, canvas.height);
  return canvas;
}

// Some seat artists move objects such as birds into the smaller crop. The
// large painting can match the face perfectly but leave only the wing tips
// in the original silhouette. Keep those local differences from the seat.
function retainSeatDetails(doc, seat, canvas) {
  const mask = doc.createElement('canvas');
  const width = mask.width = 36;
  const height = mask.height = Math.round(width * canvas.height / canvas.width);
  const probe = mask.getContext('2d', { willReadFrequently: true });
  probe.imageSmoothingQuality = 'high';
  function colors(image) {
    probe.clearRect(0, 0, width, height);
    probe.drawImage(image, 0, 0, width, height);
    return probe.getImageData(0, 0, width, height).data;
  }
  const original = colors(seat), detail = colors(canvas);
  probe.clearRect(0, 0, width, height);
  // Allow a small registration error at high-contrast edges. Expand each
  // mismatch by three samples so that small objects stay in one piece.
  let different = false;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    if (original[i + 3] < 50) continue;
    let error = 255;
    for (let v = Math.max(0, y - 1); v <= Math.min(height - 1, y + 1); v++) {
      for (let u = Math.max(0, x - 1); u <= Math.min(width - 1, x + 1); u++) {
        const j = (v * width + u) * 4;
        if (detail[j + 3] < 50) continue;
        error = Math.min(error, Math.max(Math.abs(original[i] - detail[j]), Math.abs(original[i + 1] - detail[j + 1]),
          Math.abs(original[i + 2] - detail[j + 2])));
      }
    }
    if (error <= 50) continue;
    different = true;
    probe.globalAlpha = Math.min(1, (error - 50) / 24);
    probe.fillRect(x - 3, y - 3, 7, 7);
  }
  if (!different) return;
  const layer = doc.createElement('canvas');
  layer.width = canvas.width;
  layer.height = canvas.height;
  const brush = layer.getContext('2d');
  brush.drawImage(seat, 0, 0, layer.width, layer.height);
  brush.globalCompositeOperation = 'destination-in';
  brush.drawImage(mask, 0, 0, layer.width, layer.height);
  const ctx = canvas.getContext('2d');
  ctx.globalCompositeOperation = 'source-atop';
  ctx.drawImage(layer, 0, 0);
}

function fitSeat(doc, image, { x, y, width, height }, illustration) {
  if (y < 4 || y > height * .25 || width > 1024 || y > 256) return;
  const crop = cropPortrait(doc, image, { x, y: 0, width, height: height + y });
  const header = seatArtworkHeader(crop.getContext('2d').getImageData(0, 0, width, y + 1));
  // A square crop or a separate strip is ambiguous. Only open a rounded
  // shoulder leading into the opaque body identified by seatPortraitPanel.
  if (!header.hasArtworkAbove || header.top >= y || y - header.top > width * .06) return;
  const detail = illustration && read(() => {
    const canvas = detailedSeatPortrait(doc, image, illustration)?.canvas;
    if (!canvas) return;
    retainSeatDetails(doc, image, canvas);
    const scale = canvas.width / image.naturalWidth;
    return cropPortrait(doc, canvas, { x: x * scale, y: 0, width: width * scale, height: (height + y) * scale });
  });
  return { image: detail ?? crop, top: header.top * (detail ?? crop).height / crop.height };
}

export function yjcmSeatArtwork(doc, image, bounds, seat) {
  const original = seat?.image ?? image;
  if (!prepared.has(original)) prepared.set(original, read(() =>
    fitSeat(doc, original, seat?.seatBounds ?? bounds, seat && image)));
  return prepared.get(original);
}
