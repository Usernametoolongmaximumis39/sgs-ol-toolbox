import { regularIndex, extendedIndex, pages, regularPreview, extendedPreview, backAsset } from './resources.js';

export function registerGoldenCardStyles(ctx) {
  // The extended set reuses the first five sheets. Only one back is registered.
  ctx.cardStyles.register({
    id: 'card-styles-extra.golden', name: '黄金 · 常用 135', backName: '黄金 · 祥云',
    atlas: {
      index: regularIndex, pages: pages.slice(0, 5), pixelRatio: 3,
      preview: 'Sha', previewAsset: regularPreview, backAsset,
      source: '黄金常用版收录 135 张。首次选用约 32.2 MiB。祥云卡背可单独下载，约 18.9 KiB。素材由 dafeiyu-6668 在 GitHub 独立托管，插画由 AI 辅助制作。',
    },
  });
  ctx.cardStyles.register({
    id: 'card-styles-extra.golden-extended', name: '黄金 · 扩展 221',
    atlas: {
      index: extendedIndex, pages, pixelRatio: 3,
      preview: 'AoZhanShaShan', previewAsset: extendedPreview,
      source: '黄金扩展版包含常用版及 86 张特殊牌图，共 221 张。首次选用约 54.3 MiB。素材由 dafeiyu-6668 在 GitHub 独立托管，插画由 AI 辅助制作。',
    },
  });
}
