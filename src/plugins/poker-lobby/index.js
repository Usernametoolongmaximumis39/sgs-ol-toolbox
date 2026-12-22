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
  version: '0.3.104',
  apiVersion: 1,
  contractVersion: 1,
  minCoreVersion: '0.6.272',
  description: '斗地主大厅、实战牌桌与历史录像',
  releaseNotes: '修复结算窗关闭后连打停止，新增本次战绩、逐局流水及洗豆率。首次确认后在当前设备记住该用户码，更新或重新登录后可恢复。连接后点匹配自动连打，点停止或额度用完后不再开局。开启后自动读取当前用户码配对，发送三席用户码、本席手牌、公开操作、匹配分、用卡和本席余额与结算，自动获取并提交整局录像供抽查，可补交录像。接管会正常消耗欢乐豆。',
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
