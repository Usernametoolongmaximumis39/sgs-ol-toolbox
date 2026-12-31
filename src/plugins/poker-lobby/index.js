import { createNativeLobby } from './native-lobby.js';
import { registerPokerToolsPanel } from './tools-panel.js';
import { installPokerActivityEntry } from './activity-entry.js';
import { installPokerHistory } from './native-history.js';
import { createPokerReplay } from './replay/controller.js';
import { installPokerLiveTable } from './live/native-table.js';
import { createGameAdvisor } from './live/local-advisor.js';
import { POKER_LOBBY_ICON } from '../../ui/plugin-icons.js';

export const manifest = {
  id: 'poker-lobby',
  name: '三国斗地主',
  version: '0.3.132',
  apiVersion: 1,
  contractVersion: 1,
  minCoreVersion: '0.7.96',
  description: '斗地主大厅、实战牌桌与历史录像',
  releaseNotes: '修正重连后手牌信息和出牌记录的衔接。后续补亮的牌会更新到原记录，新增记录时减少列表重复刷新。',
  icon: POKER_LOBBY_ICON,
  priority: 65535,
  categories: ['tools'],
};

export function activate(ctx) {
  startPoker(ctx);
}

// The dedicated training entry continues to supply its own advisor.
export function startPoker(ctx, createTraining, createAdvisor = createGameAdvisor) {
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
