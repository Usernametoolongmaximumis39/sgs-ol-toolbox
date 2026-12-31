import { loadBundledPackages, consolidationDigests } from './bundled-plugins.js';
import { verifyPackage, compilePackage, snapshotPackage, classifyPackage } from './packages.js';
import { createPluginNative } from './plugin-native.js';
import { createGameAdapter } from './game.js';
import { readSavedPackage, Settings, betaPluginKey } from './storage.js';
import { MICROCLIENT, DEVELOPMENT, BETA } from './distribution.js';
import { createMarketConnection, createVersionProbe } from './market-connection.js';
import { CORE_VERSION } from './version.js';
import { watchUpdates } from './update-policy.js';
import { nativeAccess, nativeKey, trustedAutoKey } from './native-grants.js';
import { ResourceScope } from './resources.js';
import { read } from '../shared/safe-read.js';
import { versionReceipt } from '../ui/studio/origin.js';

async function browserRecord(win, id) {
  const db = win.indexedDB;
  if (!db) throw Error('无法核对已安装插件的启用状态。');
  const saved = await readSavedPackage(db, id);
  if (DEVELOPMENT) {
    const row = await readSavedPackage(db, '@dev-line/0.7/' + id);
    if (row) return row.profile?.id === id ? row.profile : { enabled: false };
  }
  if (!DEVELOPMENT && id === 'ledger' && !saved?.uninstalled && saved?.enabled !== false) {
    const row = await readSavedPackage(db, betaPluginKey(id));
    if (row?.profile?.id === id) return row.profile;
  }
  return saved;
}

// This path has no interactive manager. Never prompt, remember a one-time
// grant or run top-level package code while waiting for a permission.
function watchRecorders(win, scope, game, settings, packages, reportError) {
  const ids = ['ledger', 'appearances'];
  const bundled = new Map(ids.map(id => [id, packages.find(pkg => pkg.manifest.id === id)]));
  const pending = new Map(), running = new Map(), installed = new Map();
  const policy = { get: (key, fallback) => settings.get(key, fallback, error => { throw error; }) };
  function stop(id) {
    running.get(id)?.dispose();
    running.delete(id);
  }
  scope.add(() => { pending.clear(); ids.forEach(stop); });
  async function check(id, snapshot, request) {
    if (scope.closed || pending.get(id) !== request) return;
    const entry = snapshot?.entries.find(item => item.record.id === id);
    const saved = MICROCLIENT ? entry?.record : await browserRecord(win, id);
    if (saved?.uninstalled || saved?.enabled === false || saved && saved.id !== id) return;
    if (pending.get(id) !== request || scope.closed) return;
    const source = bundled.get(id) ?? saved?.active;
    if (!source) return;
    const pkg = snapshotPackage(source);
    if (pkg.manifest.id !== id || pkg.sha256 !== consolidationDigests[id]) return;
    const current = saved?.active || (!saved?.previous?.builtin && saved?.previous);
    installed.set(id, current?.sha256?.toLowerCase());
    await verifyPackage(pkg);
    if (scope.closed || classifyPackage(pkg) !== 'native') return;
    let store;
    if (MICROCLIENT) {
      if (!entry?.trustedDigest || typeof snapshot.trustedAutoAllow !== 'boolean' ||
          !entry.permissionStates || current?.sha256 !== entry.trustedDigest) return;
      // An installed revision and its bundled recovery copy have independent
      // host grants. A missing grant must not fall through to page storage.
      const permissionStates = (_, hash) => entry.trustedDigest === hash
        ? entry.permissionStates : entry.fallbackPermissions?.[hash];
      if (!permissionStates(id, pkg.sha256)) return;
      store = { authorizedDigest: () => null, trustedAutoAllow: snapshot.trustedAutoAllow, permissionStates };
    }
    // Full can have a different package selected by the user. Don't turn
    // its denied or pending launch into a silent start of the bundled copy.
    if (current && current.sha256.toLowerCase() !== pkg.sha256) {
      const active = snapshotPackage(current);
      if (active.manifest.id !== id) return;
      await verifyPackage(active);
      if (scope.closed || classifyPackage(active) !== 'native' || nativeAccess(active, { settings: policy, store, recordOnly: true }).blocked()) return;
    }
    if (!nativeAccess(pkg, { settings: policy, store, recordOnly: true }).blocked()) return pkg;
  }
  function refresh(selected = ids, invalidate = true) {
    if (scope.closed || !selected.length) return;
    const snapshot = MICROCLIENT ? Promise.resolve().then(() => {
      if (!scope.closed) return win.__SGS_TOOLBOX_SHARED_PLUGINS__({ action: 'list' });
    }) : Promise.resolve();
    for (const id of selected) {
      if (invalidate) stop(id);
      const request = Symbol(id);
      pending.set(id, request);
      snapshot.then(value => check(id, value, request)).then(pkg => {
        if (pending.get(id) !== request || scope.closed) return;
        if (!pkg) return stop(id);
        if (running.has(id)) return;
        const child = new ResourceScope();
        running.set(id, child);
        const ctx = { window: win, game, scope: child, storage: settings.namespace(id), reportError };
        ctx.native = createPluginNative(ctx);
        compilePackage(pkg).recordOnly(ctx);
      }).catch(error => {
        if (pending.get(id) !== request || scope.closed) return;
        stop(id);
        reportError(error);
      });
    }
  }
  if (MICROCLIENT) {
    scope.listen(win, 'message', event => {
      if (event.source !== win || event.origin !== win.location.origin || event.data?.type !== 'sgs-toolbox-shared-plugins-changed') return;
      const id = event.data.reloadId;
      refresh(id ? ids.filter(key => key === id) : ids);
    });
  } else {
    scope.listen(win, 'storage', event => {
      const key = event.key;
      if (!key || key === settings.prefix + trustedAutoKey) refresh();
      else refresh(ids.filter(id => [consolidationDigests[id], installed.get(id)].some(sha256 =>
        sha256 && key === settings.prefix + nativeKey({ sha256 }))));
    });
    // IndexedDB enable/uninstall writes do not generate storage events.
    scope.listen(win, 'focus', () => refresh(ids, false));
    scope.listen(win, 'pageshow', () => refresh(ids, false));
  }
  refresh();
}

