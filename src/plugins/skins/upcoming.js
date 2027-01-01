import { scheduledSkins, undatedSkins } from '../../shared/upcoming-skins.js';
import { QUALITY_NAMES, read } from './native-model.js';
import { previewArtUrl } from './upcoming-assets.js';
import { upcomingMotion } from './upcoming-motion.js';
import { SKIN_CONFIG } from './runtime.js';

// Preserve native presale records. For earlier entries the grid only needs
// display fields. Build their read-only detail separately at click time.
export function upcomingRows(scheduled, gsm, undated = []) {
  const rows = [], art = [], byGeneral = new Map();
  const recent = new Set([...(gsm?.skinNewList || []), ...(gsm?.collectNewList || [])]);
  for (const upcoming of [...scheduled, ...undated]) {
    const { skinId } = upcoming, generalID = Math.floor(skinId / 100);
    if (!generalID || recent.has(skinId) || read(() => gsm.GetSkinListBySkinID(skinId)?.some(item => item?.Count > 0))) continue;
    if (!upcoming.start) { art.push(upcoming); continue; }
    if (!byGeneral.has(generalID)) {
      const list = read(() => gsm.GetGeneralSkinIncludeHide(generalID, true, false, true));
      byGeneral.set(generalID, Array.isArray(list) ? list : []);
    }
    const vo = byGeneral.get(generalID).find(item => item?.skinID === skinId && item.generalID === generalID);
    if (!vo || typeof vo.skinlevel1 !== 'function' || typeof vo.canUpdateDynamic !== 'function') {
      art.push(upcoming);
      continue;
    }
    // The native calendar or inventory may already have moved past a cached schedule.
    if (read(() => vo.IsSkinShow) === false || read(() => vo.IsInComposeTime) === true || read(() => vo.SellRemainTime) <= 0) continue;
    rows.push({ generalID, isGeneral: false, isExistFlag: -1, skinBaseVo: vo, upcoming });
  }
  return { rows, art };
}

export function artRow(ctx, upcoming) {
  const { skinId, baseId, name, quality } = upcoming, generalID = Math.floor(skinId / 100);
  const motion = upcomingMotion(ctx, skinId);
  const grade = QUALITY_NAMES.indexOf(quality);
  const skinBaseVo = {
    skinID: skinId, generalID, baseID: baseId, skinname: name.split('*')[0],
    get SkinUrlInWindow() { return previewArtUrl(ctx, skinId); },
    skinlevel1: () => Math.max(0, grade),
    canUpdateDynamic: () => motion ? true : undefined,
  };
  return { generalID, isGeneral: false, isExistFlag: -1, skinBaseVo, upcoming, motion, artOnly: true };
}

function paintArtCard(card, row) {
  const { upcoming, skinBaseVo } = row;
  // The native update skips the portrait when the hero is also unreleased.
  if (card.iconTet && !card.iconTet.skin) card.updateSkinBase?.(skinBaseVo);
  if (card.generalName && !card.generalName.text) card.generalName.text = upcoming.name.split('*')[1] || '';
  card.SetSkinNotGray?.();
  for (const node of [card.skinNum, card.numFlagTet, card.officerMark, card.newgetMask]) if (node) node.visible = false;
  if (!upcoming.quality && card.flagTet) card.flagTet.visible = false;
  card.canShowLight = true;
  const label = card.nameTxt;
  if (label) {
    label.text = skinBaseVo.skinname;
    label.fontSize = Math.max(10, Math.min(14, Math.floor((card.width - 4) / label.text.length)));
    label.posInteger?.((card.width - label.textWidth) >> 1, 73);
    label.visible = true;
  }
  card.ToolTip = [upcoming.name.replace('*', ' · '), '皮肤 #' + upcoming.skinId,
    upcoming.baseId && '道具 #' + upcoming.baseId, upcoming.crystal && '有水晶配置',
    row.motion && (row.motion.actions.length ? '可预览动态和动效' : '有动态配置'),
    !upcoming.start && '暂无排期，可能是预留或旧配置', '点击查看原画、试听语音'].filter(Boolean).join('\n');
}

// A panel can replace all cards on every virtual draw. Keep the read-only
// detail entry local to the preview cards and restore it before recycling.
export function bindUpcomingPanel(scope, panel, openDetail) {
  const restore = [], hooks = [];
  function clear() { for (const undo of restore.splice(0)) undo(); }
  function mark() {
    clear();
    for (const card of panel.items || []) {
      if (!card.baseData?.upcoming) continue;
      const row = card.baseData;
      restore.push(scope.patch(card, 'onBaseClick', () => function () {
        if (this.baseData === row && !this.destroyed) openDetail(row);
      }));
      if (!row.artOnly) continue;
      if (typeof card.updateUI === 'function') restore.push(scope.patch(card, 'updateUI', update => function (...args) {
        const result = Reflect.apply(update, this, args);
        if (this.baseData === row) paintArtCard(this, row);
        return result;
      }));
      paintArtCard(card, row);
    }
  }
  if (typeof panel.onClearItems === 'function') hooks.push(scope.patch(panel, 'onClearItems', original => function (...args) {
    clear();
    return Reflect.apply(original, this, args);
  }));
  if (typeof panel.updateItemUIs === 'function') hooks.push(scope.patch(panel, 'updateItemUIs', original => function (...args) {
    const result = Reflect.apply(original, this, args);
    mark();
    return result;
  }));
  mark();
  return () => { clear(); for (const undo of hooks) undo(); };
}

// One load per visit. A reset, account switch or disposed host invalidates the
// callback. Re-entering the preset retries a failed or unavailable catalogue.
export function createUpcomingSource(ctx, redraw) {
  let visit;
  function current(accountId, goods) {
    if (!visit || visit.accountId !== accountId) visit = { accountId, next: Infinity };
    const active = visit;
    const config = read(() => ctx.game.getConfigData?.(SKIN_CONFIG)) || active.loaded;
    if (!config && !active.attempted && typeof ctx.game.loadConfigData === 'function') {
      active.attempted = active.pending = true;
      const { signal } = ctx.scope;
      void (async () => {
        if (signal.aborted) return;
        try { active.loaded = await ctx.game.loadConfigData(SKIN_CONFIG, { signal }); }
        catch { active.loaded = null; }
        active.pending = false;
        if (visit === active && !signal.aborted) redraw(accountId);
      })();
    }
    const now = Date.now();
    if (config && (config !== active.source || goods !== active.goods)) {
      active.goods = goods;
      active.undated = read(() => undatedSkins(config, goods));
    }
    if (config && (config !== active.source || now >= active.next)) {
      active.source = config;
      active.scheduled = read(() => scheduledSkins(config, now));
      // The native lookup begins returning cards 15 days before opening.
      active.next = Infinity;
      for (const { start } of active.scheduled || []) {
        const preview = start - 15 * 86400000;
        active.next = Math.min(active.next, preview > now ? preview : start);
      }
    }
    if (!config) { active.source = null; active.next = Infinity; }
    return { scheduled: config && active.scheduled, undated: config && active.undated, pending: !config && active.pending };
  }
  return { current, reset() { visit = null; }, expired: () => !!visit && Date.now() >= visit.next };
}
