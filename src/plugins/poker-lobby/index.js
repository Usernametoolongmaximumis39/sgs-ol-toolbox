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
  version: '0.3.113',
  apiVersion: 1,
  contractVersion: 1,
  minCoreVersion: '0.6.272',
  description: '斗地主大厅、实战牌桌与历史录像',
  releaseNotes: '修复经典版历史战绩缺少三国斗地主录像的问题。大厅显示禁赛倒计时，禁赛期间暂停匹配。云端玄算可手动补交 .sip 录像，确认同步历史后会上传武将累计场次、胜场和最多 1000 个历史局号。连打会消耗欢乐豆和额度。',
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
  const automation = createPokerAutoTrustee(ctx, lobby);
  const advisor = createAdvisor(ctx, () => automation.view().busy);
  const replay = createPokerReplay(ctx, lobby);
  const getActivityMode = installPokerActivityEntry(ctx, lobby.open);
  const training = createTraining?.(ctx, { lobby, automation, advisor, getActivityMode });
  installPokerLiveTable(ctx, lobby, automation, advisor, training);
  installPokerHistory(ctx, replay.playBytes);
  registerPokerToolsPanel(ctx, lobby, automation, getActivityMode, createTraining ? undefined : advisor);
  return training;
}

export default { manifest, activate };
