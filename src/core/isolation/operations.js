import { createControlledOperations } from './controlled.js';
import { readNativeAccount } from '../plugin-native.js';

// Lengths are UTF-16 code units, as in the worker protocol. Allow tabs and
// LF/CRLF in exported text, but never directional overrides or broken UTF-16.
const unsafe = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u061c\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff\ud800-\udfff]|\r(?!\n)/u;
const text = (value, max) => typeof value === 'string' && value.length <= max && !unsafe.test(value);
const label = value => text(value, 64) && !/[\r\n\t]/.test(value) ? value : '';
const filename = value => typeof value === 'string' && value.length <= 64
  && /^[a-zA-Z0-9_\-\u3400-\u9fff][a-zA-Z0-9_ \-\u3400-\u9fff]*\.txt$/.test(value)
  && !/ \.txt$|^(?:con|prn|aux|nul|com\d|lpt\d)\.txt$/i.test(value);

function gameState(game) {
  const raw = game.getScene();
  const inGame = game.isInGame();
  if (typeof inGame !== 'boolean') return false;
  const name = raw?.SceneName || raw?.sceneName || raw?.name;
  let scene = 'unknown';
  if (inGame) scene = 'game';
  else if (typeof name === 'string') {
    if (/(?:^|\.)LoginScene$/.test(name)) scene = 'login';
    else if (/(?:^|\.)HallScene$/.test(name)) scene = 'hall';
    else if (/(?:^|\.)(?:TableScene|RoomScene)$/.test(name)) scene = 'room';
  }
  return { scene, inGame };
}

function publicId(value) {
  if (Number.isSafeInteger(value) && value > 0) return String(value);
  return typeof value === 'string' && /^[1-9]\d{0,19}$/.test(value) ? value : '';
}

// Reuse the core's logout and reconnect rules. Narrow the two native models
// before the native adapter can coerce a non-scalar or spread a login record.
function accountProjection(game) {
  const { id, nickname } = readNativeAccount({ game: {
    getClass: key => game.getClass?.(key),
    getServerProxy: () => game.getServerProxy?.(),
    getSelf() {
      const self = game.getSelf();
      return { ClientId: publicId(self?.ClientId ?? self?.clientId),
        NickName: label(self?.NickName || self?.Nickname || self?.nickname) };
    },
    getLoginAccount() {
      const login = game.getLoginAccount?.();
      return { id: publicId(login?.id), nickname: label(login?.nickname) };
    },
  } });
  return { id, nickname };
}

function appearance(themes) {
  const { id, tokens } = themes.current;
  const scheme = tokens?.scheme;
  const selected = themes.list().find(theme => theme.id === id);
  return { scheme: scheme === 'dark' || scheme === 'light' ? scheme : '', name: label(selected?.name) };
}

function download({ window: win, document }, scope, valid, file, content) {
  const link = document.createElement('a');
  link.download = file;
  const url = win.URL.createObjectURL(new win.Blob([content], { type: 'text/plain;charset=utf-8' }));
  const release = scope.add(() => win.URL.revokeObjectURL(url));
  try {
    link.href = url;
    if (!valid()) { release(); return false; }
    link.click();
    // Keep the URL alive long enough for the browser to start the download.
    if (scope.timeout(release, 1000) === undefined) release();
    return true;
  } catch {
    release();
    return false;
  }
}

// runtime.js verifies grants, rate limits and panel gestures before dispatch.
// No exceptions, native objects, URLs or cleanup handles may cross this seam.
export function createOperations({ context, manifest, sha256, scope, current }) {
  const valid = () => !scope.closed && current() === true;
  const controlled = createControlledOperations({ context, scope, manifest, sha256, valid,
    account: () => accountProjection(context.game) });
  let dismiss;
  return async (name, args, gesture) => {
    try {
      if (!Array.isArray(args) || !Array.isArray(manifest.permissions) || !manifest.permissions.includes(name) || !valid()) return false;
      let result;
      switch (name) {
        case 'game': result = !args.length && gameState(context.game); break;
        case 'account': result = !args.length && accountProjection(context.game); break;
        case 'appearance': result = !args.length && appearance(context.themes); break;
        case 'notify': {
          const [message] = args;
          if (args.length !== 1 || !text(message, 160) || !message.trim() || /[\r\n\t]/.test(message)
            || typeof manifest.id !== 'string' || !/^[a-z][a-z0-9.-]{0,63}$/.test(manifest.id)) return false;
          dismiss?.();
          if (!valid()) return false;
          const close = context.notify('【隔离插件 · ' + manifest.id + '】' + message.trim());
          dismiss = typeof close === 'function' ? scope.add(close) : undefined;
          result = true;
          break;
        }
        case 'clipboard':
          if (args.length !== 1 || !text(args[0], 4096) || !args[0]) return false;
          await context.window.navigator.clipboard.writeText(args[0]);
          result = true;
          break;
        case 'files':
          if (args.length !== 2 || !filename(args[0]) || !text(args[1], 16384)) return false;
          result = download(context, scope, valid, args[0], args[1]);
          break;
        default: result = await controlled(name, args, gesture);
      }
      return valid() && result;
    } catch { return false; }
  };
}
