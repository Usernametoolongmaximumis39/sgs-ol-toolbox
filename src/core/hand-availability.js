import { targetContexts } from '../shared/native-selection.js';
import { isNativePokerTable } from '../shared/poker-table-mode.js';
import { isShanheSeatPending } from '../shared/shanhe-scenes.js';
import { read } from '../shared/safe-read.js';

const POLL_MS = 300;
const PROBE_TICKS = [1, 3, 7];
const selected = ui => ui?.selected || ui?.Selected || ui?.Card?.Selected;
const shown = node => node && !node.destroyed && node.visible !== false && node.displayedInStage !== false;

// UpdateCardUIs(false) still clears disallowed selections and may auto-pick a
// card. Only re-evaluate an idle, ordinary play bar owned by this exact hand.
function idlePlay(game) {
  const scene = game.getScene(), self = scene?.SelfSeatUi, seat = self?.seat, hand = self?.cardContainer;
  if (!shown(scene) || !shown(self) || !shown(hand) || scene.IsViewer || scene.isNormalOver ||
      seat?.IsSelf !== true || seat.InActiveState !== true || seat.IsDead || seat.IsAiControl ||
      hand.seat !== seat || hand.dragIng || hand.dragCardUi || hand.switchIng || hand.isClear ||
      hand.activatedSkillEquip || self.selectedSkillItem || self.spellSelector?.visible ||
      hand.AreChoosingCard !== true || isNativePokerTable(scene) || isShanheSeatPending(scene, self) ||
      !game.isInGame() || game.isReplay(scene) || game.getSelfSeatUI() !== self) return;
  const context = hand.SelectContext, selector = context?.CardSelector;
  if (context?.Purpose !== 'deal' || context.SpecifySkillId !== 0 || context.Skill?.ID || context.Skill?.SkillId ||
      typeof self.PlayCard_Result !== 'function' || context.SelectResultCallback !== self.PlayCard_Result ||
      !selector || seat.CurrentCardSelector !== selector || selector.SelectedCount !== 0 ||
      selector.SelectCountMax !== 1 || selector.SelectCountMin !== 1 || selector.TurnCard ||
      selector.AttackSkill || selector.SpecialCardIDs?.length || selector.ForceGuideSkillId ||
      selector.AutoSelectCard !== false || typeof selector.IsAllowCard !== 'function' ||
      typeof self.UpdateCardUIs !== 'function' || typeof hand.UpdateCards !== 'function') return;
  const bar = self.getButtonBar?.();
  if (!shown(bar) || bar.thisObj !== self || typeof self.ButtonBar_UpdateCallback !== 'function' ||
      bar.buttonEnabledFunc !== self.ButtonBar_UpdateCallback || !bar.resultFuncs?.includes(self.PlayCard_Result) ||
      targetContexts(scene, self).targets || self.SelectedTargetSeatIDs?.length || scene.seatContainer?.selectStarted ||
      scene.seatContainer?.seatUIs?.some(ui => (ui?.seat ?? ui?.Seat)?.Selected) ||
      hand.tempHandCardUis != null || hand.virtualCardUis?.length || hand.virtualGeneralUis?.length || hand.additionalCardUis?.length ||
      [hand.cardUis, hand.equipCardUis, hand.muniuCardUis, hand.stateCardUis].some(zone => zone?.some(selected))) return;
  const models = seat.HandCards, cards = hand.cardUis;
  if (!Array.isArray(models) || !Array.isArray(cards) || !cards.length || models.length !== cards.length) return;
  const expected = new Set(models);
  if (!cards.every(ui => !ui?.destroyed && ui?.Card?.Seat === seat && ui.Card.IsInHand !== false &&
      ui.Card.CardId > 0 && !ui.Card.Equipped && !ui.Card.IsVirtualCard && expected.delete(ui.Card))) return;
  // A flat face is drawn on the hand renderer. Its own Sprite is off stage.
  const gray = cards.filter(ui => ui.visible !== false &&
    ui.Visible !== false && ui.drawed !== false && ui.bmpFace?.renderVisible !== false &&
    (ui.Activated === false || ui.maskAlphaEnd === 1));
  if (!gray.length) return;
  return { hand, context, selector, self, gray, key: [
    ...cards.map(ui => [ui.Card?.CardId, ui.Card?.FirstSkillId, ui.Activated, ui.maskAlphaEnd].join('/')),
    seat.Hp, seat.abolishData, seat.zoneAvailableData, seat.CantUseCardIds?.join(','),
  ].join('|') };
}

// Effects can delay the native permission change past the first sample, even
// with unchanged card IDs. Space out the checks and refresh at most once.
export function watchHandAvailability(game, scope, sceneWatch) {
  let previous, ticks;
  scope.add(sceneWatch.watch(() => {
    const state = idlePlay(game);
    if (!state || state.hand !== previous?.hand || state.context !== previous.context ||
        state.selector !== previous.selector || state.key !== previous.key ||
        state.gray.length !== previous.gray.length || state.gray.some((ui, i) => ui !== previous.gray[i])) {
      previous = state;
      ticks = 0;
      return;
    }
    if (previous.refreshed || !PROBE_TICKS.includes(++ticks)) return;
    const { selector, self, gray } = state;
    const allowed = gray.find(ui => read(() => selector.IsAllowCard(ui.Card)) === true);
    if (!allowed) return;
    const current = idlePlay(game);
    if (current?.self !== self || current.hand !== state.hand || current.context !== state.context ||
        current.selector !== selector || current.key !== state.key || !current.gray.includes(allowed)) return;
    previous.refreshed = true;
    self.UpdateCardUIs(false);
  }, POLL_MS, true));
}
