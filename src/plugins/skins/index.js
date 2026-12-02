import { SKINS_ICON } from '../../ui/plugin-icons.js';
import { createSkinDownload } from './download.js';
import { createNativeSkins, openNativeSkinWindow } from './native.js';
import { createLocalSkins } from './local.js';
import { createMatchSkinSelector } from './match-selector.js';
import { renderSkinPanel } from './panel.js';
import { createYjcmPicker } from './yjcm-picker.js';
import { createGeneralSkinsEntry } from './general-skins-entry.js';
import { createFormPicker } from './form-picker.js';
import { registerSkinBackgroundMotion } from './background-motion.js';
export default {
  manifest: { id: 'skins', name: '皮肤管理', version: '0.4.124', apiVersion: 1, contractVersion: 1,
  releaseNotes: '改进对局内的换肤面板和皮肤品质标识，支持从游戏原生语音中为技能和阵亡选择台词。外观和替换语音仅在本机生效，素材可能需要联网加载。',
    minCoreVersion: '0.6.206', categories: ['tools'], icon: SKINS_ICON, priority: 30000,
    description: '皮肤收藏、原图下载与本地换肤' },
  activate(ctx) {
    const native = createNativeSkins(ctx), refreshDownload = createSkinDownload(ctx), local = createLocalSkins(ctx);
    registerSkinBackgroundMotion(ctx, local);
    const openForms = createFormPicker(ctx);
    const openYjcm = createYjcmPicker(ctx, local, openForms);
    const openMobile = options => openYjcm(options, 'mobile');
    ctx.skinWindows?.register((source, trigger) => {
      if (source === 'native') return openNativeSkinWindow(ctx);
      if (source === 'cross' || source === 'mobile') return openYjcm({ trigger }, source);
    });
    createGeneralSkinsEntry(ctx, openYjcm, openMobile);
    const refreshSelector = createMatchSkinSelector(ctx, local, openYjcm, openForms, openMobile);
    ctx.ui.registerPanel({ id: 'main', category: 'tools', render(container) {
      return renderSkinPanel(ctx, local, () => { native.check(); refreshDownload(); local.refresh(); refreshSelector(); }, container, openYjcm, openForms, openMobile);
    } });
  },
};
