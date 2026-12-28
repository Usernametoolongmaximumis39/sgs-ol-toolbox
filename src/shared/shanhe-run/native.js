import { combatPlan, describePrompt } from './combat.js';
import { findNativeListenerOwner } from '../native-manager.js';
import { isNativeNodeMounted } from '../native-tree.js';
import { cachedNativeWindow } from '../window-cache.js';
import { shanheManager } from '../shanhe-manager.js';
import { SHANHE_MAP_SCENES, SHANHE_BATTLE_SCENE, isShanheBattlePending } from '../shanhe-scenes.js';
import { action, describeMap, mapNode, stop, targetDifficulty, usable, wait } from './choices.js';
import { payment } from './payment.js';
import { confirmPlan, describeRewards, settlements, supported, windowPlan } from './windows.js';

const lobbies = new Set(['HallScene', 'ModeScene', 'ActivityModeScene']);
const BIG = 'RogueLikeBigMapScene';
const validId = id => /^[1-9]\d*$/.test(String(id));
const mounted = (node, stage) => isNativeNodeMounted(node, stage, 48);

// Read only already-created windows. Calling GetWindow can create a window.
function topWindow(dispatcher, stage) {
  const wm = findNativeListenerOwner(dispatcher, ['OPEN_WINDOW', 'HIDE_WINDOW'],
    x => !!x?.WindowInstanceDict || typeof x?.GetWindowData === 'function');
  if (!wm) return { error: '尚未识别窗口管理器' };
  const dict = wm.WindowInstanceDict, windows = new Map();
  const add = (name, node) => {
    if (node && mounted(node, stage)) windows.set(node, name);
  };
  if (dict instanceof Map) {
    for (const [name, node] of dict) add(name, node);
  } else if (dict?._maps) {
    for (const name of Object.keys(dict._maps)) add(name, dict._maps[name]);
  } else {
    for (const name of supported) add(name, cachedNativeWindow(dispatcher, name) ?? wm.GetWindowData?.(name));
    if (!('LastWindow' in wm) && !('CurrentGameWindow' in wm)) return { error: '无法核对顶层弹窗' };
  }
  const last = wm.LastWindow || wm.CurrentGameWindow;
  if (mounted(last, stage) && !windows.has(last)) add(last.name || '未知弹窗', last);
  const entries = [...windows].map(([win, name]) => ({ name, win }));
  const unknown = entries.find(item => !supported.includes(item.name));
  if (unknown) return unknown;
  const change = entries.find(item => item.name === 'RogueComChangeWindow');
  if (change) return change;
  if (entries.length < 2) return entries[0];
  const top = entries.find(item => item.win === last);
  if (top && (settlements.has(top.name) || /Diffculty|Desperate/.test(top.name))) return top;
  // A new skill popup and the preceding card / judgement window may both
  // still be mounted during the transition. Never act on the covered one.
  const multi = entries.find(item=>item.name==='MultipleChoiceWindow');
  if (multi && entries.every(item=>['MultipleChoiceWindow','SelectCardWindow','WuGuFengDengWindow','JudgeSkillWindow'].includes(item.name))) {
    const front = top === multi && (!wm.CurrentGameWindow || wm.CurrentGameWindow === multi.win);
    return {...multi, overlap:!front};
  }
  return { error: '存在重叠窗口，请手动处理' };
}

