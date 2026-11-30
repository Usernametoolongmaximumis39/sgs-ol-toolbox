import { findNativeListenerOwner } from '../src/shared/native-manager.js';
import { read } from '../src/shared/safe-read.js';

export const playerId = value => /^[1-9]\d{0,19}$/.test(String(value)) ? String(value) : '';
export const sceneName = scene => scene?.SceneName ?? scene?.sceneName ?? scene?.name;
const RANK_LOBBIES = ['NewPaiWeiScene', 'PaiWeiScene', 'MatchServerPaiWeiScene'];
const RANK_MODES = [27, 113, 132, 133, 300, 301];
const FRIEND_ROOM_GROUP = 11;
export function rankMode(gc, scene, table) {
  if (gc?.IsOldFriendRoom || Math.floor(table / 100000000) === FRIEND_ROOM_GROUP) return false;
  return RANK_LOBBIES.includes(sceneName(scene)) || !!(gc?.IsTianTiNotCross || gc?.IsHappy2v2TianTi || gc?.IsPaiWeiTianTi) ||
    RANK_MODES.includes(Math.floor(table / 100000) % 1000);
}
const resultWindows = [
  ['GameMvpWindow', ['laterClose', 'CloseWindow']],
  ['GameResultWindow', ['laterClose', 'LaterClose']],
  ['TTResultWindow', ['laterClose', 'LaterClose']],
];
function mounted(node) {
  return !!node?.parent && node.visible !== false && !node.destroyed;
}

function available(button) {
  // Classic flat buttons are drawn into a sprite and have no Laya node parent.
  const parent = node => node.parentContainer ?? node.parent ?? node.render;
  if (!button || !parent(button) || button.enabled === false || button._enabled === false ||
      button.disabled || button.gray || button.Gray) return false;
  for (let node = button, depth = 0; node && depth < 32; node = parent(node), depth++) {
    if (node.visible === false || node.renderVisible === false || node.destroyed) return false;
  }
  return true;
}

export function mulliganButton(windows, top, seat, getCount) {
  const ask = read(() => windows.GetInstanceWindow('ShouQiKaAskWindow'));
  const build = read(() => windows.GetInstanceWindow('CardBuildWindow'));
  const eligible = node => mounted(node) && !node.isClosing && !node.closeing && (!top || top === node || top.modal !== true);
  const useAsk = eligible(ask) && (ask.selfSeat ?? seat) === seat && seat.HandCardCount > 0 &&
    Number.isInteger(Number(ask.reqUseTimes)) && Number(ask.reqUseTimes) < Number(ask.maxUseTimes);
  const useBuild = !useAsk && eligible(build) && build.cantOperate === false;
  const button = useAsk ? ask.useBtn : useBuild ? build.btnShouQi : null;
  if (!available(button) || button.keepGray === true || !(button.enabled === true || button._enabled === true) ||
      typeof button.event !== 'function') return null;
  const count = getCount();
  if (Number.isSafeInteger(count)) return count > 0 ? button : null;
  // Classic draws the count in an HTML label, while the remaster uses a text field.
  const label = useAsk ? ask.disSQKLabel : build.txtShouQi;
  const text = String(label?.innerHTML || label?.text || '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ');
  const remaining = /(?:剩余手气卡|手气卡剩余|剩余)\s*[：:]\s*(\d+)/.exec(text);
  return Number(remaining?.[1]) > 0 ? button : null;
}

export function windowManager(dispatcher) {
  return findNativeListenerOwner(dispatcher, ['HIDE_WINDOW'], value => value && 'CurrentGameWindow' in value);
}

export function roomControls(scene, windows, roomModel) {
  const main = scene?.startUI;
  if (main?.rc) return { model: main.rc, start: main };
  const name = sceneName(scene);
  if (name === 'OfflineMatchTableScene' && roomModel && scene.mainView?.btnReady) {
    return { model: roomModel, start: scene.mainView };
  }
  if (name !== 'TableScene') return null;
  const current = read(() => windows.GetInstanceWindow('RoomTableWindow')) ?? windows?.CurrentGameWindow;
  return scene.rc ? { model: scene.rc, start: mounted(current) && current.rc === scene.rc ? current : null } : null;
}

export function tableRoster(model) {
  const roster = [];
  model?.TabbleSeatInfos?.forEach((_, seat) => {
    const i = Number(seat?.SeatID);
    if (Number.isInteger(i) && i >= 0 && i < 32) roster[i] = playerId(seat.ClientId);
  });
  return roster;
}

export function tableReady(room, account, top) {
  const { model, start } = room;
  const master = playerId(model.TableSimpleInfo?.MasterUserId);
  const mine = read(() => model.GetTableSeatInfoByUserId(Number(account)));
  const ready = mine?.IsReady;
  const classic = start?.currentBtnStatue;
  const button = start?.readyBtn ?? start?.btnReady;
  const ownControlsVisible = !top || top === start || top.modal === false;
  const canReady = !!master && master !== account && mine?.IsMaster !== true && ready === false &&
    model.IsGameStart === false && ownControlsVisible && available(button) &&
    (classic ?? start?.startBtnStatus) === (start?.constructor?.BTN_TYPE_READY ?? 2);
  return { master, ready, button: canReady ? button : null, kind: 'ready', press: () => {
    if (typeof button.onClick === 'function' && (button.IsFlatButton === true || typeof button.event !== 'function')) {
      button.onClick();
      return true;
    }
    if (typeof button.event === 'function') return button.event('click', button) !== false;
    return false;
  } };
}

export function duoTeam(scene, proxy, account) {
  const inLobby = RANK_LOBBIES.includes(sceneName(scene));
  const team = read(() => scene.tmManager) ?? read(() => scene.mainUI.tmManager) ??
    findNativeListenerOwner(proxy, ['MsgRankTeamJoinRep', 'MsgRankTeamPrepareNtf'],
      value => typeof value?.SendTTrankReady === 'function');
  const id = playerId(team?.TeamID);
  const members = team?.UserTeamInfo?.TeamUserInfos?.map(row => playerId(row.userID));
  if (!id || members?.length !== 2 || !members.every(Boolean) || members[0] === members[1] || !members.includes(account)) return null;
  const leader = playerId(team.UserTeamInfo.LeaderUserID);
  return leader && members.includes(leader) ? { id, members: members.sort(), leader, model: team, inLobby } : null;
}

export function teamReady(team, scene, account, top) {
  const { model, leader } = team;
  const ready = model.IsSelfReady;
  const matching = scene.IsMatchIng === true || scene.isMatching === true || scene.ttManager?.IsMatching === true ||
    scene.mainUI?.ttManager?.IsMatching === true;
  const button = scene.mainUI?.startBtn ?? scene.mainUI?.startbtn ?? scene.startBtn;
  const captain = leader === account;
  const activeButton = !top && !matching && available(button) && (captain ? model.CanStart === true : ready === false);
  return { ready, matching, button: activeButton ? button : null, kind: captain ? 'match' : 'ready', press: () => {
    if (captain || typeof model.SendTTrankReady !== 'function') return false;
    model.SendTTrankReady();
    return true;
  } };
}

export function resultControl(windows, top) {
  for (const [name, methods] of resultWindows) {
    const node = read(() => windows.GetInstanceWindow(name));
    if (!mounted(node) || (top && top !== node && top.modal !== false) ||
        !node.gameResult || node.loading || node.isClosing || node.closeing) continue;
    const method = methods.find(key => typeof node[key] === 'function');
    if (method) return { name, node, method };
  }
  return null;
}
