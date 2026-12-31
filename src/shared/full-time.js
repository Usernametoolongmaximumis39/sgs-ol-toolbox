import { ed25519 } from '@noble/curves/ed25519';

const publicKey = '3358091b615c0d158b036276e73baa85ec80ff33c4b7a65985b323803a1a3c33';
export const WEEK = 7 * 86400000;

export function stampMessage(version, microclient, at) {
  return new TextEncoder().encode(JSON.stringify([
    'sgs-toolbox-public-full-v1', version, microclient ? 'microclient' : 'browser', at,
  ]));
}

export function verifiedBuildTime(stamp, version, microclient) {
  const { at, signature } = stamp || {};
  if (!Number.isSafeInteger(at) || at <= 0 || at > 8640000000000000 - WEEK ||
      typeof signature !== 'string' || !/^[0-9a-f]{128}$/.test(signature)) return 0;
  try {
    return ed25519.verify(signature, stampMessage(version, microclient, at), publicKey, { zip215: false }) ? at : 0;
  } catch { return 0; }
}

// Advance between server samples even if the game clock stalls or rolls back.
export function buildWindow(at, serverSeconds, monotonic) {
  let latest = 0, sampled = 0;
  return () => {
    if (!at || latest >= at + WEEK) return 0;
    const now = monotonic();
    const seconds = serverSeconds();
    if (!Number.isFinite(now)) return 0;
    if (latest) latest += Math.max(0, now - sampled);
    sampled = now;
    if (Number.isFinite(seconds) && seconds * 1000 >= at) latest = Math.max(latest, seconds * 1000);
    return latest >= at ? Math.max(0, at + WEEK - latest) : 0;
  };
}
