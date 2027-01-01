import { textNode } from './controls.js';
import { read } from './native-model.js';
import { readInventory } from './model.js';
import { resolveSkinManager } from './runtime.js';
import { createNativeCatalogueButton } from './native-catalogue-button.js';
import { cachedNativeWindow, isMountedWindowNode, watchNativeWindowEvents } from '../../shared/window-cache.js';
import { classicOnly, createMatchSkinEntry, ensureClassicCard } from './match-skin-entry.js';
import { createNativeVoicePicker } from './native-voice-picker.js';
import { createCardActions } from './card-actions.js';
import { findNativeListenerOwner } from '../../shared/native-manager.js';

const windows = ['ChangeSkinWindow', 'SelectSkinWindow'];

function isSelector(node, unlockNative) {
  const name = node?._className_;
  if (!windows.includes(name) || !unlockNative && name !== 'ChangeSkinWindow' || typeof node.Close !== 'function') return false;
  const view = node.selectView;
  return Array.isArray(view?.itemList) && Array.isArray(view.list) && view.pannelContent && typeof view.closeSelectSure === 'function';
}

function findSelector(stage, unlockNative) {
  const limit = 1500;
  const queue = [stage];
  for (let i = 0; i < queue.length; i++) {
    const node = queue[i];
    if (!node || node.destroyed || node.visible === false) continue;
    if (isSelector(node, unlockNative)) return node;
    const children = node._children;
    if (Array.isArray(children)) for (let j = children.length - 1; j >= 0 && queue.length < limit; j--) queue.push(children[j]);
  }
  return null;
}

