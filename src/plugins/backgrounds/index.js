import { BACKGROUNDS_ICON } from '../../ui/plugin-icons.js';
import { findSkinDetail, isSkinDetail, supportsSkinBackgroundAttack, watchSkinDetail } from '../../shared/skin-detail.js';
import { ResourceScope } from '../../core/resources.js';
import { scopedStyles } from '../../shared/scoped-styles.js';
import { isTyping, matchesShortcut, shortcutLabel } from '../../shared/keyboard-shortcut.js';
import { isNativeNodeMounted } from '../../shared/native-tree.js';
import { cachedNativeWindow } from '../../shared/window-cache.js';
import { backgroundFileAccept, backgroundFileHint } from '../../shared/background-files.js';
import { createNativeWallpaper } from './native-wallpaper.js';
import { createWallpaperPreview } from './wallpaper-preview.js';

const nativeSkinShortcut = { code: 'KeyK', ctrl: true, alt: true };

export const manifest = {
  id: 'backgrounds', name: '自定义背景', version: '0.2.22', apiVersion: 1, contractVersion: 1,
  releaseNotes: "支持导入本地视频作为背景。动态模式静音循环，静态模式显示首帧，使用历史可重新选用。导入的文件只保存在本机。", minCoreVersion: '0.6.329', dependencies: ['skins'], categories: ['appearance'], priority: 31000,
  icon: BACKGROUNDS_ICON,
  description: '用本地图片、视频或皮肤换背景',
};
const STYLES = `
[data-sgs-backgrounds]{color:var(--sgs-text);font:12px/1.6 "Microsoft YaHei",sans-serif}
[data-sgs-backgrounds] button{appearance:none;border:1px solid var(--sgs-border);border-radius:7px;background:var(--sgs-surface);color:var(--sgs-text);padding:6px 12px;cursor:pointer;font:inherit}
[data-sgs-backgrounds] button:hover{color:var(--sgs-accent);border-color:var(--sgs-accent)}
[data-sgs-backgrounds] button:focus-visible{outline:2px solid var(--sgs-accent);outline-offset:3px}
[data-sgs-backgrounds] button:disabled{opacity:.45;cursor:default}
[data-sgs-backgrounds] p{margin:5px 0 12px;overflow-wrap:anywhere}
[data-sgs-backgrounds] .bg-note{color:var(--sgs-muted)}
[data-sgs-backgrounds] .bg-error{color:var(--sgs-danger,var(--sgs-text))}
[data-sgs-backgrounds] .bg-name{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
[data-sgs-backgrounds] .bg-mode{display:grid;grid-template-columns:max-content minmax(0,1fr);align-items:center;gap:6px;margin:10px 0 8px;font-size:calc(12px + var(--sgs-font-offset,0px))}
[data-sgs-backgrounds] .bg-mode-label{display:inline-flex;align-items:center;gap:6px;min-inline-size:calc(4em + 30px);color:var(--sgs-muted);white-space:nowrap}
[data-sgs-backgrounds] .bg-switch-row{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 0 10px;min-height:30px;color:var(--sgs-muted);font-size:calc(12px + var(--sgs-font-offset,0px));cursor:pointer}
[data-sgs-backgrounds] .bg-switch-row > span{min-width:0;white-space:nowrap}
[data-sgs-backgrounds] .bg-switch-row > input{flex:none}
[data-sgs-backgrounds] [hidden]{display:none}
[data-sgs-backgrounds] .bg-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:center;gap:6px}
[data-sgs-backgrounds] .bg-actions button{display:inline-flex;align-items:center;justify-content:center;gap:4px;min-width:0;min-height:32px;padding:5px 6px;white-space:nowrap;font-size:calc(11px + var(--sgs-font-offset,0px))}
[data-sgs-backgrounds] .bg-actions .bg-picker{color:var(--sgs-accent);border-color:var(--sgs-accent)}
[data-sgs-backgrounds] .bg-skin-links{display:grid;gap:6px;margin-bottom:10px;min-width:0}
[data-sgs-backgrounds] .bg-skin-sources{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
[data-sgs-backgrounds] .bg-skin-links button{display:flex;align-items:center;justify-content:center;gap:5px;min-height:32px;padding:5px 7px;white-space:nowrap;font-size:calc(12px + var(--sgs-font-offset,0px))}
[data-sgs-backgrounds] .bg-skin-links svg{flex:0 0 13px;width:13px;height:13px}
[data-sgs-backgrounds] button[data-skin-source=native]{justify-content:space-between}
[data-sgs-backgrounds] .bg-skin-links kbd{flex:none;padding:1px 5px;border:1px solid var(--sgs-border);border-radius:4px;color:var(--sgs-muted);font:inherit;font-size:.88em;line-height:1.35}
[data-sgs-backgrounds] .bg-local-note{margin:6px 0 0}
[data-sgs-backgrounds] .sgs-segments{min-width:0}
[data-sgs-backgrounds] .sgs-segments>button{border:0;border-radius:5px;background:transparent;padding:6px;color:var(--sgs-muted);white-space:nowrap}
[data-sgs-backgrounds] .sgs-segments>button[aria-pressed=true]{color:var(--sgs-accent);background:linear-gradient(color-mix(in srgb,var(--sgs-accent) 18%,transparent),color-mix(in srgb,var(--sgs-accent) 7%,transparent));box-shadow:inset 0 1px color-mix(in srgb,var(--sgs-accent) 14%,transparent),0 1px 3px #0003}
[data-sgs-backgrounds].bg-skin-action{position:fixed;z-index:2147483000;filter:drop-shadow(0 3px 8px #0008)}
[data-sgs-backgrounds].bg-skin-action button{box-sizing:border-box;min-width:178px;min-height:52px;padding:12px 20px;font-size:18px;font-weight:600;line-height:1.4;white-space:nowrap;border-radius:10px}
`;

