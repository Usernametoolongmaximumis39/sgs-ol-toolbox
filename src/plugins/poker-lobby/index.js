import { createNativeLobby } from './native-lobby.js';
import { registerPokerToolsPanel } from './tools-panel.js';
import { installPokerActivityEntry } from './activity-entry.js';
import { installPokerHistory } from './native-history.js';
import { createPokerReplay } from './replay/controller.js';
import { installPokerLiveTable } from './live/native-table.js';
import { createPokerAdvisor } from './live/model-advisor.js';
import { POKER_LOBBY_ICON } from '../../ui/plugin-icons.js';

export const manifest = {
  id: 'poker-lobby',
  name: '三国斗地主',
  version: '0.3.114',
  apiVersion: 1,
  contractVersion: 1,
  minCoreVersion: '0.6.272',
  description: '斗地主大厅、实战牌桌与历史录像',
  releaseNotes: '移除一键托管。云端玄算可在匹配前选择 A、B、C 模型，默认 B。累计刷豆满 1 万，每日签到可领 50 额度，在线刷豆也计入，原高档保留。开启后会上传对局信息和录像，连打会消耗欢乐豆和额度。',
  icon: POKER_LOBBY_ICON,
  priority: 65535,
  categories: ['tools'],
};

export function activate(ctx) {
  startPoker(ctx);
}

// An optional adapter is supplied only by the dedicated local training entry.
// Market builds bind neither a controller nor an external transport.
export function startPoker(ctx, createTraining, createAdvisor = createPokerAdvisor) {
  const lobby = createNativeLobby(ctx);
  const advisor = createAdvisor(ctx);
  const replay = createPokerReplay(ctx, lobby);
  const getActivityMode = installPokerActivityEntry(ctx, lobby.open);
  const training = createTraining?.(ctx, { lobby, advisor, getActivityMode });
  installPokerLiveTable(ctx, lobby, undefined, advisor, training);
  installPokerHistory(ctx, replay.playBytes);
  registerPokerToolsPanel(ctx, lobby, getActivityMode, createTraining ? undefined : advisor);
  return training;
}

export default { manifest, activate };
