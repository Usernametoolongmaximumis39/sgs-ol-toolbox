import { nativeSeat, nativeSeatId } from '../src/core/seat.js';
import { findNativeListenerOwner } from '../src/shared/native-manager.js';
import { read } from '../src/shared/safe-read.js';
import { duoTeam, mulliganButton, playerId, rankMode, resultControl, roomControls, tableReady, tableRoster, teamReady, windowManager } from './room-play-lobby.js';

const WUXIE = 13;
const HAND_REFRESH_GOODS_GROUP = 1003; // Native item 100301, including inventory variants.
const GOODS_EVENTS = ['CcUserUsingGoodsRep', 'DbsCcMovegoodsRep', 'ClientUserDataCounterNtf', 'DbsCcUserGoodslistRep'];
const READ_ONLY_WINDOWS = ['CheckSeatCardWindow', 'QuanYuWindow'];
const PINDIAN_DISPLAY_WINDOWS = ['PinDianWindow', 'PinDianMultiWindow'];
const CORE = Symbol.for('sgs.ol.toolbox.core');
const list = value => Array.isArray(value) ? value : [];
const skillId = skill => Number(skill?.SkillId ?? skill?.ID);
const enabled = node => !!node && node.visible !== false && !node.destroyed && !node.disabled &&
  (node.enabled === true || node._enabled === true);
const visible = node => !!node && node.visible === true && !node.destroyed;

function cardInfo(ui) {
  const card = ui.Card;
  if (!card || card.IsVirtualCard || skillId(card.FirstSkill) && skillId(card.FirstSkill) !== WUXIE ||
      Number(card.FirstIndexSkillID ?? card.FirstSkillId) !== WUXIE || !visible(ui) ||
      (!(ui.Activated ?? ui.activated) && !(ui.Selected ?? ui.selected)) || typeof ui.setSelected !== 'function') return null;
  const info = { id: Number(card.CardId), suit: Number(card.FlowerOnSeat), rank: Number(card.CardNumber) };
  if (!(info.id > 0 && info.id < 65535 && [1, 2, 3, 4].includes(info.suit) && info.rank >= 1 && info.rank <= 13)) return null;
  return { ui, info };
}

