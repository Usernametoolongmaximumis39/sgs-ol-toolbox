import {PLANS,planFor,planIds} from './plan-model.js';
import {eligibility,formatDuration} from './plan-usage.js';
import {text} from './controls.js';

const tokenKey='studio.styleVote.token.v1';
const rules='需在当前形态使用满 10 分钟，且至少在 3 种形态下各使用满 2 分钟后方可投票；公测账号首次投票将立即计为一次有效反馈并重置 48 小时时长（同一 QQ 仅首次投票重置）。';
const privacy='每个浏览器一票，可改投。投票会发送随机标识、所选形态和各形态使用时长，公测账号另附公测凭证。查票不发送这些内容。服务可见连接 IP。';
const insufficient='尚未满足投票时长条件：当前形态需满 10 分钟，且至少 3 种形态各满 2 分钟。';

export function planPoll(ctx,plans,usage,live){
  const {shell,ui,scope,win,settings,feedbackRandomId,postFeedback}=ctx,{el,button}=ui;
  const root=el('section','plan-poll'),actions=el('div','plan-actions');
  const progress=el('p','plan-note plan-progress'),status=el('div','plan-note'),results=el('div','plan-results');
  const submit=button('',()=>send(true)),refresh=button('查看票数',()=>send(false));
  submit.dataset.planVote='';refresh.dataset.planResults='';
  status.setAttribute('role','status');
  actions.append(submit,refresh);
  root.append(el('strong','','座舱形态投票'),el('p','plan-note',rules),progress,actions,status,results,el('p','plan-note plan-privacy',privacy));
  let busy=false;
  function paint(){
    const {id,label}=planFor(plans.active());
    const {current,qualified,ok}=eligibility(usage.read(),id);
    text(progress,`当前「${label}」已用 ${formatDuration(current)} / 10 分钟 · 已满 2 分钟形态：${qualified} / 3 个`);
    text(submit,'投给「'+label+'」');
    submit.disabled=busy||!ok;
  }
  function token(){
    let value=settings.get(tokenKey,'');
    if(!/^[a-f0-9]{32}$/.test(value)){
      value=feedbackRandomId(win,16);
      settings.set(tokenKey,value);
      if(settings.get(tokenKey,'')!==value)throw Error();
    }
    return value;
  }
  async function send(voting){
    if(busy||!live())return;
    usage.flush();
    const {id:style,label}=planFor(plans.active()),spent=usage.read();
    let data;
    if(voting){
      if(!eligibility(spent,style).ok){status.textContent=insufficient;paint();return;}
      try{data={token:token(),style,usage:spent};}
      catch{status.textContent='无法保存投票标识，未投票。';return;}
    }
    busy=true;paint();
    status.textContent=voting?'正在投票…':'正在查票…';
    results.replaceChildren();
    try{
      if(voting){
        const beta=await shell.betaAuth?.();
        if(beta)data.beta=beta;
      }
      const {status:code,body}=await postFeedback(win,scope,'/styles',data);
      const counts=body?.counts;
      const valid=code===200&&!!body?.ok&&planIds.every(id=>Number.isSafeInteger(counts?.[id])&&counts[id]>=0);
      // The server has already renewed the term. Apply it even if the
      // appearance page was closed while the request was on its way.
      if(valid&&body.term&&!scope.closed)shell.applyBetaTerm?.(body.term);
      if(!live())return;
      if(code===429){status.textContent='操作频繁，请稍后重试。';return;}
      if(code===400&&body?.error==='insufficient_usage'){status.textContent=insufficient;return;}
      if(!valid)throw Error();
      const total=planIds.reduce((sum,id)=>sum+counts[id],0);
      status.textContent=voting&&body.reset?`已投给「${label}」，已计为有效反馈并重置 48 小时时长 · 共 ${total} 票`:
        voting&&body.alreadyReset?`已改投「${label}」（同一 QQ 仅首次投票重置时长） · 共 ${total} 票`:
        `${voting?'已投给「'+label+'」 · ':''}共 ${total} 票`;
      for(const plan of PLANS){
        const row=el('div');
        row.append(el('span','',plan.label),el('span','',counts[plan.id]+' 票'));
        row.style.setProperty('--share',100*counts[plan.id]/(total||1)+'%');
        results.append(row);
      }
    }catch{if(live())status.textContent=voting?'未能确认投票结果，可重试。':'暂时无法读取票数。';}
    finally{busy=false;paint();}
  }
  return {root,paint};
}
