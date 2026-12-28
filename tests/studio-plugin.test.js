import assert from 'node:assert/strict';
import test from 'node:test';
import { bundlePlugin, makePluginPackage } from '../tools/plugin-packages.mjs';
import { bundleCore, inspectBrowserCode } from '../tools/distribution-build.mjs';
import { verifyPackage } from '../src/core/packages.js';
import { planOfficialPlugins, officialPluginIds } from '../src/market/official.js';

test('studio ships its own workspace, search and CSS outside both Lite cores', async () => {
  const bundle = await bundlePlugin('studio');
  const {manifest} = await verifyPackage(await makePluginPackage(bundle));
  assert.equal(manifest.minCoreVersion, '0.7.103');
  for (const name of ['mount.js', 'search.js', 'floating.js', 'layouts.js', 'whale.css']) {
    const file = 'src/ui/studio/' + name;
    assert.ok(bundle.inputs.includes(file), file);
  }
  for (const microclient of [false,true]) {
    const {inputs,code} = await bundleCore({ root: process.cwd(), edition: 'lite', packages: [], microclient });
    assert.ok(!inputs.includes('src/ui/studio/mount.js'));
    assert.ok(!inputs.some(f => f.startsWith('src/ui/studio/') && f.endsWith('.css')));
    assert.ok(!code.includes('studio.hudHeight.v1'));
    assert.ok(!inspectBrowserCode(code).includes('studio.hudHeight.v1'));
    assert.ok(Buffer.byteLength(code) < (microclient ? 1170000 : 1000000));
  }
});

test('studio is optional on older markets and completion respects a disabled installation', () => {
  const current = officialPluginIds.map(id => ({ id, version:'0.1.0' }));
  const old = current.filter(p => p.id !== 'studio');
  assert.deepEqual(planOfficialPlugins(old, old, '0.7.102').pending, ['studio']);
  assert.deepEqual(planOfficialPlugins(old, current, '0.7.103').packages.map(p=>p.id), ['studio']);
  assert.deepEqual(planOfficialPlugins([...old,{id:'studio',enabled:false}], current, '0.7.103').packages, []);
});
