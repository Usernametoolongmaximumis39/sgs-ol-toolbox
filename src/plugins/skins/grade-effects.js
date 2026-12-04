import { withVisualValues } from './local-presentation.js';

const FIFTH_GRADE = 4; // The classic client stores grades from zero.
const GRADE_CHANGED = 'GENERAL_GRADATION_CHANGED';
const CARD_ROLL_OVER = 'CARD_ROLL_OVER';
const HAND_LISTS = ['cardUis', 'additionalCardUis', 'virtualCardUis', 'virtualGeneralUis', 'pileCardUis'];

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

  function prepare(scene, ui, owner) {
    const context = enabled() && game.getClass?.('GameContext');
    const seat = ui?.Seat ?? ui?.seat;
    const active = Boolean(context && owner && seat?.IsSelf === true && !ui.destroyed &&
      !context.IsViewer && !context.IsViewerOrReplay?.() && !context.IsXianXiaShenFen && !game.isReplay?.(scene));
    if (binding && (!active || binding.scene !== scene || binding.ui !== ui || binding.seat !== seat || binding.owner !== owner)) {
      binding.dispose();
      binding = null;
    }
    if (active && !binding) binding = bind(scene, ui, seat, owner, context);
  }

  function bind(scene, ui, seat, owner, context) {
    const releases = [];
    const cardHooks = new Map();
    const projectedDebuts = new Set();
    const caller = {};
    let components, lastFrame, attemptedDebut, originalDebut, disposed = false;
    const sameSeat = () => !ui.destroyed && (ui.Seat ?? ui.seat) === seat;
    const current = () => !disposed && enabled() && sameSeat() && seat.IsSelf === true &&
      !context.IsViewer && !context.IsViewerOrReplay?.() && !context.IsXianXiaShenFen &&
      game.isInGame?.() && game.getScene?.() === scene && game.getSelfSeatUI?.() === ui && !game.isReplay?.(scene) &&
      ctx.native.account().id === owner;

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

    function canUpgradeDebut(position) {
      if (!current()) return false;
      const frame = state();
      return context.IsCountryWar ? frame.raised[position] === true
        : frame.raised.some(Boolean) && Number.isInteger(frame.grade) && frame.grade < FIFTH_GRADE;
    }

    function playDebut(position, play) {
      const before = debutSprites(ui);
      const previous = ui.lastDebutGradation;
      const silverPlayed = previous === FIFTH_GRADE - 1;
      // Classic keeps the played grade after the silver sprite is destroyed.
      // Allow the native gold entrance even when the switch is enabled mid-game.
      const resetDebut = silverPlayed && !context.IsCountryWar;
      if (resetDebut) ui.lastDebutGradation = 0;
      try {
        if (context.IsCountryWar) {
          return withVisualValues([[revealedGeneral(seat, position), { Gradation: FIFTH_GRADE }]], play);
        }
        return withVisualValues([[seat, { Gradation: FIFTH_GRADE }]], play);
      } finally {
        let played = false;
        for (const [effect, color] of debutSprites(ui)) {
          if (color !== 'jin' || before.has(effect)) continue;
          played = true;
          projectedDebuts.add(effect);
        }
        if (played) {
          if (originalDebut?.main !== seat.General || originalDebut?.deputy !== seat.General2) {
            originalDebut = { grade: previous, main: seat.General, deputy: seat.General2 };
          }
          if (silverPlayed) for (const [effect, color] of before) if (color === 'yin') effect.destroy?.();
        } else if (resetDebut && ui.lastDebutGradation === 0) ui.lastDebutGradation = previous;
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
      for (const release of releases) release?.();
      for (const release of cardHooks.values()) release();
      for (const effect of projectedDebuts) if (!effect.destroyed && effect.parent === ui.effectSprite) effect.destroy?.();
      if (sameSeat() && originalDebut && originalDebut.main === seat.General && originalDebut.deputy === seat.General2 &&
          ui.lastDebutGradation === FIFTH_GRADE && seat.Gradation < FIFTH_GRADE) {
        ui.lastDebutGradation = originalDebut.grade;
      }
      if (lastFrame) paint();
    });

    return { scene, ui, seat, owner, dispose, canUpgradeDebut, playDebut,
      ownsDebut: effect => projectedDebuts.has(effect),
      refresh() {
        if (!current()) return;
        refreshHooks();
        refreshFrame();
        for (const effect of projectedDebuts) if (effect.destroyed || effect.parent !== ui.effectSprite) projectedDebuts.delete(effect);
        // The first native grade or reveal event may precede the scene hook.
        if (typeof ui.PlayDebutEffect !== 'function' || seat.IsLegalOperable !== true || ui.lastDebutGradation >= FIFTH_GRADE ||
            (!context.IsCountryWar && context.IsReconnectLastGame)) return;
        const position = context.IsCountryWar && !canUpgradeDebut(0) ? 1 : 0;
        const general = revealedGeneral(seat, position);
        if (attemptedDebut !== general && canUpgradeDebut(position)) {
          attemptedDebut = general;
          ui.PlayDebutEffect(position);
        }
      },
    };
  }

  return {
    prepare, active: () => Boolean(binding),
    forUI: ui => binding?.ui === ui ? binding : null,
    refresh: () => binding?.refresh(),
  };
}
