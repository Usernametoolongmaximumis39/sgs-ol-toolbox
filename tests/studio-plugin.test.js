import assert from 'node:assert/strict';
import test from 'node:test';
import { bundlePlugin, makePluginPackage } from '../tools/plugin-packages.mjs';
import { bundleCore, inspectBrowserCode } from '../tools/distribution-build.mjs';
import { verifyPackage } from '../src/core/packages.js';
import { planOfficialPlugins, officialPluginIds } from '../src/market/official.js';

test('both Lite cores include the core workspace and only the extension ships alternate layouts', async () => {
  const bundle = await bundlePlugin('studio');
  const {manifest} = await verifyPackage(await makePluginPackage(bundle));
  assert.equal(manifest.minCoreVersion, '0.7.106');
  const workspace = ['mount.js', 'search.js', 'floating.js', 'layouts.js', 'whale.css'].map(name => 'src/ui/studio/' + name);
  const alternatives = ['ui-plans.js', 'plan-menu.js', 'plan-layouts.css'].map(name => 'src/ui/studio/' + name);
  for (const file of ['src/ui/studio/mount.js', 'src/ui/studio/search.js', 'src/ui/studio/whale.css'])
    assert.ok(!bundle.inputs.includes(file), file);
  for (const file of alternatives) assert.ok(bundle.inputs.includes(file), file);
  for (const microclient of [false,true]) {
    const {inputs,code} = await bundleCore({ root: process.cwd(), edition: 'lite', packages: [], microclient });
    for (const file of workspace) assert.ok(inputs.includes(file), file);
    for (const file of alternatives) assert.ok(!inputs.includes(file), file);
    assert.ok(!inputs.includes('src/plugins/studio/index.js'));
    assert.ok(inspectBrowserCode(code).includes('studio.hudHeight.v1'));
  }
});

test('studio is optional on older markets and completion respects a disabled installation', () => {
  const current = officialPluginIds.map(id => ({ id, version:'0.1.0' }));
  const old = current.filter(p => p.id !== 'studio');
  assert.deepEqual(planOfficialPlugins(old, old, '0.7.102').pending, ['studio']);
  assert.deepEqual(planOfficialPlugins(old, current, '0.7.103').packages.map(p=>p.id), ['studio']);
  assert.deepEqual(planOfficialPlugins([...old,{id:'studio',enabled:false}], current, '0.7.103').packages, []);
});
