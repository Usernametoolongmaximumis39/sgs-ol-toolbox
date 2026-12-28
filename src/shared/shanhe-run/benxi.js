import { BENXI, costs, dangerous } from './skills.js';
import { stop } from './choices.js';

// Classic's MultipleChoiceWindow is shared by several skills. Match the
// actual four entries for Benxi, not the title or the position on screen.
const effects = [
  ['目标+1'], ['无视防具'], ['不能被抵消','不能被响应'], ['造成伤害后摸一张牌','造成伤害摸牌'],
];
const preference = [2,3,1]; // Never open the extra-target selector.
const text = x => String(x ?? '').replace(/<[^>]*>|&nbsp;|\s/g,'');
const isCost = x => costs(x) || dangerous.test(text(x?.label) + text(x?.desc) + text(x?.subLabel));
const ready = (b,enabled) => enabled(b) && !b.gray && !b.Gray && !b.keepGray &&
  b.displayedInStage !== false && b.background?.renderVisible !== false &&
  (b.mouseEnabled !== false || b.background?.mouseEnabled === true);

export function multiChoicePlan(w, self, s, enabled, token) {
  const {skill,btnList:buttons,btnDatas:rows,selectBtnList:selected,confirm_btn:ok} = w;
  const kind = skill?.ID === BENXI ? '奔袭' : '技能多选';
  const wait = why => ({phase:'battle', choice:kind, key:['multiWait',token(w),why], status:kind+' · '+why});
  if (w.loading || w.isClosing || w.closeing || w.disabled || w.displayedInStage === false)
    return wait('等待窗口切换');
  if ([w,skill,ok].some(isCost) || dangerous.test(text(w.DescText)) ||
      [buttons,rows].some(xs=>Array.isArray(xs) && xs.some(isCost)))
    return stop('技能多选涉及消耗，请手动处理');
  if (!skill || w.seat !== self || self.IsSelf !== true || skill.Seat && skill.Seat !== self)
    return wait('等待本人窗口同步');
  if (skill.ID !== BENXI || skill.Name && text(skill.Name) !== '奔袭' ||
      w.isActiveUse || w.activeUseCallBack || w.caculateCallBack || w.sendList || w.canSelectAll)
    return wait('未识别的多选，请处理本次提示');
  if (!Array.isArray(buttons) || !Array.isArray(rows) || !Array.isArray(selected) ||
      buttons.length !== 4 || rows.length !== 4 || !ok || ok.name && ok.name!=='btnOK' ||
      typeof w.confirmBtmClick !== 'function' ||
      w.selectPreNum !== 2 || ![1,2,Number.MAX_VALUE].includes(w.maxSelectNum ?? 2))
    return wait('等待四个选项和确认键就绪');

  const options = new Map();
  for (const [i,b] of buttons.entries()) {
    const d = rows[i], effect = d?.sendData;
    if (!b || b.flag !== i || d?.thisObject !== skill || d.callBack ||
        !Number.isInteger(effect) || !effects[effect]?.includes(text(d.label)) || options.has(effect) ||
        b.label && text(b.label) !== text(d.label) || typeof d.enabled !== 'boolean')
      return wait('选项与技能未同步');
    if (typeof b.selected !== 'boolean' || b.selected !== selected.includes(b))
      return wait('等待勾选状态同步');
    options.set(effect,{b,d});
  }
  const previous = s.benxi?.window === w ? s.benxi : null;
  if (previous && (previous.rows !== rows || previous.skill !== skill || previous.self !== self))
    return wait('窗口数据已变化，等待切换');
  if (previous?.done) return wait('已提交，等待窗口关闭');
  const accepted = previous?.accepted ?? [];
  // Re-read the native selection after every click. A manual or stale
  // checkmark must never be undone, added to, or confirmed by the runner.
  if (selected.length !== accepted.length || new Set(selected).size !== selected.length ||
      accepted.some(code=>!selected.includes(options.get(code).b)))
    return wait('等待勾选同步，保留已有选择');
  const limit = Math.min(2,w.maxSelectNum ?? 2);
  const wanted = preference.filter(code=>options.get(code).d.enabled).slice(0,limit);
  if (!wanted.length || accepted.some((code,i)=>code !== wanted[i]))
    return wait('等待安全选项就绪');
  const id = [token(w),token(rows)];
  const action = (button,step,status,act) => ({
    phase:'battle', choice:'奔袭', choiceId:[...id,step], choiceButton:button, choiceOwner:w,
    key:['benxi',...id,step,...accepted], status:'奔袭 · '+status, act,
  });
  if (accepted.length < wanted.length) {
    const code = wanted[accepted.length], {b,d} = options.get(code);
    if (!ready(b,enabled) || typeof b.onClick !== 'function') return wait('等待选项可用');
    return action(b,code,'选择'+text(d.label),()=>{
      s.benxi = {window:w,rows,skill,self,accepted:[...accepted,code]};
      b.onClick({type:'click',currentTarget:b,target:b});
    });
  }
  if (!ready(ok,enabled) || accepted.some(code=>!ready(options.get(code).b,enabled)))
    return wait('等待确认键可用');
  return action(ok,'confirm','确认'+accepted.length+'项效果',()=>{
    previous.done = true;
    w.confirmBtmClick();
  });
}
