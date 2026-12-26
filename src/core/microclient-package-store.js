import { packageInstallationKey } from './storage.js';

const enabledKey = 'microclientPluginEnabledV1';

export class MicroclientPackageStore {
  constructor({ window, scope, local, settings, notify }) {
    this.local = local;
    this.settings = settings;
    this.request = window.__SGS_TOOLBOX_SHARED_PLUGINS__;
    this.notify = notify;
    this.entries = new Map();
    this.permissionRequests = new Set();
    this.enabled = null;
    this.pendingChange = false;
    this.globalEnabled = false;
    this.trustedAutoAllow = true;
    scope.listen(window, 'message', event => {
      if (event.source !== window || event.origin !== window.location.origin || event.data?.type !== 'sgs-toolbox-shared-plugins-changed') return;
      const id = typeof event.data.reloadId === 'string' ? event.data.reloadId : undefined;
      // Block new worker actions immediately, including while the core is
      // coalescing refreshes. Only a new host snapshot can restore access.
      const previous = this.entries.get(id);
      if (previous?.authorizedDigest) this.entries.set(id, { ...previous, authorizedDigest: null });
      for (const pending of this.permissionRequests) if (pending.id === id) pending.cancel();
      if (this.listener) this.listener(id);
      else this.pendingChange = true;
    });
  }
  onChange(listener) {
    this.listener = listener;
    if (this.pendingChange) { this.pendingChange = false; listener(); }
  }
  authorizedDigest(id) {
    const value = this.entries.get(id)?.authorizedDigest;
    return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value) ? value : null;
  }
  permissionStates(id, sha256) {
    const entry = this.entries.get(id);
    return sha256 && (this.authorizedDigest(id) === sha256 || entry?.trustedDigest === sha256)
      ? { ...entry.permissionStates } : { ...entry?.fallbackPermissions?.[sha256] };
  }
  async requestPluginPermission({ manifest, sha256, name, reason, signal, trusted = false }) {
    const id = manifest.id;
    const matches = () => !!sha256 && (trusted ? this.entries.get(id)?.trustedDigest : this.authorizedDigest(id)) === sha256;
    if (signal?.aborted || !matches()) return 'dismiss';
    const requestId = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
    let finish;
    const cancelled = new Promise(resolve => { finish = resolve; });
    const pending = { id, trusted, cancel: () => {
      if (!this.permissionRequests.delete(pending)) return;
      finish(null);
      void this.request({ action: 'permission-cancel', requestId }).catch(() => {});
    } };
    this.permissionRequests.add(pending);
    signal?.addEventListener('abort', pending.cancel, { once: true });
    try {
      const message = { action: 'permission-request', requestId, id, sha256, name, reason };
      const result = await Promise.race([this.request(message), cancelled]);
      const current = this.entries.get(id);
      if (!this.permissionRequests.has(pending) || !matches() ||
          !Number.isSafeInteger(result?.revision) || result.revision < current.revision ||
          !['once', 'allow', 'deny'].includes(result.decision)) return 'dismiss';
      // Synchronize the host decision before resuming the suspended guest.
      const permissionStates = { ...result.permissionStates };
      const automatic = trusted && result.decision === 'allow' && result.trustedAutoAllow === true && !permissionStates[name];
      if (!automatic && result.decision !== 'once' && permissionStates[name] !== result.decision) return 'dismiss';
      if (typeof result.trustedAutoAllow === 'boolean') this.trustedAutoAllow = result.trustedAutoAllow;
      this.entries.set(id, { ...current, revision: result.revision, permissionStates });
      return result.decision;
    } finally {
      this.permissionRequests.delete(pending);
      signal?.removeEventListener('abort', pending.cancel);
    }
  }
  async list() {
    let snapshot;
    if (this.enabled === null) {
      const saved = this.settings.get(enabledKey, null);
      if (saved && typeof saved === 'object' && !Array.isArray(saved)) this.enabled = saved;
      else {
        const records = await this.local.list();
        snapshot = await this.request({ action: 'import', entries: records.map(record => ({ record })) });
        const enabled = Object.fromEntries(records.filter(record => typeof record?.enabled === 'boolean').map(record => [record.id, record.enabled]));
        this.settings.set(enabledKey, enabled);
        this.enabled = enabled;
        if (snapshot.skipped) this.notify?.(snapshot.skipped + ' 个旧插件包校验失败，已保留原本地记录。');
      }
    }
    snapshot ||= await this.request({ action: 'list' });
    if (snapshot.globalEnabled && !this.globalEnabled) {
      snapshot = await this.request({ action: 'migrate-enabled', enabled: this.enabled, preferences: {
        marketAutoUpdate: this.settings.get('marketAutoUpdate'),
        marketOnlyUninstalled: this.settings.get('marketOnlyUninstalled')
      } });
      this.globalEnabled = true;
    }
    if (this.trustedAutoAllow !== (snapshot.trustedAutoAllow !== false)) {
      this.trustedAutoAllow = snapshot.trustedAutoAllow !== false;
      for (const pending of this.permissionRequests) if (pending.trusted) pending.cancel();
    }
    this.entries = new Map(snapshot.entries.map(entry => [entry.record.id, entry]));
    return snapshot.entries.map(({ record }) => ({
      ...record, enabled: !this.globalEnabled && typeof this.enabled[record.id] === 'boolean' ? this.enabled[record.id] : record.enabled
    }));
  }
  put(record) { return this.putMany([record]); }
  async putMany(records) {
    if (this.globalEnabled) {
      const entries = records.map(record => ({ revision: this.entries.get(record.id)?.revision || 0, record }));
      const saved = await this.request({ action: 'put', entries, seed: !this.listener });
      for (const entry of saved.entries) this.entries.set(entry.record.id, entry);
      return;
    }
    const previousEnabled = this.enabled;
    const enabled = { ...previousEnabled };
    let changedEnabled = false;
    const entries = [];
    for (const record of records) {
      const current = this.entries.get(record.id);
      const existing = current?.record;
      const localEnabled = typeof enabled[record.id] === 'boolean' ? enabled[record.id] : existing?.enabled;
      if (localEnabled !== record.enabled) {
        enabled[record.id] = record.enabled;
        changedEnabled = true;
      }
      if (!existing || packageInstallationKey(record) !== packageInstallationKey(existing)) {
        entries.push({ revision: current?.revision || 0, record: {
          ...record, enabled: !existing || (existing.uninstalled && !record.uninstalled) ? record.enabled : existing.enabled
        } });
      }
    }
    if (changedEnabled) this.settings.set(enabledKey, enabled);
    try {
      if (entries.length) {
        const saved = await this.request({ action: 'put', entries, seed: !this.listener });
        for (const entry of saved.entries) this.entries.set(entry.record.id, entry);
      }
    } catch (error) {
      if (changedEnabled) this.settings.set(enabledKey, previousEnabled);
      throw error;
    }
    if (changedEnabled) this.enabled = enabled;
  }
}
