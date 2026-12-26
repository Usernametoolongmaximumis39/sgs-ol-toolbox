import { requestNative } from '../../shared/request-native.js';

// The reward run, clipboard monitor and shop timer all live in one instance.
// A cancelled background prompt stays quiet until the user re-enables it.
export function createRewardPermissions(ctx) {
  const pending = new Map(), dismissed = new Set();
  const has = name => !ctx.scope.signal.aborted &&
    (ctx.permissions == null || ctx.permissions.has?.(name) === true);
  const blocked = name => !has(name) && (dismissed.has(name) || ctx.permissions?.status?.(name) === 'denied');
  function request(name, reason) {
    if (has(name)) return true;
    if (blocked(name)) return false;
    if (pending.has(name)) return pending.get(name);
    const task = Promise.resolve(requestNative(ctx, name, reason, () => true)).catch(() => false).then(allowed => {
      pending.delete(name);
      if (!allowed) dismissed.add(name);
      return allowed;
    });
    pending.set(name, task);
    return task;
  }
  return { has, blocked, request, retry: name => dismissed.delete(name) };
}

export const spendReason = '按当前设置使用砍树道具或消耗地主豆。仅在允许发财树代购时，缺少道具可每次最多花费 200 元宝。';
