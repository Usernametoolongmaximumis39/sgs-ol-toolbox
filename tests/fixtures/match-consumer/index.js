import { attachMatchStats } from '../../../src/shared/stats/index.js';

// Test-only package using an existing capability profile. No release pin.
const manifest = {
  id: 'appearances', version: '0.4.70', apiVersion: 1, contractVersion: 1, minCoreVersion: '0.7.131',
  name: '接入测试', categories: ['tools'], priority: 32000, journalEvents: [],
  description: '测试原生插件的统计会话生命周期', releaseNotes: '验证统计面板的加载和卸载。',
  icon: { paths: ['M4 4H20V20H4Z'] },
};

export default {
  manifest,
  activate(ctx) {
    const stats = attachMatchStats(ctx);
    if (!stats || attachMatchStats(ctx)) throw Error('expected one session');
    ctx.ui.registerPanel({ id: 'records', category: 'tools', title: '云端统计', render: stats.mount });
  },
};
