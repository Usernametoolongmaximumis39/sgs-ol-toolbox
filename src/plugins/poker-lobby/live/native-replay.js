import { requestReplay } from '../../../shared/official-replay-download.js';

export function fetchFile(ctx, game, signal, current, onLink) {
  return requestReplay(ctx, game, signal, current, { locked: true, onLink });
}
