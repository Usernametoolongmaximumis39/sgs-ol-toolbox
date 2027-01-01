'use strict';

const fs = require('fs').promises;
const path = require('path');
const { createHash, randomBytes } = require('crypto');
const { Script } = require('vm');
const { PACKAGE_FORMAT, canonical, classifyPackage, prepareFilePackage, snapshotPackage, validateManifest } = require('../src/core/packages.js');
const { assertInstallVersion, compareVersions, isRolledBack } = require('../src/market/updates.js');
const { MarketClient } = require('../src/market/client.js');
const { usesRuntimePermissions } = require('../src/shared/plugin-permissions.js');
const { nativePermissionsFor } = require('../src/shared/native-permissions.js');
const { decompress } = require('../src/shared/vendor/fzstd.js');

const validId = id => typeof id === 'string' && /^[a-z][a-z0-9.-]{0,63}$/.test(id);
const validHash = hash => typeof hash === 'string' && /^[a-f0-9]{64}$/i.test(hash);
const fileLimit = 128 * 1024 * 1024;
const desktopPins = typeof __SGS_TOOLBOX_DESKTOP_PINS__ === 'undefined' ? {} : __SGS_TOOLBOX_DESKTOP_PINS__;

function checkedPackage(pkg, id) {
  if (pkg == null) return null;
  if (pkg.format !== PACKAGE_FORMAT || pkg.manifest?.id !== id || typeof pkg.code !== 'string' ||
    pkg.code.length > 10 * 1024 * 1024 || !validHash(pkg.sha256)) throw new Error('插件包格式无效');
  pkg = snapshotPackage(pkg);
  validateManifest(pkg.manifest, { checkCompatibility: false });
  const hash = createHash('sha256').update(canonical(pkg.manifest) + '\n' + pkg.code).digest('hex');
  if (hash !== pkg.sha256) throw new Error('插件包摘要校验失败');
  return pkg;
}

// Only an accepted catalog may authorize package mirrors. In particular the
// digest in the JSON describes canonical(manifest) + LF + code, not the file.
function createMarketDownloads() {
  let entries = new Map();
  let origin;
  return async function readMarket(base, resource, cached, download) {
    const market = new MarketClient({ baseUrl: base, fetchImpl: () => {} });
    const catalog = resource === 'catalog.json';
    const entry = origin === market.baseUrl && entries.get(resource);
    function validate(bytes) {
      const data = JSON.parse(bytes.toString('utf8'));
      if (catalog) return market.validateCatalog(data);
      if (entry) market.validatePackage(entry, data);
      const [, id, file] = resource.split('/');
      const pkg = checkedPackage(data, id);
      if (!pkg || pkg.manifest.version + '.json' !== file) throw Error('插件包路径与版本不一致');
    }
    let bytes = cached;
    if (bytes) {
      try { validate(bytes); } catch (_) { bytes = null; }
    }
    if (!bytes) bytes = await download({ validate, authenticated: !catalog && !!entry });
    const result = validate(bytes);
    if (catalog) {
      entries = new Map(result.plugins.map(item => [
        market.resolvePackageUrl(item.packageUrl).slice(market.baseUrl.length + 1), item
      ]));
      origin = market.baseUrl;
    }
    return bytes.toString('utf8');
  };
}

function checkedRecord(value) {
  if (!value || !validId(value.id) || typeof value.enabled !== 'boolean' ||
    (value.uninstalled !== undefined && typeof value.uninstalled !== 'boolean') ||
    (value.mergedInto !== undefined && !validId(value.mergedInto)) ||
    (value.appliedBuiltinMigrations !== undefined && (!Array.isArray(value.appliedBuiltinMigrations) || !value.appliedBuiltinMigrations.every(validHash)))) {
    throw new Error('插件安装记录无效');
  }
  const { id } = value;
  return {
    id, enabled: value.enabled, uninstalled: value.uninstalled === true,
    active: checkedPackage(value.active, id),
    previous: value.previous?.builtin === true ? { builtin: true } : checkedPackage(value.previous, id),
    ...(value.mergedInto && { mergedInto: value.mergedInto }),
    appliedBuiltinMigrations: value.appliedBuiltinMigrations || []
  };
}

