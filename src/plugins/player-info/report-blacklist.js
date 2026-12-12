import { nativeSeat } from '../../core/seat.js';
import { findNativeListenerOwner } from '../../shared/native-manager.js';
import { publicUserCode } from '../../shared/public-sync-account.js';
import { read } from '../../shared/safe-read.js';

function friends(ctx) {
  return findNativeListenerOwner(read(() => ctx.game.getServerProxy()),
    ['FsCAddFriendsNtf', 'FsCUpdateUserfriendinfoNtf', 'CfriendOperatorfriendRep'],
    owner => typeof owner?.IsInBlackFriendsList === 'function');
}

// Classic's profile action takes NickNameForLocal, not a display label, remark
// or account ID. Refuse ambiguous names even when the warning itself is valid.
function localName(ui) {
  const seat = nativeSeat(ui), user = seat?.PlayerInfo ?? seat?.playerInfo;
  return user?.NickNameForLocal ?? user?.Nickname ?? user?.NickName;
}

function matches(ctx, manager, ui, code, name) {
  const seat = nativeSeat(ui), user = seat?.PlayerInfo ?? seat?.playerInfo;
  if (!code || seat?.IsFull === false || seat?.IsHide || seat?.IsRobot || user?.IsRobot || user?.IsAnthropomorphicRobot
    || user?.IsProtectRobot || user?.IsProtectNickRobot || publicUserCode(String(user?.ClientId ?? user?.clientId)) !== code
    || typeof name !== 'string' || !name.trim() || name.includes('\0') || localName(ui) !== name) return false;
  const seats = ctx.game.getSeatUIs();
  if (!seats.includes(ui) || seats.some(item => item !== ui && localName(item) === name)) return false;
  // The friend list's byte-sized friendID is unrelated to the user code.
  const known = manager.GetFriendByNickName?.(name)?.userData?.ClientId;
  return !known || publicUserCode(String(known)) === code;
}

// A card can be shown without any report permissions or public warnings.
export function blacklistedCode(ctx, ui, id) {
  return read(() => {
    const code = publicUserCode(String(id)), name = localName(ui), manager = friends(ctx);
    return name && manager?.IsInBlackFriendsList(name) && matches(ctx, manager, ui, code, name) ? code : null;
  });
}

export function createBlacklist(ctx, refresh) {
  const pending = new Set();
  ctx.scope.add(() => pending.clear());
  const prompt = text => read(() => ctx.game.getDispatcher().ShowTextPrompt(text));
  const proxy = () => read(() => ctx.game.getServerProxy());
  return function action(ui, id, current) {
    const code = publicUserCode(String(id));
    const name = read(() => localName(ui));
    const key = read(() => ctx.native.account().id) + ':' + code;
    const valid = manager => !ctx.scope.signal.aborted && ctx.window.location?.hostname === 'web.sanguosha.com'
      && read(current) && read(() => matches(ctx, manager, ui, code, name));
    return {
      get status() {
        const manager = friends(ctx);
        if (!manager || !valid(manager)) return 'unavailable';
        if (read(() => manager.IsInBlackFriendsList(name))) return 'blocked';
        if (pending.has(key)) return 'pending';
        return typeof manager.BecomeBlackFriend === 'function' ? '' : 'unavailable';
      },
      run() {
        if (ctx.scope.signal.aborted || pending.has(key)) return;
        const manager = friends(ctx);
        if (!manager) return prompt('游戏好友列表尚未就绪，请稍后再试。');
        if (!valid(manager)) return prompt('无法确认当前玩家，未拉黑。请在游戏资料中核对。');
        try {
          if (manager.IsInBlackFriendsList(name)) { refresh?.(); return prompt('该玩家已在游戏黑名单中'); }
          const relation = findNativeListenerOwner(proxy(), ['CcDbsMarriageDetailRep', 'DbsSsccMarriageStatusNtf'],
            owner => typeof owner?.CheckCanDeleteFriend === 'function');
          // Checking an incoming proposal via the menu can itself reject it.
          if (relation?.seekMarryList?.some(item => item.FromNickname === name))
            return prompt('请先在游戏内处理该玩家的求亲请求。');
          if (relation && !relation.CheckCanDeleteFriend(name)) return;
          pending.add(key);
          manager.BecomeBlackFriend(name);
        } catch {
          pending.delete(key);
          return prompt('无法调用游戏拉黑功能，请在游戏好友列表中核对。');
        }
        // The game owns capacity checks, the operation and its result prompts.
        // Only a positive native membership check means the operation succeeded.
        let remaining = 12;
        function check() {
          if (!valid(manager)) { pending.delete(key); return; }
          if (read(() => manager.IsInBlackFriendsList(name)) || !remaining--) {
            pending.delete(key);
            refresh?.();
          } else ctx.scope.timeout(check, 400);
        }
        refresh?.();
        check();
      },
    };
  };
}
