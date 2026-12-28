import { ResourceScope } from '../resources.js';
import { findNativeListenerOwner } from '../../shared/native-manager.js';
import { isNativeNodeMounted } from '../../shared/native-tree.js';
import { shanheManager } from '../../shared/shanhe-manager.js';
import { isShanheBattle, SHANHE_MAP_SCENES } from '../../shared/shanhe-scenes.js';
import { flag, seat } from './recorder-events.js';

const offered = 'CLIENT_ROGUE_EVENT_SELECT_NTF';
const selected = 'CLIENT_ROGUE_EVENT_SELECT_REP';
const maxRows = 16;
const id = (n) => Number.isInteger(n) && n > 0 && n <= 2147483647;
const list = (a, max) => Array.isArray(a) && a.length > 0 && a.length <= max;
const off = (v) => v === false || v === 0 || v === '0';
const hidden = (v) =>
  !v ||
  flag(v.isHide) ||
  flag(v.IsHide) ||
  flag(v.IsHidden) ||
  flag(v.isHidden) ||
  off(v.visible) ||
  off(v.IsVisible) ||
  off(v.IsShow);
const invalid = (p) => hidden(p) || flag(p.IsViewer) || flag(p.IsReplay) || flag(p.IsResume) || flag(p.isSend);

function runKey(m) {
  const data = m.AllDatas ?? m.allDatas;
  const season = data?.seasonData;
  const log = season?.uniqueLogId;
  if (
    !id(season?.seasonId) ||
    (m.SeasonVo?.seasonId != null && m.SeasonVo.seasonId !== season.seasonId) ||
    !(id(season.roundId) || season.roundId === 0) ||
    !id(season.difficulty) ||
    !((Number.isSafeInteger(log) && log > 0) || (typeof log === 'string' && /^[1-9]\d{0,31}$/.test(log)))
  )
    return;
  // Used only to invalidate the in-memory queue. Never included in an event.
  return [season.seasonId, season.roundId, season.difficulty, log].join('/');
}

function ids(rows) {
  if (!list(rows, 37)) return;
  const result = [];
  for (const row of rows) {
    if (hidden(row) || !id(row.id) || result.includes(row.id)) return;
    result.push(row.id);
  }
  return result;
}

function offer(p, at) {
  if (
    invalid(p) ||
    flag(p.isSelect) ||
    !id(p.eventId) ||
    !id(p.eventType) ||
    [2, 4].includes(p.eventType) ||
    p.loseData?.length ||
    !list(p.data, 37)
  )
    return;
  // RogueAwardSelectWindow groups choices under type 6. Other rows in
  // a mixed award are guaranteed grants, not alternatives.
  const groups = [];
  for (const row of p.data) {
    if (row?.type !== 6) continue;
    if (hidden(row) || groups.length >= maxRows) return;
    const values = ids(row.subData);
    if (!values) return;
    groups.push(values);
  }
  const camp = !groups.length;
  if (camp) {
    const values = ids(p.data);
    if (!values) return;
    groups.push(values);
  }
  return { eventId: p.eventId, type: p.eventType, groups, camp, at };
}

// A flat notification can also be an unrelated event. Verify its exact
// candidate list against the mounted camp window, without opening a window
// or retaining a reference to the controls or the source notification.
function campMatches(ctx, pending) {
  const stage = ctx.window?.Laya?.stage;
  const wm = findNativeListenerOwner(
    ctx.game.getDispatcher?.(),
    ['OPEN_WINDOW', 'HIDE_WINDOW'],
    (owner) => !!owner?.WindowInstanceDict
  );
  const dict = wm?.WindowInstanceDict;
  const name = 'RogueCampSelectWindow';
  const w = dict?.getStringKey?.(name) ?? dict?.get?.(name) ?? dict?._maps?.[name];
  if (!stage || !isNativeNodeMounted(w, stage, 48, true) || w.loading || w.closeing || w.isClosing) return false;
  const p = w.msg;
  if (invalid(p) || p.eventId !== pending.eventId || (p.eventType != null && p.eventType !== pending.type))
    return false;
  const values = ids(p.data);
  return values?.length === pending.groups[0].length && values.every((v, i) => v === pending.groups[0][i]);
}

function confirmed(p, pending) {
  // UI selections (including confimSelectItems and sureBtnClick) are tentative.
  // Only a successful matching reply carrying the actual selections counts.
  if (
    invalid(p) ||
    p.result !== 0 ||
    p.eventId !== pending.eventId ||
    p.eventType !== pending.type ||
    !list(p.selectData, maxRows) ||
    (pending.camp && (!pending.mounted || p.selectData.length !== 1))
  )
    return;
  const chosen = ids(p.selectData);
  if (!chosen) return;
  const rows = [];
  for (const value of chosen) {
    const matches = pending.groups.filter((group) => group.includes(value));
    if (matches.length !== 1) return;
    rows.push([value, ...matches[0]]);
  }
  return rows;
}

