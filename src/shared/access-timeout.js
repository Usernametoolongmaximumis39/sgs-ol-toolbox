import { ACCESS_FAILURE } from './access-failure.js';

// One limit for the game, the userscript bridge and the desktop host.
export const ACCESS_TIMEOUT_MS = 12_000;
export const ACCESS_RECHECK_MS = 30 * 60_000;

const retryMs = [30_000, 120_000, 300_000, 900_000];
export function accessRetryMs(attempt, failure) {
  const delay = retryMs[Math.min(attempt, retryMs.length - 1)];
  return failure === ACCESS_FAILURE.busy ? Math.max(120_000, delay) : delay;
}
