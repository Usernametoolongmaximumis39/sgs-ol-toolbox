import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, posix, resolve } from 'node:path';
import { resource } from '../src/plugins/card-styles-extra/dafeiyu/resources.js';
import { regularIndex, extendedIndex, pages as goldenPages } from '../src/plugins/card-styles-extra/golden/resources.js';

export const publicCardAssets = [resource.index, ...resource.pages, regularIndex, extendedIndex, ...goldenPages];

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

// Public export and the dev server must follow the same catalog as Max.
export const cardFiles = new Map(publicCardAssets.map(spec => [cardAssetPath(spec.url), spec]));

export async function verifiedCardFile(root, path) {
  const spec = cardFiles.get(path);
  if (!spec) throw new Error('未登记的卡图路径');
  const data = await readPublicCardFile(root, path);
  if (data.length !== spec.bytes || createHash('sha256').update(data).digest('hex') !== spec.sha256) {
    throw new Error('卡图校验失败：' + path);
  }
  return data;
}

export async function exportCardAssets(root, output) {
  const folders = new Set();
  for (const path of cardFiles.keys()) {
    const data = await verifiedCardFile(root, path);
    const target = resolve(output, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, data);
    folders.add(posix.dirname(path));
  }
  for (const folder of folders) {
    const notice = folder + '/ATTRIBUTION.txt';
    await writeFile(resolve(output, notice), await readPublicCardFile(root, notice));
  }
}
