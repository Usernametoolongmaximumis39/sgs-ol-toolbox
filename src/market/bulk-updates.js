import { planDependencies } from './dependencies.js';
import { assertInstallVersion, compareVersions, findPluginUpdates, DEFERRED_UPDATE } from './updates.js';

// Enabled dependents restart when their prerequisite is replaced. Conversely
// an updated child may own a tab inside its prerequisite's live panel.
function affectedPanels(id, entry, list) {
  const affected = new Set([id]);
  for (const owner of affected) {
    for (const item of list) if (item.dependencies?.includes(owner)) affected.add(item.id);
  }
  const panels = new Set([id]);
  for (const item of list) {
    if (!item.enabled || !affected.has(item.id)) continue;
    panels.add(item.id);
    for (const parent of item.dependencies || []) panels.add(parent);
    if (item.id === id) for (const parent of entry.dependencies || []) panels.add(parent);
  }
  return panels;
}

export async function updateInstalledPlugins({ manager, client, catalog, checkCurrent, onProgress, startup = false, activity, onWaiting, requestPermissions }) {
  // Preserve the original optimistic version through every deferred pass,
  // even when a store exposes live, mutable entries.
  const installed = new Map(manager.list().map(item => [item.id, { ...item }]));
  // A verified fallback can be older than the saved installation. Updating
  // it as if it were the chosen version can destroy a user's only good copy.
  // Leave repairs to the affected card, including during a manual batch.
  const protectedInstall = item => manager.loadIssues?.has(item.id) || (startup && item.rolledBack);
  const entries = new Map(findPluginUpdates([...installed.values()], catalog)
    .filter(item => item.status === 'update' && !protectedInstall(installed.get(item.id)))
    // A new isolated digest needs an explicit launch decision. Keep the old
    // version running and leave the update on its card for a manual batch.
    .filter(({ id }) => !startup || installed.get(id).isolation !== 'isolated')
    .map(item => [item.id, item.entry]));
  const finished = new Map(), visiting = new Set();
  const deferred = new Set(), downloads = new Map();
  function postpone(id) { deferred.add(id); return DEFERRED_UPDATE; }
  let updated = 0, processed = 0;
  function currentInstallation(entry, expectedVersion) {
    const list = manager.list(), current = list.find(item => item.id === entry.id);
    if (!current || protectedInstall(current) || compareVersions(entry.version, current.version) <= 0) return;
    assertInstallVersion(current.version, entry.version, { expectedVersion });
    if (current.enabled) {
      const missing = planDependencies(entry, list, catalog);
      if (missing.length) throw new Error('请在此插件的更新卡片中安装新增前置：' + missing.map(item => item.name).join('、'));
    }
    return list;
  }
  async function update(entry) {
    const id = entry.id, expectedVersion = installed.get(id).version;
    if (!downloads.has(id)) {
      checkCurrent();
      onProgress(++processed, entries.size, entry.name);
      if (!currentInstallation(entry, expectedVersion)) return;
      downloads.set(id, await client.getPackage(entry));
    }
    checkCurrent();
    const current = currentInstallation(entry, expectedVersion);
    if (!current) return;
    const options = { updateOnly: true, expectedVersion };
    if (!startup && requestPermissions) options.requestPermissions = requestPermissions;
    let finishView, result, held;
    const guard = startup && activity;
    const busy = list => guard && guard.busy(affectedPanels(id, entry, list));
    if (busy(current)) return postpone(id);
    // A form may gain focus, the owner may opt out, or the installation
    // may change while queued, verifying a package or replaying events.
    options.backgroundReady = () => {
      checkCurrent();
      const latest = currentInstallation(entry, expectedVersion);
      if (!latest) return false;
      if (busy(latest)) { held = true; return false; }
      if (guard) finishView = guard.preserve?.(id);
      return true;
    };
    try { result = await manager.install(downloads.get(id), options); }
    finally { finishView?.(); }
    if (result === DEFERRED_UPDATE) return held ? postpone(id) : undefined;
    updated++;
  }
  async function visit(id) {
    if (visiting.has(id)) throw new Error('前置插件循环依赖：' + id);
    if (deferred.has(id)) return DEFERRED_UPDATE;
    if (finished.has(id)) return finished.get(id);
    const entry = entries.get(id);
    visiting.add(id);
    let error;
    try {
      // Omitting dependencies in a new manifest also removes old prerequisites.
      for (const dependency of (entry ?? installed.get(id))?.dependencies ?? []) {
        const result = await visit(dependency);
        if (result === DEFERRED_UPDATE) return postpone(id);
        if (result) throw new Error('请先修复前置插件「' + (installed.get(dependency)?.name || dependency) + '」的更新。');
      }
      if (entry && await update(entry) === DEFERRED_UPDATE) return DEFERRED_UPDATE;
    } catch (failure) { error = failure; }
    finally { visiting.delete(id); }
    downloads.delete(id);
    finished.set(id, error);
    return error;
  }
  // Retry only held branches, retaining each download once. Independent
  // plugins can finish even if a form remains focused for several minutes.
  do {
    deferred.clear();
    for (const id of entries.keys()) {
      if (finished.has(id)) continue;
      checkCurrent(); await visit(id);
    }
    if (deferred.size) {
      onWaiting?.([...deferred].filter(id => entries.has(id)).length);
      await activity.wait();
    }
  } while (deferred.size);
  checkCurrent();
  return { updated, failures: [...entries].filter(([id]) => finished.get(id)).map(([id, entry]) => ({ entry, error: finished.get(id) })) };
}
