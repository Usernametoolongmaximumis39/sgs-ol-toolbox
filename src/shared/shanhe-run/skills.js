import { incompleteOrder, orderCaption, orderPlan, pendingOrder } from './skill-order.js';
import { read } from '../safe-read.js';
import { payment } from './payment.js';

// These ids are Classic spell ids, not the item ids in the season shop.
const LONGDAN = 37;
const REBIRTH = 3324, CHONGZHEN = 208;
export const BENXI = 482;
const skills = new Map([[REBIRTH,'重生'],[CHONGZHEN,'冲阵'],[BENXI,'奔袭'],[39,'集智'],[41,'枭姬'],[59,'连营'],[67,'闭月']]);
const list = v => Array.isArray(v) ? v : [];
const spellId = v => Number(v?.ID ?? v?.SkillId ?? v?.SpellId) || 0;
const compact = v => String(v ?? '').replace(/<[^>]*>|&nbsp;|\s|[【】「」“”‘’]/g,'');
const value = node => compact(read(()=>node?._innerHTML)) || compact(read(()=>node?.innerHTML)) || compact(read(()=>node?.text));
export const promptText = (ctx,bar) => value(bar?.txtOptMsg) || compact(ctx?.Message) || compact(ctx?.message);
export const dangerous = /消耗|支付|购买|复活|扣除|元宝|铜币|道具|换将卡|弃置|交给|失去|移除|重铸|花费/;
export const costs = v => payment(v) || v?.loseData?.length;
export const dying = self => self.Hp != null && self.Hp !== '' && Number.isFinite(+self.Hp)
  ? Number(self.Hp)<=0 : self.NeedTaoCount>0;
const ask = msg => {
  const name = /^是否发动(.+?)[？?！!。]?$/.exec(msg)?.[1];
  return [...skills].find(([,label])=>name === label)?.[0];
};
const callback = (bar,fn) => typeof fn === 'function' && list(bar?.resultFuncs).includes(fn);
const buttonData = b => b?.Data ?? b?.data;
const label = b => compact(buttonData(b)?.label ?? b?.label);
export function isSkillOrder(menu,ui) {
  return orderCaption(menu,ui,value(menu?.txtOptMsg));
}
function skillAllowed(id, arg, targetIds) {
  if (id===REBIRTH) return dying(arg.self);
  if (id!==CHONGZHEN) return skills.has(id);
  // An unknown counterparty in a mixed team is not evidence of an enemy.
  const ids = list(targetIds).map(Number);
  if (ids.length) return ids.every(i=>arg.foes.includes(i));
  return arg.soloEnemy;
}

