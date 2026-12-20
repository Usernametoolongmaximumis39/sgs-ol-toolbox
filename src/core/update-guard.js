import { loadBundledPackages, consolidationDigests } from './bundled-plugins.js';
import { verifyPackage, compilePackage } from './packages.js';
import { createPluginNative } from './plugin-native.js';
import { createGameAdapter } from './game.js';
import { readSavedPackage, Settings } from './storage.js';
import { MICROCLIENT, DEVELOPMENT } from './distribution.js';
import { createMarketConnection, createVersionProbe } from './market-connection.js';
import { CORE_VERSION } from './version.js';
import { watchUpdates } from './update-policy.js';
import { read } from '../shared/safe-read.js';

export function updateGuard(win) {
  const settings = new Settings(read(() => win.localStorage));
  const probe = !DEVELOPMENT && !MICROCLIENT ? createVersionProbe((...args) => win.fetch(...args)) : undefined;
  let observed;
  return {
    probe,
    receipt(version) { observed?.(version); },
    watch(scope, change, initial) {
      observed = watchUpdates({ scope, win, settings, current: CORE_VERSION, change,
        key: 'updatePolicy.v1.' + (DEVELOPMENT ? 'dev' : MICROCLIENT ? 'micro' : 'public'),
        initial,
        // A public version check cannot grant access or clear a login denial.
        check: DEVELOPMENT || MICROCLIENT ? undefined : async () => {
          const client = createMarketConnection(settings, win.fetch.bind(win), undefined, { probe }).get();
          const version = await client.checkCore?.({ reuse: true });
          return version || (await client.getCatalog())?.core?.version;
        },
      });
    },
    record(scope, getLogin, reason, state) {
      const game = createGameAdapter(win, scope, null, { watchScene: false, nativeOnly: true, readLoginAccount: getLogin });
      const reportError = error => { if (error) win.console.warn('[工具箱采集]', error); };
      const message = reason === 'upgrade' ? '发现新版已满30天，请升级工具箱至 ' + state.target + ' 或更高版本并刷新游戏。'
        : reason === 'offline' ? '连续7天未能检测更新，请恢复工具箱核验服务连接。' : '联网核验失败，请重新登录。';
      try { game.getDispatcher()?.ShowTextPrompt?.(message + ' 工具箱仅保留本地采集。'); } catch {}
      let packages;
      try { packages = loadBundledPackages(); } catch (error) { reportError(error); return; }
      // Read the shared store without triggering import or preference migration.
      const shared = MICROCLIENT && typeof win.__SGS_TOOLBOX_SHARED_PLUGINS__ === 'function'
        ? win.__SGS_TOOLBOX_SHARED_PLUGINS__({ action: 'list' }) : null;
      for (const id of ['ledger', 'appearances']) {
        Promise.resolve(shared).then(async snapshot => {
          const saved = snapshot?.entries.find(entry => entry.record.id === id)?.record
            ?? await readSavedPackage(win.indexedDB, id);
          if (scope.closed || saved?.uninstalled || saved?.enabled === false) return;
          const pkg = packages.find(p => p.manifest.id === id) ?? saved?.active;
          if (!pkg || pkg.sha256 !== consolidationDigests[id]) return;
          await verifyPackage(pkg);
          if (scope.closed) return;
          const ctx = { window: win, game, scope, storage: settings.namespace(id), reportError };
          ctx.native = createPluginNative(ctx);
          compilePackage(pkg).recordOnly(ctx);
        }).catch(reportError);
      }
    }
  };
}
