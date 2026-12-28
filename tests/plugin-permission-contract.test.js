import assert from 'node:assert/strict';
import test from 'node:test';
import { isolatedCapabilities, usesRuntimePermissions, validPluginPermissions } from '../src/shared/plugin-permissions.js';
import { PACKAGE_FORMAT, validateManifest } from '../src/core/packages.js';
import { approved, launchGrant, remembered } from '../src/core/isolation/permissions.js';
import { MarketClient } from '../src/market/client.js';

const original = ['storage', 'panel', 'events'];
const added = ['game', 'account', 'appearance', 'notify', 'files', 'clipboard'];
const all = [...original, ...added];
const controlled = ['actions', 'spend', 'network', 'upload', 'audio', 'input', 'navigation'];
const manifest = {
  id: 'example.permissions', name: '权限演练', version: '1.0.0', apiVersion: 1, contractVersion: 1,
  minCoreVersion: '0.7.82', icon: 'tools', priority: 100, categories: ['tools'],
  description: '按需申请权限', permissions: all,
};

test('isolated capability descriptions and names are immutable, including button-only actions', () => {
  assert.deepEqual(Object.keys(isolatedCapabilities), [...all, ...controlled]);
  assert.ok(Object.isFrozen(isolatedCapabilities));
  for (const entry of Object.values(isolatedCapabilities)) {
    assert.ok(Object.isFrozen(entry));
    assert.equal(entry.length, 2);
    for (const text of entry) assert.match(text, /[\u4e00-\u9fff]/);
  }
  assert.match(isolatedCapabilities.account[1], /公开 ID 和昵称/);
  assert.match(isolatedCapabilities.notify[1], /插件 ID/);
  assert.match(isolatedCapabilities.files[1], /按钮.*\.txt.*不能读取/);
  assert.match(isolatedCapabilities.clipboard[1], /按钮.*纯文字.*不能读取/);
});

test('legacy packages retain exactly three capabilities, even on a newer host or a compatibility-disabled read', () => {
  assert.equal(validPluginPermissions(original), true);
  for (const minCoreVersion of ['0.7.77', '0.7.78', '0.7.81']) {
    const legacy = { ...manifest, minCoreVersion, permissions: original };
    validateManifest(legacy);
    assert.equal(usesRuntimePermissions(legacy), minCoreVersion !== '0.7.77');
    for (const key of added) {
      const permissions = ['panel', key];
      assert.equal(validPluginPermissions(permissions), false);
      assert.equal(validPluginPermissions(permissions, minCoreVersion), false);
      assert.throws(() => validateManifest({ ...legacy, permissions }, { checkCompatibility: false }), /权限/);
    }
  }
  for (const min of [undefined, null, 82, '0.7.082', '0.7.82-preview', '0.7.82+local', '0.8', '1.2.3.4', '1.0.x']) {
    assert.equal(validPluginPermissions(['game'], min), false);
    assert.equal(usesRuntimePermissions({ ...manifest, minCoreVersion: min }), false);
  }
  for (const min of ['0.7.82', '0.7.100', '0.8.0', '1.0.0']) assert.equal(validPluginPermissions(all, min), true);
  assert.throws(() => validateManifest({ ...manifest, minCoreVersion: '999.0.0' }), /需要核心/);
});

test('new grants start empty, reject unsupported capabilities and require panel for user gestures', () => {
  validateManifest(manifest);
  for (const key of added) {
    const permissions = ['files', 'clipboard'].includes(key) ? [key, 'panel'] : [key];
    validateManifest({ ...manifest, permissions });
  }
  for (const permissions of [['files'], ['clipboard'], ['clipboard', 'files'], ['files', 'game']])
    assert.throws(() => validateManifest({ ...manifest, permissions }), /panel/);
  for (const permissions of [['game', 'game'], ['network'], ['actions'], ['page'], ['upload'], ['spend'], ['constructor'], [null], Array(1)])
    assert.throws(() => validateManifest({ ...manifest, permissions }), /权限/);
  const pkg = { manifest, sha256: 'a'.repeat(64) };
  const grant = launchGrant(pkg);
  assert.deepEqual(grant, { sha256: pkg.sha256, decisions: {} });
  assert.equal(approved(pkg, {}, { get: () => pkg.sha256 }), false);
  assert.deepEqual(remembered(pkg, {}, { get: () => grant }), Object.fromEntries(all.map(key => [key, 'ask'])));
});

test('market requires the exact minimum core and the same set of permitted capabilities as the package', () => {
  const market = new MarketClient();
  const pkg = { manifest, sha256: 'a'.repeat(64), code: 'return {};', format: PACKAGE_FORMAT };
  const row = { ...manifest, sha256: pkg.sha256, packageUrl: 'packages/example.permissions/1.0.0.json' };
  const catalog = item => market.validateCatalog({ schemaVersion: 1, plugins: [item] });
  catalog(row);
  assert.equal(market.validatePackage({ ...row, permissions: all.slice().reverse() }, pkg), pkg);
  for (const change of [{ minCoreVersion: undefined }, { minCoreVersion: '0.7.81' }, { minCoreVersion: '0.7.82-beta' },
    { permissions: ['files'] }, { permissions: ['clipboard'] }, { permissions: ['game', 'game'] }])
    assert.throws(() => catalog({ ...row, ...change }), { code: 'BAD_SCHEMA' });
  for (const change of [{ minCoreVersion: '0.7.83' }, { permissions: ['game'] }, { permissions: undefined }])
    assert.throws(() => market.validatePackage({ ...row, ...change }, pkg), { code: 'PERMISSIONS_MISMATCH' });
  const prior = { ...manifest, permissions: original, minCoreVersion: '0.7.78' };
  assert.throws(() => market.validatePackage({ ...row, permissions: original }, { ...pkg, manifest: prior }),
    { code: 'PERMISSIONS_MISMATCH' });
});

test('controlled permissions require 0.7.83, a panel and the complete set of prerequisites', () => {
  const next = { ...manifest, minCoreVersion: '0.7.83', permissions: [...all, ...controlled] };
  validateManifest(next);
  const catalog = item => new MarketClient().validateCatalog({ schemaVersion: 1,
    plugins: [{ ...item, sha256: 'a'.repeat(64), packageUrl: 'packages/example.permissions/1.0.0.json' }] });
  catalog(next);
  for (const name of controlled) {
    const keys = ['panel', name];
    if (name === 'spend') keys.push('actions');
    if (name === 'upload') keys.push('network');
    validateManifest({ ...next, permissions: keys });
    for (const bad of [{ ...manifest, permissions: keys }, { ...next, permissions: keys.slice(1) }]) {
      assert.throws(() => validateManifest(bad), /权限/);
      assert.throws(() => catalog(bad), { code: 'BAD_SCHEMA' });
    }
  }
  for (const name of ['page', 'spend', 'upload', 'fetch', 'constructor'])
    assert.throws(() => validateManifest({ ...next, permissions: ['panel', name] }), /权限/);
});
