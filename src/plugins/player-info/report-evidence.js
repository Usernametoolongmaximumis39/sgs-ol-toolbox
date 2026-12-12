import { nativeSeat, nativeSeatId } from '../../core/seat.js';
import { field, read } from '../../shared/info-runtime.js';
import { downloadOfficialReplay } from '../../shared/official-replay-download.js';
import { publicUserCode } from '../../shared/public-sync-account.js';
import { isShanheBattle, isShanheSeatPending } from '../../shared/shanhe-scenes.js';
import { validShanheReport, validTacticIds } from '../../shared/shanhe-report.js';
import { rankedReportRelation, reportMode, reportReasons, validPlayer, validReport, validReportGameId } from '../../shared/report-replay.js';
import { roomController, roomMode } from './identity.js';
import { playbackSource, readPlayback, samePlayback } from './report-playback.js';
import { legacyRobot } from './seat-labels.js';

const code = value => publicUserCode(String(value));
const context = ctx => read(() => ctx.game.getClass('GameContext'));
function accountCode(ctx) {
  const id = code(read(() => ctx.native?.account?.()?.id));
  const login = read(() => ctx.game.getLoginAccount?.()?.id);
  return login != null && code(login) !== id ? '' : id;
}

export async function downloadReportReplay(ctx, gameId, signal, current = () => true) {
  const expected = accountCode(ctx);
  const active = () => !signal?.aborted && !ctx.scope.signal.aborted && accountCode(ctx) === expected && current();
  if (!expected || !validReportGameId(gameId) || !active()) return null;
  const login = ctx.native.manager('LoginManager', 'error', item => 'LoginUserName' in item);
  const account = read(() => login.LoginUserName);
  // Classic's mail manager exposes the current ServerID even on builds that
  // do not register GameContext in ClassUtils.
  const area = Number(context(ctx)?.ServerID ?? read(() =>
    ctx.native.manager('MailManager', 'decodeClientGetMailNtf', item => 'AreaID' in item).AreaID));
  if (typeof account !== 'string' || !account.trim() || !Number.isSafeInteger(area) || area < 1) return null;
  const bytes = await downloadOfficialReplay(ctx.window, { account, area }, gameId, signal, active);
  return active() ? bytes : null;
}

function matchId(value) {
  if (typeof value === 'bigint' || Number.isSafeInteger(value)) value = String(value);
  if (value && Number.isInteger(value.high) && Number.isInteger(value.low) &&
    [value.high, value.low].every(part => part >= -0x80000000 && part <= 0xffffffff)) {
    value = String((BigInt(value.high >>> 0) << 32n) | BigInt(value.low >>> 0));
  }
  return validReportGameId(value) ? value : null;
}

function packetId(packet) {
  const body = read(() => packet.Protocol) ?? packet;
  const proto = read(() => body.Data.ProtoObj) ?? body;
  return matchId(field(proto, 'game_id') ?? field(proto, 'gameId') ?? field(packet, 'GameId'));
}

function playingMode(ctx, snapshot, replay, joined, shanhe = false) {
  const gc = context(ctx);
  const mode = read(() => gc?.GetModeVO?.()) ?? read(() => ctx.game.getClass('CreateTableWindow')?.prototype.curModeVo);
  // A replay can be opened from a waiting room. Never use that room as
  // evidence for its recorded game.
  const room = replay ? null : roomController(ctx), tableId = read(() => room?.TableId) || joined?.tableId;
  const fromTable = roomMode(tableId);
  const modeId = read(() => mode?.ModeID);
  const rawMode = read(() => gc?.GetModeType?.()) ?? modeId ?? snapshot.modeId ?? joined?.rawMode ?? fromTable;
  // The expedition scene can carry either the regular or the invaded room
  // mode. Reject the arena even during a transition with mixed room data.
  if (shanhe && (read(() => gc?.IsRaid) === true || [rawMode, modeId, snapshot.modeId, joined?.rawMode, fromTable].includes(176)
    || rawMode && rawMode !== 151 && rawMode !== 164)) return null;
  const rawGroup = read(() => gc?.GetGroupID?.()) ?? read(() => mode?.Section) ?? joined?.rawGroup ??
    (fromTable != null && fromTable === rawMode ? Math.floor(tableId / 100000000) : null);
  if (!replay && (joined?.viewer || joined?.tableId && tableId !== joined.tableId ||
    joined?.rawMode > 0 && joined.rawMode !== rawMode || joined?.rawGroup > 0 && joined.rawGroup !== rawGroup ||
    read(() => gc?.IsViewerOrReplay?.()) || read(() => gc?.IsViewer) || read(() => gc?.IsMatchOB)
    || read(() => gc?.IsFilterUserInfo) || read(() => gc?.IsFilterDFMatchUserInfo) || read(() => mode?.IsHideUserInfo)
    || read(() => room?.isTrainingGame) || read(() => ctx.game.getScene()?.IsViewer))) return null;
  return { rawMode, rawGroup, mode: reportMode(rawMode, rawGroup), tableId };
}

