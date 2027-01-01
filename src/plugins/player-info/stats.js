import { nativeSeat } from '../../core/seat.js';
import { read } from '../../shared/info-runtime.js';
import { playerId, roomController, roomMode } from './identity.js';
import { statsMode, hundredRate, ddzScore, ddzRoleRates, currentStreak, rankSummary } from './stats-model.js';
import { createStatsView } from './stats-view.js';
import { blacklistedCode } from './report-blacklist.js';

const MODE_LABEL = { rank: '排位', ddz: '斗地主', single: '单骑' };

export function createPlayerStats(ctx, lamps = null, refresh, reports) {
  const view = createStatsView(ctx, refresh);
  let generation = 0, identity = '', requests = new Map(), ranks = new Map(), records = new Map(), proxy = null, release = () => {}, nextSend = 0;
  let config = null, configLoading = false, configRetryAt = 0, requestQueued = false;
  const getManager = () => ctx.native.manager('UserInfoManger', 'ClientGameRecordInfoRep', m => typeof m.SendClientGameRecordInfoReq === 'function');
  function clear() { generation++; requests.clear(); ranks.clear(); records.clear(); view.clear(); identity = ''; release(); proxy = null; requestQueued = false; }
  ctx.scope.add(clear);
  function bind() {
    const p = read(() => ctx.game.getServerProxy()); if (p === proxy) return;
    release(); proxy = p;
    if (!p?.on || !p?.off) { release = () => {}; return; }
    const owner = {}, accept = packet => {
      const body = read(() => packet.Protocol);
      const name = read(() => body.nickName);
      const record = read(() => body.oriData.curCycData.curRecord);
      if (body?.result !== 0 || body.ranktype != null && body.ranktype !== 7 || !record || !requests.has('rank:' + name)) return;
      // Copy only fields needed for current season. Never retain the whole account response.
      const value = { curCycData: { roundId: read(() => body.oriData.curCycData.roundId), curRecord: {
        winCnt: record.winCnt, loseCnt: record.loseCnt,
        maxLevel: { level: read(() => record.maxLevel.level), star: read(() => record.maxLevel.star) },
      } } };
      const token = generation;
      ctx.scope.timeout(() => { if (generation === token && !ctx.scope.signal.aborted) { ranks.set(name, value); refresh?.(); } }, 0);
    };
    p.on('ClientTTRankInfoRep', owner, accept);
    const acceptRecords = packet => {
      const body = read(() => packet.Protocol), uuid = read(() => body.Uuid), tab = read(() => body.Tab), recordId = read(() => body.RecordId);
      const key = tab > 0 ? `rate:${uuid}:${tab}` : `streak:${uuid}:${recordId}`;
      const rows = read(() => body.RecordItems);
      if (!requests.has(key) || !Array.isArray(rows) || rows.length > 100) return;
      const value = rows.map(r => ({ GameOverTime: read(() => r.GameOverTime), GameResult: read(() => r.GameResult) }));
      const token = generation;
      ctx.scope.timeout(() => { if (generation === token && !ctx.scope.signal.aborted) { records.set(key, value); refresh?.(); } }, 0);
    };
    p.on('ClientGameRecordInfoRep', owner, acceptRecords);
    release = ctx.scope.add(() => { p.off('ClientTTRankInfoRep', owner, accept); p.off('ClientGameRecordInfoRep', owner, acceptRecords); });
  }
  function request(key, action) {
    if (requests.has(key)) return;
    const delay = nextSend - Date.now();
    if (delay > 0) {
      if (refresh && !requestQueued) {
        requestQueued = true;
        const token = generation;
        ctx.scope.timeout(() => {
          if (token !== generation) return;
          requestQueued = false; refresh();
        }, delay);
      }
      return;
    }
    requests.set(key, true); nextSend = Date.now() + 400;
    try { action(); } catch (e) { requests.set(key, String(e?.message || e)); }
  }
  return { clear, update(snapshot, session) {
    if (ctx.scope.signal.aborted) return;
    const scene = read(() => ctx.game.getScene());
    const replay = snapshot.isReplay || read(() => ctx.game.isReplay?.(scene));
    const raw = replay
      ? reports?.rawMode ?? snapshot.modeId ?? read(() => ctx.game.getClass('CreateTableWindow').prototype.curModeVo.ModeID)
      : snapshot.modeId ?? reports?.rawMode ?? roomMode(read(() => roomController(ctx).TableId));
    const mode = statsMode(raw);
    const who = playerId(replay ? read(() => ctx.native.account().id) : read(() => ctx.game.getSelf()?.ClientId));
    const key = `${replay ? 'replay' : 'live'}:${who || ''}:${session ?? ''}:${raw ?? ''}`;
    if (!snapshot.inGame || !mode || !who && !replay) { if (identity) clear(); return; }
    if (identity !== key || view.scene !== scene) { clear(); identity = key; view.scene = scene; }
    if (!replay) {
      bind();
      config ||= read(() => ctx.game.getConfigData('mod_new_ttrank_config'));
    }
    if (!replay && mode.kind === 'rank' && !config && !configLoading && Date.now() >= configRetryAt && typeof ctx.game.loadConfigData === 'function') {
      configLoading = true;
      void Promise.resolve().then(() => ctx.game.loadConfigData('mod_new_ttrank_config')).then(value => {
        if (!ctx.scope.signal.aborted && value) { config = value; refresh?.(); }
      }, () => {}).finally(() => { configLoading = false; configRetryAt = Date.now() + 15000; });
    }
    const mgr = replay ? null : getManager(), User = read(() => ctx.game.getSelf()?.constructor);
    const reserveLamps = !replay && mode.kind === 'ddz' && lamps?.mayShow();
    const seats = (read(() => ctx.game.getSeatUIs()) || []).slice(0, 8), rows = [];
    const players = seats.map(ui => {
      const seat = nativeSeat(ui), user = read(() => seat.PlayerInfo) ?? read(() => seat.playerInfo);
      return { ui, seat, user, id: playerId(read(() => user.ClientId) ?? read(() => user.clientId)) };
    }).filter(({ seat, user }) => user && seat?.IsFull !== false);
    for (const { ui, seat, user, id } of players) {
      // During replay IsSelf follows the camera. Only the logged-in account
      // identifies the reporter. Keep unresolved seats as distinct read-only cards.
      if (who && id === who || !replay && (!id || seat.IsSelf === true || user.IsSelf === true)) continue;
      const unique = id && players.filter(player => player.id === id).length === 1;
      const robot = id > 4000000000 || user.IsRobot === true || user.IsAnthropomorphicRobot === true;
      const nick = read(() => user.Nickname) ?? read(() => user.NickNameForLocal) ?? read(() => user.NickName);
      const local = read(() => user.NickNameForLocal) ?? nick;
      const name = typeof local === 'string' && local.trim() ? local.trim() : '昵称未知';
      const report = unique && !robot && who ? read(() => reports?.forSeat({ snapshot, ui, seat, user, name })) : null;
      const warning = unique && !robot && who && !replay ? read(() => reports?.warningFor?.(ui)) : null;
      const blocked = unique && !robot && who ? blacklistedCode(ctx, ui, id) : null;
      const card = { ui, id: unique ? String(id) : ui, name, robot, report, warning, blocked };
      if (replay) {
        const level = read(() => user.UserLevel);
        rows.push({ ...card, second: `${MODE_LABEL[mode.kind]} · 对局录像`,
          third: !unique ? '用户码未确认' : Number.isInteger(level) && level > 0 ? `等级 ${level}` : '等级未知' });
        continue;
      }
      const uuid = read(() => user.Uuid);
      if (!robot && uuid > 0 && mgr) {
        if (typeof mgr.SendClientGameRecordInfoReqByTab === 'function')
          request(`rate:${uuid}:${mode.tab}`, () => mgr.SendClientGameRecordInfoReqByTab(uuid, mode.tab, false, 100));
        if (typeof mgr.SendClientGameRecordInfoReq === 'function')
          request(`streak:${uuid}:${mode.record}`, () => mgr.SendClientGameRecordInfoReq(uuid, mode.record, null, 100));
        if (mode.kind === 'rank' && nick && typeof User?.SendUserTTDateReq === 'function')
          request('rank:' + nick, () => User.SendUserTTDateReq(nick));
      }
      const hundred = read(() => mgr.GetWinRateInfoByUuId(uuid, mode.tab));
      const recent = read(() => mgr.GetWinRateInfoById(uuid, mode.record));
      const rank = rankSummary(ranks.get(nick), config);
      const recentRows = records.get(`streak:${uuid}:${mode.record}`) ?? read(() => recent.RecordItems);
      const hundredRows = records.get(`rate:${uuid}:${mode.tab}`) ?? read(() => hundred.RecordItems);
      const streak = currentStreak(recentRows, { nativeOrder: true })
        ?? currentStreak(hundredRows, { nativeOrder: true });
      const rate = mode.kind === 'rank' ? rank?.rate : hundredRate(hundred);
      let second = `胜率 ${rate ?? '未知'}`;
      if (mode.kind === 'rank') second += ` · ${rank?.name ?? '段位未知'} ${rank?.stars == null ? '星数未知' : rank.stars + '星'}`;
      if (mode.kind === 'ddz' && !robot) second += ` · 斗地主分数 ${ddzScore(user) ?? '未知'}`;
      const failed = [...requests].some(([k, v]) => typeof v === 'string' && (k.includes(String(uuid)) || k === 'rank:' + nick));
      rows.push({ ...card, lamps: mode.kind === 'ddz' && !robot ? lamps?.rows(user, seat.Figure) : null,
        roles: mode.kind === 'ddz' ? ddzRoleRates(robot ? null : hundred) : null, second: robot ? '胜率 未知' : second,
        reserveLamps: reserveLamps && !robot,
        third: robot ? '暂无战绩' : streak ? `${streak.lowerBound ? '至少' : ''}${streak.count}${streak.win ? '连胜' : '连败'}` : failed ? '战绩读取失败' : '近期战绩未读取',
        streakState: streak ? streak.win ? 'win' : 'loss' : 'unknown' });
    }
    view.update(rows, seats, mode.kind);
  } };
}
