import { createTalentPlan } from './talent-plan.js';
import { createTalentApplication, missingTalentPoints } from './talent-apply.js';
import { createShanheShare } from './share-plan.js';
import { nativeConfirmLayer, nativeTipManager, nativeWindow } from './native-windows.js';
import { requestNative } from '../../shared/request-native.js';

const WINDOW = 'RogueSeaconLevelWindow';
const codec = createShanheShare();

function ownsTipTarget(root, target) {
  // Drawn controls link to their container or rendering sprite instead of a parent.
  for (let node = target; node; node = node.parent ?? node.parentContainer ?? node.render) {
    if (node === root) return true;
  }
  return false;
}

function button(parent, template, label, x, y, width, click) {
  const item = new template.constructor();
  item.InitSkin('red_small_btn_normal', 'red_small_btn_over', 'red_small_btn_down', 'red_small_btn_disable');
  item.sizeGrid = template.sizeGrid;
  item.labelFont = template.labelFont;
  item.labelSize = 16;
  item.labelColors = template.labelColors;
  item.label = label;
  item.size(width, 39);
  item.posInteger(x, y);
  item.on('click', item, click);
  parent.addDrawChild(item);
  return item;
}

function accountPlan(owner, levels = owner.AddNodes.map(slot => slot.data)) {
  return createTalentPlan(owner.treevo, owner.HistroyNode, levels);
}

function equippedGroups(plan) {
  return new Set(Array.from({ length: 6 }, (_, i) => i).filter(i => plan.slots(i).size));
}

function shareData(plan, book, group, selection) {
  if (!selection) {
    selection = equippedGroups(plan);
    if (!selection.size) selection.add(group);
  }
  const all = plan.shareData(book.season, book.round, group, Math.max(...selection, 0) + 1);
  const data = codec.selectSets(all, selection);
  codec.validate(data, book);
  return data;
}

