import { createHash } from 'node:crypto';
import { access, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { compilePackage } from '../src/core/packages.js';
import { officialAudioPath } from '../src/core/official-audio-mirror.js';
import { publicMarketPackages, validatePinnedPublicPackages } from './plugin-packages.mjs';

export function publicAudioSources(pkg = publicMarketPackages([]).find(item => item.manifest.id === 'audio-schemes')) {
  const sources = new Map();
  function add(source) {
    const path = officialAudioPath(source?.url);
    if (!path || !/^[a-f0-9]{64}$/.test(source.sha256) || sources.has(path) && sources.get(path).sha256 !== source.sha256) {
      throw new Error('Unexpected public audio source: ' + source?.url);
    }
    sources.set(path, { path, url: source.url, sha256: source.sha256 });
  }
  compilePackage(pkg).activate({ audio: {
    registerMusic: ({ src }) => add(src),
    registerQuickVoice: ({ clips, cardClips, battleClips, preload }) => {
      for (const group of [clips, cardClips, battleClips, preload]) Object.values(group ?? {}).forEach(add);
    },
  } });
  if (!sources.size) throw new Error('The public audio package did not register any downloadable assets');
  return [...sources.values()].sort((a, b) => a.path.localeCompare(b.path, 'en'));
}

export function builtInAudioAssets(sourceRoot) {
  return Promise.all(publicAudioSources().map(async ({ path, url, sha256 }) => ({
    url, sha256, bytes: (await stat(await publicAudioFile(sourceRoot, path))).size
  })));
}

export async function publicAudioFile(root, path) {
  const local = resolve(root, 'assets', path);
  try { await access(local); return local; }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return resolve(root, path);
  }
}

export async function stagePublicAudio(sourceRoot, destination) {
  // Publish only the assets the verified public package actually references.
  await validatePinnedPublicPackages();
  const pkg = publicMarketPackages([]).find(item => item.manifest.id === 'audio-schemes');
  const marketFile = resolve(destination, 'plugins/packages/audio-schemes', pkg.manifest.version + '.json');
  if (await readFile(marketFile, 'utf8') !== JSON.stringify(pkg)) throw new Error('Public audio package is stale');
  const assets = [];
  for (const { path, sha256 } of publicAudioSources(pkg)) {
    const data = await readFile(await publicAudioFile(sourceRoot, path));
    if (createHash('sha256').update(data).digest('hex') !== sha256) throw new Error('Audio asset digest mismatch: ' + path);
    const target = resolve(destination, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, data);
    assets.push({ path, bytes: data.length, sha256 });
  }
  return assets;
}
