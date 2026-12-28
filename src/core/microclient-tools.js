import { CORE_VERSION } from './version.js';
import { BETA, EDITION } from './distribution.js';
import { feedbackAccountId, feedbackRandomId } from './feedback.js';

const marketKeys = ['marketAutoUpdate', 'marketOnlyUninstalled'];
const pluginActions = ['enable', 'reload', 'rollback', 'uninstall', 'restoreBuiltin'];
const validId = /^[a-z][a-z0-9.-]{0,63}$/;

export function connectMicroclientTools({ win, scope, manager, settings, getAccount, observeVerification }) {
  const session = feedbackRandomId(win, 16);
  const inbox = settings.namespace(BETA ? 'feedback-inbox-beta' : 'feedback-inbox');
  let grant;
  if (BETA) scope.add(observeVerification(value => { grant = value.grant; }));
  let sequence = 0;
  const request = async ({ operation, session: expected, args = [] }) => {
    if (scope.closed || (operation !== 'snapshot' && expected !== session)) throw new Error('游戏页已切换，请重试。');
    const [key, value] = args;
    if (operation === 'snapshot') {
      return { session, ...(BETA && { grant }), sequence: ++sequence, version: `${CORE_VERSION}-${EDITION}`, account: getAccount(), plugins: manager.list(),
        issues: [...manager.loadIssues].map(([id, issue]) => [id, { message: issue.message }]),
        bundledIssues: [...manager.bundledInstallIssues.keys()], builtins: [...manager.builtins.keys()],
        storageError: manager.storageError,
        preferences: Object.fromEntries(marketKeys.map(name => [name, settings.get(name, true)])) };
    }
    if (operation === 'install') { await manager.install(key, { updateOnly: value === true }); return; }
    if (operation === 'requestPendingPermission' && typeof key === 'string' && validId.test(key) &&
        typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)) {
      return manager.requestPendingPermission(key, value);
    }
    if (pluginActions.includes(operation) && typeof key === 'string' && validId.test(key)) {
      await manager[operation](key, value === true); return;
    }
    if (operation === 'preference' && marketKeys.includes(key) && typeof value === 'boolean') return settings.set(key, value);
    if (operation === 'mail-read' || operation === 'mail-write') {
      const [kind, owner] = typeof key === 'string' ? key.split(':') : [];
      const account = feedbackAccountId(getAccount()?.id);
      if (args[2] !== account || !(BETA ? ['token', 'seen', 'web-token', 'web-seen'] : ['token','seen']).includes(kind) || (owner !== 'guest' && owner !== account) || key !== `${kind}:${owner}`) {
        throw new Error('当前游戏账号已切换。');
      }
      if (operation === 'mail-read') return inbox.get(key, value);
      if ((kind === 'token' || kind === 'web-token') && typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)) {
        const previous = inbox.get(key);
        return typeof previous === 'string' && /^[a-f0-9]{64}$/.test(previous) ? previous : inbox.set(key, value);
      }
      if ((kind === 'seen' || kind === 'web-seen') && Number.isSafeInteger(value) && value > 0) return inbox.set(key, Math.max(value, Number(inbox.get(key)) || 0));
    }
    throw new Error('未知的游戏页管理操作。');
  };
  win.__SGS_TOOLBOX_MICRO_TOOLS__ = request;
  scope.add(() => { if (win.__SGS_TOOLBOX_MICRO_TOOLS__ === request) delete win.__SGS_TOOLBOX_MICRO_TOOLS__; });
}
