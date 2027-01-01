const guarded = new WeakSet();

// A fully clipped slot can leave Laya's previous submit marked normal while
// WebGL still uses additive blending. Skip empty meshes on our renderers only.
export function guardMobileLayerComposite(renderer) {
  const submit = renderer?._submitSlot;
  if (typeof submit !== 'function' || guarded.has(renderer) || renderer.constructor?.prototype === renderer) return renderer;
  function submitVisibleSlot(graphics, texture, vertices, uvs, indices) {
    if (indices?.length === 0) return;
    return submit.apply(this, arguments);
  }
  if (Reflect.set(renderer, '_submitSlot', submitVisibleSlot)) guarded.add(renderer);
  return renderer;
}