// Reuse the client's grid, card/tactic faces, scrolling, edge layout and
// slot picker. Only Init is run on the private tree. The real window stays
// mounted behind it and continues to receive its own server updates.
export function createTalentPreview(owner, Picker, exit, current, share, laya, getTables, manager, ctx = {}, notify) {
  const levels = owner.AddNodes.map(slot => slot.data);
  let plan = accountPlan(owner, levels);
  const Vertex = owner.treeAwards[0].constructor;
  const drawable = Object.getPrototypeOf(Vertex.prototype);
  const Tree = owner.constructor;
  const Dict = owner.treeItems.constructor;
  const tree = { TalentNodes: new Dict() };
  let group = owner.curTalent ?? 0, picker = null, view, groupTabs;
  let applying = false, sharingSets = null, choices, scopeButton, groupButtons, applyButton, exitDialog;
  const lifetime = new AbortController();
  const canOperate = () => current() && !lifetime.signal.aborted && !applying;
  const canEdit = () => canOperate() && !nativeConfirmLayer(owner.ged)?.ConfirmWin?.parent;
  const canSpend = () => ctx.permissions == null || ctx.permissions.has?.('spend') === true;
  const application = createTalentApplication(owner, manager, Picker, levels, current, lifetime.signal, canSpend);
  const originalScroll = owner.treePanel.hScrollBar?.value || 0;
  const prompt = notify ?? (message => owner.ged?.ShowTextPrompt?.(message));
  const catalogue = (candidate = plan) => candidate.catalogue(owner.SeasonData, getTables());

  function describeApplication(batch) {
    const names = indices => [...new Set(indices)].map(index => index + 1).join('、');
    const skipped = batch.locked.length ? '跳过未解锁的方案 ' + names(batch.locked) + '。' : '';
    const toRemove = batch.changes.filter(slot => !slot.plot).length;
    const saved = batch.changes.length ? '更新方案 ' + names(batch.changes.map(slot => slot.index))
      + ' 的 ' + batch.changes.length + ' 个战法槽' + (toRemove ? '，其中尝试卸下 ' + toRemove + ' 个战法。' : '。') : '';
    return { skipped, message: '保留已点节点，花费 ' + batch.cost + ' 图册新增 ' + batch.unlocks.length + ' 个节点。' + saved + skipped };
  }

  async function applyConfirmed(candidate, batch, skipped, exitAfter = false) {
    if (!canOperate() || plan !== candidate) return;
    try {
      applying = true;
      if (batch.cost > 0 && !canSpend()) {
        const allowed = await requestNative(ctx, 'spend', '应用已确认的加点方案，消耗 ' + batch.cost + ' 图册。该权限也允许在山河商店购买时消耗局内铜钱。', () => true);
        if (!current() || lifetime.signal.aborted || plan !== candidate) return;
        if (!allowed) return prompt('未获得消费与道具权限，未应用方案');
      }
      const fresh = application.prepare(plan);
      if (JSON.stringify(batch) !== JSON.stringify(fresh)) return prompt('加点或装备已变化，请重新确认应用');
      applyButton.enabled = false;
      applyButton.label = '应用中…';
      choices.visible = false;
      closePicker();
      const { added, changed, removed } = await application.save(plan, fresh);
      const unloaded = removed ? '已卸下 ' + removed + ' 个战法。' : '';
      if (!current() || lifetime.signal.aborted) return;
      if (added || changed) prompt('已应用 ' + added + ' 个新节点、' + changed + ' 个战法槽。' + unloaded + skipped);
      if (exitAfter) exit();
    } catch (error) {
      if (current() && !lifetime.signal.aborted) prompt(error.message);
    } finally {
      applying = false;
      if (current() && !lifetime.signal.aborted) {
        applyButton.enabled = true;
        applyButton.label = '应用方案';
        if (groupTabs) groupTabs.SelectedValue = group;
        updateCost();
      }
    }
  }

  function requestExit() {
    if (!canEdit()) return;
    const dialog = owner.ged?.CreateConfirmData?.();
    if (!dialog) return prompt('当前客户端无法打开退出确认');
    let message = '退出前要保存当前模拟方案吗？';
    let canSave = false, batch, skipped;
    try {
      batch = application.prepare(plan);
      const summary = describeApplication(batch);
      skipped = summary.skipped;
      const hasChanges = batch.unlocks.length || batch.changes.length;
      canSave = Boolean(hasChanges || !skipped);
      if (hasChanges || skipped) message += '<br/>' + (hasChanges ? summary.message : skipped);
    } catch (error) { message += '<br/>当前无法保存。' + error.message; }
    const candidate = plan;
    dialog.SetTitle('退出模拟').SetContent(message, 'center').SetCanClose(true).SetCancelBtnToHead(true)
      .AddButton(item => item.SetLabel('继续模拟').SetAsCancel())
      .AddButton(item => item.SetLabel('直接退出').SetAsCancel(view, () => {
        queueMicrotask(() => { if (canOperate()) exit(); });
      }));
    if (canSave) dialog.AddButton(item => item.SetLabel('保存并退出').SetAsConfirm(view, () => {
      queueMicrotask(() => applyConfirmed(candidate, batch, skipped, true));
    }));
    // Dismiss only tips from this simulation, including a pinned picker tip.
    dismissTips(view);
    exitDialog = dialog;
    dialog.ShowConfirmWindow();
  }

  function dismissTips(root) {
    // These tips live on the game's shared layer, outside the private tree.
    const tips = nativeTipManager(owner.ged);
    const hover = tips?.CurrentTarget;
    if (ownsTipTarget(root, hover)) tips.HideTargetTips?.(hover);
    const pinned = tips?.currentStaticTarget;
    if (ownsTipTarget(root, pinned)) tips.HideStaticTipByTarget?.(pinned);
  }

  class PreviewVertex extends Vertex {
    constructor() {
      super();
      this.on('rightclick', this, event => {
        if (!canEdit() || picker || !this.Data) return;
        event?.stopPropagation?.();
        const before = plan.cost;
        if (plan.refund(this.Data.TalentID)) {
          render();
          prompt('已退回 ' + (before - plan.cost) + ' 图册，按 Z 可撤销');
        }
      });
    }
    // Native vertices normally broadcast scrolling to all windows and may
    // save tutorial progress. Keep both behaviors out of the preview.
    Draw() { drawable.Draw.call(this); this.updateState(); }
    ClearDraw() { drawable.ClearDraw.call(this); }
    checkShanHeBtnGuide() {}
    get TalentPoint() { return Math.max(0, plan.budget - plan.cost); }
    get IsUnlockRandom() { return Boolean(this.Data?.RandomType); }
    showTipHandler() {
      if (!this.Data) return '';
      // Hover-only tips have no actionable native unlock handler. A paid
      // mystery node still uses the official unidentified tooltip.
      const tip = super.showTipHandler(0);
      if (this.IsUnlockRandom && this.state === 3) tip.ShowToolTip(this.Data, 2, 0);
      const step = plan.route(this.Data.TalentID);
      tip.quickUnlockTxt.innerHTML = step?.added.size ? '模拟加点需 ' + step.cost + ' 图册'
        : plan.selected.has(this.Data.TalentID) ? '右键退回此格及依赖节点 · Z 撤销' : '';
      const label = plan.boxLabel(this.Data.TalentID);
      if (label) tip.quickUnlockTxt.innerHTML = label + '　' + tip.quickUnlockTxt.innerHTML;
      return tip;
    }
    onClickUnlock() { this.onClickVertex(); }
    onClickVertex() {
      if (!canEdit() || !this.Data) return;
      if (this.shortcut) {
        const node = view.treeItems.get(this.Data.TalentID);
        if (node) view.treePanel.scrollTo(Math.max(0, node.x - view.treePanel.width + node.width + 10), 0);
      }
      if (plan.unlock(this.Data.TalentID)) render();
    }
  }

  function closePicker() {
    const old = picker;
    picker = null;
    old?.destroy();
    if (view?.contentSprite && !view.destroyed) view.contentSprite.visible = true;
  }

  function openSlot(slot) {
    if (!canEdit() || picker || !slot) return;
    if (plan.cost < slot.Point) return prompt('模拟方案累计使用 ' + slot.Point + ' 图册后可装备');
    const candidates = plan.candidates();
    if (!candidates.length) return prompt('当前模拟方案没有可装备的已知战法');
    class PreviewPicker extends Picker {
      // enterWindow populates the official list. Containment, closing and
      // input belong to the tree, not the global native window manager.
      showHandler() {}
      addEventListener() {}
      addInternalEventListener() {}
      setZhutiRes() {}
      initLightEffect() {}
      stageResizeHandler() {}
      closeWindowHandler() { closePicker(); }
      Close() { closePicker(); }
      destroy() {
        dismissTips(this);
        Object.getPrototypeOf(Picker.prototype).destroy.call(this);
      }
    }
    const next = new PreviewPicker();
    picker = next;
    try {
      next.Init();
      const info = next.zhanfaInfoView;
      info.equipBtn.off('click', info, info.onClickEquip);
      const update = info.UpdateUI;
      info.UpdateUI = function (id, _request, state) {
        update.call(this, id, null, state);
        this.equipBtn.label = '模拟装备';
      };
      info.equipBtn.on('click', next, () => {
        if (picker !== next || !canEdit()) return;
        if (plan.slots(group).get(slot.Level) === next.curSelect) { closePicker(); return; }
        if (plan.equip(group, slot, next.curSelect, id => next.canSelect(id))) { closePicker(); render(); }
        else prompt('该战法不匹配当前战法槽');
      });
      const equipped = [...plan.slots(group).values()].filter(id => candidates.includes(id));
      next.minQuilty = slot.AddFirstCard;
      const eligible = candidates.filter(id => next.canSelect(id));
      if (!eligible.length && !equipped.length) { closePicker(); return prompt('当前没有适合此槽位的已知战法'); }
      next.enterWindow({ minQuilty: slot.AddFirstCard, Targetids: eligible, curid: equipped, data: slot, curIndex: group });
      next.pos((view.width - next.width) / 2, (view.height - next.height) / 2);
      view.addChild(next);
      dismissTips(view.contentSprite);
      view.contentSprite.visible = false;
    } catch (error) { closePicker(); throw error; }
  }

  class PreviewTree extends Tree {
    get SeasonData() { return owner.SeasonData; }
    stageResizeHandler() {}
    closeWindowHandler() { requestExit(); }
    onClickReset() { if (canEdit()) { closePicker(); plan.reset(); render(); } }
    undoChange() {
      if (!canEdit()) return;
      if (!plan.undo()) return prompt('没有可撤销的模拟操作');
      closePicker(); render();
      prompt('已撤销上一步模拟操作');
    }
    onClickUnlockZhanfa() {}
    onMouseDownPanel() {}
    showTipHandler() {
      const live = owner.HistroyNode;
      return '模拟方案共需 ' + plan.cost + ' 图册。保留已点节点后还需支付 ' + missingTalentPoints(plan, live)
        + ' 图册，当前剩余 ' + (live.talentPoint || 0) + ' 图册。';
    }
    getLockState(node) {
      if (plan.selected.has(node.TalentID)) return 3;
      return node.Preposition.every(id => plan.selected.has(id)) ? 2 : 1;
    }
    updateRightZhanfaUIs() {
      const right = (this.treePanel.hScrollBar?.value || 0) + this.treePanel.width;
      this.treeAwards.forEach((face, index) => {
        const row = (plan.rewardRows.get(index + 1) || []).filter(node => tree.TalentNodes.has(node.TalentID));
        const next = row.find(node => !plan.selected.has(node.TalentID) && (node.Level - 1) * 96 >= right) || row[row.length - 1];
        face.visible = Boolean(next);
        if (next) { face.Data = next; face.updateState(this.getLockState(next)); }
      });
    }
    destroy() {
      lifetime.abort();
      const layer = nativeConfirmLayer(owner.ged);
      if (exitDialog && layer?.ConfirmWin?.confirmData === exitDialog && layer.ConfirmWin.parent) layer.HideConfirmWin();
      dismissTips(this);
      // Tree.destroy clears the singleton's scroll dictionary and vertex
      // pool. Private sprites are owned and disposed by their Laya parent.
      Object.getPrototypeOf(Tree.prototype).destroy.call(this);
    }
  }

  function updateCost() {
    const close = owner.closeBtn;
    if (close && view.closeBtn && (view.closeBtn.x !== close.x || view.closeBtn.y !== close.y)) view.closeBtn.pos(close.x, close.y);
    const live = owner.HistroyNode;
    if (!live) return;
    const short = missingTalentPoints(plan, live) - (live.talentPoint || 0);
    const text = '方案需 ' + plan.cost + ' 图册' + (short > 0 ? ' · 缺 ' + short : '');
    if (view.numTxt.text !== text) view.numTxt.text = text;
  }

  function showGroups() {
    const selected = sharingSets ?? equippedGroups(plan);
    for (const [i, item] of groupButtons.entries()) {
      item.label = (selected.has(i) ? '已选 ' : '选入 ') + (i + 1);
      item.alpha = selected.has(i) ? 1 : 0.8;
    }
    scopeButton.label = sharingSets ? '分享 ' + sharingSets.size + ' 套' : '分享范围';
  }

  function render() {
    tree.TalentNodes.destroy();
    for (const node of plan.nodes.values()) {
      const id = node.TalentID, prior = view.treeItems.get(id);
      if (plan.visible(node)) {
        tree.TalentNodes.addNumberKey(id, node);
        if (!prior) {
          const face = new PreviewVertex();
          face.zOrder = 30;
          view.treePanel.addChild(face);
          view.treeItems.addNumberKey(id, face);
        }
      } else if (prior) {
        prior.destroy();
        view.treeItems.del(id);
        for (const dict of [view.treeEdges, view.treeEdges2]) {
          for (const [edge] of dict.get(id) || []) edge.destroy();
          dict.del(id);
        }
      }
    }
    view.drawTree();
    const equipped = plan.slots(group);
    view.AddNodes.forEach((face, index) => {
      const slot = levels[index];
      face.visible = Boolean(slot);
      if (slot) {
        face.UpdateUI(equipped.get(slot.Level) || 0, slot, plan.cost >= slot.Point, group);
        if (face.state === 2) { face.noEquipTxt.visible = false; face.addTex.visible = true; }
      }
    });
    updateCost();
    if (choices.visible) showGroups();
  }

  view = new PreviewTree();
  try {
    view.Init();
    // drawTree normally obtains a singleton config each time. Its read side
    // uses exclusively the detached visible VOs and dictionary in this view.
    Object.defineProperty(view, 'treevo', { get: () => tree, set() {}, configurable: true });
    view.closeBtn.visible = Boolean(owner.closeBtn?.visible);
    view.unlockMask.visible = false;
    view.resetBtn.visible = false;
    if (view.codexTxt) view.codexTxt.visible = false;
    view.numTxt.posInteger(217, 32);
    view.numTxt.width = 264;
    view.numTxt.align = 'left';
    view.numTxt.color = '#FFDCB3';
    view.treeAwards = view.treeAwards.map(original => {
      const face = new PreviewVertex();
      face.shortcut = true;
      face.pos(original.x, original.y);
      original.destroy();
      face.Draw();
      view.contentSprite.addChild(face);
      return face;
    });
    view.treePanel.OnValueChanged = () => view.updateRightZhanfaUIs();
    view.AddNodes.forEach((face, index) => {
      face.bgTex.off('click', face, face.onClickItem);
      face.bgTex.on('click', view, () => openSlot(levels[index]));
    });
    const tabs = owner.tabBox, options = tabs?._data;
    if (tabs) {
      const local = new tabs.constructor();
      local.size(tabs.width, tabs.height);
      local.pos(tabs.x, tabs.y);
      for (const key of ['labelColors', 'labelFont', 'labelSize', 'labelPadding']) local[key] = tabs[key];
      local.data = Array.from({ length: 6 }, (_, value) => ({
        label: options?.find(option => option.value === value)?.label || '方案' + '一二三四五六'[value], value
      }));
      view.contentSprite.addChild(local);
      local.SelectedValue = group;
      local.on('change', view, () => { if (canEdit()) { group = local.SelectedValue; render(); } });
      groupTabs = local;
    }
    // Keep these available while the equipment picker covers the tree.
    view.simulationBar = new owner.contentSprite.constructor();
    view.simulationBar.size(435, 39);
    view.simulationBar.pos(582, 27);
    view.simulationBar.addClick();
    view.simulationBar.addMouseMoveEvent();
    view.simulationBar.zOrder = 10;
    view.addChild(view.simulationBar);
    choices = new owner.contentSprite.constructor();
    choices.size(542, 39); choices.pos(94, 69);
    choices.addClick(); choices.addMouseMoveEvent();
    choices.zOrder = 12; choices.visible = false; view.addChild(choices);
    scopeButton = button(view.contentSprite, owner.unlockBtn, '分享范围', 89, 27, 106, () => {
      if (!canEdit()) return;
      choices.visible = !choices.visible;
      if (choices.visible) showGroups();
    });
    scopeButton.ToolTip = '默认分享所有已装备战法的方案，按原顺序排列';
    groupButtons = Array.from({ length: 6 }, (_, i) => button(choices, owner.unlockBtn, '', 88 * i, 0, 85, () => {
      if (!canEdit()) return;
      if (!sharingSets) sharingSets = equippedGroups(plan);
      if (sharingSets.has(i)) sharingSets.delete(i); else sharingSets.add(i);
      showGroups();
    }));
    button(view.simulationBar, owner.unlockBtn, '分享', 0, 0, 90, () => {
      if (!canEdit()) return;
      try {
        const data = shareData(plan, catalogue(), group, sharingSets);
        choices.visible = false;
        share(data);
      } catch (error) { prompt(error.message); }
    }).ToolTip = '复制方案链接并打开 Toy。已开盲盒显示本账号的奖励';
    applyButton = button(view.simulationBar, owner.unlockBtn, '应用方案', 97, 0, 106, () => {
      if (!canEdit()) return;
      try {
        const batch = application.prepare(plan);
        const { skipped, message } = describeApplication(batch);
        if (!batch.unlocks.length && !batch.changes.length) return prompt(skipped || '当前加点和装备已保存');
        if (typeof owner.ged?.ShowConfirmBtnLabel !== 'function') throw new Error('当前客户端无法打开应用确认');
        const candidate = plan;
        owner.ged.ShowConfirmBtnLabel('应用方案', message, view, () => applyConfirmed(candidate, batch, skipped),
          '取消', '', null, 'left', false, true, '应用山河册方案');
      } catch (error) { prompt(error.message); }
    });
    applyButton.ToolTip = '保留已点节点，保存已解锁方案的装备，并尝试卸下空槽处的战法';
    button(view.simulationBar, owner.unlockBtn, '重置模拟', 210, 0, 109, () => view.onClickReset()).ToolTip = '清空模拟加点和装备（Alt+R），按 Z 可撤销';
    button(view.simulationBar, owner.unlockBtn, '退出模拟', 326, 0, 109, () => view.closeWindowHandler()).ToolTip = '返回真实山河册（Alt+M）';
    const input = new laya.TextInput();
    input.name = 'shanhe-plan-link';
    input.size(259, 35);
    input.pos(224, 29);
    input.fontSize = 16;
    input.bgColor = '#261e17';
    input.color = '#ffdfab';
    input.promptColor = '#c6ad90';
    input.prompt = '粘贴 Toy 或工具箱方案链接';
    input.visible = false;
    view.contentSprite.addChild(input);
    const paste = button(view.contentSprite, owner.unlockBtn, '导入', 491, 27, 83, () => {
      if (!canEdit()) return;
      if (!input.visible) {
        choices.visible = false;
        input.visible = true; view.numTxt.visible = false; paste.label = '预览'; input.focus = true;
        return;
      }
      if (input.text.trim()) {
        let imported;
        try {
          const data = codec.read(input.text);
          // The real window can receive fresh account history during a preview.
          const next = accountPlan(owner, levels);
          imported = next.importData(data, catalogue(next));
          plan = next;
          group = imported.active;
        } catch (error) { prompt(error.message); input.focus = true; return; }
        closePicker();
        sharingSets = null; scopeButton.label = '分享范围';
        if (groupTabs) groupTabs.SelectedValue = group;
        render();
        view.treePanel.scrollTo(0, 0);
        prompt(imported.clearBoxSlots ? '已导入。引用的盲盒与本账号不符，已卸下全部盲盒战法' : '已导入临时模拟方案');
      }
      input.focus = false; input.visible = false; input.text = ''; view.numTxt.visible = true; paste.label = '导入';
    });
    paste.ToolTip = '仅在模拟加点中查看或推演。留空后点击可返回';
    render();
    view.treePanel.scrollTo(originalScroll, 0);
    view.pos(0, 0);
    view.updateApplyCost = updateCost;
    return view;
  } catch (error) { view.destroy(); throw error; }
}

