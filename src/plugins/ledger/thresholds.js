import { canAlert, JADE_SEAL, YUANBAO } from './model.js';
import { itemNumbers, orderRows } from './asset-display.js';

// 'change' fires while the browser is trying to focus the next control.
// Replacing the row (or even its next sibling) in that handler loses Tab,
// and can also turn a click on a different field into a click on the body.
export function thresholdEditor(ctx, ui, controller, container, status) {
  const {el}=ui, entries=new Map();
  // Feedback follows the whole form so a failing change cannot push the
  // next input away between pointerdown and click or interrupt Tab.
  const issues=el('div','threshold-issues');
  const unavailable=el('p','threshold-unavailable');
  unavailable.id='sgs-ledger-threshold-unavailable';
  unavailable.setAttribute('role','status');
  unavailable.hidden=true;
  container.after(issues,unavailable);
  let account,normalStatus,waiting=0;
  function renderStatus(){
    const count=issues.childElementCount;
    const label=count?count+' 项未保存':waiting?waiting+' 项待读取':normalStatus;
    if(status.textContent!==label)status.textContent=label;
    status.toggleAttribute('data-save-error',!!count);
    status.toggleAttribute('data-read-error',!!waiting);
  }
  function describe(entry){
    const ids=[entry.issue?.id,entry.unavailable&&unavailable.id].filter(Boolean).join(' ');
    if(ids)entry.input.setAttribute('aria-describedby',ids);
    else entry.input.removeAttribute('aria-describedby');
  }
  function clearIssue(entry){
    if(!entry.issue)return;
    entry.issue.remove();entry.issue=null;
    entry.item.removeAttribute('data-save-error');
    describe(entry);
  }
  function recover(entry,id,owner,value,error){
    if(ctx.scope.signal.aborted||ctx.native.account().id!==owner)return;
    // A failed write may also mean reads are blocked. Keep the last value
    // observed for this exact account and asset as the fallback, including 0.
    const saved=controller.readThreshold?.(id,owner)??ctx.settings.get('threshold:'+owner+':'+id,entry.value)??entry.value;
    const {item,input,title}=entry;
    input.setCustomValidity('');
    entry.value=saved;
    input.value=String(saved);
    // A downstream notification can fail after storage already succeeded.
    if(saved===value){clearIssue(entry);renderStatus();return;}
    if(!entry.issue){
      const message=el('p','threshold-issue');
      message.id='sgs-ledger-threshold-issue-'+id;
      message.dataset.assetId=String(id);
      message.setAttribute('role','status');
      item.setAttribute('data-save-error','');
      issues.append(message);entry.issue=message;
      describe(entry);
    }
    const reason=error?.name==='QuotaExceededError'?'空间不足':'存储受限';
    entry.issue.replaceChildren(
      el('span','',title.textContent+'（'+id+'）未保存，'),
      el('span','','已恢复 '+saved+(saved===0?'（关闭）':'')+'。'),
      el('span','',reason+'，请重试。')
    );
    renderStatus();
  }
  function create(id,owner) {
    const item=el('label','threshold'),field=el('span','threshold-field');
    const caption=el('span','threshold-caption'),title=el('span','threshold-name'),tag=el('span','threshold-id');
    item.dataset.assetId=String(id);
    tag.title='物品 ID '+id;
    tag.setAttribute('aria-hidden','true');
    caption.append(title);
    const input=el('input','sgs-input');
    input.type='number';input.min='0';input.step=id===JADE_SEAL?'0.1':'1';
    input.inputMode=id===JADE_SEAL?'decimal':'numeric';
    input.disabled=!owner;
    const unit=el('span','threshold-unit',id===JADE_SEAL?'枚':id===YUANBAO?'元宝':'个');
    field.append(input,unit);item.append(caption,field);
    const entry={item,input,caption,title,tag};
    input.oninput=()=>input.setCustomValidity('');
    const current=()=>input.isConnected&&account===owner&&entries.get(id)===entry;
    input.onchange=()=>{
      if(!current()||input.disabled||ctx.scope.signal.aborted||ctx.native.account().id!==owner)return;
      const value=input.value.trim()?Number(input.value):NaN;
      let accepted;
      try{accepted=controller.setThreshold(id,value,owner);}
      catch(error){
        if(current())recover(entry,id,owner,value,error);
        return;
      }
      if(!current()||ctx.scope.signal.aborted||ctx.native.account().id!==owner)return;
      if(!accepted){
        input.setCustomValidity(id===JADE_SEAL?'请输入非负数量，最多一位小数':'请输入非负整数');
        input.reportValidity();
      }else if(entry.issue){clearIssue(entry);renderStatus();}
    };
    return entry;
  }
  return (view,numbers=itemNumbers(view.items),label)=>{
    normalStatus=label;
    if(account!==view.who.id){
      entries.clear();container.replaceChildren();issues.replaceChildren();account=view.who.id;
    }
    const list=view.items.filter(row=>canAlert(row.ID,row.name));
    const blocked=list.filter(row=>row.thresholdUnavailable);
    waiting=blocked.length;
    const names=blocked.map(row=>{
      const id=Number(row.ID);
      return (id===JADE_SEAL?'玉玺合计':row.name)+(numbers.has(id)?'（'+id+'）':'');
    });
    const notice=waiting?[
      ...names.map((name,i)=>name+(i===waiting-1?'':'、')),
      '的设置暂时无法读取。','已暂停对应提醒。',
      ...(blocked.some(row=>row.threshold!=null)?['数字为本次登录最后确认值。']:[]),
      '恢复后自动更新。'
    ]:[];
    if(unavailable.textContent!==notice.join('')){
      unavailable.replaceChildren(...notice.map(text=>el('span','',text)));
      unavailable.hidden=!waiting;
    }
    const ids=new Set(list.map(row=>Number(row.ID)));
    for(const [id,entry] of entries)if(!ids.has(id)){
      entries.delete(id);entry.item.remove();clearIssue(entry);
    }
    const ordered=[];
    for(const row of list){
      const id=Number(row.ID);
      let entry=entries.get(id);
      if(!entry){
        entry=create(id,account);entries.set(id,entry);
      }
      if(entry.name!==row.name){
        entry.name=row.name;
        entry.title.textContent=id===JADE_SEAL?'玉玺合计':row.name;
        entry.input.setAttribute('aria-label',row.name+'（'+id+'）减少预警阈值');
      }
      const number=numbers.get(id);
      if(entry.number!==number){
        entry.number=number;
        if(number){
          entry.tag.textContent=number;
          if(!entry.tag.parentNode)entry.caption.append(entry.tag);
        }else entry.tag.remove();
      }
      if(entry.unavailable!==!!row.thresholdUnavailable){
        entry.unavailable=!!row.thresholdUnavailable;
        entry.item.toggleAttribute('data-read-error',entry.unavailable);
        describe(entry);
      }
      if(!Object.is(entry.value,row.threshold)){
        const fresh=entry.value===undefined;
        const editing=entry.input.matches(':focus');
        if(fresh||!editing||Number(entry.input.value)===row.threshold){
          clearIssue(entry);
          entry.value=row.threshold;
          if(!editing){
            entry.input.disabled=!account||row.threshold==null;
            entry.input.placeholder=row.threshold==null?'未知':'';
            entry.input.value=row.threshold==null?'':String(row.threshold);
            entry.input.setCustomValidity('');
          }
        }
      }
      ordered.push(entry.item);
    }
    orderRows(container,ordered);
    renderStatus();
  };
}
