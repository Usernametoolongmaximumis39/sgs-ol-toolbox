import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';
import { nativeUpdateMessage, hasNativeSignature } from '../src/shared/native-signature.js';
import { MarketClient } from '../src/market/client.js';
import { packageDigest, PACKAGE_FORMAT, snapshotPackage } from '../src/core/packages.js';
import { CORE_VERSION } from '../src/core/version.js';

const pair = generateKeyPairSync('ed25519');
const publicKey = Buffer.from(pair.publicKey.export({ format: 'jwk' }).x, 'base64url').toString('hex');
const issue = (pkg, key = pair.privateKey) => sign(null, nativeUpdateMessage(pkg), key).toString('hex');
async function packet(version, fields = {}, suffix = '') {
  const manifest = { id: 'cards', name: '卡牌', version, description: '验证更新', icon: 'tools',
    priority: 1, minCoreVersion: '0.7.78', apiVersion: 1, contractVersion: 1, categories: ['tools'], ...fields };
  const code = 'return {manifest:' + JSON.stringify(manifest) + ',activate(){}};' + suffix;
  return { format: PACKAGE_FORMAT, manifest, code, sha256: await packageDigest(manifest, code) };
}
const previous = await packet('1.0.0'), next = await packet('1.0.1');
const pins = { cards: [previous.sha256] };
// Reproduce a host built BEFORE 1.0.1. Only the test key is present, never
// a signing key from the maintainer's account or a global override.
const bundle = await build({
  stdin: { resolveDir: process.cwd(), contents: `
    export { classifyPackage, verifyPackage } from './src/core/packages.js';
    export { createPluginStore } from './microclient/plugin-store.cjs';` },
  format: 'cjs', platform: 'node', packages: 'external', bundle: true, write: false,
  define: {
    __SGS_TOOLBOX_DESKTOP_PINS__: JSON.stringify(pins),
    __SGS_TOOLBOX_PACKAGE_PINS__: JSON.stringify(Buffer.from(JSON.stringify(pins)).toString('base64')),
    __SGS_TOOLBOX_NATIVE_PUBLIC_KEY__: JSON.stringify(publicKey),
  },
});
const host = { exports: {} };
new Function('module', 'exports', 'require', bundle.outputFiles[0].text)(host, host.exports, createRequire(import.meta.url));
const { classifyPackage, verifyPackage, createPluginStore } = host.exports;

test('detached market signature survives the package snapshot without modifying the versioned file', async () => {
  const entry = { ...next.manifest, packageUrl: 'packages/cards/1.0.1.json', sha256: next.sha256, nativeSignature: issue(next) };
  const client = new MarketClient();
  const pkg = client.validatePackage(entry, next);
  assert.equal(next.nativeSignature, undefined);
  const snapshot = snapshotPackage(pkg);
  pkg.nativeSignature = '0'.repeat(128);
  assert.equal(classifyPackage(await verifyPackage(snapshot)), 'native');
  assert.equal(hasNativeSignature(snapshot, publicKey), true);
  assert.equal(classifyPackage(previous), 'native');
  assert.throws(() => classifyPackage(next), /阻止页面执行/);
  assert.throws(() => classifyPackage(pkg), /阻止页面执行/);
  await assert.rejects(verifyPackage({ ...snapshot, code: next.code + ' ' }), /校验失败/);
  assert.throws(() => client.validatePackage({ ...entry, sha256: previous.sha256 }, next), /摘要与目录不一致/);
});

test('a signature never authorizes a different digest, channel, ID or isolated plugin', async () => {
  const nativeSignature = issue(next);
  const other = generateKeyPairSync('ed25519');
  const unknown = await packet('1.0.1', { id: 'other' });
  for (const bad of [
    { ...await packet('1.0.1', {}, ' '), nativeSignature },
    { ...await packet('1.0.2'), nativeSignature },
    { ...next, nativeSignature: issue(next, other.privateKey), trusted: true, publicKey },
    { ...next, nativeSignature: '00' },
    { ...unknown, nativeSignature: issue(unknown) },
  ]) assert.throws(() => classifyPackage(bad), /阻止页面执行/);
  const isolated = await packet('1.0.1', { id: 'guest', permissions: [] });
  assert.equal(classifyPackage({ ...isolated, nativeSignature: issue(isolated) }), 'isolated');
  const reserved = await packet('1.0.1', { permissions: [] });
  assert.throws(() => classifyPackage({ ...reserved, nativeSignature: issue(reserved) }), /保留/);
  const future = await packet('1.0.1', { minCoreVersion: '900.0.0' });
  await assert.rejects(verifyPackage({ ...future, nativeSignature: issue(future) }), /需要核心/);
});

test('desktop rechecks signatures after restart and on rollback, retaining disabled state and exact decisions', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'sgs-signed-updates-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const open = () => createPluginStore(() => directory);
  let store = open();
  const run = (operation, ...args) => store.desktop({ operation, args }, CORE_VERSION);
  const row = async () => (await run('snapshot')).state.plugins[0];
  await run('install', previous);
  await run('enable', 'cards', false);
  const update = pkg => run('install', pkg, { updateOnly: true, expectedVersion: '1.0.0' });
  await assert.rejects(update(next), /阻止页面执行/);
  assert.equal((await row()).version, '1.0.0');
  const signed = { ...next, nativeSignature: issue(next) };
  await update(signed);
  await run('permission', 'cards', { sha256: next.sha256, name: 'page', state: 'deny' });
  store = open();
  assert.equal((await row()).trusted, true);
  assert.equal((await row()).enabled, false);
  assert.equal((await row()).permissionStates.page, 'deny');
  const snapshot = (await store.request({ action: 'list' })).entries[0];
  assert.equal(snapshot.record.active.nativeSignature, signed.nativeSignature);
  await run('rollback', 'cards');
  const fallback = (await store.request({ action: 'list' })).entries[0];
  assert.equal(fallback.record.active.sha256, previous.sha256);
  assert.equal(fallback.fallbackPermissions[next.sha256].page, 'deny');
  await run('rollback', 'cards');
  assert.equal((await row()).sha256, next.sha256);
  assert.equal((await row()).permissionStates.page, 'deny');
});
