// Native packages also run on older cores without a permissions facade.
// Keep already-authorized actions synchronous (file pickers, clipboard, links).
export function requestNative(ctx, name, reason, run) {
  const alive = () => !ctx.scope?.closed && !ctx.scope?.signal?.aborted;
  if (!alive()) return false;
  const api = ctx.permissions;
  if (api == null || api.has?.(name) === true) return run();
  if (typeof api.request !== 'function') return false;
  return Promise.resolve(api.request(name, reason)).then(granted => {
    if (granted !== true || !alive() || ctx.permissions !== api || api.has?.(name) === false) return false;
    return run();
  });
}
