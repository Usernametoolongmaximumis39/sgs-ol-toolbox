import {
  SHANHE_MAP_SCENES as mapScenes,
  SHANHE_BATTLE_SCENE as battleScene,
} from '../../shared/shanhe-scenes.js';
import { shanheManager } from '../../shared/shanhe-manager.js';

// Separate PVE battle results from the native RogueLikePveManager run summary.
// No map data, skill sets, identifiers or native objects leave this observer.
const read = (fn) => {
  try {
    return fn();
  } catch {
    return undefined;
  }
};
const flag = (v) => v === true || v === 1 || v === '1';
const sceneType = (s) => s?.SceneName || s?.sceneName || s?.name || '';
const validSeat = (s) => Number.isInteger(s) && s >= 0 && s < 255;
const field = (p, k) =>
  p?.[k] ??
  p?.Protocol?.[k] ??
  p?.ProtoObj?.[k] ??
  p?.protoObj?.[k] ??
  p?.data?.protoObj?.[k] ??
  p?.data?.ProtoObj?.[k] ??
  p?.Protocol?.Data?.ProtoObj?.[k];
export const emptyHill = () => ({ seen: 0, w: 0, l: 0, d: 0, clear: 0, fail: 0, scored: 0, points: 0 });
export function countHill(h, item) {
  if (item.kind === 'seen') {
    if (h.seen) return false;
    h.seen = 1;
    return true;
  }
  if (['w', 'l', 'd'].includes(item.kind)) {
    if (h.w + h.l + h.d >= 1200) return false;
    h.seen = 1;
    h[item.kind]++;
    return true;
  }
  if (['clear', 'fail'].includes(item.kind)) {
    if (h.clear + h.fail >= 240) return false;
    h.seen = 1;
    h[item.kind]++;
    if (Number.isInteger(item.score) && item.score >= 0 && item.score <= 10000000) {
      h.scored++;
      h.points += item.score;
    }
    return true;
  }
  return false;
}
export function watchHill(ctx, valid, send, clock = Date.now, marker) {
  const getScene = () => read(() => ctx.game.getScene());
  const self = () => String(read(() => ctx.native.account()?.id) || '');
  const account = self(),
    caller = {};
  let previousDay = '',
    fight = null,
    bound = null,
    release = null,
    observed = null,
    closed = false;
  const already = new Set();
  const ok = () => !closed && valid() && account && self() === account;
  function watching(s) {
    return (
      !s ||
      s.destroyed ||
      flag(s.IsViewer) ||
      flag(read(() => ctx.game.isReplay(s))) ||
      flag(read(() => ctx.game.getClass('GameContext').IsViewerOrReplay())) ||
      flag(read(() => ctx.game.getSnapshot().isReplay))
    );
  }
  function readRun(m) {
    const data = read(() => m.AllDatas ?? m.allDatas);
    const season = data?.seasonData;
    if (
      !season ||
      !Number.isSafeInteger(season.seasonId) ||
      season.seasonId <= 0 ||
      !(data?.gameData?.myGeneral?.uGeneralId > 0)
    )
      return null;
    const id = season.uniqueLogId || season.lastEnterTime;
    if (!id || !['number', 'string'].includes(typeof id)) return null;
    return {
      key: [season.seasonId, season.roundId, season.difficulty, String(id)].join('/'),
      season: season.seasonId,
    };
  }
  const refresh = () => {
    if (ok() && bound) {
      const run = read(() => readRun(bound));
      if (run) observed = run;
    }
  };
  function finish() {
    if (!ok() || !bound || !observed || already.has(observed.key)) return;
    const s = getScene(),
      name = sceneType(s);
    if (!s || watching(s) || (!mapScenes.has(name) && name !== battleScene)) return;
    const end = read(() => bound.GameOverData);
    if (!end || end.seasonId !== observed.season || typeof end.bWin !== 'boolean') return;
    const latest = read(() => readRun(bound));
    if (latest && latest.key !== observed.key) return;
    already.add(observed.key);
    if (already.size > 180) already.delete(already.values().next().value);
    send({ kind: end.bWin ? 'clear' : 'fail', score: end.score }, clock());
  }
  function connect(m) {
    if (bound === m) return;
    release?.();
    release = null;
    bound = m;
    observed = null;
    if (typeof m?.on !== 'function' || typeof m?.off !== 'function') return;
    const events = [
      ['CLIENT_ROGUE_ALL_DATA_REP', refresh],
      ['CLIENT_ROGUE_GAMEOVER_REP', finish],
    ];
    release = () => events.forEach(([type, fn]) => read(() => m.off(type, caller, fn)));
    for (const [type, fn] of events) read(() => m.on(type, caller, fn));
    refresh();
  }
  function probe() {
    if (!ok()) return;
    const s = getScene(),
      name = sceneType(s),
      battle = name === battleScene;
    if (watching(s) || (!battle && !mapScenes.has(name))) {
      connect(null);
      fight = null;
      return;
    }
    const day = Math.floor((clock() + 28800000) / 86400000);
    if (previousDay !== day) {
      previousDay = day;
      send({ kind: 'seen' }, clock());
    }
    if (!battle) fight = null;
    const m =
      read(() => shanheManager(ctx.game)) ||
      read(() =>
        ctx.native.manager(
          'RogueLikePveManager',
          'decodeRogueLikeDataSync',
          (v) => typeof v.RogueLikeDataReq === 'function' && ('AllDatas' in v || 'allDatas' in v)
        )
      );
    connect(m || null);
    refresh();
  }
  function opened(p) {
    const s = getScene();
    if (
      !ok() ||
      sceneType(s) !== battleScene ||
      watching(s) ||
      flag(field(p, 'IsResume')) ||
      flag(field(p, 'isSend'))
    )
      return null;
    if (!bound) probe();
    return { at: clock() };
  }
  const project = {
    MsgGamePlayCardNtf: opened,
    MsgGameTurnNtf: opened,
    ClientLeavetableRep: () => ({}),
    ClientLoginRep: () => ({}),
    MsgReconnectGame: () => ({}),
    MsgGameOver(p) {
      if (!ok()) return null;
      const s = getScene(),
        reject = { invalid: true };
      if (
        sceneType(s) !== battleScene ||
        watching(s) ||
        flag(field(p, 'IsResume')) ||
        flag(field(p, 'isSend')) ||
        field(p, 'IsPveRoguelike') === false
      )
        return reject;
      const rows = field(p, 'Players') ?? field(p, 'players');
      if (!Array.isArray(rows) || rows.length > 32) return reject;
      const seat =
        read(() => ctx.game.getClass('GameContext').GetSeatByUserId(Number(account)).Index) ??
        read(() => ctx.game.getSnapshot().selfSeatId);
      const mine = rows.filter(
        (v) =>
          v &&
          ((v.userId != null && String(v.userId) === account) ||
            (v.userId == null && validSeat(seat) && seat === v.SeatID))
      );
      if (mine.length !== 1 || flag(mine[0].IsEscape) || (validSeat(seat) && mine[0].SeatID !== seat))
        return reject;
      const code = mine[0].Result;
      if (![0, 1, 255].includes(code)) return reject;
      return {
        at: clock(),
        recordId: marker?.(),
        seat: mine[0].SeatID,
        outcome: code,
        kind: code === 0 ? 'w' : code === 1 ? 'l' : 'd',
      };
    },
  };
  const clear = () => {
    fight = null;
    observed = null;
  };
  const accept = (name, data, who) => {
    if (!ok() || (who?.id && String(who.id) !== account)) {
      clear();
      return;
    }
    if (name === 'MsgGameOver') {
      const before = fight;
      fight = null;
      if (!data.invalid && before && data.at >= before.at && data.at - before.at < 4 * 3600000)
        send({ kind: data.kind }, data.at, data);
    } else if (name === 'MsgGamePlayCardNtf' || name === 'MsgGameTurnNtf') {
      if (!fight) fight = data;
    } else clear();
  };
  const stop = ctx.native.observe(project, accept, clear);
  return {
    probe,
    dispose() {
      closed = true;
      stop?.();
      connect(null);
      clear();
      already.clear();
    },
  };
}
