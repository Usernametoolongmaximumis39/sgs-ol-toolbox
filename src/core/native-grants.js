import { nativeCapabilities, nativePermissionsFor, nativeTiming } from '../shared/native-permissions.js';
import { createPermissionApi } from '../shared/permission-api.js';

// The caller supplies only a digest-verified page package. Never read policy
// from manifest flags, an import, or a market's claim about its author.
export const trustedAutoKey = '@trusted-auto-allow';
export const nativeKey = pkg => '@native-grants:' + pkg.sha256;
export function trustedAuto(store, settings) {
  if (store?.authorizedDigest) return store.trustedAutoAllow !== false;
  let failed = false;
  const enabled = settings.get(trustedAutoKey, true, () => { failed = true; });
  return !failed && enabled === true;
}
const validState = state => ['allow', 'ask', 'deny', 'auto'].includes(state);

function savedStates(pkg, store, settings, writing = false) {
  const { id } = pkg.manifest;
  let failed = false;
  const saved = store?.authorizedDigest ? store.permissionStates?.(id, pkg.sha256) :
    settings.get(nativeKey(pkg), {}, error => {
      // An inaccessible or damaged policy is not a fresh installation.
      if (writing) throw error;
      failed = true;
    });
  return Object.fromEntries(nativePermissionsFor(id).map(key =>
    [key, failed ? 'deny' : validState(saved?.[key]) ? saved[key] : 'auto']));
}

export function writeNativePermission(pkg, settings, name, state) {
  if (!nativePermissionsFor(pkg.manifest.id).includes(name) || !validState(state)) throw Error('此插件没有该权限或选项无效。');
  const updated = { ...savedStates(pkg, null, settings, true), [name]: state };
  if (state === 'auto') delete updated[name];
  settings.set(nativeKey(pkg), updated);
}

export function nativeAccess(pkg, { store, settings, ui, current, changed, recordOnly = false } = {}) {
  const { manifest, sha256 } = pkg;
  const { id } = manifest;
  const names = nativePermissionsFor(id);
  const rules = savedStates(pkg, store, settings);
  const auto = trustedAuto(store, settings);
  const once = new Set(), requests = new Map(), dismissed = new Set();
  const timing = name => nativeTiming(id, manifest.version, name);
  const panel = names.filter(name => timing(name) === 'panel');
  const notify = names.includes('notify') && timing('notify') === 'notify';
  // The upgrade guard invokes only recordOnly on its two pinned recorders.
  // That context has neither the plugin UI nor the notification service.
  const silentRecorder = recordOnly && (id === 'ledger' || id === 'appearances');
  const required = names.filter(name => timing(name) === 'startup' && !(silentRecorder && name === 'notify'));
  const abort = new AbortController();
  const state = name => once.has(name) ? 'once' : rules[name];
  const allowed = name => names.includes(name) && (once.has(name) || rules[name] === 'allow' || rules[name] === 'auto' && auto);
  const status = name => !names.includes(name) ? 'undeclared' : allowed(name) ? 'granted' :
    rules[name] === 'deny' ? 'denied' : 'prompt';
  const fresh = () => {
    if (trustedAuto(store, settings) !== auto) return false;
    const live = savedStates(pkg, store, settings);
    return names.every(name => live[name] === rules[name]);
  };
  // Native plugins with direct page access need their unmediated permissions
  // before executing. Don't start a partial script or retry a declined action.
  const blocked = () => required.find(name => rules[name] === 'deny') || required.find(name => !allowed(name));
  const active = () => !abort.signal.aborted && current?.();
  async function ask(name, reason) {
    if (!active() || !fresh()) return false;
    const desktop = !!store?.authorizedDigest;
    const owner = desktop ? store : ui;
    const decision = await owner?.requestPluginPermission?.({
      trusted: true, manifest: { ...manifest, permissions: names }, sha256, name,
      reason: typeof reason === 'string' ? reason.slice(0, 160) : '', signal: abort.signal,
    });
    if (!active()) return false;
    if (decision === 'allow' || decision === 'deny') {
      if (desktop) {
        if (savedStates(pkg, store, settings)[name] !== decision) return false;
      } else {
        if (!fresh()) return false;
        writeNativePermission(pkg, settings, name, decision);
      }
      rules[name] = decision;
    } else if (decision === 'once' && fresh()) once.add(name);
    else { dismissed.add(name); return false; }
    if (!fresh()) return false;
    changed?.();
    return allowed(name);
  }
  function request(name, reason, interactive = false) {
    if (!active() || !fresh()) return Promise.resolve(false);
    if (status(name) !== 'prompt') return Promise.resolve(allowed(name));
    if (requests.has(name)) return requests.get(name);
    if (!interactive && dismissed.has(name)) return Promise.resolve(false);
    const result = ask(name, reason).finally(() => requests.delete(name));
    requests.set(name, result);
    return result;
  }
  const api = createPermissionApi(names, nativeCapabilities,
    name => active() && fresh() ? status(name) : 'denied',
    (name, reason) => request(name, reason, timing(name) === 'action'));
  function info(enabled) {
    const missing = enabled && blocked();
    return { trusted: true, sha256, permissions: names,
      permissionStates: Object.fromEntries(names.map(name => [name, state(name)])),
      permissionPending: missing && status(missing) === 'prompt' ? missing : undefined,
      permissionDenied: missing && status(missing) === 'denied' ? missing : undefined,
    };
  }
  function wrapNotify(deliver, scope) {
    if (!notify || !deliver) return deliver;
    return (...args) => {
      if (scope.closed || !active() || !fresh() || status('notify') === 'denied') return () => {};
      if (allowed('notify')) return deliver(...args);
      // Do not replay a backlog of old notifications after a decision.
      if (requests.has('notify')) return () => {};
      let cancelled = false, stop;
      request('notify', '此插件有一条新的提醒。').then(ok => {
        if (ok && !cancelled && !scope.closed && active()) stop = deliver(...args);
      }).catch(() => {});
      return () => { cancelled = true; if (typeof stop === 'function') stop(); };
    };
  }
  function renderPanel(container, render, scope) {
    if (!active() || scope.closed || !fresh()) return;
    const needs = panel.filter(name => !allowed(name));
    if (!needs.length) return render();
    let closed = false, cleanup;
    const alive = () => !closed && active() && !scope.closed;
    const message = text => { if (alive()) container.textContent = text; };
    async function show() {
      for (const name of needs) {
        if (!alive()) return;
        const label = nativeCapabilities[name][0];
        message('正在确认「' + label + '」权限…');
        if (!await request(name, '打开此面板需要「' + label + '」权限。', true)) {
          message('未获得「' + label + '」权限，可在插件的「更多操作 → 权限管理」中调整。');
          return;
        }
      }
      if (alive()) { container.textContent = ''; cleanup = render(); }
    }
    show().catch(error => message('面板打开失败。' + error.message));
    return () => { closed = true; cleanup?.(); };
  }
  return {
    pkg, api, auto, info, blocked, fresh, request, wrapNotify, renderPanel,
    close() { abort.abort(); },
  };
}
