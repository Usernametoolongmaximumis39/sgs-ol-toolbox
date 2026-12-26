import { requestNative } from './request-native.js';

// A permission prompt and the system picker can both outlive the view that
// opened them. The caller supplies a stable target or null while unavailable.
export function nativeFilePicker(ctx, field, reason, target) {
  let pending = false, opened;
  const owner = () => ctx.native?.account?.().id;
  const current = request => !ctx.scope.closed && !ctx.scope.signal.aborted &&
    request.account === owner() && request.target != null && request.target === target();
  async function open() {
    if (pending) return;
    const request = { account: owner(), target: target() };
    if (request.target == null) return;
    pending = true;
    opened = undefined;
    try {
      await requestNative(ctx, 'files', reason, () => {
        if (!current(request)) return;
        opened = request;
        field.click();
      });
    } catch (error) {
      if (current(request)) ctx.reportError?.(error);
    } finally { pending = false; }
  }
  function take() {
    const request = opened ?? { account: owner(), target: target() };
    opened = undefined;
    try {
      if (!current(request) || (ctx.permissions != null && ctx.permissions.has?.('files') !== true)) return;
      return field.files?.[0];
    } finally { field.value = ''; }
  }
  return { open, take };
}
