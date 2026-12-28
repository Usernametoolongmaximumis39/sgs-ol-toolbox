import { initPlans } from '../../ui/studio/ui-plans.js';

export const manifest = {
  id: 'studio',
  name: '新版座舱',
  version: '0.1.1',
  apiVersion: 1,
  contractVersion: 1,
  minCoreVersion: '0.7.106',
  description: '在中枢之外，提供平显、侧轨、母港和双域四套座舱形态。',
  releaseNotes: '可在中枢、平显、侧轨、母港和双域之间切换。停用后回到中枢，再启用可恢复上次选择。',
  icon: { paths: ['M3 4h18v16H3z', 'M3 9h18M10 9v11M13 13h5M13 16h3'] },
  priority: 100,
  categories: [],
};

export default {
  manifest,
  activate(ctx) {
    ctx.mountStudioPlans?.(initPlans);
  },
};
