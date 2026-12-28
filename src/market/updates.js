import { compareVersions } from '../shared/version-order.js';
export { compareVersions };

// A downgrade keeps the newer package as the return point. Derive protection
// from that existing pair, including legacy builtin flags, without writing a
// preference or changing an account's plugin records during startup.
export function isRolledBack(version, previous, bundledVersion) {
  const newer = previous?.builtin ? bundledVersion : previous?.manifest?.version;
  if (!newer) return false;
  try { return compareVersions(newer, version) > 0; }
  catch { return false; }
}

// A null expectation means the entry was absent when the operation started.
// Callers without a download step can still omit the check for explicit installs.
export function assertInstallVersion(current, target, { expectedVersion, updateOnly } = {}) {
  if ((expectedVersion !== undefined && (current ?? null) !== expectedVersion) ||
      (updateOnly && (!current || compareVersions(target, current) <= 0))) {
    throw new Error('插件安装状态已改变，请重新检测更新。');
  }
}

// A startup install can lose its idle slot while verifying the package or
// replaying the journal. Return control to the batch without reporting a
// failure or blocking manual operations in the plugin manager's serial queue.
export const DEFERRED_UPDATE = Symbol('deferred startup update');

/** Only stable, installable releases are suggested; preview/demo packages remain manual installs. */
export function findPluginUpdates(installed, entries) {
  const latest = new Map();
  for (const entry of entries) {
    if (!/^\d+\.\d+\.\d+$/.test(entry.version)) continue;
    const previous = latest.get(entry.id);
    if (!previous || compareVersions(entry.version, previous.version) > 0) latest.set(entry.id, entry);
  }
  return installed.map(plugin => {
    const entry = latest.get(plugin.id);
    const order = entry ? compareVersions(entry.version, plugin.version) : null;
    return { id: plugin.id, entry, status: order === null ? 'unavailable' : order > 0 ? 'update' : order < 0 ? 'newer' : 'current' };
  });
}
