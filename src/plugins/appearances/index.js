import { APPEARANCES_ICON } from '../../ui/plugin-icons.js';
export { createController, RECORD_LIMIT } from './controller.js';
import { activate } from './panel.js';
export { activate };
export const manifest = { id: 'appearances', name: '出框与胜率统计', version: '0.4.53', apiVersion: 1, contractVersion: 1,
  releaseNotes: '战绩贡献默认关闭。已参与匿名或公开统计的玩家，在工具箱看到全桌完整阵容时，会向统计服务一并上传各座位实际出战的武将、位置或身份和胜负，不含他人的昵称、游戏 ID 或候选武将。阵容不完整时只上传本人的有效战绩。可随时在「战绩贡献设置」停止参与。', minCoreVersion: '0.6.346', categories: ['info'], icon: APPEARANCES_ICON, priority: 32000,
  description: '统计排位、斗地主、单骑出框与胜率' };
export default { manifest, activate };
