import { usesRuntimePermissions } from '../../shared/plugin-permissions.js';

export const approvalKey = id => '@isolated-grant:' + id;

// Keep launch permission and remembered choices in one atomic browser write.
// A different package, even one using the same version, starts with no choices.
export function launchGrant(pkg) {
  return usesRuntimePermissions(pkg.manifest) ? { sha256: pkg.sha256, decisions: {} } : pkg.sha256;
}

export function approved(pkg, store, settings) {
  const id = pkg.manifest.id;
  if (store.authorizedDigest) return store.authorizedDigest(id) === pkg.sha256;
  const record = settings.get(approvalKey(id));
  return (usesRuntimePermissions(pkg.manifest) ? record?.sha256 : record) === pkg.sha256;
}

export function remembered(pkg, store, settings) {
  const { id, permissions } = pkg.manifest;
  const record = store.authorizedDigest ? null : settings.get(approvalKey(id));
  const decisions = store.authorizedDigest ? store.permissionStates?.(id, pkg.sha256)
    : record?.sha256 === pkg.sha256 ? record.decisions : null;
  return Object.fromEntries(permissions.map(name => {
    const value = decisions?.[name];
    return [name, value === 'allow' || value === 'deny' ? value : 'ask'];
  }));
}

export function setBrowserPermission(pkg, settings, name, state) {
  const { id, permissions } = pkg.manifest;
  const record = settings.get(approvalKey(id));
  if (!usesRuntimePermissions(pkg.manifest) || record?.sha256 !== pkg.sha256 ||
      !permissions.includes(name) || !['ask', 'allow', 'deny'].includes(state)) throw Error('插件版本或权限已改变，请刷新重试。');
  const decisions = { ...remembered(pkg, {}, settings), [name]: state };
  settings.set(approvalKey(id), { sha256: pkg.sha256, decisions });
}

// A single run owns all temporary grants and dismissals. A package cannot
// reset this book-keeping by editing its QuickJS context or forging messages.
export function permissionSession({ pkg, scope, settings, store, ui, ready, current, changed }) {
  const { manifest, sha256 } = pkg;
  const names = manifest.permissions;
  const once = new Set(), dismissed = new Set();
  const snapshot = remembered(pkg, store, settings);
  let waiting = false;
  const valid = () => {
    if (scope.closed || !current()) return false;
    const live = remembered(pkg, store, settings);
    return names.every(name => snapshot[name] === live[name]);
  };
  const state = name => once.has(name) ? 'once' : snapshot[name];
  const states = () => Object.fromEntries(names.map(name => [name, state(name)]));
  const allowed = name => once.has(name) || snapshot[name] === 'allow';
  async function request({ name, reason }) {
    if (!names.includes(name) || waiting) throw Error('无效的插件权限请求。');
    if (allowed(name)) return 'granted';
    if (state(name) === 'deny') return 'denied';
    if (dismissed.has(name)) return 'prompt';
    waiting = true;
    try {
      // Never block activation, an installation transaction or its rollback
      // on a permission dialog. Only ask after that transaction has succeeded.
      await ready();
      if (!valid()) return 'prompt';
      const owner = store.authorizedDigest ? store : ui;
      const decision = await owner?.requestPluginPermission?.({ manifest, sha256, name, reason, signal: scope.signal });
      if (scope.closed || !current()) return 'prompt';
      if (decision === 'allow' || decision === 'deny') {
        if (store.authorizedDigest) {
          // Only the desktop host can persist a grant. Check its new snapshot.
          if (remembered(pkg, store, settings)[name] !== decision) return 'prompt';
        } else {
          if (!valid()) return 'prompt';
          setBrowserPermission(pkg, settings, name, decision);
        }
        snapshot[name] = decision;
      } else if (decision === 'once' && valid()) {
        once.add(name);
      } else {
        dismissed.add(name);
        return 'prompt';
      }
      if (!valid()) return 'prompt';
      changed();
      return allowed(name) ? 'granted' : 'denied';
    } finally { waiting = false; }
  }
  return { valid, states, request, allowed, ready,
    // Only a genuine panel interaction delivered by the host allows another
    // attempt after Escape. A remembered denial must be changed in settings.
    userAction() { dismissed.clear(); },
  };
}
