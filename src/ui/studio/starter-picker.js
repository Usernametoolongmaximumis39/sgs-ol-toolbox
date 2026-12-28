import {starters,starterFields,starterName} from './layout-starters.js';
import {starterPreview} from './starter-preview.js';
import {itemName,metricOrigin} from './metrics.js';
import {modeLabel,TITLES} from './layouts.js';
import {hidden,label,pressed,text} from './controls.js';
import css from './starter-picker.css';

export function chooseStarter(ctx,trigger,onClose){
  const {ui,info,shell,scope,viewport,win}=ctx;
  const {layouts}=info;
  if(scope.closed||layouts.sync())return;
  const state=layouts.status(),names=state.choices.map(([,name])=>name);
  const {el,action,icon,glyph,button,segments}=ui;
  const layer=el('dialog','st-starters'),head=el('div','st-plan-head'),foot=el('div','st-plan-foot');
  const title=el('h2','','新建布局'),scene=el('span','',modeLabel(state.environment));
  title.id='st-plan-title';layer.setAttribute('aria-labelledby',title.id);
  const close=icon('关闭新建布局','close',()=>end());
  head.append(glyph('layout'),title,scene,close);
  const main=el('div','st-plan-body'),list=el('div','st-plan-list'),work=el('div','st-plan-work');
  list.setAttribute('role','group');list.setAttribute('aria-label','布局模板');
  const preview=starterPreview(ctx);
  const setup=el('div','st-plan-setup');
  const opening=el('div','st-plan-points'),content=el('div','st-plan-select');
  const prompt=el('strong'),note=el('span');
  opening.append(prompt,note);
  content.setAttribute('role','group');content.setAttribute('aria-label','要显示的内容');
  const name=el('input','st-plan-name');
  name.type='text';name.maxLength=18;name.autocomplete='off';name.placeholder='布局名称';
  name.setAttribute('aria-label','布局名称，最多 18 字');
  const explain=el('p');
  explain.id='st-plan-note';
  explain.setAttribute('role','status');
  const save=action(state.saved?'新建并使用':'临时使用','check',submit,'st-plan-save');
  save.dataset.createStarter='';save.setAttribute('aria-describedby',explain.id);
  const field=el('label');field.append(el('span','','名称'),name);
  foot.append(field,explain,save);
  work.append(preview.stage,setup,opening,content);
  main.append(list,work);
  layer.append(head,main,foot);
  const style=el('style','',css);
  const tabs=new Map(),options=new Map(),drafts=new Map(),stops=[];
  let selected,submitting=false,closed=false,modified=false;
  const hudSide=()=>{
    const area=viewport(win),hud=shell.host.getBoundingClientRect();
    return hud.left+hud.width/2<area.x+area.width/2?'left':'right';
  };
  const choice=(label,values,change)=>{
    const bar=segments(label,values,'',value=>{if(valid()){change(value);paint();}});
    setup.append(bar);
    return selected=>{
      for(const [i,node] of [...bar.children].entries())pressed(node,values[i][0]===selected);
    };
  };
  const side=choice('放置一侧',[['left','靠左'],['right','靠右']],v=>selected.right=v==='right');
  const height=choice('自选栏高度位置',[['top','上方'],['bottom','下方']],v=>selected.bottom=v==='bottom');
  const density=choice('窗口内容',[['all','完整'],['brief','重点']],v=>selected.brief=v==='brief');
  const badge=choice('收边显示',[['number','带数字'],['name','仅标题']],v=>selected.edgeValue=v==='number');
  const readyFor=(template,key)=>{
    if(template.id!=='strip')return info.has(key);
    return key==='core:slash'?!!shell.shadow.querySelector('[data-slash]'):info.has(metricOrigin(key));
  };
  const available=template=>(template.windows||starterFields).filter(k=>readyFor(template,k));
  function valid(){
    return !closed&&!scope.closed&&trigger.isConnected&&state.account===info.owner()&&
      !layouts.sync()&&state.revision===layouts.status().revision;
  }
  function end(message){
    if(closed)return;
    closed=true;
    for(const stop of stops.splice(0))stop();
    if(layer.open)layer.close();
    layer.remove();style.remove();onClose?.();
    if(!scope.closed&&trigger.isConnected&&!trigger.hidden)trigger.focus({preventScroll:true});
    if(message&&!scope.closed)shell.notify(message);
  }
  function submit(){
    if(submitting||!valid()||save.disabled)return;
    const raw=name.value.trim();
    if(!raw||names.includes(raw)){name.focus();name.select();return;}
    submitting=true;
    const success=layouts.fromStarter(raw,selected.id,selected);
    if(!success){
      submitting=false;
      if(!valid()){end('布局已变更，未覆盖已有内容。');return;}
      text(explain,'最多可保存 12 个自定布局，请先腾出位置。');
      return;
    }
    end(layouts.status().saved?'已切换到“'+raw+'”，可撤销。':'当前布局仅在本页生效。');
  }
  function pick(template){
    if(!valid())return;
    const strip=template.id==='strip';
    if(!drafts.has(template.id)){
      const choices=available(template);
      drafts.set(template.id,{id:template.id,right:hudSide()==='left',brief:false,bottom:false,edgeValue:true,
        ...(strip?{fields:choices.slice(0,4)}:{windows:choices})});
    }
    selected=drafts.get(template.id);
    if(!modified)name.value=starterName(template.name,names);
    options.clear();content.replaceChildren();
    for(const key of template.windows||starterFields){
      const caption=strip?itemName(key):TITLES[key];
      const node=button(caption,()=>{
        if(!valid())return;
        const chosen=selected.fields||selected.windows;
        const at=chosen.indexOf(key);
        if(at>=0){if(chosen.length<=1)return;chosen.splice(at,1);}
        else if(chosen.length<6)chosen.push(key);
        paint();
      });
      node.dataset.starterEntry=key;
      options.set(key,node);content.append(node);
    }
    layer.dataset.kind=template.id;
    paint();
  }
  function updateName(){
    const raw=name.value.trim(),duplicate=names.includes(raw);
    const home=state.auto?modeLabel(state.environment):'所有玩法';
    text(explain,!raw?'请输入布局名称。':duplicate?'已经有同名布局，请换个名字。':!state.saved?'不写入存储，仅本页可用。':
      '用于'+home+'，原布局保留。');
    name.setAttribute('aria-invalid',String(!raw||duplicate));
    save.disabled=!raw||duplicate||!(selected.fields||selected.windows).length;
  }
  function paint(){
    if(!selected)return;
    const strip=!!selected.fields,entries=selected.fields||selected.windows;
    for(const [id,button] of tabs)pressed(button,id===selected.id);
    for(const [key,node] of options){
      const has=entries.includes(key),ready=readyFor(selected,key);
      pressed(node,has);
      node.disabled=!ready||!has&&entries.length>=6;
      node.setAttribute('aria-disabled',String(node.disabled||has&&entries.length===1));
      node.title=!ready?'需要启用相应插件':has&&entries.length===1?'至少保留一项':
        !has&&entries.length>=6?'最多选择六项':(has?'移除':'添加')+node.textContent;
    }
    side(selected.right?'right':'left');
    height(selected.bottom?'bottom':'top');
    density(selected.brief?'brief':'all');
    badge(selected.edgeValue?'number':'name');
    hidden(setup.children[1],!strip);
    hidden(setup.children[2],strip||selected.id==='edges');
    hidden(setup.children[3],selected.id!=='edges');
    const ledger=entries.length===1&&entries[0]==='ledger';
    for(const b of setup.children[2].children)b.disabled=ledger;
    text(prompt,strip?'选数字':'选信息窗');
    text(note,strip?entries.length+' / 6 · 按点选顺序排列':selected.id==='edges'?'点边缘标签展开':'可随时单独关闭');
    preview.draw(selected,hudSide());updateName();
  }
  for(const template of starters){
    const node=button('',()=>pick(template));
    const copy=el('span');copy.append(el('strong','',template.name),el('small','',template.detail));
    node.append(glyph(template.icon),copy);
    node.dataset.starter=template.id;
    node.disabled=!available(template).length;
    if(node.disabled)label(node,template.name+' · 请先启用对应插件');
    tabs.set(template.id,node);list.append(node);
  }
  const recommended=state.environment==='hall'?'spending':'strip';
  const first=starters.find(t=>t.id===recommended&&available(t).length)||starters.find(t=>available(t).length);
  if(!first){shell.notify('请先启用信息窗对应的插件。');return;}
  name.oninput=()=>{modified=true;updateName();};
  name.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();submit();}};
  layer.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!e.isComposing){e.preventDefault();end();}
  });
  layer.addEventListener('cancel',e=>{e.preventDefault();end();});
  layer.addEventListener('close',()=>end());
  for(const type of ['keydown','keyup','keypress','pointerdown','pointermove','pointerup','click','dblclick','wheel','touchstart','touchmove','touchend'])
    layer.addEventListener(type,e=>e.stopPropagation());
  shell.shadow.append(style,layer);
  try{layer.showModal();}catch{end('当前浏览器无法预览模板，可用另存布局。');return;}
  pick(first);
  tabs.get(first.id).focus({preventScroll:true});
  stops.push(info.subscribe((key,reason)=>{
    if(closed||submitting)return;
    if(!valid()||reason==='removed'||reason==='registered'){
      end(state.account===info.owner()?'当前布局或插件已切换，未保存预览。':undefined);return;
    }
    preview.render(key);
  }));
  const resize=()=>{if(valid())preview.draw(selected,hudSide());};
  win.addEventListener('resize',resize);stops.push(()=>win.removeEventListener('resize',resize));
  return ()=>end();
}
