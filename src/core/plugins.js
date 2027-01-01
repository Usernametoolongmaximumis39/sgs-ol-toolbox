import { acquirePluginStyles, mountPluginUI } from '../ui/plugin-ui.js';
import { PluginScope } from './plugin-scope.js';
import { advancedSkinOption } from '../shared/skin-options.js';
import { verifiedOlArt } from './verified-resource.js';
import { classifyPackage, compilePackage, compiledDigest, prepareFilePackage, snapshotPackage, verifyPackage, validateManifest } from './packages.js';
import { startIsolated } from './isolation/runtime.js';
import { usesRuntimePermissions } from '../shared/plugin-permissions.js';
import { approvalKey, approved, launchGrant, permissionSession, remembered, setBrowserPermission } from './isolation/permissions.js';
import { nativeAccess, nativeKey, trustedAuto, trustedAutoKey, writeNativePermission } from './native-grants.js';
import { protectLegacyDeck } from './legacy-deck-view.js';
import { createNativeTheme } from '../ui/native-theme.js';
import { normalizePanel, comparePluginOrder } from './plugin-contract.js';
import { createPluginNative } from './plugin-native.js';
import { createPokerTableCards } from './poker-table-cards.js';
import { assertInstallVersion, isRolledBack, DEFERRED_UPDATE } from '../market/updates.js';
import { packageInstallationKey } from './storage.js';

const replayYield = () => new Promise(resolve => setTimeout(resolve, 0));
const receivesEvent = (slot, type) => !slot.journalEvents || slot.journalEvents.has(type) ||
  type === 'MsgGamePlayCardNtf' || type === 'toolbox:gap';

const isolated = new WeakMap();
// The desktop market converts files in the main process. Its game tabs
// only load verified records and never need the file authoring adapter.
const browserFilePackage = typeof __SGS_TOOLBOX_MICROCLIENT__ !== 'undefined' && __SGS_TOOLBOX_MICROCLIENT__
  ? null : prepareFilePackage;

// A foreign package is never evidence of a deliberate downgrade. Keep an
// incompatible copy of the same plugin, which may work after a core update.
function rollbackCopy(id, pkg) {
  return pkg?.builtin || pkg?.manifest?.id === id ? pkg : null;
}

