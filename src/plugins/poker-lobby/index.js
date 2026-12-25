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
  version: '0.3.120',
  apiVersion: 1,
  contractVersion: 1,
  minCoreVersion: '0.6.272',
  description: '斗地主大厅、实战牌桌与历史录像',
  releaseNotes: '云端连打改进蛊惑、节命、丰姿、严整等技能处理。待交录像会从本账号游戏缓存或官方服务自动补交，可查看进度，无需手选文件。云端推理需更新到 0.3.120，启用后会上传对局信息和完整录像，连打会消耗欢乐豆和额度。',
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
