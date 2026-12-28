import { nativeSeat, nativeSeatId } from '../core/seat.js';
import { read } from '../shared/safe-read.js';
import { isNativePokerTable } from '../shared/poker-table-mode.js';
import { gameId as nativeGameId } from '../shared/game-id.js';
import { roomController, roomMode } from '../plugins/player-info/identity.js';
import { walkNative } from '../plugins/gaizhu/native.js';
import { cardView, first, identifier, list, named, number, seatNumber, simulated, text, visible } from './values.js';
import { stages } from './protocol.js';
import { resultRows } from './events.js';

const modes = { 28: '国战', 73: '身份演武', 74: '军争演武', 132: '排位赛', 148: '斗地主', 149: '斗地主', 160: '单骑无双' };
const nameOf = ui => named(ui).split('.').pop();
const connected = proxy => proxy?.IsOffline !== true && first(proxy, 'ConnectedSucess1', 'ConnectedSuccess', 'connected') !== false;
function idOf(node) {
  const value = first(node, 'GameId', 'GameID', 'gameId', 'game_id');
  return read(() => nativeGameId(value)) || identifier(value);
}
const selection = /^(?:Select.*General.*Window|ChooseGeneralWindow|HappySelectGeneralUI)$/;
const popup = /^(?:SelectCardWindow|WuGuFengDengWindow|SelectCountryNoBgWindow|SelectCountrySkillWindow)$/;
const final = /^(?:GameResultWindow|GameMvpWindow|GameOverWindow|BattleEndWindow|TTResultWindow|GameZhanJiWindow|RogueLike1v1ZhanJiWindow)$/;
const match = /^(?:MatchWaitWindow|MatchWindow|MatchingWindow|MatchWaitView)$/;

function windows(scene, win, self) {
  const mounted = walkNative([scene, win.Laya?.stage], 768).filter(node => {
    const name = nameOf(node);
    return (selection.test(name) || final.test(name) || popup.test(name) || match.test(name)) && visible(node);
  });
  const general = [self?.happySelectGeneralUI, scene?.selectGeneralUI, ...mounted.filter(n => selection.test(nameOf(n)))]
    .find(n => visible(n) && n.generalUis?.length);
  return {
    general, modal: mounted.find(n => popup.test(nameOf(n))), result: mounted.find(n => final.test(nameOf(n)) &&
      (nameOf(n) !== 'GameZhanJiWindow' || n.closeLeaveScene === true) && !n.loading && !n.isShare),
    matching: mounted.some(n => match.test(nameOf(n))),
  };
}

// A connection may be granted after MsgGameOver. Only use the result of the
// visible current battle. A standalone history popup can show another table.
function shownResult(scene, ui, gameId, roomId, mode) {
  const candidates = [first(ui.result, 'gameResult', 'msgGameOver')];
  if (scene?.isNormalOver === true || scene?.gameManager?.IsGameOver === true)
    candidates.push(first(scene.gameManager, 'GameOverData'));
  for (const data of candidates) {
    if (!data) continue;
    const id = idOf(data);
    const table = identifier(first(data, 'TableID', 'TableId'));
    const kind = number(first(data, 'ModeType', 'ModeID'), 1);
    if (id && gameId && id !== gameId || table && roomId && table !== roomId || kind && mode && kind !== mode) continue;
    const rows = resultRows(first(data, 'Players'));
    if (rows.length) return { gameId: id, rows };
  }
}

function waitingSeat(controller, account) {
  const roster = list(first(controller, 'TabbleSeatInfos', 'tabbleSeatInfos'), 32);
  const own = roster.find(x => String(x?.ClientId ?? x?.SeatPlayerInfo?.ClientId ?? x?.playerInfo?.ClientId) === account);
  return seatNumber(first(own, 'SeatID', 'seatID', 'SeatId') ?? first(controller, 'SelfSeatID', 'SelfSeatId'));
}

