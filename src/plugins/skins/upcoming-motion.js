import { read } from '../../shared/safe-read.js';
import { SKIN_CONFIG } from './runtime.js';

// The provisional skin table has no spellEffect or newSkinJudge. These are
// action names present in both the large and seat xingxiang skeletons. A
// crystal is neither necessary nor sufficient evidence of an animation.
const verifiedActions = {
  62303: ['JiNeng'],
  64602: ['HuDong', 'GongJi', 'JiNeng'],
  32408: ['HuDong', 'GongJi', 'JiNeng'],
};
const actionCodes = { HuDong: 3, GongJi: 4, JiNeng: 5 };

export function upcomingMotion(ctx, skinId) {
  if (!Number.isSafeInteger(skinId) || skinId <= 100 || skinId % 100 === 0) return;
  const rows = read(() => ctx.game.getConfigData(SKIN_CONFIG).generalskin.speciaSkin);
  const key = String(skinId);
  const special = Array.isArray(rows) && rows.find(row => String(row?.skinID) === key);
  if (!special) return;
  const path = size => 'res/runtime/pc/animate/skinEffect' + (Number(special.isNewEffect) === 1 ? size : 'New') + '/' + key;
  return { skinId, key, big: path('Big'), seat: path('Small'), special, actions: verifiedActions[skinId] ?? [] };
}

// Only this preview instance receives the missing display properties. Do not
// register a synthetic skin with the collection or the native skin manager.
export function previewMotionFields(motion) {
  if (!motion) return {};
  return {
    ResType: 3, canUpdateDynamic: () => true,
    NewJudgeSkinID: () => motion.key,
    DynamicSkinBigSkeletonUrlNew: (_, small) => small ? motion.seat : motion.big,
    // SkinInfoWindow uses ShowDynamic to append the extra attack demo.
    ShowDynamic: motion.actions.includes('GongJi'),
  };
}

export function bindPreviewMotion(popup, row, vo, session, current, notify) {
  const { motion } = row;
  const actor = popup.skinBigSps;
  // The native preview handler can also send a status change for trial
  // inventory. A preview must only switch the current window's renderer.
  for (const key of ['onSecPwDynamic', 'upDynamicAction']) session.patch(popup, key, () => () => {});
  if (typeof popup.showDynamicOrStaticSkin !== 'function') return;
  let playing = false;
  session.patch(popup, 'previewDynamicAction', () => () => {
    if (current() && vo.canUpdateDynamic()) popup.showDynamicOrStaticSkin(!playing);
  });
  session.patch(popup, 'showDynamicOrStaticSkin', show => function (enabled) {
    if (!current()) return;
    if (enabled && motion && !actor?.CreateSpineEffectNew) return notify('当前客户端暂不支持这款动态。');
    if (motion && !enabled && playing) {
      // A demo can be playing outside the frame. Hiding the frame alone
      // leaves that actor over the still and its loop running in the back.
      for (const key of ['spineEffectNew', 'spineEffectOutNew', 'daijiEffectOutNew']) {
        if (!this[key]) continue;
        this.clearEffect?.(this[key]);
        this[key] = null;
      }
      actor.removeSpine?.();
    }
    playing = Boolean(enabled);
    if (!motion || !enabled) return show.call(this, enabled);
    try {
      const result = show.call(this, true);
      // An early catalogue and the game's special-skin index can differ.
      // The native renderer returns silently without creating any layers.
      if (actor.spineRole || typeof actor.GetSkinBaseVO !== 'function') return result;
    } catch {
      // The renderer may have hidden the still before updating its flag.
      this.isDynamicPlay = 0;
    }
    if (current()) {
      this.showDynamicOrStaticSkin(false);
      notify('这款皮肤的动态暂不可用。');
    }
  });
  if (!motion) return;
  // Preloading every skeleton on a static preview can cost several MB.
  // SkinInfoWindow will request the layers when the player starts playback.
  session.patch(popup, 'onPreLoadDyRes', () => () => {});
  session.patch(popup, 'updateDynamicBtnStatue', () => () => {});
  if (typeof actor?.GetDemoActionList === 'function') {
    const actions = motion.actions.map(name => actionCodes[name]);
    session.patch(actor, 'GetDemoActionList', () => () => actions);
  }
  if (motion.actions.includes('JiNeng') && typeof popup.createSkillButton === 'function') {
    // showRightInfo first creates the actual hero's voice buttons, then
    // matches their IDs against SpellEffectData. Use one matching slot for
    // the generic JiNeng clip. It is not a separate clip per skill.
    session.patch(popup, 'createSkillButton', create => function (name, id, effect, ...rest) {
      if (!effect && id > 0 && !vo.SpellEffectData.length) vo.SpellEffectData.push({ id, type: 0 });
      return create.call(this, effect && id > 0 ? '技能' : name, id, effect, ...rest);
    });
  }
}
