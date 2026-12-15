'use strict';

const fs = require('fs').promises;
const path = require('path');
const { createHash, randomBytes } = require('crypto');
const { Script } = require('vm');
const { PACKAGE_FORMAT, canonical, validateManifest } = require('../src/core/packages.js');
const { assertInstallVersion, compareVersions } = require('../src/market/updates.js');
const { MarketClient } = require('../src/market/client.js');
const { decompress } = require('../src/shared/vendor/fzstd.js');

const validId = id => typeof id === 'string' && /^[a-z][a-z0-9.-]{0,63}$/.test(id);
const validHash = hash => typeof hash === 'string' && /^[a-f0-9]{64}$/i.test(hash);
const fileLimit = 128 * 1024 * 1024;

function checkedPackage(pkg, id) {
  if (pkg == null) return null;
  if (pkg.format !== PACKAGE_FORMAT || pkg.manifest?.id !== id || typeof pkg.code !== 'string' ||
    pkg.code.length > 10 * 1024 * 1024 || !validHash(pkg.sha256)) throw new Error('插件包格式无效');
  validateManifest(pkg.manifest, { checkCompatibility: false });
  const hash = createHash('sha256').update(canonical(pkg.manifest) + '\n' + pkg.code).digest('hex');
  if (hash !== pkg.sha256.toLowerCase()) throw new Error('插件包摘要校验失败');
  return { format: PACKAGE_FORMAT, manifest: pkg.manifest, code: pkg.code, sha256: pkg.sha256 };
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

function createPluginStore(getDirectory, readBundled = () => []) {
  const filename = () => path.join(getDirectory(), 'sgs-toolbox-plugins.json');
  let records, tail = Promise.resolve(), migrated = false, preferences = {};
  let bundled;
  function builtins() {
    if (!bundled) bundled = new Map(readBundled().map(pkg => [pkg.manifest.id, checkedPackage(pkg, pkg.manifest.id)]));
    return bundled;
  }
  async function read() {
    if (records) return records;
    const file = filename();
    const info = await fs.stat(file).catch(error => { if (error.code !== 'ENOENT') throw error; return null; });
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
      next.set(record.id, { revision: entry.revision, source: entry.source, record, ...(entry.enabledManaged === true && { enabledManaged: true }) });
    }
    migrated = value.enabledMigrated === true;
    preferences = Object.fromEntries(marketKeys.filter(key => typeof value.preferences?.[key] === 'boolean').map(key => [key, value.preferences[key]]));
    for (const [id, pkg] of builtins()) {
      const existing = next.get(id);
      if (!existing) next.set(id, { record: checkedRecord({ id, enabled: true, active: pkg }), revision: 1, source: 'other' });
      else if (!existing.record.uninstalled && (!existing.record.active || existing.record.previous?.builtin)) {
        existing.record = { ...existing.record, active: existing.record.active || pkg,
          previous: existing.record.previous?.builtin ? pkg : existing.record.previous };
      }
    }
    return (records = next);
  }
  async function save(next, enabledMigrated = migrated, nextPreferences = preferences) {
    const file = filename();
    const data = JSON.stringify({ version: 1, entries: [...next.values()], enabledMigrated, preferences: nextPreferences });
    if (Buffer.byteLength(data) > fileLimit) throw new Error('共享插件库超过容量上限');
    const temp = file + '.' + randomBytes(8).toString('hex') + '.tmp';
    await fs.mkdir(path.dirname(file), { recursive: true });
    try {
      await fs.writeFile(temp, data, { flag: 'wx', mode: 0o600 });
      await fs.rename(temp, file);
      records = next;
      migrated = enabledMigrated;
      preferences = nextPreferences;
    } finally { await fs.unlink(temp).catch(() => {}); }
  }
  const snapshot = entries => [...entries.values()].map(({ record, revision }) => ({ record, revision }));
  function serial(action) {
    const work = tail.then(async () => {
      return action(await read());
    });
    tail = work.catch(() => {});
    return work;
  }
  function request(message, primary) {
    return serial(async current => {
      if (message?.action === 'list') return { entries: snapshot(current), globalEnabled: true };
      if (message?.action === 'migrate-enabled') {
        if (!primary || migrated) return { entries: snapshot(current), globalEnabled: true };
        const enabled = message.enabled;
        if (enabled && (typeof enabled !== 'object' || Array.isArray(enabled) || Object.keys(enabled).length > 256)) {
          throw new Error('插件启用状态无效');
        }
        const next = new Map(current), changed = [];
        for (const [id, entry] of current) {
          if (entry.enabledManaged || !installed(entry.record) || typeof enabled?.[id] !== 'boolean' || entry.record.enabled === enabled[id]) continue;
          next.set(id, { ...entry, revision: entry.revision + 1, record: { ...entry.record, enabled: enabled[id] } });
          changed.push(id);
        }
        const legacyPreferences = Object.fromEntries(marketKeys.filter(key => typeof message.preferences?.[key] === 'boolean')
          .map(key => [key, message.preferences[key]]));
        await save(next, true, { ...legacyPreferences, ...preferences });
        return { entries: snapshot(next), globalEnabled: true, changed };
      }
      if (!['import', 'put'].includes(message?.action) || !Array.isArray(message.entries) ||
        message.entries.length > 256) throw new Error('共享插件库操作无效');
      const next = new Map(current);
      const changed = [];
      let skipped = 0;
      for (const item of message.entries) {
        let record;
        try { record = checkedRecord(item?.record); }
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
        const initial = message.action === 'import' || (message.seed === true && !existing);
        const enabledManaged = existing?.enabledManaged || (message.action === 'put' && !initial && existing?.record.enabled !== record.enabled);
        next.set(id, { record, revision: revision + 1, source: initial ? (primary ? 'primary' : 'other') : 'write', ...(enabledManaged && { enabledManaged: true }) });
        changed.push(id);
      }
      if (changed.length) await save(next);
      const entries = message.action === 'import' ? snapshot(next)
        : changed.map(id => { const { record, revision } = next.get(id); return { record, revision }; });
      return { entries, changed, skipped, globalEnabled: true };
    });
  }
  function desktop({ operation, args = [] }, coreVersion) {
    return serial(async current => {
      const state = () => ({
        plugins: [...records.values()].flatMap(({ record }) => {
          const pkg = installed(record);
          return pkg ? [{ ...pkg.manifest, enabled: record.enabled, runtimePending: record.enabled,
            hasPrevious: Boolean(record.previous && (record.active || record.previous.builtin)), source: '本机共享插件库' }] : [];
        }),
        builtins: [...builtins().keys()], preferences
      });
      if (operation === 'snapshot') return { state: state() };
      const [key, value] = args;
      if (operation === 'preference' && marketKeys.includes(key) && typeof value === 'boolean') {
        await save(current, migrated, { ...preferences, [key]: value });
        return { state: state() };
      }
      const id = operation === 'install' ? key?.manifest?.id : key;
      if (!validId(id)) throw new Error('插件 ID 无效');
      const entry = current.get(id), old = entry?.record;
      const active = installed(old);
      if (operation === 'reload' && active) return { state: state(), reloadId: id };
      if (!active && !['install', 'restoreBuiltin'].includes(operation)) throw new Error('插件未安装');
      if (operation === 'uninstall' || operation === 'rollback' || (operation === 'enable' && value === false)) {
        const dependents = [...current.values()].map(({ record }) => record).filter(record =>
          record.enabled && installed(record)?.manifest.dependencies?.includes(id));
        if (dependents.length) throw new Error('请先停用依赖此插件的：' + dependents.map(record => installed(record).manifest.name).join('、'));
      }
      let record;
      if (operation === 'uninstall') record = { id, uninstalled: true, enabled: false, active: null, previous: null };
      else if (operation === 'enable' && typeof value === 'boolean') {
        if (value) checkDependencies(current, active.manifest, true);
        record = { ...old, enabled: value };
      } else {
        const builtin = builtins().get(id);
        let pkg;
        if (operation === 'install') {
          pkg = checkedPackage(key, id);
          assertInstallVersion(active?.manifest.version, pkg.manifest.version, {
            updateOnly: value === true || value?.updateOnly === true, expectedVersion: value?.expectedVersion,
          });
          new Script('(function () { "use strict";\n' + pkg.code + '\n})', { filename: id + '.js' });
        } else if (operation === 'rollback') pkg = old.previous?.builtin ? builtin : old.previous;
        else if (operation === 'restoreBuiltin') pkg = builtin;
        if (!pkg) throw new Error('没有可用的插件版本');
        if (pkg.manifest.minCoreVersion && coreVersion && compareVersions(pkg.manifest.minCoreVersion, coreVersion) > 0) {
          throw new Error('请先将核心更新至 ' + pkg.manifest.minCoreVersion + ' 或更高版本。');
        }
        record = { ...old, id, enabled: old?.uninstalled ? true : old?.enabled ?? true, uninstalled: false,
          active: pkg, previous: active || null };
        checkDependencies(current, pkg.manifest, record.enabled);
      }
      const next = new Map(current);
      next.set(id, { record: checkedRecord(record), revision: (entry?.revision || 0) + 1,
        source: 'write', ...((entry?.enabledManaged || operation === 'enable' || operation === 'uninstall') && { enabledManaged: true }) });
      await save(next);
      return { state: state(), changed: [id] };
    });
  }
  return { request, desktop };
}

module.exports = { createPluginStore, getBundledPlugins, createMarketDownloads };
