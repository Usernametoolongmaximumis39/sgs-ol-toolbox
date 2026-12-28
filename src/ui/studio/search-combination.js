import {text} from './controls.js';
import {queryTarget} from './search-focus.js';

// This filter operates on the plugin's original card table, not its unseen
// counters. It must never return a table count as an unseen-card answer.
const labels={name:'牌名',suit:'花色',number:'点数',zone:'牌区'};
const label=option=>option?.textContent.replace(/^[♠♥♣♦]\s*/,'')||'';

// Outside a match the cards plugin hides this entire section. Keep the
// query and its actions in place until the original controls can be used.
export function waitForQuery(ctx,ui,content,buttons,detachable,reset){
  const message=ui.el('p','sq-note',detachable?'进入牌局后可查询。也可先点「单独显示」。':'进入牌局后可查询。');
  message.setAttribute('role','status');
  content.parentElement.append(message);
  let last;
  function ready(){
    const active=ctx.game.isInGame?.()!==false;
    if(last!==active){
      last=active;
      message.hidden=active;
      for(const button of buttons)button.disabled=!active;
      if(!active)reset?.();
    }
    return active;
  }
  ui.listen('deck',ready);
  ready();
  return ready;
}

function describe(criteria) {
  const {suit,number,name,zone}=criteria;
  return [suit,number,name,zone||'全部牌区'].filter(Boolean).join(' · ');
}
function filters(body,criteria){
  const section=body?.querySelector('details.sgs-card-query-section[open]');
  if(!section?.isConnected||section.closest('[data-st-omit]'))return;
  const controls=[];
  for(const [id,title] of Object.entries(labels)){
    const choices=section.querySelectorAll('.sgs-card-query select[aria-label="按'+title+'筛选"]');
    const select=choices[0];
    if(choices.length!==1||select.disabled||!select.options.length)return;
    const wanted=criteria[id];
    const next=[...select.options].filter(opt=>!opt.disabled&&(wanted?label(opt)===wanted:!opt.value));
    if(next.length!==1)return;
    controls.push({id,select,old:select.value,value:next[0].value});
  }
  return controls;
}

export function combination(ctx,ui,item,content,add,visit,detachable){
  const {parts,floating,info,win}=ctx;
  const {el,valid}=ui;
  const criteria=item.criteria;
  const note=el('p','sq-caution','未见牌不能交叉筛选。原牌表中符合条件的牌可能已经出现，也可能位置未定。');
  content.append(note);
  if(criteria)content.append(el('p','sq-conditions',describe(criteria)));
  else content.append(el('p','sq-note','每个条件一次可选一项，打开组合查询后可自行选择。'));
  const filterable=criteria&&parts?.available('cards');
  let ready;
  const locate=()=>ready()&&visit('cards','game',queryTarget);
  const jump=add('卡牌组合查询',locate,!filterable,'next');
  if(!filterable){
    ready=waitForQuery(ctx,ui,content,[jump],detachable);
    return;
  }
  const status=el('p','sq-note');
  status.setAttribute('role','status');
  status.hidden=true;
  content.parentElement.append(status);
  let pending;
  function say(message,ask=false){
    status.hidden=false;
    text(status,message);
    text(apply,ask?'确认替换':'筛选原牌表');
  }
  const apply=add('筛选原牌表',()=>ui.stay(()=>{
    if(!ready()||!parts.available('cards')||!parts.open('cards.query')||!valid())return;
    const body=floating.frame('cards')?.body;
    const fields=filters(body,criteria);
    if(!fields){
      pending=undefined;
      say('当前牌表中还找不到全部条件，请在组合查询中核对。');
      return;
    }
    const changes=fields.filter(f=>f.value!==f.old);
    if(!changes.length){pending=undefined;say('原牌表已按这些条件筛选。');return;}
    const signature=JSON.stringify(fields.map(f=>[f.old,f.value]));
    const session=info.read('deck','name').session;
    const confirmed=pending&&pending.body===body&&pending.signature===signature&&pending.session===session;
    if(!confirmed&&(pending||changes.some(f=>f.old))){
      const old=Object.fromEntries(fields.map(f=>[f.id,f.old&&label(f.select.selectedOptions[0])]));
      pending={signature,body,session};
      say('原筛选为 '+describe(old)+'。确认后将改用上方条件。',true);
      return;
    }
    pending=undefined;
    // Do not clear an existing choice unless the player just confirmed the
    // unchanged old/new pair. Resolve all options before any change event.
    for(const {select,old,value} of changes){
      if(!valid()||!select.isConnected||select.disabled||select.value!==old||!body.contains(select)){
        say('查询面板已变化，请核对后重试。');return;
      }
      select.value=value;
      select.dispatchEvent(new win.Event('change'));
    }
    if(valid())say(fields.every(f=>f.select.isConnected&&f.select.value===f.value)
      ?'已筛选，请在组合查询中查看符合条件的牌。':'请在组合查询中核对实际筛选条件。');
  }),true);
  ready=waitForQuery(ctx,ui,content,[jump,apply],detachable,()=>{
    pending=undefined;status.hidden=true;text(apply,'筛选原牌表');
  });
}
