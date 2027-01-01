// An additive slot must see the background in Laya. A transparent readback
// composited over CSS afterwards turns its black texels into dark rectangles.
export function drawMobilePreviewBacking(win, laya, canvas, root) {
  const { width, height } = canvas;
  const style = win.getComputedStyle?.(canvas);
  const outer = style?.getPropertyValue('--sgs-bg').trim() || '#201e1a';
  const inner = style?.getPropertyValue('--sgs-raised').trim() || '#332d23';
  const graphics = root.graphics;
  if (!graphics) return;
  let texture, bitmap;
  function dispose() {
    try { texture?.destroy(); }
    finally { bitmap?.destroy(); }
  }
  if (graphics.drawTexture && laya.Texture2D && laya.Texture && win.document) {
    try {
      const source = win.document.createElement('canvas');
      source.width = width;
      source.height = height;
      const context = source.getContext('2d');
      if (context) {
        // Match .effect-preview-canvas: ellipse at 50% 56%, farthest corner.
        context.scale(width * .5, height * .56);
        const gradient = context.createRadialGradient(1, 1, 0, 1, 1, Math.SQRT2);
        gradient.addColorStop(0, inner);
        gradient.addColorStop(1, outer);
        context.fillStyle = gradient;
        context.fillRect(0, 0, 2, 2);
        bitmap = new laya.Texture2D(width, height, undefined, false);
        bitmap.loadImageSource(source, true);
        texture = new laya.Texture(bitmap);
        graphics.drawTexture(texture, 0, 0, width, height);
        return dispose;
      }
    } catch {
      dispose();
    }
  }
  graphics.drawRect?.(0, 0, width, height, outer);
}