function rowFor(ui) {
  const seat = nativeSeat(ui), user = read(() => seat.PlayerInfo) ?? read(() => seat.playerInfo);
  const userCode = code(read(() => user.ClientId) ?? read(() => user.clientId));
  if (!userCode || read(() => seat.IsFull) === false || read(() => seat.IsHide) || read(() => seat.IsRobot)
    || read(() => user.IsRobot) || read(() => user.IsAnthropomorphicRobot) || read(() => user.IsProtectRobot)
    || read(() => user.IsProtectNickRobot)) return null;
  return { seat: nativeSeatId(ui), userCode, officerLevel: read(() => user.OfficerLevel), figure: read(() => seat.Figure) };
}

function uniqueSeat(row, rows) {
  return row && rows.filter(item => item?.userCode === row.userCode || item?.seat === row.seat).length === 1;
}

function participant(row, rows, match) {
  if (!uniqueSeat(row, rows)) return null;
  const { userCode, seat, officerLevel } = row;
  if (match.replay) {
    const same = match.record.players.filter(item => item.userCode === userCode);
    if (same.length !== 1 || same[0].seat !== seat) return null;
    return { ...same[0] };
  }
  return { userCode, seat, officerLevel, figure: match.mode === 35 && [1, 3].includes(row.figure) ? row.figure : null };
}

function shanhePlayer(ui) {
  const row = rowFor(ui);
  if (!row || legacyRobot(row.userCode)) return null;
  const seat = nativeSeat(ui), user = read(() => seat.PlayerInfo) ?? read(() => seat.playerInfo);
  return read(() => seat.IsAnthropomorphicRobot) || read(() => user.IsDisguiseRobot)
    || read(() => user.IsUserImageRobot) || read(() => user.CheckIsAnthropomorphicRobot) ? null : row;
}

// 190024 is the expedition's per-seat snapshot. The protocol omits empty
// repeated fields and seat zero. Never keep the packet, spells or hand cards.
function expeditionTactics(roles) {
  if (!Array.isArray(roles) || !roles.length || roles.length > 16) return null;
  const bySeat = new Map();
  for (const role of roles) {
    if (!role || typeof role !== 'object' || Array.isArray(role)) return null;
    const { seatId = 0, exTactic = [], disableTactic = [] } = role;
    if (!Number.isInteger(seatId) || seatId < 0 || seatId >= 255) return null;
    if (bySeat.has(seatId) || !validTacticIds(exTactic) || !validTacticIds(disableTactic)) {
      bySeat.set(seatId, null);
      continue;
    }
    const tactics = [...new Set([...exTactic, ...disableTactic])];
    bySeat.set(seatId, validTacticIds(tactics)
      ? { tactics, ...(disableTactic.length && { disabledTactics: [...disableTactic] }) } : null);
  }
  return bySeat;
}

function actorTactics(ctx, match, target) {
  // A late attachment may still have the native snapshot. GetAllZhanfaIds
  // also enumerates general skills and cannot prove what the actor equipped.
  if (match.tactics === undefined) {
    const info = read(() => context(ctx)?.roguePvpAttrInfo);
    if (info) match.tactics = read(() => expeditionTactics(info.roles)) ?? null;
  }
  return match.tactics?.get(target.seat);
}

