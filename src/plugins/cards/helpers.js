import { shuffle, moveSize } from '../../shared/table-journal.js';
import { integer, usedId, flagged } from '../../shared/battle-observations.js';
import { CARD_SUITS } from '../../shared/card-miniatures.js';

export function shiftNotes(notes, d) {
  const from = integer(d.FromZone), to = integer(d.ToZone);
  if (shuffle(d) || from === null || to === null) return [[], []];
  if (from !== 1 && to !== 1) return notes;
  const amount = moveSize(d);
  const position = integer(from === 1 ? d.FromPosition : d.ToPosition);
  if (from === to || !amount || ![0, 65280].includes(position)) return [[], []];
  const side = position === 0 ? 1 : 0;
  const next = notes.slice();
  next[side] = from === 1 ? notes[side].slice(amount)
    : Array(Math.min(amount, 16)).fill('').concat(notes[side]).slice(0, 16);
  return next;
}

export function cardHelpers(ctx, overlay, el, meta) {
  const { scope, window, settings } = ctx;
  const enabled = key => settings.get(key, false) === true;
  let notes = [[], []], used = [], total = 0, held = false;
  const peek = el('div', 'sgs-card-glance');
  peek.style.cssText = 'position:fixed;left:50%;top:12%;transform:translateX(-50%);width:min(440px,90vw);box-sizing:border-box;background:#131923;color:white;padding:12px;border-radius:10px;pointer-events:none;line-height:1.6;overflow-wrap:anywhere';
  overlay.append(peek);
  function hide() { held = false; peek.hidden = true; }
  hide();
  const face = id => {
    if (!id) return '未知';
    const item = meta(id);
    return (CARD_SUITS[item?.suit] || '·') + (item?.name || '未知');
  };
  function show(s) {
    const grid = el('div');
    grid.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:10px';
    const discards = s.discardTurn || [];
    grid.append(el('div', '', '使用 '+total+' 次 · '+used.slice(-6).map(face).join(' ')),
      el('div', '', '入弃 '+discards.length+' 张 · '+discards.slice(-6).map(face).join(' ')));
    peek.replaceChildren(grid, el('small', '', '本回合各列最近六项。同一张牌可能同时计入使用与入弃，请勿把两栏相加。'));
    peek.hidden = false;
  }
  const capture = e => {
    if (e.key !== 'F8') return;
    const target = e.composedPath?.()[0] ?? e.target;
    if (!held && (e.type !== 'keydown' || e.repeat || e.defaultPrevented || e.isComposing ||
        e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || target?.isContentEditable ||
        /^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName) || !enabled('peek') || !ctx.getState().active)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.type === 'keyup') hide();
    else if (!held) { held = true; show(ctx.getState()); }
  };
  for (const type of ['keydown','keyup']) scope.listen(window, type, capture, true);
  scope.listen(window, 'blur', hide);
  scope.listen(ctx.document, 'visibilitychange', hide);
  function observe(s, event) {
    if (!event || flagged(event.payload?.isSend)) return;
    const { type, payload: d = {} } = event;
    if (!s.active || flagged(d.IsResume) || ['MsgGamePlayCardNtf','ClientLoginRep','ClientLeavetableRep',
        'MsgGameOver','toolbox:gap','MsgReconnectGame','MsgReconnectGameHand'].includes(type)) {
      notes = [[], []]; used = []; total = 0; hide(); return;
    }
    if (type === 'MsgGameTurnNtf' || (type === 'GsCGamephaseNtf' && integer(d.Round) === 0)) {
      used = []; total = 0;
    }
    if (type === 'PubGsCUseCard' && integer(d.useType ?? 1) === 1) {
      used = used.slice(-11).concat(usedId(d));
      total++;
    }
    if (type === 'decodeGameDealPileTopCardList') notes = [[], []];
    if (type === 'PubGsCMoveCard' && (notes[0].length || notes[1].length)) notes = shiftNotes(notes, d);
    if (held) show(s);
  }
  function panel(root, box) {
    const trail = el('div'), memo = el('div');
    const controls = ['牌堆顶','牌堆底'].map((name,i) => {
      const label = el('label', '', name+'备忘（下一张在左）');
      const input = el('input');
      input.maxLength = 160;
      input.style.width = '100%';
      input.placeholder = '空格分隔，最多 16 项，用 · 占位';
      input.oninput = () => {
        notes[i] = input.value.trim().split(/\s+/).filter(Boolean).slice(0,16).map(v => v === '·' ? '' : v);
      };
      label.append(input);
      memo.append(label);
      return input;
    });
    memo.append(el('small', '', '仅本局手填。洗牌或顶底不明即清空。'));
    box.append(memo);
    root.firstElementChild.nextElementSibling.after(trail);
    trail.className = 'sgs-card-trail';
    return s => {
      root.classList.toggle('sgs-card-large', enabled('large'));
      if (!enabled('peek')) hide();
      memo.hidden = !enabled('notes');
      if (memo.hidden) notes = [[], []];
      trail.hidden = !enabled('trail');
      if (!trail.hidden) trail.textContent = '本回合花色 · '+(used.map(id => (id && CARD_SUITS[meta(id)?.suit]) || '？').join(' ') || '暂无');
      controls.forEach((input,i) => {
        input.disabled = !s.active;
        const value = notes[i].map(v => v || '·').join(' ');
        if (input.value.trim().replace(/\s+/g,' ') !== value) input.value = value;
      });
    };
  }
  return { observe, panel };
}
