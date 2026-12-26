import { requestNative } from '../../shared/request-native.js';

export const canUpload = ctx => !ctx.scope.signal.aborted && (ctx.permissions == null || ctx.permissions.has?.('upload') === true);

export async function permitReport(ctx, reason) {
  try {
    if (await requestNative(ctx, 'upload', reason, () => canUpload(ctx))) return;
  } catch { /* No receipt or blacklist action without authorization. */ }
  throw Error('未允许上传数据，未提交举报。');
}

// A dismissed background lookup must not prompt again at every table.
// A later explicit report can still request access.
export function warningPermission(ctx) {
  let asked = false;
  return async () => {
    if (canUpload(ctx)) return true;
    if (asked) return false;
    asked = true;
    return requestNative(ctx, 'upload',
      '开局查询举报提醒会发送同桌玩家的用户码摘要。主动提交举报还会发送双方资料和对局录像，山河图提交战法。',
      () => canUpload(ctx));
  };
}
