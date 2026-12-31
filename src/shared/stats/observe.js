import { createRecorder } from './recorder.js';
import { trains, boardTraining, extendedTraining } from './training.js';
import { watchHill } from './hill.js';
import { battleSource } from './battle.js';
import { panelInteraction, hash, resultsOnly } from './store.js';
import { ResourceScope } from '../../core/resources.js';

// One subscription per permit. The automation loop never calls a reporting method.
// Results are read from the ordinary game events, never inferred from a button press.
export function observeChoices(ctx, permit, valid, add, inform, clock) {
  const scope = new ResourceScope();
  const active = () => !scope.closed && valid();
  let hill, root, unlisten;
  const click = (event) => {
    if (!active() || ctx.document.hidden) return;
    const value = panelInteraction(event);
    if (value) void add('plugin', value, clock());
  };
  const probe = () => {
    if (!active()) return;
    if (permit.usage) {
      const next = ctx.document.querySelector('[data-sgs-toolbox="core"]')?.shadowRoot;
      if (next !== root) {
        unlisten?.();
        root = next;
        if (root) unlisten = scope.listen(root, 'click', click, true);
      }
    }
    hill?.probe();
  };
  try {
    // Bind before the mode observers: all synchronously project the same end-packet index.
    let recorder;
    if (trains(permit)) {
      recorder = createRecorder(
        ctx,
        active,
        (game, at) => {
          if (active()) void add('training', game, at);
        },
        clock,
        boardTraining(permit),
        extendedTraining(permit)
      );
      scope.add(() => recorder.dispose());
    }
    const marker = recorder ? () => recorder.mark() : undefined;
    if (permit.shanhe) {
      hill = watchHill(
        ctx,
        active,
        (event, at, end) => {
          if (!active()) return;
          void add('hill', event, at);
          if (end?.recordId) recorder?.settle(end.recordId, 1, end.seat, end.outcome, at, 2);
        },
        clock,
        marker
      );
      scope.add(() => hill.dispose());
    }
    if (permit.battle) {
      const seen = new Set();
      const source = battleSource(
        ctx,
        async (round) => {
          if (!active()) return;
          try {
            let rows = round.rows;
            if (resultsOnly(permit)) {
              if (![26, 35].includes(round.mode)) return;
              rows = rows.filter((r) => r[0] === round.selfSeat && r[3] === round.outcome);
              if (rows.length !== 1) return;
            }
            const ref = await hash(ctx.window, 'battle', round.number);
            if (!active() || seen.has(ref)) return;
            seen.add(ref);
            if (seen.size > 180) seen.delete(seen.values().next().value);
            await add('battle', { ref, mode: round.mode, rows }, round.at);
            if (active() && round.recordId)
              recorder?.settle(
                round.recordId,
                round.mode,
                round.selfSeat,
                round.outcome,
                round.at,
                rows[0][1],
                ref
              );
          } catch {
            if (active()) inform('无法计算对局标记，已跳过本局。');
          }
        },
        (message) => {
          if (active()) inform(message);
        },
        clock,
        marker
      );
      scope.add(source.clear);
      scope.add(
        ctx.native.observe(source.project, source.accept, () => {
          source.clear();
          if (active()) inform('事件中断，已跳过未完成的竞技对局。');
        })
      );
    }
    probe();
  } catch (error) {
    scope.dispose();
    throw error;
  }
  return { probe, dispose: () => scope.dispose() };
}
