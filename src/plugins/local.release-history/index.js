import { createReleaseHistory } from '../../ui/release-history.js';
import { releaseHistory } from '../../ui/release-history-data.js';
import { baselines, changeTypes } from '../../ui/release-history-model.js';

export const manifest = {
  id: 'local.release-history', name: '更新日志', version: '1.1.0',
  apiVersion: 1, contractVersion: 1, minCoreVersion: '0.6.510',
  categories: ['info'], icon: 'info', priority: 5000,
  description: '打开「信息 → 更新日志」，查看本版比上一正式版新增、修复和优化了什么。',
  releaseNotes: '首页按新增、修复和优化列出本版变化、使用入口及注意事项。历史版本对比和搜索可展开查看。点「同步日志」才从 GitHub 读取公开说明。',
};

export function activate(ctx) {
  const current = ctx.core?.version || '';
  const mount = createReleaseHistory(ctx.window, current);
  if (current && ctx.settings) {
    const last = ctx.settings.get('lastCoreVersion', '');
    if (last !== current) {
      ctx.settings.set('lastCoreVersion', current);
      const release = releaseHistory.find(row => row.version === current);
      if (release && baselines(releaseHistory, current).includes(last)) {
        const summary = changeTypes.map(kind => {
          const count = release.items.filter(item => item[0] === kind).length;
          return count ? kind + ' ' + count + ' 项' : '';
        }).filter(Boolean).join('、');
        ctx.notify?.('工具箱 ' + current + ' 本版' + summary + '，详见「信息 → 更新日志」。');
      }
    }
  }
  ctx.ui.registerPanel({
    id: 'history',
    render(container) {
      return ctx.scope.add(mount(container, { inline: true }));
    },
  });
}

export default { manifest, activate };
