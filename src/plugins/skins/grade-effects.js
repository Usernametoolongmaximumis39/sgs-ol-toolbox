import { read } from '../../shared/safe-read.js';
import { isShanheBattlePending } from '../../shared/shanhe-scenes.js';

const FIFTH_GRADE = 4; // The classic client stores grades from zero.
const GOLD_DEBUT = 'res/assets/animate/game/fight/jinlongkuang.sk';
const GRADE_CHANGED = 'GENERAL_GRADATION_CHANGED';
const CARD_ROLL_OVER = 'CARD_ROLL_OVER';
const HAND_LISTS = ['cardUis', 'additionalCardUis', 'virtualCardUis', 'virtualGeneralUis', 'pileCardUis'];

// Only the native drawing method receives this view. Game events, including
// events fired synchronously by the renderer, retain the real seat and rank.
function displayView(model, fields) {
  return Object.create(model, Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, { value }])));
}

// Frame methods write bgCover and other sprite references back to their UI.
// Keep these writes, but isolate the seat and one-shot entrance history.
function drawFrame(ui, seat, draw) {
  const view = new Proxy(ui, {
    get(target, key) {
      if (key === 'seat' || key === 'Seat') return seat;
      if (key === 'PlayDebutEffect') return () => {};
      return Reflect.get(target, key, target);
    },
    set(target, key, value) { return Reflect.set(target, key, value, target); },
  });
  return Reflect.apply(draw, view, []);
}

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
  ctx.ui?.onOriginalScreenshot?.(tx => binding?.screenshot(tx));

  function isOwnTable(scene, ui, seat, owner, context) {
    if (!scene || ui?.destroyed || seat?.IsSelf !== true || seat.destroyed || scene.IsViewer ||
        context?.IsViewer || context?.IsReplay || context?.IsViewerOrReplay?.() || context?.IsXianXiaShenFen || game.isReplay?.(scene)) return false;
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
    const frameEdits = new Map(), effects = new Map();
    const caller = {};
    let components, lastFrame, disposed = false, painting = false;
    let nativeDebut, releaseDebut, releaseReplay, projectedGeneral, localGold;
    const sameSeat = () => !ui.destroyed && (ui.Seat ?? ui.seat) === seat;
    const countryWar = () => isCountryWarSeat(context, seat);
    function current() {
      if (disposed || !enabled() || !sameSeat() || !game.isInGame?.() ||
          game.getScene?.() !== scene || isShanheBattlePending(scene) || game.getSelfSeatUI?.() !== ui) return false;
      const owner = ctx.native.account().id;
      return (seat.PlayerInfo ?? owner) === participant && isOwnTable(scene, ui, seat, owner, context);
    }

    function state() {
      const generals = [revealedGeneral(seat, 0), revealedGeneral(seat, 1)];
      const grades = generals.map(general => general?.Gradation);
      const raised = grades.map(grade => Number.isInteger(grade) && grade >= 0 && grade < FIFTH_GRADE);
      return { generals, grades, raised, grade: seat.Gradation };
    }

    function promoted(frame) {
      return !!frame?.raised.some(Boolean) && Number.isInteger(frame.grade) && frame.grade >= 0 && frame.grade < FIFTH_GRADE;
    }

    function frameSeat(frame) {
      if (!frame) return seat;
      const fields = { Gradation: promoted(frame) ? FIFTH_GRADE : frame.grade };
      frame.generals.forEach((general, i) => {
        if (frame.raised[i]) fields[i ? 'General2' : 'General'] = displayView(general, { Gradation: FIFTH_GRADE });
      });
      return displayView(seat, fields);
    }

    function paint(frame) {
      if (!sameSeat() || isShanheBattlePending(scene) || typeof ui.General_GradationChanged !== 'function') return false;
      painting = true;
      try {
        const parts = [ui.bg, ui.generalBg, ui.otherTopManager?.selfCover, ui.otherTopManager?.border, ui.bgCover];
        const before = parts.map((node, i) => {
          const key = i < 3 ? 'texture' : 'visible';
          const previous = frameEdits.get(node);
          const original = previous && node[key] === previous.applied ? previous.original : node?.[key];
          return { node, key, original };
        });
        drawFrame(ui, frameSeat(frame), ui.General_GradationChanged);
        frameEdits.clear();
        // The first promoted frame may create a cover that didn't exist yet.
        if (!parts[4] && ui.bgCover) before.push({ node: ui.bgCover, key: 'visible', original: false });
        if (frame) for (const { node, key, original } of before) {
          if (node && original !== undefined && node[key] !== original) frameEdits.set(node, { key, original, applied: node[key] });
        }
        return true;
      } catch {
        // This is an extra local draw inside a native event. Retry on the next
        // refresh without interrupting the remaining seat listeners.
        return false;
      } finally { painting = false; }
    }

    function trackEffects(host, draw) {
      const count = host?.numChildren;
      const result = draw();
      if (Number.isInteger(count) && host.getChildAt) for (let i = count; i < host.numChildren; i++) {
        const effect = host.getChildAt(i);
        if (effect) effects.set(effect, host);
      }
      return result;
    }

    function screenshot(tx) {
      if (!sameSeat() || game.getScene?.() !== scene) return;
      for (const [node, { key, original, applied }] of frameEdits) {
        if (node.destroyed || node[key] !== applied) continue;
        if (key === 'texture' && (original?.destroyed || original?.bitmap?.destroyed)) {
          throw new Error('原版将阶边框未就绪，请关闭本地将阶特效后再截图。');
        }
        tx.set(node, key, original);
      }
      tx.hide(localGold);
      for (const silver of hiddenSilvers) tx.set(silver, 'visible', true);
      for (const hook of cardHooks.values()) tx.hide(hook.localHover());
      for (const [effect, host] of effects) if (effect.parent === host) tx.hide(effect);
    }

    function refreshFrame(force = false) {
      if (painting || !current()) return;
      const frame = state();
      if (!frame.raised.some(Boolean)) {
        if (lastFrame) paint();
        lastFrame = null;
        return;
      }
      const key = [...frame.generals, ...frame.grades, frame.grade, seat.IsDead];
      if (force || !lastFrame?.every((value, i) => value === key[i])) lastFrame = paint(frame) ? key : null;
    }

    function upgradeGeneral(position) {
      const frame = state();
      if (countryWar()) return frame.raised[position] ? frame.generals[position] : null;
      return Number.isInteger(frame.grade) && frame.grade < FIFTH_GRADE
        ? frame.generals.find((_, i) => frame.raised[i]) ?? null : null;
    }

    function createGold(position) {
      if (typeof ui.playSingleEffect === 'function') {
        const effect = ui.playSingleEffect(GOLD_DEBUT, 0, true, true, false);
        if (!effect) return;
        try {
          effect.scale(1.2, 1.2);
          effect.playEffect();
          return effect;
        } catch {
          effect.destroy?.();
        }
        return;
      }
      // If the seat exposes only its native rank callback, isolate its one-shot
      // marker for this draw. The game's next real entrance still sees its own history.
      const before = debutSprites(ui);
      const view = Object.create(ui, {
        seat: { value: frameSeat(state()) }, lastDebutGradation: { value: 0, writable: true },
      });
      nativeDebut.call(view, position);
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
          ![upgradeGeneral(0), countryWar() && upgradeGeneral(1)].includes(projectedGeneral))) clearLocalDebut();
      if (!general || !nativeDebut || !ui.effectSprite || seat.IsLegalOperable !== true || ui.lastDebutGradation >= FIFTH_GRADE) return;
      if (!projectedGeneral) {
        localGold = createGold(position);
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
        return this === owner && read(current) ? handle(play, args) : play();
      });
    }

    // AddCard also describes cards and evaluates judgments. Intercept only the
    // borrowed discard sprite's animation for this call; pool reuse is native.
    function drawStack(stack, play, args) {
      if (args[4] !== seat || typeof stack.getNewCardUi !== 'function' || !promoted(read(state))) return play();
      const undo = [];
      try {
        const factory = read(() => scope.patch(stack, 'getNewCardUi', original => function (...params) {
          const card = Reflect.apply(original, this, params);
          if (this === stack && typeof card?.PlaySkillEffect === 'function') {
            const release = read(() => scope.patch(card, 'PlaySkillEffect', native => function (skill, caster, ...rest) {
              if (this !== card || caster !== seat || !read(current) || !promoted(read(state))) return Reflect.apply(native, this, arguments);
              return trackEffects(card, () => native.call(this, skill, displayView(seat, { Gradation: FIFTH_GRADE }), ...rest));
            }));
            if (release) undo.push(release);
          }
          return card;
        }));
        if (factory) undo.push(factory);
        return play();
      } finally { for (const release of undo.reverse()) release(); }
    }

    function refreshHooks() {
      if (!releaseDebut && typeof ui.PlayDebutEffect === 'function') {
        nativeDebut = ui.PlayDebutEffect;
        releaseDebut = patch(ui, 'PlayDebutEffect', (play, [position = 0]) => {
          const result = play();
          read(() => syncDebut(position));
          return result;
        });
      }
      if (!releaseReplay) releaseReplay = patch(ui, 'RePlayDebutEffect', (play, [position = 0]) => {
        if (projectedGeneral && read(() => upgradeGeneral(position))) read(clearLocalDebut);
        return play();
      });
      const line = scene.directionLineContainer, stack = scene.stackCardContainer, hand = ui.cardContainer;
      if (!components || line !== components.line || stack !== components.stack) {
        for (const release of releases.splice(0)) release?.();
        releases.push(patch(line, 'Show', (play, [caster, ...rest]) => (caster?.Seat ?? caster?.seat) === seat && promoted(read(state))
          ? trackEffects(line, () => play([displayView(caster, { Seat: displayView(seat, { Gradation: FIFTH_GRADE }) }), ...rest])) : play()));
        releases.push(patch(stack, 'AddCard', (play, args) => drawStack(stack, play, args)));
        releases.push(patch(ui, 'playGeneralSkillEffect', (play, args) => args[1] === false && args[2]?.Skill === args[0] &&
          promoted(read(state)) ? trackEffects(ui.effectSprite, () => play([args[0], true, ...args.slice(2)])) : play()));
        components = { line, stack };
      }
      const cards = new Set(HAND_LISTS.flatMap(key => Array.isArray(hand?.[key]) ? hand[key] : []));
      for (const [card, { owner, release }] of cardHooks) {
        if (owner === hand && cards.has(card) && !card.destroyed) continue;
        release();
        cardHooks.delete(card);
      }
      for (const card of cards) {
        if (!card || card.destroyed || cardHooks.has(card)) continue;
        if (typeof card.on !== 'function' || typeof card.off !== 'function') continue;
        // Let the native listener finish rollover and layout at the real grade.
        let active = true, ticket = 0, ownedEffect;
        const playHover = (model, request) => read(() => {
          if (!active || request !== ticket || card.destroyed || card.Card !== model || !current() || hand.seat !== seat || ui.cardContainer !== hand ||
              !hand.areChoosingCard || hand.dragIng || !card.Activated || !card.RollOvered ||
              !HAND_LISTS.some(key => hand[key]?.includes(card))) return;
          if (!promoted(state())) return;
          const before = card.overEffect;
          try { card.PlayOverEffect?.(); }
          catch {
            const failed = card.overEffect;
            if (failed && (failed !== before || failed === ownedEffect)) {
              card.overEffect = null;
              ownedEffect = null;
              read(() => failed.destroy());
            }
          } finally {
            // Flat cards mount this sprite directly on the shared hand renderer.
            const effect = card.overEffect;
            if (effect && !effect.destroyed) effect.mouseEnabled = effect.mouseChildren = false;
            if (effect && effect !== before) ownedEffect = effect;
          }
        });
        const hover = event => read(() => {
          if (event?.CardUi !== card) return;
          const model = card.Card;
          // After a pool reuse our listener may precede the newly added native
          // listener. Observe its completed rollover for this same model.
          const request = ++ticket;
          queueMicrotask(() => playHover(model, request));
        });
        card.on(CARD_ROLL_OVER, caller, hover);
        cardHooks.set(card, { owner: hand, localHover: () => card.overEffect === ownedEffect ? ownedEffect : null, release() {
          active = false;
          card.off(CARD_ROLL_OVER, caller, hover);
          if (ownedEffect && card.overEffect === ownedEffect && !ownedEffect.destroyed) {
            card.overEffect = null;
            read(() => ownedEffect.destroy());
          }
        } });
      }
    }

    const onGradeChanged = () => read(() => refreshFrame(true));
    if (typeof seat.on === 'function' && typeof seat.off === 'function') seat.on(GRADE_CHANGED, caller, onGradeChanged);
    const dispose = scope.add(() => {
      disposed = true;
      if (typeof seat.off === 'function') seat.off(GRADE_CHANGED, caller, onGradeChanged);
      releaseReplay?.();
      releaseDebut?.();
      for (const release of releases) release?.();
      for (const { release } of cardHooks.values()) release();
      clearLocalDebut();
      if (lastFrame && game.getScene?.() === scene && game.getSelfSeatUI?.() === ui) paint();
    });

    return { scene, ui, seat, participant, context, dispose, screenshot,
      refresh() {
        if (!current()) return;
        for (const [effect, host] of effects) if (effect.destroyed || effect.parent !== host) effects.delete(effect);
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
    refresh: () => read(() => binding?.refresh()),
  };
}
