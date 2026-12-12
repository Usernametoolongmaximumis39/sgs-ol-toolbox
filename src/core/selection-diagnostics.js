import { nativeBox } from '../shared/card-reveals.js';
import { read } from '../shared/safe-read.js';

const MAX_INPUTS = 32;
const MAX_CARDS_PER_ZONE = 64;
const MAX_HITS = 8;
const AFTER_INPUT_DELAY_MS = 50;
const number = value => Number.isFinite(value) ? value : undefined;
const flag = value => typeof value === 'boolean' ? value : undefined;
const skillId = skill => number(skill?.SkillId ?? skill?.ID);

function selectionContext(hand) {
  return hand?.SelectContext ?? hand?.selectCardContext;
}

function selectionState(scene, self) {
  const hand = self?.cardContainer;
  const context = selectionContext(hand), selector = context?.CardSelector;
  const targets = scene?.seatContainer?.selectContext;
  const bar = read(() => self.getButtonBar()) ?? self?.Pt ?? self?.Ai ?? self?.buttonBar;
  const confirm = bar?.getButton?.('btnOK') ?? bar?.btns?.find?.(button => button?.name === 'btnOK');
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
    targets: number(targets?.TargetSelector?.SelectedSeatCount ?? self?.SelectedTargetSeatIDs?.length),
    canConfirm: bar?.visible === false || confirm?.visible === false || confirm?.disabled === true
      ? false : flag(confirm?.enabled ?? confirm?._enabled),
  };
}

function includesPoint(box, event) {
  return box && event.clientX >= box.left && event.clientX <= box.right &&
    event.clientY >= box.top && event.clientY <= box.bottom;
}

function cardHit(window, ui, event) {
  if (!ui || ui.drawed === false || ui.destroyed || ui.Visible === false || ui.visible === false) return false;
  const face = ui.isFlat && ui.bmpFace;
  if (face?.render && face.renderWidth > 0 && face.renderHeight > 0) {
    const x = face.renderX - (face.AnchorsX || 0) * face.renderWidth;
    const y = face.renderY - (face.AnchorsY || 0) * face.renderHeight;
    return includesPoint(nativeBox(window, face.render, x, y, face.renderWidth, face.renderHeight), event);
  }
  const render = ui.render;
  if (typeof render?.localToGlobal !== 'function') return includesPoint(nativeBox(window, ui), event);
  const width = ui.width * (ui.renderScaleX ?? 1), height = ui.height * (ui.renderScaleY ?? 1);
  return includesPoint(nativeBox(window, render, ui.renderX, ui.renderY, width, height), event);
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

// Observe pointer releases over our own visible cards without intercepting
// input. The history retains only projected values.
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
        if (!read(() => cardHit(window, ui, event))) continue;
        const model = ui.Card;
        const id = number(model?.CardId);
        if (id === undefined) continue;
        hits.push({ ui, model, card: { zone, id, baseSkillId: number(model.FirstIndexSkillID),
          skillId: number(model.FirstSkillId), before: cardState(ui, window) } });
        if (hits.length === MAX_HITS) break;
      }
      if (hits.length === MAX_HITS) break;
    }
    if (!hits.length) return;
    const rendered = (window.Laya ?? window.laya)?.Render?.canvas;
    const canvas = rendered?.source ?? rendered ?? window.document.getElementById('layaCanvas');
    syncSession();
    const sampledSession = sessionId;
    const entry = {
      at: now(), onCanvas: canvas ? event.target === canvas : undefined,
      overSortControls: Boolean(read(() => includesPoint(nativeBox(window, hand.getChildByName('sgs-toolbox-hand-sort')), event))),
      overSeatReveal: read(() => event.composedPath?.().some(node => node.classList?.contains('sgs-card-seat-reveal'))),
      before: selectionState(scene, self), cards: hits.map(hit => hit.card),
    };
    if (inputs.length === MAX_INPUTS) { inputs.shift(); omitted++; }
    inputs.push(entry);
    // Allow the game's input handlers and deferred confirmation to run.
    scope.timeout(() => read(() => {
      if (inputs[inputs.length - 1] !== entry || journal.sessionId !== sampledSession ||
          game.getScene() !== scene || game.getSelfSeatUI() !== self) return;
      entry.contextChanged = selectionContext(self.cardContainer) !== context;
      entry.after = selectionState(scene, self);
      for (const { ui, model, card } of hits) {
        if (!ui.destroyed && ui.Card === model) card.after = cardState(ui, window);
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
    return { platform: browser ? 'browser' : 'microclient', ...(browser && { embedded: window.top !== window.self }),
      current, limit: MAX_INPUTS, omitted, inputs };
  };
}
