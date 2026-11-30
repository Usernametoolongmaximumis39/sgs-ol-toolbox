const stalledFrameGap = 1000 / 30;
const fallbackFrameGap = 1000 / 60 - 1;

export function createBackgroundFrames(win) {
  let stage, loop, descriptor, timer;

  function stop() {
    if (!stage) return;
    win.clearInterval(timer);
    if (stage._loop === loop) {
      if (descriptor) Object.defineProperty(stage, '_loop', descriptor);
      else delete stage._loop;
    }
    stage = loop = descriptor = null;
  }

  function update(enabled) {
    const next = enabled ? win.Laya?.stage : null;
    if (next === stage && stage?._loop === loop) return;
    stop();
    if (typeof next?._loop !== 'function') return;
    const own = Object.getOwnPropertyDescriptor(next, '_loop');
    if (own ? !own.writable : !Object.isExtensible(next)) return;
    let lastNative = win.performance.now(), lastFrame = lastNative;
    let recovering = false;
    const current = next._loop;
    const mayRender = () => win.document.visibilityState === 'visible' &&
      next.renderingEnabled !== false && next.frameRate !== 'sleep';
    const wrapped = function (...args) {
      const now = win.performance.now();
      const recoveringBeforeFrame = recovering && mayRender();
      if (!recoveringBeforeFrame || now - lastNative < stalledFrameGap) recovering = false;
      lastNative = now;
      if (recoveringBeforeFrame && now - lastFrame < fallbackFrameGap) return;
      lastFrame = now;
      return current.apply(this, args);
    };
    try { next._loop = wrapped; } catch (_) { return; }
    if (next._loop !== wrapped) return;
    stage = next;
    loop = wrapped;
    descriptor = own;
    // Electron 10 can keep a guest document visible while starving its
    // compositor callbacks. Fill the gap using Laya's existing frame entry point.
    timer = win.setInterval(() => {
      if (next._loop !== wrapped || !mayRender()) return;
      const now = win.performance.now();
      if (now - lastNative >= stalledFrameGap) recovering = true;
      if (!recovering || now - lastFrame < fallbackFrameGap) return;
      lastFrame = now;
      current.call(next);
    }, 8);
  }

  return { update, stop };
}
