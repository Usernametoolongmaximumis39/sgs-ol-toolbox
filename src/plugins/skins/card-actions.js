import { textNode } from './controls.js';
import { read } from './native-model.js';

const star = [14, 6, 16.5, 11, 22, 12, 18, 16, 19, 21, 14, 18.5, 9, 21, 10, 16, 6, 12, 11.5, 11];

function shortcut(laya, content, id, kind, activate) {
  const button = new laya.Sprite();
  button.name = 'sgs-skin-' + kind + '-' + id;
  button.size(28, 28);
  button.mouseEnabled = true;
  button.zOrder = 45;
  const label = textNode(laya, '', 0, 0, 28, 28, '#ffe1a0', 14);
  label.bold = true;
  button.addChild(label);
  content.addChild(button);
  let hover = false, state, last = '';
  const tip = textNode(laya, '', 0, 0, 136, 23, '#ffedbf', 12);
  tip.name = 'sgs-skin-shortcut-tip';
  tip.visible = false;
  tip.bgColor = '#291f13';
  tip.zOrder = 46;
  content.addChild(tip);
  function paint() {
    const hot = hover || laya.stage.focus === button;
    const { left, title, selected, text } = state;
    tip.pos(left + 8, button.y - 26);
    tip.visible = hot;
    tip.text = title;
    const key = [hot, selected, text].join();
    if (last === key) return;
    last = key;
    const g = button.graphics, ink = hot ? '#fff5cf' : '#ffde94';
    g.clear();
    g.drawCircle(14, 14, 12, hot ? '#70481e' : '#302113', hot ? '#fff4c6' : '#dcb366', hot ? 2 : 1);
    label.text = text || '';
    label.color = ink;
    if (text) return;
    if (kind === 'favorite') g.drawPoly(0, 0, star, selected ? ink : null, ink, 1.5);
    else {
      g.drawRect(7.5, 8.5, 13, 11, null, ink, 1.4);
      g.drawCircle(11, 12, 1.4, ink);
      g.drawPoly(0, 0, [8, 19, 12, 15, 14, 17, 18, 12, 20, 15, 20, 19], ink);
    }
  }
  function choose() { activate(kind); }
  button.on('click', button, event => { event?.stopPropagation?.(); choose(); });
  button.on('mouseover', button, () => { hover = true; paint(); });
  button.on('mouseout', button, () => { hover = false; paint(); });
  return { button, choose, paint, option: { id },
    update(x, y, next) {
      if (button.x !== x || button.y !== y) hover = false;
      button.pos(x, y);
      state = next;
      paint();
    },
    dispose() {
      if (laya.stage.focus === button) laya.stage.focus = null;
      if (!button.destroyed) button.destroy(true);
      if (!tip.destroyed) tip.destroy(true);
    } };
}

