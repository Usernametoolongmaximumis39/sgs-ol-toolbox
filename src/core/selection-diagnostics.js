import { nativeBox } from '../shared/card-reveals.js';
import { targetContexts, visibleButtonBox, visibleCardBox, visiblePortraitBox } from '../shared/native-selection.js';
import { read } from '../shared/safe-read.js';
import { nativeSeat, nativeSeatId, nativeSeatOccupied } from './seat.js';

const MAX_INPUTS = 32;
const MAX_CARDS_PER_ZONE = 64;
const MAX_HITS = 8;
const MAX_SEATS = 32;
const MAX_SIGNALS = 12;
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

function nativeListeners(node, type, name) {
  const handlers = node?._events?.[type];
  if (!handlers) return;
  const entries = Array.isArray(handlers) ? handlers : [handlers];
  return entries.filter(h => h?.caller && typeof h.method === 'function' && h.method === h.caller[name]).length;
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
    requestCardType: number(read(() => context?.RequestCardType)),
    seatSelectorMismatch: read(() => selector && self.seat?.CurrentCardSelector != null
      ? self.seat.CurrentCardSelector !== selector : undefined),
    drawOwners: read(() => nativeListeners(self.seat, 'draw', 'seat_DrawCard')),
    phaseOwners: read(() => nativeListeners(self.seat, 'APPLY_ROUND_STATE', 'seat_ApplyRoundState')),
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
    selectedSeats: targets && Array.isArray(scene?.seatContainer?.seatUIs)
      ? scene.seatContainer.seatUIs.slice(0, MAX_SEATS).filter(ui => nativeSeat(ui)?.Selected)
        .map(nativeSeatId).filter(Number.isFinite) : undefined,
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

function cardState(ui, window, hand, seat) {
  const effect = ui.overEffect;
  let target = read(() => (window.Laya ?? window.laya)?.MouseManager?.instance?._target);
  let lastTargetInOverEffect;
  if (effect && target) {
    lastTargetInOverEffect = false;
    for (let depth = 0; target && depth < 64; depth++, target = target.parent) {
      if (target === effect) { lastTargetInOverEffect = true; break; }
    }
  }
  const card = ui.Card;
  const availability = {
    // Flat faces darken a separate mask. Gray alone is just a color filter.
    maskEnd: number(ui.maskAlphaEnd), maskAlpha: number(ui.bmpMaskAlpha),
    activeList: Array.isArray(hand?.activatedCardtems) ? hand.activatedCardtems.includes(ui) : undefined,
    modelInHand: flag(card?.IsInHand), equipped: flag(card?.Equipped),
    listedInHand: read(() => Array.isArray(seat?.HandCards) ? seat.HandCards.includes(card) : undefined),
    ownCard: read(() => card && 'Seat' in card ? card.Seat === seat : undefined),
    ownSkill: read(() => card?.FirstSkill && 'Seat' in card.FirstSkill ? card.FirstSkill.Seat === seat : undefined),
    blockedId: read(() => flag(seat?.CantUseCardIds?.includes(card?.CardId))),
    defenseHorseAbolished: read(() => flag(seat?.IsAbolishedDefenseHorse)),
    selectionFaces: read(() => nativeListeners(card, 'SELECTED_CHANGED', 'onCardSelectChanged')),
  };
  return { ...(lastTargetInOverEffect !== undefined && { lastTargetInOverEffect }),
    ...Object.fromEntries(Object.entries(availability).filter(([, value]) => value !== undefined)),
    gray: flag(ui.Gray), flat: flag(ui.isFlat), faceMouse: flag(ui.bmpFace?.mouseEnabled),
    faceVisible: flag(ui.bmpFace?.renderVisible), overVisible: flag(effect?.visible),
    overMouse: flag(effect?.mouseEnabled), overMouseChildren: flag(effect?.mouseChildren),
    active: flag(ui.Activated ?? ui.activated), selected: flag(ui.Card?.Selected ?? ui.Selected ?? ui.selected) };
}

// Only keep IDs from this player's current hand. The selector, card model and
// face can change separately, especially when a flat card UI is reused.
function handSelection(hand) {
  const context = selectionContext(hand);
  const cards = hand.cardUis.slice(-MAX_CARDS_PER_ZONE);
  const selected = read(() => context?.CardSelector?.SelectedCards);
  const ids = predicate => cards.filter(predicate).map(ui => number(ui.Card?.CardId)).filter(Number.isFinite);
  const purpose = context?.Purpose;
  return {
    size: hand.cardUis.length,
    purpose: ['none', 'deal', 'discard', 'general', 'pindian', 'keep', 'give'].includes(purpose) ? purpose : undefined,
    models: ids(ui => ui?.Card?.Selected === true),
    faces: ids(ui => (ui?.Selected ?? ui?.selected) === true),
    selector: Array.isArray(selected) ? ids(ui => ui?.Card && selected.includes(ui.Card)) : undefined,
  };
}

// Project recognizable native cancel paths only. Never retain a stack,
// message, URL, or unknown function name.
function cancelPaths() {
  const stack = new Error().stack;
  return typeof stack === 'string' ? [...new Set(stack.slice(0, 4096).match(
    /\b(?:PopFirstCard|ClearCards|ClearCardSelector|UnSelectAllCard|EndSelectCard|StartSelectCard|TouchSkillItem|PrivateUpdateCardUis|SetActivated|onStageMove|CardUI_Click|SortNormalCards)\b(?= \()/g) || [])] : undefined;
}

// Observe dispatch synchronously. A click followed by a cancellation in the
// same turn otherwise looks identical to a click that never reached the face.
function observeHand(entry, hand, hits, context, selector) {
  const owner = {}, releases = [];
  const signals = entry.signals = [];
  const listen = (node, type, event, hit) => read(() => {
    if (typeof node?.on !== 'function' || typeof node.off !== 'function') return;
    if (hit && node.hasListener?.(type) === false) return;
    const observe = data => read(() => {
      if (signals.length >= MAX_SIGNALS) { entry.signalsTruncated = true; return; }
      const ui = hit?.ui ?? data?.CardUi;
      if (!ui || !hand.cardUis.includes(ui) || (hit && ui.Card !== hit.model)) return;
      const current = selectionContext(hand);
      const chosen = flag(ui.Selected ?? ui.selected);
      signals.push({ event, id: number(ui.Card?.CardId), face: chosen, model: flag(ui.Card?.Selected),
        count: number(current?.CardSelector?.SelectedCount),
        contextChanged: current !== context, selectorChanged: current?.CardSelector !== selector,
        ...((event === 'change' || event === 'model') && chosen === false && { paths: read(cancelPaths) }) });
    });
    node.on(type, owner, observe);
    releases.push(() => read(() => node.off(type, owner, observe)));
    return true;
  });
  entry.watchingChanges = Boolean(listen(hand, 'SELECTED_CHANGED', 'change'));
  const watched = new Set();
  for (const hit of hits) {
    if (hit.card.zone !== 'hand' || !hit.ui.isFlat) continue;
    watched.add(hit.ui);
    hit.card.watchingFace = Boolean(listen(read(() => hit.ui.bmpFace), 'click', 'faceClick', hit));
    hit.card.watchingClick = Boolean(listen(hit.ui, 'CARD_CLICK', 'cardClick', hit));
  }
  // At the hand notification the original cause can already be outside the
  // browser's short stack. Also watch the clicked and previously selected
  // models, so a nested PopFirstCard can be distinguished from a lost click.
  for (const ui of hand.cardUis.slice(-MAX_CARDS_PER_ZONE)) read(() => {
    const model = ui?.Card;
    if (model && (watched.has(ui) || model.Selected === true)) {
      listen(model, 'SELECTED_CHANGED', 'model', { ui, model });
    }
  });
  return () => { for (const release of releases.splice(0)) release(); };
}

export function selectionAssistState(manager, settings, self) {
  const slot = manager.slots.get('play-assist');
  if (!slot?.active) return { active: false };
  const version = slot.module.manifest.version;
  const config = settings.namespace('play-assist');
  const remembered = config.get('rememberedSkillIds', []);
  const items = Array.isArray(self.skillItems) ? self.skillItems.slice(0, 64) : [];
  return {
    active: true, version: typeof version === 'string' && /^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(version) ? version : undefined,
    skillLock: config.get('skillLock', true) === true, autoConfirm: config.get('autoConfirm', false) === true,
    skipTao: config.get('skipTao', false) === true, rapid: config.get('rapid', false) === true,
    availableRemembered: items.filter(item => item?.activated === true && !item.destroyed)
      .map(item => skillId(item.Skill)).filter(id => id > 0 && Array.isArray(remembered) && remembered.includes(id)),
  };
}

// Observe our own card, target and confirmation inputs without intercepting
// them. The history retains only projected values, never the pointer or UI.
export function createSelectionDiagnostics({ window, game, journal, scope, platform = 'microclient', now = Date.now, getAssist }) {
  let sessionId = journal.sessionId, omitted = 0;
  let pending;
  scope.add(() => { pending?.stop(); pending = null; });
  const inputs = [];
  function syncSession() {
    if (sessionId === journal.sessionId) return;
    pending?.stop();
    pending = null;
    sessionId = journal.sessionId;
    inputs.length = 0;
    omitted = 0;
  }
  function capture(event) {
    if (!event.isTrusted || event.button !== 0 || event.isPrimary === false) return;
    syncSession();
    pending?.finish(true);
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
          skillId: number(model.FirstSkillId), before: cardState(ui, window, hand, self.seat) } });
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
    const sampledSession = sessionId;
    const selector = context?.CardSelector;
    const handHit = hits.some(hit => hit.card.zone === 'hand');
    const trackHand = (handHit || seatHits.length > 0) && Array.isArray(hand.cardUis);
    const entry = {
      at: now(), onCanvas: canvas ? event.target === canvas : undefined,
      pointerType: ['mouse', 'touch', 'pen'].includes(event.pointerType) ? event.pointerType : undefined,
      overConfirm,
      overSortControls: Boolean(read(() => includesPoint(nativeBox(window, hand.getChildByName('sgs-toolbox-hand-sort')), event))),
      overSeatReveal: read(() => event.composedPath?.().some(node => node.classList?.contains('sgs-card-seat-reveal'))),
      before: selectionState(scene, self), cards: hits.map(hit => hit.card),
      ...(trackHand && { handBefore: read(() => handSelection(hand)), assist: read(() => getAssist?.(self)) }),
      ...(seatHits.length && { seats: seatHits.map(hit => hit.seat) }),
    };
    if (inputs.length === MAX_INPUTS) { inputs.shift(); omitted++; }
    inputs.push(entry);
    const stop = handHit ? observeHand(entry, hand, hits, context, selector) : () => {};
    function finish(early) {
      if (pending?.finish !== finish) return;
      pending = null;
      stop();
      read(() => sample(early));
    }
    function sample(early) {
      if (journal.sessionId !== sampledSession || game.getScene() !== scene || game.getSelfSeatUI() !== self ||
          self.seat?.IsSelf !== true || game.isReplay?.(scene)) return;
      if (early) entry.beforeNextRelease = true;
      entry.contextChanged = selectionContext(self.cardContainer) !== context;
      entry.selectorChanged = selectionContext(self.cardContainer)?.CardSelector !== selector;
      if (trackHand && self.cardContainer === hand) {
        entry.handAfter = read(() => handSelection(hand));
        const assist = read(() => getAssist?.(self));
        if (JSON.stringify(assist) !== JSON.stringify(entry.assist)) entry.assistAfter = assist;
      }
      entry.targetContextChanged = targetContexts(scene, self).targets !== targets;
      entry.after = selectionState(scene, self);
      for (const { ui, model, card } of hits) {
        if (!ui.destroyed && ui.Card === model) card.after = cardState(ui, window, hand, self.seat);
      }
      for (const { ui, model, seat } of seatHits) {
        if (!ui.destroyed && nativeSeat(ui) === model && nativeSeatId(ui) === seat.id) seat.after = seatState(ui, model);
      }
    }
    // Keep rapid releases separate, even when two arrive in the same frame.
    pending = { finish, stop };
    scope.timeout(() => finish(false), AFTER_INPUT_DELAY_MS);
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
