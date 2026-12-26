import { requestNative } from '../../shared/request-native.js';

export function copyPokerText(ctx, scope, value, reason, success, failure) {
  const account = () => ctx.native?.account?.()?.id;
  let busy = false;
  return async () => {
    if (busy || scope.closed) return;
    const text = value(), owner = account();
    if (!text) return;
    const active = () => !scope.closed && owner === account() && value() === text;
    busy = true;
    try {
      await requestNative(ctx, 'clipboard', reason, async () => {
        if (!active()) return;
        await ctx.window.navigator.clipboard.writeText(text);
        if (active()) ctx.notify?.(success);
      });
    } catch {
      if (active()) ctx.notify?.(failure);
    } finally { busy = false; }
  };
}
