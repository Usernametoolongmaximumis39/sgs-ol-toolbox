import { initPlans } from '../../ui/studio/ui-plans.js';
import { mountWorkspace } from '../../ui/studio/mount.js';

export const manifest = {
  id: 'studio',
  name: '新版座舱',
  version: '0.1.3',
  apiVersion: 1,
  contractVersion: 1,
  minCoreVersion: '0.7.107',
  description: '提供功能搜索、常用入口、信息窗、工作台和多套座舱形态。',
  releaseNotes: '新版座舱的管理页和搜索支持找到「截图」设置，可切换截图时是否还原游戏原貌。',
  icon: { paths: ['M3 4h18v16H3z', 'M3 9h18M10 9v11M13 13h5M13 16h3'] },
  priority: 100,
  categories: [],
};

export default {
  manifest,
  activate(ctx) {
    ctx.mountStudioWorkspace?.(options => mountWorkspace({ ...options, initPlans }));
  },
};
