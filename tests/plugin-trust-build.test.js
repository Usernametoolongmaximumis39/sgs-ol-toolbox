import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyPackage, packageDigest, verifyPackage } from '../src/core/packages.js';
import { officialPluginIds } from '../src/market/official.js';
import { bundlePlugin, makePluginPackage } from '../tools/plugin-packages.mjs';
import { buildPackagePins, issuedPackagePins } from '../tools/plugin-trust.mjs';
import { withFixturePackages } from '../tools/browser-package-fixture.mjs';
import history from '../tools/plugin-trust-history.json' with { type: 'json' };
import audio from '../standalone/audio-schemes/audio-schemes-0.1.9.json' with { type: 'json' };

test('Full and Lite trust the same maintained sources and exact issued rollback copies', async () => {
  const full = await buildPackagePins({ edition: 'full', injected: [audio] });
  const lite = await buildPackagePins({ edition: 'lite' });
  assert.deepEqual(full, lite);
  for (const id of officialPluginIds) assert.ok(lite[id]?.length, id);
  assert.equal(classifyPackage(await verifyPackage(audio), lite), 'native');
  const cards = await makePluginPackage(await bundlePlugin('cards'));
  assert.equal(classifyPackage(cards, lite), 'native');
  // These two releases used different bytes for cards 0.1.134.
  assert.notEqual(history['0.6.587'].cards, history['0.7.24'].cards);
  for (const [source, entries] of Object.entries(history)) {
    for (const [id, digest] of Object.entries(entries)) {
      assert.equal(lite[id].includes(digest), !source.startsWith('dev-'), source + ' ' + id);
    }
  }
  // Beta 0.7.40 shipped cards 0.1.138 without a native signature.
  // Keep the exact release digest so an upgrade never falls back to 0.1.134.
  const cards138 = 'c9d1d763dbc0be7b6d4b06a13318d4eaa87339a1b9eb130ff531b4ee8ad276f1';
  assert.ok(lite.cards.includes(cards138));
  assert.equal(classifyPackage({ manifest: { id: 'cards' }, sha256: cards138 }, lite), 'native');
  assert.throws(() => classifyPackage({ manifest: { id: 'cards' }, sha256: '0' + cards138.slice(1) }, lite), /阻止页面执行/);
  const dev = await buildPackagePins({ edition: 'dev' });
  for (const [id, digests] of Object.entries(issuedPackagePins('dev'))) {
    for (const digest of digests) assert.ok(dev[id].includes(digest), id);
  }
  const study = await makePluginPackage(await bundlePlugin('match-study'));
  assert.equal(classifyPackage(study, dev), 'native');
  assert.equal(classifyPackage(study, lite), 'native');
  const oldTaoyuan = { manifest: { id: 'taoyuan', version: '0.1.7' }, sha256: history['0.7.135'].taoyuan };
  assert.equal(classifyPackage(oldTaoyuan, lite), 'native');
  assert.throws(() => classifyPackage({ ...oldTaoyuan, sha256: '0' + oldTaoyuan.sha256.slice(1) }, lite), /阻止页面执行/);
  assert.throws(() => classifyPackage({ ...oldTaoyuan, sha256: history['dev-0.7.133'].taoyuan }, lite), /阻止页面执行/);
  for (const id of ['taoyuan', 'match-study']) {
    const pkg = await makePluginPackage(await bundlePlugin(id));
    assert.equal(classifyPackage(pkg, lite), 'native');
    assert.throws(() => classifyPackage({ ...pkg, sha256: '0'.repeat(64) }, lite), /阻止页面执行/);
  }
  assert.throws(() => classifyPackage({ ...study, sha256: '0'.repeat(64) }, dev), /阻止页面执行/);
  const beta = await buildPackagePins({ edition: 'lite', beta: true });
  assert.ok(beta['shanhe-run'].includes(history['0.7.68']['shanhe-run']));
});

test('self-consistent substitutions and catalog claims do not issue page privileges', async () => {
  const code = audio.code + '\n/* changed package */';
  const changed = { ...audio, code, sha256: await packageDigest(audio.manifest, code) };
  await verifyPackage(changed);
  const pins = await buildPackagePins({ edition: 'lite', packages: [changed], panelSources: [changed] });
  assert.throws(() => classifyPackage(changed, pins), /阻止页面执行/);
  await assert.rejects(buildPackagePins({ edition: 'full', injected: [changed] }), /来源核验/);
  await assert.rejects(buildPackagePins({ edition: 'dev', injected: [{ ...audio, code }] }), /校验失败/);

  const fixture = await makePluginPackage(await bundlePlugin('cards'), '99.0.0');
  const dev = await buildPackagePins({ edition: 'dev', panelSources: [fixture] });
  assert.ok(!dev.cards.includes(fixture.sha256));
  const withFixture = await buildPackagePins({ edition: 'dev', injected: [fixture] });
  assert.equal(classifyPackage(fixture, withFixture), 'native');
  assert.ok(!dev.cards.includes(fixture.sha256));
  assert.ok(!(await buildPackagePins({ edition: 'dev' })).cards.includes(fixture.sha256));
});

test('browser rehearsals grant only the verified fixture digest in a private script copy', async () => {
  const original = issuedPackagePins('lite');
  const script = 'JSON.parse(atob("' + Buffer.from(JSON.stringify(original)).toString('base64') + '"))';
  const fixture = await makePluginPackage(await bundlePlugin('cards'), '99.0.0');
  const patched = await withFixturePackages(script, [fixture]);
  const decode = source => JSON.parse(Buffer.from(source.split('"')[1], 'base64').toString());
  assert.deepEqual(decode(patched), { ...original, cards: [...original.cards, fixture.sha256] });
  assert.deepEqual(decode(script), { ...original });
  await assert.rejects(withFixturePackages(script, [{ ...fixture, code: fixture.code + ' ' }]), /校验失败/);

  const manifest = { id: 'example.isolated', name: '演练', version: '1.0.0', description: '权限演练', icon: 'tools',
    priority: 1, apiVersion: 1, contractVersion: 1, minCoreVersion: '0.7.77', categories: ['tools'], permissions: [] };
  const code = 'return {manifest:' + JSON.stringify(manifest) + ',activate(){}}';
  const isolated = { format: fixture.format, manifest, code, sha256: await packageDigest(manifest, code) };
  await assert.rejects(withFixturePackages(script, [isolated]), /Never convert isolated/);
  await assert.rejects(buildPackagePins({ edition: 'dev', injected: [isolated] }), /隔离插件/);
});