export const findSkinDetails = findSkinDetail;

export function canUseSkinBackground(owner, laya) {
  if (!owner || !(owner.is169 || owner.isHor)) return false;
  const vo = owner.skinData?.skinBaseVo;
  if (typeof vo?.SkinBigUrl !== 'function') return false;
  const url = vo.SkinBigUrl(owner.juexingState || 1);
  const image = owner.skinImg;
  // Do not reuse the previous skin's dimensions during a detail-page switch.
  const texture = laya?.loader?.getRes?.(url)
    || (image?.skin === url ? image.texture : null);
  const width = texture?.sourceWidth || texture?.width;
  const height = texture?.sourceHeight || texture?.height;
  return Number.isFinite(width) && Number.isFinite(height) && width > height && height > 0;
}

export function skinBackgroundSpec(owner, animated = true, attackEffects = true) {
  const vo = owner.skinData.skinBaseVo, state = owner.juexingState || 1;
  const result = { name: vo.skinname || `皮肤 ${vo.skinID}`, url: vo.SkinBigUrl(state), animated, attackEffects };
  // Capability belongs to the public skin model, independently of inventory,
  // unlocked dynamic status, trial status, or the current preview mode.
  if (!(vo.canUpdateDynamic?.() || vo.IsManyStateDyskin)) {
    if (typeof vo.canUpdateDynamic === 'function') result.dynamic = null;
    return result;
  }
  if (vo.ResType === 1 && vo.DynamicSkinBigUrl) result.dynamic = { kind: 'video', url: vo.DynamicSkinBigUrl + '.mp4' };
  else if (vo.ResType === 2 && vo.DynamicSkinBigSkeletonUrl) result.dynamic = { kind: 'bone', url: vo.DynamicSkinBigSkeletonUrl, parts: vo.ManyPeopleResourceList || [] };
  else if (vo.ResType === 3 || vo.ResType === 4) {
    const modern = vo.ResType === 3 && Boolean(vo.NewSkinJudge);
    const url = modern ? vo.DynamicSkinBigSkeletonUrlNew?.(state) : vo.DynamicSkinBigSkeletonUrl;
    if (url) {
      result.dynamic = { kind: 'spine', url, modern };
      if (modern) result.dynamic.attack = vo.IsNewSkinSystem !== false && vo.HasGongJi !== false && !vo.IsChuChangOnlyDySkin;
    }
  }
  if (result.dynamic) Object.assign(result.dynamic, { width: owner.skinImg.width, height: owner.skinImg.height });
  return result;
}

