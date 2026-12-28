import { flagged, integer, positive, seat } from './battle-observations.js';
import { field } from './info-runtime.js';

// Some table-round notices have a TurnCnt but no SeatID. The v1 manifest
// remains unchanged. In that case only, take the live owner's public phase-0
// notice as a supplementary signal. Never fill a replay or a gap from it.
export function publicPhase(ctx, change) {
  let armed = false, owner = null, lastUse, at, generation = 0;
  function reset() {
    armed = false;
    owner = lastUse = at = null;
    generation++;
  }
  ctx.native?.observe?.({
    GsCGamephaseNtf(packet) {
      if (flagged(field(packet, 'isSend')) || integer(field(packet, 'Round')) !== 0) return null;
      const id = seat(field(packet, 'SeatID'));
      if (id === null) return null;
      const state = ctx.getState();
      return { id, session: state.sessionId, seq: state.lastSeq, generation };
    },
  }, (type, item) => {
    const state = ctx.getState();
    if (!armed || item.generation !== generation || item.session == null || item.session !== state.sessionId ||
        state.viewer || !state.active || state.partial || owner === item.id) return;
    owner = item.id;
    at = state.lastSeq;
    change(owner, lastUse > item.seq);
  }, () => {
    reset();
    change(null, true);
  });
  return {
    get owner() { return owner; },
    get at() { return at; },
    journal(state, event) {
      if (!state.active || state.partial || state.viewer || event.type === 'MsgGamePlayCardNtf') reset();
      else if (event.type === 'MsgGameTurnNtf') {
        owner = lastUse = at = null;
        armed = state.owner === null && !!positive(event.payload?.TurnCnt);
      } else if (event.type === 'PubGsCUseCard') lastUse = event.seq;
    },
  };
}
