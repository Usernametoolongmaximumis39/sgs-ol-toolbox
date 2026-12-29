import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { officialPluginIds } from '../src/market/official.js';
import { officialPermissionGuide } from '../src/shared/official-permission-guide.js';
import { nativeCapabilities, nativePermissionsFor, nativeTiming } from '../src/shared/native-permissions.js';
import { nativeAccess, nativeKey } from '../src/core/native-grants.js';
import { requestNative } from '../src/shared/request-native.js';
import { pluginReleases } from '../tools/plugin-releases.mjs';
import { publishedAudioDigest } from '../tools/plugin-packages.mjs';
import { verifyPackage } from '../src/core/packages.js';

test('settings and documentation cover all current official packages and match startup enforcement', async () => {
  const doc = await readFile(new URL('../docs/插件权限清单.md', import.meta.url), 'utf8');
  assert.deepEqual(officialPermissionGuide.map(([id]) => id), officialPluginIds);
  let count = 0;
  for (const [id, name, guideVersion] of officialPermissionGuide) {
    let version = guideVersion;
    // The public kit distributes the verified standalone package instead of the local media variant.
    if (id === 'audio-schemes' && !pluginReleases.some(row => row.id === id)) {
      const file = new URL('../standalone/audio-schemes/audio-schemes-0.1.9.json', import.meta.url);
      const audio = await verifyPackage(JSON.parse(await readFile(file, 'utf8')), { requireContract: true });
      assert.equal(audio.sha256, publishedAudioDigest);
      assert.equal(audio.manifest.id, id);
      assert.equal(audio.manifest.name, name);
      assert.equal(audio.manifest.version, '0.1.9');
      version = audio.manifest.version;
      for (const key of nativePermissionsFor(id)) assert.equal(nativeTiming(id, version, key), nativeTiming(id, guideVersion, key));
    } else {
      const source = await readFile(new URL('../src/plugins/' + id + '/index.js', import.meta.url), 'utf8');
      assert.ok(source.includes("version: '" + version + "'"), id);
      assert.ok(source.includes(name), id);
    }
    const pkg = { manifest: { id, version }, sha256: '1'.repeat(64) };
    const startup = [], optional = [];
    for (const key of nativePermissionsFor(id)) {
      const required = nativeTiming(id, version, key) === 'startup';
      (required ? startup : optional).push(nativeCapabilities[key][0]);
      const settings = { get: (k, fallback) => k === nativeKey(pkg) ? { [key]: 'deny' } : fallback };
      const access = nativeAccess(pkg, { settings, current: () => true });
      assert.equal(access.api.status(key), 'denied');
      assert.equal(access.blocked(), required ? key : undefined, id + '/' + key);
      access.close();
      count++;
    }
    const row = '| ' + name + ' ' + version + ' | ' + startup.join('、') + ' | ' + (optional.join('、') || '—') + ' |';
    assert.ok(doc.split(/\r?\n/).includes(row), row);
  }
  assert.ok(count > 150);
});

test('delayed privileged features are opt-in per revision, never inferred from future version numbers', () => {
  for (const [id, , version] of officialPermissionGuide) {
    for (const key of nativePermissionsFor(id)) {
      if (nativeTiming(id, version, key) !== 'action') continue;
      assert.ok(['startup', 'panel'].includes(nativeTiming(id, '9.9.9', key)));
    }
  }
  for (const [id, version] of [['ledger', '0.3.46'], ['appearances', '0.4.66'], ['social', '0.1.48']]) {
    assert.equal(nativeTiming(id, version, 'notify'), 'startup');
  }
});

test('a native action remains synchronous if already allowed and rejects stale replies, malformed grants or closed scopes', async () => {
  const ctx = { scope: {}, permissions: { has: () => true } };
  assert.equal(requestNative(ctx, 'files', '导出', () => 4), 4);
  for (const mode of ['closed', 'replaced', 'invalid', 'revoked']) {
    const ctx = { scope: {}, permissions: {
      has: () => false,
      async request() {
        if (mode === 'closed') ctx.scope.closed = true;
        if (mode === 'replaced') ctx.permissions = { has: () => true };
        if (mode === 'invalid') return 'true';
        return true;
      },
    } };
    assert.equal(await requestNative(ctx, 'files', '导出', assert.fail), false);
  }
});