// Snapshot the native party at entry. Members can leave before the result,
// and the client's InTeam helper matches nicknames instead of account IDs.
function rankParty(ctx) {
  const accepts = m => 'TeamUserCount' in m && 'UserTeamInfo' in m;
  const team = ctx.native?.manager?.('TeamManager', 'MsgRankTeamInfo', accepts)
    ?? ctx.native?.manager?.('TeamManager', '22115', accepts);
  if (!team) return;
  return read(() => {
    const count = team.TeamUserCount, info = team.UserTeamInfo;
    if (!info && team.TeamID === 0 && count === 1) return [];
    const members = info?.TeamUserInfos;
    if (!Array.isArray(members) || ![1, 2].includes(count) || count !== members.length) return null;
    return members.map(member => code(member?.userID));
  });
}

function liveRankRelation(ctx, match, seats, rows, reporter, target) {
  const party = match.party;
  if (party?.includes(target.userCode)) return 'duo';
  const first = read(() => ctx.native?.manager?.('GameManager', 'GsCFirstPhaseRole',
    m => typeof m.UpdateSeatFixedViewID === 'function')?.firstSeat);
  const firstUi = first && seats.find(ui => nativeSeat(ui) === first);
  const firstSeat = firstUi ? nativeSeatId(firstUi) : match.firstSeat;
  if (match.firstSeat !== undefined && firstSeat !== match.firstSeat) return null;
  const bySeat = rankedReportRelation({ firstSeat, duoSeats: [] }, reporter.seat, target.seat);
  if (firstSeat !== undefined && !bySeat) return null;
  // A late attachment may miss the opening. Native GetTeamMateSeatId
  // compares Figure. Only accept a complete, unambiguous two-by-two split.
  const figures = [0, 1, 2, 3].map(id => rows.find(row => row?.seat === id)?.figure);
  const full = rows.length === 4 && figures.every(value => Number.isInteger(value) && value > 0)
    && new Set(figures).size === 2 && figures.filter(value => value === figures[0]).length === 2;
  if (full && figures[0] === figures[2]) return null; // Opposite seats cannot be teammates.
  const byFigure = full && (figures[reporter.seat] === figures[target.seat] ? 'teammate' : 'opponent');
  if (bySeat && byFigure && bySeat !== byFigure) return null;
  const relation = bySeat || byFigure;
  if (relation === 'opponent') return relation;
  const solo = party?.length === 0 || party?.length === 1 && party[0] === reporter.userCode;
  return solo && relation === 'teammate' ? relation : null;
}

