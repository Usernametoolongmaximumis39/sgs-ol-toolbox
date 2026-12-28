// Existing microclient rendezvous. Sharing must be authorised for this exact
// hand and room. Browsers do not install or expose this bridge.
export function createRoomDeck({read, owner, changed, now = Date.now}) {
  let live, pair, snapshot, binding;
  let sharing = false, dirty = true, localSeq = 0, generation = 0;
  const token = f => f && JSON.stringify([f.game, f.room, f.epoch, f.account, f.seat, f.roster]);
  function forget() {
    const had = !!pair || sharing;
    pair = snapshot = undefined;
    sharing = false;
    dirty = true;
    localSeq = 0;
    if (had) changed();
  }
  function publish(frame) {
    const account = owner();
    const roster = Array.isArray(frame?.roster) && frame.roster.length <= 32 ? frame.roster.slice() : [];
    const players = roster.filter(Boolean);
    const valid = frame?.phase === 'battle' && !frame.ended && frame.room && frame.game && frame.game !== '0'
      && account && roster[frame.seat] === account && new Set(players).size === players.length;
    const next = valid ? {account, room:frame.room, game:frame.game, seat:frame.seat, epoch:frame.epoch, roster} : null;
    if (token(next) !== token(live)) {
      live = next;
      forget();
    }
    if (!live || !sharing) return;
    if (dirty) {
      const value = read();
      if (value.status !== 'ok' || !value.complete || value.connected === false || value.seq !== localSeq || value.seat !== live.seat) {
        forget();
        return;
      }
      snapshot = {seq:value.seq, generation, account, identity:value.identity, seen:value.seen};
      dirty = false;
    }
    return snapshot;
  }
  function receive(data) {
    const ids = new Set(snapshot?.identity?.map(item => item[0]));
    if (!data || !sharing || !snapshot || !live || live.account !== owner() || data.game !== live.game
      || data.room !== live.room || data.epoch !== live.epoch || data.seq !== localSeq || data.generation !== generation
      || data.seat !== live.seat || data.peerSeat === data.seat || !Number.isInteger(data.peerSeat)
      || !live.roster[data.peerSeat] || data.self !== (live.seat < data.peerSeat ? 'A' : 'B')
      || !Array.isArray(data.peerSeen) || data.peerSeen.length > ids.size || data.peerSeen.some(id => !ids.has(id))
      || new Set(data.peerSeen).size !== data.peerSeen.length) {
      if (pair) {
        pair = undefined;
        changed();
      }
      return;
    }
    const updated = !pair || JSON.stringify(pair.value) !== JSON.stringify(data);
    pair = {at:now(), value:data};
    if (updated) changed();
  }
  function allow(value) {
    if (!value) {
      forget();
      return true;
    }
    const local = read();
    if (!live || live.account !== owner() || local.status !== 'ok' || !local.complete || !local.seq
      || local.connected === false || local.seat !== live.seat) return false;
    const currentToken = token(live);
    if (binding?.seq === local.seq && binding.token !== currentToken) return false;
    binding = {seq:local.seq, token:currentToken};
    generation++;
    sharing = dirty = true;
    pair = snapshot = undefined;
    localSeq = local.seq;
    changed();
    return true;
  }
  function current() {
    if (pair && (now() - pair.at > 2400 || now() < pair.at || live?.account !== owner())) pair = undefined;
    return pair?.value;
  }
  return {
    publish, receive, allow, current, forget,
    sharing: () => sharing,
    invalidate() { dirty = true; },
    expire() { if (pair && !current()) changed(); }
  };
}
