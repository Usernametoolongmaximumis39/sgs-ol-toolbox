'use strict';

const routes = require('./github-routes.cjs');
const root = routes.policy.root;
const invalid = () => { throw Error('GitHub 素材清单无效'); };

function materialFiles(...catalogs) {
  const files = new Map();
  let total = 0;
  for (const { assets = [], audioAssets = [], olSkinAssets = [], goldenAssets = [] } of catalogs) {
    if (![assets, audioAssets, olSkinAssets, goldenAssets].every(Array.isArray) || goldenAssets.length > 13 ||
        assets.length + audioAssets.length + olSkinAssets.length + goldenAssets.length > 2048) invalid();
    for (const [kind, entries] of [['card', assets], ['audio', audioAssets], ['skin', olSkinAssets], ['golden', goldenAssets]]) {
      for (const item of entries) {
        const { bytes, sha256, path } = item ?? {};
        const url = kind === 'audio' ? root + path : item?.url;
        if (!Number.isSafeInteger(bytes) || bytes < 1 || bytes > 8 * 1024 * 1024 ||
            typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(sha256) || typeof url !== 'string' ||
            !routes.rawFile(url) || url.length > 512 || (kind === 'skin' ? !routes.olSkinAsset(url)
              : kind === 'golden' ? !routes.goldenAsset(url)
              : kind === 'audio' ? typeof path !== 'string' || !routes.audioAsset.test(path)
              : !url.startsWith(root) || !routes.cardAsset.test(url.slice(root.length)))) invalid();
        if (files.has(sha256)) {
          if (files.get(sha256).bytes !== bytes) invalid();
          continue;
        }
        total += bytes;
        if (files.size >= 2048 || total > 256 * 1024 * 1024) invalid();
        files.set(sha256, { url, bytes, sha256, kind });
      }
    }
  }
  return [...files.values()];
}

module.exports = { materialFiles };
