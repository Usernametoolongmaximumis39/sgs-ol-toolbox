import { publicRoster, visibleHeroes } from './recorder-events.js';

// Read-only projection of a completed round. No request is sent to the game.
// Never retain a full game packet. A missing game id can only be repaired by a unique
// same-account official-history match to a round observed since this local observer was attached.
const read = (fn) => {
  try {
    return fn();
  } catch {
    return undefined;
  }
};
const seq = (x) => (Array.isArray(x) && x.length <= 16 ? x : []);
const okSeat = (n) => Number.isInteger(n) && n >= 0 && n < 8;
const hero = (n) => Number.isInteger(n) && n >= 1 && n <= 2147483647;
const yes = (n) => n === true || n === 1 || n === '1';
const room = (model, section) =>
  ({ '132/3': 26, '148/3': 35, '149/3': 35, '160/2': 44 })[model + '/' + section] || 0;
const maxSeats = { 26: 4, 35: 3, 44: 2 };
const get = (p, k) =>
  p?.[k] ??
  p?.Protocol?.[k] ??
  p?.ProtoObj?.[k] ??
  p?.protoObj?.[k] ??
  p?.data?.protoObj?.[k] ??
  p?.data?.ProtoObj?.[k] ??
  p?.Protocol?.Data?.ProtoObj?.[k];
