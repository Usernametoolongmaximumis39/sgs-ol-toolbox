import { APPEARANCES_ICON } from '../../ui/plugin-icons.js';
export { createController } from './controller.js';
import { activate } from './panel.js';
export { activate };
export const manifest = { id: 'appearances', name: '出框与胜率统计', version: '0.4.58', apiVersion: 1, contractVersion: 1,
  releaseNotes: "改进本机出框与战绩的保存和读取，保留更多历史对局并显示保存状态。与已绑定服务器同步时分批传输新增记录。开启战绩贡献后，上传未完成时会提示并自动重试。", minCoreVersion: '0.6.346', categories: ['info'], icon: APPEARANCES_ICON, priority: 32000,
  description: '统计排位、斗地主、单骑出框与胜率' };
export default { manifest, activate };