function startMap(scene, manager, s) {
  const m = manager;
  if (scene.isOpen === false && scene.seasonVo) return stop('山河图当前未开放');
  if (scene.mouseEnabled === false || m.IsShowChapterAnim || m.IsInAniTime || !usable(scene.startBtn) ||
      !m.SeasonVo?.seasonId || scene.seasonId && Number(scene.seasonId) !== Number(m.SeasonVo.seasonId))
    return wait('等待山河图大地图准备完成');
  if (s.runDone && (m.GameOverData || m.UserGameData?.myGeneral?.uGeneralId)) return wait('等待上一轮进度清除');
  if (payment(scene.startBtn)) return stop('开始挑战涉及消耗，请手动处理');
  if (s.runDone && !s.advanced) { s.runNo++; s.advanced = true; }
  const key = [s.runNo, m.SeasonVo.seasonId];
  const continuing = !!m.UserGameData?.myGeneral?.uGeneralId;
  if (!continuing) {
    if (s.startedRun && s.leftStart && !s.runDone) return wait('等待征程进度同步，已阻止重复开局');
    const id = targetDifficulty(m, s.config);
    if (!id) return stop('选定难度未解锁或无法核实');
    const current = m.NowDiffType === 1 ? m.NowDesperateDiffId : m.NowDiffId;
    if (Number(current) !== id) {
      if (scene.rightBottomView?.exchangeBtn && !usable(scene.rightBottomView.exchangeBtn)) return wait('等待难度入口');
      return action('difficulty', [...key, 'open', id], '打开难度选择', scene.rightBottomView, 'changeBtnClick');
    }
    if (m.NowDiffType !== 0 && m.NowDiffType !== 1 || !m.CommonData) return wait('等待读取挑战次数');
    const count = m.NowDiffType === 1 ? m.CommonData.exTimes : m.CommonData.power;
    if (!(Number(count) > 0)) return stop('挑战体力或次数不足，未购买补充');
  }
  const plan = action('start', [...key, continuing], continuing ? '继续已有征程' : '开始新一轮', scene, 'joinBtnClick');
  if (plan.act) { const start = plan.act; plan.act = () => { s.startedRun = true; s.leftStart = false; start(); }; }
  return plan;
}

function battle(scene, context, s, id, top, manager) {
  if (s.battleDone) return wait('等待战报退出');
  if (isShanheBattlePending(scene)) return wait('等待山河图战斗就绪');
  const ui = scene.SelfSeatUi ?? scene.selfSeatUI;
  const seat = ui?.seat ?? ui?.Seat;
  if (!seat || seat.IsSelf !== true || !seat.General) return wait('等待本人座位');
  const who = seat.PlayerInfo?.ClientId ?? seat.UserInfo?.ClientId;
  if ((validId(who) && String(who) !== id) || (context.SelfSeat && context.SelfSeat !== seat))
    return stop('本人座位信息不符');

  const key = [scene.GameRound ?? scene.gameManager?.GameTurn, seat.Hp, seat.HandCardCount, seat.InActiveState, seat.IsDead];
  // During a kill sequence the client can clear the selected event and AI flag
  // before GameResultWindow appears. Wait for the actual result latch.
  if (seat.IsDead || scene.isNormalOver || scene.gameManager?.GameOverData?.SelfResult)
    return { phase: 'battle', key, status: '等待本人战斗结果' };
  if (seat.IsAiControl === true) return stop('游戏已进入托管，请取消托管后继续');
  if (seat.IsAiControl !== false) return wait('等待本人操作状态');
  return combatPlan(scene, ui, seat, s, top, key, manager, context);
}

function contextOf(ctx) {
  return ctx.window.GameContext ?? ctx.game.getClass('GameContext') ?? ctx.window.Laya?.Browser?.window?.GameContext;
}

function restricted(scene, context = {}) {
  if (scene.IsViewer || context.IsViewer) return '观战状态' + (scene.IsViewer ? '（场景）' : '（客户端）');
  if (scene.IsReplay || scene.isReplay || context.IsReplay || context.IsViewerOrReplay?.()) return '回放状态';
  if (scene.replayBar && !scene.replayBar.destroyed) return '场景含回放控件';
  if (context.IsPvpRoguelike) return '山河图入侵模式';
  if (context.rogueLevelChallengeInfo) return '特殊关卡挑战';
}

// Some Classic channels do not register GameContext. Require a live PVE map,
// then bind battle automation to the specific encounter accepted on that map.
function mapEvidence(scene, name, m, s) {
  if (scene.IsPvpRoguelike || scene.rogueLevelChallengeInfo || m?.InGrabEvent) return false;
  const mode = scene.ModeID ?? scene.modeId;
  if (mode && Number(mode) !== 151) return false;
  if (!m?.SeasonVo?.seasonId || !m.CommonData || m.destroyed || m.NowDiffType !== 0) return false;
  if (name === BIG) return !!scene.startBtn && typeof scene.joinBtnClick === 'function';
  if (name === SHANHE_BATTLE_SCENE) {
    if (s.observedScene === scene && s.observedManager === m && (scene.isNormalOver || scene.gameManager?.GameOverData?.SelfResult || s.battleDone)) return true;
    if (s.startedFight) return s.fightManager === m &&
      (!m.CurrenFightId || Number(m.CurrenFightId) === Number(s.startedFight));
    const current = m.ChapterData?.curEventData;
    return !!m.UserGameData?.myGeneral?.uGeneralId && current?.eventType === 3 &&
      current.eventId > 0 && current.eventId === m.CurrenFightId;
  }
  return name === 'RogueSmallMapScene' && !!m.UserGameData?.myGeneral?.uGeneralId && !!m.ChapterData;
}

