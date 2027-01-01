import { createLocalShow } from './local-show.js';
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
  manifest: { id: 'skins', name: '皮肤管理', version: '0.4.186', apiVersion: 1, contractVersion: 1,
    releaseNotes: '开启「高级皮肤整理」后，可在皮肤管理的「预告」页搜索、预览皮肤，联网查看原画、动态和试听配音。开启本地解锁后可在牌局中选用，仅自己可见，不会购买或改变持有状态。优化手杀皮肤取景，修复部分横版动画回退成静图的问题。',
    minCoreVersion: '0.6.206', categories: ['tools'], icon: SKINS_ICON, priority: 30000,
    description: '皮肤收藏、未上线皮肤预览、原图下载与本地换肤' },
  activate(ctx) {
    const native = createNativeSkins(ctx, vo => local.rememberOl(vo)), refreshDownload = createSkinDownload(ctx), local = createLocalSkins(ctx);
    const refreshShow = createLocalShow(ctx);
    registerSkinBackgroundMotion(ctx, local);
    const openForms = createFormPicker(ctx);
    const openYjcm = createYjcmPicker(ctx, local, openForms);
    const openMobile = options => openYjcm(options, 'mobile');
    ctx.skinWindows?.register((source, trigger) => {
      if (source === 'native') return openNativeSkinWindow(ctx);
      if (source === 'cross' || source === 'mobile') return openYjcm({ trigger }, source);
    });
    createGeneralSkinsEntry(ctx, openYjcm, openMobile, local);
    const refreshSelector = createMatchSkinSelector(ctx, local, openYjcm, openForms, openMobile);
    ctx.ui.registerPanel({ id: 'main', category: 'tools', render(container) {
      return renderSkinPanel(ctx, local, () => { refreshShow(); native.check(); refreshDownload(); local.refresh(); refreshSelector(); }, container, openYjcm, openForms, openMobile);
    } });
  },
};