// Recompute room and ownership from this frame, including on direct reads
// between polls. The lobby can still hold the last table's controller.
export function nativeFrame(ctx) {
  const { game, win, native, owner, windowId } = ctx;
  const scene = game.getScene(), sceneName = nameOf(scene), self = game.getSelfSeatUI();
  const gc = game.getClass('GameContext'), proxy = game.getServerProxy(), account = String(owner());
  const ui = windows(scene, win, self);
  const rc = scene?.startUI?.rc ?? scene?.rc ?? read(() => roomController({ game, native }));
  const rule = first(rc, 'TableSetting', 'tableSetting');
  const model = read(() => gc.GetModeVO());
  const replay = !!game.isReplay(scene);
  const viewer = replay || scene?.IsViewer === true || gc?.IsViewer === true || read(() => gc.IsViewerOrReplay()) === true;
  const lobby = /^(?:HallScene|ModeScene|ActivityModeScene|MatchServerScene|RogueLike1v1Scene)$/.test(sceneName);
  const waiting = /(?:TableScene|RoomScene|WaitScene)$/.test(sceneName);
  const gameScene = !!scene && !lobby && (!waiting || rc?.IsGameStart === true) && game.isInGame();
  const disconnected = !connected(proxy) || scene?.isReconnecting === true || scene?.IsReconnecting === true;
  let stage = 'unknown';
  if (disconnected) stage = 'reconnecting';
  else if (!lobby && (!waiting || gameScene) && (ui.result || scene?.isNormalOver === true ||
      scene?.gameManager?.IsGameOver === true || /(?:ResultScene|SettlementScene)$/.test(sceneName))) stage = 'settlement';
  else if (ui.general || scene?.IsSelectingGeneral) stage = 'selecting';
  else if (gameScene) stage = 'playing';
  else if (ui.matching || scene?.IsMatching || scene?.isMatching || rc?.IsMatching || /^MatchingScene$/.test(sceneName)) stage = 'matching';
  else if (waiting || scene?.startUI?.rc) stage = 'room';
  else if (lobby) stage = 'lobby';
  const atTable = ['selecting', 'playing', 'settlement', 'room'].includes(stage);
  const roomId = atTable ? identifier(first(scene, 'TableID', 'TableId', 'RoomID', 'roomId') ??
    first(rc, 'TableId', 'TableID') ?? first(rule, 'TableID', 'TableId') ?? first(gc, 'TableID', 'TableId')) : null;
  const table = number(roomId, 1);
  const mode = atTable || stage === 'matching' ? number(first(scene, 'ModeID', 'modeId', 'ModeId') ??
    first(rule, 'ModeID', 'ModeId', 'Model') ?? read(() => gc.GetModeType()) ??
    first(model, 'Model', 'ModeID', 'ModeId', 'Id') ?? roomMode(roomId)) : null;
  const group = mode == null ? null : number(first(scene, 'GroupID', 'SubModeID', 'groupId') ??
    first(rule, 'GroupID', 'Section') ?? read(() => gc.GetGroupID()) ?? model?.Section ??
    (table >= 100000000 ? Math.floor(table / 100000000) : null));
  const seat = nativeSeat(self);
  const player = first(seat, 'PlayerInfo', 'playerInfo');
  const playerId = identifier(first(player, 'ClientId', 'clientId'));
  const lookup = atTable && Number.isSafeInteger(+account) ? read(() => gc.GetSeatByUserId(+account)) : null;
  const assigned = seatNumber(first(lookup, 'Index', 'SeatID'));
  const myId = seatNumber(nativeSeatId(self));
  const ownSeat = !viewer && atTable && seat?.IsSelf !== false && (!playerId || account === playerId) &&
    (assigned == null || myId == null || myId === assigned) &&
    (!seat || seat.IsSelf === true || !!playerId || myId != null && (myId === assigned || myId === waitingSeat(rc, account)));
  const seatId = ownSeat ? myId ?? assigned ?? waitingSeat(rc, account) : null;
  const gameId = atTable && stage !== 'room' ? idOf(scene) ?? idOf(scene?.gameManager) ?? idOf(gc) : null;
  const settlement = stage === 'settlement' ? shownResult(scene, ui, gameId, roomId, mode) : null;
  const me = game.getSelf();
  const status = {
    window: windowId, account, nickname: text(ctx.getAccount?.().nickname) || null,
    server: identifier(first(me, 'ServerID', 'ServerId', 'ZoneID', 'AreaID') ?? gc?.ServerID ?? proxy?.ServerID),
    serverName: text(first(me, 'ServerName', 'AreaName') || gc?.ServerName) || null,
    scene: sceneName || null, stage, stageName: stages[stage], mode,
    modeName: mode == null ? null : text(first(scene, 'ModeName', 'modeName') ?? first(model, 'ModeName', 'Name')) || modes[mode] || null,
    subMode: group, subModeName: mode == null ? null : text(first(scene, 'GroupName', 'SubModeName') ?? model?.SectionName) || null,
    roomId, roomNumber: table >= 100000 ? table % 100000 : table, seat: seatId, viewer, replay,
    gameId: gameId ?? settlement?.gameId ?? null, connected: proxy ? !disconnected : null, simulated: simulated(win),
  };
  const handSeat = first(self?.cardContainer, 'seat', 'Seat');
  const privateHand = !!(ownSeat && seat && seatId != null && seat.IsFull !== false && (!handSeat || handSeat === seat));
  const faces = privateHand ? game : { getCardMeta: id => game.getCardMeta(id, { publicOnly: true }) };
  return { status, scene, gc, game, faces, privateHand, proxy, self, seat, ui, ownSeat, gameScene, room: rc, settlement };
}

