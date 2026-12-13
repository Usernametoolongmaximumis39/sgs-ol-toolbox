import { nativeBox } from '../shared/card-reveals.js';
import { targetContexts, visibleButtonBox, visibleCardBox, visiblePortraitBox } from '../shared/native-selection.js';
import { read } from '../shared/safe-read.js';
import { nativeSeat, nativeSeatId, nativeSeatOccupied } from './seat.js';

const MAX_INPUTS = 32;
const MAX_CARDS_PER_ZONE = 64;
const MAX_HITS = 8;
const MAX_SEATS = 32;
const AFTER_INPUT_DELAY_MS = 50;
const number = value => Number.isFinite(value) ? value : undefined;
const flag = value => typeof value === 'boolean' ? value : undefined;
const skillId = skill => number(skill?.SkillId ?? skill?.ID);

function selectionContext(hand) {
  return hand?.SelectContext ?? hand?.selectCardContext;
}

function controls(self) {
  const bar = read(() => self?.getButtonBar?.()) ?? self?.Pt ?? self?.Ai ?? self?.buttonBar;
  const confirm = bar?.getButton?.('btnOK') ?? bar?.btns?.find?.(button => button?.name === 'btnOK');
  return { bar, confirm };
}

function selectionState(scene, self) {
  const hand = self?.cardContainer;
  const context = selectionContext(hand), selector = context?.CardSelector;
  const { targets, mismatch } = targetContexts(scene, self);
  const targetSelector = read(() => targets?.TargetSelector);
  const { bar, confirm } = controls(self);
  const max = selector?.SelectCountMax ?? context?.SelectCountMax;
  return {
    dragging: flag(hand?.dragIng),
    dragCardId: number(hand?.dragCardUi?.Card?.CardId),
    dragOutsideHand: hand?.dragCardUi && Array.isArray(hand.cardUis) ? !hand.cardUis.includes(hand.dragCardUi) : undefined,
    choosing: flag(hand?.AreChoosingCard ?? hand?.areChoosingCard),
    skillId: skillId(context?.Skill),
    specifiedSkillId: number(context?.SpecifySkillId),
    activeSkillId: skillId(self?.selectedSkillItem?.Skill),
    min: number(selector?.SelectCountMin ?? context?.SelectCountMin),
    max: max === Infinity ? 'unlimited' : number(max),
    selected: number(selector?.SelectedCount),
    targets: number(targetSelector?.SelectedSeatCount ?? self?.SelectedTargetSeatIDs?.length),
    targetSkillId: skillId(targets?.Skill ?? targetSelector?.Skill),
    targetMin: number(read(() => targets?.SelectCountMin)),
    targetMax: number(read(() => targets?.SelectCountMax)),
    targetsComplete: flag(read(() => targetSelector?.SelectComplete)),
    targetContextMismatch: targets ? mismatch : undefined,
    canConfirm: bar?.visible === false || confirm?.visible === false || confirm?.disabled === true
      ? false : flag(confirm?.enabled ?? confirm?._enabled),
  };
}

function includesPoint(box, event) {
  return box && event.clientX >= box.left && event.clientX <= box.right &&
    event.clientY >= box.top && event.clientY <= box.bottom;
}

function seatState(ui, model) {
  return { active: flag(ui.Activated ?? ui.activated), selected: flag(model.Selected) };
}

function cardState(ui, window) {
  const effect = ui.overEffect;
  let target = read(() => (window.Laya ?? window.laya)?.MouseManager?.instance?._target);
  let lastTargetInOverEffect;
  if (effect && target) {
    lastTargetInOverEffect = false;
    for (let depth = 0; target && depth < 64; depth++, target = target.parent) {
      if (target === effect) { lastTargetInOverEffect = true; break; }
    }
  }
  return { ...(lastTargetInOverEffect !== undefined && { lastTargetInOverEffect }),
    gray: flag(ui.Gray), flat: flag(ui.isFlat), faceMouse: flag(ui.bmpFace?.mouseEnabled),
    faceVisible: flag(ui.bmpFace?.renderVisible), overVisible: flag(effect?.visible),
    overMouse: flag(effect?.mouseEnabled), overMouseChildren: flag(effect?.mouseChildren),
    active: flag(ui.Activated ?? ui.activated), selected: flag(ui.Card?.Selected ?? ui.Selected ?? ui.selected) };
}

