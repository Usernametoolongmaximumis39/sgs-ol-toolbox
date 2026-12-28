import {KEYS,TITLES,clamp,windowIcon} from './layouts.js';
import {windowKey} from './launch-library.js';
import {itemName} from './metrics.js';
import {availableShortcut,partKey} from './shortcuts.js';
import {label,pressed,text} from './controls.js';
import styles from './compact.css';
import {arrangeDesktop} from './arranger.js';

// Explicitly opened and anchored outside the clipped shell. No global hotkeys.
export function quickDock(ctx,getFavorites) {
  const {win,shell,scope,desk,ui,info,floating,bars,viewport}=ctx;
  const {shadow,host}=shell,{el,icon,action}=ui;
  const trigger=icon('快捷操作','home',()=>popup.hidden?show():close());
  trigger.dataset.quickDock='';
  trigger.setAttribute('aria-expanded','false');
  const popup=el('section','st-dock');
  popup.hidden=true;popup.id='sgs-st-dock';popup.setAttribute('aria-label','快捷操作');
  trigger.setAttribute('aria-controls',popup.id);
  const style=el('style','',styles);
  shadow.querySelector('.compact-actions').prepend(trigger);
  shadow.append(style,popup);
  const title=el('div','st-dock-head');
  const search=icon('找功能','search',()=>navigate('search'));
  let closeDesktop;
  const arrange=icon('整理桌面','layout',()=>{
    if(!check())return;
    close();closeDesktop?.();
    closeDesktop=arrangeDesktop(ctx,trigger,null,tab=>desk.open('widgets',{tab}),()=>{closeDesktop=undefined;});
  });
  arrange.dataset.dockArrange='';
  title.append(el('strong','','快捷操作'),search,arrange,icon('关闭快捷操作','close',()=>close(true)));
  scope.add(()=>closeDesktop?.());
  const controls=el('div','st-dock-windows'),shortcuts=el('div','st-dock-shortcuts'),custom=el('div','st-dock-bars');
  const foot=el('div','st-dock-foot');
  foot.append(action('常用','star',()=>navigate('home')),action('布局','layout',()=>navigate('widgets',{tab:'layout'})),action('自选栏','plus',()=>navigate('widgets',{tab:'bars'})));
  popup.append(title,controls,custom,shortcuts,foot);
  let account,stop,off,offParts,observer,positionFrame;
  const live=()=>!scope.closed&&!popup.hidden&&host.hasAttribute('data-collapsed')&&account===info.owner();
  const check=()=>live()&&!info.layouts.sync();
  function navigate(key,args){if(!check())return;close();desk.open(key,args);}
  function close(focus=false) {
    if(popup.hidden)return;
    stop?.();off?.();offParts?.();observer?.disconnect();observer=null;
    ctx.shortcutsChanged.delete(render);ctx.registryChanged.delete(render);
    win.removeEventListener('pointerdown',outside,true);
    popup.hidden=true;trigger.setAttribute('aria-expanded','false');
    if(positionFrame)win.cancelAnimationFrame(positionFrame);
    positionFrame=0;
    custom.replaceChildren();shortcuts.replaceChildren();
    delete custom.dataset.key;delete shortcuts.dataset.key;
    if(focus)trigger.focus({preventScroll:true});
  }
  function outside(e){
    const path=e.composedPath();
    if(!path.includes(popup)&&!path.includes(trigger))close();
  }
  function place(){
    positionFrame=0;
    if(!live()){close();return;}
    const bounds=viewport(win),bar=host.getBoundingClientRect();
    const below=bounds.y+bounds.height-bar.bottom,above=bar.top-bounds.y;
    const bottom=below>=above||below>320;
    popup.style.maxHeight=Math.max(80,Math.floor((bottom?below:above)-12))+'px';
    const size=popup.getBoundingClientRect();
    popup.style.left=clamp(bar.right-size.width,bounds.x+4,bounds.x+bounds.width-size.width-4)+'px';
    popup.style.top=(bottom?bar.bottom+5:bar.top-5-size.height)+'px';
  }
  function position(){
    if(!popup.hidden&&!positionFrame)positionFrame=win.requestAnimationFrame(place);
  }
  const buttons=KEYS.map(key=>{
    const btn=action(TITLES[key],windowIcon(key),()=>{
      if(!check())return;
      const item=info.layouts.get(key);
      if(item.open&&!item.edge)info.update(key,{open:false});
      else if(info.has(key))info.update(key,{open:true,edge:false});
      else navigate('widgets',{key});
    });
    btn.dataset.quickWindow=key;btn.append(el('small'));controls.append(btn);
    return btn;
  });
  function render(){
    if(!live()){close();return;}
    for(const [i,key] of KEYS.entries()){
      const item=info.layouts.get(key),btn=buttons[i];
      const status=item.open?(item.edge?'已收边':'已显示'):info.has(key)?'未显示':'未启用';
      pressed(btn,item.open&&!item.edge);label(btn,TITLES[key]+' · '+status);
      text(btn.lastChild,status);
    }
    const rows=bars.read()||[];
    const token=JSON.stringify(rows.map(r=>[r.id,r.fields]));
    if(token!==custom.dataset.key){
      custom.dataset.key=token;
      custom.replaceChildren(...rows.map(r=>{
        const btn=action(r.fields.map(itemName).join(' · '),'pin',()=>{
          if(!check())return;
          const row=bars.read()?.find(item=>item.id===r.id);
          if(row)bars.update(r.id,{hidden:!row.hidden});
        });
        btn.append(el('small'));return btn;
      }));
    }
    for(const [i,btn] of [...custom.children].entries()){
      const on=!rows[i].hidden;pressed(btn,on);
      text(btn.lastChild,on?'显示':'隐藏');
      btn.title=btn.querySelector('span').textContent;
    }
    const favorites=getFavorites(ctx);
    const active=new Map(ctx.manager.list().map(i=>[i.id,i]));
    const floated=floating.list();
    // A favorite that is already the visible control has a single row.
    // Keep other favorites from the same plugin available for adding.
    const visible=new Set([...KEYS.map(windowKey),...floated.flatMap(x=>[x.id,...x.parts.map(partKey)])]);
    const items=[...floated,...favorites.filter(id=>!visible.has(id)).map(id=>availableShortcut(ctx,id,active)).filter(Boolean)];
    const key=JSON.stringify(items.map(x=>[x.id,x.name,x.detail,!!x.category,!!x.minimized,x.openCategory,x.unavailable]));
    if(key!==shortcuts.dataset.key){
      shortcuts.dataset.key=key;
      shortcuts.replaceChildren(...items.map(item=>{
        const open=action(item.category?item.caption:item.name,item.icon||'windows',()=>{
          if(!check())return;
          close();
          if(item.part){ctx.parts.open(item.part.key);return;}
          if(item.category){floating.focus(item.id);return;}
          const category=item.openCategory||item.categories?.[0];
          if(floating.canOpen(item.id,category)){
            floating.open(item.id,category);
            if(floating.has(item.id,category)&&!host.hasAttribute('data-collapsed'))shadow.querySelector('[data-collapse]').click();
          }else if(!shell.showPlugin(item.id,category))shell.notify('当前场景暂时无法使用。');
        });
        const actionLabel=item.unavailable?'待切换':item.category?(item.minimized?'展开':'定位'):item.part?'组件':
          floating.canOpen(item.id,item.openCategory||item.categories?.[0])?'浮窗':'面板';
        open.append(el('small','',actionLabel));
        if(item.unavailable){
          open.disabled=true;label(open,item.name+' · '+item.unavailable);
        }
        else if(item.category)label(open,(item.minimized?'展开':'定位')+item.detail);
        else label(open,item.name+' · '+actionLabel+'打开');
        return open;
      }));
    }
    position();
  }
  function show() {
    if(scope.closed||!host.hasAttribute('data-collapsed')||info.layouts.sync())return;
    account=info.owner();popup.hidden=false;trigger.setAttribute('aria-expanded','true');
    stop=info.subscribe((_,reason)=>{if(!['day','data','choice','pair','deal','leave'].includes(reason))render();});
    off=floating.subscribe(render);
    offParts=ctx.parts?.subscribe(render);
    ctx.shortcutsChanged.add(render);ctx.registryChanged.add(render);
    win.addEventListener('pointerdown',outside,true);
    observer=new win.MutationObserver(()=>{if(!live())close();else position();});
    observer.observe(host,{attributes:true,attributeFilter:['style','data-collapsed','data-edge-hidden']});
    // Fix the first hit targets before focus, even if the next touch comes
    // before the first animation frame.
    render();
    if(positionFrame)win.cancelAnimationFrame(positionFrame);
    place();search.focus({preventScroll:true});
  }
  scope.listen(popup,'keydown',event=>{
    if(event.key==='Escape'){event.stopPropagation();event.preventDefault();close(true);}
  });
  scope.listen(win,'resize',position);
  scope.listen(win,'blur',()=>close());
  scope.add(()=>{close();popup.remove();trigger.remove();style.remove();});
}
