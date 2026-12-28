import { incompleteOrder, orderBusy, pendingOrder } from './skill-order.js';
import { multiChoicePlan } from './benxi.js';
import { blockedByRain, duelChoice, duelContext, encounter, focusCost, pickCard } from './strategy.js';
import { targetContexts } from '../native-selection.js';
import { read } from '../safe-read.js';
import { beginLongdan, continueLongdan, dying, isSkillOrder, promptText, requestKind, triggerPlan } from './skills.js';
import { stop } from './choices.js';
import { payment } from './payment.js';

// Only use the current selection UI. Never assign Card.Selected or send a packet.
const list = x => Array.isArray(x) ? x : [];
const seatOf = ui => ui?.seat ?? ui?.Seat;
const index = seat => Number(seat?.Index ?? seat?.index);
const skill = card => Number(card?.FirstSkillId ?? card?.FirstSkill?.ID);
const slash = id => [1, 11111, 11112, 11114].includes(id);
const removal = id => id === 4 || id === 5;
// JudgeCardCount, including Indulgence and Supply Shortage, never counts as
// recoverable material. Unknown seat values do not establish a useful target.
function publicCount(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return 0;
  const n=Number(value);
  return Number.isSafeInteger(n) && n>0 ? n : 0;
}
function zones(seat) {
  const hand=publicCount(read(()=>seat.HandCardCount));
  const equip=publicCount(read(()=>seat.EquipCardCount) ?? read(()=>seat.EquipCards?.length));
  return [hand,equip];
}
const canRemove = seat => zones(seat).some(n=>n>0);
const targeted = id => slash(id) || [4, 5, 8, 15, 84].includes(id);
const chosen = ui => !!(ui?.Selected || ui?.selected || ui?.Card?.Selected || seatOf(ui)?.Selected);
function shown(node) {
  if (!node) return false;
  for (let i = 0; node && i < 32; node = node.parent, i++) {
    if (node.destroyed || node.visible === false || node.Visible === false || node.alpha === 0 || node.renderVisible === false) return false;
  }
  return true;
}
const active = ui => shown(ui) && !ui.disabled && !chosen(ui) && (ui.Activated ?? ui.activated) === true;
const enabled = b => shown(b) && !b.disabled && b.enabled!==false && b._enabled!==false &&
  (b.enabled ?? b._enabled) === true;
const text = x => String(x ?? '').replace(/<[^>]*>|\s/g, '');
const nameOf = c => c?.CardName || c?.Name || '牌 #' + skill(c);
const buttonBar = ui => ui.getButtonBar?.() ?? ui.Pt ?? ui.buttonBar;
const own = (a, b) => a === b || b?.IsSelf || index(a) === index(b);
function enemy(self, other, roster) {
  if (!other || own(self, other) || other.IsDead || other.IsFull === false) return false;
  const a = Number(self.Figure), b = Number(other.Figure);
  if ([1, 2, 3, 4].includes(a) && [1, 2, 3, 4].includes(b)) {
    const same = read(() => self.IsSameFigure(a, b));
    if (typeof same === 'boolean') return !same;
    return a === 3 ? b !== 3 : b === 3;
  }
  // On a confirmed solo encounter, the only other occupied seat is the opponent.
  return roster.length === 2 && roster.some(ui => own(self, seatOf(ui)));
}
function priority(card, self, allHostile) {
  const id = skill(card);
  if (id === 3 && self.Hp < self.MaxHp) return 100;
  if (id === 7) return 95; // 无中生有
  if (id === 4 || id === 5) return 90;
  if (card.IsEquipCard || [3,4,5,6,7].includes(Number(card.Type ?? card.FirstSkill?.Type))) return 80;
  if (id === 15 || id === 84) return 75;
  if ((id === 9 || id === 10) && allHostile) return 70;
  if (slash(id)) return 65;
  if (id === 8) return 55;
  if (id === 85) return 30; // Only recast Iron Chain.
  return 0;
}
const keep = c => ({ 3: 100, 2: 90, 13: 80, 82: 75, 7: 70 })[skill(c)] || (slash(skill(c)) ? 50 : 10);
function token(s, x) {
  if (!x || typeof x !== 'object') return 0;
  if (!s.ids.has(x)) s.ids.set(x, s.nextId++);
  return s.ids.get(x);
}
function faceClick(hand, ui) {
  if (typeof hand.CardUI_Click === 'function') hand.CardUI_Click({ CardUi: ui, Card: ui.Card });
  else ui.CardUI_Click(null);
}
function press(bar, b) {
  if (typeof bar.Button_Click === 'function') bar.Button_Click(b);
  else if (typeof b.onClick === 'function') b.onClick();
  else b.onMouse({ type: 'click' });
}