// Inspect only the active question. LastAskSkill may still describe the
// previous Peach request when the same OK and Cancel objects are reused.
export function triggerPlan(arg) {
  const {ui,ctx,self,bar,menu,game,ok,cancel,enabled,plan,click,token} = arg;
  const question = menu ? value(menu.txtOptMsg) : promptText(ctx,bar);
  const named = ask(question);
  const current = callback(bar,ui.SpellTouch_ConfirmResult) ? game?.LastActivateSpell
    : callback(bar,ui.TouchSkill_Result1) ? ui.currentTouchSkill : null;
  const boundId = spellId(current);
  const waiting = () => plan('等待技能询问同步');
  const guard = id => {
    if (id===REBIRTH && arg.rebirth==='manual') return {stop:'已暂停，请手动处理重生'};
    return null;
  };
  if (menu) {
    if (question.includes('率先发动') && dangerous.test(question))
      return {stop:'技能顺序涉及消耗，请手动处理'};
    if (isSkillOrder(menu,ui))
      return orderPlan(arg,{dangerous,costs,label,skillAllowed,skills,REBIRTH});
    if (incompleteOrder(ui,menu)) return pendingOrder('等待标题与技能列表同步');
    if (dangerous.test(question) && /重生|复活|奔袭/.test(question)) return {stop:'涉及消耗或复活，请手动确认'};
    const choices = [];
    for (const b of list(menu.btnList)) {
      const data = buttonData(b), trigger = data?.callBackParams?.[0]?.FirstTriggerParam;
      const title = label(b);
      const id = spellId(trigger) || (named && /^(确定|发动)$/.test(title) ? named : 0);
      if (!skills.has(id) || (title!==skills.get(id) && !/^(确定|发动)$/.test(title))) continue;
      if (id===BENXI && (menu.seat!==self || arg.orderBusy || menu.disabled || data?.enabled===false ||
          menu.spell && spellId(menu.spell)!==BENXI || b.gray || b.Gray || b.keepGray)) return waiting();
      if (named && named!==id || trigger?.SeatId != null && Number(trigger.SeatId)!==Number(self.Index)) continue;
      if (costs(data) || costs(b) || costs(trigger) || dangerous.test(question+title)) return {stop:'技能选项涉及消耗，请手动处理'};
      if (!skillAllowed(id,arg,trigger?.Targets)) continue;
      if (!enabled(b) || typeof menu.btnClick!=='function') return waiting();
      choices.push({b,id});
    }
    const chosen = choices.find(x=>x.id===REBIRTH) || choices[0];
    if (!chosen) return named===REBIRTH || question.includes('重生') ? waiting() : null;
    const {b,id} = chosen;
    return guard(id) || plan('选择技能 · '+skills.get(id),()=>menu.btnClick(b),['trigger',id,token(b)]);
  }
  if (dangerous.test(question) && /重生|复活|冲阵|奔袭/.test(question)) return {stop:'涉及消耗或复活，请手动确认'};
  const id = named || (!question && skills.has(boundId) ? boundId : 0);
  if (!id) return question.includes('重生') || boundId===REBIRTH ? waiting() : null;
  if (id===BENXI && (current?.Seat && current.Seat!==self || current?.Name && compact(current.Name)!=='奔袭'))
    return waiting();
  if (arg.busy || bar.thisObj && bar.thisObj!==ui || boundId && boundId!==id ||
      ctx?.Skill && spellId(ctx.Skill) && spellId(ctx.Skill)!==id ||
      ctx?.SpecifySkillId && Number(ctx.SpecifySkillId)!==id) return waiting();
  if (list(bar.resultFuncs).length && typeof ui.SpellTouch_ConfirmResult==='function' &&
      !callback(bar,ui.SpellTouch_ConfirmResult) && !callback(bar,ui.TouchSkill_Result1)) return waiting();
  if (!skillAllowed(id,arg,current?.LastUseTargetFromServer)) return id===REBIRTH ? waiting() : null;
  if (costs(ctx) || costs(ok) || costs(current) || costs(buttonData(ok)) ||
      dangerous.test(label(ok)) || dangerous.test(compact(ctx?.Message))) return {stop:'技能涉及消耗，请手动确认'};
  if (!ok || !cancel || ok.gray || ok.Gray || ok.mouseEnabled===false && ok.background?.mouseEnabled===false) return waiting();
  return guard(id) || click(ok,'发动技能 · '+skills.get(id),['invoke',id,token(bar.resultFuncs)]);
}

// A native response selector can advertise the required OUTPUT card. A
// Slash played by an opponent is not itself a request to supply a Slash.
export function requestKind(ctx,prompt,self) {
  if (dangerous.test(prompt) || /是否发动|抵消|无懈|不可响应|无法响应|不能响应/.test(prompt)) return 0;
  if (/求桃|濒死|自救/.test(prompt)) return dying(self) ? 3 : -1;
  if (/请(?:你|您)?(?:使用|打出|出|选择|提供).{0,9}闪|需要.{0,5}闪|成为杀的目标/.test(prompt)) return 2;
  if (/请(?:你|您)?(?:使用|打出|出|选择|提供).{0,9}杀|需要.{0,5}杀/.test(prompt)) return 1;
  const ids = list(ctx?.CardSelector?.SpecialSkillIDs);
  const id = Number(ids.length===1 ? ids[0] : ctx?.SpecifySkillId);
  if (id===3) return dying(self) ? 3 : -1;
  return id===1 || id===2 ? id : 0;
}

function skillButton(ui,active) {
  return list(ui.skillItems).find(item=>spellId(item?.Skill)===LONGDAN && active(item) &&
    item.enabled!==false && item._enabled!==false && !item.gray && !item.Gray &&
    item.Skill.Activated!==false && item.mouseEnabled!==false &&
    ['onMouse','event','onClick'].some(k=>typeof item[k]==='function'));
}

