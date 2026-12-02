const pixelBudget = 8 * 1024 * 1024;

export function limitedAtlasScale(pixels, budget = pixelBudget) {
  return Math.min(1, Math.sqrt(budget / pixels));
}

export function seatAtlasScales(pages, focusPage) {
  const pixels = pages.reduce((sum, page) => sum + page.width * page.height, 0);
  const focus = pages.find(page => page.name === focusPage);
  if (!focus || pages.length === 1 || pixels <= pixelBudget) return pages.map(() => limitedAtlasScale(pixels));
  // Give the page that paints the face its original detail where possible.
  // The other pages share the remaining budget for the body and effects.
  const area = focus.width * focus.height;
  const reserved = Math.min(area, Math.max(pixelBudget * .6, pixelBudget * area / pixels));
  return pages.map(page => page === focus ? limitedAtlasScale(area, reserved)
    : limitedAtlasScale(pixels - area, pixelBudget - reserved));
}

export function resizeAtlasPage(doc, image, scale) {
  if (scale >= 1) return image;
  const canvas = doc.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.floor(image.naturalHeight * scale));
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}