function attachSelector(ctx, local, laya, owner, openYjcm, openForms, openMobile, openVoice, changed, other) {
  const view = owner.selectView, content = view.pannelContent, stage = laya.stage;
  const scene = ctx.game.getScene();
  const account = ctx.native.account().id;
  const selectingGeneral = owner._className_ === 'SelectSkinWindow';
  const mounted = () => laya.stage === stage && owner.selectView === view && view.pannelContent === content && isMountedWindowNode(stage, owner);
  const visible = () => !ctx.scope.signal.aborted && ctx.game.isInGame?.() && scene === ctx.game.getScene() && mounted();
  const nativeEnabled = () => ctx.settings.get('unlockSkin', false) === true;
  const crossEnabled = () => (openYjcm || openMobile) && !selectingGeneral && ctx.settings.get('crossServer', false) === true;
  const enabled = () => visible() && (other ? other.valid() : nativeEnabled() || crossEnabled() || ctx.settings.get('advanced', true));
  const generalId = () => Number(view.realGeneralID);
  const portraitTarget = () => other ? other.valid() && local.allowsPortrait(other.target) && other.target :
    local.ownPortraitTarget(Number(owner.generalID) || generalId());
  const canChooseNative = () => visible() && (other ? other.valid() && generalId() === other.target.id :
    nativeEnabled() && (selectingGeneral || local.hasOwnGeneral(generalId())));
  const actions = new Map();
  const shortcuts = createCardActions(ctx, local, laya, view, enabled, () => shortcuts.update(actions, sameName));
  const theme = ctx.ui.nativeTheme;
  const crossActions = [];
  const sources = [{ value: 'ol', label: 'OL' }, { value: 'cross', label: '一将成名', open: openYjcm },
    { value: 'mobile', label: '移动版', open: openMobile }];
  let closeCatalogue, tabs, embedded, tabEvent, resetAction, choosingUpcoming, disposed = false;
  let sameName = new Map(), sameNameFailed = false;
  let palette = theme.palette;

  // The game reuses ConfirmWin after detaching it. Only a mounted prompt
  // covers the selector, and ordinary PromptLayer messages do not.
  const dispatcher = read(() => ctx.game.getDispatcher());
  const prompt = findNativeListenerOwner(dispatcher, ['SHOW_COMFIRM_TIPS_EVENT'],
    layer => typeof layer?.HideConfirmWin === 'function');
  function covered() {
    const layer = prompt?.parent ? prompt : stage._children?.find(node =>
      node.name === 'PromptLayer' || (node.layerOrder ?? node.LayerOrder) === 6);
    if (isMountedWindowNode(stage, layer?.ConfirmWin ?? layer?.confirmWin) ||
        isMountedWindowNode(stage, layer?.coverSprite)) return true;
    const siblings = owner.parent?._children;
    const index = siblings?.indexOf(owner);
    return siblings?.some((node, i) => i > index && node.visible !== false &&
      !node.destroyed && (node.IsModal || typeof node.Close === 'function'));
  }

  function mountCataloguePanel(host, source, target, suspend) {
    const panel = view.pannel, wasVisible = panel.visible;
    embedded = { target, account: ctx.native.account().id, panel, wasVisible };
    tabs.OnlyUpdateTab(sources.indexOf(source));
    panel.visible = false;
    let last;
    function align() {
      if (!mounted() || covered()) {
        if (!host.hidden) {
          suspend();
          host.shadowRoot.activeElement?.blur();
          host.hidden = true;
        }
        return;
      }
      if (host.hidden) host.hidden = false;
      const { x, y, scaleX, scaleY } = laya.Utils.getTransformRelativeToWindow(panel, 0, 0);
      const frame = [x, y, scaleX, scaleY, panel.width, panel.height, stage.canvasDegree, panel.y];
      if (last && frame.every((value, i) => value === last[i])) return;
      last = frame;
      host.style.setProperty('--toolbar-lift', Math.max(0, Math.min(12, panel.y - 40)) + 'px');
      laya.Utils.fitDOMElementInArea(host, panel, 0, 0, panel.width, panel.height);
    }
    align();
    const events = ['ON_SHOW_COMFIRM_TIPS_EVENT', 'CONFIRMWINDOW_CLOSE'];
    if (dispatcher?.on && dispatcher.off) for (const type of events) dispatcher.on(type, host, align);
    laya.timer.frameLoop(3, host, align);
    return () => {
      if (dispatcher?.on && dispatcher.off) for (const type of events) dispatcher.off(type, host, align);
      laya.timer.clear(host, align);
      embedded = null;
      if (!panel.destroyed) panel.visible = wasVisible;
      if (tabs && !tabs.destroyed) tabs.OnlyUpdateTab(0);
    };
  }

  function cancelUpcoming() {
    if (!choosingUpcoming) return;
    const { paint } = choosingUpcoming;
    choosingUpcoming = null;
    paint();
  }
  function chooseSource(source) {
    const target = visible() && crossEnabled() && portraitTarget();
    if (!target) return;
    cancelUpcoming();
    closeCatalogue?.();
    closeCatalogue = null;
    if (!source.open) { tabs?.OnlyUpdateTab(0); return; }
    const mountPanel = tabs ? (host, suspend) => mountCataloguePanel(host, source, target, suspend) : undefined;
    closeCatalogue = source.open({ target, mountPanel, onApply() {
      if (!visible()) return;
      view.clickCheck = false;
      owner.Close();
    } });
  }

  function createSourceTabs() {
    const Group = read(() => ctx.game.getClass('SgsTabButtonGroup')) ?? laya.ClassUtils?.getClass?.('SgsTabButtonGroup');
    if (!Group || !openYjcm || !openMobile || !laya.Utils?.fitDOMElementInArea ||
        !laya.Utils.getTransformRelativeToWindow || !laya.timer?.frameLoop) return;
    const group = read(() => new Group(sources.map(({ value, label }) => ({ value, label })), -3, false, 'TabCommonButton', 82, 30));
    if (!group) return;
    const buttons = sources.map(({ value }) => group.GetButtonByValue?.(value));
    if (!buttons.every(Boolean) || typeof group.OnlyUpdateTab !== 'function') {
      group.Clear?.(); group.destroy(true); return;
    }
    group.name = 'sgs-skin-source-tabs';
    tabEvent = Group.TAP_CLICKED ?? 'TAP_CLICKED';
    group.on(tabEvent, group, value => {
      const source = sources.find(entry => entry.value === value);
      if (source) chooseSource(source);
    });
    group.OnlyUpdateTab(0);
    owner.addChild(group);
    tabs = group;
    for (const [i, button] of buttons.entries()) crossActions.push({ button, choose: () => chooseSource(sources[i]),
      paint() { button.labelBold = stage.focus === button; } });
  }

  function layoutCatalogueActions(panel) {
    if (!crossActions.length && owner.height - (panel.y + panel.height) >= 30) createSourceTabs();
    if (tabs) {
      tabs.pos(Math.round(panel.x + (panel.width - tabs.width) / 2),
        Math.round((panel.y + panel.height + owner.height - tabs.height) / 2));
      if (embedded) {
        const target = portraitTarget();
        if (target?.seat !== embedded.target.seat || target?.general !== embedded.target.general || target?.avatar !== embedded.target.avatar ||
            ctx.native.account().id !== embedded.account) closeCatalogue?.();
      }
      return;
    }
    if (!crossActions.length) for (const [open, name, text, width] of [
      [openYjcm, 'sgs-yjcm-skin-selector', '一将成名皮肤', openMobile ? 96 : 112],
      [openMobile, '__sgsSkinToolMobileEntry', '移动版皮肤', 86],
    ]) {
      if (!open) continue;
      crossActions.push(createNativeCatalogueButton(laya, owner, theme, { name, text, width, height: 30, fontSize: 13 }, () => {
        for (const action of crossActions) action.paint();
        chooseSource(sources.find(source => source.open === open));
      }));
    }
    let left = Math.max(10, panel.x);
    for (const { button } of crossActions) {
      button.pos(left, Math.max(6, Math.floor((panel.y - button.height) / 2)));
      left += button.width + 6;
    }
  }
  function removeCatalogueActions() {
    closeCatalogue?.();
    closeCatalogue = null;
    for (const action of crossActions.splice(0)) {
      if (stage.focus === action.button) stage.focus = null;
      action.dispose?.();
    }
    if (tabs && !tabs.destroyed) { tabs.offAll(tabEvent); tabs.Clear?.(); tabs.destroy(true); }
    tabs = null;
  }
  let pairedSkin = null;
  function officialCard(option) {
    if (!option.variant || other || !account || String(view.clientID) !== account ||
        Number(option.vo.generalID) !== generalId() || !view.list?.some(vo =>
          Number(vo?.skinID) === option.variant && Number(vo.generalID) === generalId())) return;
    const card = view.itemList.find(item => Number(item.SkinID) === option.variant);
    // A card can also be available through sharing or a free event. Require
    // the account's own inventory in addition to the native card state.
    if (!card || card.destroyed || card.HasSkin !== true || card.isShare) return;
    const inventory = read(() => resolveSkinManager(ctx.game).GetSkinListBySkinID(option.variant));
    if (readInventory(inventory).owned === true) return card;
  }
  function show(card, option) {
    const borrowed = Boolean(option.sourceName || option.variant || option.upcoming);
    const hasRules = option.forms?.count > 1 && Boolean(openForms);
    const hasVoices = Boolean(option.sourceName && openVoice) && typeof read(() => ctx.game.getClass('GeneralCard').GetInstance) === 'function';
    // Owned portraits keep their native hit area. Only local-only choices
    // need a click target, leaving the stock composition footer reachable.
    let button, label, hovered = false, closeRules, closeVoice;
    if (other || borrowed || !option.owned) {
      button = new laya.Sprite();
      button.name = 'sgs-local-skin-' + option.id;
      button.size(card.width, card.height - (other || borrowed ? 0 : 30));
      button.pos(card.x, card.y);
      button.mouseEnabled = true;
      button.zOrder = 40;
      const caption = option.upcoming ? '预告 · 本地' : option.variant ? '' :
        borrowed ? `${option.sourceName} · 本地` : other ? '本地使用' : '未开通 · 本地使用';
      label = textNode(laya, caption, 5, 4, card.width - 10, 20);
      label.stroke = 2;
      label.strokeColor = '#21170b';
      button.addChild(label);
      content.addChild(button);
      button.on('click', button, event => { event?.stopPropagation?.(); choose(); });
      button.on('mouseover', button, () => { hovered = true; paint(); });
      button.on('mouseout', button, () => { hovered = false; paint(); });
      paint();
    }
    function paint() {
      if (!button) return;
      if (option.upcoming) label.text = choosingUpcoming?.option === option ? '加载中…' : '预告 · 本地';
      if (option.variant) label.text = officialCard(option) ? '对外显示官方版' : '本地使用';
      const focused = stage.focus === button;
      label.visible = borrowed || focused || hovered;
      label.color = focused || hovered ? palette.accent : '#ffe1a0';
    }
    function available() {
      return !disposed && !pairedSkin && ctx.native.account().id === account && canChooseNative() && view.itemList.includes(card) &&
        (borrowed ? ctx.native.account().id === account && sameName.get(option.id)?.vo === option.vo : card.HasSkin === option.owned) &&
        Number(card.SkinID) === option.id && Number(owner.generalID) === generalId();
    }
    function apply(config, voice) {
      if (!available()) throw new Error('皮肤选项已变化，请重新选择。');
      if (option.upcoming) {
        if (choosingUpcoming?.option === option) return;
        cancelUpcoming();
        const request = choosingUpcoming = { option, paint };
        paint();
        const current = () => choosingUpcoming === request && available();
        void local.selectUpcoming(option.upcoming, selectingGeneral, current).then(result => {
          if (!current()) return;
          view.clickCheck = false;
          owner.Close();
          ctx.notify?.(result === 'applied' ? '已使用预告皮肤，仅自己可见。' : '已记住预告皮肤，上场后仅自己可见。');
        }).catch(error => { if (current()) ctx.notify?.(error.message); }).finally(() => {
          if (choosingUpcoming === request) choosingUpcoming = null;
          if (!disposed && !button.destroyed) paint();
        });
        return;
      }
      cancelUpcoming();
      if (other) local.selectOtherNative(other.target, option.id, config, voice);
      else local.selectNative(generalId(), option, selectingGeneral, config, voice);
      const official = officialCard(option);
      if (official && !official.IsUsing) {
        // Let the original card supply its own dynamic state and the game
        // handle confirmation, including the general selection in draft.
        pairedSkin = option;
        view.itemClick({ currentTarget: official });
        ctx.notify?.('已申请装备官方版，未和谐版仅自己可见。');
        return;
      }
      view.clickCheck = false;
      owner.Close();
      ctx.notify?.(official ? '已保留对外显示的官方版，未和谐版仅自己可见。' :
        option.variant ? `已使用${option.name}，仅自己可见。` : other ? '已更换该武将的皮肤，仅你可见。' : borrowed ? `已使用${option.sourceName}的皮肤，仅自己可见。` :
        option.owned ? '已应用本地皮肤规则。' : '已选用未开通皮肤，仅自己可见。');
    }
    const savedVoices = () => local.nativeVoiceBindings(generalId(), option.id, other?.target);
    function rules() {
      if (!available()) return;
      const { count, text } = option.forms;
      closeRules?.();
      closeRules = openForms({ generalId: generalId(), name: option.name, official: text, count,
        value: other ? local.targetFormRule(other.target, 'native', option.id, count) : local.formRule(generalId(), 'native', option.id, count),
        onApply: config => apply(config) });
    }
    function voices() {
      if (!available()) return;
      closeVoice?.();
      closeVoice = openVoice({ generalId: generalId(), option, sources: [...sameName.values()],
        value: savedVoices(), onApply: voice => apply(undefined, voice) });
    }
    function choose() {
      if (!available()) return;
      try { apply(); }
      catch (error) { ctx.notify?.(error.message); }
    }
    return { button, paint, choose, option,
      forms: hasRules && rules,
      voice: hasVoices && voices,
      close() { closeVoice?.(); closeRules?.(); } };
  }
  function remove(card, action) {
    if (choosingUpcoming?.option === action.option) cancelUpcoming();
    action.close();
    if (stage.focus === action.button) stage.focus = null;
    if (action.button && !action.button.destroyed) action.button.destroy(true);
    actions.delete(card);
  }
  const stockUpdate = view.updateContent;
  const supportsSameName = [stockUpdate, view.itemClick, view.composeSkinClick].every(method => typeof method === 'function');
  const nextSameName = () => supportsSameName && !sameNameFailed && canChooseNative() && ctx.native.account().id === account &&
    (Array.isArray(view.list) || view.list == null && view.generalInfo) ? local.sameNameSkins(generalId(), view.list ?? [], !other) : new Map();
  const offSameName = supportsSameName ? [
    ctx.scope.patch(view, 'itemClick', original => function (event, ...args) {
      if (this === view && other) {
        actions.get(event?.currentTarget)?.choose();
        return;
      }
      if (this === view && sameName.has(Number(event?.currentTarget?.SkinID))) return;
      return Reflect.apply(original, this, [event, ...args]);
    }),
    ctx.scope.patch(view, 'composeSkinClick', original => function (card, ...args) {
      if (this === view && (other || sameName.has(Number(card?.SkinID)))) return;
      return Reflect.apply(original, this, [card, ...args]);
    }),
    ctx.scope.patch(view, 'updateContent', original => function (...args) {
      if (this !== view) return Reflect.apply(original, this, args);
      sameName = nextSameName();
      const originalList = view.list;
      if (sameName.size) {
        // A presale VO can already be present in the native list. Keep one
        // card and route it through the same local-only path as art-only rows.
        const originalIds = new Set(originalList?.map(vo => Number(vo?.skinID)));
        view.list = [...(originalList ?? []), ...[...sameName.values()].filter(option =>
          !originalIds.has(option.id)).map(option => option.vo)];
      }
      function draw() {
        const result = Reflect.apply(original, view, args);
        ensureClassicCard(view);
        for (const card of view.itemList) if (other || sameName.has(Number(card.SkinID))) {
          if (card.composeBg) {
            card.composeBg.mouseEnabled = false;
            if (card.composeBgClick) card.composeBg.off?.(laya.Event?.CLICK ?? 'click', card, card.composeBgClick);
          }
          for (const node of [card.composeBg, card.composeIcon, card.composeTxt1, card.composeTxt2, card.composeTxt]) {
            if (node) node.visible = false;
          }
          const extra = sameName.get(Number(card.SkinID));
          // Local IDs have no inventory upgrade flag. Only change the native badge.
          if (extra?.variant && card.exTypeTet) {
            const badge = read(() => ctx.window.RES?.GetRes?.('skin_general_dong'));
            if (badge) card.exTypeTet.texture = badge;
          }
          if (extra?.variant && card.skinName) {
            card.skinName.width = card.width;
            card.skinName.align = 'center';
            card.skinName.x = 0;
            card.skinName.fontSize = 12;
            card.skinName.text = extra.name;
            card.ToolTip = extra.name;
          }
          if (other || extra?.variant || extra?.upcoming) {
            if (card.blackbg) card.blackbg.visible = false;
            if (card.bg) card.bg.mouseEnabled = true;
          }
        }
        return result;
      }
      try { const result = draw(); changed(); return result; }
      catch (error) {
        if (!sameName.size) throw error;
        sameNameFailed = true;
        sameName.clear();
        ctx.window.console?.warn('皮肤管理：同名皮肤列表加载失败', error);
      } finally { view.list = originalList; }
      return draw();
    }),
  ] : [];
  const unwatch = theme.watch(colors => {
    palette = colors;
    for (const action of actions.values()) action.paint();
    for (const action of crossActions) action.paint();
    resetAction?.paint();
  });
  const otherPatches = [];
  if (other) {
    if (typeof view.initUsingSKinID === 'function') otherPatches.push(ctx.scope.patch(view, 'initUsingSKinID', () => function () {
      this.usingSkinID = other.target.avatar.skinItemID ?? 0;
    }));
    if (typeof view.initSkinListData === 'function' && typeof view.initSelectListData === 'function') {
      // The local selector does not request shared skins or write selection state.
      otherPatches.push(ctx.scope.patch(view, 'initSkinListData', () => function () {
        this.clickCheck = false;
        this.closeSelectDynamicState = 0;
        this.initSelectListData();
      }));
    }
    if (typeof owner.updateSkinNum === 'function') otherPatches.push(ctx.scope.patch(owner, 'updateSkinNum', () => function () {
      this.Title = other.target.deputy ? '更换副将皮肤' : '更换主将皮肤';
    }));
  }
  const unpatch = ctx.scope.patch(view, 'closeSelectSure', original => function (...args) {
    if (other || sameName.get(Number(view.closeSelectSkinId))?.upcoming) { view.clickCheck = false; return; }
    if (pairedSkin) {
      view.clickCheck = false;
      if (scene !== ctx.game.getScene() || account !== ctx.native.account().id ||
          Number(view.closeSelectSkinId) !== pairedSkin.variant || !officialCard(pairedSkin)) return;
      return Reflect.apply(original, this, args);
    }
    if ((nativeEnabled() || crossEnabled()) && scene === ctx.game.getScene() && account === ctx.native.account().id) {
      try { local.clearNative(Number(owner.generalID) || generalId()); }
      catch (error) { ctx.notify?.(error.message); }
    }
    // With no official skins the classic card is a local reset only.
    if (classicOnly(view) || (!view.list?.length && [...sameName.values()].some(option => option.upcoming))) {
      view.clickCheck = false;
      return;
    }
    return Reflect.apply(original, this, args);
  });
  const stops = [];
  for (const [target, type] of [[owner, laya.Event?.UNDISPLAY ?? 'undisplay'], [content, laya.Event?.RESIZE ?? 'resize']]) {
    if (typeof target.on !== 'function' || typeof target.off !== 'function') continue;
    target.on(type, actions, changed);
    stops.push(() => target.off(type, actions, changed));
  }
  const offKeys = ctx.scope.listen(ctx.window, 'keydown', event => {
    if (!enabled() || covered() || event.defaultPrevented || event.composedPath()[0]?.closest?.('input,select,textarea,button,[contenteditable]')) return;
    const items = [...(embedded ? [] : [...actions.values()].filter(action => action.button)), ...crossActions, ...(resetAction ? [resetAction] : []),
      ...(embedded ? [] : shortcuts.items())];
    const index = items.findIndex(action => stage.focus === action.button);
    if (index >= 0 && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      if (!event.repeat) items[index].choose();
    } else if (event.key === 'Tab' && items.length) {
      const next = items[index < 0 ? (event.shiftKey ? items.length - 1 : 0) : index + (event.shiftKey ? -1 : 1)];
      if (next) {
        event.preventDefault();
        stage.focus = next.button;
        const panel = view.pannel, bar = panel?.vScrollBar;
        if (next.option && bar && (next.button.y < bar.value || next.button.y + next.button.height > bar.value + panel.height)) bar.value = next.button.y;
        next.paint();
      } else stage.focus = null;
      items[index]?.paint();
    }
  });
  return { scene, account, mounted, selectingGeneral, other, screenshot(tx) {
    if (!mounted()) return;
    if (other) return tx.hide(owner);
    if (embedded) tx.set(embedded.panel, 'visible', embedded.wasVisible);
    for (const action of crossActions) tx.hide(action.button);
    for (const action of actions.values()) if (action.option.upcoming) tx.hide(action.button);
    for (const card of view.itemList ?? []) if (sameName.has(Number(card.SkinID))) tx.hide(card);
    shortcuts.screenshot(tx);
  }, check(allowCrossServer) {
    const panel = view.pannel;
    if (other && local.has(other.target)) {
      if (!resetAction) {
        resetAction = createNativeCatalogueButton(laya, owner, theme, {
          name: 'sgs-other-skin-reset', text: '恢复原皮肤', width: 94, height: 28, fontSize: 13,
        }, () => {
          if (!enabled()) return;
          try { local.reset(other.target); view.clickCheck = false; owner.Close(); }
          catch (error) { ctx.notify?.(error.message); }
        });
      }
      resetAction.button.pos(owner.width - resetAction.button.width - 42, 10);
    } else if (resetAction) {
      if (stage.focus === resetAction.button) stage.focus = null;
      resetAction.dispose();
      resetAction = null;
    }
    if (allowCrossServer && !selectingGeneral && panel?.y >= 36 && portraitTarget()) layoutCatalogueActions(panel);
    else removeCatalogueActions();
    if (!Array.isArray(view.list) && !(view.list == null && view.generalInfo)) return;
    const next = nextSameName();
    if (next.size !== sameName.size || [...next].some(([id, option]) => sameName.get(id)?.vo !== option.vo)) {
      const scroll = panel?.vScrollBar?.value;
      view.updateContent();
      if (Number.isFinite(scroll) && panel.vScrollBar) panel.vScrollBar.value = scroll;
    } else sameName = next; // The same model can gain form metadata after the window opens.
    const cards = new Map();
    if (canChooseNative()) for (const card of view.itemList) {
      const id = Number(card.SkinID);
      if (sameName.has(id)) { cards.set(card, sameName.get(id)); continue; }
      if (other && id === 0) { cards.set(card, { id, name: '经典形象', owned: card.HasSkin }); continue; }
      if (!(id > 0) || (!other && card.HasSkin !== false && !openForms)) continue;
      const vo = view.list.find(entry => Number(entry?.skinID) === id);
      const forms = vo && local.officialForms(vo);
      if (!vo || (!other && card.HasSkin !== false && (card.HasSkin !== true || !(forms?.count > 1)))) continue;
      cards.set(card, { id, name: vo.skinname || `皮肤 ${id}`, owned: card.HasSkin,
        dynamic: Boolean(read(() => vo.SeatAnimateUrl)), forms });
    }
    for (const [card, action] of actions) {
      const option = cards.get(card);
      if (!option || option.id !== action.option.id || option.owned !== action.option.owned ||
          option.forms?.count !== action.option.forms?.count || option.forms?.text !== action.option.forms?.text ||
          option.dynamic !== action.option.dynamic || option.sourceId !== action.option.sourceId) remove(card, action);
    }
    for (const [card, option] of cards) {
      if (actions.has(card)) {
        if (option.variant) actions.get(card).paint();
        continue;
      }
      if (card.width > 20 && card.height > 60) actions.set(card, show(card, option));
    }
    shortcuts.update(actions, sameName);
  }, dispose() {
    if (disposed) return;
    disposed = true;
    if (other) {
      view.clickCheck = false;
      if (mounted()) owner.Close();
    }
    if (resetAction && stage.focus === resetAction.button) stage.focus = null;
    resetAction?.dispose();
    resetAction = null;
    shortcuts.dispose(actions);
    offKeys(); unpatch(); unwatch();
    for (const off of otherPatches) off();
    for (const stop of stops) stop();
    removeCatalogueActions();
    for (const [card, action] of actions) remove(card, action);
    for (const off of offSameName) off();
    if (!other && sameName.size && mounted() && Array.isArray(view.list)) stockUpdate.call(view);
  } };
}

