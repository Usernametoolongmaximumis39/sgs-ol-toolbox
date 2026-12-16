'use strict';

const fs = require('fs');
const path = require('path');
const { randomBytes } = require('crypto');
const { readJSON, writeJSON } = require('./runtime-cache.cjs');
const { publicUserCode } = require('../src/shared/public-sync-account.js');
const { profileKeys } = require('../src/shared/microclient-settings.js');

const limit = 4 * 1024 * 1024;
function checkValue(owns, key, value) {
  if (!owns(key) || typeof value !== 'string' || value.length > limit) throw new Error('账号设置无效');
  JSON.parse(value);
}

function createUserSettings(directory) {
  const bindings = new Map();
  function load(code) {
    const file = path.join(directory(), 'sgs-toolbox-user-settings', code + '.json');
    const owns = profileKeys(code);
    const saved = fs.existsSync(file) ? readJSON(file, limit) : { version: 1, code, values: {} };
    if (saved?.version !== 1 || saved.code !== code || !saved.values || typeof saved.values !== 'object' ||
        Array.isArray(saved.values)) throw new Error('无法读取账号设置，已保留原文件');
    for (const [key, value] of Object.entries(saved.values)) checkValue(owns, key, value);
    return { file, owns, saved };
  }
  function commit(file, saved) {
    if (Buffer.byteLength(JSON.stringify(saved)) > limit) throw new Error('账号设置超过存储上限');
    writeJSON(file, saved);
  }
  function request(sender, message) {
    if (message?.action === 'open') {
      const code = publicUserCode(message.code);
      if (!code) throw new Error('用户码无效');
      const { file, owns, saved } = load(code);
      // The first populated legacy partition seeds this profile. A later
      // partition cannot overwrite it, even after the last setting is reset.
      if (!fs.existsSync(file) && message.legacy) {
        for (const [key, value] of Object.entries(message.legacy)) {
          checkValue(owns, key, value);
          saved.values[key] = value;
        }
        if (Object.keys(saved.values).length) commit(file, saved);
      }
      const binding = randomBytes(16).toString('hex');
      bindings.set(sender, { code, binding });
      return { binding, values: saved.values };
    }
    const current = bindings.get(sender);
    if (!current || message?.action !== 'set' || message.binding !== current.binding) throw new Error('账号设置已切换');
    // Re-read and update only the changed key, so concurrent tabs cannot
    // overwrite unrelated settings with their startup snapshots.
    const { file, owns, saved } = load(current.code);
    const { key, value } = message;
    checkValue(owns, key, value === null ? 'null' : value);
    if ((saved.values[key] ?? null) === value) return;
    if (value === null) delete saved.values[key];
    else saved.values[key] = value;
    commit(file, saved);
    for (const [peer, { code, binding }] of bindings) {
      if (code !== current.code || peer === sender || peer.isDestroyed()) continue;
      try { peer.send('sgs-toolbox:user-settings-changed:v1', { binding, key, value }); } catch { /* closing */ }
    }
  }
  return { request, forget: sender => bindings.delete(sender) };
}
module.exports = { createUserSettings };
