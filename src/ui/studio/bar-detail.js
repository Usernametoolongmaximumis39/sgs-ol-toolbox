import {attr,text} from './controls.js';
import {clamp,TITLES,windowIcon} from './layouts.js';
import {metricOrigin,metricSource,fieldNames} from './metrics.js';
import {clearPosition} from './bar-placement.js';

function description(key,item){
  if(item.value==='—')return item.hint;
  if(key==='deck'&&item.source){
    return item.source+' · 共 '+item.total+' 张，可能含其他人的手牌。'+
      (item.value.startsWith('≤')?'记录不全，只能确认上限。':'');
  }
  if(key==='assets')return item.hint.replace(item.name+' '+item.value+' · ','');
  if(key==='ledger')return '今天在本机已记录的元宝'+item.name+'。'+(item.warning?'记录有缺口。':'');
  if(key==='results'&&item.id!=='results:rate')return '按开局日期统计今天的对局。'+(item.warning?'记录有缺口。':'');
  return item.hint;
}

// A tap or Enter reveals the exact value. Mount outside the flex container
// so that even a long resource name cannot move the remaining counters.
export function barDetail(ctx,{current,standalone,add,order}){
  const {ui,win,info,scope,viewport}=ctx;
  const {el,icon,action}=ui;
  let active;
  function close(focus=false){
    if(!active)return;
    const {cell,board,body}=active;
    active=null;
    order.highlight();
    win.removeEventListener('pointerdown',outside,true);
    win.removeEventListener('focusin',outside,true);
    win.removeEventListener('keydown',escape,true);
    win.removeEventListener('blur',dismiss);
    body.removeEventListener('scroll',position);
    cell.setAttribute('aria-expanded','false');
    cell.removeAttribute('aria-controls');
    board.remove();
    if(focus&&cell.isConnected)cell.focus({preventScroll:true});
  }
  const dismiss=()=>close();
  const outside=e=>{
    if(!active)return;
    const path=e.composedPath();
    if(!path.includes(active.board)&&!path.includes(active.cell))close();
  };
  function escape(e){
    if(active&&e.repeat&&e.key==='Enter'&&e.composedPath().includes(active.board)){
      e.preventDefault();e.stopImmediatePropagation();return;
    }
    if(active&&e.key==='Escape'&&!e.isComposing){
      e.preventDefault();e.stopImmediatePropagation();
      if(active.back)active.back();
      else close(true);
    }
  }
  function live(){
    return active&&active.cell.isConnected&&!active.host.hidden&&current()&&
      active.revision===info.layouts.status().revision;
  }
  function position(){
    if(!live()){close();return;}
    const {cell,board,body,host}=active;
    const target=cell.getBoundingClientRect(),clip=body.getBoundingClientRect();
    if(target.bottom<=clip.top||target.top>=clip.bottom){close();return;}
    const area=viewport(win),bar=host.getBoundingClientRect();
    const size=board.getBoundingClientRect();
    // Keep the detail actions at the same coordinates when switching
    // between neighbouring numbers, including a row of different widths.
    const room=area.y+area.height-bar.bottom,side=area.x+area.width-bar.right;
    const below=room>=size.height+10||room>=bar.top-area.y;
    const lateral=host.hasAttribute('data-stack')&&Math.max(side,bar.left-area.x)>=size.width+10;
    const left=lateral?(side>=size.width+10?bar.right+7:bar.left-size.width-7):bar.x+(bar.width-size.width)/2;
    const top=lateral?bar.y+(bar.height-size.height)/2:below?bar.bottom+7:bar.top-size.height-7;
    const x=clamp(left,area.x+3,area.x+area.width-3-size.width);
    const y=clamp(top,area.y+3,area.y+area.height-3-size.height);
    const point=clearPosition({x,y,width:size.width,height:size.height},area,[bar,ctx.shell.host.getBoundingClientRect()]);
    board.style.left=Math.round(point.x)+'px';board.style.top=Math.round(point.y)+'px';
  }
  function refresh(cell,m){
    if(active?.cell!==cell)return;
    if(!live()){close();return;}
    const {amount,note,key}=active;
    text(amount,m.value);
    text(note,description(key,m));
    attr(amount,'data-size',m.value.length>13?'long':m.value.length>8?'medium':'short');
    amount.toggleAttribute('data-missing',m.value==='—');
  }
  function open(cell){
    const same=active?.cell===cell;
    close();
    if(same||!cell.isConnected||scope.closed||!current()||info.layouts.syncLatest())return;
    const root=cell.getRootNode(),host=root.host,body=cell.parentElement;
    if(host.hidden)return;
    const field=cell.dataset.field,key=metricOrigin(field),m=metricSource(ctx).metric(field);
    const board=el('section','bar-detail');
    const title=key==='core'?'剩余出杀':TITLES[key]+' · '+m.name;
    board.id='bar-reading';board.setAttribute('aria-label',title);board.setAttribute('role','dialog');
    const head=el('header'),heading=el('strong','',title);
    heading.title=title;
    const done=icon('关闭数字详情','close',()=>close(true));
    head.append(ui.glyph(windowIcon(key==='core'?'deck':key)),heading,done);
    const amount=el('strong','bar-number'),note=el('p'),foot=el('footer');
    board.append(head,amount,note,foot);
    const ready=()=>active?.cell===cell&&live()&&!info.layouts.syncLatest();
    const titleAction=key==='core'?'出杀与牌堆':TITLES[key];
    const show=action(titleAction,'pop',()=>{
      if(!ready())return;
      close();
      if(key==='core')ctx.parts.openMany(['cards.slash','cards.pile']);
      else ctx.pin(key);
    });
    show.dataset.barOrigin=key;
    foot.append(show);
    if(body.children.length>1){
      const one=action(standalone(field)?'定位单项':'单独一栏','pin',()=>{
        if(!ready())return;
        close(true);add([field],undefined,undefined,{keepFocus:true});
      });
      one.dataset.barSingle='';
      foot.append(one);
    }
    const from=host.dataset.sgsToolbox.slice(4);
    if(order.options(from,field).length){
      const copy=ui.button('加入另栏',()=>{
        if(!ready()||active.back)return;
        const revision=active.revision;
        const pick=el('div','bar-copy'),top=el('header'),list=el('div','bar-dests');
        const panes=[head,amount,note,foot];
        const back=()=>{
          if(active?.board!==board)return;
          order.highlight();
          active.back=null;pick.remove();
          for(const el of panes)el.inert=false;
          copy.focus({preventScroll:true});
        };
        active.back=back;
        const title='复制「'+m.name+'」到其他栏';
        const heading=el('strong','','复制 · '+m.name);
        heading.title=title;
        pick.setAttribute('role','group');pick.setAttribute('aria-label',title);
        const previous=icon('返回数字详情','back',back);
        const all=order.options(from,field).sort((a,b)=>Number(!!a.change.reason)-Number(!!b.change.reason));
        const available=all.filter(x=>!x.change.reason).length;
        top.append(previous,heading,el('small','',available+'/'+all.length+' 可选'),icon('关闭数字详情','close',()=>close(true)));
        for(const {row,change} of all){
          const line=ui.button('',()=>{
            if(!ready()||change.reason)return;
            close(true);
            order.apply(revision,from,field,row.id);
          });
          const names=fieldNames(row.fields).join(' · ');
          line.dataset.to=row.id;
          // A stationary cursor may already sit over the last row when
          // this menu replaces the footer. Keep the first eligible target
          // highlighted until the user actually moves the pointer.
          line.onpointermove=line.onfocus=()=>order.highlight(row.id);
          line.onpointerleave=()=>order.highlight(list.querySelector('button:focus-visible')?.dataset.to);
          line.disabled=!!change.reason;
          const count=change.reason||row.fields.length+' / 6';
          line.title='第 '+row.id.slice(1)+' 栏 · '+names+' · '+count;
          line.setAttribute('aria-label',line.title);
          line.append(el('small','',row.id.slice(1)),el('span','',names),el('em','',count));
          list.append(line);
        }
        pick.append(top,list);
        board.append(pick);
        (list.querySelector('button:enabled')||previous).focus({preventScroll:true});
        for(const el of panes)el.inert=true;
      });
      copy.dataset.barCopy='';
      copy.title='复制到另一个自选栏，保留原数字';
      foot.append(copy);
    }
    root.append(board);
    active={board,cell,amount,note,key,body,host,revision:info.layouts.status().revision};
    cell.setAttribute('aria-expanded','true');
    cell.setAttribute('aria-controls',board.id);
    refresh(cell,m);position();
    if(!active)return;
    win.addEventListener('pointerdown',outside,true);
    win.addEventListener('focusin',outside,true);
    win.addEventListener('keydown',escape,true);
    win.addEventListener('blur',dismiss);
    body.addEventListener('scroll',position);
    done.focus({preventScroll:true});
  }
  scope.add(dismiss);
  return {open,close,refresh,position};
}
