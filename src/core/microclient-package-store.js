import { packageInstallationKey } from './storage.js';

const enabledKey = 'microclientPluginEnabledV1';

export class MicroclientPackageStore {
  constructor({ window, scope, local, settings, notify }) {
    this.local = local;
    this.settings = settings;
    this.request = window.__SGS_TOOLBOX_SHARED_PLUGINS__;
    this.notify = notify;
    this.entries = new Map();
    this.enabled = null;
    this.pendingChange = false;
    this.globalEnabled = false;
    scope.listen(window, 'message', event => {
      if (event.source !== window || event.origin !== window.location.origin || event.data?.type !== 'sgs-toolbox-shared-plugins-changed') return;
      if (this.listener) this.listener(typeof event.data.reloadId === 'string' ? event.data.reloadId : undefined);
      else this.pendingChange = true;
    });
  }
  onChange(listener) {
    this.listener = listener;
    if (this.pendingChange) { this.pendingChange = false; listener(); }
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
