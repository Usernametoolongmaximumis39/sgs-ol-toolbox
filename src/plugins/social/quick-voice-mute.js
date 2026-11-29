import { findNativeListenerOwner } from '../../shared/native-manager.js';
import { read } from '../../shared/safe-read.js';

const QUICK_CHAT_NOTICES = ['SSCQuickChatmsgNtf', 'decodeSSCQuickChatmsgNtf'];
const SKILL_QUICK_CHAT = 2;
const isChatManager = value => typeof value?.quickChatMsgNtf === 'function' && typeof value.IsUserBanChat === 'function';

export function watchQuickVoiceMute({ game, scope, reportError }) {
  let proxy, release;
  function refresh() {
    const next = read(() => game.getServerProxy());
    if (next === proxy || typeof next?.event !== 'function') return;
    release?.();
    proxy = next;
    try {
      release = scope.patch(next, 'event', original => function (...args) {
        const [type, event] = args;
        if (this === next && proxy === next && QUICK_CHAT_NOTICES.includes(type)) {
          // The quick-chat handler plays audio even when its text is already blocked.
          const muted = read(() => {
            const protocol = event?.Protocol;
            const message = protocol?.Data?.ProtoObj || protocol;
            if (message?.id_kind !== SKILL_QUICK_CHAT || typeof message.spokesman !== 'string' || !message.spokesman) return false;
            const chat = findNativeListenerOwner(next, QUICK_CHAT_NOTICES, isChatManager);
            return chat?.IsUserBanChat(message.spokesman) === true;
          });
          if (muted) return true;
        }
        return Reflect.apply(original, this, args);
      });
    } catch (error) { reportError?.(error); }
  }
  function dispose() {
    proxy = null;
    release?.();
    release = null;
  }
  return { refresh, dispose };
}
