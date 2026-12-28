import {label,text,attr,hidden} from './controls.js';
import {fieldNames,validField} from './metrics.js';
import {TITLES} from './layouts.js';
import {inLobby,openPrep} from './deck-prep.js';

// Exactly the same identifiers as the live windows and the bar editor.
// Unknown values are only placeholders. No synthetic balance or win rate.
export function previewFigures(key,view){
  if(view?.status!=='ok')return [];
  let cells=view.cells.map(c=>{
    const id=key==='deck'?view.group+':'+c.name:key==='ledger'?
      c.primary?'ledger:expense':'ledger:income':c.id;
    return {...c,id};
  }).filter(c=>validField(c.id));
  if(key==='assets')cells=cells.filter(c=>c.marked).concat(cells.filter(c=>!c.marked));
  const names=fieldNames(cells.map(c=>c.id));
  return cells.map((cell,i)=>({...cell,name:names[i]}));
}

// The user can lift one value without having to put the whole window over
// the game first. Keep every live button bound to the same field throughout
// a gesture and preserve the current page when a number changes.
export function metricPreview(ctx,key,container,valid,clean){
  const {ui,bars,info}=ctx,{el,button,icon}=ui;
  const root=el('div','st-digits');
  root.setAttribute('role','group');
  root.setAttribute('aria-label',TITLES[key]+'数字');
  const strip=el('div','st-digits-line'),top=el('div','st-digits-tip');
  const note=el('span','','点选或拖出数字');
  const pager=el('div','st-digits-pager'),step=el('span');
  const back=icon('上一页数字','back',()=>turn(-1));
  const next=icon('下一页数字','next',()=>turn(1));
  pager.append(back,step,next);
  step.setAttribute('aria-live','polite');
  top.append(note,pager);
  const empty=el('div','st-digits-empty'),hint=el('span');
  empty.append(hint);
  const prepare=key==='deck'&&ui.action('选下局关注牌','cards',()=>{if(valid())openPrep(ctx);},'st-digits-prep');
  if(prepare)empty.append(prepare);
  root.append(top,strip,empty);
  root.hidden=true;
  container.append(root);
  const capacity=key==='assets'||key==='ledger'?2:3;
  const slots=new Map();
  let index=0,items=[],signature,layout,order=[];
  function clear(){
    for(const {stop} of slots.values())stop();
    slots.clear();
    strip.replaceChildren();
  }
  function open(id){
    if(!valid()||!slots.has(id)||root.hidden||container.hidden||!info.has(key))return;
    bars.add([id],undefined,undefined,{keepFocus:true});
  }
  function slot(id){
    const node=button('',()=>open(id),'st-digit');
    node.dataset.figure=id;
    node.setAttribute('aria-keyshortcuts','Shift+Enter');
    const name=el('span'),value=el('b');
    node.append(name,value,ui.glyph('focus'));
    const stop=bars.makeDraggable(node,()=>slots.has(id)&&!root.hidden&&!container.hidden?id:null);
    return {node,stop,name,value};
  }
  function draw(){
    const total=Math.ceil(items.length/capacity);
    index=Math.max(0,Math.min(index,total-1));
    hidden(pager,total<=1);
    if(back.disabled!==(index===0))back.disabled=index===0;
    if(next.disabled!==(index+1>=total))next.disabled=index+1>=total;
    text(step,total>1?(index+1)+' / '+total:'');
    const shown=items.slice(index*capacity,(index+1)*capacity);
    const keep=new Set(shown.map(c=>c.id));
    for(const [id,item] of slots){
      if(keep.has(id))continue;
      item.stop();item.node.remove();slots.delete(id);
    }
    for(const [i,c] of shown.entries()){
      let entry=slots.get(c.id);
      if(!entry){entry=slot(c.id);slots.set(c.id,entry);}
      const {node,value,name}=entry;
      text(name,c.name);
      text(value,String(c.value));
      const size=String(c.value).length;
      attr(node,'data-font',size>=12?'long':size>=8?'small':size>=5?'middle':'normal');
      attr(node,'data-tone',c.id==='ledger:income'?'plus':c.id==='ledger:expense'?'minus':'');
      const data=c.hint||c.name+' '+c.value+(key==='deck'?' / '+c.total+' 张':'');
      const single=bars.standalone(c.id);
      node.toggleAttribute('data-standalone',single);
      label(node,data+(single?' · 已单独显示，点击定位':' · 点击单独显示，或拖入自选栏'));
      if(strip.children[i]!==node)strip.insertBefore(node,strip.children[i]||null);
    }
    if(strip.style.getPropertyValue('--digits')!==String(capacity))strip.style.setProperty('--digits',capacity);
  }
  function turn(delta){
    if(!valid())return;
    const focus=root.getRootNode().activeElement;
    index+=delta;draw();
    if(focus===next&&next.disabled)back.focus({preventScroll:true});
    else if(focus===back&&back.disabled)next.focus({preventScroll:true});
  }
  clean.push(clear);
  return (visible,view,brief)=>{
    if(!visible){
      if(!root.hidden){clear();root.hidden=true;items=[];}
      return;
    }
    root.hidden=false;
    const current=info.layouts.status().key;
    const incoming=previewFigures(key,view),token=JSON.stringify(incoming.map(c=>c.id).sort());
    if(signature!==token||layout!==current){
      signature=token;index=0;layout=current;order=incoming.map(c=>c.id);
      items=incoming;
    }else{
      const updated=new Map(incoming.map(c=>[c.id,c]));
      items=order.map(id=>updated.get(id));
    }
    hidden(top,!items.length);hidden(strip,!items.length);hidden(empty,!!items.length);
    if(!items.length){
      const ready=!!prepare&&inLobby(info)&&view?.status==='unknown';
      if(prepare)hidden(prepare,!ready);
      text(hint,ready?'开局时自动更新':view?.note||brief||'等待本机数据');
      if(slots.size)clear();
      return;
    }
    text(note,view.partial?'有记录缺口':key==='deck'&&!view.complete?'未见数为上限':'点选或拖出数字');
    draw();
  };
}
