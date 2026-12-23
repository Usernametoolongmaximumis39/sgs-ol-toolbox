// Resolve on the actual receiver. Never retry a request after a native throw.
export const matchMethod = manager => manager?.Ht ?? manager?.Bt;
export const readyMethod = room => room?.xt ?? room?.Ft ?? room?.Zt;
export function openWindow(dispatcher, ...args) {
  return (dispatcher.N ?? dispatcher.A).call(dispatcher, ...args);
}

// In the newer client $ is the click handler, previously the selection setter.
// Choose the pair together so drawing a skill can never simulate a click.
export function skillMethods(item) {
  if (typeof item.it === 'function') return { select: item.it, click: item.$ };
  return { select: item.$, click: item.j };
}
