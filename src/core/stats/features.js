import { shanheManager } from '../../shared/shanhe-manager.js';
import { itemKind } from './item-kinds.js';
import { field, flag, frame, packetHidden, seat } from './recorder-events.js';

const id = (n) => Number.isInteger(n) && n > 0 && n <= 2147483647;
const known = (n) => (id(n) ? n : 0);
const ids = (v, max) => (Array.isArray(v) && v.length <= max && [...v].every(id) ? v : []);

// Only called on a verified personal opening in RogueLikeGameScene. Avoid
// serialising any manager object, run key, timestamp or account property.
export function hillContext(ctx, me) {
  const rows = [];
  try {
    const m = shanheManager(ctx.game);
    if (!m || !seat(me)) return rows;
    const data = m.AllDatas ?? m.allDatas;
    const season = data?.seasonData;
    const a = known(season?.seasonId),
      b = known(m.SeasonVo?.seasonId);
    if (a && b && a !== b) return rows;
    const d = known(season?.difficulty) || known(m.NowDiffType === 1 ? m.NowDesperateDiffId : m.NowDiffId);
    const difficulty = d <= 65535 ? d : 0;
    const fight = known(m.CurrenFightId);
    if (!(a || b || difficulty || fight)) return rows;
    rows.push([15, me, a || b, difficulty, fight]);
    const items = ids((m.UserGameData ?? data?.gameData)?.itemId, 128);
    const groups = [[], [], []];
    for (const n of items) {
      groups[itemKind(n) - 1].push(n);
    }
    try {
      groups[2].push(...ids(m.GetAllSkillInfo?.()?.userSkills, 128));
    } catch {
      /* Optional skill summary may not be ready. */
    }
    groups.forEach((values, i) => {
      const list = [...new Set(values)];
      for (let j = 0; j < list.length; j += 37) rows.push([16, me, i + 1, ...list.slice(j, j + 37)]);
    });
  } catch {
    /* Optional features must never invalidate a game. */
  }
  return rows;
}

// Project only our own first offer. Never enumerate the other seats in randomHt.
export function ownDraft(ctx, owner, type, p, selection) {
  try {
    const game = ctx.game;
    const view = frame(game, owner, true);
    if (
      !view ||
      view.hill ||
      ['IsHide', 'isHide', 'IsHidden', 'isSend', 'IsViewer', 'IsReplay', 'IsResume'].some((k) =>
        flag(field(p, k))
      ) ||
      ['IsVisible', 'IsShow'].some((k) => [false, 0, '0'].includes(field(p, k)))
    )
      return null;
    const me = game.getClass?.('GameContext')?.GetSeatByUserId?.(Number(owner))?.Index;
    const target = field(p, 'SeatID');
    if (!seat(me) || me !== selection?.me || (target != null && target !== me)) return null;
    let mode, list;
    if (type === 'MsgGameDealCharacterPaiwei') {
      if (selection.mode !== 26) return null;
      const own = field(p, 'randomHt')?.get?.(me);
      if (!own || packetHidden(own) || (own.SeatID != null && own.SeatID !== me)) return null;
      mode = 26;
      list = own.Datas;
    } else if (type === 'MsgGameDealCharacter' && target === me) {
      const kind = field(p, 'Type');
      if (kind !== 1 && kind !== 9) return null;
      mode = kind === 9 ? 26 : 35;
      if (mode !== selection.mode) return null;
      list = field(p, 'Datas');
    }
    const choices = ids(list, 38);
    return choices.length ? { mode, seat: me, rows: [[17, me, ...new Set(choices)]] } : null;
  } catch {
    return null;
  }
}
