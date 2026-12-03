import { createAutoInviteBind } from './automatic.js';
import { renderNotebook } from './notebook.js';

export const manifest = {
  id: 'invite-bind',
  name: '互绑笔记',
  version: '0.4.2',
  apiVersion: 1,
  contractVersion: 1,
  minCoreVersion: '0.6.185',
  description: '周年臻礼本地绑定码笔记，可自愿加入私有队列，按净贡献优先补绑。',
  releaseNotes: '贡献队列预填已部署的私有服务地址，支持切换到组织者提供的服务。',
  icon: 'gift',
  priority: 46000,
  categories: ['tools'],
};

export default {
  manifest,
  activate(ctx) {
    const renderQueue = createAutoInviteBind(ctx, 'https://sgs-toolbox-contribution-queue.1062078978.workers.dev');
    ctx.ui.registerPanel({
      id: 'main',
      category: 'tools',
      render(container) {
        const cleanupNotes = renderNotebook(ctx, container);
        const details = ctx.document.createElement('details');
        const summary = ctx.document.createElement('summary');
        summary.textContent = '贡献排队互助';
        const content = ctx.document.createElement('div');
        details.append(summary, content);
        container.append(details);
        const cleanupQueue = renderQueue(content);
        return () => { cleanupQueue(); details.remove(); cleanupNotes(); };
      },
    });
  },
};
