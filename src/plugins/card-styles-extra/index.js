import { registerGoldCardStyles } from './gold/index.js';
import { registerGoldenCardStyles } from './golden/index.js';
import { registerYjcmCardStyles } from './yjcm/index.js';
import { registerDafeiyuCardStyles } from './dafeiyu/index.js';

export const manifest = {
  id: 'card-styles-extra', name: '卡面卡背拓展', version: '0.1.6',
  apiVersion: 1, contractVersion: 1, minCoreVersion: '0.6.411', categories: [],
  icon: { paths: [
    'M10.5 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4',
    'M6 6.5h8v3.5M6 6.5v11h4',
    'M20.5 10.5a1.6 1.6 0 0 1 0 2.3l-4.7 4.7-2.3-2.3 4.7-4.7a1.6 1.6 0 0 1 2.3 0Z',
    'M13.5 15.2c-1.5.5-2.1 1.7-2.5 3.3 1.8 0 3.3-.6 4.8-1',
  ] }, priority: 50090,
  description: '金色底纹、黄金、一将成名及大肥鱼卡面卡背',
  releaseNotes: '新增黄金常用 135、扩展 221 和独立祥云卡背。选用或查看图鉴时按需从 GitHub 的 dafeiyu-6668/sgs-golden-cards 下载，仅本机可见。新版核心可在「素材检查」一次补齐整套约 54.4 MiB，并支持独立卡背和小预览。',
};

export function activate(ctx) {
  registerGoldCardStyles(ctx);
  registerYjcmCardStyles(ctx);
  registerDafeiyuCardStyles(ctx);
  registerGoldenCardStyles(ctx);
}

export default { manifest, activate };
