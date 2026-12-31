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
  version: '0.3.131',
  apiVersion: 1,
  contractVersion: 1,
  minCoreVersion: '0.7.96',
  description: '斗地主大厅、实战牌桌与历史录像',
  releaseNotes: '修正刚烈误选手牌和多选技能拖动时选中禁用牌的问题。改进叫抢顺序、底牌归属和技能出牌记录，信息不足时玄算不再猜测叫抢阶段。',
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