// Observe our own card, target and confirmation inputs without intercepting
// them. The history retains only projected values, never the pointer or UI.
export function createSelectionDiagnostics({ window, game, journal, scope, platform = 'microclient', now = Date.now }) {
  let sessionId = journal.sessionId, omitted = 0;
  const inputs = [];
  function syncSession() {
    if (sessionId === journal.sessionId) return;
    sessionId = journal.sessionId;
    inputs.length = 0;
    omitted = 0;
  }
  function capture(event) {
    if (!event.isTrusted || event.button !== 0 || event.isPrimary === false) return;
    const scene = game.getScene(), self = game.getSelfSeatUI();
    const hand = self?.cardContainer;
    if (!hand || self.seat?.IsSelf !== true || game.isReplay?.(scene)) return;
    const context = selectionContext(hand);
    const hits = [];
    for (const [zone, list] of [['hand', hand.cardUis], ['equip', hand.EquipCardUis ?? hand.equipCardUis]]) {
      if (!Array.isArray(list)) continue;
      for (const ui of list.slice(-MAX_CARDS_PER_ZONE).reverse()) {
        if (!read(() => includesPoint(visibleCardBox(window, ui), event))) continue;
        const model = ui.Card;
        const id = number(model?.CardId);
        if (id === undefined) continue;
        hits.push({ ui, model, card: { zone, id, baseSkillId: number(model.FirstIndexSkillID),
          skillId: number(model.FirstSkillId), before: cardState(ui, window) } });
        if (hits.length === MAX_HITS) break;
      }
      if (hits.length === MAX_HITS) break;
    }
    const { targets } = targetContexts(scene, self);
    const seatHits = [], layer = scene?.seatContainer;
    if (targets && layer?.selectStarted !== false && Array.isArray(layer?.seatUIs)) {
      for (const ui of layer.seatUIs.slice(0, MAX_SEATS)) {
        if (!nativeSeatOccupied(ui) || !read(() => includesPoint(visiblePortraitBox(window, ui), event))) continue;
        const model = nativeSeat(ui), id = nativeSeatId(ui);
        if (!model || id === undefined) continue;
        seatHits.push({ ui, model, seat: { id, before: seatState(ui, model) } });
        if (seatHits.length === MAX_HITS) break;
      }
    }
    const { bar, confirm } = controls(self);
    const overConfirm = Boolean((context || targets) && bar?.visible !== false &&
      read(() => includesPoint(visibleButtonBox(window, bar, confirm), event)));
    if (!hits.length && !seatHits.length && !overConfirm) return;
    const rendered = (window.Laya ?? window.laya)?.Render?.canvas;
    const canvas = rendered?.source ?? rendered ?? window.document.getElementById('layaCanvas');
    syncSession();
    const sampledSession = sessionId;
    const entry = {
      at: now(), onCanvas: canvas ? event.target === canvas : undefined,
      pointerType: ['mouse', 'touch', 'pen'].includes(event.pointerType) ? event.pointerType : undefined,
      overConfirm,
      overSortControls: Boolean(read(() => includesPoint(nativeBox(window, hand.getChildByName('sgs-toolbox-hand-sort')), event))),
      overSeatReveal: read(() => event.composedPath?.().some(node => node.classList?.contains('sgs-card-seat-reveal'))),
      before: selectionState(scene, self), cards: hits.map(hit => hit.card),
      ...(seatHits.length && { seats: seatHits.map(hit => hit.seat) }),
    };
    if (inputs.length === MAX_INPUTS) { inputs.shift(); omitted++; }
    inputs.push(entry);
    // Allow the game's input handlers and deferred confirmation to run.
    scope.timeout(() => read(() => {
      if (inputs[inputs.length - 1] !== entry || journal.sessionId !== sampledSession ||
          game.getScene() !== scene || game.getSelfSeatUI() !== self) return;
      entry.contextChanged = selectionContext(self.cardContainer) !== context;
      entry.targetContextChanged = targetContexts(scene, self).targets !== targets;
      entry.after = selectionState(scene, self);
      for (const { ui, model, card } of hits) {
        if (!ui.destroyed && ui.Card === model) card.after = cardState(ui, window);
      }
      for (const { ui, model, seat } of seatHits) {
        if (!ui.destroyed && nativeSeat(ui) === model && nativeSeatId(ui) === seat.id) seat.after = seatState(ui, model);
      }
    }), AFTER_INPUT_DELAY_MS);
  }
  scope.listen(window, 'pointerup', event => read(() => capture(event)), { capture: true, passive: true });
  return () => {
    syncSession();
    const current = read(() => {
      const scene = game.getScene(), self = game.getSelfSeatUI();
      return self?.seat?.IsSelf === true && !game.isReplay?.(scene) ? selectionState(scene, self) : undefined;
    });
    const browser = platform === 'browser';
    return { platform: browser ? 'browser' : 'microclient', ...(browser && { embedded: window.top !== window.self,
      nested: Boolean(window.parent && window.parent !== window.top) }),
      current, limit: MAX_INPUTS, omitted, inputs };
  };
}
