import { nativeSeat, nativeSeatId } from '../core/seat.js';
import { targetContexts } from '../shared/native-selection.js';
import { isNativePokerTable } from '../shared/poker-table-mode.js';
import { read } from '../shared/safe-read.js';
import { select, selectionMatches, cardSelectionMethod } from '../plugins/play-assist/strategies.js';
import { clickSkill, selfButtonBar } from '../plugins/gaizhu/native.js';
import { cardId, cardView, controlEnabled, first, list, named, number, selected, text, visible } from './values.js';

const spending = /购买|续费|支付|元宝|消耗(?:道具|银两|手气卡|点将卡)|充值|换将卡|换牌卡|付费|开通|复活币/;
const label = x => text(first(x, 'label', 'text', 'title', '_innerHTML') ?? x?._text?.text);
const active = node => controlEnabled(node) && (node.Activated ?? node.activated ?? node.CanBeSelected) === true;
const allowedButton = b => controlEnabled(b) && (b._enabled ?? b.enabled) === true && !spending.test(label(b));
function pressOnce(node) {
  if (typeof node?.onMouse === 'function') return () => node.onMouse({ type: 'click' });
  if (typeof node?.onClick === 'function') return () => node.onClick();
  if (typeof node?.event === 'function') return () => node.event('click', node.name);
}
function limits(context, selector) {
  return {
    min: number(selector?.SelectCountMin ?? context?.SelectCountMin),
    max: number(selector?.SelectCountMax ?? context?.SelectCountMax),
  };
}

function generals(win, add, state, self) {
  state.kind = 'general';
  state.message = label(win.txtOptMsg) || '请选择武将';
  const nation = named(win) === 'SelectCountryWarGeneralWindow';
  const main = win.zhuGeneralCardUI?.Card, deputy = win.fuGeneralCardUI?.Card;
  const chosen = [main?.CardId, deputy?.CardId, win.MineSelectId, win.mineSelectId].map(n => number(n, 1)).filter(Boolean);
  state.generals = [...new Set(chosen)];
  if (win.zhuGeneralTween || win.fuGeneralTween || win.loading || win.isShowWait) return;
  const sameCountry = (a, b) => win.needCheckCountry === false || a?.Country != null && a.Country === b?.Country;
  const eligible = list(win.generalUis).filter(x => controlEnabled(x) && x.CanSelect === true && cardId(x.Card));
  for (const ui of list(win.generalUis)) {
    if (!controlEnabled(ui) || ui.CanSelect === false || ui.CanBeSelected === false) continue;
    const info = ui.generalInfo ?? ui.GeneralInfo ?? ui.vo ?? ui.data ?? ui.Card ?? ui;
    const id = number(first(info, 'itemId', 'ItemID', 'itemID', 'generalId', 'GeneralID', 'generalid', 'CardId', 'CardID', 'id') ??
      first(ui, 'CardID', 'cardId', 'generalId', 'GeneralID', 'GeneralId', 'itemId', 'ItemID'), 1);
    if (!id) continue;
    if (selected(ui) && !state.generals.includes(id)) state.generals.push(id);
    if (state.generals.includes(id)) continue;
    const name = text(first(info, 'itemName', 'ItemName', 'GeneralName', 'generalName', 'CardName', 'Name', 'name') ??
      first(ui, 'CardName', 'generalName', 'GeneralName', 'itemName')) || '武将 ' + id;
    let run;
    if (nation) {
      if (ui.CanSelect !== true || main && deputy || typeof win.onClickGeneralCard !== 'function') continue;
      if (!cardId(ui.Card) || (main || deputy ? !sameCountry(main || deputy, ui.Card) :
        !eligible.some(x => cardId(x.Card) !== id && sameCountry(x.Card, ui.Card)))) continue;
      run = () => win.onClickGeneralCard(ui);
    } else if (typeof win.SetMineSelectId === 'function') run = () => win.SetMineSelectId(id);
    else if (typeof ui.sureBtnClick === 'function') run = () => ui.sureBtnClick();
    else run = pressOnce(ui);
    add('general', [id], name, ui, run, () => selected(ui) || [win.MineSelectId, win.mineSelectId,
      win.zhuGeneralCardUI?.Card?.CardId, win.fuGeneralCardUI?.Card?.CardId].includes(id));
  }
  const ok = win.sureBtn ?? win.confirmBtn ?? self?.happySelectGeneralUI?.sureBtn;
  if (allowedButton(ok) && (!nation || cardId(main) && cardId(deputy) && cardId(main) !== cardId(deputy) && sameCountry(main, deputy))) {
    const submit = typeof win.confirmBtnEvent === 'function' ? () => win.confirmBtnEvent() : pressOnce(ok);
    add('confirm', [], '确认选将', ok, submit);
  }
}

