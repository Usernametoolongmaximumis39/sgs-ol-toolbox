import { LEDGER_ICON } from '../../ui/plugin-icons.js';
import { createController } from './controller.js';
import { renderPanel, renderAlerts } from './ui.js';
import { createWishProgress } from './wish-progress/native.js';
import { createBagEnhancements } from './bag.js';
import { createKnotRate } from './knot-rate.js';
export const manifest = { id: 'ledger', name: '账本', version: '0.3.42', apiVersion: 1, contractVersion: 1,
  releaseNotes: '导出账本流水时检查文件权限。已绑定同步服务时仍会上传账号资料、余额和流水。', minCoreVersion: '0.6.185', categories: ['info'], icon: LEDGER_ICON, priority: 30000,
  description: '余额收支、祈愿、背包与心愿进度' };
export function activate(ctx) { const controller = createController(ctx); renderAlerts(ctx, controller); controller.load();
  createBagEnhancements(ctx);
  createKnotRate(ctx, controller.knotBalance);
  createWishProgress(ctx);
  ctx.ui.registerPanel({ id: 'main', category: 'info', render: container => renderPanel(ctx, container, controller) }); }
export default { manifest, activate, recordOnly(ctx) { createController(ctx, { recordOnly: true }); } };