function source(ctx) {
  const game = ctx.game,
    scene = game.getScene();
  const proxy = game.getServerProxy?.();
  if (proxy?.ConnectedSucess1 === false) return;
  const manager = shanheManager(game);
  const map = SHANHE_MAP_SCENES.has(scene?.SceneName || scene?.sceneName || scene?.name);
  const active = map || isShanheBattle(scene);
  const local = active && (scene.PveMgr ?? scene.pveMgr ?? scene.rlManager);
  const m = manager ?? local;
  if (!m || (local && m !== local) || m.destroyed || typeof m.on !== 'function' || typeof m.off !== 'function')
    return;
  // Bind the manager already available in the lobby, before a synchronous
  // first camp/award notification. Do not inspect run data outside PVE.
  if (!active) return { m };
  const state = ctx.window?.GameContext ?? game.getClass?.('GameContext');
  const mode = scene.ModeID ?? scene.modeId;
  if (
    scene.destroyed ||
    (mode && mode !== 151) ||
    flag(scene.IsViewer) ||
    flag(scene.IsReplay) ||
    flag(scene.isReplay) ||
    flag(game.isReplay?.(scene)) ||
    flag(state?.IsViewerOrReplay?.()) ||
    flag(state?.IsViewer) ||
    flag(state?.IsReplay) ||
    scene.isReconnecting ||
    scene.IsPvpRoguelike ||
    scene.rogueLevelChallengeInfo ||
    state?.IsPvpRoguelike ||
    state?.rogueLevelChallengeInfo ||
    m.InGrabEvent
  )
    return;
  return { m, map, proxy, connection: proxy?.ConnId, key: runKey(m) };
}

export function createRewards(ctx, valid, clock = Date.now) {
  const scope = new ResourceScope();
  let bound, binding, previous, pending;
  const queue = [],
    seen = new Set();
  function clear() {
    previous = pending = null;
    queue.length = 0;
    seen.clear();
  }
  function bind(m) {
    if (bound === m) return;
    binding?.dispose();
    clear();
    bound = m;
    if (!m) return;
    const caller = new ResourceScope();
    binding = caller;
    for (const type of [
      offered,
      selected,
      'CLIENT_ROGUE_ALL_DATA_REP',
      'CLIENT_ROGUE_GAMEOVER_REP',
      'CLIENT_ROGUE_SEASON_OVER',
      'CLIENT_ROGUE_SEASON_REP',
    ]) {
      const listener = (p) => {
        if (caller.closed || bound !== m) return;
        if (type === offered || type === selected || type === 'CLIENT_ROGUE_ALL_DATA_REP') probe(type, p);
        else clear();
      };
      caller.add(() => m.off(type, caller, listener));
      m.on(type, caller, listener);
    }
  }
  function probe(type, p) {
    try {
      if (scope.closed) return;
      if (!valid()) {
        dispose();
        return;
      }
      const now = clock();
      const src = source(ctx);
      const oldManager = bound;
      bind(src?.m);
      if (!src?.key || !Number.isSafeInteger(now)) return clear();
      if (
        previous &&
        (previous.key !== src.key ||
          previous.proxy !== src.proxy ||
          previous.connection !== src.connection ||
          now < previous.at)
      )
        clear();
      previous = { key: src.key, proxy: src.proxy, connection: src.connection, at: now };
      while (queue.length && now - queue[0].at > 15 * 60000) queue.shift();
      if (!src.map) {
        pending = null;
        return true;
      }
      if (src.m !== oldManager) return;
      if (type === offered) pending = offer(p, now);
      if (!pending) return;
      if (now - pending.at > 120000) {
        pending = null;
        return;
      }
      if (pending.camp && !pending.mounted) pending.mounted = campMatches(ctx, pending);
      if (type !== selected) return;
      const active = pending;
      pending = null;
      const rows = confirmed(p, active);
      if (!rows || queue.length + rows.length > maxRows) return;
      const key = JSON.stringify([active.type, active.eventId, active.groups]);
      if (seen.has(key) || seen.size >= 256) return;
      seen.add(key);
      for (const row of rows) queue.push({ at: now, row });
    } catch {
      // Optional observations must never disrupt the game or its settlement.
      bind(undefined);
      clear();
    }
  }
  function take(me) {
    const ok = probe();
    pending = null;
    const saved = queue.splice(0);
    return ok === true && seat(me) ? saved.map(({ row }) => [18, me, ...row]) : [];
  }
  scope.add(() => {
    bind(undefined);
    clear();
  });
  const dispose = ctx.scope.add(() => scope.dispose());
  probe();
  if (!scope.closed) {
    try {
      scope.add(ctx.game.onSceneChange?.(() => probe()));
    } catch {
      // A client without scene subscriptions can still be polled.
    }
    scope.interval(() => probe(), 400);
  }
  return { take, clear, dispose };
}
