import { withVisualValues } from './local-presentation.js';

const FIFTH_GRADE = 4; // The classic client stores grades from zero.
const GOLD_DEBUT = 'res/assets/animate/game/fight/jinlongkuang.sk';
const GRADE_CHANGED = 'GENERAL_GRADATION_CHANGED';
const CARD_ROLL_OVER = 'CARD_ROLL_OVER';
const HAND_LISTS = ['cardUis', 'additionalCardUis', 'virtualCardUis', 'virtualGeneralUis', 'pileCardUis'];

function isCountryWarSeat(context, seat) {
  // FaceUpStatus is -1 outside country war and 0/1/2 inside it.
  return context?.IsCountryWar ?? ((seat?.FaceUpStatus ?? -1) >= 0);
}

function revealedGeneral(seat, position) {
  const general = position === 0 ? seat.General : seat.General2;
  const id = position === 0 ? seat.GeneralId : seat.General2Id;
  if (!general || general.IsShibing || !Number.isSafeInteger(id) || id <= 0 || id === 65535 ||
      (typeof seat.IsFaceUp === 'function' && !seat.IsFaceUp(position))) return null;
  return general;
}

function debutSprites(ui) {
  const layer = ui.effectSprite;
  const entries = new Map();
  if (typeof layer?.getChildAt !== 'function') return entries;
  for (let i = 0; i < layer.numChildren; i++) {
    const sprite = layer.getChildAt(i);
    const color = /\/(jin|yin)longkuang\.sk(?:[?#]|$)/i.exec(sprite?.EffectUrl ?? sprite?.effectUrl)?.[1];
    if (color) entries.set(sprite, color.toLowerCase());
  }
  return entries;
}

export function createLocalGradeEffects(ctx) {
  const { game, scope } = ctx;
  const enabled = () => ctx.settings.get('unlockFifthGradeEffects', false) === true;
  let binding;

  function isOwnTable(scene, ui, seat, owner, context) {
    if (!scene || ui?.destroyed || seat?.IsSelf !== true || seat.destroyed || scene.IsViewer ||
        context?.IsViewer || context?.IsViewerOrReplay?.() || context?.IsXianXiaShenFen || game.isReplay?.(scene)) return false;
    // Desktop Classic keeps GameContext private. Live seats use the cached
    // UserData instance; a replay has a separate player even for the same ID.
    const player = seat.PlayerInfo;
    if (player?.ClientId && owner && String(player.ClientId) !== owner) return false;
    if (context && owner) return true;
    if (!player) return false;
    const self = player.constructor?.self ?? game.getSelf?.();
    return self ? player === self : Boolean(owner && String(player.ClientId) === owner && scene.gameToolbar);
  }

  function prepare(scene, ui, owner) {
    const on = enabled(), context = on && game.getClass?.('GameContext');
    const seat = ui?.Seat ?? ui?.seat;
    const participant = seat?.PlayerInfo ?? owner;
    const active = on && isOwnTable(scene, ui, seat, owner, context);
    if (binding && (!active || binding.scene !== scene || binding.ui !== ui || binding.seat !== seat ||
        binding.participant !== participant || binding.context !== context)) {
      binding.dispose();
      binding = null;
    }
    if (active && !binding) binding = bind(scene, ui, seat, participant, context);
  }

  function bind(scene, ui, seat, participant, context) {
    const releases = [];
    const cardHooks = new Map();
    const hiddenSilvers = new Set();
    const caller = {};
    let components, lastFrame, disposed = false;
    let nativeDebut, releaseDebut, releaseReplay, projectedGeneral, localGold;
    const sameSeat = () => !ui.destroyed && (ui.Seat ?? ui.seat) === seat;
    const countryWar = () => isCountryWarSeat(context, seat);
    function current() {
      if (disposed || !enabled() || !sameSeat() || !game.isInGame?.() ||
          game.getScene?.() !== scene || game.getSelfSeatUI?.() !== ui) return false;
      const owner = ctx.native.account().id;
      return (seat.PlayerInfo ?? owner) === participant && isOwnTable(scene, ui, seat, owner, context);
    }

    function state() {
      const generals = [revealedGeneral(seat, 0), revealedGeneral(seat, 1)];
      const grades = generals.map(general => general?.Gradation);
      const raised = grades.map(grade => Number.isInteger(grade) && grade >= 0 && grade < FIFTH_GRADE);
      return { generals, grades, raised, grade: seat.Gradation };
    }

    function showSeatGrade(play, grade = state()) {
      return grade.raised.some(Boolean) && Number.isInteger(grade.grade) && grade.grade < FIFTH_GRADE
        ? withVisualValues([[seat, { Gradation: FIFTH_GRADE }]], play) : play();
    }

    function paint(frame) {
      if (!sameSeat() || typeof ui.General_GradationChanged !== 'function') return;
      const values = [[ui, { PlayDebutEffect() {} }]];
      if (frame?.raised.some(Boolean)) {
        for (const [i, general] of frame.generals.entries()) {
          if (frame.raised[i]) values.push([general, { Gradation: FIFTH_GRADE }]);
        }
      }
      const repaint = () => withVisualValues(values, () => ui.General_GradationChanged());
      if (frame) showSeatGrade(repaint, frame);
      else repaint();
    }

    function refreshFrame(force = false) {
      if (!current()) return;
      const frame = state();
      if (!frame.raised.some(Boolean)) {
        if (lastFrame) paint();
        lastFrame = null;
        return;
      }
      const key = [...frame.generals, ...frame.grades, frame.grade, seat.IsDead];
      if (force || !lastFrame?.every((value, i) => value === key[i])) paint(frame);
      lastFrame = key;
    }

    function upgradeGeneral(position) {
      const frame = state();
      if (countryWar()) return frame.raised[position] ? frame.generals[position] : null;
      return Number.isInteger(frame.grade) && frame.grade < FIFTH_GRADE
        ? frame.generals.find((_, i) => frame.raised[i]) ?? null : null;
    }

    function createGold(position, general) {
      if (typeof ui.playSingleEffect === 'function') {
        const effect = ui.playSingleEffect(GOLD_DEBUT, 0, true, true, false);
        if (effect) {
          effect.scale(1.2, 1.2);
          effect.playEffect();
        }
        return effect;
      }
      // If the seat exposes only its native rank callback, isolate its one-shot
      // marker for this draw. The game's next real entrance still sees its own history.
      const before = debutSprites(ui);
      const previous = ui.lastDebutGradation;
      try {
        ui.lastDebutGradation = 0;
        withVisualValues([[countryWar() ? general : seat, { Gradation: FIFTH_GRADE }]], () => nativeDebut.call(ui, position));
      } finally {
        ui.lastDebutGradation = previous;
      }
      for (const [effect, color] of debutSprites(ui)) if (color === 'jin' && !before.has(effect)) return effect;
    }

    function clearLocalDebut() {
      if (localGold && !localGold.destroyed) localGold.destroy?.();
      localGold = projectedGeneral = null;
      for (const silver of hiddenSilvers) if (!silver.destroyed) silver.visible = true;
      hiddenSilvers.clear();
    }

    function syncDebut(position, general = upgradeGeneral(position)) {
      if (projectedGeneral && (ui.lastDebutGradation >= FIFTH_GRADE ||
          (projectedGeneral !== seat.General && projectedGeneral !== seat.General2))) clearLocalDebut();
      if (!general || !nativeDebut || !ui.effectSprite || seat.IsLegalOperable !== true || ui.lastDebutGradation >= FIFTH_GRADE) return;
      if (!projectedGeneral) {
        localGold = createGold(position, general);
        if (!localGold) return;
        projectedGeneral = general;
      }
      // Let native silver finish on its own timer. Turning the switch off can
      // reveal a still-running animation without replaying one that already ended.
      for (const silver of hiddenSilvers) if (silver.destroyed) hiddenSilvers.delete(silver);
      for (const [effect, color] of debutSprites(ui)) {
        if (color === 'yin' && effect.visible) {
          hiddenSilvers.add(effect);
          effect.visible = false;
        }
      }
    }

    function patch(owner, key, handle) {
      if (typeof owner?.[key] !== 'function') return null;
      return scope.patch(owner, key, native => function (...args) {
        const play = (next = args) => Reflect.apply(native, this, next);
        return this === owner && current() ? handle(play, args) : play();
      });
    }

    function refreshHooks() {
      if (!releaseDebut && typeof ui.PlayDebutEffect === 'function') {
        nativeDebut = ui.PlayDebutEffect;
        releaseDebut = patch(ui, 'PlayDebutEffect', (play, [position = 0]) => {
          const result = play();
          syncDebut(position);
          return result;
        });
      }
      if (!releaseReplay) releaseReplay = patch(ui, 'RePlayDebutEffect', (play, [position = 0]) => {
        if (projectedGeneral && upgradeGeneral(position)) clearLocalDebut();
        return play();
      });
      const line = scene.directionLineContainer, stack = scene.stackCardContainer, hand = ui.cardContainer;
      if (!components || line !== components.line || stack !== components.stack) {
        for (const release of releases.splice(0)) release?.();
        releases.push(patch(line, 'Show', (play, [caster]) => (caster?.Seat ?? caster?.seat) === seat
          ? showSeatGrade(play) : play()));
        releases.push(patch(stack, 'AddCard', (play, args) => args[4] === seat ? showSeatGrade(play) : play()));
        releases.push(patch(ui, 'playGeneralSkillEffect', (play, args) => args[1] === false && args[2]?.Skill === args[0] &&
          state().raised.some(Boolean) ? play([args[0], true, ...args.slice(2)]) : play()));
        components = { line, stack };
      }
      const cards = new Set(HAND_LISTS.flatMap(key => Array.isArray(hand?.[key]) ? hand[key] : []));
      for (const [card, release] of cardHooks) {
        if (cards.has(card) && !card.destroyed) continue;
        release();
        cardHooks.delete(card);
      }
      for (const card of cards) {
        if (!card || card.destroyed || cardHooks.has(card)) continue;
        const release = patch(card, 'event', (play, [type, event]) => hand.seat === seat && ui.cardContainer === hand &&
          type === CARD_ROLL_OVER && event?.CardUi === card ? showSeatGrade(play) : play());
        if (release) cardHooks.set(card, release);
      }
    }

    const onGradeChanged = () => refreshFrame(true);
    if (typeof seat.on === 'function' && typeof seat.off === 'function') seat.on(GRADE_CHANGED, caller, onGradeChanged);
    const dispose = scope.add(() => {
      disposed = true;
      if (typeof seat.off === 'function') seat.off(GRADE_CHANGED, caller, onGradeChanged);
      releaseReplay?.();
      releaseDebut?.();
      for (const release of releases) release?.();
      for (const release of cardHooks.values()) release();
      clearLocalDebut();
      if (lastFrame) paint();
    });

    return { scene, ui, seat, participant, context, dispose,
      refresh() {
        if (!current()) return;
        refreshHooks();
        refreshFrame();
        // The first native grade or reveal event may precede the scene hook.
        const main = upgradeGeneral(0);
        if (!main && countryWar()) syncDebut(1);
        else syncDebut(0, main);
      },
    };
  }

  return {
    prepare, active: () => Boolean(binding),
    refresh: () => binding?.refresh(),
  };
}
