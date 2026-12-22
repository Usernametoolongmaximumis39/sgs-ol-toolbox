// Separate entry for the local, pinned training browser only. No market imports it.
import { manifest as standard, startPoker } from './index.js';
import { createPokerTraining } from './training.js';
import { createPokerAdvisor as createTrainingAdvisor } from './live/training-advisor.js';

const manifest = { ...standard, version: standard.version + '-training.2',
  description: '训练专窗 · 本机模型实战和本局录像回收' };
let current;
function activate(ctx) {
  const session = current = startPoker(ctx, createPokerTraining, createTrainingAdvisor);
  ctx.scope.add(() => { if (current === session) current = null; });
}
function connectTraining(adapter) {
  return current?.connect(adapter) === true;
}
export default { manifest, activate, connectTraining };
