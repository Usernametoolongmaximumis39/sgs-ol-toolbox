export const BATTLE_CONTRIBUTION_ORIGIN = 'http://127.0.0.1:17436';
export const BATTLE_BACKUP_ORIGIN = 'http://127.0.0.1:17437';
export const BATTLE_LOOKUP_URL = 'https://battle.3gs.xyz/';
export const BATTLE_RANKINGS_URL = `${BATTLE_LOOKUP_URL}rankings/`;
export const BATTLE_RANKINGS_PAUSED = true;
export const BATTLE_MONTH = /^\d{4}-(?:0[1-9]|1[0-2])$/;
export const CONTRIBUTION_BACKFILL = 30 * 86400000;
export const CONTRIBUTION_BATCH = 100;
export const BATTLE_ACCOUNT_ID = /^\d{10}$/;
export const DEVICE_PROOF = /^[a-f0-9]{64}$/;

const UTC8 = 8 * 3600000;
const GRACE = 7 * 86400000;

export function contributionMonth(time) {
  const clock = new Date(time + UTC8);
  return `${clock.getUTCFullYear()}-${String(clock.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function monthInContributionQuarter(month, quarter) {
  return typeof month === 'string' && BATTLE_MONTH.test(month)
    && `${month.slice(0, 4)}-${Math.ceil(Number(month.slice(5)) / 3)}` === quarter;
}

export function contributionQuarter(time) {
  const clock = new Date(time + UTC8);
  const year = clock.getUTCFullYear(), month = Math.floor(clock.getUTCMonth() / 3) * 3;
  return { key: `${year}-${month / 3 + 1}`, start: Date.UTC(year, month, 1) - UTC8,
    end: Date.UTC(year, month + 3, 1) - UTC8 };
}

export function openContributionQuarters(now) {
  const current = contributionQuarter(now);
  return now < current.start + GRACE ? [current, contributionQuarter(current.start - 1)] : [current];
}
