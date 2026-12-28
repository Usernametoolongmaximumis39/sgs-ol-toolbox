// Build-time injection point. Dev and Full carry their own compressed offline packages.
export function loadBundledPackages() { return []; }
export function loadRollbackPackages() { return []; }
export const consolidationDigests = {};
export const fullPluginPanels = [];
export const localAppearanceSyncPackage = null;
