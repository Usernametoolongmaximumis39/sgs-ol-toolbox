import { compareVersions } from './updates.js';
import { planDependencies } from './dependencies.js';

// Maintainer-owned identities; catalog claims cannot add official plugins.
export const officialPluginIds = Object.freeze(['social', 'player-info', 'card-styles-extra', 'backgrounds', 'audio-schemes', 'shanhetu', 'cards', 'play-assist', 'daily-rewards', 'seckill', 'gaizhu', 'effects', 'skins', 'poker-lobby', 'themes-flow', 'stargazing', 'baisheng', 'appearances', 'ledger', 'recharge', 'shanhe-run', 'studio', 'taoyuan', 'match-study']);

const marketIntroductions = Object.freeze({ 'audio-schemes': '0.6.371', 'shanhe-run': '0.7.101', studio: '0.7.103', taoyuan: '0.7.135', 'match-study': '0.7.135' });
const stableVersion = /^\d+\.\d+\.\d+$/;

export function planOfficialPlugins(installed, catalog, catalogVersion) {
  const latest = new Map();
  for (const entry of catalog) {
    if (!officialPluginIds.includes(entry.id) || !stableVersion.test(entry.version)) continue;
    if (!latest.has(entry.id) || compareVersions(entry.version, latest.get(entry.id).version) > 0) latest.set(entry.id, entry);
  }
  const result = new Map(), existing = new Set(installed.map(item => item.id)), pending = [];
  for (const id of officialPluginIds) {
    if (existing.has(id)) continue;
    const entry = latest.get(id), since = marketIntroductions[id];
    if (!entry) {
      if (since && stableVersion.test(catalogVersion) && compareVersions(catalogVersion, since) < 0) { pending.push(id); continue; }
      throw new Error('市场缺少官方插件：' + id);
    }
    for (const item of [...planDependencies(entry, installed, [...latest.values()]), entry]) result.set(item.id, item);
  }
  return { packages: [...result.values()], pending };
}
