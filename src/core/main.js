import { installRefreshReentry } from './refresh-reentry.js';
import { isRemasteredPage } from './official-entry-page.js';
import { installTouchPreview } from './touch-preview.js';
import { installGameInputPrivacy } from './game-input-privacy.js';
import { BETA, DEVELOPMENT, EDITION, MICROCLIENT } from './distribution.js';
import { createBattleContribution, createDevBattleContribution } from './dev-battle-contribution.js';
import { installMicroCompatibility } from './micro-compatibility.js';
import { installBattleSettlement } from './battle-settlement.js';
import { loadRollbackPackages, fullPluginPanels, localAppearanceSyncPackage, consolidationDigests } from './bundled-plugins.js';
import { registerBundledPackages } from './register-bundled.js';
import { startOwnedRuntime } from './runtime-owner.js';
import { Settings, PackageStore, betaPackageStore } from './storage.js';
import { openUserSettings, watchUserSettings } from './microclient-user-settings.js';
import { guardToolbox } from './access-runtime.js';
import { openAccountRecords } from './account-records.js';
import { MicroclientPackageStore } from './microclient-package-store.js';
import { SessionJournal, installMessageBridge } from './session.js';
import { CardStyleRegistry } from './card-styles.js';
import { BackgroundRegistry } from './backgrounds.js';
import { createAudioSchemes } from './audio-schemes.js';
import { ThemeRegistry } from './themes.js';
import { BUILTIN_THEMES } from './theme-palettes.js';
import { reconcileConsolidatedPlugins } from './consolidated-plugins.js';
import { PluginManager } from './plugins.js';
import { createGameAdapter } from './game.js';
import { createSceneWatch } from './scene-watch.js';
import { createMarketConnection } from './market-connection.js';
import { connectMicroclientTools } from './microclient-tools.js';
import { attachSessionSnapshots } from './snapshots.js';
import { createCardDiagnostics } from './diagnostics.js';
import { watchHandDrag } from './hand-drag.js';
import { watchHandAvailability } from './hand-availability.js';
import { watchSelectionOwners } from './selection-owners.js';
import { installNativeGradeRecovery } from './grade-recovery.js';
import { readNativeGradeDisplay } from './grade-diagnostics.js';
import { createSelectionDiagnostics, selectionAssistState } from './selection-diagnostics.js';
import { createStartupDiagnostics } from './startup-diagnostics.js';
import { createShanheDiagnostics } from './shanhe-diagnostics.js';
import { reconcilePokerPackages } from './dev-poker-packages.js';
import { reconcilePeixiuPackage } from './dev-peixiu-package.js';
import { createShell } from '../ui/shell.js';
import { origin as statsOrigin } from '../shared/stats/endpoint.js';
import { createMatchSessions } from './match-sessions.js';
import { startCoreStats } from './stats/index.js';
import { createOrigin } from '../ui/studio/origin.js';
import { mountStudioFrame } from '../ui/studio/frame.js';
import { feedbackRandomId, postFeedback } from './feedback.js';
import { createInfoSources } from './info-sources.js';
import { trackDeckEvents } from './deck-events.js';
import { createScreenshotController } from './screenshot.js';
import { createMicroclientWatermark } from './microclient-watermark.js';
import { gameViewForScene } from './game-view.js';
import { readNativeAccount } from './plugin-native.js';
import { createDevAppearanceSync, createDevLedgerSync, installLocalAppearanceSyncPackage, syncGameAccountKey } from './dev-appearance-sync.js';
import { createManagedSync } from './managed-sync.js';
import { canUseSyncTest } from './sync-test-access.js';
import { createPreferenceSync } from './sync-preferences.js';
import { openSyncBackupCache } from './sync-backup-cache.js';
import { createPrivateHttpTransport } from './private-sync-http.js';
import { BACKUP_RESTORED, PREFERENCES_RESTORED, SYNC_HISTORY_UPDATED } from '../shared/sync-paths.js';
import { CORE_VERSION } from './version.js';
import { read } from '../shared/safe-read.js';
import { watchNativeVersionChoice } from './ol-entry.js';

import { updateGuard } from './update-guard.js';

