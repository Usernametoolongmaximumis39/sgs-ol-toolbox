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
  version: '0.3.108',
  apiVersion: 1,
  contractVersion: 1,
  minCoreVersion: '0.6.272',
  description: '斗地主大厅、实战牌桌与历史录像',
  releaseNotes: '云端玄算支持两字母绑定码，可手动联网刷新整数额度。开启云端连打会上传三席用户码、本席手牌、公开操作、匹配分、用卡、余额、结算和整局录像，连打和托管会消耗欢乐豆及额度。',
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