export function createMatchSkinSelector(ctx, local, openYjcm, openForms, openMobile) {
  const { scope, game, settings } = ctx;
  const updateEntry = createMatchSkinEntry(ctx, local, openYjcm, enterOther);
  const openVoice = typeof local.nativeVoiceURL === 'function' && createNativeVoicePicker(ctx, local.nativeVoiceURL);
  const bindWindows = watchNativeWindowEvents(scope, windows, queueCheck);
  let attached, queued = false;
  ctx.ui?.onOriginalScreenshot?.(tx => attached?.screenshot(tx));
  function detach() {
    const previous = attached;
    attached = null;
    previous?.dispose();
  }
  function enterOther(owner, request, enter) {
    const laya = ctx.window.Laya ?? ctx.window.laya;
    const view = owner.selectView;
    if (!request.valid() || !laya?.stage || !ctx.ui.nativeTheme?.surface || !view?.pannelContent || !Array.isArray(view.itemList) ||
        ![view.closeSelectSure, view.itemClick, view.composeSkinClick, view.updateContent].every(fn => typeof fn === 'function')) return;
    detach();
    view.clickCheck = false;
    const current = attached = attachSelector(ctx, local, laya, owner, openYjcm, openForms, openMobile, openVoice, queueCheck, request);
    try {
      const result = enter();
      if (current.mounted()) current.check(request.valid() && ctx.settings.get('crossServer', false) === true);
      else detach();
      return result;
    } catch (error) {
      detach();
      throw error;
    }
  }
  function refresh() {
    if (scope.signal.aborted) return;
    const unlockNative = settings.get('unlockSkin', false) === true;
    const withCards = unlockNative || settings.get('advanced', true) === true;
    const allowCrossServer = Boolean((openYjcm || openMobile) && settings.get('crossServer', false) === true);
    const allowOthers = local.allowsOthers?.();
    const scene = (withCards || allowCrossServer || allowOthers) && game.isInGame?.() ? game.getScene() : null;
    updateEntry(unlockNative || allowCrossServer || allowOthers ? scene : null);
    if (!withCards && !allowCrossServer && !allowOthers) { bindWindows(null); detach(); return; }
    if (attached && (!attached.mounted() || attached.account !== ctx.native.account().id || !withCards && attached.selectingGeneral ||
        attached.other && !attached.other.valid())) detach();
    if (ctx.document?.hidden) return;
    if (!scene) { bindWindows(null); detach(); return; }
    const laya = ctx.window.Laya ?? ctx.window.laya;
    const stage = laya?.stage;
    const dispatcher = stage ? read(() => game.getDispatcher()) ?? null : null;
    bindWindows(dispatcher);
    if (attached && attached.scene !== scene) detach();
    if (!attached && (withCards || allowCrossServer) && stage && laya.Sprite && laya.Text && ctx.ui.nativeTheme?.surface) {
      // A known empty window cache is the ordinary in-game case. Only older
      // hosts or failed lookups (undefined) need the bounded stage traversal.
      const cached = windows.map(name => cachedNativeWindow(dispatcher, name));
      const owner = cached.find(node => isSelector(node, withCards) && isMountedWindowNode(stage, node))
        ?? (cached.includes(undefined) ? findSelector(stage, withCards) : null);
      if (owner) attached = attachSelector(ctx, local, laya, owner, openYjcm, openForms, openMobile, openVoice, queueCheck);
    }
    attached?.check(allowCrossServer);
  }
  function check() { return game.withSceneCycle ? game.withSceneCycle(refresh) : refresh(); }
  function queueCheck() {
    if (queued || scope.signal.aborted) return;
    queued = true;
    scope.timeout(() => { queued = false; check(); }, 0);
  }
  if (game.onSceneChange) scope.add(game.onSceneChange(queueCheck));
  if (ctx.document?.addEventListener) scope.listen(ctx.document, 'visibilitychange', queueCheck);
  if (settings.subscribe) scope.add(settings.subscribe(key => {
    if (['advanced', 'backgroundShortcut', 'unlockDynamic', 'unlockSkin', 'crossServer', 'otherPlayers'].some(name => key === settings.prefix + name)) queueCheck();
  }));
  scope.interval(check, 1000);
  scope.add(detach);
  check();
  return check;
}
