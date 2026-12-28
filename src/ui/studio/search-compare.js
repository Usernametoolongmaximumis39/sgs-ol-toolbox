import {pressed,text} from './controls.js';
import {FIELDS,validField} from './metrics.js';
import {selectionStop} from './search-keys.js';

const families={name:'牌名',suit:'花色',number:'点数'};
const quick=['桃','闪','杀','酒','无懈可击'];
const suits=['黑桃','红桃','梅花','方块'];
const pips=['A','2','3','4','5','6','7','8','9','10','J','Q','K'];
const plain=label=>label.replace(/^[♠♥♣♦]\s*/,'');
const supported=(group,name)=>FIELDS.includes(group+':'+name);

// Preview the typed fields directly. A card name supplied by the current
// deck is a label, never a second search command or a CSS selector.
export function handoffFor(source,draft,mode) {
  const group=draft.group,wanted=[...draft.selected[group]];
  const display=(group==='name'?'':families[group])+wanted.join('、')+(mode==='bar'?'放进自选栏':'放到副屏');
  const item={kind:'deck',group,wanted,order:wanted.map((_,i)=>i),bar:mode==='bar',
    separate:mode==='monitor',total:false,mixed:false,rank:0};
  return {source,draft,display,item};
}

export function deckChoices(ctx,ui,item,{live,badge,actions,tools,more}){
  const {el,button,setQuery,compare}=ui;
  const dial=el('div','sq-switch'),dimensions=el('div','sq-dimensions'),frequent=el('div','sq-frequent');
  const picker=el('section','sq-compare'),readout=el('small','sq-badge sq-picked');
  const toggle=button('',()=>activate(!active),'sq-mode');
  const normal=[frequent,live,badge,actions,tools,more,compare.bar].filter(Boolean);
  let active=false,draft=compare.draft;
  const groups=new Map();
  const group=()=>active?draft.group:item.group;
  const checked=()=>draft.selected[group()];
  const selected=()=>[...checked()];
  const accessible=(node,label)=>{
    node.setAttribute('role','group');
    node.setAttribute('aria-label',label);
  };
  accessible(dimensions,'按什么查看未见牌');
  accessible(frequent,'只看一种牌');
  accessible(picker,'多选未见牌');
  readout.setAttribute('role','status');
  badge.parentElement.classList.add('sq-deck-title');

  function updateDimensions(){
    for(const node of dimensions.children)pressed(node,node.dataset.sqChoice===group());
    selectionStop(dimensions);
  }
  for(const [id,name] of Object.entries(families)){
    const query='按'+name+'看未见牌';
    const node=button(name,()=>{
      if(!active){setQuery(query,false,node);return;}
      if(id===group())return;
      draft.group=id;
      updateDimensions();
      update();
    },'sq-choice');
    node.dataset.sqChoice=id;
    node.title=query;
    node.setAttribute('aria-label',query);
    dimensions.append(node);
  }
  for(const [i,name] of quick.entries()){
    const node=button(name==='无懈可击'?'无懈':name,()=>setQuery(name,false,node),'sq-choice');
    node.dataset.sqChoice='card'+i;
    node.title='查未见的'+name;
    node.setAttribute('aria-label',node.title);
    pressed(node,item.group==='name'&&item.wanted.length===1&&item.wanted[0]===name);
    frequent.append(node);
  }
  selectionStop(frequent);

  const grid=el('div','sq-multi-grid'),extra=el('details','sq-inspect'),moreGrid=el('div','sq-multi-grid');
  const extraTitle=el('summary'),note=el('p','sq-note'),commands=el('div','sq-actions'),line=el('div','sq-multi-head');
  const clear=button('清空所选',()=>{
    const focused=clear.matches(':focus');
    checked().clear();update();
    if(focused)grid.firstElementChild?.focus({preventScroll:true});
  },'sq-link');
  const preview=(kind,caption,icon)=>{
    const node=button(caption,()=>{
      if(!active||node.disabled)return;
      compare.preview(draft,kind);
    },'sq-action',icon);
    node.dataset.sqPreview=kind;
    commands.append(node);
    return node;
  };
  const bar=preview('bar','预览自选栏','pin');
  const detached=ctx.monitor&&preview('monitor','预览副屏','windows');
  line.append(readout,clear);
  badge.after(line);
  extra.append(extraTitle,moreGrid);
  picker.append(grid,commands,note,extra);
  dial.append(dimensions,frequent,toggle,picker);

  function build(source){
    const id=group();
    const choices=id==='name'?quick:id==='number'?pips:suits;
    // Initial non-standard cards stay in the main list when deselected.
    // Further choices never move under the pointer when their state changes.
    const main=Array.from(new Set([...choices,...draft.initial[id]]));
    const remaining=id==='name'?source.map(row=>plain(row.label))
      .filter(name=>!main.includes(name)&&validField(id+':'+name)).sort():[];
    if(picker.dataset.group!==id)extra.open=false;
    extra.hidden=!remaining.length;
    text(extraTitle,'其他牌名 · '+remaining.length);
    picker.dataset.group=id;
    function fill(host,names,cols){
      const signature=JSON.stringify([id,names]);
      if(groups.get(host)?.signature===signature)return;
      const cells=[];
      host.style.setProperty('--sq-cols',String(cols));
      accessible(host,'选择'+families[id]);
      const nodes=names.map(name=>{
        const b=button('',()=>{
          if(!active||id!==group()||!b.isConnected)return;
          const set=checked();
          if(set.has(name))set.delete(name);else set.add(name);
          update();
        },'sq-multi-key');
        const caption=el('span','',name),value=el('b');
        b.append(caption,value);
        cells.push({name,b,caption,value});
        return b;
      });
      groups.set(host,{signature,cells});
      host.replaceChildren(...nodes);
    }
    fill(grid,main,id==='number'?5:id==='suit'?2:main.some(name=>name.length>4)?2:3);
    fill(moreGrid,remaining,2);
  }

  function update(){
    if(!active||!ui.valid())return;
    const id=group(),data=ctx.info.read('deck',id);
    const rows=data.status==='ok'?(data.rows||[]):[];
    build(rows);
    const lookup=new Map(rows.map(row=>[plain(row.label),row]));
    const picked=selected();
    const unavailable=picked.some(name=>!supported(id,name)&&!lookup.has(name));
    const count=picked.length,invalid=!count||count>6||unavailable;
    const prefix=data.complete?'':'≤';
    for(const {cells} of groups.values())for(const {name,b,caption,value} of cells){
      const row=lookup.get(name),display=row?.label||name;
      const number=row?prefix+row.unseen:'—';
      const position=picked.indexOf(name);
      const hint=display+' · '+(row?'未见 '+number+' / '+row.total+' 张':'尚无本局读数')+(position<0?'':' · 已选第 '+(position+1)+' 项');
      if(b.title!==hint)b.title=hint;
      if(b.getAttribute('aria-label')!==hint)b.setAttribute('aria-label',hint);
      b.toggleAttribute('data-red',/^[♥♦]/.test(display));
      const chosen=checked().has(name);
      if(b.getAttribute('aria-pressed')!==String(chosen))pressed(b,chosen);
      text(caption,display);
      text(value,number);
    }
    text(readout,'已选 '+count+'/6');
    clear.title='清除所选'+families[id];
    clear.setAttribute('aria-label',clear.title);
    clear.disabled=!count;
    bar.disabled=invalid||!ctx.bars?.read();
    if(detached)detached.disabled=invalid;
    const pending=data.status!=='ok'?ctx.reading('deck',data,{group:id,favorites:[]}).note:'';
    const tip=count>6?'最多预览 6 项，请取消部分选择。':unavailable?'所选项尚无牌表，暂不能预览。':
      pending||(!data.complete?'记录不全，≤ 表示未见上限。':'未见牌可能在他人手中。');
    text(note,tip);
  }

  function activate(on){
    active=on;
    if(active&&!draft){
      const initial={name:[],suit:[],number:[],[item.group]:item.wanted.slice()};
      draft={group:item.group,initial,selected:Object.fromEntries(Object.entries(initial).map(([id,names])=>[id,new Set(names)]))};
    }
    for(const node of normal)node.hidden=active;
    picker.hidden=line.hidden=!active;
    text(toggle,active?'返回':'多选');
    toggle.title=active?'返回原查询':'多选牌名、花色或点数';
    toggle.setAttribute('aria-label',toggle.title);
    toggle.setAttribute('aria-expanded',String(active));
    compare.changed(active?draft:undefined);
    updateDimensions();
    update();
  }
  activate(!!draft||item.compare===true);
  ui.listen('deck',update);
  return dial;
}
