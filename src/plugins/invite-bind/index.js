import { createAutoInviteBind } from './automatic.js';
import { renderNotebook } from './notebook.js';

export const manifest = {
  id: 'invite-bind',
  name: '互绑笔记',
  version: '0.3.4',
  apiVersion: 1,
  contractVersion: 1,
  minCoreVersion: '0.6.185',
  description: '周年臻礼本地绑定码笔记，保留每日标记和绑定历史。',
  releaseNotes: '修复跨午夜刷新、删除后绑定历史、面板表单样式和监听器清理。公开自动互绑等待接入归属验证。',
  icon: 'gift',
  priority: 46000,
  categories: ['tools'],
};

export default {
  manifest,
  activate(ctx) {
    const renderAutomatic = createAutoInviteBind(ctx);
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
