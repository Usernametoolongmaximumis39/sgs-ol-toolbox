import { LEDGER_ICON } from '../../ui/plugin-icons.js';
import { createController } from './controller.js';
import { renderPanel, renderAlerts } from './ui.js';
import { createWishProgress } from './wish-progress/native.js';
import { createBagEnhancements } from './bag.js';
import { createKnotRate } from './knot-rate.js';
export const manifest = { id: 'ledger', name: '账本', version: '0.3.31', apiVersion: 1, contractVersion: 1,
  releaseNotes: '在支持的祈愿台显示当前期的如意结出节率，根据现有如意结余额、兑换记录和祈愿次数计算。资料未齐时会提示等待或打开商店，查看出节率无需消耗道具。', minCoreVersion: '0.6.185', categories: ['info'], icon: LEDGER_ICON, priority: 30000,
  description: '余额收支、祈愿、背包与心愿进度' };
export function activate(ctx) { const controller = createController(ctx); renderAlerts(ctx, controller); controller.load();
  createBagEnhancements(ctx);
  createKnotRate(ctx, controller.knotBalance);
  createWishProgress(ctx);
  ctx.ui.registerPanel({ id: 'main', category: 'info', render: container => renderPanel(ctx, container, controller) }); }
export default { manifest, activate };
