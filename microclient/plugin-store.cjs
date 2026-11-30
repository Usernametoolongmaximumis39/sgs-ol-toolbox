'use strict';

const fs = require('fs').promises;
const path = require('path');
const { createHash, randomBytes } = require('crypto');
const { PACKAGE_FORMAT, canonical, validateManifest } = require('../src/core/packages.js');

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

function createPluginStore(getDirectory) {
  const filename = () => path.join(getDirectory(), 'sgs-toolbox-plugins.json');
  let records, tail = Promise.resolve();
  async function read() {
    if (records) return records;
    const file = filename();
    const info = await fs.stat(file).catch(error => { if (error.code !== 'ENOENT') throw error; return null; });
    if (!info) return (records = new Map());
    if (info.size > fileLimit) throw new Error('共享插件库文件过大');
    const value = JSON.parse(await fs.readFile(file, 'utf8'));
    if (value?.version !== 1 || !Array.isArray(value.entries)) throw new Error('共享插件库格式无效');
    const next = new Map();
    for (const entry of value.entries) {
      if (!['primary', 'other', 'write'].includes(entry?.source) || !Number.isSafeInteger(entry.revision) || entry.revision < 1) {
        throw new Error('共享插件库记录无效');
      }
      const record = checkedRecord(entry.record);
      if (next.has(record.id)) throw new Error('共享插件库存在重复记录');
      next.set(record.id, { revision: entry.revision, source: entry.source, record });
    }
    return (records = next);
  }
  async function save(next) {
    const file = filename();
    const data = JSON.stringify({ version: 1, entries: [...next.values()] });
    if (Buffer.byteLength(data) > fileLimit) throw new Error('共享插件库超过容量上限');
    const temp = file + '.' + randomBytes(8).toString('hex') + '.tmp';
    await fs.mkdir(path.dirname(file), { recursive: true });
    try {
      await fs.writeFile(temp, data, { flag: 'wx', mode: 0o600 });
      await fs.rename(temp, file);
      records = next;
    } finally { await fs.unlink(temp).catch(() => {}); }
  }
  const snapshot = entries => [...entries.values()].map(({ record, revision }) => ({ record, revision }));
  function request(message, primary) {
    const work = tail.then(async () => {
      const current = await read();
      if (message?.action === 'list') return { entries: snapshot(current) };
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
        next.set(id, { record, revision: revision + 1, source: initial ? (primary ? 'primary' : 'other') : 'write' });
        changed.push(id);
      }
      if (changed.length) await save(next);
      const entries = message.action === 'import' ? snapshot(next)
        : changed.map(id => { const { record, revision } = next.get(id); return { record, revision }; });
      return { entries, changed, skipped };
    });
    tail = work.catch(() => {});
    return work;
  }
  return { request };
}

module.exports = { createPluginStore };
