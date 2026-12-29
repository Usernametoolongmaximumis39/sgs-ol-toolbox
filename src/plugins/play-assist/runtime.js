import { createHuamuHint } from './huamu.js';
import { createQuandaoDisplay } from './quandao.js';
import { createWangmingshanDisplay } from './wangmingshan.js';
import { read, field } from '../../shared/info-runtime.js';
import { targetContexts } from '../../shared/native-selection.js';
import { isNativePokerTable } from '../../shared/poker-table-mode.js';
import { isShanheSeatPending, SHANHE_BATTLE_SCENE } from '../../shared/shanhe-scenes.js';
import { EXTRA_IDS, available, select, selected, selectionMatches, skillKind } from './strategies.js';
import { createExtended, isShanhe, redShaOwnTurn } from './extended.js';
import { createTianshuDisplay } from './tianshu.js';
import { createQuanyuDisplay } from './quanyu.js';
import { createJiyuDisplay } from './jiyu.js';
import { createZhuohunDisplay } from './zhuohun.js';
import { createPeixiuDisplay } from './peixiu/index.js';
import { isPeixiuSkill } from './peixiu/native.js';
import { createXushaoAssist } from './xushao.js';
import { bindCailianEquipment, createCailianDisplay, DANGMO, HUAGUANG, onlyDangmoOption, selectorSkill } from './sunhanhua.js';

// Static baseline: 小抄 1.6.75 uO/uE. Conditional judgement skills need 洛神 / 界洛神.
const JIZHI_STANDARD = 39;
const JIZHI_BOUNDARY = 870;
const JIZHI_IDS = [JIZHI_STANDARD, JIZHI_BOUNDARY];
export const SKILL_IDS = Object.freeze([62,769,726,3295,3310,792,3750,3753,295,250,784,445,49,716,101,3269,273,97,3260,102,891,484,3876,...JIZHI_IDS,...EXTRA_IDS]);
const isWuxie = ui => Number(ui?.Card?.FirstSkillId ?? ui?.Card?.FirstSkill?.ID) === 13;
const IRON_CHAIN = 85;
const QIANGZHI_IDS = [484,3876];
const QIANFU_IDS = [3750,3753];
const SKILL_REPEAT_MS = 510;

// Native IsActivityGame modes, plus ranked and landlord rooms.
const PUBLIC_MODES = new Set([47,39,117,118,119,106,111,124,38,99,116,91,166,160,144,26,131,148,149,154,161,162,167]);
function onlyEnemiesRemain(scene, self, gc, roomMode) {
  return read(() => {
    const mode = read(() => gc.GetModeType()) || scene.ModeID || scene.modeId || roomMode;
    if (gc?.IsCountryWar || gc?.IsFigureMode || !(isShanhe(scene, gc) || gc?.IsPveRoguelike ||
        gc?.IsActivityGame || gc?.IsPaiwei || gc?.IsHappy || gc?.IsSingle3V3 || gc?.Is3V3Activity ||
        gc?.IsDouDiZhu || gc?.IsDouDuZhu2023 || gc?.Is1v1 || gc?.Is1v3 || PUBLIC_MODES.has(mode))) return false;
    // GameContext is closure-local in the shipped client. The manager keeps
    // empty seat models up to SEAT_ID_MAX, while the UI lists seated players.
    const roster = scene.gameManager?.Seats ?? gc?.Seats;
    const seats = Array.isArray(roster) ? roster : seatUIs(scene).map(ui => ui.seat ?? ui.Seat);
    if (!seats.includes(self) || ![1,2,3,4].includes(self.Figure)) return false;
    let enemy = false;
    for (const seat of seats) {
      if (!seat || seat.Selected) return false;
      if (seat === self || seat.IsFull === false || seat.IsDead === true) continue;
      if (seat.Index === self.Index || seat.IsDead !== false || ![1,2,3,4].includes(seat.Figure)) return false;
      const friend = typeof self.IsSameFigure === 'function' ? self.IsSameFigure(self.Figure, seat.Figure)
        : gc?.Seats?.[seat.Index] === seat && gc.SelfFigure === self.Figure ? gc.IsFriend(seat.Index) : undefined;
      if (friend !== false) return false;
      enemy = true;
    }
    return enemy;
  }) === true;
}
export const CONDITIONAL_SKILL_IDS = Object.freeze([48,719,79,883]);
export function supported(item) {
  const id = Number(item?.Skill?.SkillId);
  return SKILL_IDS.includes(id) || CONDITIONAL_SKILL_IDS.includes(id) &&
    Boolean(read(() => item.seat.HasSkill(45)) || read(() => item.seat.HasSkill(875)));
}
const visible = node => {
  if (!node || node.destroyed) return false;
  for (let p = node, i = 0; p && i < 32; p = p.parent, i++) if (p.visible === false || p.destroyed) return false;
  return true;
};
// The accessory fields change between client builds; the native accessor is stable.
const buttonBar = self => read(() => self.getButtonBar()) ||
  [read(() => self.Ai), read(() => self.Pt), read(() => self.buttonBar)]
  .find(bar => Array.isArray(read(() => bar.btns))) || null;
const enabled = node => visible(node) && node._enabled === true && node.disabled !== true;
const list = value => Array.isArray(value) ? value.slice(0, 128) : [];
const seatUIs = (scene, self = scene?.SelfSeatUi) => [...new Set([...list(scene?.seatContainer?.seatUIs ?? scene?.seatUIs), self].filter(Boolean))];
const cardSelection = self => self.cardContainer?.SelectContext ?? self.cardContainer?.selectCardContext;
const multiple = source => source?.SelectCountMax > 1 || source?.SelectCountMin > 1;
const multipleCards = skill => skill?.CardCountMax > 1 || skill?.CardCountMin > 1;
const multipleTargets = skill => skill?.TargetCountMax > 1 || skill?.TargetCountMin > 1;
// Native OK can become available as soon as a multi-select prompt reaches
// its minimum. Only take over a completed, explicitly single choice.
function singleChoiceReady(context, selector, selected, reported) {
  if (selected > 1 || (reported != null && Number(reported) !== selected)) return false;
  let single = false;
  for (const source of [context, selector]) {
    if (!source) continue;
    const { SelectCountMax: max, SelectCountMin: min } = source;
    if (max === 1 || max === '1') single = true;
    else if (max != null && (selected || (max !== 0 && max !== '0'))) return false;
    if (min != null && !(Number(min) >= 0 && Number(min) <= selected)) return false;
    if (selected && source.SelectComplete === false) return false;
  }
  return !selected || single;
}
function autoConfirmReady({ self, scene }, context) {
  // Do not submit a previous prompt while the hand and selector are being replaced.
  if (cardSelection(self) !== context) return false;
  const seats = scene.seatContainer;
  const { targets, mismatch } = targetContexts(scene, self);
  if (mismatch) return false;
  if (Number(targets?.Skill?.SkillId ?? targets?.Skill?.ID) === IRON_CHAIN) return false;
  const chosen = list(self.cardContainer?.cardUis).filter(selected);
  if (!chosen.every(ui => selectionMatches(ui, context?.CardSelector))) return false;
  const cards = chosen.length;
  const players = list(seats?.seatUIs).filter(x => (x.seat ?? x.Seat)?.Selected).length;
  if (!cards && !players) return false;
  if (context?.Purpose === 'general') {
    const skill = context.Skill;
    if (skill?.CardCountMax > 1 || skill?.TargetCountMax > 1 ||
        skill?.CardCountMin > cards || skill?.TargetCountMin > players) return false;
  }
  const cardSelector = context?.CardSelector, targetSelector = targets?.TargetSelector;
  return singleChoiceReady(context, cardSelector, cards, cardSelector?.SelectedCount) &&
    singleChoiceReady(targets, targetSelector, players, targetSelector?.SelectedSeatCount);
}
function isPlayCardBar(self, bar) {
  return bar?.thisObj === self && typeof self.ButtonBar_UpdateCallback === 'function' &&
    bar.buttonEnabledFunc === self.ButtonBar_UpdateCallback && typeof self.PlayCard_Result === 'function' &&
    Array.isArray(bar.resultFuncs) && bar.resultFuncs.includes(self.PlayCard_Result);
}
// Sprite buttons register business handlers on their private dispatcher. The
// Sprite's own click handler is onMouse, not HandleSkillClick.
function nativeClick(node, type = 'click') {
  if (typeof node?.onMouse === 'function') { node.onMouse({type}); return true; }
  if (type === 'click' && typeof node?.onClick === 'function') { node.onClick(); return true; }
  if (typeof node?.event === 'function') { node.event(type, type === 'click' ? node.name : node); return true; }
  return false;
}

