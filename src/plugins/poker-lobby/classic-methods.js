// Resolve on the actual receiver. Never retry a request after a native throw.
export const matchMethod = manager => manager?.Wt ?? manager?.Ht ?? manager?.Bt;
// In 2026123005 room.xt starts an ordinary game. Never fall back to it
// when the matching sender belongs to the new pair, even if Ht is missing.
export const readyMethod = (room, manager) => typeof manager?.Wt === 'function'
  ? room?.Ht : room?.xt ?? room?.Ft ?? room?.Zt;
export function openWindow(dispatcher, ...args) {
  return (dispatcher.N ?? dispatcher.A).call(dispatcher, ...args);
}

// In the newer client $ is the click handler, previously the selection setter.
// Choose the pair together so drawing a skill can never simulate a click.
export function skillMethods(item) {
  if (typeof item.it === 'function') return { select: item.it, click: item.$ };
  return { select: item.$, click: item.j };
}
