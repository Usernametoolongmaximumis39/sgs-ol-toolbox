import { APPEARANCES_ICON } from '../../ui/plugin-icons.js';
export { createController, RECORD_LIMIT } from './controller.js';
import { activate } from './panel.js';
export { activate };
export const manifest = { id: 'appearances', name: '出框与胜率统计', version: '0.4.52', apiVersion: 1, contractVersion: 1,
  releaseNotes: '改进自愿贡献战绩的开启流程和提示时机。主动选择公开贡献后，符合条件的战绩会上传至战绩统计服务。', minCoreVersion: '0.6.346', categories: ['info'], icon: APPEARANCES_ICON, priority: 32000,
  description: '统计排位、斗地主、单骑出框与胜率' };
export default { manifest, activate };
