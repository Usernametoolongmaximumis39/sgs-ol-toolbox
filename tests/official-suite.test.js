import assert from 'node:assert/strict';
import { test } from 'node:test';
import { officialPluginIds, planOfficialPlugins } from '../src/market/official.js';
import { fullBundledPackages, publicMarketPackages, publicMarketPluginIds, validatePinnedPublicPackages } from '../tools/plugin-packages.mjs';
import { compilePackage } from '../src/core/packages.js';
import microclientFull from '../microclient/bundled-plugins.json' with { type: 'json' };
const catalog = () => officialPluginIds.map(id => ({ id, name: id, version: '1.0.0', ...(id === 'gaizhu' ? { dependencies: ['baisheng'] } : {}) }));
test('official suite matches maintainer release identities and orders prerequisites', () => {
  assert.deepEqual([...officialPluginIds].sort(), [...publicMarketPluginIds].sort());
  const { packages: plan } = planOfficialPlugins([], [...catalog(), { id: 'community.example', version: '2.0.0' }]);
  assert.equal(plan.length, officialPluginIds.length);
  assert.ok(plan.some(p => p.id === 'stargazing'));
  assert.ok(plan.findIndex(p => p.id === 'baisheng') < plan.findIndex(p => p.id === 'gaizhu'));
  assert.ok(!plan.some(p => p.id === 'community.example'));
});
test('suite preserves installed versions and refuses disabled prerequisites / incomplete catalog', () => {
  assert.equal(planOfficialPlugins(officialPluginIds.map(id => ({ id, version: '0.1.0', enabled: false })), catalog()).packages.length, 0);
  assert.throws(() => planOfficialPlugins([{ id: 'baisheng', enabled: false }], catalog()), /未正常运行/);
  assert.throws(() => planOfficialPlugins([], catalog().filter(p => p.id !== 'social')), /市场缺少/);
  assert.equal(planOfficialPlugins([{ id: 'social', version: '0.0.1' }], catalog()).packages.some(p => p.id === 'social'), false);
});
test('merged official plugins use their receiving identities and Full bundles all official plugins', () => {
  const entries = catalog();
  assert.ok(planOfficialPlugins([], entries).packages.some(entry => entry.id === 'card-styles-extra'));
  assert.ok(!officialPluginIds.includes('shanhetu-beta'));
  assert.ok(planOfficialPlugins([], entries).packages.some(entry => entry.id === 'poker-lobby'));
  const bundled = fullBundledPackages(entries.map(manifest => ({ manifest }))).map(pkg => pkg.manifest.id);
  assert.ok(bundled.includes('shanhetu'));
  assert.ok(!bundled.includes('shanhetu-beta'));
  assert.ok(bundled.includes('poker-lobby'));
  assert.ok(bundled.includes('themes-flow'));
  assert.ok(bundled.includes('chat-memes'));
});

test('Full browser and microclient both include all official plugins and enforce explicit prerequisites', () => {
  const bundled = fullBundledPackages(catalog().map(manifest => ({ manifest })));
  assert.ok(bundled.some(pkg => pkg.manifest.id === 'stargazing'));
  assert.ok(microclientFull.includes('stargazing'));
  assert.deepEqual(bundled.map(pkg => pkg.manifest.id), microclientFull);
  assert.deepEqual([...microclientFull].sort(), [...officialPluginIds].sort());
  assert.throws(() => fullBundledPackages(catalog().filter(m => m.id !== 'baisheng').map(manifest => ({ manifest }))), /缺少随附插件/);
  assert.throws(() => fullBundledPackages(catalog().map(manifest => ({ manifest: manifest.id === 'gaizhu'
    ? { ...manifest, dependencies: ['community.example'] } : manifest }))), /缺少显式随附的前置插件/);
});

test('Full and the public market reuse the verified Music and Voice package, never the local test package', async () => {
  await validatePinnedPublicPackages();
  const localAudio = { manifest: { id: 'audio-schemes', version: '0.1.8' }, code: 'http://127.0.0.1:17321' };
  const audio = fullBundledPackages([...catalog().map(manifest => ({ manifest })), localAudio])
    .find(pkg => pkg.manifest.id === 'audio-schemes');
  assert.equal(audio.manifest.version, '0.1.9');
  assert.deepEqual(publicMarketPackages([localAudio]), [audio]);
  const music = [], voices = [];
  compilePackage(audio).activate({ audio: { registerMusic: entry => music.push(entry), registerQuickVoice: entry => voices.push(entry) } });
  assert.equal(music.length, 4);
  assert.equal(voices.length, 1);
  const sources = [...music.map(entry => entry.src), ...voices[0].preload];
  assert.ok(sources.length > 4);
  for (const { url, sha256 } of sources) {
    assert.match(url, /^https:\/\/raw\.githubusercontent\.com\/Usernametoolongmaximumis39\/sgs-ol-toolbox\/[a-f0-9]{40}\/standalone\/audio-schemes\/audio\//);
    assert.match(sha256, /^[a-f0-9]{64}$/);
  }
});

test('one-click completion adds Music and Voice without replacing any saved version or stopped state', () => {
  const installed = officialPluginIds.filter(id => id !== 'audio-schemes').map(id => ({ id, enabled: true, active: true }));
  assert.deepEqual(planOfficialPlugins(installed, catalog(), '0.6.371').packages.map(entry => entry.id), ['audio-schemes']);
  installed.push({ id: 'audio-schemes', version: '0.1.8', enabled: false, active: false });
  assert.deepEqual(planOfficialPlugins(installed, catalog(), '0.6.371'), { packages: [], pending: [] });
});

test('an older market can complete its original suite while the new listing is pending', () => {
  const older = catalog().filter(entry => entry.id !== 'audio-schemes');
  const { packages, pending } = planOfficialPlugins([], older, '0.6.370');
  assert.deepEqual(pending, ['audio-schemes']);
  assert.equal(packages.length, officialPluginIds.length - 1);
  assert.throws(() => planOfficialPlugins([], older, '0.6.371'), /市场缺少官方插件：audio-schemes/);
  assert.throws(() => planOfficialPlugins([], older.filter(entry => entry.id !== 'cards'), '0.6.370'), /市场缺少官方插件：cards/);
});

test('existing catalogs can complete the suite while the chat-memes listing is pending', () => {
  const older = catalog().filter(entry => entry.id !== 'chat-memes');
  const { packages, pending } = planOfficialPlugins([], older, '0.6.455');
  assert.deepEqual(pending, ['chat-memes']);
  assert.equal(packages.length, officialPluginIds.length - 1);
  assert.throws(() => planOfficialPlugins([], older, '0.6.456'), /市场缺少官方插件：chat-memes/);
});