// Hidden hands in a selection popup are positional choices. Do not read
// the underlying card, even to compute a prompt key.
function modalCards(modal, frame, add, state) {
  state.kind = 'popup';
  state.message = label(modal.txtOptMsg) || '请选择卡牌';
  const shared = named(modal) === 'WuGuFengDengWindow';
  const zones = shared ? [['public', modal.showCardUIs]] : [['hand', modal.handCardUis], ['equipment', modal.equipCardUis],
    ['judgement', modal.judgeCardUis], ['region', modal.regionCardUis]];
  for (const [zone, cards] of zones) for (const [index, item] of list(cards).entries()) {
    if (!controlEnabled(item)) continue;
    const slot = zone + ':' + (index + 1);
    if (list(modal.selectCardUis).includes(item)) { state.cards.push(slot); continue; }
    if (shared ? (item.maskAlpha > 0 || modal.IsCardRemoved?.(item.Card) || typeof modal.OnSelectNormalCardUi !== 'function') :
      item.CanBeSelected !== true || typeof modal.onTouchCard !== 'function') continue;
    const title = zone === 'hand' || zone === 'region' ? '牌背' : cardView(frame.game, item).name ?? '卡牌';
    add('pick', [slot], slot + ' ' + title, item, shared ? () => modal.OnSelectNormalCardUi(item)
      : () => modal.onTouchCard({ target: item }), () => list(modal.selectCardUis).includes(item));
  }
  if (allowedButton(modal.confirm_btn) && typeof modal.confirmClick === 'function')
    add('confirm', [], '确认选牌', modal.confirm_btn, () => modal.confirmClick());
  if (allowedButton(modal.cancel_btn) && typeof modal.cancelClick === 'function')
    add('cancel', [], '取消', modal.cancel_btn, () => modal.cancelClick());
}

function respondWindow(modal, frame, add, state, objects) {
  state.kind = 'response';
  state.message = label(modal.txtOptMsg) || '选择势力';
  if (modal.selfSeat !== frame.seat || modal.selfSeat?.IsSelf !== true ||
      modal.loading || modal.isShowWait || typeof modal.spellClicked !== 'function') return;
  if (named(modal) === 'SelectCountrySkillWindow' &&
      (modal.skillId !== 3469 || typeof modal.nowSkill?.Use !== 'function')) return;
  objects.push(modal.btnList);
  for (const [i, btn] of list(modal.btnList).entries()) if (allowedButton(btn)) {
    add('respond', [i + 1], label(btn) || '选项 ' + (i + 1), btn, () => modal.spellClicked(btn));
  }
}