export async function shareTalentLink(ctx, url, current, prompt) {
  // A user may allow only one operation. Keep both synchronous on trusted
  // packages so opening a tab does not consume the clipboard gesture.
  let copy, opened = false;
  const clipboard = requestNative(ctx, 'clipboard', '将山河册加点及所选装备方案链接复制到剪贴板。', () => {
    if (!current()) return false;
    try { copy = ctx.window.navigator?.clipboard?.writeText(url)?.then(() => true, () => false); }
    catch { /* An embedded host may not support writing the clipboard. */ }
    return true;
  });
  const canCopy = typeof clipboard === 'boolean' ? clipboard : await clipboard;
  if (!current()) return;
  const navigation = requestNative(ctx, 'navigation', '在新页面打开山河图 Toy，并通过链接传入本次分享的方案。', () => {
    if (!current()) return false;
    try {
      const popup = ctx.window.open('about:blank', '_blank');
      if (popup) { popup.opener = null; popup.location.replace(url); opened = true; }
    } catch { /* Copying is still useful when a popup is blocked. */ }
    return true;
  });
  if (typeof navigation !== 'boolean') await navigation;
  if (!current() || !canCopy) return;
  if (copy && await copy) {
    if (current()) prompt(opened ? 'Toy 方案链接已复制' : '方案链接已复制，可粘贴到浏览器打开');
  } else if (current() && ctx.permissions?.has?.('clipboard') !== false) {
    ctx.window.prompt('复制方案链接，可在工具箱或 Toy 中粘贴', url);
  }
}

