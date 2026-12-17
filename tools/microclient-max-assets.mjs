import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { OL_FILES, OL_ROOT } from '../src/plugins/skins/ol-assets.js';
import { officialAudioPath } from '../src/core/official-audio-mirror.js';
import { downloadGithubFile } from '../src/shared/github-fetch.js';
import { resource } from '../src/plugins/card-styles-extra/dafeiyu/resources.js';
import { regularIndex, extendedIndex, pages, regularPreview, extendedPreview, backAsset } from '../src/plugins/card-styles-extra/golden/resources.js';
import { builtInAudioAssets, publicAudioFile, publicAudioSources } from './public-audio-assets.mjs';
import contentCache from '../microclient/content-cache.cjs';

export const publicCardAssets = [resource.index, ...resource.pages];
// External descriptors are for manual downloads only. Never include them in buildMaxAssets.
export const goldenAssets = [regularIndex, extendedIndex, ...pages, regularPreview, extendedPreview, backAsset];
export const olSkinAssets = Array.from(OL_FILES, ([path, spec]) => ({ url: OL_ROOT + path, ...spec }));

export async function materialCatalog(root) {
  const audioAssets = (await builtInAudioAssets(root)).map(({ url, bytes, sha256 }) =>
    ({ path: officialAudioPath(url), bytes, sha256 }));
  return { assets: publicCardAssets, audioAssets, olSkinAssets, goldenAssets };
}

export function cardAssetPath(url) {
  const match = /^\/[^/]+\/sgs-ol-toolbox\/main\/(card-art\/[a-z][a-z0-9._-]*\/[\w][\w.+-]*\/[\w][\w.-]*\.(?:atlas|png|webp))$/.exec(new URL(url).pathname);
  if (!match) throw new Error('Invalid public card asset URL: ' + url);
  return match[1];
}

export async function readPublicCardFile(root, path) {
  try { return await readFile(resolve(root, 'release', path)); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return readFile(resolve(root, path));
  }
}

export async function ensureOlSkinFile(root, { path, bytes, sha256 }) {
  const file = resolve(root, 'release/local-assets', 'ol-skins', sha256);
  try { return { file, data: await readFile(file) }; }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  // Only the build machine needs a network connection on a cold cache.
  const data = await downloadGithubFile(fetch, OL_ROOT + path, { limit: bytes, sha256, publicNodes: true, timeout: 90000 });
  if (data.length !== bytes) throw Error('OL 素材长度不符：' + path);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, data);
  return { file, data };
}

export async function buildMaxAssets(root) {
  const sources = [
    ...publicCardAssets.map(spec => ({ ...spec, path: cardAssetPath(spec.url) })),
    ...publicAudioSources(),
    ...Array.from(OL_FILES, ([path, spec]) => ({ ...spec, path, skin: true })),
  ];
  const entries = new Map(), chunks = [];
  let offset = 0;
  for (const source of sources) {
    const { path, sha256, bytes } = source;
    const data = source.skin ? (await ensureOlSkinFile(root, source)).data
      : path.startsWith('card-art/') ? await readPublicCardFile(root, path) : await readFile(await publicAudioFile(root, path));
    if (!data.length || data.length > contentCache.MAX_FILE || (bytes !== undefined && data.length !== bytes) ||
        createHash('sha256').update(data).digest('hex') !== sha256) throw new Error('Max 素材校验失败：' + path);
    if (entries.has(sha256)) continue;
    entries.set(sha256, { sha256, offset, bytes: data.length });
    chunks.push(data);
    offset += data.length;
  }
  if (entries.size > contentCache.MAX_ENTRIES || offset > contentCache.MAX_BATCH) throw new Error('Max 素材超过微端缓存上限');
  return {
    data: Buffer.concat(chunks, offset), count: entries.size,
    index: Buffer.from(JSON.stringify({ format: contentCache.PACK_FORMAT, entries: [...entries.values()] }) + '\n')
  };
}
