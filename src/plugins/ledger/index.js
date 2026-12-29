import { LEDGER_ICON } from '../../ui/plugin-icons.js';
import { createController } from './controller.js';
import { renderPanel, renderAlerts, openDetails } from './ui.js';
import { todayRange } from './daily.js';
import { createWishProgress } from './wish-progress/native.js';
import { createBagEnhancements } from './bag.js';
import { createKnotRate } from './knot-rate.js';
export const manifest = { id: 'ledger', name: '账本', version: '0.3.51', apiVersion: 1, contractVersion: 1,
  releaseNotes: '原版截图会暂时隐藏背包附加标记和祈福进度等提示，保留原有物品排序。', minCoreVersion: '0.7.0', categories: ['info'], icon: LEDGER_ICON, priority: 30000,
  description: '余额收支、祈愿、背包与心愿进度' };
export function activate(ctx) { const controller = createController(ctx); renderAlerts(ctx, controller); controller.load();
  const changed = ctx.ui.registerInfoSource?.({
    read(request) {
      if (request === 'refresh') controller.refreshOnOpen();
      return controller.daily();
    },
    inventorySize: () => controller.inventorySize(),
    ...(ctx.core?.distribution === 'dev' && { localArchive: controller.localArchive }),
    details(owner) {
      if (!owner || ctx.scope.closed || owner !== ctx.native.account().id) return false;
      openDetails(ctx, controller, { ...todayRange(), item: '100016', owner });
      return true;
    }
  });
  if (changed) ctx.scope.add(controller.subscribe(changed));
  const assetsChanged = ctx.ui.registerAssetOverview?.({
    read: () => controller.assets(),
    details(owner, id) {
      if (!owner || ctx.scope.closed || owner !== ctx.native.account().id) return false;
      const view = controller.assets();
      if (view.status !== 'ok' || id != null && !view.items.some(item => item.id === id)) return false;
      openDetails(ctx, controller, { ...todayRange(), item: id == null ? '' : String(id), owner });
      return true;
    }
  });
  if (assetsChanged) ctx.scope.add(controller.subscribe(assetsChanged));
  createBagEnhancements(ctx);
  createKnotRate(ctx, controller.knotBalance);
  const wish = createWishProgress(ctx);
  ctx.ui.registerPanel({ id: 'main', category: 'info', render: container => renderPanel(ctx, container, controller, wish) }); }
export default { manifest, activate, recordOnly(ctx) { createController(ctx, { recordOnly: true }); } };