function readPrompt(scene, self, seat, popup, inspecting) {
  const hand = self.CardContainer ?? self.cardContainer;
  const bar = self.getButtonBar?.();
  const selector = self.spellSelector;
  const buttons = visible(bar) ? list(bar.btns) : [];
  const choices = visible(selector) ? list(selector.btnList).filter(enabled) : [];
  const ok = buttons.find(button => button.name === 'btnOK' && visible(button));
  const cancel = buttons.find(button => button.name === 'btnCancel' && enabled(button));
  const discard = buttons.find(button => button.name === 'btnDiscard' && visible(button));
  const cards = list(hand?.CardUis ?? hand?.cardUis);
  const context = hand?.SelectContext ?? hand?.selectCardContext;
  // ApplyPindian has a native selection context even when the fight window hides the bar.
  const isPindian = context?.Purpose === 'pindian' && !!context.CardSelector && seat.IsCurrentPindianSeat === true;
  const contextSkill = skillId(context?.Skill);
  const selectorSkill = skillId(selector?.spell);
  const isChoice = choices.length > 0;
  const isBar = !!(ok || cancel || discard) && typeof bar.Button_Click === 'function';
  // Reveal/discard responses can start without an OK bar. A passive display,
  // a stale deal context or a selector belonging to another seat is not a request.
  const localSelection = !!context?.CardSelector && (inspecting || context.Purpose !== 'deal') && context.Purpose !== 'pindian' &&
    !hand.isClear && (!hand.seat || hand.seat === seat) &&
    (!seat.CurrentCardSelector || seat.CurrentCardSelector === context.CardSelector) &&
    (hand.AreChoosingCard === true || inspecting && hand.AreChoosingCard !== false) &&
    typeof context.SelectResultCallback === 'function';
  const covered = !isBar && !isChoice && (localSelection ||
    inspecting && list(bar?.resultFuncs).some(fn => typeof fn === 'function') && typeof bar.buttonEnabledFunc === 'function');
  if (!isChoice && !isBar && !isPindian && !covered && !popup) return null;
  const choiceSkillIds = choices.map(button => {
    const trigger = (button.Data ?? button.data)?.callBackParams?.[0];
    return Number(trigger?.Spell?.ID ?? trigger?.SpellId ?? trigger?.FirstTriggerParam?.SpellId);
  }).filter(value => value > 0);
  const containsWuxie = choiceSkillIds.includes(WUXIE);
  const isWuxie = (isChoice && (selectorSkill === WUXIE || containsWuxie)) || ((isBar || covered) &&
    (contextSkill === WUXIE || Number(context?.SpecifySkillId) === WUXIE || skillId(context?.CardSelector?.AttackSkill) === WUXIE));
  const selectorCancel = isWuxie && isChoice && typeof selector.btnClick === 'function' &&
    (selectorSkill === WUXIE || containsWuxie && choiceSkillIds.every(value => value === WUXIE)) && choices.find(button => {
      const data = button.Data ?? button.data;
      return Number(data?.sendData) === 255 || (data?.label === '取消' && data.callBackParams?.[0] === null);
    });
  const equipment = list(hand?.EquipCardUis ?? hand?.equipCardUis);
  const skill = isWuxie && (isChoice || !!popup || (contextSkill > 0 && contextSkill !== WUXIE) ||
    list(self.activatedSkillItems ?? self.skillItems).some(item =>
      visible(item) && ((item.Activated ?? item.activated) || item.Selected)) ||
    equipment.some(item => visible(item) && (item.Activated ?? item.activated)));
  return {
    kind: isWuxie ? 'wuxie' : 'play', isChoice, isBar, isPindian, covered, popup, skill,
    pass: isWuxie && !popup && (isChoice ? !!selectorCancel : !!cancel),
    cards: isWuxie && isBar && !isChoice && !popup ? cards.map(cardInfo).filter(Boolean) : [],
    refs: isChoice ? [selector, ...choices.map(button => button.Data ?? button.data ?? button)] :
      isPindian || covered && localSelection ? [context, context.CardSelector, context.Skill, context.SpecifySkillId] : popup ? [popup] : [bar, bar?.resultFuncs, context, scene.seatContainer?.selectContext],
    hand: cards, bar, ok, cancel, context, selector, selectorCancel,
  };
}

function multiChoicePrompt(window, seat) {
  if (!visible(window) || !window.parent || window.isClosing || window.closeing || window.seat !== seat ||
      !window.skill || skillId(window.skill) === WUXIE || !list(window.btnList).some(enabled)) return null;
  return { kind: 'play', isChoice: true, refs: [window, window.skill, window.btnDatas], cards: [] };
}

function windowPrompt(window, coordinated) {
  return { kind: 'play', isWindowChoice: true, isChoice: coordinated,
    refs: [window, window.TargetSeat, window.Skill ?? window.skill], cards: [] };
}

function timedWindowPrompt(window, seat, coordinated) {
  if (!window?.isFightWindow || !window.isActionClearWindow || window.isClosing || window.closeing ||
      window.countDownEnd || skillId(window.Skill ?? window.skill) === WUXIE || skillId(seat.LastAskSkill) === WUXIE) return null;
  const timer = window.countdownTimer;
  // Native fight windows bind the timer to the seat that can act. A closed
  // timer can retain its last displayed value, so require a running timer.
  if (!visible(timer) || timer.parent !== window || timer.seat !== seat) return null;
  if (!timer.countTween && !(timer.onReserveTime === true && timer.reserveTime > 0 && visible(timer.skeleton))) return null;
  return windowPrompt(window, coordinated);
}

function cardChoicePrompt(window) {
  if (!visible(window) || !window.parent || window.isClosing || window.closeing ||
      skillId(window.Skill) === WUXIE || typeof window.onTouchCard !== 'function') return null;
  // SelectCardWindow is local to the responder. TargetSeat owns the displayed
  // cards, and a face-down hand card can be selectable without a known ID.
  const canPick = [window.handCardUis, window.equipCardUis, window.judgeCardUis, window.regionCardUis]
    .some(group => list(group).some(card => card?.CanBeSelected === true && card.visible !== false && !card.destroyed));
  const canConfirm = enabled(window.confirm_btn) && typeof window.confirmClick === 'function';
  if (!canPick && !canConfirm) return null;
  return windowPrompt(window, false);
}