const marketKeys = ['marketAutoUpdate', 'marketOnlyUninstalled'];
// Old uninstall markers may retain enabled=true. A missing package must be
// null here so dependency checks never attempt to read a boolean's manifest.
const installed = record => !record || record.uninstalled ? null
  : record.active ?? (record.previous?.builtin ? null : record.previous ?? null);

// The grant belongs to the host's library entry, never to the package or
// the game-provided record. Only a desktop decision can create a new grant.
function retainedGrant(entry, pkg) {
  if (!pkg?.manifest.permissions || entry?.authorizedDigest !== pkg.sha256) return {};
  const grant = { authorizedDigest: pkg.sha256 };
  if (usesRuntimePermissions(pkg.manifest)) {
    grant.permissionStates = Object.fromEntries(pkg.manifest.permissions
      .filter(name => ['allow', 'deny'].includes(entry.permissionStates?.[name]))
      .map(name => [name, entry.permissionStates[name]]));
  }
  return grant;
}

function getBundledPlugins(source) {
  if (!/^\/\/ 三国杀OL工具箱 · 微端 (?:FULL|MAX) · /.test(source)) return [];
  const archive = /\n\/\/ sgs-toolbox-bundled-plugins-v1\n"([A-Za-z0-9+/=]+)"\n\);\s*$/.exec(source)?.[1] ||
    /\batob\(["'](KLUv\/[A-Za-z0-9+/=]+)["']\)/.exec(source)?.[1];
  if (!archive) return [];
  return JSON.parse(Buffer.from(decompress(Buffer.from(archive, 'base64'))).toString('utf8'));
}

function checkDependencies(entries, manifest, enabled) {
  const seen = new Set(), visiting = new Set();
  function visit(plugin) {
    if (visiting.has(plugin.id)) throw new Error('前置插件循环依赖：' + plugin.name);
    if (seen.has(plugin.id)) return;
    visiting.add(plugin.id);
    for (const id of plugin.dependencies || []) {
      const record = entries.get(id)?.record;
      const dependency = id === manifest.id ? manifest : installed(record)?.manifest;
      if (enabled && (!dependency || (id !== manifest.id && !record.enabled))) {
        throw new Error('请先安装并启用前置插件「' + (dependency?.name || id) + '」。');
      }
      if (dependency) visit(dependency);
    }
    visiting.delete(plugin.id);
    seen.add(plugin.id);
  }
  visit(manifest);
}

function createPluginStore(getDirectory, readBundled = () => [], nativePins = desktopPins) {
  const beta = typeof __SGS_TOOLBOX_BETA__ !== 'undefined' && __SGS_TOOLBOX_BETA__;
  const stable = () => path.join(getDirectory(), 'sgs-toolbox-plugins.json');
  const preview = () => path.join(getDirectory(), 'sgs-toolbox-beta-plugins.json');
  // Keep both predecessor files intact so a downgraded host never opens a
  // library containing packages that require 0.7.
  const filename = () => beta ? preview() : path.join(getDirectory(), 'sgs-toolbox-plugins-0.7.json');
  let records, tail = Promise.resolve(), migrated = false, preferences = {};
  // This table is owned by the desktop host. A page can write installation
  // records, but cannot replace a denial by removing and re-importing one.
  let trustedPermissions = {}, policyRevision = 0;
  const trustedAutoAllow = () => preferences.trustedAutoAllow !== false;
  let bundled;
  function builtins() {
    if (!bundled) bundled = new Map(readBundled().map(pkg => [pkg.manifest.id, checkedPackage(pkg, pkg.manifest.id)]));
    return bundled;
  }
  function accessFor(pkg) {
    const mode = classifyPackage(pkg, nativePins);
    if (mode === 'isolated' && builtins().has(pkg.manifest.id)) throw new Error('隔离插件不能占用随附插件 ID。');
    return mode;
  }
  function trustedStates(id, sha256) {
    const saved = trustedPermissions[sha256];
    return Object.fromEntries(nativePermissionsFor(id)
      .filter(name => ['allow', 'deny', 'ask'].includes(saved?.[name]))
      .map(name => [name, saved[name]]));
  }
  function sharedEntry(entry) {
    const pkg = installed(entry.record);
    const { id } = entry.record;
    const data = { record: entry.record, revision: entry.revision };
    // Restoring an earlier copy or a bundled fallback must honor the exact
    // digest's policy, even before the game persists that recovery.
    const fallback = nativePins[id];
    if (Array.isArray(fallback)) {
      const saved = fallback.filter(hash => hash !== pkg?.sha256 && trustedPermissions[hash]);
      // A signed rollback copy may postdate this host's entire pin table.
      // Check it independently before exposing its saved decisions.
      const previous = entry.record.previous;
      if (previous?.nativeSignature && previous.sha256 !== pkg?.sha256 &&
          !fallback.includes(previous.sha256) && trustedPermissions[previous.sha256]) {
        try { if (accessFor(previous) === 'native') saved.push(previous.sha256); }
        catch (_) { /* A rejected rollback copy has no authority. */ }
      }
      if (saved.length) data.fallbackPermissions = Object.fromEntries(saved.map(hash => [hash, trustedStates(id, hash)]));
    }
    if (pkg && !pkg.manifest.permissions) {
      // Stored packages may no longer be pinned in this release.
      try {
        if (accessFor(pkg) === 'native') return { ...data, trustedDigest: pkg.sha256, permissionStates: trustedStates(id, pkg.sha256) };
      } catch (_) {}
    }
    return { ...data, ...retainedGrant(entry, pkg) };
  }
  async function readFile(file) {
    const info = await fs.stat(file).catch(error => { if (error.code !== 'ENOENT') throw error; return null; });
    if (!info) return null;
    if (info?.size > fileLimit) throw new Error('共享插件库文件过大');
    const value = info ? JSON.parse(await fs.readFile(file, 'utf8')) : { version: 1, entries: [] };
    if (value?.version !== 1 || !Array.isArray(value.entries)) throw new Error('共享插件库格式无效');
    const next = new Map();
    for (const entry of value.entries) {
      if (!['primary', 'other', 'write'].includes(entry?.source) || !Number.isSafeInteger(entry.revision) || entry.revision < 1) {
        throw new Error('共享插件库记录无效');
      }
      const record = checkedRecord(entry.record);
      if (next.has(record.id)) throw new Error('共享插件库存在重复记录');
      next.set(record.id, { revision: entry.revision, source: entry.source, record, ...retainedGrant(entry, installed(record)),
        ...(entry.enabledManaged === true && { enabledManaged: true }) });
    }
    const preferences = Object.fromEntries([...marketKeys, 'trustedAutoAllow']
      .filter(key => typeof value.preferences?.[key] === 'boolean').map(key => [key, value.preferences[key]]));
    const permissions = Object.fromEntries(Object.entries(value.trustedPermissions || {}).filter(([digest]) => validHash(digest)));
    return { entries: next, migrated: value.enabledMigrated === true, preferences, permissions };
  }
  async function read() {
    if (records) return records;
    let library = await readFile(filename());
    const seed = !library && !beta;
    if (!library) {
      library = await readFile(stable());
      const trial = !beta && await readFile(preview());
      if (!library) library = trial;
      else if (trial) {
        // Versions and revisions in different files are not comparable.
        // Keep the stable rollback pair on conflict, with an explicit stop
        // or uninstall in either library taking precedence over auto-start.
        for (const [id, entry] of trial.entries) {
          const old = library.entries.get(id);
          if (!old || (!old.record.uninstalled && entry.record.uninstalled)) library.entries.set(id, entry);
          else if (!entry.record.enabled && !old.record.uninstalled) old.record.enabled = false;
        }
        library.preferences = { ...trial.preferences, ...library.preferences };
        if (trial.preferences.trustedAutoAllow === false) library.preferences.trustedAutoAllow = false;
        for (const [digest, states] of Object.entries(trial.permissions)) {
          if (library.permissions[digest] == null) library.permissions[digest] = {};
          const saved = library.permissions[digest];
          for (const [key, state] of Object.entries(states || {})) {
            if (state === 'deny' || (state === 'ask' && saved[key] !== 'deny')) saved[key] = state;
          }
        }
      }
    }
    const next = library?.entries || new Map();
    if (seed && library) for (const entry of next.values()) {
      entry.source = 'write';
      entry.enabledManaged = true;
    }
    migrated = library?.migrated ?? false;
    preferences = library?.preferences || {};
    trustedPermissions = library?.permissions || {};
    for (const [id, pkg] of builtins()) {
      const existing = next.get(id);
      if (!existing) next.set(id, { record: checkedRecord({ id, enabled: true, active: pkg }), revision: 1, source: 'other' });
      else if (!existing.record.uninstalled && (!existing.record.active || existing.record.previous?.builtin)) {
        existing.record = { ...existing.record, active: existing.record.active || pkg,
          previous: existing.record.previous?.builtin ? pkg : existing.record.previous };
      }
    }
    if (seed && library) await save(next);
    return (records = next);
  }
  async function save(next, enabledMigrated = migrated, nextPreferences = preferences, nextTrusted = trustedPermissions) {
    const file = filename();
    const data = JSON.stringify({ version: 1, entries: [...next.values()], enabledMigrated, preferences: nextPreferences,
      trustedPermissions: nextTrusted });
    if (Buffer.byteLength(data) > fileLimit) throw new Error('共享插件库超过容量上限');
    const temp = file + '.' + randomBytes(8).toString('hex') + '.tmp';
    await fs.mkdir(path.dirname(file), { recursive: true });
    try {
      await fs.writeFile(temp, data, { flag: 'wx', mode: 0o600 });
      await fs.rename(temp, file);
      records = next;
      migrated = enabledMigrated;
      if (trustedAutoAllow() !== (nextPreferences.trustedAutoAllow !== false)) policyRevision++;
      preferences = nextPreferences;
      trustedPermissions = nextTrusted;
    } finally { await fs.unlink(temp).catch(() => {}); }
  }
  const snapshot = entries => ({ entries: [...entries.values()].map(sharedEntry), globalEnabled: true, trustedAutoAllow: trustedAutoAllow() });
  function serial(action) {
    const work = tail.then(async () => {
      return action(await read());
    });
    tail = work.catch(() => {});
    return work;
  }
  function permissionEntry(current, id, sha256, name) {
    const entry = current.get(id), pkg = installed(entry?.record);
    const trusted = pkg && pkg.sha256 === sha256 && accessFor(pkg) === 'native';
    const manifest = trusted ? { ...pkg.manifest, permissions: nativePermissionsFor(id) } : pkg?.manifest;
    if (!pkg || pkg.sha256 !== sha256 || !trusted && (entry.authorizedDigest !== sha256 || !usesRuntimePermissions(manifest)) ||
        !manifest.permissions.includes(name)) {
      throw new Error('此版本未获准启动或未声明该权限。');
    }
    return { entry, manifest, trusted, policyRevision };
  }
  async function updatePermission(current, { entry, trusted }, name, state) {
    const pkg = installed(entry.record);
    const permissionStates = trusted ? trustedStates(entry.record.id, pkg.sha256) : { ...entry.permissionStates };
    if (state === (trusted ? 'auto' : 'ask')) delete permissionStates[name];
    else if (state === 'allow' || state === 'deny' || trusted && state === 'ask') permissionStates[name] = state;
    else throw new Error('无效的插件权限选择。');
    const next = { ...entry, revision: entry.revision + 1 };
    let decisions = trustedPermissions;
    if (trusted) {
      decisions = { ...trustedPermissions };
      if (Object.keys(permissionStates).length) decisions[pkg.sha256] = permissionStates;
      else delete decisions[pkg.sha256];
    } else next.permissionStates = permissionStates;
    await save(new Map(current).set(entry.record.id, next), migrated, preferences, decisions);
    return next;
  }
  // Keep the library unlocked during interaction. Only the trusted shell
  // callback can supply a decision. No game IPC field is an approval.
  async function requestPermission({ id, sha256, name, reason = '' }, prompt) {
    const target = await serial(current => permissionEntry(current, id, sha256, name));
    const { entry, manifest, trusted } = target;
    const result = (decision, row) => ({ decision, revision: row.revision, trustedAutoAllow: trustedAutoAllow(),
      permissionStates: sharedEntry(row).permissionStates });
    if (!entry.record.enabled) throw new Error('插件已停用。');
    const state = sharedEntry(entry).permissionStates?.[name];
    if (state === 'allow' || state === 'deny') return result(state, entry);
    if (trusted && !state && trustedAutoAllow()) return result('allow', entry);
    if (!prompt || typeof reason !== 'string' || reason.length > 160 ||
        /[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/.test(reason)) return { decision: 'dismiss' };
    const decision = await prompt({ manifest, sha256, name, reason, trusted });
    return serial(async current => {
      if (current.get(id) !== entry || trusted && target.policyRevision !== policyRevision ||
          !['allow', 'deny', 'once'].includes(decision)) return { decision: 'dismiss' };
      if (decision === 'once') return result(decision, entry);
      const updated = await updatePermission(current, target, name, decision);
      return { ...result(decision, updated), changed: [id], reloadId: id };
    });
  }
  function request(message, primary, prompt) {
    if (message?.action === 'permission-request') return requestPermission(message, prompt);
    return serial(async current => {
      if (message?.action === 'list') return snapshot(current);
      if (message?.action === 'migrate-enabled') {
        if (!primary || migrated) return snapshot(current);
        const enabled = message.enabled;
        if (enabled && (typeof enabled !== 'object' || Array.isArray(enabled) || Object.keys(enabled).length > 256)) {
          throw new Error('插件启用状态无效');
        }
        const next = new Map(current), changed = [];
        for (const [id, entry] of current) {
          const pkg = installed(entry.record);
          if (entry.enabledManaged || !pkg || typeof enabled?.[id] !== 'boolean' || entry.record.enabled === enabled[id]) continue;
          if (enabled[id] && pkg.manifest.permissions && entry.authorizedDigest !== pkg.sha256) continue;
          next.set(id, { ...entry, revision: entry.revision + 1, record: { ...entry.record, enabled: enabled[id] } });
          changed.push(id);
        }
        const legacyPreferences = Object.fromEntries(marketKeys.filter(key => typeof message.preferences?.[key] === 'boolean')
          .map(key => [key, message.preferences[key]]));
        await save(next, true, { ...legacyPreferences, ...preferences });
        return { ...snapshot(next), changed };
      }
      if (!['import', 'put'].includes(message?.action) || !Array.isArray(message.entries) ||
        message.entries.length > 256) throw new Error('共享插件库操作无效');
      const next = new Map(current);
      const changed = [];
      let skipped = 0;
      for (const item of message.entries) {
        let record;
        try {
          record = checkedRecord(item?.record);
          const pkg = installed(record);
          if (pkg) accessFor(pkg);
        }
        catch (error) {
          if (message.action === 'put') throw error;
          skipped++;
          continue;
        }
        const { id } = record;
        const existing = next.get(id);
        const revision = existing?.revision || 0;
        if (message.action === 'import') {
          if (existing && !(primary && existing.source === 'other')) continue;
          if (!primary && record.uninstalled && !record.mergedInto) continue;
        } else if (item.revision !== revision) {
          throw new Error('另一个标签已修改此插件，请重试');
        }
        const pkg = installed(record);
        const grant = retainedGrant(existing, pkg);
        if (pkg?.manifest.permissions && !grant.authorizedDigest) {
          if (message.action === 'put') throw new Error('请在微端插件市场确认该版本的权限。');
          record.enabled = false;
        }
        const initial = message.action === 'import' || (message.seed === true && !existing);
        const enabledManaged = existing?.enabledManaged || (message.action === 'put' && !initial && existing?.record.enabled !== record.enabled);
        next.set(id, { record, ...grant, revision: revision + 1, source: initial ? (primary ? 'primary' : 'other') : 'write', ...(enabledManaged && { enabledManaged: true }) });
        changed.push(id);
      }
      if (changed.length) await save(next);
      const saved = message.action === 'import' ? snapshot(next)
        : { entries: changed.map(id => sharedEntry(next.get(id))), globalEnabled: true, trustedAutoAllow: trustedAutoAllow() };
      return { ...saved, changed, skipped };
    });
  }
  function desktop({ operation, args = [] }, coreVersion) {
    return serial(async current => {
      const state = () => ({
        plugins: [...records.values()].flatMap(({ record, authorizedDigest, permissionStates }) => {
          const pkg = installed(record);
          if (!pkg) return [];
          let isolation, error = '';
          try { isolation = accessFor(pkg); }
          catch (e) { isolation = 'blocked'; error = e.message; }
          const trusted = isolation === 'native';
          const authorized = trusted || (isolation === 'isolated' && authorizedDigest === pkg.sha256);
          const permissions = trusted ? nativePermissionsFor(pkg.manifest.id) : pkg.manifest.permissions;
          const saved = trusted && trustedStates(record.id, pkg.sha256);
          // The package cannot pretend a maintenance task is in progress and
          // thereby suppress the user's disable, revoke or uninstall controls.
          return [{ ...pkg.manifest, isolation, trusted, authorized, error, active: false, maintenance: undefined,
            permissions, permissionPending: undefined, permissionDenied: undefined, sha256: pkg.sha256,
            permissionStates: trusted ? Object.fromEntries(permissions.map(name => [name, saved[name] ?? 'auto']))
              : isolation === 'isolated' && usesRuntimePermissions(pkg.manifest) ? { ...permissionStates } : undefined,
            enabled: record.enabled, runtimePending: record.enabled && authorized,
            rolledBack: isRolledBack(pkg.manifest.version, record.previous, builtins().get(record.id)?.manifest.version),
            hasPrevious: Boolean(record.previous && (record.active || record.previous.builtin)), source: '本机共享插件库' }];
        }),
        builtins: [...builtins().keys()], preferences, trustedAutoAllow: trustedAutoAllow()
      });
      if (operation === 'snapshot') return { state: state() };
      const [key, value] = args;
      if (operation === 'preference' && (marketKeys.includes(key) || key === 'trustedAutoAllow') && typeof value === 'boolean') {
        const policyChanged = key === 'trustedAutoAllow' && value !== trustedAutoAllow();
        await save(current, migrated, { ...preferences, [key]: value });
        return { state: state(), policyChanged };
      }
      const id = operation === 'install' ? key?.manifest?.id : key;
      if (!validId(id)) throw new Error('插件 ID 无效');
      const entry = current.get(id), old = entry?.record;
      const active = installed(old);
      const options = value && typeof value === 'object' ? value : {};
      if (operation === 'permission') {
        const target = permissionEntry(current, id, options.sha256, options.name);
        await updatePermission(current, target, options.name, options.state);
        return { state: state(), changed: [id], reloadId: id };
      }
      const enabled = typeof value === 'boolean' ? value : options.enabled;
      const revoke = operation === 'enable' && enabled === false && options.revoke === true;
      if (operation === 'reload' && active) return { state: state(), reloadId: id };
      if (!active && !['install', 'restoreBuiltin'].includes(operation)) throw new Error('插件未安装');
      if (operation === 'uninstall' || operation === 'rollback' || (operation === 'enable' && enabled === false)) {
        const dependents = [...current.values()].map(({ record }) => record).filter(record =>
          record.enabled && installed(record)?.manifest.dependencies?.includes(id));
        if (dependents.length) throw new Error('请先停用依赖此插件的：' + dependents.map(record => installed(record).manifest.name).join('、'));
      }
      let record;
      if (operation === 'uninstall') record = { id, uninstalled: true, enabled: false, active: null, previous: null };
      else if (operation === 'enable' && typeof enabled === 'boolean') {
        if (enabled) checkDependencies(current, active.manifest, true);
        record = { ...old, enabled };
      } else {
        const builtin = builtins().get(id);
        let pkg;
        if (operation === 'install') {
          const file = options.fromFile === true && !options.updateOnly;
          pkg = checkedPackage(file ? await prepareFilePackage(key, nativePins) : key, id);
          assertInstallVersion(active?.manifest.version, pkg.manifest.version, {
            updateOnly: value === true || value?.updateOnly === true, expectedVersion: value?.expectedVersion,
          });
        } else if (operation === 'rollback') pkg = old.previous?.builtin ? builtin : old.previous;
        else if (operation === 'restoreBuiltin') pkg = builtin;
        if (!pkg) throw new Error('没有可用的插件版本');
        record = { ...old, id, enabled: old?.uninstalled ? true : old?.enabled ?? true, uninstalled: false,
          active: pkg, previous: active || null };
        checkDependencies(current, pkg.manifest, record.enabled);
      }
      const pkg = installed(record);
      const grant = revoke ? {} : retainedGrant(entry, pkg);
      if (options.approvedDigest !== undefined &&
          (options.approvedDigest !== pkg?.sha256 || options.approvedRevision !== (entry?.revision || 0))) {
        throw new Error('插件安装状态已改变，请重新确认权限。');
      }
      if (pkg && (operation !== 'enable' || enabled)) {
        const isolation = accessFor(pkg);
        if (pkg.manifest.minCoreVersion && coreVersion && compareVersions(pkg.manifest.minCoreVersion, coreVersion) > 0) {
          throw new Error('请先将核心更新至 ' + pkg.manifest.minCoreVersion + ' 或更高版本。');
        }
        if (isolation === 'native' && operation === 'install') {
          new Script('(function () { "use strict";\n' + pkg.code + '\n})', { filename: id + '.js' });
        }
        if (isolation === 'isolated' && !grant.authorizedDigest) {
          // No write lock is held while the user decides. Recheck both the
          // exact bytes and the library revision on the second invocation.
          const revision = entry?.revision || 0;
          if (options.requestPermissions === true) {
            return { state: { permissionRequest: { manifest: pkg.manifest, sha256: pkg.sha256, revision } } };
          }
          if (options.approvedDigest === undefined) {
            throw new Error('此版本尚未授权，请在微端插件市场手动确认权限。');
          }
          grant.authorizedDigest = pkg.sha256;
        }
      }
      const next = new Map(current);
      next.set(id, { record: checkedRecord(record), ...grant, revision: (entry?.revision || 0) + 1,
        source: 'write', ...((entry?.enabledManaged || operation === 'enable' || operation === 'uninstall') && { enabledManaged: true }) });
      let decisions = trustedPermissions;
      if (operation === 'uninstall' && trustedPermissions[active.sha256]) {
        decisions = { ...trustedPermissions };
        delete decisions[active.sha256];
      }
      await save(next, migrated, preferences, decisions);
      const authorizationChanged = grant.authorizedDigest !== entry?.authorizedDigest;
      return { state: state(), changed: [id], ...(authorizationChanged && { reloadId: id }) };
    });
  }
  return { request, desktop };
}

module.exports = { createPluginStore, getBundledPlugins, createMarketDownloads };