function skillRows(ui) {
  return list(first(ui, 'skillItems', 'skillUIs', 'skillBtns') ?? ui.skillContainer?.skillItems, 64)
    .filter(x => visible(x) && !x.IsHide && !x.Skill?.IsHide).map(x => {
      const s = x.Skill || x.skill || x;
      return { id: number(first(s, 'SkillId', 'SkillID', 'ID', 'id'), 1),
        name: text(first(s, 'Name', 'name') || x.label) || null,
        active: first(x, 'activated', 'Activated') === true };
    }).filter(x => x.id || x.name);
}
function markRows(ui) {
  return list(first(ui, 'markItems', 'markUis') ?? ui.markContainer?.marks ?? ui.markBar?.items, 64)
    .filter(visible).map(x => ({ name: text(first(x, 'label', 'text', 'MarkName', 'name')) || null,
      id: number(first(x, 'MarkID', 'id')), count: number(first(x, 'count', 'Count', 'num')) }))
    .filter(x => x.id != null || x.name);
}
function generalView(ui, seat, own) {
  const avatar = ui?.seatAvatar ?? ui?.SeatAvatar;
  const hidden = seat?.IsHideGeneral || seat?.GeneralHidden || avatar?.IsHide || seat?.IsGeneralShow === false;
  if (hidden && !own) return [];
  const names = [];
  for (const [general, face, name] of [[seat?.General, avatar, seat?.GeneralName], [seat?.SecondGeneral, ui?.secondAvatar, null]]) {
    if (face && !visible(face) || !own && (general?.IsHide || general?.IsShow === false)) continue;
    const publicName = text(first(face, 'generalName', 'GeneralName') ?? face?.nameLabel?.text);
    const revealed = own || publicName || seat?.IsGeneralShow === true || general?.IsShow === true || general?.IsVisible === true;
    if (!revealed) continue;
    const id = number(first(general, 'GeneralID', 'GeneralId', 'ID', 'Id') ?? face?.generalId, 1);
    const title = publicName || text(first(general, 'Name', 'GeneralName') || name);
    if (id || title) names.push({ id, name: title || null });
  }
  return names;
}
function zone(game, source) {
  return list(source, 128).filter(x => !x?.destroyed && x?.visible !== false).map(c => cardView(game, c));
}
function seatView(frame, ui, snap) {
  const id = nativeSeatId(ui), model = nativeSeat(ui);
  const own = frame.privateHand && id === frame.status.seat && model === frame.seat;
  const icon = ui?.FigureManager ?? ui?.figureManager;
  const shown = icon && visible(icon) ? first(icon, 'Figure', 'figure') : null;
  const figure = own || model?.IsShowFigure === true ? model?.Figure ?? shown : shown;
  const hand = own ? snap?.handCardIds : snap?.knownHandCardIds;
  const count = number(snap?.handCount ?? model?.HandCardCount);
  const cards = zone(frame.faces, hand);
  return {
    seat: id, own, figure: number(figure, 1, 254), generals: generalView(ui, model, own),
    hp: number(first(model, 'Hp', 'HP', 'hp'), -9999), maxHp: number(first(model, 'MaxHp', 'MaxHP', 'maxHp')),
    armor: number(first(model, 'Armor', 'Shield', 'HuJia')), dead: model?.IsDead === true,
    chained: model?.IsLinked === true || model?.IsChain === true, turned: model?.IsTurnOver === true,
    skills: skillRows(ui), marks: markRows(ui), handCount: count, hand: cards,
    hiddenCount: count == null ? null : Math.max(0, count - cards.filter(c => !c.hidden).length),
    equipment: zone(frame.faces, ui?.cardContainer?.equipCardUis ?? model?.EquipCards),
    judgement: zone(frame.faces, ui?.cardContainer?.judgeCardUis ?? first(model, 'JudgeCards', 'DelayCards')),
  };
}
function specifics(frame) {
  const { scene, gc, status } = frame;
  const extra = {};
  if (/Rogue/i.test(status.scene) || gc?.IsRogueLike) extra.shanhetu = {
    floor: number(first(scene, 'Floor', 'floor', 'Layer')), stage: text(scene?.StageName) || null,
  };
  if (isNativePokerTable(scene)) extra.poker = { multiplier: number(scene?.multiple), landlord: seatNumber(scene?.landlordSeatId) };
  if (status.mode === 28 || gc?.IsCountryWar) extra.countryWar = { country: text(frame.seat?.CountryName) || null };
  if ([148, 149].includes(status.mode)) extra.landlord = { multiplier: number(scene?.Multiple ?? scene?.multiple) };
  if (status.mode === 132) extra.ranked = { position: number(frame.seat?.FixedViewId, 1, 4) };
  if (status.mode === 160) extra.rider = { training: status.subMode === 3 };
  return extra;
}
export function visibleBoard(frame, recent = {}) {
  const { status, game, scene, gc } = frame;
  const active = ['playing', 'settlement', 'selecting'].includes(status.stage);
  const snapshot = active ? read(() => game.getSnapshot(null, { publicOnly: !frame.privateHand, visibleOnly: true })) : null;
  const seats = active ? list(game.getSeatUIs(), 32) : [];
  const manager = scene?.gameManager;
  const round = active ? number(first(scene, 'GameRoundCount', 'RoundCount') ?? gc?.GameRoundCount ?? manager?.GameRoundCount ?? recent.round) : null;
  const actor = active ? seatNumber(first(scene, 'CurrentSeatID', 'TurnSeatID') ?? manager?.CurrentSeat?.Index ??
    gc?.CurrentSeat?.Index ?? recent.actor ?? nativeSeatId(seats.find(ui => nativeSeat(ui)?.InOwnRound || nativeSeat(ui)?.InOwnRound2))) : null;
  const actorModel = nativeSeat(seats.find(x => nativeSeatId(x) === actor));
  return {
    round, actor, phase: active ? text(first(scene, 'PhaseName', 'CurrentPhase') ?? gc?.CurrentPhase ?? recent.phase ??
      (actorModel?.InDealRound === true ? '出牌' : null)) || null : null,
    seats: seats.filter(ui => nativeSeatId(ui) != null).map(ui =>
      seatView(frame, ui, snapshot?.seats?.find(x => x.seatId === nativeSeatId(ui)))),
    public: active ? {
      drawCount: number(first(scene, 'DrawPileCount', 'CardPileCount') ?? manager?.CardPileCount),
      discard: zone(frame.faces, scene?.discardCards ?? scene?.discardPile?.cardUis ?? recent.discard),
      table: zone(frame.faces, scene?.tableCards ?? scene?.playCardContainer?.cardUis ?? recent.table),
      partial: !Array.isArray(scene?.discardCards) && !Array.isArray(scene?.discardPile?.cardUis),
    } : null,
    modeInfo: active ? specifics(frame) : {},
    result: status.stage === 'settlement' ? (recent.result?.length ? recent.result : frame.settlement?.rows ?? []) : null,
    perspective: '当前玩家可见内容，未展示的身份、武将和手牌不推断。',
  };
}
