import { publicUserCode } from '../shared/public-sync-account.js';
import { profileKeys } from '../shared/microclient-settings.js';
import { ResourceScope } from './resources.js';
import { Settings } from './storage.js';

const migrated = 'sgstoolbox:microclientPreferencesMigratedV1';
const common = profileKeys('');
function legacyValues(local, owns, marker) {
  if (!local || local.getItem(marker) !== null) return;
  // Unqualified values belong to the first identified player only. Explicitly
  // account-keyed options are still recoverable for other players in this tab.
  const first = local.getItem(migrated) === null;
  const entries = {};
  for (let i = 0; i < local.length; i++) {
    const key = local.key(i);
    if (!owns(key) || (!first && common(key))) continue;
    const value = local.getItem(key);
    try { JSON.parse(value); } catch { continue; }
    if (value !== null) entries[key] = value;
  }
  return entries;
}

// Overlay only the Settings interface. The game's Storage, cookies, IndexedDB
// and all non-preference keys keep their original Electron partition.
export async function openUserSettings({ win, scope, local, code, report }) {
  const owns = profileKeys(code);
  const request = win.__SGS_TOOLBOX_USER_SETTINGS__;
  let binding, initial;
  if (code) {
    try {
      const marker = migrated + ':' + code;
      const legacy = legacyValues(local, owns, marker);
      const opened = await request({ action: 'open', code, legacy });
      if (scope.closed) return;
      binding = opened.binding;
      initial = opened.values;
      if (legacy) {
        local.setItem(migrated, '1');
        local.setItem(marker, '1');
      }
    } catch (error) { report(error); }
  }
  const values = new Map(Object.entries(initial || {}));
  let enumeration;
  const keys = () => {
    if (enumeration) return enumeration;
    const result = Array.from(values.keys());
    for (let i = 0; i < (local?.length || 0); i++) {
      const key = local.key(i);
      if (!owns(key)) result.push(key);
    }
    // Account record migrations enumerate length/key(i) synchronously.
    // Keep a single snapshot for that pass, not one origin scan per key.
    enumeration = result;
    Promise.resolve().then(() => { enumeration = undefined; });
    return enumeration;
  };
  const update = (key, value) => {
    enumeration = undefined;
    if (value === null) values.delete(key);
    else values.set(key, value);
  };
  const write = (key, value) => {
    if (scope.closed) return;
    if (!owns(key)) {
      enumeration = undefined;
      return value === null ? local.removeItem(key) : local.setItem(key, value);
    }
    if ((values.get(key) ?? null) === value) return;
    update(key, value);
    if (binding) void request({ action: 'set', binding, key, value }).catch(report);
  };
  const settings = new Settings({
    get length() { return keys().length; },
    key: index => keys()[index] ?? null,
    getItem: key => owns(key) ? values.get(key) ?? null : local?.getItem(key) ?? null,
    setItem: (key, value) => write(key, String(value)),
    removeItem: key => write(key, null),
  });
  if (binding) scope.listen(win, 'message', event => {
    if (event.source !== win || event.origin !== win.location.origin || event.data?.type !== 'sgs-toolbox-user-settings-changed') return;
    const change = event.data.change;
    if (change?.binding !== binding || !owns(change.key) || !(change.value === null || typeof change.value === 'string')) return;
    update(change.key, change.value);
    settings.changed(change.key);
  });
  return settings;
}

// Keep native capture alive while the account changes. Recreate only the
// settings consumers, including plugins which read their options once at init.
export function watchUserSettings({ win, scope, local, game, getAccount, journal, sceneWatch, mount }) {
  let child, current, resolved = false;
  return new Promise((resolve, reject) => {
    scope.add(() => { child?.dispose(); resolve(null); });
    async function switchTo(code) {
      current = code;
      child?.dispose();
      const session = child = new ResourceScope();
      let notify, warning;
      const report = error => {
        if (session.closed) return;
        warning = '账号设置未能保存到本机，已保留原数据。' + error.message;
        notify?.(warning);
      };
      try {
        const settings = await openUserSettings({ win, scope: session, local, code, report });
        if (session.closed) return;
        const api = await mount(session, settings);
        if (session.closed) return;
        notify = api?.shell?.notify;
        if (warning) notify?.(warning);
        resolved = true;
        resolve(api);
      } catch (error) {
        if (session.closed) return;
        session.dispose();
        if (!resolved) reject(error);
        else win.console.error('[工具箱微端] 切换账号设置失败', error);
      }
    }
    function check() {
      if (scope.closed) return;
      // Only the verified main connection or native self can name a profile.
      // A journal event is a wake-up signal, never an arbitrary packet ID.
      const code = publicUserCode(game.getLoginAccount()?.id) || publicUserCode(getAccount().id);
      if (code && code !== current) void switchTo(code);
    }
    scope.add(journal.subscribe(event => { if (event.type === 'ClientLoginRep') check(); }));
    scope.add(sceneWatch.watch(check, 500, true));
    check();
    // Slow login and offline diagnostics still get a shell. Until the game
    // identifies the player no profile is read, created or modified.
    scope.timeout(() => { if (current === undefined) void switchTo(''); }, 1500);
  });
}