export class PluginManager {
  #pokerBeanClaim;
  #screenshot;
  #nativePins;
  #bundled = new WeakMap();
  #verified = new WeakMap();
  #libraryRead = false;
  #refreshing;
  #pending = new WeakSet();
  constructor({ journal, store, settings, context, deckEvents, nativePins, screenshot, coreStats = false, onChange = () => {}, onReplayGap = () => {}, persistActivationFallback = true }) {
    this.#nativePins = nativePins;
    this.#screenshot = screenshot;
    this.coreStats = coreStats;
    this.deckEvents = deckEvents;
    Object.assign(this, { journal, store, settings, context, onChange, onReplayGap, persistActivationFallback });
    this.builtins = new Map(); this.slots = new Map(); this.tail = Promise.resolve(); this.errors = []; this.closed = false;
    this.initializing = true; this.storageError = ''; this.loadIssues = new Map(); this.bundledInstallIssues = new Map();
    this.priorityPlayActions = new Set();
    this.pokerTableCards = createPokerTableCards(settings.namespace('cards'));
    this.eventRoutes = new Map(); this.eventSession = null;
    this.unsubscribe = journal.subscribe(event => this.dispatch(event));
    this.onStorage = event => {
      const prefix = settings.prefix;
      if (!event.key || event.key === prefix + trustedAutoKey || event.key.startsWith(prefix + '@native-grants:')) {
        this.serial(() => this.#refreshNativeAccess()).catch(error => this.errors.push(error.message));
      }
      for (const slot of this.slots.values()) {
        const pkg = isolated.get(slot.module);
        if (!pkg || (event.key && event.key !== settings.prefix + approvalKey(pkg.manifest.id))) continue;
        if (slot.scope && !this.#authorized(slot.module)) {
          this.deactivate(slot);
          slot.error = '授权已在其他页面撤销或更换，请重新确认权限。';
        } else if (slot.scope && slot.permissions && !slot.permissions.valid()) {
          // Stop using stale capabilities immediately. Discard the whole guest
          // realm so it cannot retain a revoked storage snapshot or callback.
          this.deactivate(slot);
          this.serial(() => this.#restartPermissions(slot)).catch(error => this.errors.push(error.message));
        }
        this.onChange();
      }
    };
    if (!store?.authorizedDigest) context.window?.addEventListener?.('storage', this.onStorage);
  }
  get trustedAutoAllow() { return trustedAuto(this.store, this.settings); }
  #verifiedModule(pkg) {
    // Check policy before native top-level code, even during restoration.
    // The desktop library owns its policy and is read after registration.
    const wait = (this.store?.authorizedDigest && !this.#libraryRead) ||
      nativeAccess(pkg, this).blocked();
    const module = wait ? { manifest: pkg.manifest } : compilePackage(pkg);
    this.#verified.set(module, pkg);
    return module;
  }
  async #load(id, snapshot, replaceOnly = false, startupBuiltin = null) {
    await verifyPackage(snapshot);
    if (snapshot.manifest.id !== id) throw new Error('插件包 ID 与安装记录不一致。');
    // A migration receipt permits replacement, never execution of old bytes.
    if (replaceOnly) return null;
    if (classifyPackage(snapshot, this.#nativePins) === 'native') {
      // Both snapshots have passed content verification and native pin checks.
      // Consume the original module once, only for this manager's initial load.
      const entry = this.#bundled.get(startupBuiltin);
      if (entry?.module && entry.pkg.sha256 === snapshot.sha256 && entry.pkg.code === snapshot.code) {
        const module = entry.module;
        entry.module = null;
        return module;
      }
      return this.#verifiedModule(snapshot);
    }
    if (this.builtins.has(id)) throw new Error('隔离插件不能占用随附插件 ID。');
    // This is a descriptor only. Never evaluate guest top-level code, a
    // reducer, or a lifecycle hook in the page, even for disabled packages.
    const module = Object.freeze({ manifest: snapshot.manifest });
    isolated.set(module, snapshot);
    return module;
  }
  #authorized(module) {
    const pkg = isolated.get(module);
    if (!pkg || this.#pending.has(module)) return true;
    return approved(pkg, this.store, this.settings);
  }
  async #withApproval(module, request, run) {
    if (this.#authorized(module)) return run();
    if (!request || this.store.authorizedDigest) throw new Error('此版本需手动确认插件权限，尚未运行。');
    const { manifest, sha256 } = isolated.get(module);
    if (await request({ manifest, sha256 }) !== true || this.closed) throw new Error('已取消插件授权。');
    this.#pending.add(module);
    try { return await run(); }
    finally { this.#pending.delete(module); }
  }
  async #save(module, record) {
    if (!this.#pending.has(module)) return this.store.put(record);
    const key = approvalKey(record.id), before = this.settings.get(key, null);
    const grant = launchGrant(isolated.get(module));
    this.settings.set(key, grant);
    this.#pending.delete(module);
    try { await this.store.put(record); }
    catch (error) {
      if (JSON.stringify(this.settings.get(key)) === JSON.stringify(grant)) this.settings.set(key, before);
      throw error;
    }
  }
  serial(fn) { const work = this.tail.catch(() => {}).then(() => { if (this.closed) throw new Error('插件管理器已停止'); if (this.storageError) throw new Error(this.storageError); return fn(); }); this.tail = work; return work; }
  registerBuiltin(module) { validateManifest(module.manifest); this.builtins.set(module.manifest.id, module); }
  #independentBuiltin(builtin) {
    const entry = this.#bundled.get(builtin);
    if (!entry || entry.module) return builtin;
    // The saved copy consumed these closures. A fallback or manual restore
    // must get fresh top-level state, even after a partially failed replay.
    const fresh = { ...this.#verifiedModule(entry.pkg), bundledPackage: entry.pkg,
      replacesPackageDigests: builtin.replacesPackageDigests };
    this.#verified.set(fresh, entry.pkg);
    this.registerBuiltin(fresh);
    return fresh;
  }
  async registerBundled(pkg, replacesPackageDigests = []) {
    try {
      pkg = snapshotPackage(pkg);
      await verifyPackage(pkg);
      if (classifyPackage(pkg, this.#nativePins) !== 'native') throw Error('不能随附隔离插件。');
      const module = this.#verifiedModule(pkg);
      const builtin = { ...module, bundledPackage: pkg, replacesPackageDigests };
      this.#verified.set(builtin, pkg);
      this.registerBuiltin(builtin);
      this.#bundled.set(builtin, { pkg, module });
    } catch (error) {
      const id = pkg.manifest.id;
      this.bundledInstallIssues.set(id, error.message);
      this.errors.push(`${id}: ${error.message}`);
      throw error;
    }
  }
  dispatch(event) {
    const newSession = this.eventSession !== event.sessionId;
    this.eventSession = event.sessionId;
    let slots = this.eventRoutes.get(event.type);
    if (newSession) slots = this.slots.values();
    else if (!slots) {
      slots = [...this.slots.values()].filter(slot => (slot.module.reduce || slot.listeners.size) && receivesEvent(slot, event.type));
      if (this.eventRoutes.size >= 64) this.eventRoutes.clear();
      this.eventRoutes.set(event.type, slots);
    }
    for (const slot of slots) {
      if (slot.replaying || slot.awaitingAccess) continue;
      try {
        const deliver = !newSession || receivesEvent(slot, event.type);
        if (this.reduce(slot, event, deliver)===false) continue;
        if (deliver && slot.listeners.size) {
          // Additions take effect on the next event. A listener removed by
          // an earlier callback must not run later in this delivery.
          const snapshot = slot.listenerSnapshot ??= [...slot.listeners];
          for (const [fn, off] of snapshot) {
            if (slot.listenerSnapshot !== snapshot && slot.listeners.get(fn) !== off) continue;
            slot.scope?.run(fn, slot.retiredDeck ?? slot.state, event);
          }
        }
      } catch (error) { this.runtimeError(slot, error); }
    }
  }
  makeSlot(module, record, previous) {
    const slot = { module, record,
      listeners: new Map(), listenerSnapshot: null, scope: null, active: false, sessionId: previous?.sessionId ?? null,
      cursor: previous?.cursor ?? 0, error: '', journalEvents: module.manifest.journalEvents ? new Set(module.manifest.journalEvents) : null };
    this.#bindNativeAccess(slot);
    slot.state = slot.awaitingAccess ? {} : previous && !previous.awaitingAccess ? previous.state : slot.module.initialState?.() ?? {};
    return slot;
  }
  #bindNativeAccess(slot) {
    const pkg = this.#verified.get(slot.module);
    if (!pkg) return;
    const id = pkg.manifest.id;
    const access = nativeAccess(pkg, { settings: this.settings, store: this.store, ui: this.context.ui,
      current: () => !this.closed && this.slots.get(id) === slot && slot.nativeAccess === access,
      changed: () => { if (!this.closed && !this.initializing) this.onChange(); },
    });
    slot.nativeAccess = access;
    slot.awaitingAccess = !!access.blocked();
    if (!slot.awaitingAccess) this.#materializeNative(slot);
  }
  #materializeNative(slot) {
    if (typeof slot.module.activate === 'function') return;
    const pkg = slot.nativeAccess.pkg;
    slot.module = compilePackage(pkg);
    this.#verified.set(slot.module, pkg);
  }
  reduce(slot, event, deliver = receivesEvent(slot, event.type)) {
    if (event.seq <= slot.cursor) return;
    // Advance only this consumer. Other plugins and the public journal
    // still receive the event (including balances for the other login).
    if (slot.module.manifest.id === 'cards' && this.deckEvents && !this.deckEvents.accepts(event)) {
      slot.cursor = event.seq;
      return false;
    }
    slot.reduceFailed = true;
    if (slot.sessionId !== event.sessionId) {
      slot.state = slot.module.initialState?.() ?? {}; slot.sessionId = event.sessionId;
    }
    if (deliver && slot.module.reduce) slot.state = slot.module.reduce(slot.state, event);
    slot.cursor = event.seq; slot.reduceFailed = false;
  }
  markLiveCoverage(slot) {
    if (slot && !slot.reduceFailed && slot.sessionId === this.eventSession && Number.isInteger(this.journal.seq)) {
      // The router deliberately skipped unrequested events while this slot was installed.
      slot.cursor = this.journal.seq;
    }
  }
  replay(slot, bounded = false) {
    if (slot.awaitingAccess) return false;
    const { journal } = this;
    if (slot.cursor >= journal.seq) return false;
    if (!slot.module.reduce && Number.isInteger(journal.seq)) {
      if (slot.sessionId !== journal.sessionId) slot.state = slot.module.initialState?.() ?? {};
      slot.sessionId = journal.sessionId; slot.cursor = journal.seq;
      return false;
    }
    const events = journal.replayAfter ? journal.replayAfter(slot.cursor) : journal.events;
    const started = bounded ? performance.now() : 0;
    let count = 0;
    for (const event of events) {
      if (event.type === 'toolbox:gap' && event.payload?.replayOnly === true) slot.replayGap = true;
      this.reduce(slot, event);
      if (bounded && (++count >= 64 || performance.now() - started >= 4)) return slot.cursor < journal.seq;
    }
    return false;
  }
  async catchUp(slot) {
    while (!this.closed && this.replay(slot, true)) await replayYield();
  }
  requestReplaySnapshot(slot) {
    if (!slot.replayGap) return;
    slot.replayGap = false;
    if (receivesEvent(slot, 'toolbox:snapshot')) this.onReplayGap();
  }
  attachSlot(id, slot) {
    // Pick up events delivered between the last replay slice and this continuation.
    this.replay(slot);
    this.slots.set(id, slot); this.eventRoutes.clear();
    this.requestReplaySnapshot(slot);
  }
  dependencyError(message) { return Object.assign(new Error(message), { dependency: true }); }
  assertGraph(module, path = []) {
    const id = module.manifest.id;
    if (path.includes(id)) throw this.dependencyError('前置插件循环依赖：' + [...path, id].join(' → '));
    for (const dep of module.manifest.dependencies || []) {
      const target = this.slots.get(dep)?.module;
      if (target) this.assertGraph(target, [...path, id]);
    }
  }
  assertUnused(id) {
    const users = [...this.slots.values()].filter(s => s.record.enabled && s.module.manifest.dependencies?.includes(id));
    if (users.length) throw this.dependencyError('请先停用依赖此插件的：' + users.map(s => s.module.manifest.name).join('、'));
  }
  enabledDependents(id) {
    const seen = new Set([id]), stoppedFirst = [];
    const visit = target => {
      for (const slot of this.slots.values()) {
        const next = slot.module.manifest.id;
        if (seen.has(next) || !slot.module.manifest.dependencies?.includes(target)) continue;
        seen.add(next); visit(next);
        if (slot.record.enabled) stoppedFirst.push(slot);
      }
    };
    visit(id);
    return stoppedFirst.reverse();
  }
  runtimeError(slot, error) {
    if (this.closed || slot.recovering) return;
    const message = String(error?.stack || error);
    if (!slot.record.enabled || slot.restartUsed) {
      if (slot.error !== message) { slot.error = message; this.onChange(); }
      return;
    }
    slot.restartUsed = true; slot.recovering = true;
    const scope = slot.scope;
    void this.serial(async () => {
      if (this.slots.get(slot.module.manifest.id) !== slot || slot.scope !== scope || !slot.record.enabled) { slot.recovering = false; return; }
      this.deactivate(slot); this.#bindNativeAccess(slot); slot.error = '';
      try {
        this.markLiveCoverage(slot);
        slot.replaying = true;
        try { await this.catchUp(slot); if (!this.closed) this.replay(slot); }
        finally { slot.replaying = false; }
        this.requestReplaySnapshot(slot);
        await this.activate(slot); slot.error = slot.reportedError || '';
      }
      catch (e) { slot.error = `自动重启失败：${String(e?.stack || e)}\n首次错误：${message}`; }
      slot.recovering = false;
      if (slot.error) this.context.notify?.(`插件 ${slot.module.manifest.name} 自动重启后仍有错误，请查看详情。`);
      this.onChange();
    }).catch(() => {}).finally(() => { slot.recovering = false; });
  }
  async activate(slot, path = []) {
    try { return await this.activateOnce(slot, path); }
    catch (error) {
      if (error.dependency || this.closed || slot.restartUsed || isolated.has(slot.module)) throw error;
      slot.restartUsed = true; this.deactivate(slot);
      return this.activateOnce(slot, path);
    }
  }
  async activateOnce(slot, path = []) {
    if (this.closed) throw new Error('插件管理器已停止');
    if (slot.active) return;
    const pluginId = slot.module.manifest.id;
    if (!slot.nativeAccess) this.#bindNativeAccess(slot);
    if (slot.awaitingAccess) return;
    if (path.includes(pluginId)) throw this.dependencyError('前置插件循环依赖：' + [...path, pluginId].join(' → '));
    for (const id of slot.module.manifest.dependencies || []) {
      const dep = this.slots.get(id), name = dep?.module.manifest.name || this.builtins.get(id)?.manifest.name || id;
      if (!dep) throw this.dependencyError('前置插件「' + name + '」未安装，请先安装并启用。');
      if (!dep.record.enabled) throw this.dependencyError('前置插件「' + name + '」已停用，请先启用。');
      try { await this.activate(dep, [...path, pluginId]); }
      catch (error) { throw this.dependencyError('前置插件「' + name + '」无法运行：' + error.message); }
      if (!dep.active) { slot.error = '请先为前置插件「' + name + '」授权。'; return; }
    }
    if (this.closed) throw new Error('插件管理器已停止');
    slot.safetyError = '';
    const scope = new PluginScope({
      refused: reason => {
        if (scope.closed || slot.safetyError) return;
        slot.safetyError = slot.module.manifest.name + ' · ' + reason + ' 其他功能仍可使用。请更新插件后重载，或停用该插件。';
        queueMicrotask(() => {
          if (scope.closed || this.closed || slot.scope !== scope) return;
          this.context.notify?.(slot.safetyError);
          if (!this.initializing) this.onChange();
        });
      },
      failed: (error, task) => {
        if (scope.closed || this.closed || slot.scope !== scope) return;
        const message = task + '发生异常，已停止该项工作。请更新插件后重载，或停用该插件。\n' + String(error?.stack || error);
        if (slot.active) this.runtimeError(slot, message);
        else slot.reportedError = message;
      },
    });
    slot.scope = scope; slot.reportedError = '';
    const id = slot.module.manifest.id;
    const pkg = isolated.get(slot.module);
    if (pkg) {
      try {
        if (usesRuntimePermissions(pkg.manifest)) {
          slot.permissions = permissionSession({
            pkg, scope, store: this.store, settings: this.settings, ui: this.context.ui,
            current: () => !this.closed && this.slots.get(id) === slot && slot.scope === scope && this.#authorized(slot.module),
            ready: () => this.tail.catch(() => {}), changed: () => this.onChange(),
          });
        }
        await startIsolated({ pkg, scope, journal: this.journal, ui: this.context.ui, context: this.context, settings: this.settings,
          permissions: slot.permissions, authorized: () => this.#authorized(slot.module),
          failed: error => {
            if (slot.scope !== scope || this.closed) return;
            this.deactivate(slot);
            slot.error = '隔离插件已停止。' + error.message;
            this.onChange();
          } });
        if (this.closed || scope.closed) throw Error('插件激活已取消');
        slot.active = true; slot.error = '';
        return;
      } catch (error) { this.deactivate(slot); throw error; }
    }
    const { devAppearanceSync, devBattleContribution, devLedgerSync, audioSchemes, infoSources, mountStudioWorkspace, openMatchSession, ...context } = this.context;
    const skinShortcutEnabled = () => !scope.closed && advancedSkinOption(this.settings.namespace('skins'), 'backgroundShortcut');
    const canSelectSkinImage = () => id === 'skins' && skinShortcutEnabled() && context.backgrounds?.isActive?.('backgrounds') === true;
    const viewportWarnings = new Set();
    scope.add(() => { for (const report of viewportWarnings) report(false); viewportWarnings.clear(); });
    const ctx = { ...context,
      ...(id === 'studio' && this.#verified.has(slot.module) && mountStudioWorkspace && {
        mountStudioWorkspace: mount => { if (!scope.closed) mountStudioWorkspace(scope, mount); },
      }),
      ...(id === 'appearances' && devAppearanceSync ? { devAppearanceSync } : {}),
      ...(id === 'appearances' && devBattleContribution ? { devBattleContribution } : {}),
      audio: {
        registerMusic: spec => { if (!scope.closed) return scope.add(audioSchemes.register(id, 'music', spec)); },
        registerQuickVoice: spec => { if (!scope.closed) return scope.add(audioSchemes.register(id, 'voice', spec)); },
      },
      ...(id === 'ledger' && devLedgerSync ? { devLedgerSync } : {}),
      // Only the two native plugins participate. Never hand out reward
      // settings, the controller, or the result of its account scan.
      ...(id === 'daily-rewards' && { registerPokerBeanClaim: claim => {
        if (scope.closed) return;
        this.#pokerBeanClaim = claim;
        scope.add(() => { if (this.#pokerBeanClaim === claim) this.#pokerBeanClaim = undefined; });
      } }),
      ...(id === 'poker-lobby' && { requestPokerBeans: (owner, needed) => {
        if (scope.closed) return;
        const claim = this.#pokerBeanClaim;
        if (!claim) return null;
        return Promise.resolve(claim(owner, () => !scope.closed && this.#pokerBeanClaim === claim && needed()))
          .then(() => undefined);
      } }),
      ...(id === 'poker-lobby' && { pokerTableCards: {
        getSetting: (key, fallback) => scope.closed ? fallback : this.pokerTableCards.getSetting(key, fallback),
        open: scene => {
          if (scope.closed) return null;
          const table = this.pokerTableCards.open(scene);
          return table && { update: table.update, close: scope.add(table.close) };
        },
      } }),
      ...(id === 'cards' && { pokerTableCards: { read: scene => scope.closed ? null : this.pokerTableCards.read(scene) } }),
      scope, settings: this.settings.namespace(id), storage: this.settings.namespace(id), getState: () => slot.retiredDeck ?? slot.state,
      // Keep the account scheme data on the same key used by preference sync.
      ...(id === 'player-info' && { generalPoolStorage: this.settings.namespace('general-pools') }),
      subscribe: fn => {
        if (scope.closed) return () => {};
        // Duplicate subscriptions have always delivered one event. Share
        // their cleanup too, so duplicates cannot exhaust the scope.
        if (slot.listeners.has(fn)) return slot.listeners.get(fn);
        if (slot.listeners.size >= 128) {
          scope.refused('牌局监听超过 128 个，新增监听已取消。');
          return () => {};
        }
        if (!slot.listeners.size) this.eventRoutes.clear();
        const off = scope.add(() => {
          slot.listenerSnapshot = null;
          if (slot.listeners.delete(fn) && !slot.listeners.size) this.eventRoutes.clear();
        });
        slot.listeners.set(fn, off);
        slot.listenerSnapshot = null;
        return off;
      },
      playActions: {
        registerPriority: fn => {
          const action = (scene, self) => {
            if (scope.closed) return false;
            try { return fn(scene, self) === true; }
            catch (error) { ctx.reportError(error); return true; }
          };
          this.priorityPlayActions.add(action);
          return scope.add(() => this.priorityPlayActions.delete(action));
        },
        runPriority: (scene, self) => {
          if (scope.closed) return false;
          for (const action of this.priorityPlayActions) if (action(scene, self)) return true;
          return false;
        },
      },
      reportError: value => { if (scope.closed) return; const message = value == null ? '' : String(value?.stack || value); slot.reportedError = message;
        if (message) { if (slot.active) this.runtimeError(slot, value); return; }
        if (slot.error) { slot.error = ''; this.onChange(); } },
      ui: { ...mountPluginUI({ ...this.context, scope }, () => ctx), nativeTheme: createNativeTheme({ ...this.context, scope }),
        ...(this.#screenshot ? { onOriginalScreenshot: fn => scope.closed ? () => {}
          : scope.add(this.#screenshot.onOriginalScreenshot(fn)) } : {}),
        ...(id === 'taoyuan' && this.#verified.has(slot.module) && this.#screenshot ? { copyTaoyuanScreenshot: event => {
          if (scope.closed || !(event instanceof this.context.window.Event) || !event.isTrusted || event.type !== 'click' ||
              !['account', 'game', 'clipboard'].every(key => slot.nativeAccess?.api.has(key))) return Promise.resolve(false);
          return this.#screenshot.captureForTaoyuan();
        } } : {}),
        registerViewportWarning: () => {
          if (scope.closed || !this.context.ui.registerViewportWarning) return;
          const report = this.context.ui.registerViewportWarning();
          return hidden => {
            if (scope.closed) return;
            if (hidden) viewportWarnings.add(report);
            else viewportWarnings.delete(report);
            report(hidden);
          };
        },
        registerInfoSource: source => {
          if (!scope.closed) return infoSources?.register(id, source, scope);
        },
        // The older registerInfoSource accepts cards and ledger only. A
        // distinct optional entry lets a new plugin still run on 0.7.0.
        ...(id === 'appearances' && infoSources ? { registerBattleOverview: source => {
          if (!scope.closed) return infoSources.register(id, source, scope);
        } } : {}),
        ...(id === 'ledger' && infoSources ? { registerAssetOverview: source => {
          if (!scope.closed) return infoSources.register(id, source, scope, 'assets');
        } } : {}),
        registerCompactSummary: () => {
          const id = slot.module.manifest.id;
          scope.add(() => this.context.ui.setCompactSummary?.(id, []));
          return items => { if (!scope.closed) this.context.ui.setCompactSummary?.(id, items); };
        },
        registerPanel: spec => { if (scope.closed) return () => {}; const panel = normalizePanel(spec, slot.module.manifest), render = panel.render;
          panel.render = (container, options) => {
            const root = container.getRootNode?.(), release = root?.host ? acquirePluginStyles(root, this.context.document) : () => {};
            try {
              const mount = () => render(container, options);
              const cleanup = slot.nativeAccess ? slot.nativeAccess.renderPanel(container, mount, scope) : mount();
              return () => { try { cleanup?.(); } finally { release(); } };
            }
            catch (error) { release(); throw error; }
          };
          return scope.add(this.context.ui.registerPanel(panel)); } },
      skinWindows: {
        loadArt: (url, sha256, size) => {
          if (id !== 'skins' || scope.closed) throw new Error('无效的 OL 皮肤资源。');
          return verifiedOlArt(context.window, url, sha256, size, scope.signal);
        },
        register: open => {
          if (id !== 'skins' || scope.closed) return;
          this.openSkinWindow = open;
          return scope.add(() => { if (this.openSkinWindow === open) this.openSkinWindow = null; });
        },
        open: (source, trigger) => {
          if (id !== 'backgrounds' || scope.closed) return;
          if (!this.openSkinWindow) throw new Error('请先更新并启用皮肤管理插件。');
          return this.openSkinWindow(source, trigger);
        },
      },
      backgrounds: {
        ...(id === 'shanhetu' && { restoreBattleSelection: scene => {
          const registry = context.backgrounds;
          if (scope.closed || !registry) return false;
          const owner = registry.current?.owner;
          if (this.initializing && this.slots.get(owner)?.record.enabled && !registry.isActive(owner)) return 'starting';
          return registry.restoreBattleSelection(scene);
        } }),
        isInstalled: () => !scope.closed && this.slots.has('backgrounds'),
        skinShortcutEnabled,
        canSelectSkinImage,
        canSelectNativeSkin: () => canSelectSkinImage() && typeof this.nativeSkinBackground === 'function',
        registerNativeSkin: select => {
          if (id !== 'backgrounds' || scope.closed) return;
          this.nativeSkinBackground = select;
          return scope.add(() => { if (this.nativeSkinBackground === select) this.nativeSkinBackground = null; });
        },
        selectNativeSkin: (vo, state, valid) => {
          const select = this.nativeSkinBackground;
          if (!select || !canSelectSkinImage()) throw new Error('请更新并启用自定义背景插件。');
          return select(vo, state, () => select === this.nativeSkinBackground && canSelectSkinImage() && valid());
        },
        selectSkinImage: (file, skinKey, skinMotion, signal) => {
          const isCurrent = () => !signal.aborted && canSelectSkinImage();
          if (!isCurrent()) return false;
          const animated = this.settings.namespace('backgrounds').get('animated', true) !== false;
          return context.backgrounds.selectLocal('backgrounds', file, { skinKey, skinMotion, animated, isCurrent });
        },
        registerSkinMotion: (load, options) => {
          if (id === 'skins' && !scope.closed) return scope.add(context.backgrounds?.registerSkinMotion?.(load, options));
        },
        register: () => scope.closed ? () => {} : scope.add(this.context.backgrounds.register(id)),
        select: spec => { if (!scope.closed) this.context.backgrounds.select(id, spec); },
        setAttackEffects: enabled => { if (!scope.closed) this.context.backgrounds.setAttackEffects(id, enabled); },
        setAnimated: enabled => { if (!scope.closed) this.context.backgrounds.setAnimated(id, enabled); },
        setSkinQuality: quality => { if (!scope.closed) this.context.backgrounds.setSkinQuality(id, quality); },
        setGlobalBackground: enabled => { if (!scope.closed) context.backgrounds.setGlobalBackground(id, enabled); },
        get globalBackground() { return id === 'backgrounds' && !scope.closed && context.backgrounds.globalBackground === true; },
        get skinQualityAvailable() { return !scope.closed && thisContext.backgrounds.skinQualityAvailable === true; },
        selectLocal: (file, isCurrent) => {
          if (!scope.closed) return this.context.backgrounds.selectLocal(id, file, { isCurrent });
        },
        listHistory: () => id === 'backgrounds' && !scope.closed ? context.backgrounds.history.list() : Promise.resolve([]),
        restoreHistory: (key, options) => {
          if (id === 'backgrounds' && !scope.closed) return context.backgrounds.restoreHistory(id, key, options);
        },
        cacheHistoryPreview: (key, image) => {
          if (id === 'backgrounds' && !scope.closed) return context.backgrounds.history.cachePreview(key, image);
        },
        get historyError() { return id === 'backgrounds' && !scope.closed ? context.backgrounds.history.error : ''; },
        get currentHistoryId() { return id === 'backgrounds' && !scope.closed ? context.backgrounds.currentHistoryId : null; },
        get framing() { return id === 'backgrounds' && !scope.closed ? context.backgrounds.framing : null; },
        setFraming: (key, value) => {
          if (id === 'backgrounds' && !scope.closed) context.backgrounds.setFraming(id, key, value);
        },
        subscribe: fn => scope.closed || !context.backgrounds ? () => {} : scope.add(context.backgrounds.subscribe(fn)),
        get current() { return context.backgrounds?.current ?? null; },
        get status() { return thisContext.backgrounds.status; },
      },
      cardStyles: {
        register: style => scope.closed ? () => {} : scope.add(this.context.cardStyles.register(style, id)),
        list: () => this.context.cardStyles.list(),
        select: styleId => { if (!scope.closed) this.context.cardStyles.select(styleId); },
        subscribe: fn => scope.closed ? () => {} : scope.add(this.context.cardStyles.subscribe(fn)),
        selectSide: (side, styleId) => { if (!scope.closed) this.context.cardStyles.selectSide(side, styleId); },
        selectScope: value => { if (!scope.closed) this.context.cardStyles.selectScope(value); },
        get selection() { return thisContext.cardStyles.selection; },
        get current() { return thisContext.cardStyles.current; },
      },
      themes: {
        register: theme => scope.add(this.context.themes.register(theme, id)),
        override: (tokens, priority) => scope.add(this.context.themes.override(id, tokens, priority)),
        select: themeId => { if (!scope.closed) this.context.themes.select(themeId); },
        list: () => this.context.themes.list(),
        subscribe: fn => scope.add(this.context.themes.subscribe(current => { if (!scope.closed) fn(current); })),
        get current() { return thisContext.themes.current; }
      }
    };
    if (slot.nativeAccess) {
      ctx.permissions = slot.nativeAccess.api;
      if (id === 'match-study' && openMatchSession && this.#verified.has(slot.module)) {
        ctx.openMatchSession = () => !scope.closed && slot.nativeAccess?.api.has('upload')
          ? openMatchSession(scope) : null;
      }
      ctx.notify = slot.nativeAccess.wrapNotify(ctx.notify, scope);
    }
    ctx.native = createPluginNative(ctx);
    // These five packages opt into their embedded reporter only if observe is
    // available. Their automation uses account/manager and remains independent.
    if (this.coreStats && id === 'shanhe-run' && /^0\.2\.(9|1[0-3])$/.test(slot.module.manifest.version)) {
      delete ctx.native.observe;
    }
    const thisContext = this.context;
    try {
      if (id === 'cards') protectLegacyDeck(slot,scope,infoSources,compiledDigest(slot.module) ?? slot.module.bundledPackage?.sha256);
      const result = await slot.module.activate(ctx);
      if (typeof result === 'function') scope.add(result);
      else if (result?.dispose) scope.add(() => result.dispose());
      if (this.closed || scope.closed) throw new Error('插件激活已取消');
      slot.active = true; slot.error = '';
      if (slot.reportedError) this.runtimeError(slot, slot.reportedError);
    }
    catch (e) { scope.dispose(); slot.scope = null; throw e; }
  }
  deactivate(slot) {
    slot.nativeAccess?.close();
    slot.nativeAccess = null;
    if (this.#verified.has(slot.module)) slot.awaitingAccess = true;
    slot.scope?.dispose(); slot.scope = null; slot.permissions = null; slot.active = false;
    slot.listeners.clear(); slot.listenerSnapshot = null;
  }
  init(reconcileInstalled) {
    return this.serial(async () => {
      try { await this.loadInstalled(reconcileInstalled); }
      finally {
        this.initializing = false;
        if (!this.closed) this.onChange();
      }
    });
  }
  refreshShared(reloadIds = new Set()) {
    return this.serial(async () => {
      try { await this.loadInstalled(null, reloadIds); }
      finally {
        this.#refreshing = undefined;
        if (!this.closed) this.onChange();
      }
    });
  }
  loadFailure(id, record, error) {
    const message = error?.message || String(error);
    this.errors.push(`${id}: ${message}`);
    this.loadIssues.set(id, { record, message });
  }
  async restoreSlot(id, record, module, builtin) {
    // A plugin can fail before activation, including during replay of a game in
    // progress. Keep the original installation and try its independent copies.
    const attach = async candidate => {
      const slot = this.makeSlot(candidate, record);
      await this.catchUp(slot);
      if (!this.closed) this.attachSlot(id, slot);
    };
    if (module) {
      try { await attach(module); return; }
      catch (error) { this.loadFailure(id, record, error); }
    }
    const issue = this.loadIssues.get(id);
    if (!issue || this.closed) return;
    if (record.active && record.previous && !record.previous.builtin) {
      try {
        const previous = await this.#load(id, snapshotPackage(record.previous));
        if (this.closed) return;
        await attach(previous);
        issue.fallback = record.previous;
        return;
      } catch (error) { this.errors.push(`${id}: 回退包加载失败：${error?.message || error}`); }
    }
    if (builtin && builtin !== module && !this.closed) {
      try {
        await attach(this.#independentBuiltin(builtin));
        issue.fallback = builtin.bundledPackage || { builtin: true };
      } catch (error) { this.errors.push(`${id}: 内置插件加载失败：${error?.message || error}`); }
    }
  }
  async loadInstalled(reconcileInstalled, reloadIds) {
    let stored;
    try { stored = await this.store.list(); this.#libraryRead = true; }
    catch (error) {
      if (reloadIds) throw error;
      this.storageError = '无法读取插件存储，请刷新游戏重试。' + (error?.message || String(error));
      this.errors.push(this.storageError);
      return;
    }
    if (this.closed) return;
    const records = new Map(stored.map(r => [r.id, r]));
    if (reconcileInstalled) {
      try { await reconcileInstalled(records, this.builtins, this.store); }
      catch (error) { this.errors.push(error.message); }
      if (this.closed) return;
    }
    let ids = new Set([...this.builtins.keys(), ...records.keys()]);
    if (reloadIds) {
      ids = new Set([...ids, ...this.slots.keys(), ...this.loadIssues.keys()].filter(id => {
        const previous = this.loadIssues.get(id)?.record || this.slots.get(id)?.record;
        const next = records.get(id);
        if (!previous) return next && !next.uninstalled;
        return reloadIds.has(id) || this.slots.get(id)?.nativeAccess?.fresh() === false ||
          previous.enabled !== next?.enabled || packageInstallationKey(previous) !== packageInstallationKey(next);
      }));
      if (!ids.size) return;
      const affected = new Set(ids);
      for (const id of ids) for (const slot of this.enabledDependents(id)) affected.add(slot.record.id);
      this.#refreshing = affected;
      for (const [id, slot] of [...this.slots].reverse()) if (affected.has(id)) this.deactivate(slot);
      for (const id of ids) { this.slots.delete(id); this.loadIssues.delete(id); }
      this.eventRoutes.clear();
    }
    for (const id of ids) {
      let record = records.get(id) || { id, active: null, previous: null, enabled: true, uninstalled: false };
      if (record.uninstalled) continue;
      const builtin = this.builtins.get(id);
      let module = builtin;
      // Older cores could be closed after saving the migration marker but
      // before saving the bundled code. Lite can still load the saved package.
      const saved = record.active || (!builtin && !record.previous?.builtin ? record.previous : null);
      // Some older versions retained a deliberate rollback without a migration marker.
      const replace = record.active?.manifest && builtin?.replacesPackageDigests?.includes(record.active.sha256)
        && !record.appliedBuiltinMigrations?.includes(record.active.sha256)
        && !isRolledBack(record.active.manifest.version, rollbackCopy(id, record.previous), builtin.manifest.version);
      if (saved) {
        try { module = await this.#load(id, snapshotPackage(saved), replace, this.initializing && !reloadIds ? builtin : null); }
        catch (error) { module = null; this.loadFailure(id, record, error); }
      } else if (reloadIds) module = this.#independentBuiltin(builtin);
      if (this.closed) return;
      const loadFailed = this.loadIssues.has(id);
      if (saved && !record.active && !loadFailed) {
        record = { ...record, active: saved, previous: null };
        try { await this.store.put(record); } catch (error) { this.errors.push(`${id}: 插件恢复未保存：${error.message}`); }
      }
      if (!loadFailed && replace) {
        const upgraded = { ...record, active: builtin.bundledPackage || null, previous: record.active, appliedBuiltinMigrations: [...(record.appliedBuiltinMigrations || []), record.active.sha256] };
        try {
          const replacement = this.#independentBuiltin(builtin);
          await this.store.put(upgraded); record = upgraded; module = replacement;
          this.context.notify?.(`${builtin.manifest.name}已更新至随核心提供的 ${builtin.manifest.version}`);
        } catch (error) { this.errors.push(`${id}: 内置修复更新未保存：${error.message}`); }
        if (!module) {
          try { module = await this.#load(id, snapshotPackage(saved)); }
          catch (failure) { this.loadFailure(id, record, failure); }
        }
      }
      if (this.closed) return;
      if (!module && !this.loadIssues.has(id)) continue;
      // Full materializes its bundled code before activation. Lite can then load
      // the same installation and rollback records without bundling any plugins.
      if (!loadFailed && builtin?.bundledPackage && (!record.active || record.previous?.builtin)) {
        const portable = { ...record, active: record.active || builtin.bundledPackage,
          previous: record.previous?.builtin ? builtin.bundledPackage : record.previous };
        try { await this.store.put(portable); record = portable; }
        catch (error) {
          this.bundledInstallIssues.set(id, error.message);
          this.errors.push(`${id}: 插件独立保存失败，切换轻量版前请修复存储：${error.message}`);
        }
      }
      if (this.closed) return;
      await this.restoreSlot(id, record, module, builtin);
      if (this.closed) return;
    }
    // Resolve dependencies only after all installed modules have been registered.
    for (const [id, slot] of this.slots) {
      const { record } = slot;
      if (record.enabled) { try { await this.activate(slot); } catch (e) {
        this.errors.push(`${id}: ${e.message}`); this.deactivate(slot);
        // A previous copy can pass replay and fail only during activation.
        // In that case try the builtin once and preserve both original copies.
        const issue = this.loadIssues.get(id), builtin = this.builtins.get(id);
        const alternatives = [];
        if (!e.dependency && !isolated.has(slot.module)) {
          if (!issue && record.previous && !record.previous.builtin) alternatives.push(record.previous);
          if (builtin && builtin !== slot.module) alternatives.push({ builtin: true });
        }
        const persist = this.persistActivationFallback && !issue;
        let recovered = false;
        for (const alt of alternatives) {
          try {
            const fallback = alt.builtin ? this.#independentBuiltin(builtin) : await this.#load(id, snapshotPackage(alt));
            if (!fallback) continue;
            const fallbackRecord = { ...record, active: alt.builtin ? fallback.bundledPackage || null : alt, previous: null };
            const fallbackSlot = this.makeSlot(fallback, persist ? fallbackRecord : record);
            await this.catchUp(fallbackSlot);
            if (this.closed) return;
            this.attachSlot(id, fallbackSlot);
            await this.activate(fallbackSlot);
            if (persist) await this.store.put(fallbackRecord);
            else if (issue) issue.fallback = fallbackRecord.active || { builtin: true };
            else this.loadIssues.set(id, { record, message: e.message, fallback: fallbackRecord.active || { builtin: true } });
            recovered = true;
            break;
          } catch { this.deactivate(this.slots.get(id)); }
        }
        if (!recovered) { this.attachSlot(id, slot); slot.error = e.message; }
      } }
    }
  }
  list() { return [...this.slots.values()].map(s => {
    const builtinFallback = this.loadIssues.has(s.record.id) && s.module === this.builtins.get(s.record.id);
    const previous = rollbackCopy(s.record.id, s.record.previous);
    const rolledBack = isRolledBack(s.module.manifest.version, previous, this.builtins.get(s.record.id)?.manifest.version);
    const error = [s.error, s.active && s.safetyError].filter(Boolean).join('\n');
    const pkg = isolated.get(s.module);
    const access = pkg ? { isolation: 'isolated', authorized: this.#authorized(s.module) } : { isolation: 'native' };
    Object.assign(access, { trusted: false, permissionPending: undefined, permissionDenied: undefined });
    const verified = this.#verified.get(s.module);
    if (verified) Object.assign(access, (s.nativeAccess || nativeAccess(verified, this)).info(s.record.enabled));
    if (pkg && usesRuntimePermissions(pkg.manifest)) {
      access.sha256 = pkg.sha256;
      access.permissionStates = s.permissions?.states() ?? remembered(pkg, this.store, this.settings);
    }
    // Desktop snapshots can land between registration and activation. Keep
    // unfinished slots out of the failure count until their own batch ends.
    const starting = s.record.enabled && !s.active && !error && !access.permissionPending && !access.permissionDenied
      && (this.initializing || this.#refreshing?.has(s.record.id));
    const maintenance = s.maintenance || (starting ? 'restarting' : undefined);
    return { ...s.module.manifest, ...access, enabled: s.record.enabled, active: s.active, error, ...(maintenance ? { maintenance } : {}), hasPrevious: !!previous, rolledBack, source: s.record.active && !builtinFallback ? '插件市场 / 文件' : '内置' };
  }).sort(comparePluginOrder); }
  install(pkg, { updateOnly = false, expectedVersion, backgroundReady, requestPermissions, fromFile = false } = {}) {
    return this.serial(async () => {
      pkg = browserFilePackage && fromFile && !updateOnly && !backgroundReady
        ? await browserFilePackage(pkg, this.#nativePins) : snapshotPackage(pkg);
      const { id, version } = pkg.manifest;
      const module = await this.#load(id, pkg);
      assertInstallVersion(this.slots.get(id)?.module.manifest.version, version, { updateOnly, expectedVersion });
      const result = await this.#withApproval(module, requestPermissions, () =>
        this.swap(id, module, pkg, undefined, { restartDependents: true, backgroundReady }));
      if (requestPermissions && !backgroundReady && !updateOnly) this.#offerNativeAccess(this.slots.get(id));
      return result;
    });
  }
  async swap(id, module, pkg, previousOverride, { restartDependents = false, backgroundReady } = {}) {
    const old = this.slots.get(id);
    const saved = old?.record || this.loadIssues.get(id)?.record;
    if (old && !restartDependents) this.assertUnused(id);
    this.slots.set(id, { module });
    try { this.assertGraph(module); } finally { if (old) this.slots.set(id, old); else this.slots.delete(id); }
    // An explicit repair should roll back to the verified code we were
    // actually using. If the user promotes that exact copy, keep the other
    // half of the old pair (it may only need a newer core to run).
    const fallback = this.loadIssues.get(id)?.fallback;
    const promoted = fallback?.builtin ? !pkg : fallback?.sha256 === pkg?.sha256;
    const previous = fallback && !promoted ? fallback
      : old ? old.record.active || { builtin: true } : saved?.active || saved?.previous || null;
    const record = { id, enabled: saved?.enabled ?? true, uninstalled: false, active: pkg,
      previous: previousOverride === undefined ? rollbackCopy(id, previous) : previousOverride,
      appliedBuiltinMigrations: saved?.appliedBuiltinMigrations || [] };
    this.markLiveCoverage(old);
    const candidate = this.makeSlot(module, record, old?.module === module ? old : undefined);
    if (old?.module !== module) await this.catchUp(candidate);
    if (this.closed) throw new Error('插件安装已取消');
    this.replay(candidate);
    // Download, verification, compilation, graph checks and state construction
    // have already succeeded. Pause only runtime resources, never saved choices.
    const dependents = old && restartDependents ? this.enabledDependents(id) : [];
    // This is the final synchronous boundary before any live control or
    // dependent is torn down. Never sleep here or keep the manager locked.
    if (backgroundReady && !backgroundReady()) return DEFERRED_UPDATE;
    for (const slot of [...dependents].reverse()) { slot.maintenance = 'waiting'; this.deactivate(slot); }
    let updateError;
    const recoveryErrors = [];
    try {
      if (old) { this.markLiveCoverage(old); this.deactivate(old); }
      if (restartDependents) candidate.maintenance = 'updating';
      try {
        this.attachSlot(id, candidate); this.onChange();
        if (record.enabled) await this.activate(candidate);
        if (this.closed) throw new Error('插件安装已取消');
        await this.#save(module, record); this.loadIssues.delete(id); this.bundledInstallIssues.delete(id);
      }
      catch (error) {
        this.deactivate(candidate); this.slots.delete(id); this.eventRoutes.clear();
        if (old && !this.closed) {
          old.maintenance = candidate.maintenance; old.restartUsed = false; old.error = '';
          this.#bindNativeAccess(old);
          await this.catchUp(old);
          if (!this.closed) {
            this.attachSlot(id, old);
            if (old.record.enabled) { try { await this.activate(old); } catch (e) { old.error = e.message; } }
          }
        }
        throw error;
      }
    } catch (error) { updateError = error; }
    finally {
      const failed = new Set();
      if (!this.slots.get(id)?.active) failed.add(id);
      for (const slot of dependents) {
        const dependentId = slot.module.manifest.id;
        if (this.closed) break;
        if (this.slots.get(dependentId) !== slot || !slot.record.enabled) continue;
        slot.maintenance = 'restarting';
        try {
          const blocked = slot.module.manifest.dependencies?.find(dep => failed.has(dep));
          if (blocked) throw this.dependencyError('前置插件「' + (this.slots.get(blocked)?.module.manifest.name || blocked) + '」未能恢复运行');
          // A previous activation error must not consume this restart's retry.
          slot.restartUsed = false;
          this.onChange(); await this.activate(slot);
        } catch (error) {
          this.deactivate(slot); failed.add(dependentId);
          slot.error = '更新后重启失败：' + String(error?.stack || error);
          recoveryErrors.push(new Error(slot.module.manifest.name + '：' + (error?.message || String(error)), { cause: error }));
        } finally { delete slot.maintenance; }
      }
      delete candidate.maintenance;
      const current = this.slots.get(id); if (current) delete current.maintenance;
      for (const slot of dependents) delete slot.maintenance;
      if (!this.closed) this.onChange();
    }
    if (recoveryErrors.length && !this.closed) {
      const message = (updateError ? updateError.message + '\n' : module.manifest.name + ' 已更新，但')
        + '依赖插件重启失败：' + recoveryErrors.map(error => error.message).join('；');
      throw new AggregateError(updateError ? [updateError, ...recoveryErrors] : recoveryErrors, message);
    }
    if (updateError) throw updateError;
    if (this.closed) throw new Error('插件安装已取消');
    return module.manifest;
  }
  enable(id, enabled = true, { requestPermissions } = {}) { return this.serial(async () => {
    const slot = this.slots.get(id); if (!slot) throw new Error('插件未安装');
    if (enabled) {
      await this.#withApproval(slot.module, requestPermissions, () => this.#toggle(slot, true));
      if (requestPermissions) this.#offerNativeAccess(slot);
      return;
    }
    return this.#toggle(slot, false);
  }); }
  async #toggle(slot, enabled) {
    const id = slot.record.id, wasActive = slot.active;
    if (!enabled) this.assertUnused(id);
    if (enabled && !slot.active) {
      slot.restartUsed = false;
      try { await this.activate(slot); }
      catch (e) { slot.error = e?.message || String(e); this.onChange(); throw e; }
    }
    try { await this.#save(slot.module, { ...slot.record, enabled }); } catch (e) { if (enabled && !wasActive) this.deactivate(slot); throw e; }
    slot.record.enabled = enabled;
    if (!enabled) {
      this.deactivate(slot);
      // A disabled, still-authorized reducer tracks the current game. Drop
      // one-time grants before deciding whether that remains permissible.
      this.#bindNativeAccess(slot);
    }
    this.onChange();
  }
  #offerNativeAccess(slot) {
    if (!slot?.nativeAccess?.info(slot.record.enabled).permissionPending) return;
    const { record: { id }, nativeAccess: access } = slot;
    void this.tail.then(() => {
      if (!this.closed && this.slots.get(id) === slot && slot.nativeAccess === access && slot.awaitingAccess)
        return this.requestPendingPermission(id, access.pkg.sha256);
    }).catch(error => { if (!this.closed) this.context.notify?.(error.message); });
  }
  async #restartPermissions(slot) {
    if (this.closed || this.slots.get(slot.record.id) !== slot) return;
    try {
      if (slot.record.enabled && this.#authorized(slot.module)) await this.activate(slot);
    } catch (error) { slot.error = error.message; }
    finally { this.onChange(); }
  }
  async #refreshNativeAccess(forcedId) {
    const affected = new Set();
    for (const [id, slot] of this.slots) {
      if (!this.#verified.has(slot.module)) continue;
      if (id !== forcedId && (!slot.nativeAccess || slot.nativeAccess.fresh())) continue;
      affected.add(slot);
      for (const dependent of this.enabledDependents(id)) affected.add(dependent);
    }
    // Stop all affected scopes before allowing a new one to run. Keep the
    // enabled/rollback records intact. A permission stop is not a load error.
    for (const slot of [...affected].reverse()) this.deactivate(slot);
    this.eventRoutes.clear();
    for (const slot of affected) {
      try {
        const next = this.makeSlot(slot.module, slot.record);
        this.slots.set(slot.record.id, next);
      } catch (error) { slot.error = error.message; }
    }
    for (const slot of affected) {
      const next = this.slots.get(slot.record.id);
      if (next === slot || this.closed || next.awaitingAccess) continue;
      try {
        next.replaying = true;
        try { await this.catchUp(next); } finally { next.replaying = false; }
        if (this.closed) return;
        this.requestReplaySnapshot(next);
        if (next.record.enabled) await this.activate(next);
      } catch (error) { next.error = error.message; }
    }
    this.onChange();
  }
  setTrustedAutoAllow(enabled) { return this.serial(async () => {
    if (this.store?.authorizedDigest) throw Error('请在微端插件管理中修改权限。');
    if (typeof enabled !== 'boolean') throw Error('自动授权选项无效。');
    if (this.trustedAutoAllow === enabled) return;
    this.settings.set(trustedAutoKey, enabled);
    await this.#refreshNativeAccess();
  }); }
  async requestPendingPermission(id, sha256) {
    const slot = this.slots.get(id), access = slot?.nativeAccess;
    if (!access || access.pkg.sha256 !== sha256 || !slot.record.enabled || !slot.awaitingAccess ||
        this.closed || !access.fresh()) throw Error('插件版本或权限已改变，请刷新重试。');
    if (slot.requesting) return slot.requesting;
    // Do not hold the manager's serial queue during a human decision.
    const run = async () => {
      let name;
      while ((name = access.blocked())) {
        if (!await access.request(name, '此原生插件启动时需要使用该权限。', true)) return false;
      }
      return this.serial(async () => {
        if (slot.nativeAccess !== access || this.slots.get(id) !== slot || !slot.record.enabled || !access.fresh()) return false;
        try {
          this.#materializeNative(slot);
          slot.state = slot.module.initialState?.() ?? {};
          slot.cursor = 0; slot.sessionId = null;
          slot.awaitingAccess = false;
          this.eventRoutes.clear();
          slot.replaying = true;
          try { await this.catchUp(slot); } finally { slot.replaying = false; }
          this.requestReplaySnapshot(slot);
          await this.activate(slot);
          if (slot.active) {
            for (const dependent of this.enabledDependents(id)) await this.#restartPermissions(dependent);
          }
          return slot.active;
        } catch (error) { slot.error = error.message; throw error; }
        finally { this.onChange(); }
      });
    };
    slot.requesting = run();
    try { return await slot.requesting; }
    finally { slot.requesting = null; }
  }
  setPermission(id, name, state, sha256) { return this.serial(async () => {
    if (this.store.authorizedDigest) throw Error('请在微端插件管理中修改权限。');
    const slot = this.slots.get(id), pkg = isolated.get(slot?.module);
    const verified = this.#verified.get(slot?.module);
    if (verified && verified.sha256 === sha256) {
      writeNativePermission(verified, this.settings, name, state);
      return this.#refreshNativeAccess(id);
    }
    if (!pkg || pkg.sha256 !== sha256 || !this.#authorized(slot.module)) throw Error('插件版本或授权已改变，请刷新重试。');
    setBrowserPermission(pkg, this.settings, name, state);
    this.deactivate(slot);
    await this.#restartPermissions(slot);
  }); }
  revokePermissions(id) { return this.serial(async () => {
    const slot = this.slots.get(id);
    if (!slot || !isolated.has(slot.module)) throw Error('此插件没有可撤销的隔离授权。');
    if (this.store.authorizedDigest) throw Error('请在微端插件管理中撤销授权。');
    this.assertUnused(id);
    this.settings.set(approvalKey(id), null);
    this.deactivate(slot);
    slot.error = '';
    try { await this.#toggle(slot, false); }
    catch (error) { this.onChange(); throw error; }
  }); }
  disable(id) { return this.enable(id, false); }
  reload(id) { return this.serial(async () => {
    const slot = this.slots.get(id);
    if (!slot) throw new Error('插件未安装');
    if (this.loadIssues.has(id)) throw new Error('插件包加载异常，请刷新游戏重试。');
    return this.swap(id, slot.module, slot.record.active, slot.record.previous ?? null);
  }); }
  rollback(id, { requestPermissions } = {}) { return this.serial(async () => {
    const previous = this.slots.get(id)?.record.previous;
    if (!previous) throw new Error('没有可回退版本');
    const snapshot = previous.builtin ? null : snapshotPackage(previous);
    const module = previous.builtin ? this.#independentBuiltin(this.builtins.get(id)) : await this.#load(id, snapshot);
    if (!module) throw new Error('内置版本不存在');
    return this.#withApproval(module, requestPermissions, () =>
      this.swap(id, module, previous.builtin ? module.bundledPackage || null : snapshot));
  }); }
  uninstall(id) { return this.serial(async () => {
    this.assertUnused(id);
    await this.store.put({ id, uninstalled: true, enabled: false, active: null, previous: null });
    const slot = this.slots.get(id);
    if (slot) this.deactivate(slot);
    const verified = this.#verified.get(slot?.module);
    if (verified && !this.store.authorizedDigest && this.settings.get(nativeKey(verified))) this.settings.set(nativeKey(verified), null);
    // A damaged or incompatible copy may have no slot but still have a grant.
    if (!this.store.authorizedDigest && this.settings.get(approvalKey(id))) this.settings.set(approvalKey(id), null);
    this.slots.delete(id); this.eventRoutes.clear(); this.loadIssues.delete(id);
    this.bundledInstallIssues.delete(id); this.onChange();
  }); }
  restoreBuiltin(id) { return this.serial(async () => { const module = this.#independentBuiltin(this.builtins.get(id)); if (!module) throw new Error('没有此内置插件'); return this.swap(id, module, module.bundledPackage || null); }); }
  dispose() { this.closed = true; this.context.window?.removeEventListener?.('storage', this.onStorage); this.unsubscribe(); for (const slot of [...this.slots.values()].reverse()) this.deactivate(slot); this.eventRoutes.clear(); }
}
