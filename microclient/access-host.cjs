'use strict';

const fs = require('fs');
const path = require('path');
const { randomBytes } = require('crypto');
const { protectDevice } = require('./accounts-store.cjs');
const { readJSON, writeJSON } = require('./runtime-cache.cjs');
const { publicUserCode } = require('../src/shared/public-sync-account.js');
const { ACCESS_TIMEOUT_MS } = require('../src/shared/access-timeout.js');
const { ACCESS_FAILURE } = require('../src/shared/access-failure.js');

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
  const pending = new WeakMap();
  const beta = typeof __SGS_TOOLBOX_BETA__ !== 'undefined' && __SGS_TOOLBOX_BETA__;
  const fields = beta ? ['action', 'code', 'beta'] : ['action', 'code'];
  return async function verify(sender, request) {
    const code = request?.code;
    if (!code || publicUserCode(code) !== code || Object.keys(request).length !== fields.length ||
        !fields.every(key => Object.prototype.hasOwnProperty.call(request, key)) ||
        (beta && !['request', 'poll'].includes(request.beta)) ||
        request.action !== 'verify-access') throw Error('无效的微端核验请求');
    const page = sender.getURL(), expires = Date.now() + ACCESS_TIMEOUT_MS;
    // A reconnect can replace a login before the previous IPC call returns.
    // Keep one active transport and only the newest waiting login per webview.
    let slot = pending.get(sender);
    if (slot) {
      await new Promise((resolve, reject) => {
        slot.next?.reject(Error('微端核验已替换'));
        slot.next = { resolve, reject };
        try { slot.cancel?.(); } catch { /* Wait for the running download to settle. */ }
        slot.cancel = null;
      });
    } else {
      slot = {};
      pending.set(sender, slot);
    }
    const stale = () => slot.next || Date.now() >= expires || sender.isDestroyed?.() || sender.getURL() !== page;
    let failure = ACCESS_FAILURE.desktop;
    try {
      if (stale()) throw Error();
      failure = ACCESS_FAILURE.storage;
      if (!ready) ready = installation(directory(), protect).catch(error => { ready = null; throw error; });
      const { device, legacy } = await ready;
      failure = ACCESS_FAILURE.desktop;
      if (stale()) throw Error();
      const nonce = randomBytes(16).toString('hex');
      const body = Buffer.from(JSON.stringify({ code, device, nonce, ...(beta && { beta: request.beta }), client: legacy ? undefined : 'microclient' }));
      failure = ACCESS_FAILURE.network;
      const bytes = await download('https://redeem.3gs.xyz/toolbox/access', 1024, ACCESS_TIMEOUT_MS, { body,
        headers: { Origin: new URL(page).origin, Accept: 'application/vnd.sgs.access.v2+json',
          'Content-Type': 'application/json', 'Content-Length': body.length } }, cancel => { slot.cancel = cancel; });
      if (stale()) throw Error();
      failure = ACCESS_FAILURE.receipt;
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
    } catch (error) {
      if (Date.now() >= expires) throw Error(ACCESS_FAILURE.timeout);
      if (failure === ACCESS_FAILURE.network && error?.statusCode)
        throw Error(error.statusCode === 429 ? ACCESS_FAILURE.busy : ACCESS_FAILURE.service);
      throw Error(failure);
    } finally {
      if (slot.next) {
        const { resolve } = slot.next;
        slot.next = slot.cancel = null;
        resolve();
      } else pending.delete(sender);
    }
  };
}

module.exports = { createAccessVerifier };
