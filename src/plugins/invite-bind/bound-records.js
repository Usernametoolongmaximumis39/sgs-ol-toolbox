const I_BOUND = 2;
const LIST_CHANGE = 'INVITE2_LIST_CHANGE';

// Bind replies only identify the activity. Read the game's own outbound history
// before and after dispatch so another target or an old record cannot settle it.
export function findBoundTarget(game, act, target, signal) {
  if (signal.aborted || typeof game.RequestList !== 'function' || typeof game.GetListState !== 'function') {
    return Promise.resolve(null);
  }
  return new Promise(resolve => {
    const caller = {};
    const initial = game.GetListState(act, I_BOUND);
    const freshGeneration = (initial?.generation ?? 0) + (initial?.refreshing ? 1 : 2);
    let previousLength = -1;
    const timeout = setTimeout(() => finish(null), 9_000);
    function finish(value) {
      clearTimeout(timeout);
      game.off(LIST_CHANGE, caller, onList);
      signal.removeEventListener('abort', stop);
      resolve(value);
    }
    function stop() { finish(null); }
    function onList(activity, direction) {
      if (activity !== act || direction !== I_BOUND) return;
      const state = game.GetListState(act, I_BOUND);
      if (!state?.loaded || state.loading || state.refreshing ||
          !Number.isSafeInteger(state.generation) || state.generation < freshGeneration) return;
      if (!Array.isArray(state.list)) return finish(null);
      if (state.list.some(row => typeof row?.bindCode === 'string' &&
          row.bindCode.toUpperCase() === target.toUpperCase())) return finish(true);
      if (typeof state.hasMore !== 'boolean' ||
          state.list.some(row => !/^[A-Za-z0-9]{8}$/.test(row?.bindCode ?? ''))) return finish(null);
      if (!state.hasMore) return finish(false);
      if (state.list.length <= previousLength) return finish(null);
      previousLength = state.list.length;
      try { game.RequestList(act, I_BOUND); }
      catch { finish(null); }
    }
    game.on(LIST_CHANGE, caller, onList);
    signal.addEventListener('abort', stop, { once: true });
    if (!initial?.refreshing) {
      try { game.RequestList(act, I_BOUND, true); }
      catch { finish(null); }
    }
  });
}
