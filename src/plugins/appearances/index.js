import { table as initialState, reduceTable as reduce } from '../../shared/table-journal.js';
import { APPEARANCES_ICON } from '../../ui/plugin-icons.js';
import { createController } from './controller.js';
export { createController };
import { activate } from './panel.js';
export { activate };
export const manifest = { id: 'appearances', name: '出框与胜率统计', version: '0.4.69', apiVersion: 1, contractVersion: 1,
  journalEvents: ['ClientLoginRep','MsgGamePlayCardNtf','MsgGameTurnNtf','SmsgGameSetCharacter','GsCGuoZhanSetCharacter',
    'SmsgGamePlayerDead','MsgGameOver','ClientLeavetableRep','toolbox:snapshot','toolbox:gap'],
  releaseNotes: '空闲补收改用游戏战绩查询缺少的录像。查询需联网，主动参与战绩贡献时仍会向服务器上传对局资料。', minCoreVersion: '0.6.346', categories: ['info'], icon: APPEARANCES_ICON, priority: 32000,
  description: '统计排位、斗地主、单骑出框与胜率' };
export default { manifest, initialState, reduce, activate, recordOnly(ctx) { createController(ctx, { recordOnly: true }); } };
