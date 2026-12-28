'use strict';

const fs = require('fs');
const path = require('path');
const { randomBytes } = require('crypto');
const { protectDevice } = require('./accounts-store.cjs');
const { readJSON, writeJSON } = require('./runtime-cache.cjs');
const { publicUserCode } = require('../src/shared/public-sync-account.js');
const { ACCESS_TIMEOUT_MS } = require('../src/shared/access-timeout.js');

// The installation value never crosses IPC. Concurrent windows wait on one
// initialization. On first use only one process can claim the file. A short
// read during creation fails closed and will be retried by the core.
async function installation(directory, protect) {
  const file = path.join(directory, 'sgs-toolbox-access-device.json');
  const invalid = () => new Error('微端标识不可用，已保留原文件');
  const exists = fs.existsSync(file);
  const record = exists ? readJSON(file, 4096) : null;
  if (exists && record?.version === 2) {
    if (typeof record.sealed !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(record.sealed) ||
        typeof record.legacy !== 'boolean') throw invalid();
    const bytes = await protect('Unprotect', Buffer.from(record.sealed, 'base64'));
    try {
      if (bytes.length !== 33 || bytes[0] !== Number(record.legacy)) throw invalid();
      return { device: bytes.slice(1).toString('hex'), legacy: record.legacy };
    } finally { bytes.fill(0); }
  }
  if (exists && (!record || Object.keys(record).length !== 1 || typeof record.device !== 'string' ||
      !/^[a-f0-9]{64}$/.test(record.device))) throw invalid();
  const bytes = randomBytes(33);
  bytes[0] = Number(exists);
  if (exists) bytes.write(record.device, 1, 'hex');
  try {
    const sealed = await protect('Protect', bytes);
    const saved = { version: 2, legacy: exists, sealed: sealed.toString('base64') };
    if (exists) {
      // Retain the original server namespace for a pre-upgrade identity.
      writeJSON(file, saved);
    } else {
      fs.mkdirSync(directory, { recursive: true });
      try { fs.writeFileSync(file, JSON.stringify(saved), { flag: 'wx', mode: 0o600 }); }
      catch (error) {
        if (error.code !== 'EEXIST') throw error;
        return installation(directory, protect);
      }
    }
    return { device: bytes.slice(1).toString('hex'), legacy: exists };
  } finally { bytes.fill(0); }
}

function createAccessVerifier(directory, download, protect = protectDevice) {
  let ready;
  const pending = new WeakSet();
  const beta = typeof __SGS_TOOLBOX_BETA__ !== 'undefined' && __SGS_TOOLBOX_BETA__;
  return async function verify(sender, request) {
    const code = request.code;
    if (!code || publicUserCode(code) !== code || Object.keys(request).length !== (beta ? 3 : 2) ||
        (beta && !['request', 'poll'].includes(request.beta)) ||
        request.action !== 'verify-access' || pending.has(sender)) throw Error('无效的微端核验请求');
    pending.add(sender);
    try {
      if (!ready) ready = installation(directory(), protect).catch(error => { ready = null; throw error; });
      const { device, legacy } = await ready;
      const nonce = randomBytes(16).toString('hex');
      const body = Buffer.from(JSON.stringify({ code, device, nonce, ...(beta && { beta: request.beta }), client: legacy ? undefined : 'microclient' }));
      const bytes = await download('https://redeem.3gs.xyz/toolbox/access', 1024, ACCESS_TIMEOUT_MS, { body,
        headers: { Origin: new URL(sender.getURL()).origin, Accept: 'application/vnd.sgs.access.v2+json',
          'Content-Type': 'application/json', 'Content-Length': body.length } });
      const result = JSON.parse(bytes.toString('utf8'));
      if (result?.nonce !== nonce || typeof result.allowed !== 'boolean') throw Error();
      if (!result.allowed && result.notice) {
        const { state, ref, until, issue, basis, publicReason } = result.notice;
        return { allowed:false, notice:{ state, ref, until, issue, ...(basis ? { basis, publicReason } : {}) } };
      }
      if (beta) {
        if (result.allowed !== (result.beta === 'active')) throw Error();
        if (result.beta) {
          const { beta, token, ticket, seconds, until, last } = result;
          return { beta, token, ticket, seconds, until, last };
        }
      }
      return result.allowed;
    } catch {
      throw Error('微端联网核验失败');
    } finally { pending.delete(sender); }
  };
}

module.exports = { createAccessVerifier };