export function beginLongdan(a,mode) {
  const {ui,s,scene,self,cards,active,plan,skill,slash,token} = a;
  const button = skillButton(ui,active);
  if (!button || ui.selectedSkillItem || a.targets || a.count || a.card) return null;
  if (payment(button) || payment(button.Skill)) return {stop:'技能涉及消耗，请手动确认'};
  const material = cards.filter(c=>mode==='dodge' ? slash(skill(c.Card)) : skill(c.Card)===2);
  if (!material.length) return null;
  // Use spare Dodges offensively only when no ordinary play is left.
  if (mode==='attack' && (material.length<2 || !a.enemies.length || a.self.Hp<=0)) return null;
  const signature = [s.battleNo,scene.GameRound,mode,cards.map(c=>c.Card.CardId).join(',')].join('/');
  if (mode==='attack' && s.failedDragon===signature) return null;
  const use = mode==='dodge' ? '杀当闪' : '闪当杀';
  return plan('龙胆 · '+use,()=>{
    s.dragon={button,self,scene,mode,signature,round:scene.GameRound};
    if (typeof button.onMouse==='function') button.onMouse({type:'click'});
    else if (typeof button.event==='function') button.event('click',button.name);
    else button.onClick();
  },['longdan',mode,token(button)]);
}

// The native skill click opens a NEW selector. Revalidate it on every poll
// and keep control of the original physical card even if a virtual card appears.
export function continueLongdan(a) {
  const {s,ui,self,scene,ctx,card,usable,picked,count,targets,selected,selectedIds,
    enemies,skill,slash,ok,cancel,click,plan,pick,active,seatOf,index,focus} = a;
  const d=s.dragon;
  const selectedSkill=ui.selectedSkillItem;
  const id=spellId(ctx?.Skill) || spellId(selectedSkill?.Skill);
  if (!d) return null;
  if (d.scene!==scene || d.self!==self || d.round!==scene.GameRound || dying(self) ||
      ctx?.Purpose==='discard' || selectedSkill && selectedSkill!==d.button || id && id!==LONGDAN) {
    s.dragon=null;
    return null;
  }
  if (id!==LONGDAN || !ctx?.CardSelector) {
    if (d.done || !d.button.Selected && !selectedSkill) { s.dragon=null; return null; }
    return plan('等待龙胆选牌');
  }
  const offense=d.mode==='attack';
  const waiting=()=>plan('等待龙胆选择同步');
  if (d.done) return waiting();
  if (offense && !self.InActiveState || !offense && targets || ctx.Skill && spellId(ctx.Skill)!==LONGDAN) return waiting();
  const matches=c=>offense || d.mode==='slash' ? skill(c)===2 : slash(skill(c));
  const back=()=> {
    if (!cancel) return waiting();
    return plan('龙胆 · 无合法选择，撤回技能',()=>{
      if (offense) s.failedDragon=d.signature;
      d.done=true;
      click(cancel,'撤回龙胆').act();
    },['dragonBack',d.signature]);
  };
  if (count===0 && !card) {
    const next=usable.find(c=>matches(c.Card));
    return next ? pick(next,'龙胆选牌') : back();
  }
  const source=picked[0]?.Card ?? card;
  if (count!==1 || picked.length>1 || !source || !matches(source) ||
      !a.cards.some(ui=>ui.Card===source) || (card && card!==source && card!==ctx.CardSelector.TurnCard)) return waiting();
  const turned=ctx.CardSelector.TurnCard;
  if (turned?.FirstSkillId && (d.mode==='dodge' ? skill(turned)!==2 : !slash(skill(turned)))) return waiting();
  if (offense) {
    if (!targets || targets.Skill && ![1,LONGDAN].includes(spellId(targets.Skill)) ||
        targets.Card && targets.Card!==source && targets.Card!==ctx.Card && targets.Card!==turned) return waiting();
    if (!selected.length && !selectedIds.length) {
      const target=enemies.filter(t=>active(t) && typeof t.seatClickHandler==='function').sort(focus)[0];
      return target ? plan('龙胆 · 选择敌方目标',()=>target.seatClickHandler(),['dragonTarget',index(seatOf(target))]) : back();
    }
    if (selected.length!==1 || !enemies.includes(selected[0]) ||
        selectedIds.some(i=>Number(i)!==index(seatOf(selected[0]))) || targets.SelectComplete===false) return waiting();
  } else if (selected.length || selectedIds.length) return waiting();
  if (!ok) return waiting();
  const why='确认龙胆 · '+(d.mode==='dodge'?'杀当闪':'闪当杀');
  const action=click(ok,why,['dragonOK',d.mode,source.CardId]);
  return {...action,act(){ d.done=true; action.act(); }};
}
