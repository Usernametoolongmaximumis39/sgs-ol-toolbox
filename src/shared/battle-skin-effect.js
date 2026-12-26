// Optional same-page presentation event. Only the side and action cross the
// plugin boundary. No player, effect, settings or callback objects are shared.
const EVENT = 'sgs:before-battle-skin-effect';
const KINDS = ['enter', 'transition', 'attack', 'dodge', 'skill'];

export function isBattleSkinEffectBlocked(ctx, isSelf, kind) {
  const win = ctx.window;
  if (!KINDS.includes(kind) || !win?.CustomEvent || !win.dispatchEvent) return false;
  const side = isSelf === true ? 'self' : isSelf === false ? 'other' : 'unknown';
  try {
    return win.dispatchEvent(new win.CustomEvent(EVENT, { cancelable: true, detail: side + '/' + kind })) === false;
  } catch {
    // A host without usable DOM events keeps the usual standalone behavior.
    return false;
  }
}

export function listenBattleSkinEffect(ctx, shouldBlock) {
  if (!ctx.window?.addEventListener || !ctx.scope?.listen) return;
  return ctx.scope.listen(ctx.window, EVENT, event => {
    const detail = event.detail;
    if (!event.cancelable || typeof detail !== 'string' || detail.length > 24) return;
    const [side, kind, extra] = detail.split('/');
    if (extra !== undefined || !KINDS.includes(kind) || !['self', 'other', 'unknown'].includes(side)) return;
    if (shouldBlock(side === 'unknown' ? undefined : side === 'self', kind)) event.preventDefault();
  });
}