function allowsTarget(selector, model) {
  if (model.IsLegalOperable === false) return false;
  if (typeof selector?.IsAllowSeat !== 'function') return true;
  // The native check may write the portrait's rejection hint.
  const reason = model.UnSelectReason;
  try { return selector.IsAllowSeat(model) === true; }
  catch { return false; }
  finally { if (model.UnSelectReason !== reason) model.UnSelectReason = reason; }
}
function gameControls(frame, add, state, objects) {
  const { self, scene, seat, game } = frame;
  const hand = self.cardContainer;
  const selector = self.spellSelector;
  if (visible(selector) && Array.isArray(selector.btnList)) {
    objects.push(selector, selector.btnList);
    state.kind = 'response';
    state.message = label(selector.txtOptMsg) || '请选择响应';
    if (typeof selector.btnClick !== 'function') return;
    for (const [i, b] of list(selector.btnList).entries()) {
      const data = b?.data ?? b?.Data;
      const title = label(data) || label(b) || '选项 ' + (i + 1);
      if (allowedButton(b) && !spending.test(title))
        add('respond', [i + 1], title, b, () => selector.btnClick(b));
    }
    return;
  }
  const context = hand?.SelectContext ?? hand?.selectCardContext;
  const cardSelector = context?.CardSelector;
  const { targets, mismatch } = targetContexts(scene, self);
  const bar = selfButtonBar(self);
  if (hand?.dragIng || hand?.dragCardUi || hand?.switchIng || hand?.isClear || mismatch || hand?.seat && hand.seat !== seat ||
      cardSelector && seat.CurrentCardSelector && seat.CurrentCardSelector !== cardSelector || bar?.thisObj && bar.thisObj !== self) {
    state.blocked = '操作区正在切换'; return;
  }
  objects.push(hand, context, cardSelector, targets, targets?.TargetSelector, bar, self.selectedSkillItem);
  state.kind = text(context?.Purpose || (targets ? 'target' : 'response'));
  state.message = text(context?.Message || context?.message || label(bar?.txtOptMsg) || label(self?.txtOptMsg), 256);
  state.skill = number(context?.Skill?.SkillId ?? context?.Skill?.ID ?? context?.SpecifySkillId, 1);
  state.cardRange = limits(context, cardSelector);
  state.targetRange = limits(targets, targets?.TargetSelector);
  const cards = new Set([...(list(hand?.cardUis)), ...list(hand?.equipCardUis), ...list(hand?.muniuCardUis),
    ...list(hand?.activatedCardtems), ...list(hand?.virtualCardUis)]);
  const selectedCards = [...cards].filter(ui => selected(ui) && visible(ui) && !ui.IsHide && !ui.Card?.IsHide);
  for (const item of selectedCards) {
    const id = cardId(item.Card);
    if (id) state.cards.push(id);
  }
  if (context && visible(hand) && hand.AreChoosingCard !== false) for (const ui of cards) {
    if (!active(ui) || ui.CanBeSelected === false || ui.Card?.IsHide || ui.IsHide) continue;
    const id = cardId(ui.Card), was = selected(ui);
    if (id == null || !was && state.cardRange.max != null && state.cards.length >= state.cardRange.max) continue;
    if (!was && typeof cardSelector?.IsAllowCard === 'function' && read(() => cardSelector.IsAllowCard(ui.Card)) !== true) continue;
    if (typeof ui.CardUI_Click !== 'function' && typeof hand.CardUI_Click !== 'function' &&
        typeof cardSelectionMethod(ui.Card) !== 'function' && typeof ui.setSelected !== 'function') continue;
    const name = cardView(game, ui).name || '卡牌 ' + id;
    objects.push(ui.Card);
    add(was ? 'uncard' : 'card', [id], (was ? '取消选中 ' : '选择 ') + name, ui,
      () => { select(ui, !was, hand); }, () => cardId(ui.Card) === id && selectionMatches(ui, cardSelector, !was));
  }
  const seats = [...new Set(list(scene.seatContainer?.seatUIs ?? scene.seatUIs, 32))];
  const picked = seats.filter(ui => nativeSeat(ui)?.Selected === true).map(nativeSeatId);
  state.targets = picked.filter(Number.isInteger);
  if (targets) for (const ui of seats) {
    const model = nativeSeat(ui), id = nativeSeatId(ui), was = model?.Selected === true;
    if (!model || model.IsFull === false || id == null || !active(ui)) continue;
    if (!was && state.targetRange.max != null && state.targets.length >= state.targetRange.max) continue;
    if (!was && !allowsTarget(targets.TargetSelector, model)) continue;
    const click = typeof ui.seatClickHandler === 'function' ? () => ui.seatClickHandler(null) :
      typeof ui.event === 'function' ? () => ui.event('SELECTE', [ui, null]) : undefined;
    objects.push(model);
    add(was ? 'untarget' : 'target', [id], (was ? '取消目标座位 ' : '目标座位 ') + id,
      ui, click, () => nativeSeat(ui) === model && model.Selected === !was);
  }
  for (const item of list(self.skillItems)) {
    const id = number(item?.Skill?.SkillId ?? item?.Skill?.ID, 1);
    if (id && controlEnabled(item) && item.activated === true && !selected(item) && !spending.test(item.Skill.Name) &&
        [item.onMouse, item.event, item.onClick].some(x => typeof x === 'function')) {
      add('skill', [id], text(item.Skill.Name) || '技能 ' + id, item, () => clickSkill(item),
        () => selected(item) || self.selectedSkillItem === item);
    }
  }
  if (!visible(bar)) return;
  for (const b of list(bar.btns, 24)) {
    if (!allowedButton(b)) continue;
    const title = label(b).replace(/\s/g, '');
    const end = ['btnDiscard', 'btnEnd', 'btnEndPhase', 'btnEndPlay'].includes(b.name) || /^(?:结束出牌|结束阶段|结束回合|弃牌阶段)$/.test(title);
    const action = end ? 'end' : b.name === 'btnOK' ? 'confirm' : b.name === 'btnCancel' ? 'cancel' : null;
    if (!action) continue;
    if (action === 'confirm' && (state.cards.length < (state.cardRange.min ?? 0) || state.targets.length < (state.targetRange.min ?? 0) ||
        state.cardRange.max != null && state.cards.length > state.cardRange.max ||
        state.targetRange.max != null && state.targets.length > state.targetRange.max ||
        [context, cardSelector, targets, targets?.TargetSelector].some(x => x?.SelectComplete === false) ||
        selectedCards.some(c => !selectionMatches(c, cardSelector)) ||
        cardSelector?.SelectedCount != null && cardSelector.SelectedCount !== state.cards.length ||
        targets?.TargetSelector?.SelectedSeatCount != null && targets.TargetSelector.SelectedSeatCount !== state.targets.length)) continue;
    add(action, [], title || ({ confirm: '确认', cancel: '取消', end: '结束出牌' })[action],
      b, typeof bar.Button_Click === 'function' ? () => bar.Button_Click(b) : pressOnce(b));
  }
}

