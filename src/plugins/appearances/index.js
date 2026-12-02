import { APPEARANCES_ICON } from '../../ui/plugin-icons.js';
export { createController, RECORD_LIMIT } from './controller.js';
import { activate } from './panel.js';
export { activate };
export const manifest = { id: 'appearances', name: '出框与胜率统计', version: '0.4.51', apiVersion: 1, contractVersion: 1,
  releaseNotes: "改进战绩补收与同步。在绑定支持补收的私有服务器后，工具箱可在大厅向游戏官方查询最近七天的战绩和录像，尝试补齐出框，并将已核实的战绩和出框同步至该服务器。", minCoreVersion: '0.6.346', categories: ['info'], icon: APPEARANCES_ICON, priority: 32000,
  description: '统计排位、斗地主、单骑出框与胜率' };
export default { manifest, activate };
