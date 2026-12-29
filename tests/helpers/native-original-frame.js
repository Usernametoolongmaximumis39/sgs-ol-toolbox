import { hideNativeOverlays } from '../../src/core/screenshot.js';

// Exercise the same synchronous transaction and cleanup path as the game.
export function originalFrame(ctx) {
  const handlers = new Set();
  ctx.ui ??= {};
  ctx.ui.onOriginalScreenshot = handler => {
    handlers.add(handler);
    return ctx.scope.add(() => handlers.delete(handler));
  };
  return check => {
    const restore = hideNativeOverlays(ctx.window?.Laya?.stage, tx => {
      for (const handler of handlers) handler(tx);
    });
    try { check(); } finally { restore(); }
  };
}
