import { APPEARANCES_ICON } from '../../ui/plugin-icons.js';
export { createController } from './controller.js';
import { activate } from './panel.js';
export { activate };
export const manifest = { id: 'appearances', name: '出框与胜率统计', version: '0.4.59', apiVersion: 1, contractVersion: 1,
  releaseNotes: '调整录像下载间隔，连接暂时不可用时稍后重试，重新绑定后也保留下载间隔。', minCoreVersion: '0.6.346', categories: ['info'], icon: APPEARANCES_ICON, priority: 32000,
  description: '统计排位、斗地主、单骑出框与胜率' };
export default { manifest, activate };
