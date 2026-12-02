import { renderNotebook } from './notebook.js';

export const manifest = {
  id: 'invite-bind',
  name: '互绑笔记',
  version: '0.3.5',
  apiVersion: 1,
  contractVersion: 1,
  minCoreVersion: '0.6.185',
  description: '周年臻礼本地绑定码笔记，保留每日标记和绑定历史。',
  releaseNotes: '排除自己的绑定码，保留标记和撤销时的键盘焦点，修复旧版 Chromium 卸载后的监听器清理。',
  icon: 'gift',
  priority: 46000,
  categories: ['tools'],
};

export default {
  manifest,
  activate(ctx) {
    ctx.ui.registerPanel({
      id: 'main',
      category: 'tools',
      render: container => renderNotebook(ctx, container),
    });
  },
};
