import { read } from '../../shared/safe-read.js';

// Existing game models only. Never create a window, switch tabs or request a ranking.
function manager(ctx, name, events, accepts) {
  for (const event of events) {
    const found = read(() => ctx.native.manager(name, event, accepts));
    if (found && !found.destroyed && accepts(found)) return found;
  }
}
const count = n => Number.isSafeInteger(n) && n >= 0;
const month = ms => new Date(ms + 8 * 3600000).toISOString().slice(0, 7);

function military(ctx) {
  const activity = read(() => ctx.game.getActivityManager()) ??
    manager(ctx, 'ActivityManager', ['ClientJDInfoNtf', 26104], m => 'JDPointLevel' in m);
  // The reward page uses the capped current-season point level. JDLevel is the paid tier.
  const n = activity?.JDPointLevel;
  if (!activity?.destroyed && count(n) && n > 0) {
    return { value: String(n), source: '军典等级奖励', period: month(Date.now()) };
  }
}

function ranked(ctx) {
  const m = manager(ctx, 'TianTiManager',
    ['ClientTTLevelAwardRep', 'ClientTTSeasonAwardRep', 23041, 23043, 23034],
    v => v.NewTTrankData?.ttrankType === 7);
  const cycle = m?.NewParWeiOriData?.curCycData, current = cycle?.curRecord?.curLevel;
  if (!(cycle?.roundId > 0 && current?.level > 0 && count(current.star))) return;
  const season = m.CurSessionVoById;
  if (Number(season?.CycID) !== cycle.roundId || !(season.ShowCycID > 0)) return;
  const year = /^(\d{4})\d{4}T\d{6}$/.exec(season.EndTime)?.[1];
  const name = m.CurRankTypeVo.GetRankInfo(current.level, current.star)?.RankName;
  if (year && typeof name === 'string' && /^[\p{Script=Han}A-Za-z0-9Ⅰ-Ⅻ ·]{1,24}$/u.test(name)) {
    return { value: name, source: '欢乐 2V2 当前段位', period: year + '-S' + Number(season.ShowCycID) };
  }
}

function guild(ctx, nickname) {
  const scene = read(() => ctx.game.getScene());
  const view = scene?.guildWarInfoView;
  const shown = view && !view.destroyed && view.visible !== false && !scene.destroyed && scene.visible !== false;
  const m = shown ? scene.gmManager : manager(ctx, 'GuildMatchManager',
    ['ClientGuildWarUserRankRep', 22818, 22816], v => 'WinNum' in v && 'UserRankDatas' in v);
  const n = m?.WinNum;
  if (!count(n) || m.destroyed || m.HasSigned === false) return;
  // The model starts at zero before the server's activity data arrives.
  const text = shown && view.selfWinNumTxt?.text;
  const displayed = text && /^(?:胜场[：:]?(\d+)|(\d+)胜)$/.exec(String(text).replace(/\s/g, ''));
  const row = Array.isArray(m.UserRankDatas) && m.UserRankDatas.find(r => r?.userName === nickname);
  if (displayed && Number(displayed[1] ?? displayed[2]) !== n || row && row.winNum !== n) return;
  if (!n && !row) return;
  if (!shown && (!row || !(m.MatchStartTime * 1000 <= Date.now() && m.MatchEndTime * 1000 >= Date.now()))) return;
  return { value: String(n), source: '公会战个人胜场' };
}

function beans(ctx, nickname) {
  const stage = read(() => (ctx.window.Laya ?? ctx.window.laya).stage);
  const layer = stage?.getChildByName?.('WindowLayer') ?? stage?._children?.find(n => n.layerOrder === 4);
  const win = layer?.getChildByName?.('RankWindow') ?? layer?._children?.find(n => n.name === 'RankWindow');
  const open = win && !win.destroyed && !win.isClosing && win.visible !== false;
  // Ordinary DDZ monthly server / city boards. 41 is weekly. Skill DDZ and balance are unrelated.
  if (open && !(win.selectType === 40 && [40, 42].includes(win.serverType))) return;
  const m = open && win.rlManager || manager(ctx, 'RankListManager',
    ['ClientUserRankingInfoRep', 45511], v => typeof v.GetSelfDataByType === 'function');
  const item = open && win.selfRankItem;
  const visible = item && item.visible !== false && item.isSelf && item.serverType === win.serverType && item.rankVal;
  const record = read(() => m.GetSelfDataByType(open ? win.serverType : 40)) || visible;
  if (!record || record.nickname !== nickname || !count(record.rank_data)) return;
  if (visible && (visible.nickname !== nickname || visible.rank_data !== record.rank_data)) return;
  const time = record.last_update_time * 1000, now = Date.now();
  if (!visible && !(time <= now + 60000 && now - time <= 60000)) return;
  if (time && month(time) !== month(now)) return;
  return { value: String(record.rank_data), source: '斗地主本人月榜', period: month(now) };
}

export function readActivityStats(ctx, kind) {
  const account = read(() => ctx.native.account());
  if (!/^[1-9]\d{0,18}$/.test(account?.id) || read(() => ctx.game.isReplay()) ||
      read(() => ctx.game.getClass('GameContext').IsViewerOrReplay())) return {};
  if (kind === 'level') return { gameId: String(account.id), ...read(() => military(ctx)) };
  const gameName = account.nickname;
  if (!gameName || !['name', 'rank', 'beans', 'wins'].includes(kind)) return {};
  const get = { rank: ranked, beans, wins: guild }[kind];
  return { gameName, ...(get && read(() => get(ctx, gameName))) };
}
