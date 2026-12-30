import { table as initialState, reduceTable as reduce } from '../../shared/table-journal.js';
import { APPEARANCES_ICON } from '../../ui/plugin-icons.js';
import { createController } from './controller.js';
export { createController };
import { activate } from './panel.js';
export { activate };
export const manifest = { id: 'appearances', name: '出框与胜率统计', version: '0.4.71', apiVersion: 1, contractVersion: 1,
  journalEvents: ['ClientLoginRep','MsgGamePlayCardNtf','MsgGameTurnNtf','SmsgGameSetCharacter','GsCGuoZhanSetCharacter',
    'SmsgGamePlayerDead','MsgGameOver','ClientLeavetableRep','toolbox:snapshot','toolbox:gap'],
  releaseNotes: '战绩贡献设置新增「对局研习台」。经单独同意后，可上传山河图、排位和斗地主战绩，另选 AI 训练。原武将胜率统计的选择不变。', minCoreVersion: '0.6.346', categories: ['info'], icon: APPEARANCES_ICON, priority: 32000,
  description: '统计排位、斗地主、单骑出框与胜率' };
export default { manifest, initialState, reduce, activate, recordOnly(ctx) { createController(ctx, { recordOnly: true }); } };