export function boot(win = window, mobileSkinPort) {
  if (isRemasteredPage(win)) return Promise.resolve(null);
  let ownsPort = false;
  const ready = startOwnedRuntime(win, EDITION, api => {
    ownsPort = true;
    if (mobileSkinPort) api.scope.add(() => { mobileSkinPort.postMessage({ close: true }); mobileSkinPort.close(); });
    const policy = updateGuard(win);
    return guardToolbox(win, api, (scope, getLogin, code, observeVerification, recoverDownload) =>
      initialize(win, api, mobileSkinPort, scope, getLogin, code, policy, observeVerification, recoverDownload), MICROCLIENT, mobileSkinPort, policy);
  });
  if (!mobileSkinPort) return ready;
  return ready.finally(() => {
    if (!ownsPort) { mobileSkinPort.postMessage({ close: true }); mobileSkinPort.close(); }
  });
}
async function initialize(win, api, mobileSkinPort, scope, getLogin, code, policy, observeVerification, recoverDownload) {
  const startup = createStartupDiagnostics(win, scope, CORE_VERSION);
  if (!MICROCLIENT && installRefreshReentry(win, startup?.trace, scope)) return api;
  installGameInputPrivacy(win, scope);
  // Check the build flags directly at platform-only calls so esbuild can drop
  // their dependencies while bundling the other platform.
  if (typeof __SGS_TOOLBOX_MICROCLIENT__ !== 'undefined' && __SGS_TOOLBOX_MICROCLIENT__) installMicroCompatibility(win, scope);
  else installTouchPreview(win, scope);
  const scheduledMicroclient = MICROCLIENT && Boolean(win.__SGS_TOOLBOX_SECKILL_RESERVATION__);
  const onlyPlugin = DEVELOPMENT && ['daily-rewards', 'effects', 'skins', 'shanhetu', 'themes', 'baisheng', 'appearances', 'seckill', 'gaizhu', 'ledger', 'cli'].includes(win.__SGS_TOOLBOX_DEMO__?.onlyPlugin)
    && win.location?.hostname === '127.0.0.1' ? win.__SGS_TOOLBOX_DEMO__.onlyPlugin : null;
  const local = read(() => win.localStorage), journal = new SessionJournal();
  const diagnostics = createCardDiagnostics({ journal, scope, version: CORE_VERSION });
  Object.assign(api, { version: CORE_VERSION, journal, diagnostics });
  let bridge;
  const game = createGameAdapter(win, scope, mobileSkinPort, { watchScene: false, journal, recoverDownload,
    nativeOnly: !!code, readLoginAccount: proxy => bridge?.getLoginAccount(proxy) ?? getLogin?.(proxy) });
  const sceneWatch = createSceneWatch({ game, scope });
  if (!MICROCLIENT) watchNativeVersionChoice(win, game, sceneWatch, scope);
  watchHandDrag(game, scope, sceneWatch, win);
  watchSelectionOwners(game, scope, sceneWatch);
  watchHandAvailability(game, scope, sceneWatch);
  installBattleSettlement(game, scope, sceneWatch, { window: win, autoCloseMvp: MICROCLIENT });
  const getAccount = () => readNativeAccount({ game });
  const deckEvents = trackDeckEvents(journal,scope,getAccount);
  const active = {};
  bridge = installMessageBridge(win, journal, scope, message => active.shell?.setStatus(message), {
    getTargets: game.getMessageTargets, sceneWatch, deckEvents, shanheDiagnostics: {
      tracks: name => active.shanhe?.tracks(name),
      observe: (...args) => active.shanhe?.observe(...args),
    },
    observeStartupDispatch: startup?.observeDispatch,
    observeType: startup ? (type, source, observed) => {
      startup.observeMessage(type, source);
      diagnostics.observeType(type, source, observed);
    } : diagnostics.observeType,
  });
  if (startup) {
    const stop = scope.add(sceneWatch.watch(() => {
      if (startup.observeGame(!!win.Laya?.stage, game.getRenderedScene(), bridge.getStatus().targets.includes('ServerProxy'))) stop();
    }, 500, true));
  }
  const mount = (session, settings) => mountToolbox({ win, api, scope: session, settings, policy, observeVerification, mobileSkinPort, scheduledMicroclient,
    onlyPlugin, startup, journal, diagnostics, game, sceneWatch, getAccount, bridge, active, deckEvents });
  if (typeof __SGS_TOOLBOX_MICROCLIENT__ !== 'undefined' && __SGS_TOOLBOX_MICROCLIENT__ &&
      !scheduledMicroclient && typeof win.__SGS_TOOLBOX_USER_SETTINGS__ === 'function') {
    if (code) {
      let warning;
      const report = error => {
        if (scope.closed) return;
        warning = '账号设置未能保存到本机，已保留原数据。' + error.message;
        active.shell?.notify(warning);
      };
      const settings = await openUserSettings({ win, scope, local, code, report });
      if (scope.closed) return null;
      const result = await mount(scope, settings);
      if (!scope.closed && warning) active.shell?.notify(warning);
      return result;
    }
    return watchUserSettings({ win, scope, local, game, getAccount, journal, sceneWatch, mount });
  }
  return mount(scope, new Settings(local, onlyPlugin ? `sgstoolbox:demo:${onlyPlugin}:` : 'sgstoolbox:'));
}
async function mountToolbox({ win, api, scope, settings, policy, observeVerification, mobileSkinPort, scheduledMicroclient,
  onlyPlugin, startup, journal, diagnostics, game, sceneWatch, getAccount, bridge, active, deckEvents }) {
  const syncKey = id => syncGameAccountKey(win, id);
  const managedSync = !scheduledMicroclient && (!win.__SGS_TOOLBOX_DEMO__ || win.__SGS_TOOLBOX_DEMO__.managedSync === true)
    ? createManagedSync(win, scope, getAccount, syncKey, createPrivateHttpTransport(win, mobileSkinPort), {
      testEligible: id => canUseSyncTest(game, id),
      loadOfficerConfig: () => game.loadConfigData('h5_officer'),
    }) : null;
  if (managedSync) {
    const readDirectReport = game.readStargazingReport;
    scope.add(() => { game.readStargazingReport = readDirectReport; });
    game.readStargazingReport = async options => await managedSync.readStargazingReport(options) ?? readDirectReport(options);
  }
  const preferenceSync = managedSync && createPreferenceSync({ settings, sync: managedSync, gameAccountKey: syncKey, scope,
    cache: openSyncBackupCache(win, scope),
    onRestored: groups => win.dispatchEvent(new win.CustomEvent(PREFERENCES_RESTORED, { detail: groups })),
    onDownloaded: () => win.dispatchEvent(new win.CustomEvent(BACKUP_RESTORED)),
    onUpdated: kinds => win.dispatchEvent(new win.CustomEvent(SYNC_HISTORY_UPDATED, { detail: kinds })),
  });
  if (preferenceSync) {
    scope.listen(win, 'online', preferenceSync.reconnect);
    // The journal delivers after native dispatch. Avoid looking up the account
    // and traversing the scene from inside the client's login event listeners.
    scope.add(journal.subscribe(({ type, payload }) => {
      if (type !== 'ClientLoginRep') return;
      const id = Number(payload?.userID);
      if (Number.isSafeInteger(id) && id > 0) preferenceSync.login(String(id));
    }));
  }
  const shell = createShell({ window: win, document: win.document, settings, scope, sceneWatch,
    getFeedbackAccount: getAccount, managedSync, preferenceSync, getStartupDiagnostics: startup?.snapshot, observeVerification,
    canReserveGameViewport: () => MICROCLIENT || Boolean(DEVELOPMENT && win.__SGS_TOOLBOX_DEMO__) || game.canReserveViewport(),
  });
  mountStudioFrame(shell, BETA);
  if (!scheduledMicroclient) settings.records = openAccountRecords(win, scope, settings,
    error => shell.notify('本机账号记录存储失败，原数据已保留。' + (error?.message || error)));
  const themes = new ThemeRegistry(settings, tokens => shell.applyTheme(tokens), BUILTIN_THEMES);
  const cardStyles = new CardStyleRegistry({ window: win, document: win.document, game, settings, scope, sceneWatch });
  const backgrounds = new BackgroundRegistry({ window: win, game, settings, scope, sceneWatch });
  const shanheDiagnostics = createShanheDiagnostics(game, backgrounds);
  active.shell = shell;
  active.shanhe = shanheDiagnostics;
  scope.add(() => { active.shell = active.shanhe = null; });
  const audioSchemes = createAudioSchemes({ window: win, game, settings, scope, sceneWatch, notify: shell.notify, journal });
  scope.add(game.onSceneChange(scene => shell.setGameView(gameViewForScene(scene))));
  shell.setGameView(gameViewForScene(game.getScene()));
  const stampScreenshot = typeof __SGS_TOOLBOX_MICROCLIENT__ !== 'undefined' && __SGS_TOOLBOX_MICROCLIENT__ && !scheduledMicroclient
    ? createMicroclientWatermark({ window: win, scope, getAccount, coreVersion: CORE_VERSION, edition: EDITION }) : null;
  const screenshot = createScreenshotController({ window: win, game, settings, scope, notify: shell.notify,
    stampScreenshot, getAccount, cardStyles, backgrounds });
  let mounted = false;
  let verifiedLogin = false;
  if (observeVerification) scope.add(observeVerification(({ state }) => { verifiedLogin = state === 'verified'; }));
  // A live login can contradict the OS hint. The version still requires its
  // own fresh, non-duplicate network receipt before it can be recorded.
  const origin = createOrigin({ settings, current: CORE_VERSION, online: () => verifiedLogin || win.navigator?.onLine !== false });
  const marketConnection = typeof __SGS_TOOLBOX_MICROCLIENT__ !== 'undefined' && __SGS_TOOLBOX_MICROCLIENT__
    ? null : createMarketConnection(settings, win.fetch.bind(win), shell.notify, {
      probe: policy.probe,
      onVersion(version, response) {
        if (scope.closed) return;
        policy.version(version);
        origin.catalog({ core: { version } }, response);
      },
      onCatalog(value, response) { if (!scope.closed) { policy.catalog(value); origin.catalog(value, response); } }
    });
  void marketConnection?.start();
  let snapshots;
  // Keep the shell available, but never treat denied access as a fresh install.
  const localPackages = new PackageStore(read(() => win.indexedDB), onlyPlugin ? `sgs-ol-toolbox-demo-${onlyPlugin}` : 'sgs-ol-toolbox');
  const sharedPackages = typeof __SGS_TOOLBOX_MICROCLIENT__ !== 'undefined' && __SGS_TOOLBOX_MICROCLIENT__
    && typeof win.__SGS_TOOLBOX_SHARED_PLUGINS__ === 'function'
    ? new MicroclientPackageStore({ window: win, scope, local: localPackages, settings, notify: shell.notify }) : null;
  const store = scheduledMicroclient ? {
    list: async () => (await (sharedPackages || localPackages).list()).filter(record => record.id === 'seckill'),
    // The scheduled window is read-only and has no permission prompt.
    ...(sharedPackages && {
      authorizedDigest: id => sharedPackages.authorizedDigest(id),
      permissionStates: (id, digest) => sharedPackages.permissionStates(id, digest),
      requestPluginPermission: async () => 'dismiss',
    }),
    get trustedAutoAllow() { return sharedPackages?.trustedAutoAllow; },
  } : sharedPackages || (DEVELOPMENT ? localPackages : betaPackageStore(localPackages, loadRollbackPackages));
  const infoSources = createInfoSources();
  let manager;
  const stats = !!statsOrigin && !onlyPlugin && !scheduledMicroclient && startCoreStats({
    window: win, document: win.document, scope, game, observeVerification,
    core: { platform: MICROCLIENT ? 'microclient' : 'browser', version: CORE_VERSION,
      channel: DEVELOPMENT ? 'dev' : BETA ? 'beta' : 'standard' },
    runnerEnabled: () => manager?.slots.get('shanhe-run')?.active === true,
    pluginsReady: () => manager?.initializing === false,
    standaloneEnabled: () => manager?.slots.get('sgs-player-stats')?.active === true,
  });
  const matches = !statsOrigin && !onlyPlugin && !scheduledMicroclient && !BETA && typeof observeVerification === 'function' &&
    createMatchSessions(observeVerification, () => manager, win);
  // Keep legacy shanhe-run reporters suppressed even while core reporting is offline.
  manager = new PluginManager({ journal, store, settings, deckEvents, screenshot, coreStats: !statsOrigin || !!stats, persistActivationFallback: !DEVELOPMENT && !sharedPackages && !scheduledMicroclient,
    context: {
      openMatchSession: matches?.open,
      mountStudioWorkspace(pluginScope, mount) {
        if (scheduledMicroclient || scope.closed || pluginScope.closed) return;
        const cli = typeof __SGS_TOOLBOX_DEVELOPMENT__ !== 'undefined' && __SGS_TOOLBOX_DEVELOPMENT__
          ? require('../dev-cli/session.js').cliBridge({win, scope:pluginScope, game, journal, getAccount, infoSources, settings, deckEvents}) : undefined;
        shell.attachStudio(pluginScope, () => mount({
          win, api, game, journal, shell, scope:pluginScope, sceneWatch, settings, backgrounds, manager, themes,
          getAccount, origin, marketConnection, infoSources, deckEvents, cli,
          microclient: MICROCLIENT, development: DEVELOPMENT, beta: BETA,
          ...(DEVELOPMENT || BETA ? {feedbackRandomId, postFeedback} : {}),
        }));
      },
      core: Object.freeze({ version: CORE_VERSION, distribution: EDITION, platform: MICROCLIENT ? 'microclient' : 'browser' }), window: win, document: win.document, game, ui: shell, themes, cardStyles, backgrounds, audioSchemes,
      infoSources, devBattleContribution: typeof __SGS_TOOLBOX_DEVELOPMENT__ !== 'undefined' && __SGS_TOOLBOX_DEVELOPMENT__
        ? createDevBattleContribution(win) : createBattleContribution(win),
      ...(managedSync && { devAppearanceSync: createDevAppearanceSync(win, managedSync, preferenceSync),
        devLedgerSync: createDevLedgerSync(win, managedSync, preferenceSync) }),
      notify: shell.notify }, onChange: () => { if (stats) stats.sync(); if (matches) matches.sync(); shell.refreshPlugins(); }, onReplayGap: () => snapshots?.refreshForReplay() });
  scope.add(() => manager.dispose());
  const selectionDiagnostics = scheduledMicroclient ? null
    : createSelectionDiagnostics({ window: win, game, journal, scope, platform: MICROCLIENT ? 'microclient' : 'browser',
      getAssist: self => selectionAssistState(manager, settings, self) });
  installNativeGradeRecovery(game, getAccount, manager, sceneWatch, scope);
  shell.setHandlers({ manager, themes, cardStyles, origin, market: marketConnection?.get, setMarketUrl: marketConnection?.set,
    fullPluginPanels: onlyPlugin ? [] : fullPluginPanels,
    mountStats: stats && stats.mount,
    screenshot: screenshot.capture,
    exportDiagnostics: async () => {
      await bridge.flush();
      const seatGrade = read(() => readNativeGradeDisplay(game));
      if (seatGrade) seatGrade.activePlugins = manager.list().filter(plugin => plugin.active).length;
      return diagnostics.serialize({ bridge: bridge.getStatus(), selection: selectionDiagnostics?.(), seatGrade,
        shanhe: read(shanheDiagnostics.snapshot) });
    },
  }, { deferStartupMarket: true, batchStartup: true });
  if ((typeof __SGS_TOOLBOX_EDITION__ === 'undefined' || __SGS_TOOLBOX_EDITION__ !== 'lite') && !scheduledMicroclient) {
    await registerBundledPackages(manager, scope, onlyPlugin);
    if (scope.closed) return null;
  }
  shell.setStatusVisible(false);
  scope.add(journal.subscribe(event => {
    if (event.type === 'toolbox:snapshot' && typeof event.payload?.inGame === 'boolean') shell.setStatusVisible(event.payload.inGame);
    else if (event.type === 'MsgGamePlayCardNtf') shell.setStatusVisible(true);
    else if (['MsgGameOver', 'ClientLeavetableRep'].includes(event.type)) shell.setStatusVisible(false);
  }));
  snapshots = attachSessionSnapshots({ journal, game, scope, settled: bridge.flush });
  scope.add(sceneWatch.watch(() => {
    shell.setRemainingSlash(game.getRemainingSlash());
    const ready = !!(game.getScene() || win.Laya?.stage || win.__SGS_TOOLBOX_DEMO__);
    const display = ready ? '' : 'none';
    if (shell.host.style.display !== display) shell.host.style.display = display;
    shell.checkFeedbackReplies?.(ready);
    if (ready && !mounted) { mounted = true; snapshots.request(); }
    const capture = bridge.getStatus();
    shell.setStatus(bridge.error || (ready ? (DEVELOPMENT && win.__SGS_TOOLBOX_DEMO__ ? '开发演练 · 模拟游戏事件' : capture.received
      ? `已收 ${capture.received} 条消息 · ${journal.incomplete ? '缺少开局记录' : '本局记录中'}`
      : capture.targets.length ? '消息入口已连接 · 等待收包' : '未接入游戏消息 · 仅原生显示可用') : '等待游戏运行时'));
  }, 500));
  if (!win.__SGS_TOOLBOX_DEMO__ && !win.Laya?.stage) shell.host.style.display = 'none';
  await settings.records?.ready;
  if (scope.closed) return null;
  await manager.init(async (records, builtins, store) => {
    const migrations = [reconcileConsolidatedPlugins(records, builtins, store, settings, consolidationDigests)];
    if (typeof __SGS_TOOLBOX_DEVELOPMENT__ !== 'undefined' && __SGS_TOOLBOX_DEVELOPMENT__) migrations.push(
      reconcilePokerPackages(records, builtins, store),
      reconcilePeixiuPackage(records, builtins, store, settings.namespace('play-assist')),
    );
    const results = await Promise.allSettled(migrations);
    const errors = results.filter(result => result.status === 'rejected').map(result => result.reason?.message || String(result.reason));
    if (errors.length) throw new Error(errors.join('；'));
  });
  if (scope.closed) return null;
  if (sharedPackages && !manager.storageError) {
    let refreshTimer;
    let reloadIds = new Set();
    sharedPackages.onChange(id => {
      if (id) reloadIds.add(id);
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        const requested = reloadIds;
        reloadIds = new Set();
        if (!scope.closed) void manager.refreshShared(requested).catch(error => shell.notify('共享插件刷新失败：' + error.message));
      }, 100);
    });
    scope.add(() => clearTimeout(refreshTimer));
  }
  if (typeof __SGS_TOOLBOX_LOCAL_APPEARANCE_SYNC__ !== 'undefined' && __SGS_TOOLBOX_LOCAL_APPEARANCE_SYNC__
    && localAppearanceSyncPackage && !manager.storageError) {
    try { await installLocalAppearanceSyncPackage(manager, settings, localAppearanceSyncPackage); }
    catch (error) { shell.notify(`同步内测插件安装失败：${error.message}`); }
    if (scope.closed) return null;
  }
  if (typeof __SGS_TOOLBOX_MICROCLIENT__ !== 'undefined' && __SGS_TOOLBOX_MICROCLIENT__) connectMicroclientTools({ win, scope, manager, settings, getAccount, observeVerification });
  else scope.timeout(shell.startMarketUpdates, 1500);
  Object.assign(api, { manager, game, themes, cardStyles, backgrounds, shell, settings, bridge, market: marketConnection?.get });
  if (win.__SGS_TOOLBOX_DEMO__) snapshots.request();
  if (manager.storageError) shell.notify(MICROCLIENT ? '无法读取插件存储，请刷新游戏重试。'
    : '无法读取插件存储，请检查浏览器的站点数据权限后刷新游戏。');
  else if (manager.loadIssues.size) shell.notify(`${manager.loadIssues.size} 个插件加载异常，已保留安装记录。`);
  else if (manager.errors.length) shell.notify(manager.errors.join('；'));
  return api;
}
boot(window, typeof sgsToolboxMobileSkinPort === 'undefined' ? undefined : sgsToolboxMobileSkinPort)
  .catch(error => { console.error('[三国杀OL工具箱]', error); });
