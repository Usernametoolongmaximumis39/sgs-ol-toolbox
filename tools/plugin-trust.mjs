import { verifyPackage } from '../src/core/packages.js';
import { officialPluginIds } from '../src/market/official.js';
import { betaExtras, bundlePlugin, makePluginPackage, pluginReleases, publishedAudioDigest } from './plugin-packages.mjs';
import history from './plugin-trust-history.json' with { type: 'json' };

// Verification only. Local test markets use their own per-maintainer key.
export const releaseUpdateKeys = Object.freeze({
  stable: '9eaf2fcf2664a03a3832b5912ed43d2e02dd68e4c74497cdc36883f3f7707955',
  beta: '03f2f01f7d9cec98b7e7cb1bb8639902523b7e03b81aba7e01816647e70748a7',
});

// Issued bytes remain usable after switching from Full to Lite or rolling back.
// Each group records the first archived Full build in which we verified those
// package digests (stable checksums and beta download receipts). The standalone
// releases were also compared byte for byte with their maintained sources.
// Dev entries include historical local package receipts.
// Extend this file from verified releases, never from a market or a user's DB.
const standalone = ['battle-chronicle', 'caster-overlay', 'focus-cockpit', 'skill-sandbox'];
const maintained = new Set([...officialPluginIds, ...standalone, 'taoyuan']);

function pin(pins, id, digest) {
  if (typeof id !== 'string' || !/^[a-z][a-z0-9.-]{0,63}$/.test(id)
      || typeof digest !== 'string' || !/^[0-9a-f]{64}$/.test(digest)) {
    throw new Error('插件权限清单条目无效：' + id);
  }
  const hashes = pins[id] ??= [];
  if (!hashes.includes(digest)) hashes.push(digest);
}

export function issuedPackagePins(edition) {
  const pins = Object.create(null);
  for (const [source, entries] of Object.entries(history)) {
    if (source.startsWith('dev-') && edition !== 'dev') continue;
    for (const [id, digest] of Object.entries(entries)) {
      if (!maintained.has(id)) throw new Error('插件不在维护者名单中：' + id);
      pin(pins, id, digest);
    }
  }
  return pins;
}

// Reproduce current maintained packages independently of the caller's input.
// Hold only digests between editions built in the same process. Lite includes
// neither the implementations nor their inputs in its runtime dependency graph.
const sourceDigests = new Map();
function sourceDigest(id) {
  if (!sourceDigests.has(id)) {
    sourceDigests.set(id, bundlePlugin(id).then(bundle => makePluginPackage(bundle)).then(pkg => pkg.sha256));
  }
  return sourceDigests.get(id);
}

// No injected packages or historical receipts here. A previously issued
// digest can still run, but it cannot be used to issue another signature.
export async function currentNativeDigest(id, channel) {
  if (!maintained.has(id) || !pluginReleases.some(spec => spec.id === id)) return;
  if (channel !== 'dev') {
    if (!officialPluginIds.includes(id) && !(channel === 'beta' && betaExtras.includes(id))) return;
    if (id === 'audio-schemes') return publishedAudioDigest;
  }
  return sourceDigest(id);
}

export async function buildPackagePins({ edition = 'lite', beta = false, injected = [] } = {}) {
  const pins = issuedPackagePins(edition);
  const channel = edition === 'dev' ? 'dev' : beta ? 'beta' : 'stable';
  for (const { id } of pluginReleases) {
    const digest = await currentNativeDigest(id, channel);
    if (digest) pin(pins, id, digest);
  }
  for (const pkg of injected) {
    await verifyPackage(pkg);
    const { id } = pkg.manifest;
    if (pkg.manifest.permissions !== undefined) throw new Error('隔离插件不能作为页面插件随附：' + id);
    // A development fixture compiled into the actual offline archive is part
    // of that dev core. A catalog, panel placeholder or file never qualifies.
    if (edition === 'dev') pin(pins, id, pkg.sha256);
    else if (!pins[id]?.includes(pkg.sha256)) throw new Error('随附插件未通过来源核验：' + id);
  }
  return pins;
}
