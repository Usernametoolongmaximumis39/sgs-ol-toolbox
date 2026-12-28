import { createRunner } from '../../shared/shanhe-run/controller.js';
import { mountRunner } from '../../shared/shanhe-run/panel.js';
import { describe } from '../../shared/shanhe-run/native.js';

export const manifest = {
  id: 'shanhe-run', name: '山河图挂机', version: '0.2.19', apiVersion: 1, contractVersion: 1,
  minCoreVersion: '0.6.532', icon: 'automation', priority: 21100, categories: ['automation'],
  description: '单人山河图 4.1 V0031，选五阶、主动出牌、搭配战法与技能、处理已识别的免费收妖。实战手动开始，会消耗挑战次数。支持离线推演。',
  releaseNotes: '可在「自动」中手动开始单人山河图挂机，也可离线推演。实战会消耗挑战次数或体力，刷新武将会消耗换将卡。遇到付费提示请手动核对，自动操作有账号风险。',
};

export function activate(ctx) {
  const runner = createRunner(ctx);
  runner.version = manifest.version;
  runner.describe = () => describe(ctx);
  ctx.ui.registerPanel({
    id: 'main', category: 'automation', priority: manifest.priority,
    render(container) {
      return ctx.scope.add(mountRunner(container, runner));
    },
  });
}

export default { manifest, activate };