export function createTalentSimulation(ctx, native, getTables = () => ctx.game.getConfigData?.('hd_roguelike')?.Root) {
  let owner, entry, shareEntry, preview, account, season, round, enter, restoreNativeClose, restorePromotion;
  let nativeContentVisible, nativePromotionVisible;
  const stage = () => ctx.window?.Laya?.stage;
  const prompts = new Map();
  function notify(message) {
    const ged = owner?.ged;
    ged?.ShowTextPrompt?.(message);
    const handlers = ged?._events?.SHOW_TEXT_PROMPT;
    for (const handler of Array.isArray(handlers) ? handlers : [handlers]) {
      const nodes = handler?.caller?.textPromptUIs;
      if (!Array.isArray(nodes)) continue;
      for (const node of prompts.keys()) if (!node.parent || node.destroyed) prompts.delete(node);
      for (const node of nodes) if (node.Text === message) prompts.set(node, message);
    }
  }
  ctx.ui?.onOriginalScreenshot?.(tx => {
    for (const [node, text] of prompts) if (!node.destroyed && node.parent && node.Text === text) tx.hide(node);
    if (!owner || owner.destroyed) return;
    const tips = nativeTipManager(owner.ged);
    // Flat buttons can forward a separate draw target with a copied tooltip.
    const owned = target => target && ((preview && ownsTipTarget(preview, target)) ||
      [entry, shareEntry].some(node => node && (target === node || (node.ToolTip && target.ToolTip === node.ToolTip))));
    if (owned(tips?.CurrentTarget)) tx.hide(tips.CurrentTip);
    if (owned(tips?.currentStaticTarget)) tx.hide(tips.currentStaticTip);
    for (const item of [entry, shareEntry, preview]) if (item && !item.destroyed) tx.hide(item);
    if (preview && owner.contentSprite) tx.set(owner.contentSprite, 'visible', nativeContentVisible);
    if (restoreNativeClose && owner.closeBtn) tx.set(owner.closeBtn, 'visible', true);
    if (restorePromotion && owner.codexTxt) tx.set(owner.codexTxt, 'visible', nativePromotionVisible);
  });
  function exit() {
    if (!preview) return;
    const old = preview;
    preview = null;
    restoreNativeClose?.();
    restoreNativeClose = null;
    old.removeSelf();
    if (!old.destroyed) old.destroy();
    if (owner?.contentSprite && !owner.destroyed) owner.contentSprite.visible = true;
  }
  function clear() {
    owner?.off?.('undisplay', null, clear);
    exit();
    restorePromotion?.();
    restorePromotion = null;
    if (owner && !owner.destroyed) {
      for (const item of [entry, shareEntry]) if (item) owner.contentSprite.removeDrawChild(item);
    }
    entry = shareEntry = owner = enter = null;
  }
  function current() {
    return owner && !owner.destroyed && nativeWindow(ctx.game, stage(), WINDOW) === owner
      && native.account() === account && owner.SeasonData?.seasonId === season && owner.SeasonData?.roundId === round;
  }
  let sharing = false;
  function share(data) {
    if (sharing) return;
    const url = codec.write(data);
    const source = preview ?? shareEntry;
    const sameSource = () => !ctx.scope.signal.aborted && current() && source === (preview ?? shareEntry);
    sharing = ctx.permissions != null && !(ctx.permissions.has?.('clipboard') && ctx.permissions.has?.('navigation'));
    shareTalentLink(ctx, url, sameSource, notify)
      .catch(error => { if (sameSource()) ctx.reportError?.(error); })
      .finally(() => { sharing = false; });
  }
  function loadTables() {
    const tables = getTables();
    if (!tables) ctx.game.loadConfigData?.('hd_roguelike')?.catch(() => {});
    return tables;
  }
  function refresh() {
    const window = stage() && nativeWindow(ctx.game, stage(), WINDOW);
    if (owner && (window !== owner || !current())) clear();
    if (owner) { preview?.updateApplyCost(); return; }
    if (!window?.treevo?.TalentNodes?.count || !window.HistroyNode || !window.treeAwards?.[0]
      || !window.unlockBtn?.InitSkin || !window.contentSprite?.addDrawChild) return;
    const Picker = ctx.game.getClass?.('ChangeZhanFalWindow');
    if (!Picker?.prototype?.canSelect) return;
    owner = window;
    owner.on('undisplay', null, clear);
    account = native.account();
    season = owner.SeasonData?.seasonId;
    round = owner.SeasonData?.roundId;
    const promotion = owner.codexTxt;
    if (promotion) {
      nativePromotionVisible = promotion.visible;
      promotion.visible = false;
      // The official window recalculates the banner on every top-row refresh.
      const stop = typeof owner.updateTopPart === 'function' && ctx.scope.patch(owner, 'updateTopPart', original => function (...args) {
        const result = original.apply(this, args);
        nativePromotionVisible = promotion.visible;
        promotion.visible = false;
        return result;
      });
      restorePromotion = () => {
        if (stop) stop();
        if (!promotion.destroyed) promotion.visible = nativePromotionVisible;
      };
    }
    enter = () => {
      if (preview || !current()) return;
      try {
        if (owner.tabBox?._isOpen) owner.tabBox.isOpen = false;
        owner.onMouseDownPanel(); // Dismiss any pinned real unlock action.
        loadTables();
        preview = createTalentPreview(owner, Picker, exit, current, share, ctx.window.Laya, getTables, native.manager?.(), ctx, notify);
        owner.addChild(preview);
        nativeContentVisible = owner.contentSprite.visible;
        owner.contentSprite.visible = false;
        const close = owner.closeBtn;
        if (close?.visible) {
          close.visible = false;
          restoreNativeClose = () => { if (!close.destroyed) close.visible = true; };
        }
      } catch (error) { exit(); ctx.reportError?.(error); }
    };
    entry = button(owner.contentSprite, owner.unlockBtn, '模拟加点', 224, 28, 112, enter);
    entry.ToolTip = '模拟加点与装备（Alt+M），右键退点，Z 撤销';
    shareEntry = button(owner.contentSprite, owner.unlockBtn, '分享', 344, 28, 90, () => {
      if (preview || !current()) return;
      try {
        const plan = accountPlan(owner);
        share(shareData(plan, plan.catalogue(owner.SeasonData, loadTables()), owner.curTalent ?? 0));
      } catch (error) { notify(error.message); }
    });
    shareEntry.ToolTip = '分享当前加点及所有已装备战法的方案，复制链接并打开 Toy';
  }
  function covered() {
    const siblings = owner.parent?._children;
    return siblings?.slice(siblings.indexOf(owner) + 1).some(node => node.visible && node.mouseEnabled);
  }
  if (ctx.window?.addEventListener) ctx.scope.listen(ctx.window, 'keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented || !preview || !current() || covered()
      || nativeConfirmLayer(owner.ged)?.ConfirmWin?.parent) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat) preview.closeWindowHandler();
  }, true);
  if (ctx.document?.addEventListener) ctx.scope.listen(ctx.document, 'keydown', event => {
    const undo = preview && event.code === 'KeyZ' && !event.altKey;
    if (!owner || (!undo && !(event.altKey && ['KeyM', 'KeyR'].includes(event.code))) || event.ctrlKey || event.metaKey
      || event.shiftKey || event.repeat || event.isComposing || event.defaultPrevented || event.composedPath().some(node =>
        node.isContentEditable || node.matches?.('input,textarea,select,[role=textbox]')) || !current()) return;
    if (covered()) return;
    if (undo) { event.preventDefault(); event.stopPropagation(); preview.undoChange(); return; }
    if (event.code === 'KeyM') { event.preventDefault(); if (preview) preview.closeWindowHandler(); else enter(); }
    if (event.code === 'KeyR' && preview) { event.preventDefault(); preview.onClickReset(); }
  });
  ctx.scope.add(clear);
  return { refresh };
}
