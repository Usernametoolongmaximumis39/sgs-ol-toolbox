import { nativeSeat } from '../../core/seat.js';

const ONLINE_STATUS = 600;

export function createTrusteeshipLabels(ctx, enabled, refresh) {
  const labels = new Map();
  ctx.ui?.onOriginalScreenshot?.(tx => {
    for (const [label, { ui, seat, state, states }] of labels) {
      if (!ui.destroyed && nativeSeat(ui) === seat && states.get(state) === label && !state.NeedShow) tx.hide(label);
    }
  });

  function remove(label, { ui, seat, state, states }) {
    if (ui.destroyed || states.get(state) !== label) return;
    // The game may already have reused this label for a visible status.
    if (nativeSeat(ui) === seat && state.Opened && state.NeedShow) return;
    states.del(state);
    label.destroy();
    if (ui.seatStateDict === states) ui.layoutStateIcons();
  }

  function clear() {
    for (const [label, owner] of labels) remove(label, owner);
    labels.clear();
  }

  ctx.scope.add(clear);
  // Observe only the arrival of a state update. The game owns the seat value.
  ctx.native?.observe?.({ MsgPlayerFlagChange: () => enabled() ? true : null }, () => refresh());

  return {
    clear,
    update(snapshot) {
      if (!snapshot?.inGame || snapshot.isReplay || !enabled()) { clear(); return; }
      const self = ctx.game.getSelfSeatUI?.();
      const visible = new Set();
      for (const ui of ctx.game.getSeatUIs?.() || []) {
        const seat = nativeSeat(ui);
        if (!seat || ui === self || seat.IsSelf || seat.IsDead || ui.destroyed) continue;
        const state = seat.SeatStateDic?.getNumberKey?.(ONLINE_STATUS);
        const states = ui.seatStateDict;
        if (!state?.Opened || state.ShowText !== '托管' || state.NeedShow !== false) continue;
        if (!ui.stateContainer || typeof ui.updateSeatState !== 'function'
          || typeof ui.layoutStateIcons !== 'function' || typeof states?.get !== 'function'
          || typeof states.del !== 'function') continue;
        let label = states.get(state);
        const text = label?.textField?._innerHTML;
        // A hidden update can leave the native label displaying the previous status.
        if (!labels.has(label) || typeof text === 'string' && text !== '托管') {
          ui.updateSeatState(state);
          label = states.get(state);
          if (typeof label?.destroy === 'function') labels.set(label, { ui, seat, state, states });
        }
        if (label) visible.add(label);
      }
      for (const [label, owner] of labels) {
        if (visible.has(label)) continue;
        remove(label, owner);
        labels.delete(label);
      }
    },
  };
}
