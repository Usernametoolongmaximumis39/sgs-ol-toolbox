import { APPEARANCES_ICON } from '../../ui/plugin-icons.js';
export { createController, RECORD_LIMIT } from './controller.js';
import { activate } from './panel.js';
export { activate };
export const manifest = { id: 'appearances', name: '出框与胜率统计', version: '0.4.54', apiVersion: 1, contractVersion: 1,
  releaseNotes: "修复部分斗地主战绩贡献无法识别已观察到的完整阵容的问题。已参与统计且阵容完整时，会连同本人战绩上传全桌实际出战武将、身份和胜负。参与默认关闭，可在「战绩贡献设置」中随时停止。", minCoreVersion: '0.6.346', categories: ['info'], icon: APPEARANCES_ICON, priority: 32000,
  description: '统计排位、斗地主、单骑出框与胜率' };
export default { manifest, activate };
