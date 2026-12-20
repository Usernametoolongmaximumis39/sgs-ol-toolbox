import { createNativeLobby } from './native-lobby.js';
import { registerPokerToolsPanel } from './tools-panel.js';
import { installPokerActivityEntry } from './activity-entry.js';
import { installPokerHistory } from './native-history.js';
import { createPokerReplay } from './replay/controller.js';
import { installPokerLiveTable } from './live/native-table.js';
import { createPokerAdvisor } from './live/model-advisor.js';
import { createPokerAutoTrustee } from './auto-trustee.js';
import { POKER_LOBBY_ICON } from '../../ui/plugin-icons.js';

export const manifest = {
  id: 'poker-lobby',
  name: '三国斗地主',
  version: '0.3.94',
  apiVersion: 1,
  contractVersion: 1,
  minCoreVersion: '0.6.272',
  description: '斗地主大厅、实战牌桌与历史录像',
  releaseNotes: '可连接模型查看建议，开启后会向所选服务发送本人手牌和公开局面。可选接管一局，自动选将、叫抢和出牌，正常消耗欢乐豆，抢地主可能增加损失。调整牌桌资料和录像显示。',
  icon: POKER_LOBBY_ICON,
  priority: 65535,
  categories: ['tools'],
};

export function activate(ctx) {
  startPoker(ctx);
}

// An optional adapter is supplied only by the dedicated local training entry.
// Market builds bind neither a controller nor an external transport.
export function startPoker(ctx, createTraining) {
  const lobby = createNativeLobby(ctx);
  const automation = createPokerAutoTrustee(ctx, lobby);
  const advisor = createPokerAdvisor(ctx, () => automation.view().busy);
  const replay = createPokerReplay(ctx, lobby);
  const getActivityMode = installPokerActivityEntry(ctx, lobby.open);
  const training = createTraining?.(ctx, { lobby, automation, advisor, getActivityMode });
  installPokerLiveTable(ctx, lobby, automation, advisor, training);
  installPokerHistory(ctx, replay.playBytes);
  registerPokerToolsPanel(ctx, lobby, automation, getActivityMode, advisor);
  return training;
}

export default { manifest, activate };