export function activate(ctx) {
  ctx.backgrounds.register();
  const doc = ctx.document;
  function openSkin(source, trigger) {
    try { return ctx.skinWindows.open(source, trigger); }
    catch (error) { ctx.notify(error.message); }
  }
  ctx.scope.listen(doc, 'keydown', event => {
    if (event.defaultPrevented || event.repeat || event.isComposing || !matchesShortcut(event, nativeSkinShortcut) || isTyping(event)) return;
    event.preventDefault();
    openSkin('native');
  });
  const animated = () => {
    const current = ctx.backgrounds.current;
    if (current?.localVideo) return current.animated !== false;
    return ctx.settings.get('animated', current?.localImageId || current?.officialWallpaper ? true : current?.animated !== false) !== false;
  };
  const attackEffects = () => ctx.settings.get('attackEffects', ctx.backgrounds.current?.attackEffects !== false) !== false;
  if (ctx.backgrounds.listHistory) createNativeWallpaper(ctx, { animated, attackEffects, uploadIcon: manifest.icon });
  createWallpaperPreview(ctx);
  const element = (tag, text, cls) => { const node = doc.createElement(tag); if (text) node.textContent = text; if (cls) node.className = cls; return node; };
  const mountStyle = scopedStyles(doc, ctx.scope, STYLES);
  mountStyle(doc);
  const floating = element('div', '', 'bg-skin-action'); floating.dataset.sgsBackgrounds = '';
  const use = element('button', '作为牌局背景'); use.type = 'button'; floating.append(use); floating.hidden = true;
  (doc.body || doc.documentElement).append(floating); ctx.scope.add(() => floating.remove());
  ctx.ui.nativeTheme.watch(p => {
    for (const key of ['text', 'muted', 'accent', 'border', 'surface']) floating.style.setProperty('--sgs-' + key, p[key]);
  });
  let owner = null, observed = null;
  let importing = false, importError = '', updatePanel;
  ctx.scope.add(() => observed?.dispose());
  const hideShortcut = () => { if (!floating.hidden) floating.hidden = true; };
  function refreshButton() {
    try { refreshReadyButton(); }
    catch (error) {
      hideShortcut();
      // Skin models and canvas may disappear while the client changes scene.
      // Keep the plugin active; the scoped discovery timer retries next tick.
      floating.title = String(error?.stack || error);
    }
  }
  function refreshReadyButton() {
    if (ctx.backgrounds.skinShortcutEnabled?.() === false) { hideShortcut(); return; }
    const laya = ctx.window.Laya ?? ctx.window.laya;
    const stage = laya?.stage, cached = stage ? cachedNativeWindow(ctx.game?.getDispatcher?.(), 'SkinInfoWindow') : null;
    let next = cached;
    if (cached === undefined) next = findSkinDetails(stage);
    else if (!isSkinDetail(cached) || !isNativeNodeMounted(cached, stage, 64, true)) next = null;
    if (next !== owner) { observed?.dispose(); owner = next; observed = owner ? watchSkinDetail(ctx.scope, owner, hideShortcut) : null; }
    if (observed?.closing || !canUseSkinBackground(owner, laya)) { hideShortcut(); return; }
    const vo = owner.skinData.skinBaseVo, img = owner.skinImg;
    const canvas = laya?.Render?.canvas || doc.querySelector('#layaCanvas') || doc.querySelector('canvas');
    if (!img?.localToGlobal || !canvas || !laya.Point) { hideShortcut(); return; }
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !stage.width) { hideShortcut(); return; }
    // Same stage coordinates as the native image, mapped into CSS pixels.
    const point = img.localToGlobal(new laya.Point(12, 12), true);
    const left = `${rect.left + point.x * rect.width / stage.width}px`;
    const top = `${rect.top + point.y * rect.height / stage.height}px`;
    if (floating.style.left !== left) floating.style.left = left;
    if (floating.style.top !== top) floating.style.top = top;
    if (floating.hidden) floating.hidden = false;
    const selected = ctx.backgrounds.current?.url === vo.SkinBigUrl(owner.juexingState || 1);
    const label = selected ? '已设为牌局背景' : '作为牌局背景';
    if (use.textContent !== label) use.textContent = label;
    const spec = skinBackgroundSpec(owner, animated(), attackEffects());
    const pressed = String(selected), title = `${vo.skinname || '当前皮肤'} · ${spec.dynamic && spec.animated ? '动态背景' : '静态原画'}`;
    if (use.getAttribute('aria-pressed') !== pressed) use.setAttribute('aria-pressed', pressed);
    if (use.title !== title) use.title = title;
    // Refresh capability only for the exact saved skin resource.
    if (selected && spec.dynamic) {
      const saved = ctx.backgrounds.current.dynamic;
      const sameResource = saved?.kind === spec.dynamic.kind && saved.url === spec.dynamic.url.replace(/\/$/, '');
      if (!saved || (sameResource && spec.dynamic.attack !== undefined && saved.attack !== spec.dynamic.attack)) ctx.backgrounds.select(spec);
    }
  }
  ctx.scope.listen(use, 'click', () => {
    refreshButton(); if (floating.hidden) return;
    try {
      ctx.backgrounds.select(skinBackgroundSpec(owner, animated(), attackEffects()));
      importError = ''; updatePanel?.();
      ctx.notify('已保存牌局背景；技能背景保持优先。'); refreshButton();
    } catch (error) { ctx.notify(error.message); }
  });
  ctx.scope.interval(refreshButton, 200); refreshButton();
  ctx.ui.registerPanel({ id: 'main', category: 'appearance', render(container) {
    const root = element('div'); root.dataset.sgsBackgrounds = '';
    mountStyle(container);
    const name = element('div', '', 'bg-name'), status = element('p', '', 'bg-note'); status.setAttribute('role', 'status');
    const mode = element('div', '', 'bg-mode');
    const segments = element('div', '', 'sgs-segments'); segments.setAttribute('role', 'group'); segments.setAttribute('aria-label', '背景播放');
    const dynamic = element('button', '动态'), still = element('button', '静态');
    dynamic.type = still.type = 'button'; segments.append(dynamic, still);
    const hint = ctx.ui.helpTip('本地视频静音循环，静态模式显示首帧。横版皮肤可播放动态，无需拥有或解锁动态；没有动态时显示原画。技能背景保持优先。', '背景播放说明');
    const modeLabel = element('span', '背景播放', 'bg-mode-label'); modeLabel.append(hint);
    mode.append(modeLabel, segments);
    const qualityRow = element('div', '', 'bg-mode');
    const qualityLabel = element('span', '画质', 'bg-mode-label');
    qualityLabel.append(ctx.ui.helpTip('高画质保留动态图集原尺寸。低画质限制大型图集分辨率，减少显存占用。', '背景画质说明'));
    const qualitySegments = element('div', '', 'sgs-segments');
    qualitySegments.setAttribute('role', 'group'); qualitySegments.setAttribute('aria-label', '背景画质');
    const high = element('button', '高'), low = element('button', '低');
    high.type = low.type = 'button'; qualitySegments.append(high, low); qualityRow.append(qualityLabel, qualitySegments);
    const panelScope = new ResourceScope();
    const globalBackground = ctx.ui.styleSwitch(element('input'));
    globalBackground.type = 'checkbox';
    const globalRow = element('label', '', 'bg-switch-row bg-global');
    globalRow.append(element('span', '全局背景'), globalBackground);
    globalRow.hidden = typeof ctx.backgrounds.setGlobalBackground !== 'function';
    panelScope.listen(globalBackground, 'change', () => ctx.backgrounds.setGlobalBackground(globalBackground.checked));
    const attack = ctx.ui.styleSwitch(element('input'));
    attack.type = 'checkbox';
    const attackRow = element('label', '', 'bg-switch-row bg-attack');
    attackRow.append(element('span', '攻击特效'), attack);
    const capability = element('p', '', 'bg-note');
    const skinLinks = element('div', '', 'bg-skin-links');
    skinLinks.setAttribute('role', 'group'); skinLinks.setAttribute('aria-label', '皮肤入口');
    const sources = element('div', '', 'bg-skin-sources');
    function skinButton(source, label) {
      const button = element('button', label);
      button.type = 'button'; button.dataset.skinSource = source;
      return button;
    }
    for (const [source, label] of [['cross', '一将皮肤'], ['mobile', '手杀皮肤']]) {
      const button = skinButton(source, label);
      button.prepend(ctx.ui.icon('search'));
      button.title = '搜索' + label;
      sources.append(button);
    }
    const native = skinButton('native', '本服皮肤管理');
    native.setAttribute('aria-keyshortcuts', 'Control+Alt+K');
    native.append(element('kbd', shortcutLabel(nativeSkinShortcut).replaceAll(' ', '')));
    skinLinks.append(sources, native);
    let closeCatalogue;
    const openFromPanel = event => {
      const button = event.target.closest('button[data-skin-source]');
      if (!button) return;
      closeCatalogue?.();
      closeCatalogue = openSkin(button.dataset.skinSource, button);
    };
    skinLinks.addEventListener('click', openFromPanel);
    const reset = element('button', '恢复游戏背景'); reset.type = 'button';
    const picker = element('button', '', 'bg-picker'); picker.type = 'button';
    picker.title = backgroundFileHint;
    const pickerLabel = element('span', '选择本地文件');
    picker.append(ctx.ui.icon(manifest.icon), pickerLabel);
    const input = element('input'); input.type = 'file'; input.hidden = true;
    input.accept = backgroundFileAccept;
    const actions = element('div', '', 'bg-actions'); actions.append(picker, reset, input);
    const localNote = element('p', '文件仅保存在此设备', 'bg-note bg-local-note');
    const error = element('p', '', 'bg-error'); error.setAttribute('role', 'alert');
    const update = () => {
      const current = ctx.backgrounds.current;
      const local = Boolean(current?.localImageId);
      const skinMotion = current?.skinMotion === true;
      const localVideo = current?.localVideo === true;
      name.textContent = current?.name || '尚未选择背景'; name.title = name.textContent;
      status.textContent = ctx.backgrounds.status; reset.disabled = !current || importing;
      globalBackground.checked = ctx.backgrounds.globalBackground === true;
      picker.disabled = importing; pickerLabel.textContent = importing ? '正在读取文件…' : '选择本地文件';
      error.textContent = importError; error.hidden = !importError;
      mode.hidden = (local && !skinMotion && !localVideo) || Boolean(current?.officialWallpaper);
      capability.hidden = local && !skinMotion && !localVideo;
      qualityRow.hidden = !skinMotion || ctx.backgrounds.skinQualityAvailable !== true;
      const lowQuality = ctx.settings.get('skinQuality') === 'low';
      high.setAttribute('aria-pressed', String(!lowQuality)); low.setAttribute('aria-pressed', String(lowQuality));
      dynamic.setAttribute('aria-pressed', String(animated())); still.setAttribute('aria-pressed', String(!animated()));
      attackRow.hidden = local || !supportsSkinBackgroundAttack(current?.dynamic);
      attack.disabled = !animated(); attack.checked = attackEffects();
      if (localVideo) capability.textContent = animated() ? '视频静音循环播放。' : '静态模式显示视频首帧。';
      else capability.textContent = !current ? '也可在皮肤详情中选择「作为牌局背景」。' : current.officialWallpaper ? '官方背景仅在本地使用。' : skinMotion ? '动态背景循环播放待机动画。' : current.dynamic ? '此皮肤支持动态背景。' : current.dynamic === null ? '此皮肤没有动态，使用静态原画。' : '尚未识别此背景的动态；请在皮肤详情重新选择。';
    };
    const change = value => {
      if (!ctx.backgrounds.current?.localVideo) ctx.settings.set('animated', value);
      ctx.backgrounds.setAnimated(value);
      update(); refreshButton();
    };
    const chooseDynamic = () => change(true), chooseStill = () => change(false);
    const chooseHigh = () => ctx.backgrounds.setSkinQuality('high');
    const chooseLow = () => ctx.backgrounds.setSkinQuality('low');
    const changeAttack = () => {
      ctx.settings.set('attackEffects', attack.checked);
      ctx.backgrounds.setAttackEffects(attack.checked);
    };
    const click = () => { importError = ''; ctx.backgrounds.select(null); refreshButton(); };
    const openFile = () => input.click();
    const importFile = async () => {
      const file = input.files?.[0];
      input.value = '';
      if (!file || importing) return;
      importing = true; importError = ''; update();
      try {
        await ctx.backgrounds.selectLocal(file, () => !panelScope.closed);
        if (!ctx.scope.closed) refreshButton();
      } catch (failure) {
        importError = failure?.message || String(failure);
      } finally {
        importing = false; updatePanel?.();
      }
    };
    reset.addEventListener('click', click);
    picker.addEventListener('click', openFile); input.addEventListener('change', importFile);
    dynamic.addEventListener('click', chooseDynamic); still.addEventListener('click', chooseStill);
    high.addEventListener('click', chooseHigh); low.addEventListener('click', chooseLow);
    attack.addEventListener('change', changeAttack);
    updatePanel = update;
    const release = ctx.backgrounds.subscribe(update); update();
    root.append(name, status, globalRow, mode, qualityRow, attackRow, capability, skinLinks, actions, localNote, error); container.append(root);
    return () => {
      if (updatePanel === update) updatePanel = null;
      panelScope.dispose();
      closeCatalogue?.(); skinLinks.removeEventListener('click', openFromPanel);
      release(); reset.removeEventListener('click', click);
      picker.removeEventListener('click', openFile); input.removeEventListener('change', importFile);
      dynamic.removeEventListener('click', chooseDynamic); still.removeEventListener('click', chooseStill);
      high.removeEventListener('click', chooseHigh); low.removeEventListener('click', chooseLow);
      attack.removeEventListener('change', changeAttack); root.remove();
    };
  } });
}
export default { manifest, activate };
