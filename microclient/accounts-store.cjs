'use strict';

const fs = require('fs').promises;
const path = require('path');
const { spawn } = require('child_process');
const { randomBytes } = require('crypto');
const { validCredentials } = require('./account-pages.cjs');
const fileLimit = 1024 * 1024;
const accountKey = value => value.trim().toLowerCase();

function validAccountName(value) {
  return typeof value === 'string' && [...value].length <= 32 && !/[\p{Cc}\p{Cf}]/u.test(value);
}

function checkedName(value) {
  if (!validAccountName(value)) throw new Error('账号备注最多为 32 字，请去掉控制字符。');
  return value.trim();
}

function protect(channel, operation, input) {
  // Electron 10 predates safeStorage. Pass data only through a private pipe.
  const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const script = [
    "$ErrorActionPreference = 'Stop'",
    'Add-Type -AssemblyName System.Security',
    '$bytes = [Convert]::FromBase64String([Console]::In.ReadToEnd())',
    `$entropy = [Text.Encoding]::ASCII.GetBytes('SGS Toolbox Microclient Accounts v1/${channel}')`,
    `$output = [Security.Cryptography.ProtectedData]::${operation}($bytes, $entropy, 'CurrentUser')`,
    '[Console]::Out.Write([Convert]::ToBase64String($output))'
  ].join('; ');
  return new Promise((resolve, reject) => {
    const error = () => new Error('Windows 账号加密存储不可用');
    const child = spawn(exe, ['-NoProfile', '-NonInteractive', '-Command', script], {
      windowsHide: true, stdio: ['pipe', 'pipe', 'ignore']
    });
    let output = '';
    const timer = setTimeout(() => { child.kill(); reject(error()); }, 10000);
    child.stdout.setEncoding('ascii');
    child.stdout.on('data', chunk => { output += chunk; });
    child.stdin.on('error', () => {});
    child.on('error', () => { clearTimeout(timer); reject(error()); });
    child.on('close', code => {
      clearTimeout(timer);
      if (code === 0 && /^[\w+/]+={0,2}$/.test(output)) resolve(Buffer.from(output, 'base64'));
      else reject(error());
    });
    child.stdin.end(input.toString('base64'), 'ascii');
  });
}

function createStore(getDirectory, crypt = protect) {
  const queues = new Map();
  const writes = new Set();
  const cache = new Map();
  const location = channel => path.join(getDirectory(), `sgs-toolbox-accounts-${channel}.dpapi`);
  async function read(channel) {
    if (cache.has(channel)) return cache.get(channel);
    const encrypted = await fs.readFile(location(channel)).catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return null;
    });
    let entries = [];
    if (encrypted) {
      if (!encrypted.length || encrypted.length > fileLimit) throw new Error('账号存储文件异常');
      const plain = await crypt(channel, 'Unprotect', encrypted);
      try {
        const value = JSON.parse(plain.toString('utf8'));
        if (value.version !== 1 || !Array.isArray(value.entries) ||
          !value.entries.every(entry => validCredentials(entry) && typeof entry.id === 'string' && /^[a-f0-9]{24}$/.test(entry.id) &&
            (entry.name === undefined || validAccountName(entry.name)))) {
          throw new Error('账号存储文件异常');
        }
        entries = value.entries;
      } catch (_) { throw new Error('账号存储文件异常'); }
      finally { plain.fill(0); }
    }
    cache.set(channel, entries);
    return entries;
  }
  async function write(channel, entries) {
    const file = location(channel);
    const temp = file + '.' + randomBytes(8).toString('hex') + '.tmp';
    const plain = Buffer.from(JSON.stringify({ version: 1, entries }));
    try {
      let encrypted;
      try { encrypted = await crypt(channel, 'Protect', plain); }
      catch (_) { throw new Error('Windows 用户加密不可用，未覆盖原文件。'); }
      if (!encrypted.length || encrypted.length > fileLimit) throw new Error('加密账号文件超过容量限制，未覆盖原文件。');
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(temp, encrypted, { mode: 0o600, flag: 'wx' });
      await fs.rename(temp, file);
      cache.set(channel, entries);
    } finally {
      plain.fill(0);
      await fs.unlink(temp).catch(() => {});
    }
  }
  function enqueue(channel, action, writing = true) {
    if (![1, 3, 5, 9].includes(channel)) throw new Error('当前渠道不支持账号管理');
    const work = (queues.get(channel) || Promise.resolve()).then(async () => {
      const entries = await read(channel).catch(() => { throw new Error('无法读取本机密码，请检查 Windows 用户和账号文件。原文件已保留。'); });
      try { return await action(entries); }
      catch (error) {
        if (error.code) throw new Error('账号文件写入失败，请检查可用空间和写入权限。');
        throw error;
      }
    });
    const settled = work.catch(() => {});
    queues.set(channel, settled);
    if (writing) {
      writes.add(settled);
      void settled.then(() => writes.delete(settled));
    }
    return work;
  }
  function edit(channel, id, name, password) {
    return enqueue(channel, async entries => {
      const entry = entries.find(item => item.id === id);
      if (!entry) throw new Error('此账号已删除。');
      const updated = { ...entry, name: checkedName(name) };
      if (password !== undefined) {
        if (!validCredentials({ username: entry.username, password })) throw new Error('请输入 1 至 256 位密码。');
        updated.password = password;
      }
      if (updated.name === (entry.name || '') && updated.password === entry.password) return { id, changed: false };
      await write(channel, entries.map(item => item === entry ? updated : item));
      return { id, changed: true };
    });
  }
  function save(channel, credentials, addOnly = false) {
    return enqueue(channel, async entries => {
      if (!validCredentials(credentials)) throw new Error('请输入有效的账号和密码，账号最多 128 字，密码最多 256 位。');
      const username = credentials.username.trim(), password = credentials.password;
      const previous = entries.find(entry => accountKey(entry.username) === accountKey(username));
      if (previous && addOnly) throw new Error('此渠道已保存这个账号，请在已有账号中修改密码。');
      if (previous && previous.password === password) return { id: previous.id, changed: false };
      const name = addOnly ? checkedName(credentials.name ?? '') : previous?.name;
      const id = previous ? previous.id : randomBytes(12).toString('hex');
      await write(channel, [{ id, username, password, ...(name ? { name } : {}) }, ...entries.filter(entry => entry.id !== id)]);
      return { id, changed: true, updated: !!previous };
    });
  }
  return {
    pendingWrites: () => writes.size ? Promise.all([...writes]) : null,
    list: channel => enqueue(channel, entries => entries.map(({ id, username, name }) => ({ id, username, name: name || '' })), false),
    get: (channel, id) => enqueue(channel, entries => entries.find(entry => entry.id === id), false),
    remove: (channel, id) => enqueue(channel, async entries => {
      const remaining = entries.filter(entry => entry.id !== id);
      if (remaining.length !== entries.length) await write(channel, remaining);
    }),
    rename: (channel, id, name) => edit(channel, id, name),
    edit,
    add: (channel, credentials) => save(channel, credentials, true),
    save
  };
}

// Separate DPAPI purpose from the numeric account channels.
const protectDevice = (operation, bytes) => protect('toolbox-access-device', operation, bytes);
const protectTaoyuan = (operation, bytes) => protect('toolbox-taoyuan', operation, bytes);
module.exports = { createStore, protectDevice, protectTaoyuan };