// The stock cards are flat draw containers. Keep the original list and its
// click handlers intact, and move their Laya hit areas along with the art.
export function createCardActions(ctx, local, laya, view, valid, refresh) {
  const content = view.pannelContent, account = ctx.native.account().id;
  const key = 'cardFavorites:' + account;
  const slots = new WeakMap(), rows = new Map();
  let pending, disposed = false;
  const enabled = () => !disposed && account && ctx.native.account().id === account && valid();
  const advanced = () => ctx.settings.get('advanced', true) === true;
  const favorites = () => {
    const saved = ctx.settings.get(key, []);
    return Array.isArray(saved) ? saved.filter(Number.isSafeInteger) : [];
  };
  function move(card, slot, actions) {
    if (card.x === slot.x && card.y === slot.y) return;
    const button = actions.get(card)?.button;
    if (button) button.pos(button.x + slot.x - card.x, button.y + slot.y - card.y);
    card.pos(slot.x, slot.y);
    if (view.selectTex) view.selectTex.visible = false;
  }
  function arrange(actions) {
    const order = view.itemList.slice();
    if (!order.every(card => typeof card.pos === 'function')) return;
    const positions = order.map(card => {
      if (!slots.has(card)) slots.set(card, { x: card.x, y: card.y });
      return slots.get(card);
    });
    const ids = enabled() && advanced() ? favorites() : [];
    const rank = new Map(ids.map((id, i) => [id, i]));
    order.sort((a, b) => (rank.get(Number(a.SkinID)) ?? ids.length) - (rank.get(Number(b.SkinID)) ?? ids.length));
    order.forEach((card, i) => move(card, positions[i], actions));
    return order;
  }
  function remove(card) {
    for (const action of rows.get(card).buttons.values()) action.dispose();
    rows.delete(card);
  }
  function update(actions, extras) {
    const order = arrange(actions);
    const active = order && enabled() && laya.Graphics;
    const models = new Map(view.list?.map(vo => [Number(vo?.skinID), vo]));
    const starred = new Set(favorites());
    const auto = ctx.settings.get('unlockDynamic', false) === true;
    const background = ctx.backgrounds;
    const extra = advanced();
    const showBackground = extra && (background?.canSelectNativeSkin?.() ?? background?.canSelectSkinImage?.()) && background.selectNativeSkin;
    const savedUrl = showBackground && background.current?.url;
    for (const [card, row] of rows) if (!active || !order.includes(card) || row.id !== Number(card.SkinID)) remove(card);
    if (!active) return;
    for (const card of order) {
      const id = Number(card.SkinID);
      const vo = card.skinData ?? models.get(id) ?? extras.get(id)?.vo;
      if (!vo || !(id > 0) || card.width < 110 || card.height < 130) continue;
      if (!rows.has(card)) rows.set(card, { id, buttons: new Map() });
      const row = rows.get(card);
      const state = card.CurDynamicState || 1;
      const url = showBackground && read(() => (vo.Is169 || vo.IsBanner) && vo.SkinBigUrl(state));
      const native = card.DynamicState === 1;
      const canMove = extra && (native || ((auto || local.ownsMotion(id)) && read(() => vo.SeatAnimateUrl)));
      const dynamic = canMove && local.cardMotion(id, native, auto);
      const selected = starred.has(id);
      const action = actions.get(card);
      const controls = {
        background: url && { title: savedUrl === url ? '已设为牌局背景' : '设为牌局背景', text: pending?.card === card ? '…' : savedUrl === url ? '✓' : '' },
        favorite: extra && { title: selected ? '取消收藏' : '收藏并置顶', selected },
        motion: canMove && { title: dynamic ? '切换为静态' : '切换为动态', text: dynamic ? '动' : '静' },
        forms: action?.forms && { title: '形态规则', text: '形' },
        voice: action?.voice && { title: '语音绑定', text: '音' },
      };
      const current = () => enabled() && view.itemList.includes(card) && Number(card.SkinID) === id && rows.get(card) === row;
      row.activate = async kind => {
        if (!current()) return;
        try {
          if (kind === 'favorite') {
            const ids = favorites().filter(value => value !== id);
            if (!selected) ids.unshift(id);
            ctx.settings.set(key, ids);
            if (!selected && view.pannel?.vScrollBar) view.pannel.vScrollBar.value = 0;
          } else if (kind === 'motion') {
            local.setCardMotion(id, !dynamic);
            ctx.notify?.(vo.skinname + '已设为' + (dynamic ? '静态' : '动态') + '，仅自己可见。');
          } else if (kind === 'forms' || kind === 'voice') {
            if (action === actions.get(card)) action[kind]();
            return;
          } else {
            if (pending?.card === card) return;
            const request = pending = { card };
            refresh();
            try {
              const applied = await background.selectNativeSkin(vo, state, () => pending === request && current());
              if (applied && current()) ctx.notify?.('已将' + vo.skinname + '设为牌局背景。');
            } finally { if (pending === request) pending = null; }
          }
        } catch (error) { if (current()) ctx.notify?.(error.message); }
        if (current()) refresh();
      };
      let bottom = card.height - (card.HasSkin === false && !card.composeBg ? 34 : 7);
      for (const node of [card.composeBg, card.timeBg, card.shareBgTex]) {
        if (node?.visible && node.y > 0) bottom = Math.min(bottom, node.y - 3);
      }
      const localButton = action?.button;
      if (localButton) bottom = Math.min(bottom, localButton.height - 4);
      // Five 28px targets fit the native 154px portrait without overlap.
      const compact = Object.values(controls).filter(Boolean).length === 5;
      let x = card.x + (compact ? 7 : 8);
      for (const [kind, control] of Object.entries(controls)) {
        if (!control) { row.buttons.get(kind)?.dispose(); row.buttons.delete(kind); continue; }
        if (!row.buttons.has(kind)) row.buttons.set(kind, shortcut(laya, content, id, kind, name => row.activate(name)));
        row.buttons.get(kind).update(x, card.y + bottom - 28, { ...control, left: card.x });
        x += compact ? 28 : 32;
      }
    }
  }
  return { update, screenshot(tx) {
    for (const card of view.itemList ?? []) {
      const slot = slots.get(card);
      if (!slot || card.destroyed) continue;
      tx.set(card, 'x', slot.x);
      tx.set(card, 'y', slot.y);
    }
  },
    items: () => [...rows.values()].flatMap(row => [...row.buttons.values()]).sort((a, b) => a.button.y - b.button.y || a.button.x - b.button.x),
    dispose(actions) {
      disposed = true;
      if (!content.destroyed && Array.isArray(view.itemList)) arrange(actions);
      for (const card of rows.keys()) remove(card);
    } };
}
