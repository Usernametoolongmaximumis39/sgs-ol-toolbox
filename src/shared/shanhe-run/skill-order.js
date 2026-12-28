// A visible multi-trigger question can replace the ordinary card bar before
// Classic clears its empty seat selector. A real choice always takes priority.
function emptyTarget(x) {
  if (!x) return true;
  // Classic's SelectComplete is true for 0 <= targets.length <= 0. Only
  // treat this as empty with explicit zero bounds and no selected seat.
  const ids=x.SelectedTargetSeatIDs;
  const cleared=x.SelectCountMin===0 && x.SelectCountMax===0 && x.SelectedTargetCount===0;
  return Array.isArray(ids) && !ids.length && (!x.SelectComplete || cleared) &&
    !x.SelectedCount && !x.SelectedTargetCount && !x.FirstSelectedSeat && !x.Card &&
    !x.Skill && !x.SpecifySkillId && !x.TurnCard && !x.SelectResultCallback &&
    !x.selectCallback && !x.SelectCallback && !x.selectResultCallback && !x.Purpose &&
    !x.AutoSelSkill && !x.SelectCountMin && !x.SelectCountMax && !x.TargetSeatIDs?.length;
}
export function orderBusy({scene,targets,mismatch,selectedIds,ui,ctx,picked,count,card,selected,selector}) {
  // During a handoff the two layers can hold distinct, fully cleared
  // selectors. Only ignore a mismatch if every copy independently says zero.
  const seats=scene.seatContainer;
  const conflict=mismatch && [seats?.SelectContext,seats?.selectContext,ui.SelectSeatContext,ui.selectSeatContext]
    .some(x=>x && (!emptyTarget(x) || x.SelectCountMin!==0 || x.SelectCountMax!==0 || x.SelectedTargetCount!==0));
  return !!(conflict || count!==0 || picked.length || card || selected.length || selectedIds.length ||
    ui.SelectedTargetSeatIDs?.length || ui.selectedSkillItem || selector?.TurnCard ||
    ctx?.Purpose==='discard' || !emptyTarget(targets));
}
const dataOf=b=>b?.Data ?? b?.data;
const group=ui=>Array.isArray(ui?.lastTriggerSpellMultiBtnList)?ui.lastTriggerSpellMultiBtnList:[];
const bound=(ui,menu,data,i)=>data && data===group(ui)[i] && data.thisObject===ui &&
  typeof data.callBack==='function' && data.callBack===ui.onTriggerMultiSpell &&
  ui.spellSelector===menu && !menu.spell;
