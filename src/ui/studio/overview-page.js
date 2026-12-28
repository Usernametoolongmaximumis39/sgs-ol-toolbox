import {applyTheme,display,viewFor,windowStyles} from './reading.js';
import {GROUPS,TITLES,windowIcon} from './layouts.js';
import {controls,attr,hidden,label,pressed,text} from './controls.js';
import {boardMenu} from './overview-menu.js';
import {overviewStrip} from './overview-strip.js';
import css from './overview.css';

// Local read-only DOM. No cloning live game content, transfer of input
// handlers, account details, or credentials into the separate window.
export function overviewPage(ctx,target,state,alive){
  const {themes,shell,info}=ctx;
  const doc=target.document;
  doc.title='副屏总览 · 三国杀 OL 工具箱';
  doc.documentElement.lang='zh-CN';
  const ui=controls(doc,ctx);
  const {el,button,glyph,icon}=ui;
  const style=el('style','',windowStyles+css);
  doc.head.append(style);
  const page=doc.body;
  page.className='st-remote ov';
  const header=el('div','ov-head'),title=el('h1');
  title.append(el('span','','副屏'),'总览');
  title.setAttribute('aria-label','副屏总览');
  const brand=el('div','ov-brand');
  brand.append(glyph('layers'),title,el('small','','只读'));
  const layout=icon('显示与顺序','layout',null);
  layout.append(el('span','','内容'));
  layout.dataset.customize='';
  const zoom=button('A+',()=>change('zoom'),'ov-zoom');
  const back=icon('回到总览','back',()=>focus(null));
  back.dataset.overviewReturn='';
  const grid=el('main','ov-grid'),cells=new Map();
  const nav=el('nav','ov-nav');
  nav.setAttribute('aria-label','快速查看，再点一次回到总览');
  header.append(back,brand,zoom,layout);
  page.replaceChildren(header,grid,nav);
  let single=null,beforeScroll=null;
  function valid(){return alive()&&header.isConnected;}
  const menu=boardMenu({ui,doc,trigger:layout,state,change,alive:valid});
  const strip=overviewStrip(ctx,ui,menu.extra,grid,valid);
  function change(action,key,other){
    if(!valid()||!state.change(action,key,other))return false;
    if(action==='reset'||state.current.hidden.includes(single))single=null;
    paint();
    return true;
  }
  function focus(key,fromNav=false){
    if(!valid())return;
    const previous=single;
    if(!previous)beforeScroll={grid:grid.scrollTop,body:target.scrollY,byKey:
      new Map([...cells].map(([id,cell])=>[id,cell.scroll.scrollTop]))};
    single=key===previous?null:key;
    paint();
    if(single){
      grid.scrollTop=0;
      target.scrollTo(0,nav.clientHeight?Math.max(0,grid.offsetTop-header.offsetHeight):0);
      if(!fromNav)cells.get(single).enlarge.focus({preventScroll:true});
    }else if(previous){
      grid.scrollTop=beforeScroll?.grid||0;
      target.scrollTo(0,beforeScroll?.body||0);
      for(const [id,cell] of cells)cell.scroll.scrollTop=beforeScroll?.byKey.get(id)||0;
      if(!fromNav)cells.get(previous).enlarge.focus({preventScroll:true});
    }
  }
  function make(key){
    const name=TITLES[key],card=el('section','ov-card');
    card.dataset.panel=key;
    const jump=button(({deck:'未见',ledger:'元宝',results:'战绩',assets:'余额'})[key],()=>focus(key,true));
    jump.dataset.jump=key;
    const top=el('div','ov-card-head'),heading=el('h2','',name);
    heading.id='ov-'+key;card.setAttribute('aria-labelledby',heading.id);
    const enlarge=icon('单独查看'+name,'expand',()=>focus(key));
    enlarge.dataset.enlarge=key;
    const compact=icon('只看重点','compact',()=>change('brief',key));
    compact.dataset.brief=key;
    top.append(glyph(windowIcon(key)),heading,compact,enlarge);
    const scroll=el('div','ov-scroll');
    scroll.tabIndex=0;
    scroll.setAttribute('role','region');
    scroll.setAttribute('aria-labelledby',heading.id);
    const reading=display(doc,key);
    const tabs=el('div','qd-segments');
    const groups=[['','跟随'],...GROUPS];
    if(key==='deck'){
      tabs.setAttribute('role','group');tabs.setAttribute('aria-label','未见牌统计方式');
      for(const [group,copy] of groups){
        const btn=button(copy,()=>{if(change('group',group))scroll.scrollTop=0;});
        btn.dataset.groupBy=group;
        btn.title=group?'仅在总览按'+copy+'统计':'跟随局内未见牌';
        tabs.append(btn);
      }
      scroll.append(tabs);
    }
    scroll.append(reading.root);
    card.append(top,scroll);
    function hint(){
      card.toggleAttribute('data-more',!card.hidden&&scroll.scrollTop+scroll.clientHeight+5<scroll.scrollHeight);
    }
    const size=target.ResizeObserver?new target.ResizeObserver(hint):null;
    size?.observe(scroll);size?.observe(reading.root);
    scroll.addEventListener('scroll',hint,{passive:true});
    let previous;
    function render(value,brief){
      // "Follow" and a manual group may have the same effective value
      // now, but they must remain distinct after a change in the game.
      const token=JSON.stringify([value,brief,key==='deck'?state.current.group:'']);
      if(previous===token)return;
      previous=token;
      reading.update(value,brief);
      hidden(compact,key==='ledger'||value.status!=='ok');
      const description=brief?'查看全部':'只看重点';
      if(compact.getAttribute('aria-pressed')!==String(brief)){
        compact.replaceChildren(glyph(brief?'full':'compact'));pressed(compact,brief);
      }
      label(compact,name+' · '+description);
      if(key==='deck'){
        hidden(tabs,brief||value.status!=='ok');
        for(const [i,node] of [...tabs.children].entries())pressed(node,groups[i][0]===state.current.group);
      }
    }
    return {card,scroll,render,enlarge,jump,destroy(){
      size?.disconnect();scroll.removeEventListener('scroll',hint);reading.destroy();
    }};
  }
  function draw(key){
    const item=cells.get(key);
    if(!item||item.card.hidden)return;
    const {group,brief}=state.current;
    const view=key==='deck'&&group?
      viewFor(ctx,key,info.read(key,group),{...info.layouts.get(key),group}):viewFor(ctx,key);
    item.render(view,brief.includes(key));
  }
  function paint(){
    const prefs=state.current;
    const visible=prefs.order.filter(k=>!prefs.hidden.includes(k)&&(!single||single===k));
    hidden(nav,prefs.order.length-prefs.hidden.length<2);
    page.toggleAttribute('data-nav',!nav.hidden);
    hidden(back,!single);
    attr(grid,'data-count',visible.length);
    grid.toggleAttribute('data-isolate',!!single);
    attr(page,'data-scale',prefs.zoom);
    text(zoom,['A+','A++','1×'][prefs.zoom]);
    label(zoom,prefs.zoom===2?'恢复原始字号':'放大总览字号');
    let position=0;
    for(const key of prefs.order){
      if(!cells.has(key))cells.set(key,make(key));
      const {card,enlarge,jump}=cells.get(key);
      if(grid.children[position]!==card)grid.insertBefore(card,grid.children[position]||null);
      if(nav.children[position]!==jump)nav.insertBefore(jump,nav.children[position]||null);
      hidden(jump,prefs.hidden.includes(key));
      pressed(jump,single===key);
      label(jump,single===key?'回到总览':'查看'+TITLES[key]);
      position++;
      hidden(card,!visible.includes(key));
      attr(card,'data-index',visible.indexOf(key)+1);
      if(enlarge.getAttribute('aria-pressed')!==String(single===key)){
        enlarge.replaceChildren(glyph(single===key?'windows':'expand'));pressed(enlarge,single===key);
      }
      hidden(enlarge,!single&&visible.length===1);
      label(enlarge,single===key?'回到总览':'单独查看'+TITLES[key]);
      draw(key);
    }
    menu.render();
  }
  function keydown(e){
    if(e.key==='Escape'&&!menu.escape()&&single)focus(null);
  }
  doc.addEventListener('keydown',keydown);
  target.addEventListener('blur',menu.cancel);
  function render(key,reason){
    if(reason==='style'||reason==='open')applyTheme(page,themes,shell);
    strip.render(key,reason);
    if(reason==='open')paint();
    else if(key)draw(key);
    else for(const k of cells.keys())draw(k);
  }
  function dispose(){
    doc.removeEventListener('keydown',keydown);
    target.removeEventListener('blur',menu.cancel);
    strip.dispose();menu.destroy();
    for(const c of cells.values())c.destroy();
    cells.clear();
    doc.title='副屏总览';
    page.replaceChildren(el('p','','此总览已关闭。'));
    target.scrollTo(0,0);
  }
  return {render,dispose};
}