// The map is local to one sample. Only the descriptor array crosses the bridge.
// An ambiguous ID must not select the first of several controls.
export function currentChoices(frame) {
  const { status, scene, gc, self, ui, seat } = frame;
  const actions = new Map(), objects = [scene, frame.proxy, self, seat, ui.general, ui.modal,
    self?.countdownTimer ?? scene?.countdownTimer];
  const state = { kind: null, message: '', cards: [], targets: [], blocked: null };
  function add(action, args, name, target, run, observed) {
    if (!run || !controlEnabled(target)) return;
    args = args.map(String);
    const key = JSON.stringify([action, args]);
    objects.push(target);
    actions.set(key, actions.has(key) ? null : { descriptor: { action, args, label: text(name) }, run, observed });
  }
  const countdown = read(() => frame.game.getCountdown());
  const remaining = Number.isFinite(countdown) && countdown >= 0 ? countdown : null;
  if (!status.connected || !['selecting', 'playing'].includes(status.stage)) state.blocked = '当前没有对局操作';
  else if (!frame.proxy || !frame.ownSeat || status.viewer || status.replay || !visible(scene) || seat?.IsAiControl ||
      isNativePokerTable(scene) || read(() => gc.CanOperationInGame()) === false) state.blocked = '当前视角不可操作';
  else if (remaining === 0) state.blocked = '提示已超时';
  else if (ui.general) { if (controlEnabled(ui.general)) generals(ui.general, add, state, self); }
  else if (!frame.privateHand || !seat || !visible(self) || status.seat == null || seat.IsSelf === false) state.blocked = '尚未确认本人座位';
  else if (ui.modal && !controlEnabled(ui.modal)) state.blocked = '弹窗暂不可操作';
  else if (ui.modal && /^SelectCountry/.test(named(ui.modal))) respondWindow(ui.modal, frame, add, state, objects);
  else if (ui.modal) modalCards(ui.modal, frame, add, state);
  else gameControls(frame, add, state, objects);
  if (spending.test(state.message)) { actions.clear(); state.blocked = '请在游戏内手动确认消费'; }
  const choices = [...actions.values()].filter(Boolean).map(x => x.descriptor);
  return { state: { ...state, choices }, remaining, objects, actions };
}
