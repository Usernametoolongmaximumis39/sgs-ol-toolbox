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

export const spendReason = '福利领奖会使用已有斧子，缺少时按游戏定价自动购买一把，可能消耗元宝。商店按所选商品消耗地主豆、银两或公会令牌。';
