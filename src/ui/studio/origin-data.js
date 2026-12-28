export const HOME = 'https://tools.3gs.xyz/';
export const REPOSITORY = 'https://github.com/Usernametoolongmaximumis39/sgs-ol-toolbox';
export const FREE_ORIGIN = '三国杀 OL 工具箱原版免费开源';
export const DAY = 86400000;
// Missing settings may be initialized. A malformed value, unsupported schema
// or unreadable store must be preserved, even if Settings.get has a fallback.
export function readPreference(settings, key) {
  try {
    const raw = settings.storage?.getItem?.(settings.prefix + key);
    const value = raw == null ? settings.get(key) : JSON.parse(raw);
    if (value === undefined) return {};
    if (value && typeof value === 'object' && !Array.isArray(value) && value.schema === 1) return value;
  } catch { /* Keep the stored bytes intact. */ }
  return null;
}
