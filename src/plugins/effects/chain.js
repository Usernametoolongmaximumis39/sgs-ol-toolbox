// Plot_tiesuolianhuan contains the scene cast, seat transitions and a separate
// looping state. Only the latter (tiesuo04) keeps the chained seat identifiable.
export function classifyChain(path, name, ani, loop) {
  if (name === 'tiesuo04') return '';
  if (path === 'Plot_tiesuolianhuan') {
    if (loop || ani === 'play4') return '';
    if (ani) return /^play[235]?$/.test(ani) ? 'trick' : '';
    // A legacy tiesuo01 without play2 may be the state marker itself.
    return !name || name === path || name === 'tiesuo' || name === 'tiesuo01Back' || name === 'tiesuo03' ? 'trick' : '';
  }
  if (/^EF_Plot_tiesuo_02_[HLB]$/.test(path)) return loop ? '' : 'trick';
  if (/^(?:EF_Plot_tiesuo|EF_Plot_TSLH)/.test(path) || /^tiesuo0[1-5](?:Back|[HLB])?$/.test(name)) return '';
  if (/(?:^|\/)animate\/game\/skill\/(?:card\/(?:tiesuolianhuan01|TeQuan_tiesuo)|jinnang\/tiesuo_shouji)$/.test(path)) return 'trick';
  if (/(?:^|\/)animate\/game\/skill\/jinnang\/tiesuo02$/.test(path)) return /^play[4-7]$/.test(ani) ? 'trick' : '';
  return null;
}

// The 2D client retains the final frame of the very same skeleton used for the
// opening animation and conduction prompt. Never hide a stationary marker.
export function createChainEffects({ enabled, mask, unmask, patch, read, alive, items, propertyOwner, ready, warn }) {
  const waiting = new Map();
  function detach(node) {
    const finish = waiting.get(node);
    if (!finish) return;
    waiting.delete(node);
    try { if (alive(node)) node.off('stopped', waiting, finish); } catch (error) { warn(error); }
  }
  function inspect(node, playing = false) {
    if (!enabled('trick') || !alive(node)) return false;
    const url = read(() => node.effectUrl || node.EffectUrl);
    if (typeof url !== 'string' || !/(?:^|\/)animate\/game\/skill\/jinnang\/tiesuo02\.sk(?:[?#]|$)/.test(url)) {
      if (waiting.has(node)) detach(node);
      return false;
    }
    const ani = read(() => node.nameOrIndex);
    if (/^play[4-7]$/.test(ani)) {
      detach(node);
      mask(node, 'trick');
    } else if ((ani === 'play' || ani === 'play3') && read(() => node.animateStay) === true && !read(() => node.loop)) {
      if (waiting.has(node)) return true;
      // Laya.AnimationState.playing = 2. A refresh can find an already
      // stopped skeleton, including just after changing an unrelated option.
      const state = read(() => node.player?.state);
      if (!playing && state !== 2) return true;
      if (state === 0 && read(() => node.inited)) return true;
      if (waiting.size >= 32 || typeof read(() => node.once) !== 'function' || typeof read(() => node.off) !== 'function') return true;
      const finish = () => {
        if (waiting.get(node) !== finish) return;
        waiting.delete(node);
        unmask(node);
      };
      waiting.set(node, finish);
      try {
        node.once('stopped', waiting, finish);
        mask(node, 'trick');
      } catch (error) { detach(node); warn(error); }
    }
    return true;
  }
  function watch(node) {
    if (!alive(node) || typeof read(() => node.PlayPromptEffect) !== 'function') return;
    for (const method of ['PlayStateEffect', 'PlayPromptEffect']) {
      patch(propertyOwner(node, method), method, self => inspect(self, true));
    }
    inspect(node);
  }
  function seat(target) {
    if (!enabled('trick')) return;
    for (const node of waiting.keys()) if (!alive(node)) detach(node);
    // updateSeatState adds each new SeatStateEffect before its first playback.
    // This also covers clients that do not expose the BaseEffect class.
    const sprite = read(() => target.stateEffectSprite);
    if (patch(sprite, 'addChild', (_self, [child]) => watch(child))) ready('trick');
    const nodes = new Set(items(read(() => sprite?._children), 32));
    for (const node of items(read(() => target.seatStateAnimateDict), 32)) nodes.add(node);
    for (const node of nodes) watch(node);
  }
  function clear() {
    for (const node of waiting.keys()) detach(node);
  }
  return { seat, inspect, clear };
}
