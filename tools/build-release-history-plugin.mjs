// Package the history panel for existing installations.
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { bundlePlugin, makePluginPackage } from './plugin-packages.mjs';
import { compilePackage, verifyPackage } from '../src/core/packages.js';

const root = resolve(import.meta.dirname, '..');
const bundle = await bundlePlugin('local.release-history', { root });
const pkg = await makePluginPackage(bundle);
compilePackage(await verifyPackage(pkg, { requireContract: true }));
await mkdir(resolve(root, 'dist'), { recursive: true });
const file = resolve(root, 'dist', 'release-history-' + pkg.manifest.version + '.json');
await writeFile(file, JSON.stringify(pkg));
console.log('Built', file);
