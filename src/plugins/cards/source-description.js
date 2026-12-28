import { sourceSkillNames } from '../../shared/skill-label.js';
export { sourceSkillNames };
import { seatLabel, ZONE_NAMES } from './model.js';
import { read } from '../../shared/safe-read.js';
import { nativeSeat, nativeSeatId } from '../../core/seat.js';
import { handSource } from './source-memory.js';

const singleLine = text => typeof text === 'string' ? text.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').trim() : '';
const cleanName = value => singleLine(value).replace(/<[^>]*>/g, '').trim().slice(0, 36);

// Older records mix persistent card notes (展示, 炁, 捷悟…) with cumulative
// movement history. Only the latter is superseded by the current acquisition.
const movementTags = new Set(['摸牌', '弃牌获得', ...Object.values(ZONE_NAMES)]);
export function cardNotes(record) {
  if (!Array.isArray(record?.tags)) return '';
  return record.tags.filter(tag => typeof tag === 'string' && !movementTags.has(tag) &&
    !tag.startsWith('来自')).join(' / ');
}

// Resolve only public generals on the actual source seat, never a nickname or view index.
function publicGeneral(game, id) {
  return read(() => {
    const ui = game.getSeatUIs?.()?.find(item => !item.destroyed && nativeSeatId(item) === id);
    const seat = nativeSeat(ui);
    if (!seat || seat.destroyed || seat.IsFull === false || seat.IsHideGeneral || seat.GeneralHidden) return '';
    for (const slot of [0, 1]) {
      const general = slot ? seat.General2 ?? seat.SecondGeneral : seat.General;
      const avatar = slot ? ui.seatAvatarFu ?? ui.fuSeatUI?.seatAvatar : ui.seatAvatar ?? ui.SeatAvatar;
      if (!general || general.IsHide || general.IsShow === false || general.IsShibing ||
          avatar?.destroyed || avatar?.IsHide || avatar?.visible === false ||
          avatar?.generalCard && avatar.generalCard !== general || !slot && seat.IsGeneralShow === false) continue;
      const shown = typeof seat.IsFaceUp === 'function' ? seat.IsFaceUp(slot) === true :
        general.IsShow === true || general.IsVisible === true || !slot && seat.IsGeneralShow === true ||
        avatar?.generalCard === general;
      if (!shown) continue;
      const name = cleanName(general.CardName || general.Name || general.GeneralName || general.generalName);
      if (name && !/^(未知|暗将|未亮将|士兵|[？?]+)$/.test(name)) return name;
    }
    return '';
  }) || '';
}

function player(state, id, general = '') {
  if (id === state.selfSeatId) return '你';
  const seat = state.seats[id];
  const position = seat?.position;
  const name = general || singleLine(seat?.name);
  return position && name ? position + '号位 ' + name : name || singleLine(seatLabel(state, id));
}

export function createSourceReader(ctx, shortNames = {}) {
  const skillName = sourceSkillNames(ctx.game);
  return (state, id, possible = false) => {
    if (possible || state.selfSeatId == null || !state.origins?.[id] || !ctx.settings.get('labels', true)) return null;
    const entry = handSource(state, id);
    if (!entry || entry.holder !== state.selfSeatId && !ctx.settings.get('reveals', true)) return null;
    const { from, giver, skill, actor, move } = entry;
    const effect = skillName(skill);
    const area = ({ 1: '牌堆', 2: '弃牌堆', 5: '手牌', 6: '装备区', 7: '判定区' })[from];
    const general = from === 5 && giver != null && giver !== entry.holder ? publicGeneral(ctx.game, giver) : '';
    const owner = giver != null && player(state, giver, general);
    const position = state.seats[giver]?.position;
    const origin = area && (owner ? owner + '的' + area : area);
    const action = move === 11 ? '交换' : move === 27 ? '给牌' : move === 8 ? '取牌' : '';
    const transfer = owner && from === 5 && giver !== entry.holder;
    if (!effect && !transfer && ![2, 6, 7].includes(from)) return null;

    const fallback = transfer ? '来自' + owner : area;
    const text = typeof shortNames[effect] === 'string' ? shortNames[effect] : effect || fallback;
    const who = position ? position + '号位' : singleLine(state.seats[giver]?.name) || action || '转手';
    if (effect === '五谷丰登' || effect === '火攻') {
      const reason = effect === '五谷丰登' ? '五谷' : effect;
      return { text: reason, brief: reason, compact: '', detail: '工具箱来源 · ' + effect };
    }
    const label = general || (transfer && position && effect ? position + text : text);
    const brief = general || (effect ? label : transfer ? who : area);
    const compact = transfer && position ? position + '位' : effect ? '' : transfer ? action : area?.slice(0, 2);
    const cause = effect && actor != null && actor !== entry.holder ? player(state, actor, actor === giver ? general : '') + '的「' + effect + '」' : effect || action;
    const physical = owner && giver === actor && effect && actor !== entry.holder ? '其' + area : origin;
    const detail = transfer && move === 27 && entry.holder === state.selfSeatId && (!effect || actor === giver)
      ? owner + (effect ? '通过「' + effect + '」' : '') + '交给你'
      : [cause, physical && '来自' + physical].filter(Boolean).join(' · ');
    return { text: label, brief, compact, ...(general && { general: true }), detail: '工具箱来源 · ' + detail };
  };
}
