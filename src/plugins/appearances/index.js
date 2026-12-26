import { table as initialState, reduceTable as reduce } from '../../shared/table-journal.js';
import { APPEARANCES_ICON } from '../../ui/plugin-icons.js';
import { createController } from './controller.js';
export { createController };
import { activate } from './panel.js';
export { activate };
export const manifest = { id: 'appearances', name: '出框与胜率统计', version: '0.4.67', apiVersion: 1, contractVersion: 1,
  journalEvents: ['ClientLoginRep','MsgGamePlayCardNtf','MsgGameTurnNtf','SmsgGameSetCharacter','GsCGuoZhanSetCharacter',
    'SmsgGamePlayerDead','MsgGameOver','ClientLeavetableRep','toolbox:snapshot','toolbox:gap'],
  releaseNotes: '支持查看同场记录和设置武将胜场目标。改善战绩查看与导出，导出包含当前账号全部本机记录。参与战绩贡献时会向服务器上传对局资料，受上传权限控制。', minCoreVersion: '0.6.346', categories: ['info'], icon: APPEARANCES_ICON, priority: 32000,
  description: '统计排位、斗地主、单骑出框与胜率' };
export default { manifest, initialState, reduce, activate, recordOnly(ctx) { createController(ctx, { recordOnly: true }); } };
