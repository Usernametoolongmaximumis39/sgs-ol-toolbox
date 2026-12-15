import { root, regularIndex, extendedIndex, pages } from './resources.js';
import { regularPreview, extendedPreview, backImage } from './previews.js';

export function registerGoldenCardStyles(ctx) {
  const resource = ctx.core?.distribution === 'dev'
    ? spec => ({ ...spec, url: spec.url.replace(root, 'http://127.0.0.1:17321/') })
    : spec => spec;
  const sheets = pages.map(resource);

  // Each index contains only the exact ResNames for its edition. The two sets
  // share five pages, and only one registration is needed for the common back.
  ctx.cardStyles.register({
    id: 'card-styles-extra.golden', name: '黄金 · 常用 135', backName: '黄金 · 祥云',
    atlas: {
      index: resource(regularIndex), pages: sheets.slice(0, 5), pixelRatio: 3,
      preview: 'Sha', previewImage: regularPreview, backImage,
      source: '黄金常用卡面，收录 135 张，涵盖军争、衍生装备、山河图和部分活动牌。由 dafeiyu-6668 提供，插画由 AI 辅助制作。',
    },
  });
  ctx.cardStyles.register({
    id: 'card-styles-extra.golden-extended', name: '黄金 · 扩展 221',
    atlas: {
      index: resource(extendedIndex), pages: sheets, pixelRatio: 3,
      preview: 'AoZhanShaShan', previewImage: extendedPreview,
      source: '黄金扩展卡面，包含常用版及 86 张其他模式与特殊卡面，共 221 张。由 dafeiyu-6668 提供，插画由 AI 辅助制作。',
    },
  });
}
