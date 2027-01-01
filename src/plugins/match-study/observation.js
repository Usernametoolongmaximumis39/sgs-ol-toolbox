import { observeChoices } from '../../shared/stats/observe.js';
import { boardTraining, extendedTraining } from '../../shared/stats/training.js';
import { field, seat } from '../../shared/stats/recorder-events.js';
import { hillContext } from '../../shared/stats/features.js';
import { itemKind } from '../../shared/stats/item-kinds.js';
import { isShanheBattle } from '../../shared/shanhe-scenes.js';
import { studyGame } from './board.js';
import { publicSeats } from './opening.js';
import { projectPacket } from './packets.js';

const end = 'MsgGameOver';
const reset = new Set(['ClientLoginRep', 'ClientEnterpageRep', 'ClientLeavetableRep',
  'MsgReconnectGame', 'MsgReconnectGameHand', 'CsClientReconnectinfoNtf']);
const virtual = 'MsgNtfUseCardType', effect = 'decodeRogueLikeItemEffectNtf';

// Extra notifications use the same one-shot projector and never cause a
// dispatch to the native event bus. A passive effect is NOT a player's play.
function extra(ctx, project, type, packet, owner) {
  if (!isShanheBattle(ctx.game.getScene())) return;
  const p = projectPacket(type, packet, true);
  if (!p) return;
  if (type === virtual) {
    if (!seat(p.CastSeatID) || !Number.isSafeInteger(p.SpellID) || p.SpellID < 1 ||
        p.SpellID > 2147483647 || p.useType !== 1) return;
    return project.PubGsCUseCard({ SeatID: p.CastSeatID, SpellID: p.SpellID, useType: p.useType });
  }
  if (p.error_id !== 0 || itemKind(p.ItemID) !== 1 ||
      ctx.game.getClass?.('GameContext')?.GetSeatByUserId?.(Number(owner))?.Index !== p.SeatID) return;
  const data = project.GsCUpdateRoleDataExNtf(p);
  if (!data?.view?.verified || !data.view.hill || data.view.me !== p.SeatID) return data;
  // Only refresh the already permitted own tactic snapshot. Do not pass
  // arbitrary effect parameters or label an item number as a spell ID.
  const own = hillContext(ctx, p.SeatID).filter(r => r[0] === 16 && r[2] === 1);
  if (own.some(r => r.slice(3).includes(p.ItemID))) data.rows.push(...own);
  return data;
}

// Scope all adapters to this single permit. Never change a host method,
// register a second recorder, or attach extra events for a result-only user.
export function observeStudy(ctx, permit, valid, add, inform, clock) {
  const latest = extendedTraining(permit);
  const board = boardTraining(permit);
  const owner = String(ctx.native.account()?.id || '');
  const active = () => !!owner && valid() && String(ctx.native.account()?.id) === owner;
  const game = studyGame(ctx.game);
  const recording = ctx.recording;
  function observe(project, consume, gap, options) {
    const training = Object.hasOwn(project, 'PubGsCUseCard');
    const watch = training && latest;
    const routes = {};
    let blocked = false;
    const clear = () => {
      if (watch) recording.interrupt();
      gap();
    };
    const reject = type => {
      if (type === 'ClientSitdownRep' || type === 'ClientTrainingRep') blocked = true;
      if (training && type === end) {
        // Even a rejected end must advance the common dispatch number.
        if (watch) recording.cancelSeat();
        return project[end]({ IsHide: true });
      }
      clear();
    };
    for (const [type, projectOne] of Object.entries(project)) {
      routes[type] = packet => {
        if (!active()) return clear();
        if (reset.has(type)) {
          if (!type.includes('Reconnect')) blocked = false;
          if (watch) {
            if (type.includes('Reconnect')) recording.interrupt();
            else recording.reset();
          }
          return projectOne(packet);
        }
        if (blocked && type !== 'ClientSitdownRep') return type === end ? reject(type) : null;
        let safe;
        try { safe = projectPacket(type, packet, latest, training && board); }
        catch { return reject(type); }
        if (!safe) {
          if ([end, 'MsgGamePlayCardNtf', 'ClientSitdownRep', 'ClientTrainingRep'].includes(type)) return reject(type);
          return;
        }
        if (type === 'ClientSitdownRep' && safe.Result === 1) blocked = false;
        if (type === end && !training && project.ClientGameRecordInfoRep) {
          // Preserve the existing local result deduplication path only.
          safe.GameId = field(packet, 'GameId') ?? field(packet, 'game_id') ?? field(packet, 'GameID');
        }
        const data = projectOne(safe);
        if (watch && data?.open && data.view?.verified) recording.opened();
        if (watch && (data?.reset || data?.open || type === end)) recording.cancelSeat();
        if (watch && type === 'GsCUpdateHpNtf' && !data?.masked && data?.view?.verified && data.view.hill)
          data.publicSeats = publicSeats(game, data.view);
        return data;
      };
    }
    if (watch) for (const type of [virtual, effect]) routes[type] = packet => {
      if (!active() || blocked) return;
      try { return extra(ctx, project, type, packet, owner); }
      catch { return reject(type); }
    };
    return ctx.native.observe(routes, consume, clear, options);
  }
  const runtime = { ...ctx, game, native: { account: ctx.native.account, manager: ctx.native.manager, observe },
    recording: { begin: () => recording.begin(active, clock) } };
  return observeChoices(runtime, permit, active, add, inform, clock);
}