export function gameNumber(n) {
  if (n && typeof n === 'object' && Number.isInteger(n.high) && Number.isInteger(n.low))
    n = String((BigInt(n.high >>> 0) << 32n) + BigInt(n.low >>> 0));
  if (Number.isSafeInteger(n)) n = String(n);
  return typeof n === 'string' && /^[1-9]\d{0,19}$/.test(n) && BigInt(n) < 2n ** 64n ? n : null;
}
export function battleSource(ctx, onReport, diagnostic, clock = Date.now, marker) {
  let current = null,
    join = null,
    waiting = [],
    spectator = false;
  const me = () => ctx.native.account().id;
  function snapshot() {
    const game = read(() => ctx.game.getClass('GameContext'));
    const id = me();
    const own = read(() => game.GetSeatByUserId(Number(id)));
    const ownPos = read(() => own.Index);
    const visible = read(() => ctx.game.getSnapshot(null, { publicOnly: true, visibleOnly: true }));
    const seat = okSeat(ownPos) ? ownPos : visible?.selfSeatId;
    const roomState = read(() =>
      ctx.native.manager('RoomControler', 'ClientTrainingRep', (v) => 'isTrainingGame' in v)
    );
    const blocked =
      yes(read(() => ctx.game.isReplay(ctx.game.getScene()))) ||
      yes(read(() => game.IsViewerOrReplay())) ||
      yes(visible?.isReplay) ||
      yes(read(() => ctx.game.getScene().IsViewer)) ||
      yes(read(() => roomState.isTrainingGame));
    return { seat, blocked, at: clock(), position: read(() => own.FixedViewId) };
  }
  const project = {
    ClientEnterpageRep: () => ({}),
    ClientLeavetableRep: () => ({}),
    ClientLoginRep: () => ({}),
    MsgReconnectGame: () => ({}),
    ClientTrainingRep: (p) => (get(p, 'Result') === 1 ? {} : null),
    ClientSitdownRep: (p) =>
      get(p, 'Result') === 1
        ? {
            model: get(p, 'TypeID'),
            section: get(p, 'GroupID'),
            seat: get(p, 'SeatID'),
            viewer: yes(get(p, 'IsViewer')),
          }
        : null,
    GsCModifyUserseatNtf: (p) => {
      if (!yes(get(p, 'IsGameStart'))) return null;
      const id = me(),
        infos = seq(get(p, 'Infos')),
        own = infos.filter((v) => String(v.ClientID) === id);
      return { at: clock(), self: own.length === 1 ? own[0].SeatID : null, blocked: snapshot().blocked };
    },
    GsCFirstPhaseRole: (p) => ({ first: get(p, 'SeatID') }),
    MsgGameDealCharacter: (p) => ([1, 9].includes(Number(get(p, 'Type'))) ? snapshot() : null),
    MsgGameDealCharacterPaiwei: () => snapshot(),
    SmsgGameSetCharacter: (p) => {
      if (yes(get(p, 'isSend'))) return null;
      const displayed = visibleHeroes(ctx.game, false);
      const items = publicRoster(ctx.game, p, displayed);
      return !items || yes(get(p, 'IsResume'))
        ? { blocked: true, items: [] }
        : { ...snapshot(), items, displayed };
    },
    MsgGameTurnNtf: () => ({ displayed: visibleHeroes(ctx.game) }),
    MsgGameOver: (p) => {
      if (yes(get(p, 'IsResume')) || yes(get(p, 'isSend')) || yes(get(p, 'IsPveRoguelike')))
        return { blocked: true };
      const id = me();
      return {
        ...snapshot(),
        at: clock(),
        displayed: visibleHeroes(ctx.game),
        recordId: marker?.(),
        model: get(p, 'ModeType'),
        section: get(p, 'GoupID'),
        style: get(p, 'GameModel'),
        ref: gameNumber(get(p, 'GameId') ?? get(p, 'game_id') ?? get(p, 'GameID')),
        players: seq(get(p, 'Players')).map((v) => ({
          seat: v.SeatID,
          result: yes(v.IsEscape) ? null : v.Result,
          figure: v.Figure,
          bot: yes(v.isRobot) || yes(v.isProjectRobot) || yes(v.IsRobot),
          mine: v.userId == null ? null : String(v.userId) === id,
        })),
      };
    },
    ClientGameRecordInfoRep: (p) => {
      if (!waiting.length || String(get(p, 'Uuid') ?? get(p, 'query_uid')) !== me()) return null;
      const raw = get(p, 'RecordItems') ?? get(p, 'all_record');
      if (!Array.isArray(raw) || raw.length > 200) return null;
      const items = [];
      for (const r of raw) {
        const at = ((r.GameOverTime ?? r.game_over_time) - 28800) * 1000;
        if (!Number.isSafeInteger(at) || Math.abs(at - clock()) > 15 * 60000) continue;
        const used = seq(r.UsedGenerals ?? r.used_general);
        if (used.length !== 1) continue;
        const n = gameNumber(r.GameId ?? r.game_id);
        if (n)
          items.push({
            n,
            at,
            seat: r.RealSeatId ?? r.real_seat_id,
            result: r.GameResult ?? r.game_result,
            hero: used[0],
            label: r.Label ?? r.label_mode,
          });
      }
      return { items };
    },
  };
  const begin = () => ({
    first: null,
    start: null,
    seat: null,
    heroes: new Map(),
    masks: new Set(),
    frozen: false,
    blocked: false,
  });
  function clear() {
    current = null;
    join = null;
    spectator = false;
    waiting = [];
  }
  function emit(n, m, rows, at, own, recordId) {
    return onReport({
      ...(recordId ? { recordId } : {}),
      number: n,
      mode: m,
      rows,
      at,
      outcome: own[3],
      selfSeat: own[0],
    });
  }
  function settle(data) {
    const live = current;
    current = null;
    if (!live || !live.start || live.blocked || spectator || data.blocked) return;
    updateDisplay(live, data.displayed);
    if (live.start > data.at || data.at - live.start > 4 * 3600000) return;
    const model = data.model ?? join?.model,
      group = data.section ?? join?.section,
      mode = room(model, group);
    if (!mode || (join?.model > 0 && join.model !== model) || (join?.section > 0 && join.section !== group))
      return;
    if (data.style != null && !{ 26: [7, 14], 35: [33], 44: [37] }[mode].includes(data.style)) return;
    const players = data.players;
    if (
      !players.length ||
      players.some((p) => p.bot || !okSeat(p.seat)) ||
      new Set(players.map((p) => p.seat)).size !== players.length
    )
      return;
    const known = players.filter((p) => p.mine);
    if (known.length > 1) return;
    const self = live.seat ?? known[0]?.seat ?? data.seat ?? join?.seat;
    if (
      !okSeat(self) ||
      (known.length && known[0].seat !== self) ||
      players.some((p) => p.seat === self && p.mine === false)
    )
      return;
    let first = live.first;
    if (mode === 26) {
      if (first == null && data.seat === self && [1, 2, 3, 4].includes(data.position))
        first = (self + 5 - data.position) % 4;
      if (!Number.isInteger(first) || first < 0 || first > 3 || self > 3) return;
    }
    if (mode === 44 && first == null && data.seat === self && [1, 2].includes(data.position))
      first = data.position === 1 ? self : players.find((p) => p.seat !== self)?.seat;
    if (mode === 44 && !players.some((p) => p.seat === first)) return;
    const seen = [];
    for (const p of players) {
      const h = live.heroes.get(p.seat);
      if (!hero(h) || ![0, 1, 255].includes(p.result)) continue;
      const side =
        mode === 35
          ? p.figure === 1
            ? 0
            : p.figure === 3
              ? 1
              : null
          : mode === 44
            ? p.seat === first
              ? 0
              : 1
            : [0, 3].includes((p.seat - first + 4) % 4)
              ? 0
              : 1;
      if (side !== null && (mode !== 26 || p.seat <= 3)) seen.push([p.seat, side, h, p.result]);
    }
    const own = seen.find((r) => r[0] === self);
    if (!own) return;
    const a = seen.filter((r) => r[1] === 0),
      b = seen.filter((r) => r[1] === 1);
    const consistent =
      a.length === (mode === 26 ? 2 : 1) &&
      b.length === maxSeats[mode] - a.length &&
      a.every((r) => r[3] === a[0][3]) &&
      b.every((r) => r[3] === b[0][3]) &&
      (a[0][3] + b[0][3] === 1 || (a[0][3] === 255 && b[0][3] === 255));
    const rows = consistent ? seen.sort((x, y) => x[0] - y[0]) : [own];
    if (data.ref) emit(data.ref, mode, rows, data.at, own, data.recordId);
    else {
      waiting = waiting.filter((w) => data.at - w.at < 900000).slice(-7);
      waiting.push({ recordId: data.recordId, at: data.at, mode, rows, own, label: model * 100 + group });
      diagnostic('已观察结算，等待核对局号');
    }
  }
  // Only fill a seat explicitly announced as concealed. A later replacement
  // character cannot overwrite an already observed opening character.
  function reveal(live, items) {
    for (const [s, n] of items || []) if (live.heroes.get(s) === 0 && hero(n)) live.heroes.set(s, n);
  }
  function updateDisplay(live, displayed) {
    for (const [s, n] of displayed || []) {
      if (n === 0) {
        if (!live.frozen && live.heroes.has(s)) live.heroes.set(s, 0);
        if (live.heroes.get(s) === 0) live.masks.add(s);
      } else if (live.masks.delete(s) && live.heroes.get(s) === 0 && hero(n)) live.heroes.set(s, n);
    }
  }
  function accept(type, data, account) {
    if (account?.id && account.id !== me()) {
      clear();
      return;
    }
    if (type === 'ClientGameRecordInfoRep') {
      const recent = waiting.filter((w) => clock() - w.at <= 900000);
      const matches = (w) =>
        data.items.filter(
          (v) =>
            v.label === w.label &&
            Math.abs(v.at - w.at) <= 60000 &&
            v.hero === w.own[2] &&
            v.result === w.own[3] &&
            v.seat === w.own[0]
        );
      waiting = recent.filter((w) => {
        const found = matches(w);
        if (found.length !== 1 || recent.some((w2) => w2 !== w && matches(w2).some((v) => v.n === found[0].n)))
          return true;
        emit(found[0].n, w.mode, w.rows, w.at, w.own, w.recordId);
        return false;
      });
      return;
    }
    if (
      [
        'ClientLeavetableRep',
        'ClientEnterpageRep',
        'ClientLoginRep',
        'MsgReconnectGame',
        'ClientTrainingRep',
        'ClientSitdownRep',
      ].includes(type)
    ) {
      current = null;
      join = type === 'ClientSitdownRep' ? data : null;
      spectator = !!join?.viewer || type === 'ClientTrainingRep';
      if (type === 'ClientLoginRep' || type === 'MsgReconnectGame') waiting = [];
      return;
    }
    if (type === 'MsgGameOver') {
      settle(data);
      return;
    }
    if (spectator) return;
    if (type === 'GsCModifyUserseatNtf') {
      current = begin();
      current.blocked = data.blocked || !okSeat(data.self);
      current.seat = data.self;
      current.start = data.at;
      return;
    }
    if (type === 'MsgGameTurnNtf') {
      if (current) {
        updateDisplay(current, data.displayed);
        current.frozen = true;
      }
      return;
    }
    if (!current) current = begin();
    if (data.blocked) current.blocked = true;
    if (type === 'GsCFirstPhaseRole') {
      if (okSeat(data.first)) current.first = data.first;
      return;
    }
    if (current.blocked) return;
    if (current.frozen) {
      if (type === 'SmsgGameSetCharacter') {
        updateDisplay(current, data.displayed);
        reveal(current, data.items);
      }
      return;
    }
    if (
      type === 'MsgGameDealCharacter' ||
      type === 'MsgGameDealCharacterPaiwei' ||
      type === 'SmsgGameSetCharacter'
    ) {
      current.start ??= data.at;
      if (current.seat == null && okSeat(data.seat)) current.seat = data.seat;
      if (type === 'SmsgGameSetCharacter') {
        for (const [seat, id] of data.items) current.heroes.set(seat, id);
        updateDisplay(current, data.displayed);
      }
    }
  }
  return { project, accept, clear };
}