export function createReportEvidence(ctx, onSettlement, refresh, warnings) {
  let active, opening, joined, resumed = false, sequence = 0;
  const scene = () => read(() => ctx.game.getScene());
  const leaving = new Map();

  function finish(match, gameId, left) {
    if (!match || match.replay || match.finished || ctx.scope.signal.aborted) return;
    if (match === active) { warnings?.clear(); resumed = false; }
    match.finished = true;
    if (match.shanhe) { if (match === active) refresh?.(); return; }
    const { session, mode, rawMode, rawGroup } = match;
    onSettlement?.({ session, mode, rawMode, rawGroup, gameId, left });
  }
  function clear() {
    const previous = active;
    active = null;
    // Opening packets can precede the first scene. A blank frame before that
    // scene is not a leave, but replacing an existing match invalidates it.
    if (previous) warnings?.clear();
    previous?.reading?.abort();
    // A synchronous scene change may happen before the deferred settlement
    // observer runs. Give the captured result precedence over the leave event.
    if (previous && !previous.replay && !previous.shanhe && !previous.finished && !ctx.scope.signal.aborted) {
      leaving.set(previous.session, previous);
      ctx.scope.timeout(() => {
        leaving.delete(previous.session);
        finish(previous, previous.gameId, true);
      }, 0);
    }
  }
  function reset() { opening = joined = null; resumed = false; warnings?.clear(); clear(); }
  ctx.scope.add(() => { reset(); leaving.clear(); });
  ctx.native?.observe?.({
    ClientLoginRep: () => ({}), ClientLeavetableRep: () => ({}), ClientEnterpageRep: () => ({}),
    ClientSitdownRep: p => field(p, 'Result') === 1 ? { rawMode: field(p, 'RealModel') ?? field(p, 'TypeID'),
      rawGroup: field(p, 'GroupID'), viewer: field(p, 'IsViewer'), tableId: field(p, 'TableID'), party: rankParty(ctx) } : null,
    GsCFirstPhaseRole: p => read(() => ctx.game.isReplay()) ? null :
      { firstSeat: field(p, 'SeatID'), session: active?.session, party: rankParty(ctx) },
    MsgReconnectGame: () => ({}), MsgReconnectGameHand: () => ({}),
    MsgGamePlayCardNtf: p => field(p, 'IsResume') ? {} : null,
    GsCModifyUserseatNtf: p => {
      if (field(p, 'IsGameStart') !== true || field(p, 'SeatSwitch') || read(() => ctx.game.isReplay())) return null;
      const infos = field(p, 'Infos');
      return { gameId: packetId(p), resume: Boolean(field(p, 'IsResume')), party: rankParty(ctx),
        roster: infos == null ? null : Array.isArray(infos) && infos.length <= 8
          ? infos.map(row => ({ seat: row?.SeatID, userCode: code(row?.ClientID) })) : [] };
    },
    decodeGameRecordInitInfo: p => ({ gameId: packetId(p) }),
    decodeRogueAttrInfoPvPNtf: p => {
      if (read(() => ctx.game.isReplay())) return null;
      const msg = read(() => p.Protocol) ?? p;
      const roles = read(() => msg.Data.ProtoObj.roles) ?? field(msg, 'roles');
      return { tactics: read(() => expeditionTactics(roles)) ?? null, scene: scene(), session: active?.session };
    },
    MsgGameOver: p => {
      if (active?.replay || active?.finished || field(p, 'IsResume') || read(() => ctx.game.isReplay())) return null;
      if (!active) return { gameId: packetId(p) };
      return { session: active.session, gameId: packetId(p), rawMode: field(p, 'ModeType'), rawGroup: field(p, 'GoupID') };
    },
  }, (type, data) => {
    if (type === 'MsgReconnectGame' || type === 'MsgReconnectGameHand' || type === 'MsgGamePlayCardNtf' || data.resume) {
      resumed = true;
      if (active?.shanhe) active.tactics = null;
      if (opening) opening.tactics = null;
      if (active?.mode === 26 && active.party?.length !== 2) active.party = null;
      warnings?.clear();
    } else if (type === 'decodeRogueAttrInfoPvPNtf') {
      // The native event can precede the first toolbox snapshot.
      if (data.session && data.session !== active?.session) return;
      if (!active && !opening && isShanheBattle(data.scene) && data.scene === scene()) {
        opening = { owner: accountCode(ctx), scene: data.scene };
      }
      const match = active ?? opening;
      if (!match || match.owner !== accountCode(ctx) || match.finished || match.replay
        || match.scene && match.scene !== data.scene
        || active && (!active.shanhe || active.scene !== data.scene || active.scene !== scene())) return;
      if (!active && isShanheBattle(data.scene)) match.scene = data.scene;
      match.tactics = data.tactics;
    } else if (type === 'ClientSitdownRep') {
      reset();
      joined = { ...data, owner: accountCode(ctx) };
    } else if (type === 'GsCFirstPhaseRole') {
      const current = active ?? opening;
      if (!current || current.replay || current.finished || current.owner !== accountCode(ctx) || read(() => ctx.game.isReplay())) return;
      if (data.session && current.session && current.session !== data.session) return;
      if (data.party?.length === 2) current.party = data.party;
      current.firstSeat = current.firstSeat === undefined || current.firstSeat === data.firstSeat ? data.firstSeat : null;
      if (current === active && active.mode === 26) refresh?.();
    } else if (type === 'MsgGameOver') {
      if (!data.session) {
        // A short match can end before the first playable scene is mounted.
        if (opening && (!opening.gameId || !data.gameId || opening.gameId === data.gameId)) {
          warnings?.clear(); opening = null;
        }
        return;
      }
      const match = active?.session === data.session ? active : leaving.get(data.session);
      if (!match || match.owner !== accountCode(ctx)) return;
      const conflict = data.gameId && match.gameId && data.gameId !== match.gameId ||
        data.rawMode && data.rawMode !== match.rawMode || data.rawGroup && data.rawGroup !== match.rawGroup;
      finish(match, conflict ? null : data.gameId || match.gameId, false);
      if (match === active) opening = null;
    } else if (type === 'decodeGameRecordInitInfo' || type === 'GsCModifyUserseatNtf') {
      if (read(() => ctx.game.isReplay())) return;
      const owner = accountCode(ctx), current = active ?? opening;
      const newId = data.gameId && current?.gameId && data.gameId !== current.gameId;
      if (type === 'GsCModifyUserseatNtf') {
        // Duplicate notifications can race the first render and the game ID.
        // Keep this marker even after the lookup finishes or is cancelled.
        if (current?.finished && current.owner === owner && data.gameId && current.gameId === data.gameId) return;
        if (current?.started && !current.finished && current.owner === owner && !newId) {
          if (data.gameId) current.gameId = data.gameId;
          if (data.party?.length === 2) current.party = data.party;
          return;
        }
        clear();
        const earlyId = opening?.owner === owner ? opening.gameId : null;
        opening = { gameId: data.gameId || earlyId, owner, started: true, party: data.party };
        if (!newId && current?.owner === owner && !current.finished && !current.replay && current.tactics !== undefined) {
          opening.scene = current.scene;
          opening.tactics = current.tactics;
        }
        if (!resumed && !joined?.viewer && !read(() => roomController(ctx)?.isReconnected)) {
          warnings?.open(owner, data.roster);
          refresh?.();
        }
        return;
      }
      if (active?.finished || newId) {
        warnings?.clear();
        opening = null;
        clear();
      }
      if (data.gameId) {
        if (active && !active.replay && active.owner === owner) active.gameId = data.gameId;
        else if (opening?.owner === owner) opening.gameId = data.gameId;
        else opening = { gameId: data.gameId, owner };
      }
    } else reset();
  }, reset);

  function update(snapshot) {
    const current = scene(), owner = accountCode(ctx);
    if (opening && opening.owner !== owner) { opening = null; warnings?.clear(); }
    if (!snapshot?.inGame || !current || !owner || snapshot.pokerReplay || snapshot.pokerTable || ctx.scope.signal.aborted) {
      clear(); return;
    }
    const replay = Boolean(snapshot.isReplay || read(() => ctx.game.isReplay()));
    if (joined && joined.owner !== owner) joined = null;
    const shanhe = isShanheBattle(current);
    const mode = playingMode(ctx, snapshot, replay, replay ? null : joined, shanhe);
    const source = replay && !shanhe && read(() => playbackSource(ctx));
    if (!mode || (replay ? !source : !shanhe && !mode.mode)) { clear(); return; }
    if (active && active.scene === current && active.owner === owner && active.replay === replay &&
      (replay ? samePlayback(active.source, source)
        : active.rawMode === mode.rawMode && active.rawGroup === mode.rawGroup && active.tableId === mode.tableId)) return;
    clear();
    const gameId = !replay && opening?.owner === owner ? opening.gameId : null;
    const started = !replay && opening?.started;
    const match = active = { ...mode, gameId, scene: current, owner, started, session: String(++sequence), replay, source, shanhe,
      tactics: shanhe && (!opening?.scene || opening.scene === current) ? opening?.tactics : undefined };
    if (!replay && mode.mode === 26) {
      match.firstSeat = opening?.firstSeat;
      if (!resumed && !read(() => roomController(ctx)?.isReconnected)) {
        const snapshots = [joined?.party, opening?.party, rankParty(ctx)];
        match.party = snapshots.find(party => party?.length === 2) ?? snapshots.find(party => party !== undefined);
      }
    }
    opening = null;
    if (!replay) return;
    match.reading = new AbortController();
    void readPlayback(source, match.reading.signal).then(record => {
      if (active !== match || !record || scene() !== current || accountCode(ctx) !== owner || match.reading.signal.aborted) return;
      match.record = record;
      const { mode, rawMode, rawGroup, gameId } = record;
      Object.assign(match, { mode, rawMode, rawGroup, gameId });
      refresh?.();
    });
  }

  function seatPair(ui) {
    const match = active;
    if (!match || match.shanhe || match.finished || ctx.scope.signal.aborted || match.scene !== scene() || accountCode(ctx) !== match.owner ||
      match.replay && !match.record) return null;
    const replaying = read(() => ctx.game.isReplay());
    if (replaying != null && Boolean(replaying) !== match.replay) return null;
    if (match.replay) {
      if (!samePlayback(match.source, read(() => playbackSource(ctx)))) return null;
    } else {
      const mode = playingMode(ctx, { modeId: match.scene?.ModeID ?? match.scene?.modeId }, false, joined);
      if (!mode || mode.rawMode !== match.rawMode || mode.rawGroup !== match.rawGroup || mode.tableId !== match.tableId) return null;
    }
    const seats = read(() => ctx.game.getSeatUIs());
    if (!Array.isArray(seats) || seats.length > 8 || !seats.includes(ui)) return null;
    const rows = seats.map(rowFor), own = rows.find(item => item?.userCode === match.owner);
    const reporter = participant(own, rows, match), target = participant(rows[seats.indexOf(ui)], rows, match);
    if (!validPlayer(reporter, match.mode) || !validPlayer(target, match.mode)
      || reporter.userCode === target.userCode || reporter.seat === target.seat) return null;
    return { match, seats, rows, reporter, target };
  }

  function shanheTarget(withTactics = false) {
    const match = active;
    if (!match?.shanhe || match.finished || ctx.scope.signal.aborted || match.scene !== scene()
      || !isShanheBattle(match.scene) || match.scene.waitFightId || accountCode(ctx) !== match.owner
      || read(() => ctx.game.isReplay()) || read(() => ctx.game.isInGame?.()) === false) return null;
    const mode = playingMode(ctx, { modeId: match.scene.ModeID ?? match.scene.modeId ?? match.rawMode }, false, joined, true);
    if (!mode || mode.rawMode !== match.rawMode || mode.tableId !== match.tableId) return null;
    const seats = read(() => ctx.game.getSeatUIs());
    if (!Array.isArray(seats) || seats.length < 2) return null;
    // The only other human in an expedition is the actor. Boss-specific
    // artwork, general IDs and the order in which portraits load are irrelevant.
    const rows = seats.map(shanhePlayer);
    const reporter = rows.find(row => row?.userCode === match.owner);
    const others = rows.filter(row => row && row.userCode !== match.owner);
    if (!uniqueSeat(reporter, rows) || reporter.seat == null || others.length !== 1) return null;
    const target = others[0], ui = seats[rows.indexOf(target)];
    if (target.seat == null || seats.filter(item => nativeSeatId(item) === target.seat).length !== 1
      || isShanheSeatPending(match.scene, ui) || nativeSeat(ui)?.IsSelf) return null;
    // A player controlling the boss must not report the expedition owner.
    if (reporter.figure === 3 || reporter.figure === 4 || target.figure === 1) return null;
    if (match.actor && (match.actor.userCode !== target.userCode || match.actor.seat !== target.seat)) match.tactics = null;
    match.actor = target;
    const body = { scope: 'shanhe', reporter: reporter.userCode, target: target.userCode,
      ...(withTactics && actorTactics(ctx, match, target)) };
    if (!validShanheReport(body)) return null;
    const seat = nativeSeat(ui), user = read(() => seat.PlayerInfo) ?? read(() => seat.playerInfo);
    const nick = read(() => user.NickNameForLocal || user.Nickname || user.NickName);
    return { ui, body, name: typeof nick === 'string' && nick.trim() || '扮演者',
      key: [match.session, body.reporter, body.target, reporter.seat, target.seat].join(':') };
  }

  // The alert is about this table. It does not require a reason or a known
  // team relationship, and must never make an ineligible seat reportable.
  function warningTarget(ui) {
    if (!active?.started || active.replay) return null;
    const pair = seatPair(ui);
    if (!pair) return null;
    const { match, reporter, target } = pair;
    return { mode: match.mode, session: match.session, reporter, target };
  }

  function target(ui) {
    const pair = seatPair(ui);
    if (!pair) return null;
    const { match, seats, rows, reporter, target } = pair;
    const { mode, rawMode, rawGroup, gameId, session, replay } = match;
    const report = { mode, rawMode, rawGroup, gameId, reporter, target };
    if (mode === 26) {
      report.rankRelation = replay ? rankedReportRelation(match.record.rank, reporter.seat, target.seat)
        : liveRankRelation(ctx, match, seats, rows, reporter, target);
    }
    const reasons = reportReasons(mode, reporter.figure, target.figure, report.rankRelation);
    if (!reasons.length || !validReport({ ...report, reasons: [reasons[0]] })) return null;
    return { ...report, session, replay, reasons, replayBytes: match.record?.replayBytes ?? null };
  }
  return { update, target, warningTarget, shanheTarget, clear,
    get shanhe() { return active?.shanhe; }, get rawMode() { return active?.rawMode; } };
}