function generalNames(seat) {
  const rogue = read(() => seat.RogueGeneralVo.GeneralName);
  if (rogue && rogue === seat.GeneralName) return rogue;
  const plain = typeof seat.GeneralNames === 'string' ? seat.GeneralNames.split(',') : [];
  const names = [seat.General, seat.General2].map((general, i) => {
    const name = general?.CardName || plain[i];
    const prefix = general?.TrueSpecifyName;
    return name && prefix && !name.startsWith(prefix) ? prefix + name : name;
  });
  return names.filter(Boolean).join(' / ') || seat.GeneralName || '';
}

function battleRoster(models, views) {
  const roster = [];
  function record(seat, index) {
    const account = playerId(seat?.PlayerInfo?.ClientId ?? seat?.playerInfo?.ClientId);
    if (account && Number.isInteger(index) && index >= 0 && index < 32) roster[index] ??= account;
  }
  list(models).forEach((seat, index) => record(seat, Number(seat?.Index ?? seat?.index ?? index)));
  for (const ui of list(views)) record(nativeSeat(ui), nativeSeatId(ui));
  return roster;
}

export function createNativeRoomPlay(win) {
  let epoch = 0, serial = 0, battle, previous, proxy, roomModel, goods, gameId = '', lastAction;
  let mulliganRound = 0, pendingMulligan = 0;
  let round, rounds = 0, buttons, manual, manualId = 0, gestureAt = -Infinity, autoReadyEpoch = 0, acting = false;
  const settledWindows = new WeakMap();
  const owner = {};
  function reset() { gameId = ''; previous = battle = round = manual = null; pendingMulligan = 0; }
  const nativeEvents = {
    GsCModifyUserseatNtf: packet => {
      const data = packet?.Protocol ?? packet;
      if (data?.IsGameStart === false) gameId = '';
      else if (data?.IsGameStart === true) {
        gameId = data.GameId ? String(data.GameId) : '';
        if (round?.ended) round = null;
      }
    },
    MsgGameOver: () => { if (round) round.ended = true; previous = null; },
    ClientLeavetableRep: () => { gameId = ''; previous = battle = null; },
    ClientLoginRep: reset,
    CcUserUsingGoodsRep: packet => {
      const id = Number((packet?.Protocol ?? packet)?.GoodsBaseID);
      if (Math.floor(id / 100) === HAND_REFRESH_GOODS_GROUP) pendingMulligan = 0;
    },
  };
  function bind(next) {
    if (next === proxy) return;
    for (const [name, fn] of Object.entries(nativeEvents)) proxy?.off?.(name, owner, fn);
    proxy = next;
    for (const [name, fn] of Object.entries(nativeEvents)) proxy?.on?.(name, owner, fn);
    roomModel = findNativeListenerOwner(proxy, ['ClientSitdownRep', 'ClientTableinfoRep', 'GsCModifyUserseatNtf'],
      value => value && 'TableId' in value && 'TabbleSeatInfos' in value);
    goods = null;
    reset();
  }
  function handRefreshCount() {
    goods ??= findNativeListenerOwner(proxy, GOODS_EVENTS, value => typeof value?.GetGoodsNumByFourID === 'function');
    return read(() => goods.GetGoodsNumByFourID(HAND_REFRESH_GOODS_GROUP));
  }
  function watchReady(control, scope) {
    const button = control?.button;
    if (buttons && buttons.button === button && buttons.scope === scope) return;
    if (buttons) buttons.button.off?.('click', owner, buttons.listener);
    buttons = null;
    if (typeof button?.on !== 'function') return;
    const listener = () => {
      if (acting || Date.now() - gestureAt > 260) return;
      gestureAt = -Infinity;
      manual = { scope, kind: control.kind, at: Date.now(), serial: 0 };
    };
    button.on('click', owner, listener);
    buttons = { scope, button, listener };
  }
  function confirmManual(control, scope) {
    if (!manual || manual.scope !== scope || Date.now() - manual.at > 12000) { manual = null; return 0; }
    if (!manual.serial && (manual.kind === 'match' ? control?.matching : control?.ready === true)) manual.serial = ++manualId;
    return manual.serial;
  }
  function scan() {
    // The installed desktop client keeps GameContext private. Its mounted scene
    // and server proxy are accessible through the core's native adapter.
    const game = win[CORE]?.game;
    const gc = win.GameContext ?? read(() => game.getClass('GameContext'));
    const run = () => scanScene(game, gc);
    return typeof game?.withSceneCycle === 'function' ? game.withSceneCycle(run) : run();
  }
  function scanScene(game, gc) {
    const nativeViewer = read(() => gc.IsViewerOrReplay());
    if (nativeViewer === true || (!game && nativeViewer !== false)) return null;
    const contextManager = read(() => gc.GameManager);
    const dispatcher = read(() => win.GameEventDispatcher.I()) ?? game?.getDispatcher?.();
    const nativeBattle = gc?.IsInGame === true ? contextManager?.GameControler?.GameScene : null;
    const scene = game?.getScene?.() ?? nativeBattle ??
      findNativeListenerOwner(dispatcher, ['SWITCH_SCENE'], value => value && 'CurrentScene' in value)?.CurrentScene;
    if (!scene || scene.destroyed || scene.IsViewer === true || game?.isReplay?.(scene)) return null;
    const manager = scene.Manager ?? contextManager;
    const battleScene = scene === nativeBattle || manager?.GameControler?.GameScene === scene;
    const self = battleScene ? scene.SelfSeatUi ?? scene.selfSeatUI : null;
    const seat = nativeSeat(self);
    bind(manager?.proxy ?? game?.getServerProxy?.() ?? scene.proxy ?? read(() => scene.tmManager.proxy) ?? proxy);
    if (battleScene && (!seat || seat.IsSelf !== true)) return null;
    const player = read(() => gc.CurrentPlayer) ?? game?.getSelf?.();
    const account = playerId(player?.ClientId);
    if (!account || (battleScene && playerId(seat.PlayerInfo?.ClientId ?? seat.playerInfo?.ClientId) !== account)) return null;
    const windows = windowManager(dispatcher);
    const window = windows?.CurrentGameWindow;
    const popup = visible(window) && window.parent ? window : null;
    const waitingRoom = !battleScene && roomControls(scene, windows, roomModel);
    const model = waitingRoom?.model || roomModel;
    let table = Number(model?.TableId || model?.TableSimpleInfo?.TableID || model?.TableSimpleInfo?.TableId || model?.TableSetting?.TableID);
    const master = table > 0 ? playerId(model?.TableSimpleInfo?.MasterUserId) : '';
    if (!table && battleScene) {
      // TableSimpleId in the native title has the mode and group prefix removed.
      const title = /\[(-?\d+)\]$/.exec(read(() => scene.getTopInfo()) || '');
      if (title) table = Number(title[1]) + 100000 * (1000 * Number(gc?.GetGroupID?.()) + Number(gc?.GetModeType?.()));
      if (!table && round?.scene === scene && round.account === account && (round.ended || manager.IsGameOver)) table = Number(round.room);
    }
    const rank = rankMode(gc, scene, table);
    const team = rank ? duoTeam(scene, proxy, account) : null;
    if (!battleScene && !waitingRoom && !team?.inLobby) return null;
    const teamLobby = !battleScene && !waitingRoom && team?.inLobby;
    if (!teamLobby && (!Number.isSafeInteger(table) || table <= 0)) return null;
    const room = teamLobby ? 'team:' + team.id : String(table);
    const roster = teamLobby ? team.members : waitingRoom ? tableRoster(model) :
      battleRoster(gc?.Seats ?? manager?.Seats, game?.getSeatUIs?.());
    const index = seat ? nativeSeatId(self) : roster.indexOf(account);
    if (roster[index] !== account) return null;
    const started = manager?.GameStartPlay;
    if (battle?.scene !== scene || battle.seat !== seat || battle.room !== room || battle.account !== account ||
        battle.started !== started || (gameId && battle.gameId && battle.gameId !== gameId)) {
      battle = { scene, seat, room, account, gameId, started };
      epoch++;
      previous = null;
      lastAction = null;
    }
    if (gameId) battle.gameId = gameId;
    const result = battleScene ? resultControl(windows, popup) : null;
    const over = !!battleScene && (manager.IsGameOver || !!scene.gameOverMsg || !!result || scene.isNormalOver === true ||
      !!(round?.scene === scene && round.ended && (!gameId || !round.game || round.game === gameId)));
    if (battleScene) {
      if (!round || round.scene !== scene || round.account !== account || round.room !== room ||
          (gameId && round.game && round.game !== gameId)) {
        round = { scene, account, room, team: team?.id, serial: ++rounds, ended: false, general: '', game: gameId };
      }
      round.ended ||= !!over;
      if (gameId) round.game = gameId;
      if (master) round.master = master;
      if (team && !round.team) round.team = team.id;
      round.general = generalNames(seat) || round.general;
    }
    const sameRound = round?.account === account && (round.room === room || (teamLobby && round.team === team.id));
    const phase = battleScene ? over ? 'settled' : 'battle' : teamLobby ? 'team' : 'table';
    const control = teamLobby ? teamReady(team, scene, account, popup) : waitingRoom ? tableReady(waitingRoom, account, popup) : null;
    const scope = `${room}:${epoch}`;
    watchReady(control, scope);
    const canOperate = read(() => gc.CanOperationInGame()) !== false && scene.IsPause !== true;
    const operation = phase === 'battle' && canOperate && !seat.IsDead && !seat.IsAiControl;
    const choiceWindow = phase === 'battle' ? read(() => windows.GetInstanceWindow('MultipleChoiceWindow')) : null;
    const cardWindow = phase === 'battle' ? read(() => windows.GetInstanceWindow('SelectCardWindow')) : null;
    const inspecting = !!popup && READ_ONLY_WINDOWS.some(name => read(() => windows.GetInstanceWindow(name)) === popup);
    const displayOnly = inspecting || popup && ((popup === choiceWindow && (choiceWindow.isClosing || choiceWindow.closeing ||
      choiceWindow.seat && choiceWindow.seat !== seat)) ||
      (popup === cardWindow && (cardWindow.isClosing || cardWindow.closeing)) ||
      PINDIAN_DISPLAY_WINDOWS.some(name => read(() => windows.GetInstanceWindow(name)) === popup));
    const choice = operation && (!popup || popup === choiceWindow) && multiChoicePrompt(choiceWindow, seat);
    const controls = operation && readPrompt(scene, self, seat, displayOnly ? null : popup, inspecting);
    const windowChoice = operation && controls?.kind !== 'wuxie' && (
      !displayOnly && popup !== choiceWindow && timedWindowPrompt(popup, seat, popup !== cardWindow) ||
      (!popup || popup === cardWindow) && cardChoicePrompt(cardWindow));
    const prompt = operation ? choice || windowChoice || controls : null;
    if (prompt && (!previous || previous.kind !== prompt.kind || previous.refs.length !== prompt.refs.length ||
        previous.refs.some((ref, i) => ref !== prompt.refs[i]))) serial++;
    previous = prompt;
    const busy = !canOperate || !!popup && !displayOnly;
    return { self, room, epoch, seat: index, roster, nickname: player.Nickname ?? player.NickName,
      game: battleScene ? battle.gameId : '', busy, prompt, phase,
      general: sameRound ? round.general : '',
      playedRoom: sameRound ? round.room : '', playedGame: sameRound ? round.game : '',
      round: sameRound ? round.serial : 0, ended: sameRound && round.ended,
      master: !teamLobby && (master || (battleScene && sameRound ? round.master : '')), rank, team: team?.id, teamMembers: team?.members,
      leader: team?.leader, ready: control?.ready === true,
      canReady: !!control?.button && control.kind === 'ready' && autoReadyEpoch !== epoch,
      manualReady: confirmManual(control, scope), nextResult: result && settledWindows.get(result.node) !== result.node.gameResult ? result.name : '',
      control, result, operation, windows, popup };
  }
  function current() {
    const value = read(scan);
    if (!value) { previous = battle = null; watchReady(null, ''); }
    return value;
  }
  function snapshot() {
    const live = current();
    if (!live) return null;
    const { self, prompt, control, result, operation, windows, popup, ...state } = live;
    const actionable = prompt && (prompt.isChoice || prompt.isWindowChoice || prompt.isBar || prompt.isPindian || prompt.covered);
    return { ...state, prompt: actionable ? { id: serial, kind: prompt.kind, skill: prompt.skill,
      pass: prompt.pass, coordinated: prompt.kind === 'play' && !!(prompt.isChoice || prompt.isPindian),
      cards: prompt.cards.map(card => card.info) } : null };
  }
  function action(request) {
    const live = current();
    if (request?.type === 'mulligan') {
      // The hand-refresh window has its own native eligibility. Card/skill
      // selection may still be disabled while this opening dialog is active.
      if (live?.phase !== 'battle' || live.room !== request.room || live.round !== request.round || !live.round) return null;
      if (mulliganRound === live.round && pendingMulligan > Date.now()) return null;
      const button = mulliganButton(live.windows, live.popup, nativeSeat(live.self), handRefreshCount);
      const Event = win.Laya?.Event;
      if (!button || typeof Event !== 'function') return null;
      const click = new Event().setTo(Event.CLICK, button, button);
      mulliganRound = live.round;
      pendingMulligan = Date.now() + 2400;
      if (button.event(Event.CLICK, click) === false) { pendingMulligan = 0; return null; }
      return 'acted';
    }
    if (request?.type === 'ready' || request?.type === 'settle') {
      if (!live || live.room !== request.room || live.epoch !== request.epoch || live.round !== request.round) return null;
      if (request.type === 'settle') {
        if (!live.ended || !live.nextResult || live.nextResult !== request.result) return null;
        const { node, method } = live.result;
        settledWindows.set(node, node.gameResult);
        node[method]();
        return 'acted';
      }
      if (!live.canReady || (live.phase === 'team' && !live.ended)) return null;
      autoReadyEpoch = live.epoch;
      acting = true;
      try { return live.control.press() ? 'acted' : null; }
      finally { acting = false; }
    }
    const prompt = live?.prompt;
    if (!prompt || prompt.kind !== 'wuxie' || live.room !== request?.room || request.key !== `${live.epoch}:${serial}` ||
        lastAction === request.key || prompt.popup) return null;
    if (request.type === 'pass' && prompt.pass) {
      lastAction = request.key;
      if (prompt.selectorCancel) prompt.selector.btnClick(prompt.selectorCancel);
      else prompt.bar.Button_Click(prompt.cancel);
      return 'acted';
    }
    if (request.type !== 'use' || prompt.isChoice) return null;
    const card = prompt.cards.find(item => item.info.id === request.id);
    if (!card || prompt.hand.some(ui => ui !== card.ui && (ui.Selected ?? ui.selected))) return null;
    lastAction = request.key;
    if (!(card.ui.Selected ?? card.ui.selected)) card.ui.setSelected(true);
    if (visible(prompt.selector) && list(prompt.selector.btnList).some(enabled)) return 'choice';
    const hand = live.self.CardContainer ?? live.self.cardContainer;
    const context = hand?.SelectContext ?? hand?.selectCardContext;
    if (context === prompt.context && visible(prompt.bar) && enabled(prompt.ok) && (card.ui.Selected ?? card.ui.selected)) {
      prompt.bar.Button_Click(prompt.ok);
    } else if ((card.ui.Selected ?? card.ui.selected) && current()?.prompt?.kind === 'wuxie') {
      return 'choice';
    }
    return 'acted';
  }
  return { snapshot, action, markGesture: () => { gestureAt = Date.now(); }, self: () => battle?.scene?.SelfSeatUi ?? battle?.scene?.selfSeatUI,
    dispose: () => { watchReady(null, ''); bind(null); } };
}
