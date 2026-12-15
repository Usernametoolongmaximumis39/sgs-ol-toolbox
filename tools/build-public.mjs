import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { bundleCore, toolboxSvg, userscriptHeader } from './distribution-build.mjs';
import { CORE_VERSION } from '../src/core/version.js';
import { publicMarketPackages } from './plugin-packages.mjs';
import { publicCardAssets, exportCardAssets } from './public-card-assets.mjs';
import { validateRepositoryPlugins } from './plugin-validation.mjs';

const root = resolve(import.meta.dirname, '..');
const edition = process.argv[2];
if (edition && !['full', 'lite'].includes(edition)) throw new Error('Public builds support full/lite only');
const { packages: validated } = await validateRepositoryPlugins({ root });
const packages = publicMarketPackages(validated);
await exportCardAssets(root, resolve(root, 'dist'));
const { audioAssets, olSkinAssets } = JSON.parse(await readFile(resolve(root, 'release.json'), 'utf8'));
for (const pkg of edition === 'lite' ? [] : packages) {
  const dir = resolve(root, 'dist/plugins/packages', pkg.manifest.id); await mkdir(dir, { recursive: true });
  await writeFile(resolve(dir, pkg.manifest.version + '.json'), JSON.stringify(pkg));
}
for (const target of edition ? [edition] : ['full', 'lite']) {
  const { code } = await bundleCore({ root, edition: target, packages, materials: { assets: publicCardAssets, audioAssets, olSkinAssets } });
  const header = userscriptHeader({ edition: target, version: CORE_VERSION, toolboxSvg });
  const dir = resolve(root, 'dist', target); await mkdir(dir, { recursive: true });
  await writeFile(resolve(dir, 'toolbox.user.js'), header + code);
  await writeFile(resolve(dir, 'toolbox.meta.js'), header);
  console.log(`Built ${target} ${CORE_VERSION}`);
}
