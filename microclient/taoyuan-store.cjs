'use strict';

const fs = require('fs');
const path = require('path');
const { createCipheriv, createDecipheriv, createSecretKey, randomBytes } = require('crypto');
const { protectTaoyuan } = require('./accounts-store.cjs');
const { writeJSON } = require('./runtime-cache.cjs');

const leaseKey = 'ty.runner.v1';
const allowed = /^(?:ty\.(?:access\.v1|fold|(?:(?:log|activities|cooldown)\.v1|book)\.[1-9]\d{0,19}|verified\.v1\.[1-9]\d{0,19}\.(?:post|reply)\.[1-9]\d{0,19}|submitted\.[1-9]\d{0,19}(?:\.[1-9]\d{0,9})?)|taoyuan\.creation\.draft\.v1)$/;
const limit = 4 * 1024 * 1024;
const fileLimit = 6 * 1024 * 1024;

function checkKey(key) {
  if (typeof key !== 'string' || (key !== leaseKey && !allowed.test(key))) throw Error('无效的桃园存储项');
}

function snapshot(file) {
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || !stat.size || stat.size > fileLimit) throw Error();
    return fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function decode(text, max) {
  if (typeof text !== 'string' || !text.length || text.length > 4 * Math.ceil(max / 3)) throw Error();
  const bytes = Buffer.from(text, 'base64');
  if (bytes.length > max || bytes.toString('base64') !== text) throw Error();
  return bytes;
}

// DPAPI runs once on open. All tabs then use one main-process store, so GM
// reads and write-before-submit markers remain synchronous across both sites.
async function openTaoyuanStore(directory, protect = protectTaoyuan) {
  const file = path.join(directory, 'sgs-toolbox-taoyuan.json');
  let saved, wrapped, key, lease, entries = {};
  let raw, plain;
  try {
    saved = snapshot(file);
    if (saved === null) {
      raw = randomBytes(32);
      const sealed = await protect('Protect', raw);
      if (!Buffer.isBuffer(sealed) || !sealed.length || sealed.length > 4096) throw Error();
      wrapped = sealed.toString('base64');
      key = createSecretKey(raw);
    } else {
      const record = JSON.parse(saved);
      if (record.version !== 1) throw Error();
      wrapped = record.key;
      raw = await protect('Unprotect', decode(wrapped, 4096));
      if (!Buffer.isBuffer(raw) || raw.length !== 32) throw Error();
      key = createSecretKey(raw);
      const iv = decode(record.iv, 12), tag = decode(record.tag, 16);
      if (iv.length !== 12 || tag.length !== 16) throw Error();
      const cipher = createDecipheriv('aes-256-gcm', key, iv);
      cipher.setAAD(Buffer.from(wrapped));
      cipher.setAuthTag(tag);
      plain = Buffer.concat([cipher.update(decode(record.data, limit)), cipher.final()]);
      entries = JSON.parse(plain.toString('utf8'));
      if (!entries || typeof entries !== 'object' || Array.isArray(entries) ||
          !Object.keys(entries).every(name => allowed.test(name))) throw Error();
    }
  } catch (_) {
    throw Error('无法打开桃园存储，请检查 Windows 用户和本机文件。原文件已保留。');
  } finally {
    if (Buffer.isBuffer(raw)) raw.fill(0);
    plain?.fill(0);
  }

  function commit(next) {
    const bytes = Buffer.from(JSON.stringify(next));
    try {
      if (bytes.length > limit || snapshot(file) !== saved) throw Error();
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, iv);
      cipher.setAAD(Buffer.from(wrapped));
      const data = Buffer.concat([cipher.update(bytes), cipher.final()]);
      const record = { version: 1, key: wrapped, iv: iv.toString('base64'),
        tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64') };
      writeJSON(file, record);
      saved = JSON.stringify(record);
      entries = next;
    } catch (_) {
      throw Error('桃园存储写入失败，请检查文件、容量和写入权限。原文件已保留。');
    } finally { bytes.fill(0); }
  }

  return {
    get(name) {
      checkKey(name);
      const value = name === leaseKey ? lease : entries[name];
      return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
    },
    set(name, value) {
      checkKey(name);
      let copy;
      try {
        const text = JSON.stringify(value);
        if (Buffer.byteLength(text) > (name === leaseKey ? 4096 : limit)) throw Error();
        copy = JSON.parse(text);
      } catch (_) { throw Error('桃园存储内容无效或过大'); }
      // A lease is only useful while its owner process is alive.
      if (name === leaseKey) lease = copy;
      else commit({ ...entries, [name]: copy });
    },
    delete(name) {
      checkKey(name);
      if (name === leaseKey) lease = undefined;
      else if (entries[name] !== undefined) {
        const next = { ...entries };
        delete next[name];
        commit(next);
      }
    }
  };
}

module.exports = { openTaoyuanStore };
