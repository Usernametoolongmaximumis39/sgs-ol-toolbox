import { APPEARANCES_ICON } from '../../ui/plugin-icons.js';
export { createController, RECORD_LIMIT } from './controller.js';
import { activate } from './panel.js';
export { activate };
export const manifest = { id: 'appearances', name: '出框与胜率统计', version: '0.4.50', apiVersion: 1, contractVersion: 1,
  releaseNotes: "改进官方历史战绩补收。绑定支持此功能的私有服务器并同步后，工具箱会在大厅向游戏官方查询最近七日战绩和录像，尝试补齐缺少的出框。已核实的战绩和关联出框可同步至所绑定的服务器。", minCoreVersion: '0.6.346', categories: ['info'], icon: APPEARANCES_ICON, priority: 32000,
  description: '统计排位、斗地主、单骑出框与胜率' };
export default { manifest, activate };
