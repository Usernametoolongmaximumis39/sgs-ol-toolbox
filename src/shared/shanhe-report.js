// Separate namespace from the replay-verified table, including for lookups.
export const SHANHE_REPORT_PREFIX = 'report.3gs.xyz:shanhe:v1:';

const human = value => typeof value === 'string' && /^\d{10}$/.test(value)
  && Number(value) > 0 && Number(value) <= 4000000000;

// Only native plot identifiers cross the wire. Omitted means unknown, [] is
// an observed empty loadout. Disabled plots are a subset of the carried ones.
export function validTacticIds(ids) {
  return Array.isArray(ids) && ids.length <= 32 && new Set(ids).size === ids.length
    && Array.from(ids).every(id => Number.isInteger(id) && id > 0 && id < 65536);
}

export function validShanheReport(value) {
  if (value?.scope !== 'shanhe' || !human(value.reporter) || !human(value.target) || value.reporter === value.target) return false;
  if (Object.keys(value).some(key => !['scope', 'reporter', 'target', 'tactics', 'disabledTactics'].includes(key))) return false;
  if (!Object.hasOwn(value, 'tactics')) return !Object.hasOwn(value, 'disabledTactics');
  if (!validTacticIds(value.tactics)) return false;
  if (!Object.hasOwn(value, 'disabledTactics')) return true;
  return validTacticIds(value.disabledTactics) && value.disabledTactics.length > 0
    && value.disabledTactics.every(id => value.tactics.includes(id));
}