// Desktop versions without a native origin bridge still have the same
// read-only version probe as the browser. Share it with the service panel.
function connectDesktopOrigin(win, scope, settings, observed) {
  let pending, last;
  async function readVersion() {
    let checked;
    const remember = (version, response) => {
      checked = versionReceipt(version, response);
    };
    const client = createMarketConnection(settings, win.fetch.bind(win), undefined, {
      onVersion: remember, onCatalog: (value, response) => remember(value?.core?.version, response),
    }).get();
    const version = await client.checkCore?.() || (await client.getCatalog())?.core?.version;
    if (scope.closed) return {};
    if (checked) last = checked;
    return { version, checked };
  }
  const check = () => pending ??= readVersion().finally(() => { pending = null; });
  const bridge = async action => {
    if (scope.closed) return {};
    if (action === 'status') return { checked: last && { ...last } };
    if (action !== 'check') throw Error('无效的版本核对操作');
    const { checked } = await check();
    if (checked && !scope.closed) observed(checked.version);
    return { checked: checked && { ...checked } };
  };
  win.__SGS_TOOLBOX_ORIGIN__ = bridge;
  scope.add(() => {
    if (win.__SGS_TOOLBOX_ORIGIN__ === bridge) delete win.__SGS_TOOLBOX_ORIGIN__;
  });
  return async () => (await check()).version;
}

export function updateGuard(win) {
  const settings = new Settings(read(() => win.localStorage));
  const probe = !DEVELOPMENT && !MICROCLIENT ? createVersionProbe((...args) => win.fetch(...args)) : undefined;
  let observed;
  return {
    probe,
    version(value) { observed?.(value); },
    catalog(value) { observed?.(value?.core?.version); },
    watch(scope, change) {
      const desktop = MICROCLIENT && typeof win.__SGS_TOOLBOX_ORIGIN__ !== 'function' &&
        connectDesktopOrigin(win, scope, settings, version => observed?.(version));
      observed = watchUpdates({ scope, win, settings, current: CORE_VERSION, change,
        beta: BETA, key: 'updatePolicy.v1.' + (DEVELOPMENT ? 'dev' : MICROCLIENT ? (BETA ? 'micro-beta' : 'micro') : BETA ? 'beta' : 'public'),
        async check() {
          if (desktop) return desktop();
          if (MICROCLIENT && typeof win.__SGS_TOOLBOX_ORIGIN__ === 'function') {
            const receipt = (await win.__SGS_TOOLBOX_ORIGIN__('check'))?.checked;
            if (receipt?.network && Math.abs(Date.now() - receipt.at) < 3600000) return receipt.version;
            return;
          }
          const client = createMarketConnection(settings, win.fetch.bind(win), undefined, { probe }).get();
          const version = await client?.checkCore?.({ reuse: true });
          if (version) return version;
          return (await client?.getCatalog())?.core?.version;
        }
      });
    },
    record(scope, getLogin, reason, state, failure) {
      const game = createGameAdapter(win, scope, null, { watchScene: false, nativeOnly: true, readLoginAccount: getLogin });
      const reportError = error => { if (error) win.console.warn('[工具箱采集]', error); };
      const message = reason === 'upgrade' ? '发现新版已满30天，请升级工具箱至 ' + state.target + ' 或更高版本并刷新游戏。'
        : reason === 'offline' ? '连续7天未能检测更新，请恢复市场连接。' : failure || '联网核验失败，正在重试。';
      try { game.getDispatcher()?.ShowTextPrompt?.(message + ' 工具箱仅保留本地采集。'); } catch {}
      let packages;
      try { packages = loadBundledPackages(); } catch (error) { reportError(error); return; }
      watchRecorders(win, scope, game, settings, packages, reportError);
    }
  };
}
