import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { resource } from '../src/plugins/card-styles-extra/dafeiyu/resources.js';
import { publicAudioFile, publicAudioSources } from './public-audio-assets.mjs';
import contentCache from '../microclient/content-cache.cjs';

export const publicCardAssets = [resource.index, ...resource.pages];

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

export async function buildMaxAssets(root) {
  const sources = [
    ...publicCardAssets.map(spec => ({ ...spec, path: cardAssetPath(spec.url) })),
    ...publicAudioSources(),
  ];
  const entries = new Map(), chunks = [];
  let offset = 0;
  for (const { path, sha256, bytes } of sources) {
    const data = path.startsWith('card-art/') ? await readPublicCardFile(root, path) : await readFile(await publicAudioFile(root, path));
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
