import { mountWorkspace } from '../../ui/studio/mount.js';

export const manifest = {
  id: 'studio',
  name: '新版座舱',
  version: '0.1.0',
  apiVersion: 1,
  contractVersion: 1,
  minCoreVersion: '0.7.103',
  description: '整合功能搜索、常用入口、悬浮信息窗和按账号保存的布局。',
  releaseNotes: '提供新版座舱、工作台与布局编辑。停用后使用基础面板，保留已有布局。主动连接本地服务时会共享所选信息。',
  icon: { paths: ['M3 4h18v16H3z', 'M3 9h18M10 9v11M13 13h5M13 16h3'] },
  priority: 100,
  categories: [],
};

export default {
  manifest,
  activate(ctx) {
    // Non-interactive hosts (including scheduled jobs) have no HUD to extend.
    ctx.mountStudio?.(mountWorkspace);
  },
};
