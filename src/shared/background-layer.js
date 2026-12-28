export function findBackgroundLayer(stage) {
  const queue = stage ? [stage] : [];
  for (let i = 0; i < queue.length && i < 4000; i++) {
    const node = queue[i];
    if (!node || node.destroyed) continue;
    if (node.bgSprite && typeof node.updateBgSize === 'function' && typeof node.bgLoadComplete === 'function'
      && typeof node.SetBgLiveEffect === 'function') return node;
    if (Array.isArray(node._children)) queue.push(...node._children);
  }
  return null;
}

export const backgroundImageMethod = layer => typeof layer.st === 'function' ? 'st'
  : typeof layer.tt === 'function' ? 'tt' : 'O';
export const backgroundBoneMethod = layer => typeof layer.Li === 'function' ? 'Li'
  : typeof layer.Ci === 'function' ? 'Ci' : 'wt';
