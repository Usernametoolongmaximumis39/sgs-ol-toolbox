import { createAutoInviteBind } from './automatic.js';
import { renderNotebook } from './notebook.js';

export const manifest = {
  id: 'invite-bind',
  name: '互绑笔记',
  version: '0.3.3',
  apiVersion: 1,
  contractVersion: 1,
  minCoreVersion: '0.6.185',
  description: '周年臻礼自动互绑和本地绑定码笔记。',
  releaseNotes: '首次投稿。支持在线玩家自动配对、提交和回绑，并兼容预览版的本地设置。',
  icon: 'gift',
  priority: 46000,
  categories: ['tools'],
};

const SERVICE_ORIGIN = 'https://sgs-toolbox-invite-bind.1062078978.workers.dev';

export default {
  manifest,
  activate(ctx) {
    const renderAutomatic = createAutoInviteBind(ctx, SERVICE_ORIGIN);
    ctx.ui.registerPanel({
      id: 'main',
      category: 'tools',
      render(container) {
        const cleanupAutomatic = renderAutomatic(container);
        try {
          const cleanupNotebook = renderNotebook(ctx, container);
          return () => {
            try { cleanupAutomatic(); }
            finally { cleanupNotebook(); }
          };
        } catch (error) {
          cleanupAutomatic();
          throw error;
        }
      },
    });
  },
};