export function describePrompt(ui) {
  if (!ui) return '';
  const menu=ui.spellSelector;
  if (shown(menu) && isSkillOrder(menu,ui)) {
    const buttons=list(menu.btnList);
    const required=buttons.filter(b=>{
      const msg=(b.Data??b.data)?.callBackParams?.[0];
      const mark=(msg?.FirstTriggerParam??msg?.TriggerSpellData?.[0])?.Mark;
      return Number.isInteger(mark) && (mark&2);
    });
    return '技能顺序 · 可用 '+buttons.filter(enabled).length+'/'+buttons.length+
      ' · 标为必选 '+required.length+' · 回调项 '+list(ui.lastTriggerSpellMultiBtnList).length;
  }
  const hand = ui.cardContainer, ctx = hand?.SelectContext ?? hand?.selectCardContext;
  const bar = buttonBar(ui);
  const actions = shown(bar) ? list(bar.btns).filter(enabled).map(b => b.name).join('/') : '';
  return [ctx?.Purpose, ctx?.CardSelector && '已选 ' + ctx.CardSelector.SelectedCount,
    '可用 ' + list(hand?.cardUis).filter(active).length, actions].filter(Boolean).join(' ');
}

export function combatPlan(scene, ui, self, s, window, base, manager, game) {
  const hand = ui.cardContainer, ctx = hand?.SelectContext ?? hand?.selectCardContext;
  const selector = ctx?.CardSelector, bar = buttonBar(ui), spell = ui.spellSelector;
  const buttons = shown(bar) ? list(bar.btns).filter(enabled) : [];
  const button = name => buttons.find(b => b.name === name);
  const ok = button('btnOK'), cancel = button('btnCancel'), end = button('btnDiscard');
  const { targets, mismatch } = targetContexts(scene, ui);
  const selectedIds = list(targets?.SelectedTargetSeatIDs ?? ui.SelectedTargetSeatIDs);
  const cards = list(hand?.cardUis).filter(c => c?.Card && !c.destroyed && !c.Card.Equipped && !c.Card.IsVirtualCard);
  const usable = cards.filter(c => active(c) && c.CanBeSelected !== false &&
    (typeof hand.CardUI_Click === 'function' || typeof c.CardUI_Click === 'function'));
  const picked = cards.filter(chosen);
  const card = selector?.FirstSelectedCard ?? picked[0]?.Card;
  const count = Number(selector?.SelectedCount ?? picked.length);
  const seats = list(scene.seatContainer?.seatUIs).filter(x => !x?.destroyed && seatOf(x) && seatOf(x).IsFull !== false);
  const enemies = seats.filter(t => enemy(self, seatOf(t), seats));
  const selected = seats.filter(t => chosen(t) || selectedIds.some(id => Number(id) === index(seatOf(t))));
  // The client reuses the button bar across distinct skill triggers. A fresh
  // prompt after the bar has gone away is a new choice even with identical cards.
  const open = !!buttons.length || !!window || shown(spell) && !!list(spell.btnList).length;
  if (open && !s.promptOpen) s.promptNo = (s.promptNo ?? 0) + 1;
  s.promptOpen = open;
  const key = [...base, s.promptNo, token(s, ctx), token(s, selector), ctx?.Purpose, ctx?.SpecifySkillId, count,
    picked.map(c => c.Card.CardId), selected.map(t => index(seatOf(t))), buttons.map(b => b.name),
    cards.map(c => c.Card.CardId), shown(spell) && token(s, spell.btnList)];
  const plan = (status, act, tag) => ({ phase: 'battle', key: [...key, tag ?? status], status, act });
  const click = (b, status, tag) => plan(status, () => {
    s.pendingPlay = null;
    press(bar, b);
  }, tag ?? [b.name, card?.CardId]);
  const pick = (c, why, board) => plan(why + ' · ' + nameOf(c.Card), () => {
    s.pendingPlay = board ? c.Card : null;
    faceClick(hand,c);
  }, ['card', c.Card.CardId, removal(skill(c.Card)) ? board : null]);
  const prompt = promptText(ctx,bar);
  if (self.InActiveState !== true || s.removalSelf !== self || s.removalScene !== scene || s.removalRound !== scene.GameRound) {
    s.removalSelf=self;s.removalScene=scene;s.removalRound=scene.GameRound;
    s.blockedRemovals=new Map();s.pendingPlay=null;
  }
  if (self.IsLegalOperable === false || self.IsDead) return plan('等待本人可操作');
  if (s.benxi && s.benxi.window !== window?.win) s.benxi = null;
  if (window) {
    const w = window.win;
    if (window.overlap) return {phase:'battle',choice:'技能多选',key:['overlap'],
      status:'技能多选 · 等待重叠窗口切换'};
    if (window.name === 'MultipleChoiceWindow' && !shown(w))
      return {phase:'battle',choice:'技能多选',key:['multiLoading'],status:'技能多选 · 等待窗口显示'};
    if (window.name === 'MultipleChoiceWindow')
      return multiChoicePlan(w, self, s, enabled, x=>token(s,x));
    if (w.loading || w.isClosing || w.closeing || !shown(w)) return plan('等待选牌窗口');
    if ([w, w.Skill, w.confirm_btn].some(payment)) return stop('选牌涉及消耗，请手动处理');
    if (window.name === 'WuGuFengDengWindow') {
      const row = list(w.showCardUIs).filter(c => shown(c) && c.Card && !c.maskAlpha && !w.IsCardRemoved?.(c.Card))
        .sort((a, b) => keep(b.Card) - keep(a.Card))[0];
      return row && typeof w.OnSelectNormalCardUi === 'function'
        ? plan('五谷选牌', () => w.OnSelectNormalCardUi(row), ['harvest', token(s, w.showCardUIs)])
        : plan('等待五谷选牌');
    }
    if (window.name !== 'SelectCardWindow') return stop('请手动处理战斗窗口');
    const id = Number(w.Skill?.ID ?? w.Skill?.SkillId);
    if (![4, 5].includes(id) || !enemies.some(t => index(seatOf(t)) === index(w.TargetSeat))) return plan('等待拆顺选牌结束');
    const taken = list(w.selectCardUis);
    // Some clients auto-select a card on entry. Confirm only the exact UI
    // object from a known safe zone, never a card just because it is selected.
    const judge = list(w.judgeCardUis);
    const safe = [...list(w.equipCardUis), ...list(w.handCardUis)]
      .filter(c => shown(c) && !judge.includes(c) && c.CanBeSelected !== false);
    if (taken.length && (taken.length !== 1 || !safe.includes(taken[0]) ||
        w.lastSelected && w.lastSelected !== taken[0]))
      return stop('拆顺预选了判定牌或未知区域，请手动处理');
    if (taken.length === 1 && enabled(w.confirm_btn) && typeof w.confirmClick === 'function')
      return plan('确认拆顺手牌或装备', () => w.confirmClick(), ['confirm', token(s,w),token(s,taken[0])]);
    const c = safe.find(c => c.CanBeSelected && !chosen(c));
    if (!taken.length && c && typeof w.onTouchCard === 'function')
      return plan('选择对方手牌或装备', () => w.onTouchCard({ target: c }), ['take',token(s,w),token(s,c)]);
    if (!taken.length && !safe.length && judge.length) return stop('只剩判定区可选，已停止拆顺，请手动处理');
    return plan('等待拆顺选牌');
  }
  // With a partial render, the old card bar can be visible for one tick.
  if (shown(spell) && !list(spell.btnList).length &&
      (isSkillOrder(spell,ui) || incompleteOrder(ui,spell))) return pendingOrder('等待按钮加载');
  const menu = shown(spell) && list(spell.btnList).length ? spell : null;
  // A paid prompt can resemble an ordinary draw choice or an already selected
  // response. A veto must precede both skill dispatch and generic fallbacks.
  if ([ctx, ctx?.Skill, selector, menu, menu?.spell, shown(bar) && bar, ui.selectedSkillItem].some(payment) ||
      buttons.some(payment) || list(menu?.btnList).some(b => {
        const msg = (b?.Data ?? b?.data)?.callBackParams?.[0];
        return payment(b) || payment(msg) || payment(msg?.FirstTriggerParam);
      })) return stop('操作涉及消耗，请手动确认');
  if (menu || shown(bar) && !mismatch) {
    const foes=enemies.map(x=>index(seatOf(x)));
    const reaction=triggerPlan({ui,ctx,self,bar,menu,game,ok,cancel,enabled,plan,click,token:x=>token(s,x),
      rebirth:s.config.rebirth, foes, soloEnemy:foes.length===1 && seats.filter(t=>!seatOf(t).IsDead).length===2,
      orderBusy:!!menu && orderBusy({scene,targets,mismatch,selectedIds,ui,ctx,picked,count,card,selected,selector}),
      busy:!!(count || card || targets || selected.length || ui.selectedSkillItem || selector?.TurnCard || ctx?.Purpose==='discard')});
    if (reaction) return reaction;
  }
  if (menu) {
    const options = spell.btnList.filter(enabled);
    const label = b => text(b.data?.label ?? b.Data?.label ?? b.label);
    const decline = options.find(b => b.name === 'btnCancel' || /^(取消|不发动|放弃)$/.test(label(b)));
    const benefit = options.find(b => /^(摸一张牌|摸两张牌|摸牌|回复1点体力)$/.test(label(b)));
    const b = benefit ?? decline;
    if (b && typeof spell.btnClick === 'function') return plan('技能选项 · ' + (label(b) || '取消'), () => spell.btnClick(b));
    return plan('等待技能选项');
  }
  // Mandatory discard starts with both buttons disabled until the quota is met.
  if (!shown(bar) || mismatch) return plan('等待行动机会');
  // The Classic bar can hide End while choosing a seat. Only resume a play
  // selected by this runner, never a client-preselected skill or response.
  const callback = ctx?.SelectResultCallback ?? ctx?.selectResultCallback;
  const responding = typeof ui.SpellEffect_PlayCardResult === 'function' && callback === ui.SpellEffect_PlayCardResult;
  const request = requestKind(ctx,prompt,self);
  const playing = !request && !dying(self) && !responding && ctx?.Purpose === 'deal' && self.InActiveState === true && !ui.selectedSkillItem &&
    !selector?.TurnCard && !Number(ctx.SpecifySkillId) && !Number(ctx.Skill?.ID ?? ctx.Skill?.SkillId) &&
    (typeof ui.PlayCard_Result === 'function' && callback === ui.PlayCard_Result ||
      prompt.includes('出牌阶段') || !!end ||
      (card && s.pendingPlay === card && !!cancel && !/响应|请打出|弃置|交给/.test(prompt)));
  const discarding = ctx?.Purpose === 'discard' || (typeof ui.Discard_Result === 'function' && ctx?.SelectResultCallback === ui.Discard_Result);
  const opponents = enemies.map(seatOf);
  const depth = encounter(manager, opponents, s);
  const duel = duelContext(manager, depth, self, opponents, cards, canRemove);
  if (discarding) {
    s.dragon=null;
    const need = Number(ctx.SelectCountMin ?? selector?.SelectCountMin);
    if (ok && count > 0 && count >= need) return click(ok, '确认弃牌 ' + count + ' 张');
    const next = duelChoice(duel,'弃牌',usable) || usable.sort((a, b) => keep(a.Card) - keep(b.Card))[0];
    return next && count < need ? pick(next, '弃牌') : plan('等待弃牌条件');
  }
  if (!buttons.length && !(card && targets)) return plan('等待行动机会');
  const dragon={s,ui,self,scene,ctx,card,cards,usable,picked,count,targets,selected,selectedIds,enemies,skill,slash,ok,cancel,
    click,plan,pick,active,seatOf,index,token:x=>token(s,x),
    focus:(a,b)=>focusCost(seatOf(a),depth)-focusCost(seatOf(b),depth)};
  const conversion=continueLongdan(dragon);
  if (conversion) return conversion;
  if (playing) {
    const allHostile = enemies.length > 0 && seats.every(t => own(self, seatOf(t)) || seatOf(t).IsDead || enemies.includes(t));
    const score = c => blockedByRain(c.Card,depth) ? 0 : priority(c.Card, self, allHostile);
    // Do not use the transient selector object as the retry boundary. Cancel
    // can replace it while all three copies of Snatch still have no target.
    const board = JSON.stringify([s.battleNo, scene.GameRound, read(()=>self.EquipCardCount),
      opponents.map(f=>[index(f), ...zones(f)])]);
    const removable = enemies.filter(t=>canRemove(seatOf(t)));
    if (s.playContext !== ctx) { s.playContext = ctx; s.skipped = new Set(); }
    if (!card && count === 0 && !targets) {
      s.pendingPlay=null;
      const candidates = usable.filter(c => {
        const id = skill(c.Card);
        if (score(c) <= 0) return false;
        return removal(id) ? removable.length>0 && s.blockedRemovals.get(id)!==board : !s.skipped.has(c.Card);
      });
      // Resolve feasible steals/discards before putting new control cards
      // on a target, even when the boss-specific score prefers a delay.
      const legal = candidates.some(c=>removal(skill(c.Card))) ?
        candidates.filter(c=>![15,84].includes(skill(c.Card))) : candidates;
      const model = s.config.policy === 'model' && pickCard(legal,self,opponents,depth,duel);
      if (model?.pass) return end ? click(end,model.title) : plan('等待结束出牌按钮');
      if (model) return pick(model.ui,model.title,board);
      const best = legal.sort((a,b) => score(b) - score(a))[0];
      if (best) return pick(best, '选牌', board);
      const attack = end && s.config.policy==='model' && beginLongdan(dragon,'attack');
      if (attack) return attack;
      return end ? click(end, '结束出牌阶段') : plan('等待出牌按钮');
    }
    const face = cards.find(c => c.Card === card);
    if (!face || count !== 1 || targets?.Card && targets.Card !== card) return plan('等待选牌同步');
    const id = skill(card);
    if (blockedByRain(card,depth)) return plan('海和尚 · 保留火焰牌', () => {
      s.skipped.add(card); faceClick(hand,face);
    }, ['fire',card.CardId]);
    if (id === 85 && button('btnReset')) return click(button('btnReset'), '重铸铁索连环');
    const eligible = removal(id) ? removable : enemies;
    if (targeted(id) && !selected.length) {
      const target = eligible.filter(t => active(t) && typeof t.seatClickHandler === 'function')
        .sort((a,b) => focusCost(seatOf(a),depth,duel,card) - focusCost(seatOf(b),depth,duel,card) || seatOf(a).HandCardCount - seatOf(b).HandCardCount)[0];
      if (target && targets?.Card === card)
        return plan('选择敌方 ' + (index(seatOf(target)) + 1) + ' 号位', () => target.seatClickHandler());
    }
    const legal = targeted(id) ? selected.length > 0 && selected.every(t => eligible.includes(t)) && selectedIds.every(i=>eligible.some(t=>index(seatOf(t))===Number(i))) && targets?.Card === card
      : id !== 85 && score(face) > 0 && selected.every(t => own(self, seatOf(t)));
    if (ok && legal && targets?.SelectComplete !== false) return click(ok, '确认出牌 · ' + nameOf(card));
    if (removal(id)) return plan('撤选 ' + nameOf(card) + ' · 没有可取的敌方手牌或装备', () => {
      s.blockedRemovals.set(id,board);
      s.pendingPlay=null;
      faceClick(hand,face);
    }, ['skipRemoval',id,card.CardId,board]);
    return plan('跳过无合法目标的牌', () => { s.skipped.add(card); faceClick(hand, face); }, ['skip', card.CardId]);
  }
  // Never infer an optional ability from an arbitrary OK. Respond only with
  // legal cards highlighted by the current prompt. Preserve Peach for self.
  const response = c => {
    const id = skill(c);
    if (request===-1) return false;
    if (dying(self) || request===3) return (id===3 || id===82) && dying(self);
    if (request===2) return id===2;
    if (request===1) return slash(id);
    return id===2 || slash(id) && !/弃置|交给|重铸/.test(prompt);
  };
  // Classic uses "deal" for defensive cards as well, often preselecting the
  // only Dodge. Distinguish the defensive callback from ordinary own play.
  const defense = !!request || dying(self) || ctx?.Purpose !== 'deal' || self.InActiveState === false ||
    responding ||
    /请打出|请使用.*闪|成为杀的目标|求桃/.test(prompt);
  // Only counter a clearly harmful effect aimed at self. Never cancel our
  // control trick on the enemy because the client preselected Nullification.
  if (duel && cancel && selector && !ui.selectedSkillItem && !selector.TurnCard &&
      /^抵消(乐不思蜀|兵粮寸断|决斗|万箭齐发)对你的效果$/.test(prompt) &&
      (count === 0 || count === 1 && skill(card) === 13)) {
    const choice = duelChoice(duel,'响应',usable.filter(c=>skill(c.Card)===13),prompt,card);
    if (choice === 'hold') return click(cancel,'保留无懈，使用杀或闪响应');
    if (choice && !count) return pick(choice,'无懈可击保护自己');
  }
  if (cancel && count === 1 && skill(card) === 13 && !ui.selectedSkillItem && !selector?.TurnCard) {
    if (ok && /抵消(?:兵粮寸断|乐不思蜀|过河拆桥|顺手牵羊|决斗|南蛮入侵|万箭齐发)对(?:你|您|[^对]{1,16}[（(]您[）)])的效果/.test(prompt))
      return click(ok, '无懈可击保护自己');
    return click(cancel, '保留无懈可击');
  }
  if (selector && !ui.selectedSkillItem && !selector.TurnCard && defense && !/是否发动|弃置|交给|重铸|无法响应|不能响应|不可响应/.test(prompt)) {
    if (card && ok && picked.every(c => response(c.Card)) && response(card)) return click(ok, '响应 ' + nameOf(card));
    const allowed = usable.filter(c => response(c.Card));
    const next = duelChoice(duel,'响应',allowed) || allowed[0];
    if (next && count < Number(ctx.SelectCountMax ?? selector.SelectCountMax ?? 1)) return pick(next, '响应选牌');
    if (!count && !card && !targets && cancel && !dying(self) && (request===1 || request===2)) {
      const start=beginLongdan(dragon,request===2 ? 'dodge' : 'slash');
      if (start) return start;
    }
  }
  if (cancel && !count) {
    if (dying(self) && (card || ui.selectedSkillItem || selector?.TurnCard)) return plan('等待自救选牌同步');
    if (request===3 && !card && !ui.selectedSkillItem && !selector?.TurnCard)
      return click(cancel,'自救 · 无可用桃酒，等待后续技能',['passRescue',token(s,bar.resultFuncs)]);
    if (dying(self) && !prompt && !selector) return plan('等待濒死询问');
    if (request===2 && !ui.selectedSkillItem && !selector?.TurnCard) return click(cancel,'无可用闪或龙胆');
    if (s.dragon || selector?.TurnCard && request) return plan('等待当前技能选择');
    return click(cancel,'取消可选响应');
  }
  return plan('等待可识别的操作');
}