function buttonState(b) {
  if (!b) return '缺失';
  if (usable(b)) return '可用';
  return ['visible','alpha','renderVisible','enabled','mouseEnabled','disabled','gray','Gray','_enabled']
    .filter(k => typeof b[k] === 'boolean' || typeof b[k] === 'number').map(k => k + '=' + Number(b[k])).join(' ')
    + ' bg=' + Number(b.background?.mouseEnabled) + '/' + Number(b.background?.renderVisible);
}

// Snapshot only. Never open a window or include player information in the panel.
export function describe(ctx) {
  try {
    const g = ctx.game, sc = g.getScene(), c = contextOf(ctx);
    const name = sc?.SceneName || sc?.sceneName || sc?.name;
    if (!sc || !SHANHE_MAP_SCENES.has(name) && name !== SHANHE_BATTLE_SCENE) return '';
    const m = sc.PveMgr || sc.pveMgr || sc.rlManager || shanheManager(g);
    const top = topWindow(g.getDispatcher(), ctx.window.Laya?.stage);
    const seat = (sc.SelfSeatUi ?? sc.selfSeatUI)?.seat, w = top?.win;
    return [name, restricted(sc, c), c?.GetModeType && c?.GetGroupID ? '模式 ' + c.GetModeType() + '/' + c.GetGroupID() : '地图识别',
      '赛季 ' + (m?.SeasonVo?.seasonId ?? '?'), '难度 ' + (m?.NowDiffType ?? '?') + '/' + (m?.NowDiffId ?? '?'), top?.error || top?.name,
      m?.CommonData && '体力 ' + (m.CommonData.power ?? 0), name === BIG && !w && '开始键 ' + buttonState(sc.startBtn),
      name === 'RogueSmallMapScene' && !w && describeMap(sc, m),
      w?.generalUis && '候选 ' + w.generalUis.length + ' 难度 ' + w.diffId,
      top?.name === 'RogueAwardSelectWindow' && describeRewards(w),
      w && '按钮 ' + buttonState(w.sureBtn ?? w.startBtn ?? w.enterBtn ?? w.confirm_btn),
      top?.name === 'MultipleChoiceWindow' && w && ((w.skill?.ID === 482 ? '奔袭' : '技能多选') +
        ' · 本人 ' + (w.seat === seat && !!seat) + ' · 已选 ' + (w.selectBtnList?.length ?? '?') +
        ' · 选项 ' + (w.btnList?.length ?? '?') + ' · 上限 ' + (w.selectPreNum ?? '?')),

      name === SHANHE_BATTLE_SCENE && '本人 ' + seat?.IsSelf + ' 托管 ' + seat?.IsAiControl + ' 战斗 ' + m?.CurrenFightId,
      name === SHANHE_BATTLE_SCENE && !w && describePrompt(sc.SelfSeatUi ?? sc.selfSeatUI),
      w?.generalUis && '候选阶数 ' + w.generalUis.map(x => (w.getGeneralRank?.(x.GeneralID) ?? -1) + 1).join('/'),
      w?.gameResult && '本人战报 ' + !!w.gameResult.SelfResult
    ].filter(Boolean).join(' · ');
  } catch { return ''; }
}