export function createRuntime(ctx, getSettings, onChange = () => {}) {
  const quandao = createQuandaoDisplay(ctx), jiyu = createJiyuDisplay(ctx.game, seatUIs);
  ctx.ui?.onOriginalScreenshot?.(jiyu.original);
  const tianshu = createTianshuDisplay(ctx), quanyu = createQuanyuDisplay(ctx), zhuohun = createZhuohunDisplay(ctx);
  const peixiu = createPeixiuDisplay(ctx);
  const cailian = createCailianDisplay(ctx);
  const huamu = createHuamuHint(ctx);
  const wangmingshan = createWangmingshanDisplay(ctx);
  let state = null, disposed = false, proxy = null, proxyCleanup = [], ended = false, currentSeat = null, sourceCard = null, wuxie = null, judgementFlower = null;
  let endedScene;
  const xushao = createXushaoAssist(ctx, () => getSettings().xushaoAssist && alive()
    && state.scene.SelfSeatUi === state.self && state.self.seat === state.seat ? state.scene : null);
  const remembered = new Set(list(ctx.settings.get('rememberedSkillIds', [])).map(Number));
  let locks = new Set(remembered);
  const releases = [], tracked = fn => { const release = ctx.scope.add(fn); releases.push(release); return release; };
  const extended = createExtended(ctx, {button,choice,locked:id=>locks.has(id),hasKind:kind=>EXTRA_IDS.some(id=>locks.has(id) && skillKind(id)===kind)});
  function persist() { ctx.settings.set('rememberedSkillIds', [...remembered]); }
  function gameContext() { return read(() => ctx.game.getClass('GameContext')); }
  function alive(s = state, scene, requireOperation = true, { allowTrusteeship = false, allowDead = false } = {}) {
    if (disposed || ctx.scope.signal.aborted || !s || s !== state || ended || !visible(s.self)
      || s.scene.SelfSeatUi !== s.self || s.self.seat !== s.seat
      || (!allowDead && s.self.seat?.IsDead) || (!allowTrusteeship && s.self.seat?.IsAiControl) || s.scene.IsViewer === true) return false;
    if ((scene ?? ctx.game.getScene()) !== s.scene || isNativePokerTable(s.scene) || isShanheSeatPending(s.scene, s.self)) return false;
    const gc = gameContext();
    const inGame = read(() => ctx.game.isInGame()), replay = read(() => ctx.game.isReplay(s.scene));
    const snap = typeof inGame !== 'boolean' || typeof replay !== 'boolean' ? read(() => ctx.game.getSnapshot()) : null;
    // GameContext is closure-local in production builds, not a registered
    // Laya class. Native handlers still enforce its operation restrictions.
    return (inGame ?? snap?.inGame) === true && !(replay ?? snap?.isReplay) && !snap?.pokerTable && gc?.IsViewer !== true &&
      read(() => gc?.IsViewerOrReplay?.()) !== true && (!requireOperation || read(() => gc?.CanOperationInGame?.()) !== false);
  }
  function notify(options) { onChange(options); }
  function toggle(id, remember = false) {
    id = Number(id);
    const options = getSettings();
    if (!options.skillLock || !alive() || !list(state.self.skillItems).some(x => supported(x) && Number(x.Skill?.SkillId) === id)) return false;
    if (remember) { locks.add(id); remembered.add(id); }
    else if (locks.has(id)) { locks.delete(id); remembered.delete(id); }
    else locks.add(id);
    state.priorityAction = null;
    persist(); paint(options); schedule(state, options); notify(options); return true;
  }
  function getSkills() {
    return list(state?.self.skillItems).filter(supported).map(item => ({id:Number(item.Skill.SkillId), name:String(item.Skill.Name || item.Skill.SkillId), locked:locks.has(Number(item.Skill.SkillId)), remembered:remembered.has(Number(item.Skill.SkillId))}));
  }
  function paint(options = getSettings()) {
    for (const [item, binding] of state?.bindings || []) if (binding.label && !binding.label.destroyed) {
      binding.label.text = remembered.has(Number(item.Skill?.SkillId)) ? '记\n住' : '自\n动';
      binding.label.visible = options.skillLock && locks.has(Number(item.Skill?.SkillId));
      binding.label.color = ctx.ui.nativeTheme?.palette?.accent || '#c8ab6a';
      binding.label.bgColor = ctx.ui.nativeTheme?.palette?.bg || '#171b1d';
      // Native skill labels reserve at least 8px on the right. Keep the status
      // in that gutter, away from the skill name and the preceding skill row.
      binding.label.x = Math.max(0, Number(item.width || 0) - binding.label.width - 1);
      binding.label.y = Math.max(1, Math.floor((Number(item.height || 0) - binding.label.height) / 2));
    }
  }
  function later(fn, ms) { return ctx.scope.timeout(() => { if (!disposed) fn(); }, ms); }
  function hasActions(options, scene, priorityOnly = false) {
    const sceneName = scene.SceneName || scene.sceneName || scene.name;
    return options.skillLock && locks.size > 0 || options.fireAttack || options.skipTao || options.skipAssist
      || options.sunhanhuaAssist && selectorSkill(scene.SelfSeatUi?.spellSelector) === DANGMO
      || options.skipWuxie && sceneName === SHANHE_BATTLE_SCENE || !priorityOnly && options.autoConfirm;
  }
  function schedule(s, options) {
    if (s.pending) return;
    if (!hasActions(options ?? getSettings(), s.scene)) return;
    s.pending = true; later(() => { s.pending = false; processActions(s); }, 0);
  }
  function bindSkill(s, item) {
    const canLock = supported(item);
    const events = (item.eventDispatcher || item)._events?.click;
    const clean = [], id = Number(item.Skill.SkillId), owner = {}, handlers = list(Array.isArray(events) ? events : [events]);
    const handler = handlers.find(h => h?.caller === item && typeof h.method === 'function' && h.method !== item.onClick && h.method !== item.onMouse);
    // Laya.off recovers pooled Handler objects and clears their fields.
    const original = handler?.method, originalArgs = handler?.args;
    let timer = null, memoryTimer = null, suppress = false, label = null;
    const cancel = () => { timer?.(); memoryTimer?.(); timer = memoryTimer = null; };
    const down = (event = {}, right = false) => {
      cancel(); suppress = false;
      if (!alive(s) || !getSettings().skillLock || !supported(item)) return;
      const mobile = Boolean(event.nativeEvent?.touches || event.touches || ctx.window.Laya?.Browser?.onMobile);
      if (!right && locks.has(id)) { suppress = toggle(id); return; }
      const gc = gameContext();
      const shanhe = Boolean(gc?.IsRoguelike1v1 || gc?.IsRogueLike || /Rogue/.test(String(s.scene.SceneName)));
      const valid = () => alive(s) && Number(item.Skill?.SkillId) === id && getSettings().skillLock;
      const handle = setTimeout(() => {
        if (!valid()) return;
        if ((!right && locks.has(id)) || !toggle(id, right)) return;
        suppress = true;
        ctx.notify?.(right ? `已记住 ${item.Skill.Name} 技能辅助，左键点一下取消` :
          `已启用 ${item.Skill.Name} 技能辅助` + (mobile ? '，继续按住可记住' : '，点一下取消'));
      }, shanhe ? 500 : 2000);
      timer = ctx.scope.add(() => clearTimeout(handle));
      if (mobile && !right) {
        const memoryHandle = setTimeout(() => {
          if (!valid()) return;
          if (!toggle(id, true)) return;
          suppress = true;
          ctx.notify?.(`已记住 ${item.Skill.Name} 技能辅助，点一下取消`);
        }, shanhe ? 3000 : 5000);
        memoryTimer = ctx.scope.add(() => clearTimeout(memoryHandle));
      }
    };
    const wrapped = function(...args) { if (suppress && !s.automatic) { suppress = false; return; } rapid(); const result = original.apply(this, args); rapid(); return result; };
    if (canLock && handler && typeof item.on === 'function' && typeof item.off === 'function') {
      item.off('click', item, original); item.on('click', item, wrapped, originalArgs);
      clean.push(() => { item.off('click', item, wrapped); if (!item.destroyed) item.on('click', item, original, originalArgs); });
      for (const [event, fn] of [['mousedown',down],['mouseup',cancel],['mouseout',cancel]]) {
        item.on(event, owner, fn); clean.push(() => item.off(event, owner, fn));
      }
    }
    // SkillItem.on redirects to a private dispatcher; right-button events
    // must also be registered on the Sprite that receives Laya mouse input.
    const rightDown = event => down(event, true);
    const dispatcher = ctx.window.Laya?.EventDispatcher?.prototype;
    const rightTarget = item.eventDispatcher && dispatcher ? dispatcher : item;
    const raw = rightTarget !== item;
    if (canLock) for (const [event, fn] of [['rightmousedown',rightDown],['rightmouseup',cancel],['mouseout',cancel]]) {
      if (raw) {
        rightTarget.on.call(item,event,owner,fn);
        clean.push(() => rightTarget.off.call(item,event,owner,fn));
      } else if (typeof item.on === 'function' && typeof item.off === 'function') {
        item.on(event,owner,fn); clean.push(() => item.off(event,owner,fn));
      }
    }
    const Laya = ctx.window.Laya;
    if (canLock && typeof Laya?.Text === 'function' && typeof item.addChild === 'function') {
      label = new Laya.Text(); label.name = 'sgs-play-assist-lock'; label.text = '自\n动';
      label.fontSize = 7; label.leading = 1; label.font = 'Microsoft YaHei'; label.mouseEnabled = false;
      label.align = 'center'; label.valign = 'middle'; label.zOrder = 1;
      label.width = 7; label.height = 17;
      item.addChild(label); clean.push(() => { if (!label.destroyed) label.destroy(true); });
    }
    let rapidRestore = null, rapidTarget = null;
    const rapid = (enabled = getSettings().rapid) => {
      const auto = item.autoReset;
      if (rapidRestore && auto !== rapidTarget) { rapidRestore(); rapidRestore = null; rapidTarget = null; }
      if (enabled && auto && !rapidRestore) {
        const own = Object.getOwnPropertyDescriptor(auto, 'Value');
        if (!own || own.configurable) {
          const descriptor = { configurable:true, get:() => false, set:() => {} };
          Object.defineProperty(auto, 'Value', descriptor);
          rapidTarget = auto;
          rapidRestore = () => { const now = Object.getOwnPropertyDescriptor(auto,'Value'); if (now?.get === descriptor.get) { if (own) Object.defineProperty(auto,'Value',own); else delete auto.Value; } };
        }
      } else if (!enabled && rapidRestore) { rapidRestore(); rapidRestore = null; rapidTarget = null; }
    };
    // Rapid-only buttons (Caifeng, Zhiheng, Mingce, ...) create their timer
    // on first click. Observe it afterwards without moving a native listener.
    if (!canLock && typeof item.on === 'function' && typeof item.off === 'function') {
      const afterClick = () => rapid();
      item.on('click', owner, afterClick);
      clean.push(() => item.off('click', owner, afterClick));
    }
    return {id, canLock, label, rapid, dispose:ctx.scope.add(() => { cancel(); rapidRestore?.(); clean.reverse().forEach(fn => fn()); })};
  }
  function clear() {
    huamu.clear(); quandao.clear(); jiyu.clear(); cailian.clear(); wangmingshan.clear();
    tianshu.clear(); quanyu.clear(); zhuohun.clear(); peixiu.clear(); xushao.clear();
    if (!state) return;
    for (const b of state.bindings.values()) b.dispose();
    state.barClean?.forEach(fn => fn());
    state.clean.reverse().forEach(fn => fn()); state = null;
    locks = new Set(remembered);
    notify();
  }
  let roomMode;
  function resetRound() { huamu.clear(); currentSeat = null; sourceCard = null; wuxie = null; judgementFlower = null; }
  function bind(scene, self) {
    clear(); const s = state = {scene,self,seat:self.seat,bindings:new Map(),clean:[],bar:0,selector:0,submittedBar:-1,submittedSelector:-1,lastSkill:0,pending:false};
    const ged = scene.ged || read(() => ctx.game.getDispatcher());
    if (typeof ged?.on === 'function' && typeof ged?.off === 'function') {
      const event = 'RESUM_KEY_FRAME_STATUS_UPDATE';
      const restore = frame => jiyu.restoreFrame(scene, frame);
      ged.on(event, s, restore);
      s.clean.push(ctx.scope.add(() => ged.off(event, s, restore)));
      // Cached windows open synchronously. A cold load announces itself once
      // the native board has been created. Keep the normal tick as fallback.
      for (const type of ['OPEN_WINDOW', 'OPENED_WINDOW', 'UPDATE_WINDOW', 'windowClosed']) {
        ged.on(type, s, xushao.onWindow);
        s.clean.push(ctx.scope.add(() => ged.off(type, s, xushao.onWindow)));
      }
    }
    const patch = (target,key,fn) => { if (typeof target?.[key] === 'function') s.clean.push(ctx.scope.patch(target,key,original => function(...args) { const result = original.apply(this,args); fn(...args); schedule(s); return result; })); };
    syncBar(s);
    const releaseEquip = bindCailianEquipment(ctx.scope, self, () => getSettings().sunhanhuaAssist && alive(s));
    if (releaseEquip) s.clean.push(releaseEquip);
    const updateCailian = () => {
      if (s !== state || selectorSkill(self.spellSelector) !== HUAGUANG) return;
      cailian.update(getSettings().sunhanhuaAssist && alive(s) ? self : null);
    };
    patch(self.spellSelector,'Show',() => { s.selector++; updateCailian(); });
    patch(self.spellSelector,'UpdateBtnState',updateCailian);
    // A manual click may get there first, while the selector is still visible.
    const selector = self.spellSelector;
    if (typeof selector?.btnClick === 'function') s.clean.push(ctx.scope.patch(selector, 'btnClick', original => function(btn, ...args) {
      if (selectorSkill(this) === DANGMO && enabled(btn) && this.btnList?.includes(btn)) s.submittedSelector = s.selector;
      return original.call(this, btn, ...args);
    }));
    patch(self,'StartSelectSkillItem',(_trigger, skill) => { s.askedSkillId = Number(skill?.SkillId ?? skill?.ID); });
    if (ctx.ui.nativeTheme?.watch) s.clean.push(ctx.ui.nativeTheme.watch(() => paint()));
  }
  function syncBar(s) {
    const bar = buttonBar(s.self);
    if (s.barNode === bar) return;
    s.barClean?.forEach(fn => fn());
    s.barNode = bar; s.bar++; s.barClean = []; s.recast = null;
    const canBindRecast = typeof bar?.Update === 'function' && typeof bar.ApplyButton === 'function';
    for (const key of ['Show','Update']) if (typeof bar?.[key] === 'function') {
      s.barClean.push(ctx.scope.patch(bar,key,original => function(...args) {
        const result = original.apply(this,args);
        if (key === 'Update' && canBindRecast) syncRecastConfirm(this);
        if (key === 'Show') { s.bar++; s.barAskedSkillId = s.askedSkillId; }
        schedule(s); return result;
      }));
    }
    if (!canBindRecast) return;
    s.barClean.push(ctx.scope.patch(bar, 'ApplyButton', original => function(name, ...args) {
      const action = s.recast;
      if (action && (name === 'btnOK' || name === 'btnReset')) {
        s.recast = null;
        const sameRecast = this.resultFuncs === action.callbacks && read(() => cardSelection(s.self) === action.context &&
          recastCard(s, this, action.context) === action.card);
        if (sameRecast && (name === 'btnReset' || enabled(action.reset) &&
            read(() => this.buttonEnabledFunc.call(this.thisObj, 'btnReset')))) {
          action.ok.enabled = false;
          action.reset.enabled = false;
          name = 'btnReset';
        } else if (name === 'btnOK' && action.added) {
          // A click on an expired alias needs fresh native OK authorization.
          if (!visible(this) || !alive(s)) return;
          this.Update();
          if (s.recast?.ok === action.ok || !enabled(action.ok)) return;
          action.ok.enabled = false;
        }
      }
      return original.call(this, name, ...args);
    }));
    s.barClean.push(() => {
      const action = s.recast;
      s.recast = null;
      if (action?.added && visible(bar) && bar.resultFuncs === action.callbacks) bar.Update();
    });
    syncRecastConfirm(bar);

    function syncRecastConfirm(bar) {
      if (s.barNode !== bar) return;
      s.recast = null;
      // The native update has already set visibility and legality for every button.
      const buttons = list(bar.btns);
      const reset = buttons.find(button => button.name === 'btnReset');
      if (!enabled(reset)) return;
      const ok = buttons.find(button => button.name === 'btnOK');
      const context = read(() => cardSelection(s.self));
      const card = read(() => recastCard(s, bar, context));
      if (!visible(ok) || !card) return;
      const added = !enabled(ok);
      if (added) ok.enabled = true;
      s.recast = { card, context, ok, reset, added, callbacks:bar.resultFuncs };
    }
  }
  function recastCard(s, bar, context) {
    const self = s.self;
    // Native InActiveState requires the deal phase with no pending attack or ask.
    if (self.seat?.InActiveState !== true || self.selectedSkillItem || self.spellSelector?.visible ||
        !visible(bar) || !isPlayCardBar(self, bar) || context?.Purpose !== 'deal' ||
        context.SelectResultCallback !== self.PlayCard_Result || Number(context.SpecifySkillId ?? 0) !== 0 ||
        Number(context.Skill?.ID ?? context.Skill?.SkillId ?? 0) !== 0 || self.SelectedTargetSeatIDs?.length !== 0) return null;
    const selector = context.CardSelector;
    if (selector?.SelectedCount !== 1 || selector.TurnCard) return null;
    const card = selector.FirstSelectedCard;
    if (card?.IsVirtualCard !== false || !(Number(card.CardId) > 0) || Number(card.FirstIndexSkillID) !== IRON_CHAIN ||
        Number(card.FirstSkillId) !== IRON_CHAIN) return null;
    const skill = card.FirstSkill;
    return skill?.CanRecast === true && skill.IsRecast === true && alive(s) ? card : null;
  }
  function button(s,name) {
    const bar = buttonBar(s.self), btn = list(bar?.btns).find(b => b.name === name);
    if (!alive(s) || !visible(bar) || s.submittedBar === s.bar || !enabled(btn)) return false;
    if (name === 'btnOK' && s.recast?.ok === btn) return false;
    const hasBarHandler = typeof bar.Button_Click === 'function';
    if (!hasBarHandler && !['onMouse','onClick','event'].some(key => typeof btn[key] === 'function')) return false;
    s.submittedBar = s.bar;
    if (!hasBarHandler) return nativeClick(btn);
    bar.Button_Click(btn);
    return true;
  }
  function choice(s,predicate, viaTouch = false) {
    const selector = s.self.spellSelector;
    if (!alive(s) || !visible(selector) || s.submittedSelector === s.selector) return false;
    const btn = list(selector.btnList).find(b => enabled(b) && predicate(b.data || b.Data || {},b));
    if (!btn || typeof selector.btnClick !== 'function') return false;
    s.submittedSelector = s.selector;
    if (viaTouch && typeof selector.onTouch === 'function') selector.onTouch({target:btn});
    else selector.btnClick(btn);
    return true;
  }
  function cancel(s) { return s.self.spellSelector?.visible ? choice(s,d => Number(d.sendData) === 255 || Number(d.sendData) === 0 && !d.callBack) : button(s,'btnCancel'); }
  function jizhiAction(s, context) {
    const { self, barAskedSkillId } = s;
    const bar = buttonBar(self);
    if (visible(self.spellSelector) || !visible(bar) || bar.thisObj !== self || !Array.isArray(bar.resultFuncs)) return false;
    if (JIZHI_IDS.includes(barAskedSkillId) && locks.has(barAskedSkillId) &&
        typeof self.SpellTouch_ConfirmResult === 'function' && bar.resultFuncs.includes(self.SpellTouch_ConfirmResult)) {
      button(s, 'btnOK');
      return true;
    }
    // JiZhiPo presents the optional discard as a separate, zero-card response.
    if (locks.has(JIZHI_BOUNDARY) && Number(context?.Skill?.SkillId ?? context?.Skill?.ID) === JIZHI_BOUNDARY &&
        typeof self.SpellEffect_PlayCardResult === 'function' && bar.resultFuncs.includes(self.SpellEffect_PlayCardResult)) {
      if (context.CardSelector?.SelectCountMax === 0 && context.CardSelector.CanCancel === true) button(s, 'btnCancel');
      return true;
    }
    return false;
  }
  function chooseCard(s, predicate = () => true, preferWuxie = false) {
    const hand = s.self.cardContainer, cards = list(hand?.cardUis), chosen = cards.filter(selected);
    if (chosen.length) return chosen.length === 1 && predicate(chosen[0]) &&
      selectionMatches(chosen[0], cardSelection(s.self)?.CardSelector);
    const pool = cards.filter(c => available(c) && predicate(c));
    const card = (preferWuxie && pool.find(isWuxie)) || pool[0];
    const bar = s.bar;
    return Boolean(card && select(card, true, hand) && s.self.cardContainer === hand && bar === s.bar);
  }
  function clickSkill(s,item, rapid) {
    if (!item.activated || item.Selected || !visible(item) || !rapid && Date.now() - s.lastSkill < SKILL_REPEAT_MS || !alive(s)) return false;
    s.lastSkill = Date.now(); s.automatic = true;
    try { return nativeClick(item); }
    finally { s.automatic = false; }
  }
  function declineQianfuFollowup(s, context, options) {
    if (!options.skillLock || !QIANFU_IDS.some(id => locks.has(id))) return false;
    const self = s.self, selector = self.spellSelector;
    const plain = value => String(value || '').replace(/<[^>]*>/g,'').replace(/\s/g,'');
    const texts = [context?.message, buttonBar(self)?.txtOptMsg?._innerHTML,
      selector?.visible ? selector.txtOptMsg?._innerHTML : ''].map(plain);
    const ids = [context?.Skill?.SkillId, context?.SpecifySkillId,
      s.scene.seatContainer?.selectContext?.Skill?.SkillId,
      selector?.visible ? selector.spell?.SkillId : 0].map(Number);
    const triggerId = data => Number(data.callBackParams?.[0]?.FirstTriggerParam?.SpellId ?? data.callBackParams?.[0]?.TriggerSpellData?.[0]?.SpellId);
    const forbidden = id => QIANFU_IDS.includes(id) || id === 3751;
    const triggerPrompt = selector?.visible && list(selector.btnList).some(b => forbidden(triggerId(b.data || b.Data || {})));
    const optional = ids.includes(3751) || texts.some(t => /是否.*(?:弃置.*牌.*(?:置于|放.*)牌堆顶|发动[“「]?迁附)/.test(t));
    if (!triggerPrompt && !optional) return false;
    if (selector?.visible) {
      // Other locked skills may still be chosen from a mixed trigger list.
      if (triggerPrompt && choice(s,d => !forbidden(triggerId(d)) && locks.has(triggerId(d)))) return true;
      // Seat_TriggerSpellMulti builds Cancel with a callback whose first
      // argument is null. It has no sendData; do not invoke a skill callback.
      choice(s,d => typeof d.callBack === 'function' && Array.isArray(d.callBackParams) &&
        d.callBackParams[0] === null && plain(d.label) === '取消' ||
        !d.callBack && [0,255].includes(Number(d.sendData)));
    } else button(s,'btnCancel');
    // A missing/disabled Cancel must keep this prompt manual, never fall
    // through to conversion confirmation, generic skill activation or OK.
    return true;
  }
  function lockedAction(s, context, message, options, priorityOnly) {
    if (!options.skillLock || !locks.size) return false;
    const self = s.self, selector = self.spellSelector, cards = list(self.cardContainer?.cardUis);
    if (selector?.visible) {
      if (choice(s,d => { const id = Number(d.callBackParams?.[0]?.FirstTriggerParam?.SpellId ?? d.callBackParams?.[0]?.TriggerSpellData?.[0]?.SpellId); return !QIANGZHI_IDS.includes(id) && locks.has(id); })) return true;
      const id = Number(selector.spell?.SkillId);
      if (locks.has(id)) {
        if (id === 295) {
          const hp = self.seat?.Hp;
          if (hp == null || hp === '' || !Number.isFinite(Number(hp))) return false;
          return choice(s,d => Number(d.sendData) === (Number(hp) < 1 ? 1 : 2));
        }
        if (id === 250 && currentSeat !== null) return choice(s,d => d.label === (currentSeat === Number(self.seat?.Index) ? '令其摸两张牌' : '摸一张牌'));
        if (id === 784) return choice(s,d => d.label === (String(selector.txtOptMsg?._innerHTML).includes('(您)') ? '选项二' : '选项一'));
      }
      return false;
    }
    const targets = targetContexts(s.scene, self).targets;
    const id = Number(context?.Skill?.SkillId ?? context?.Skill?.ID);
    if (locks.has(id)) {
      if (QIANFU_IDS.includes(id)) {
        // The native selector filters by current yin/yang state, card colour,
        // equipment restrictions and target legality. Select exactly one card;
        // keep target choice manual, and confirm only when native OK is enabled.
        if (!/请选择一张(?:黑|红)色牌，当(?:过河拆桥|火攻)使用/.test(message)) return false;
        if (cards.filter(selected).length > 1) return false;
        return chooseCard(s, () => true, true) && button(s,'btnOK');
      }
      if ([102,891].includes(id)) {
        const chosen = cards.filter(selected), suit = chosen[0]?.Card?.FlowerOnSeat;
        if (chosen.length > 2 || chosen.some(c => c.Card?.FlowerOnSeat !== suit || !selectionMatches(c, context.CardSelector))) return false;
        const pool = cards.filter(c => available(c) && Number(c.Card?.FlowerOnSeat) > 0).sort((a,b) => Number(isWuxie(b))-Number(isWuxie(a)));
        const flower = suit ?? pool.find(c => pool.filter(x => x.Card.FlowerOnSeat === c.Card.FlowerOnSeat).length >= 2)?.Card.FlowerOnSeat;
        const hand = self.cardContainer, bar = s.bar;
        for (const c of pool) {
          if (cards.filter(selected).length >= 2) break;
          if (!selected(c) && c.Card.FlowerOnSeat === flower &&
              (!select(c, true, hand) || self.cardContainer !== hand || bar !== s.bar)) return true;
        }
        return cards.filter(c => c.Card?.FlowerOnSeat === flower && selectionMatches(c, context.CardSelector)).length === 2 && button(s,'btnOK');
      }
      if ([101,3269,97,3260].includes(id)) return chooseCard(s, () => true, true) && button(s,'btnOK');
      if ([49,445].includes(id)) {
        if (message === '请选择一张要展示的手牌') return chooseCard(s) && button(s,'btnOK');
        if (message.includes('(您)')) return button(s,'btnCancel');
      }
      if (id === 716 && message === '请选择至多1名角色为目标，使其各摸一张牌') return button(s,'btnOK');
      if (id === 273) {
        const seats = list(s.scene.seatContainer?.seatUIs), active = seats.filter(x => x.Activated), target = seats[0]?.Activated ? seats[0] : active.length === 1 ? active[0] : null;
        if (target && !target.seat?.Selected) nativeClick(target,'SELECTE');
        return target ? button(s,'btnOK') : false;
      }
      // Judgement substitution requires the current judgement card. Never guess it from a stale hand.
      if (CONDITIONAL_SKILL_IDS.includes(id) && /鬼才|鬼道/.test(message)) {
        const judgement = judgementFlower;
        if ([3,4].includes(judgement)) return button(s,'btnCancel');
        if (![1,2].includes(judgement)) return false;
        if (!chooseCard(s,c => ![48,719].includes(id) || [3,4].includes(Number(c.Card?.FlowerOnSeat)))) return false;
        return button(s,'btnOK');
      }
    }
    // TouchSkillItem ends the current selector before starting another one.
    // Equipment skills can use the general prompt without a selected button.
    // The Shanhe auto-player explicitly yields an ordinary play to a ready
    // skill. A manual selection must never be taken over on a timer tick.
    const choosingSkill = self.selectedSkillItem || context?.Purpose === 'general' || context?.Purpose === 'discard' ||
      !priorityOnly && (targets || context?.CardSelector?.SelectedCount > 0 || cards.some(selected) ||
        list(self.cardContainer?.equipCardUis).some(selected));
    for (const item of list(self.skillItems).filter(x => supported(x) && locks.has(Number(x.Skill?.SkillId)))) {
      if (QIANGZHI_IDS.includes(Number(item.Skill.SkillId)) || JIZHI_IDS.includes(Number(item.Skill.SkillId))) continue;
      const kind=skillKind(Number(item.Skill.SkillId));
      if (kind==='yingyuan' || kind==='weishu' || kind==='longyin' && !redShaOwnTurn(s,sourceCard,currentSeat)) continue;
      if (Number(item.Skill.SkillId) === 62 && Number(self.seat?.Hp) <= 1) {
        const usableHeal = Number(self.seat?.Hp) === 1 && !self.seat.CannotUseCardBySeatState && list(self.seat.HandCards).some(c =>
          [3,82].includes(Number(c.FirstSkillId)) && !list(self.seat.CantUseCardIds).includes(c.CardId) &&
          read(() => self.seat.IsNotAllowByXiaHui(c)) === false && read(() => self.seat.checkOperateType(2,256,c)) === true && !(Number(c.FirstSkillId) === 3 && c.FirstSkill?.IsNotAllowTaoByFuTaiBoss));
        if (!usableHeal) continue;
      }
      if (message === '是否发动' + item.Skill.Name && button(s,'btnOK')) return true;
      if (!choosingSkill && clickSkill(s,item,options.rapid)) return true;
    }
    return false;
  }
  function processActions(s, priorityOnly = false) {
    if (!s || s !== state || disposed || ended || ctx.scope.signal.aborted) return false;
    const options = getSettings();
    if (!hasActions(options, s.scene, priorityOnly) || !alive(s)) return false;
    const hand = s.self.cardContainer;
    const context = hand?.selectCardContext ?? hand?.SelectContext;
    const { bar, selector, priorityAction } = s;
    if (priorityOnly && priorityAction && priorityAction.context === context && priorityAction.bar === bar &&
        priorityAction.selector === selector && Date.now() < priorityAction.until) return true;
    if (!run(s, context, priorityOnly, options)) return false;
    // A skill can send an action before the client replaces the ordinary prompt.
    s.priorityAction = { context, bar, selector, until: Date.now() + SKILL_REPEAT_MS };
    return true;
  }
  function run(s, context, priorityOnly, opt) {
    const self = s.self, gc = gameContext();
    const selection = selectorSkill(self.spellSelector);
    if (opt.sunhanhuaAssist && selection === HUAGUANG) return false;
    if (opt.sunhanhuaAssist && selection === DANGMO) {
      const only = onlyDangmoOption(self.spellSelector, s.seat);
      return !!only && choice(s, (_, button) => button === only, true);
    }
    const barMessage = buttonBar(self)?.txtOptMsg?._innerHTML;
    const message = String(context?.message || context?.Message || barMessage || '').replace(/<[^>]*>/g,'');
    const specify = Number(context?.SpecifySkillId), skill = Number(context?.Skill?.SkillId ?? context?.Skill?.ID);
    if ([specify, skill, context?.Skill?.ID, selection].some(isPeixiuSkill)) return false;
    // A card prompt can arrive before the old target selector and skill buttons
    // disappear. TouchSkillItem would end the new selection, even on a discard.
    if (!self.spellSelector?.visible) {
      const { targets, mismatch } = targetContexts(s.scene, self);
      const hand = self.cardContainer, cardSelector = context?.CardSelector;
      if (mismatch || cardSelection(self) !== context || hand?.dragIng || hand?.dragCardUi ||
          (cardSelector && self.seat?.CurrentCardSelector && self.seat.CurrentCardSelector !== cardSelector)) return false;
      // The optional target removal after Luanji is a separate prompt, even
      // when the old two-card selector is still visible behind it.
      const targetId = Number(targets?.Skill?.SkillId ?? targets?.Skill?.ID);
      const removalPrompt = /请选择一名角色[，,]令其不成为万箭齐发的目标/.test(
        String(barMessage || message).replace(/<[^>]*>|\s/g,''));
      const removalSkill = [skill, targetId].some(id => [102,891].includes(id) && locks.has(id));
      if (opt.skillLock && ((removalSkill && /取消/.test(message) && /目标/.test(message)) ||
          (removalPrompt && [102,891].some(id => locks.has(id))))) {
        const count = list(s.scene.seatContainer?.seatUIs).filter(x => (x.seat ?? x.Seat)?.Selected).length;
        if (count >= Math.max(1, Number(targets?.SelectCountMin || 0))) button(s,'btnOK');
        else if (!count && locks.has(891) && ![skill, targetId].includes(102) &&
            (targets || removalPrompt && barMessage) && targets?.CanCancel !== false && !targets?.SelectedTargetCount &&
            onlyEnemiesRemain(s.scene, self.seat, gc, roomMode)) button(s,'btnCancel');
        return true;
      }
      // Equipment, discards and target-only requests can have no skill ID or
      // no selected skill button. Protect the whole prompt, even before click 1.
      if (multiple(targets) || multiple(targets?.TargetSelector) || multipleTargets(targets?.Skill) ||
          multipleTargets(context?.Skill) || multipleTargets(self.selectedSkillItem?.Skill)) return false;
      const ownMaterials = opt.skillLock && locks.has(skill) && [102,891,3824].includes(skill);
      if (!ownMaterials && (multiple(context) || multiple(cardSelector) || multipleCards(context?.Skill) ||
          multipleCards(self.selectedSkillItem?.Skill))) return false;
      if (specify === 3 && (!context.Purpose || context.Purpose === 'deal' || context.Purpose === 'none')) {
        const mine = self.seat?.Index;
        const asking = list(s.scene.seatContainer?.seatUIs).filter(x => x?.seat?.IsAskingTao);
        const target = gc?.NextSpellTargets?.[0] ?? (asking.length === 1 ? asking[0].seat.Index : undefined);
        const known = Number.isInteger(mine) && mine >= 0 && mine < 255 && Number.isInteger(target) &&
          target >= 0 && target < 255 && asking.every(x => x.seat.Index === target);
        const dying = Number.isFinite(self.seat?.Hp) && self.seat.Hp <= 0;
        if (known && dying && target === mine && opt.skillLock && locks.has(62) &&
            list(self.skillItems).some(item => !item?.destroyed && Number(item?.Skill?.SkillId) === 62)) {
          if (chooseCard(s,c => [3,82].includes(Number(c.Card?.FirstSkillId)))) button(s,'btnOK');
          return true;
        }
        if (opt.skipTao && known && !dying && !self.seat?.IsAskingTao && target !== mine) return cancel(s);
        return confirmSelection(s, context, priorityOnly, opt, skill, message);
      }
    }
    if (opt.skillLock && JIZHI_IDS.some(id => locks.has(id)) && jizhiAction(s, context)) return true;
    // Both native versions share the draw response. Keep target/show-hand
    // selection manual, including when generic auto-confirm is enabled.
    if (opt.skillLock && QIANGZHI_IDS.some(id => locks.has(id))) {
      const selector = self.spellSelector;
      const prompt = String(selector?.visible ? selector.txtOptMsg?._innerHTML || '' : message).replace(/<[^>]*>/g,'').replace(/\s/g,'');
      const involved = [specify,skill,selection,Number(s.scene.seatContainer?.selectContext?.Skill?.SkillId)].some(id => QIANGZHI_IDS.includes(id) && locks.has(id));
      if (selector?.visible && QIANGZHI_IDS.includes(selection) && locks.has(selection)) {
        if (prompt === '是否摸一张牌') choice(s,d => !d.callBack && Number(d.sendData) === 1);
        return true;
      }
      if (!selector?.visible && prompt === '是否发动强识，摸一张牌') return button(s,'btnOK');
      if (involved || /强识/.test(prompt)) return true;
    }
    if (declineQianfuFollowup(s,context,opt)) return true;
    // The card context can outlive its prompt. These skills need the current bar text first.
    if (opt.skillLock && locks.size && extended.run(s,context,barMessage || message,sourceCard,currentSeat,gc)) return true;
    if ([specify,skill,selection].includes(13)) {
      const sceneName = s.scene.SceneName || s.scene.sceneName || s.scene.name;
      if (!opt.skipWuxie || sceneName !== SHANHE_BATTLE_SCENE) return;
      const mine = Number(self.seat.Index), inquiry = wuxie;
      const ownTurn = currentSeat === null ? read(() => self.seat.InOwnRound2) === true : currentSeat === mine;
      if (!ownTurn || !inquiry || ![mine, 250, 255].includes(inquiry.recipient)) return;
      const targets = inquiry.delayedTargets;
      if (targets && (!targets.length || targets.some(target => target === mine ||
        !Number.isInteger(target) || target < 0 || target >= 250))) return;
      if (cancel(s)) {
        if (wuxie === inquiry) wuxie = null;
        return true;
      }
      return;
    }
    if (opt.skipAssist && list(buttonBar(self)?.btns).some(b => b.name === 'btnOK' && String(b.label).replace(/\s/g,'') === '助战')) return cancel(s);
    if (opt.fireAttack && Number(self.seat?.LastAttackByTheSkill?.ID) === 83 && (message.includes('请选择一张卡牌用于展示') || message.includes('色的手牌，对'))) {
      const candidate = () => list(self.cardContainer?.cardUis).some(c => selected(c) || available(c));
      if (read(() => self.seat.HasSkill(3744)) && message.includes('色的手牌，对')) {
        const convert = list(self.skillItems).find(x => Number(x.Skill?.SkillId) === 3744);
        if (convert && !convert.Selected && convert.activated) {
          // Native skill selection is synchronous; retain its own legal-card filtering.
          s.automatic = true; try { nativeClick(convert); } finally { s.automatic = false; }
          if (!candidate() && convert.Selected) { s.automatic = true; try { nativeClick(convert); } finally { s.automatic = false; } }
        }
      }
      if (!candidate()) button(s,'btnCancel');
      else if (chooseCard(s)) button(s,'btnOK');
      return true;
    }
    if (lockedAction(s,context,message,opt,priorityOnly)) return true;
    return confirmSelection(s, context, priorityOnly, opt, skill, message);
  }
  function confirmSelection(s, context, priorityOnly, opt, skill, message) {
    if (priorityOnly || !opt.autoConfirm || s.self.spellSelector?.visible || !message || /手气卡|更换手牌|替换现有的手牌|连环|业炎/.test(message)) return;
    if (skill !== IRON_CHAIN && Number(context?.Skill?.ID) !== IRON_CHAIN && read(() => autoConfirmReady(s, context))) button(s,'btnOK');
  }
  function observe() {
    const next = read(() => ctx.game.getServerProxy()); if (next === proxy) return;
    proxyCleanup.forEach(fn => fn()); proxyCleanup = []; proxy = next; roomMode = undefined;
    resetRound();
    jiyu.reset(); quanyu.clear(); zhuohun.clear();
    if (typeof proxy?.on !== 'function' || typeof proxy?.off !== 'function') return;
    const owner = {}, bind = (event, fn) => {
      const p = proxy;
      // Laya delivers to the observers in registration order. This one can
      // precede the game manager, including for the first HP and turn updates.
      const observePacket = packet => {
        try { fn(packet); }
        catch (error) {
          resetRound();
          queueMicrotask(() => {
            if (!disposed && !ctx.scope.signal.aborted && p === proxy) read(() => ctx.reportError?.(error));
          });
        }
      };
      p.on(event, owner, observePacket);
      proxyCleanup.push(ctx.scope.add(() => p.off(event, owner, observePacket)));
    };
    const finishRound = () => { ended = true; endedScene = state?.scene ?? ctx.game.getScene(); resetRound(); jiyu.reset(); clear(); };
    const beginRound = () => { if (ended) resetRound(); ended = false; endedScene = undefined; };
    bind('MsgGameOver',() => { finishRound(); notify(); });
    bind('MsgGameRoundNtf',packet => { if (field(packet,'isPassed')) finishRound(); });
    bind('ClientSitdownRep',packet => { if (field(packet,'Result') === 1) roomMode = field(packet,'RealModel'); });
    bind('CsClientReconnectinfoNtf',packet => { roomMode = field(packet,'TypeID'); });
    bind('ClientLoginRep',() => { roomMode = undefined; });
    bind('ClientLeavetableRep',() => { roomMode = undefined; finishRound(); notify(); });
    bind('MsgGamePlayCardNtf',beginRound);
    bind('MsgReconnectGame',() => { beginRound(); huamu.clear(); jiyu.reset(); quanyu.clear(); zhuohun.clear(); wangmingshan.clear(); });
    bind('MsgGameTurnNtf',packet => {
      huamu.clear();
      if (field(packet,'IsResume')) beginRound();
      const id = Number(field(packet,'SeatID'));
      currentSeat = Number.isInteger(id) && id >= 0 && id < 255 ? id : null;
      if (state) zhuohun.startTurn(seatUIs(state.scene, state.self), currentSeat, field(packet, 'TurnCnt'), !!field(packet, 'IsResume'));
      wuxie = null;
    });
    bind('GsCGamephaseNtf',packet => {
      const seat = Number(field(packet,'SeatID'));
      if (Number.isInteger(seat) && seat >= 0 && seat < 255) currentSeat = seat;
      if (field(packet, 'Round') === 0) huamu.clear();
      if (state && field(packet, 'Round') === 0) zhuohun.startTurn(seatUIs(state.scene, state.self), seat);
      wuxie = null;
    });
    bind('GsCUpdateRoleDataExNtf', packet => { jiyu.observe(packet); if (state) quanyu.observe(packet); });
    bind('GsCUpdateHpNtf', packet => {
      if (state) zhuohun.observe(packet, state.self, seatUIs(state.scene, state.self));
    });
    bind('GsCTriggerSpellEnq',() => { wuxie = null; });
    function hint(kind, packet) {
      if (!state || (kind === 'card' && !huamu.active)) return;
      if (kind === 'spell' && field(packet, 'SpellID') !== 3116) return;
      if (alive(state, undefined, false)) huamu.observe(state.self, kind, packet);
    }
    bind('MsgNtfUseCardType', packet => hint('convert', packet));
    bind('PubGsCUseCard',packet => {
      hint('card', packet);
      wuxie = null;
      const id = Number(field(packet,'CardID')), meta = read(() => ctx.game.getCardMeta(id));
      const rawSpell=Number(field(packet,'spellID') ?? field(packet,'SpellID') ?? field(packet,'spellId'));
      // Native PubGsCUseCard uses lowercase spellID. A normal, unconverted
      // physical card may use zero; recover only an explicitly known Sha.
      const spell=rawSpell === 0 && (meta?.name === '杀' || meta?.cardClass === 'Sha') ? 1 : rawSpell;
      sourceCard = {seat:Number(field(packet,'SeatID')),spell,suit:Number(meta?.suit),
        castId:rawSpell,redMaterials:[1,2].includes(Number(meta?.suit)),mayBeSha:spell===1 || read(()=>field(packet,'Spell').IsThis(1))===true};
    });
    bind('PubGsCUseSpell',packet => {
      hint('spell', packet);
      wuxie = null;
      const ids=field(packet,'CardIDs');
      if (!Array.isArray(ids) || !ids.length || ids.length>128) return;
      const metas=ids.map(id=>read(()=>ctx.game.getCardMeta(Number(id))));
      const spell=Number(field(packet,'SpellID') ?? field(packet,'spellID'));
      const native=field(packet,'Spell');
      sourceCard={seat:Number(field(packet,'SeatID')),spell,castId:spell,
        suit:metas.length===1 ? Number(metas[0]?.suit) : metas.every(m=>[1,2].includes(Number(m?.suit))) ? 1 : NaN,
        redMaterials:metas.every(m=>[1,2].includes(Number(m?.suit))),
        mayBeSha:spell===1 || read(()=>native.IsThis(1))===true};
    });
    bind('GsCTriggerSpellNew',packet => {
      const data = list(field(packet,'TriggerSpellData'));
      const first = field(packet,'FirstTriggerParam');
      const trigger = first || data[0];
      const spell = Number(field(packet,'SrcSpellID'));
      // The first parameter is the number of nullifications already played
      // against this trick. Later asks can still name the original trick.
      wuxie = null;
      if (Number(trigger?.SpellId) === 13 && trigger.Datas?.[0] === 0 && spell !== 13) {
        const delayed = [11, 15, 84].includes(spell) || read(() => {
          const source = field(packet,'SrcSpell');
          return source?.IsJinNang === true && source.IsJudgeSkill === true;
        });
        // TriggerSeatId is the responder; Targets identifies who will be judged.
        wuxie = {recipient:Number(field(packet,'TriggerSeatId')), delayedTargets:delayed ? list(trigger.Targets) : null};
      }
      const triggers=[first,...data].filter(Boolean);
      // A native 龙吟 inquiry proves the resulting card is Sha. Bind that
      // proof to the source caster/skill and known red materials, rather than
      // maintaining a whitelist of conversion skills or calling a red 闪 Sha.
      if (sourceCard?.redMaterials && Number(field(packet,'SrcSpellCasterSeat'))===sourceCard.seat &&
        triggers.some(t=>[446,21003].includes(Number(t.SpellId))) &&
        (spell===sourceCard.castId || spell===1 && sourceCard.mayBeSha)) sourceCard.spell=1;
    });
    // Old journal zone 3 / owner 255 is the public judgement processing area.
    bind('PubGsCMoveCard',packet => {
      if (Number(field(packet,'FromZone')) === 3 && Number(field(packet,'FromID')) === 255) judgementFlower = null;
      if (Number(field(packet,'ToZone')) !== 3 || Number(field(packet,'ToID')) !== 255) return;
      const ids = field(packet,'CardIDs');
      const meta = Array.isArray(ids) && ids.length === 1 ? read(() => ctx.game.getCardMeta(Number(ids[0]))) : null;
      const flower = Number(meta?.suit); judgementFlower = [1,2,3,4].includes(flower) ? flower : null;
    });
    bind('ClientLoginRep',() => { finishRound(); locks = new Set(remembered); notify(); });
  }
  function syncState() {
    observe();
    const scene = ctx.game.getScene(), self = scene?.SelfSeatUi;
    if (ended && scene && scene !== endedScene) { ended = false; endedScene = undefined; }
    if (state && (state.scene !== scene || state.self !== self || state.seat !== self?.seat)) { clear(); resetRound(); }
    if (!self?.seat) jiyu.reset();
    if (isNativePokerTable(scene) || !self?.seat || !self.cardContainer || isShanheSeatPending(scene, self)) {
      clear(); resetRound(); return;
    }
    if (!state && !ended) bind(scene,self);
    if (state) syncBar(state);
    return { scene, self };
  }
  function refresh() {
    if (disposed || ctx.scope.signal.aborted) return;
    try {
      const currentState = syncState();
      if (!currentState) return;
      const { scene, self } = currentState;
      const s = state, live = alive(s, scene);
      const options = getSettings();
      // Pause/temporary operation restrictions suspend execution, not this round's configuration.
      quandao.update(self, Boolean(options.quandaoCount) && live);
      huamu.update(self, live || (huamu.active && alive(s, scene, false)));
      wangmingshan.update(live && options.wangmingshanAssist ? self : null);
      cailian.update(live && options.sunhanhuaAssist ? self : null);
      jiyu.update(scene, self, options.jiyuAssist && (live || alive(s, scene, false, { allowTrusteeship: true, allowDead: true })));
      tianshu.update(scene, self, Boolean(options.tianshuAssist) && live);
      xushao.update(live && options.xushaoAssist ? scene : null);
      peixiu.update(scene, !ended && Boolean(options.peixiuAssist));
      const showQuanyu = options.quanyuAssist && (live || alive(s, scene, false));
      const showZhuohun = options.zhuohunAssist && live;
      if (showQuanyu || showZhuohun) {
        const seats = seatUIs(scene, self);
        if (showQuanyu) quanyu.update(scene, seats, live); else quanyu.hide();
        zhuohun.update(self, seats, showZhuohun);
      } else { quanyu.hide(); zhuohun.hide(); }
      if (!live || state !== s || ended || disposed || ctx.scope.signal.aborted) return;
      const current = new Set(list(self.skillItems).filter(item => item?.Skill && !item.destroyed && (supported(item) || options.rapid)));
      for (const [item,b] of s.bindings) if (!current.has(item) || Number(item.Skill?.SkillId) !== b.id ||
          b.canLock !== supported(item)) { b.dispose(); s.bindings.delete(item); }
      for (const item of current) {
        if (!s.bindings.has(item)) s.bindings.set(item,bindSkill(s,item));
        s.bindings.get(item).rapid(options.rapid === true);
      }
      paint(options); schedule(s, options); notify(options);
    } catch (error) { clear(); ctx.reportError?.(error); }
  }
  function tick() {
    if (typeof ctx.game.withSceneCycle === 'function') ctx.game.withSceneCycle(refresh);
    else refresh();
  }
  function dispose() { if (disposed) return; disposed = true; jiyu.reset(); clear(); proxyCleanup.forEach(fn => fn()); releases.splice(0).reverse().forEach(fn => fn()); }
  tracked(dispose);
  if (ctx.playActions) releases.push(ctx.playActions.registerPriority((scene, self) => {
    syncState();
    if (state?.scene !== scene || state?.self !== self) return false;
    return processActions(state, true);
  }));
  const interval = setInterval(tick,160); tracked(() => clearInterval(interval)); tick();
  return {getSkills,toggle,tick,dispose};
}