export function orderCaption(menu,ui,caption) {
  if (caption) return /^请?选择率先发动的技能[。:：！!？?]*$/.test(
    caption.replace(/&#(?:160|x[aA]0);|[\u200b-\u200d\ufeff]/g,''));
  // A write-only HTML caption is allowed only with the exact live trigger
  // list, the self UI and its native callback. Never infer this from labels.
  const btn=menu?.btnList;
  return !!(ui && menu?.txtOptMsg && Array.isArray(btn) && btn.length>=2 &&
    btn.length===group(ui).length && btn.every((b,i)=>bound(ui,menu,dataOf(b),i)) &&
    btn.some(b=>dataOf(b).callBackParams?.[0]?.TriggerSeatId!=null));
}
// A partially rebuilt selector may have lost its caption. Native row
// references may block the underlying bar, but never authorize a click.
export function incompleteOrder(ui,menu) {
  const rows=group(ui);
  if (!menu || ui.spellSelector!==menu || menu.spell || rows.length<2 ||
      typeof ui.onTriggerMultiSpell!=='function') return false;
  const linked=entry=>entry?.thisObject===ui && entry.callBack===ui.onTriggerMultiSpell;
  const btn=menu.btnList;
  return rows.some(linked) && (!btn?.length || Array.isArray(btn) &&
    btn.some(b=>linked(dataOf(b)) || rows.includes(dataOf(b))));
}
export function pendingOrder(reason) {
  return {phase:'battle',key:['orderWait',reason],status:'技能顺序 · '+reason,choice:'技能顺序'};
}

// The native UI adds Cancel for an entirely optional set. Mark bit 2 means
// mandatory; bit 1 alone does not. No guessing from position or skill name.
export function orderPlan(arg, rules) {
  const {menu,ui,self,enabled,token}=arg;
  const {dangerous,costs,label,skillAllowed,skills,REBIRTH}=rules;
  const buttons=menu.btnList, rows=group(ui);
  const wait=pendingOrder;
  if (costs(menu)) return {stop:'技能顺序涉及消耗，请手动处理'};
  if (arg.orderBusy) return wait('尚有选牌或选人未结束');
  if (buttons.length<2 || buttons.length!==rows.length || typeof menu.btnClick!=='function' ||
      menu.seat!==self || menu.disabled || typeof ui.onTriggerMultiSpell!=='function' ||
      menu.displayedInStage===false || menu.parent===null) return wait('等待本人菜单同步');
  const owner=Number(self.Index ?? self.index);
  if (!Number.isSafeInteger(owner) || owner<0) return wait('等待座位同步');
  const required=[], optional=[], messages=[];
  let mustChoose=false, decline;
  for (const [i,b] of buttons.entries()) {
    const data=dataOf(b), msg=data?.callBackParams?.[0];
    const trigger=msg?.FirstTriggerParam ?? msg?.TriggerSpellData?.[0];
    const title=label(b), id=Number(trigger?.SpellId);
    if (dangerous.test(title) || [b,data,msg,trigger].some(costs))
      return {stop:'技能顺序涉及消耗，请手动处理'};
    if (!bound(ui,menu,data,i) || (b.parent!==undefined && b.parent!==menu) ||
        b.displayedInStage===false || !title) return wait('技能、座位或回调未同步');
    const ready=enabled(b) && !b.gray && !b.Gray && !b.keepGray && b.background?.renderVisible!==false &&
      data.enabled===true && (b.mouseEnabled!==false || b.background?.mouseEnabled===true);
    if (msg===null && /^(取消|不发动|放弃)$/.test(title)) {
      if (decline || i!==buttons.length-1 || buttons.length<3) return wait('等待取消项同步');
      decline={b,id:0,title,msg,ready};
      continue;
    }
    if (!Number.isSafeInteger(id) || id<=0 || !Number.isInteger(trigger?.Mark) || trigger.Mark<0 || trigger.Mark>255 ||
        msg.TriggerSeatId==null || Number(msg.TriggerSeatId)!==owner ||
        trigger.SeatId==null || Number(trigger.SeatId)!==owner)
      return wait('技能、座位或回调未同步');
    messages.push(token(msg));
    const mandatory=!!(trigger.Mark&2);
    if (mandatory) mustChoose=true;
    if ((id===REBIRTH || title==='重生') && arg.rebirth==='manual')
      return {stop:'已暂停，请手动处理重生'};
    if (!ready) continue;
    if (skills.has(id) && (skills.get(id)!==title || !skillAllowed(id,arg,trigger.Targets))) continue;
    if (title==='重生' && id!==REBIRTH) continue;
    if (mandatory) required.push({b,id,title,msg});
    else if (skills.has(id)) optional.push({b,id,title,msg});
  }
  if (mustChoose && decline || new Set(messages).size!==messages.length)
    return wait('等待取消项与技能列表同步');
  const choices=mustChoose ? required : decline ? optional : [];
  const first=choices.find(x=>x.id===REBIRTH) || choices[0] || (decline?.ready && decline);
  if (!first) return wait('尚无可确认的必选技能');
  const {b,title,msg,id}=first;
  const status=!msg ? '选择技能 · 跳过可选项' :
    '选择技能 · 先发动'+(/^[\u3400-\u9fff]{1,8}$/.test(title)?title:'必选项');
  // Button availability, wrappers and visual order may change before the
  // server retires this question. Only new native messages rearm it.
  const choiceId=messages.sort((a,b)=>a-b);
  return {phase:'battle',key:['skillOrder',choiceId,token(msg),id],status,
    choice:'技能顺序',choiceId,choiceButton:b,choiceOwner:menu,act:()=>menu.btnClick(b)};
}