export function observe(ctx, s) {
  const game = ctx.game, stage = ctx.window.Laya?.stage, scene = game.getScene();
  const proxy = game.getServerProxy();
  const id = String(ctx.native?.account ? ctx.native.account().id : game.getSelf()?.ClientId ?? '');
  if (!proxy || proxy.ConnectedSucess1 === false || ctx.window.navigator?.onLine === false)
    return stop('游戏连接中断，已停止');
  if (!validId(id)) return stop('无法确认登录账号');
  if (s.owner && (id !== s.owner.id || proxy !== s.owner.proxy || proxy.ConnId !== s.owner.conn))
    return stop('账号或连接已变化，已停止');
  const owner = { id, proxy, conn: proxy.ConnId };
  const frame = f => ({ ...f, owner });
  const name = scene?.SceneName || scene?.sceneName || scene?.name;
  if (!stage || !scene || !mounted(scene, stage) || scene.initialized === false) return frame(wait('等待场景加载'));
  const lobby = lobbies.has(name), inGame = name === SHANHE_BATTLE_SCENE;
  if (!lobby && !inGame && !SHANHE_MAP_SCENES.has(name)) return stop('当前不在山河图或大厅');
  const native = contextOf(ctx), context = native ?? {};
  const m = !lobby && (scene.PveMgr || scene.pveMgr || scene.rlManager || shanheManager(game));
  const reason = restricted(scene, context);
  if (reason) return stop('无法挂机 · ' + reason);
  if (game.isReplay?.(scene)) return stop('无法挂机 · 回放状态');
  if (!native) {
    if (lobby) return stop('请从山河图大地图开始');
    if (!mapEvidence(scene, name, m, s)) return stop('无法核对单人山河图进度');
  } else if (!lobby) {
    const mode = context.GetModeType?.(), group = context.GetGroupID?.();
    const flags = context.IsPveRoguelike === true && context.IsPvpRoguelike === false;
    // Some mobile clients expose only the native mode/section, without both flag getters.
    if (context.IsPveRoguelike === false || (!flags && !(mode === 151 && group === 3)))
      return stop('未确认单人山河图模式');
  }
  const dispatcher = game.getDispatcher();
  const layer = findNativeListenerOwner(dispatcher, ['SHOW_COMFIRM_TIPS_EVENT'], x => typeof x?.HideConfirmWin === 'function');
  if (mounted(layer?.reconnectView, stage)) return stop('断线重连中，已停止');
  if (layer?.HasForceGuide === true) return stop('请先完成新手引导');
  if (mounted(layer?.fullMaskUI, stage)) return frame(wait('等待加载遮罩消失'));
  const top = topWindow(dispatcher, stage);
  if (top?.error) return stop(top.error);
  const confirm = layer?.confirmWin ?? layer?.ConfirmWin;
  if (context.IsConfirmShow || mounted(confirm, stage))
    return frame(mounted(confirm, stage) && !lobby ? confirmPlan(confirm, top, s) : stop('请先手动处理确认弹窗'));
  // Story and stat changes close themselves. Never invoke their optional callbacks.
  if (top?.name === 'RogueComChangeWindow') return frame(wait('等待山河图过场动画'));
  if (lobby) {
    if (top || context.IsInGame || context.IsInRoom || s.entered) return stop('请先回到空闲大厅');
    const router = findNativeListenerOwner(dispatcher, ['SWITCH_SCENE'], x => typeof x?.SwitchSceneByModeId === 'function');
    // Classic's PVE mountain mode, section 3. On unknown routers start from the map instead.
    if (!router || ctx.mobile) return stop('请从山河图大地图开始');
    return frame(action('lobby', 'entry', '进入山河图', router, 'SwitchSceneByModeId', 151, 3));
  }
  if (name !== BIG || top?.name === 'RogueSelectGeneralWindow') s.leftStart = true;
  if (top && settlements.has(top.name)) {
    if (top.name !== 'RogueZhanJiWindow' && !inGame) return stop('非山河图战斗结算');
    return frame(windowPlan(ctx, top, m, s, stage));
  }
  if (inGame && (top?.name === 'ShouQiKaAskWindow' || top?.name === 'JudgeSkillWindow')) {
    // Both prompts resolve on the client. Do not spend redraw items or submit a skill.
    const status = top.name === 'JudgeSkillWindow' ? '等待技能判定' : '等待手气卡倒计时结束，不换牌';
    return frame({ phase: 'battle', status, key: top.name });
  }
  if (inGame && (!top || top.name === 'SelectCardWindow' || top.name === 'WuGuFengDengWindow' ||
      top.name === 'MultipleChoiceWindow')) {
    const plan = battle(scene, context, s, id, top, m);
    if (plan.phase === 'battle') {
      s.observedScene = scene; s.observedManager = m;
      if (!native && !s.startedFight && m?.CurrenFightId) {
        s.startedFight = m.CurrenFightId;
        s.fightManager = m;
      }
    }
    return frame(plan);
  }
  if (inGame) return stop('战斗中遇到弹窗 · ' + top.name);
  if (!m || m.destroyed) return frame(wait('等待山河管理器'));
  if (top) return frame(windowPlan(ctx, top, m, s, stage));
  if (name === BIG) return frame(startMap(scene, m, s));
  return frame(mapNode(scene, m, s));
}
