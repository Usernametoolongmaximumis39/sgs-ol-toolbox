import {attr,label,text} from './controls.js';
import {boundsFor} from './floating-geometry.js';
import {maxTabs} from './floating-tab-record.js';
import {tabDrag} from './floating-tab-drag.js';

const preventScroll={preventScroll:true};
// Only abbreviate known names in narrow tab strips. Accessible names and
// hover text always retain the full plugin or component.
const brief=new Map([
  ['明牌不透明度','不透明度'],['出杀与牌堆','出杀牌堆'],['本回合弃牌','回合弃牌'],
  ['过滤出货通知','出货过滤'],['领取与跳过','领取选择'],['可辅助技能','辅助技能'],
  ['好友与聊天','好友聊天'],['自定义背景','游戏背景'],['出框与胜率统计','出框胜率'],
  ['显示技能次数','技能次数'],['音乐与配音','音乐配音'],['资料与将池','资料将池'],
  ['卡面卡背拓展','卡面卡背'],['三国斗地主','斗地主'],['流彩主题包','流彩主题']
]);

// Each shadow has its own navigation. A page switch only changes which host
// is visible. Never carry styles, rendered controls or an editor into another
// plugin's shadow, even for a frame that installs its own document listeners.
export function tabControls(ctx,id,{host,bar,move,content,identity},actions){
  const {ui,win}=ctx,{el,button,icon,glyph}=ui;
  const tabs=el('nav','st-float-tabs');
  const drag=tabDrag(ctx,host,tabs,id,actions);
  tabs.setAttribute('role','tablist');
  tabs.setAttribute('aria-label','浮窗页签');
  tabs.hidden=true;
  bar.after(tabs);
  let triggerIcon=identity;
  const toggle=icon('合并浮窗',triggerIcon,()=>menu?close(true):show());
  toggle.dataset.floatMenu='';
  toggle.setAttribute('aria-haspopup','dialog');
  toggle.setAttribute('aria-expanded','false');
  toggle.hidden=true;
  move.before(toggle);
  let menu,selected,shown,placement,compactAccess=false;
  const current=()=>host.isConnected&&!host.hidden&&!toggle.hidden&&actions.valid(id);
  const outside=e=>{
    if(menu&&!e.composedPath().includes(menu)&&!e.composedPath().includes(toggle))close();
  };
  const dismiss=()=>close();
  const resize=()=>close(menu?.contains(host.shadowRoot.activeElement));
  function close(focus=false){
    if(!menu)return;
    win.removeEventListener('pointerdown',outside,true);
    win.removeEventListener('focusin',outside,true);
    win.removeEventListener('resize',resize);
    win.removeEventListener('blur',dismiss);
    host.removeAttribute('data-float-menu-open');
    menu.remove();menu=placement=undefined;
    attr(toggle,'aria-expanded',false);
    if(focus&&current())toggle.focus(preventScroll);
    actions.updateFolded();
  }
  function keepVisible(body,node){
    const outer=body.getBoundingClientRect(),inner=node.getBoundingClientRect();
    if(inner.bottom>outer.bottom-3)body.scrollTop+=Math.ceil(inner.bottom-outer.bottom+3);
    else if(inner.top<outer.top+3)body.scrollTop-=Math.ceil(outer.top-inner.top+3);
  }
  function arrange(){
    if(!menu)return;
    const body=menu;
    const b=boundsFor(ctx.viewport(win)),rect=bar.getBoundingClientRect();
    // Pinch zoom and the on-screen keyboard can move a fixed title without
    // firing window.resize. Keep this same dialog, focus and scroll owner.
    const key=[b.x,b.y,b.width,b.height,rect.left,rect.top,rect.width,rect.height].join('|');
    if(placement===key)return;
    placement=key;
    const focused=host.shadowRoot.activeElement;
    const retain=body.contains(focused)&&focused.offsetTop+focused.offsetHeight>body.scrollTop&&
      focused.offsetTop<body.scrollTop+body.clientHeight;
    body.removeAttribute('data-compact');
    const right=b.x+b.width,bottom=b.y+b.height,gap=4;
    body.style.width=Math.min(Math.max(240,rect.width),310,b.width)+'px';
    body.style.maxHeight=b.height+'px';
    if(!body.isConnected)host.shadowRoot.append(body);
    const size=body.getBoundingClientRect();
    const below=bottom-rect.bottom-gap,above=rect.top-b.y-gap;
    const left=rect.left-b.x-gap,after=right-rect.right-gap;
    let x=Math.max(b.x,Math.min(rect.left,right-size.width)),y;
    // The trigger must stay a safe second tap. Clamping a long menu onto
    // the title itself would put Split or Join under the player's finger.
    if(size.height<=below)y=rect.bottom+gap;
    else if(size.height<=above)y=rect.top-size.height-gap;
    else if(Math.max(above,below)<190&&Math.max(left,after)>=size.width){
      x=after>=size.width?rect.right+gap:rect.left-gap-size.width;
      y=Math.max(b.y,Math.min(rect.top,bottom-size.height));
    }else{
      const room=Math.max(above,below);
      body.toggleAttribute('data-compact',room<155);
      body.style.maxHeight=Math.max(0,Math.floor(room))+'px';
      y=above>below?rect.top-gap-body.getBoundingClientRect().height:rect.bottom+gap;
    }
    body.style.left=x+'px';body.style.top=y+'px';
    if(retain)keepVisible(body,focused);
  }
  function show(){
    if(!current()||ctx.info.layouts.sync())return;
    // Freeze the list for the lifetime of this menu. The operation itself
    // checks the original frame again before attempting to reveal it.
    const {group,choices,full,otherGroup,locked,covered}=actions.choices(id);
    const folded=host.hasAttribute('data-float-minimized');
    if(folded&&!covered.length){access(false);return;}
    const body=menu=el('section','st-float-menu');
    body.setAttribute('role','dialog');
    const switchOnly=folded||locked&&covered.length;
    const title=switchOnly?'切换浮窗':group?'管理页签':'合并浮窗';
    body.setAttribute('aria-label',title);
    const heading=el('div','st-float-menu-head');
    const exit=icon('关闭菜单','close',()=>close(true));
    heading.append(el('strong','',title),exit);
    body.append(heading);
    const command=(target,caption,iconName,act)=>{
      const node=button('',()=>{
        if(body!==menu||!node.isConnected||!current()||ctx.info.layouts.sync())return;
        close();
        act();
      });
      node.dataset.floatAction=target;
      node.append(glyph(iconName),el('span','',caption));
      body.append(node);
      return node;
    };
    if(!folded&&!locked&&group){
      const tools=el('div','st-float-menu-tools');
      const active=group.ids.indexOf(id);
      tools.append(command('split','拆出当前页','split',()=>actions.split(id)));
      for(const [step,caption,iconName] of [[-1,'左移','back'],[1,'右移','next']]){
        const target=group.ids[active+step];
        const node=command(iconName,caption,iconName,()=>actions.reorder(id,id,target));
        label(node,'将当前页签'+caption);node.disabled=!target;
        tools.append(node);
      }
      body.append(tools);
    }
    const locate=target=>{
      const node=command('locate',target.caption,'focus',()=>actions.locate(target));
      node.dataset.floatLocate=target.id;
      node.append(el('small','',target.count>1?target.count+' 页':'定位'));
      label(node,'切换到'+target.detail+'所在的浮窗');
      return node;
    };
    // A hidden standalone may also be a merge destination. Keep its
    // name on a single row with two separate, unambiguous actions.
    const paired=new Set(),separate=[];
    for(const target of covered){
      if(!switchOnly&&choices.some(item=>item.id===target.id))paired.add(target.id);
      else separate.push(target);
    }
    if(separate.length&&!switchOnly)body.append(el('p','','切换到被挡住的窗口'));
    for(const target of separate)locate(target);
    if(!folded&&locked)body.append(el('p','','合并或调整页签请先解除位置锁定。'));
    if(!folded&&!locked){
      if(group?.ids.length===maxTabs)body.append(el('p','','已满 '+maxTabs+' 页。拆出一页后可继续添加。'));
      else if(choices.length){
        const caption=group?'把独立浮窗加入这里':'选择要合并到的浮窗';
        body.append(el('p','',paired.size?group?'定位浮窗或加入本组':'定位浮窗或合并到另一扇窗':caption));
        for(const target of choices){
          const pair=paired.has(target.id);
          const text=pair?(group?'加入':'合并'):target.caption;
          const node=command('join',text,pair?'layers':target.icon,()=>actions.merge(id,target));
          node.dataset.floatJoin=target.id;
          label(node,(group?'加入':'合并到')+target.detail);
          if(pair){
            const row=el('div','st-float-menu-pair');
            row.append(locate(target),node);body.append(row);
          }else if(target.count>1)node.append(el('small','',target.count+' 页'));
        }
      }else if(!group)body.append(el('p','',full?
        '另一扇浮窗已满 '+maxTabs+' 页。请先从那里拆出一页。':
        '没有可合并的浮窗。请先展开另一扇未锁定的浮窗。'));
      else if(otherGroup)body.append(el('p','','移入其他组的页签前，请先从原组拆出。'));
      const tip=el('p','st-float-menu-tip');
      if(group){
        tip.append(el('span','','拖动换序，拖出拆分。触屏先长按。'),
          el('span','','左右键切页，Shift + 左右键换序。'));
      }else tip.textContent='也可以拖住标题，在另一扇窗的标题上稍停，看到“松开合并”后松手。';
      if(group||choices.length)body.append(tip);
    }
    host.setAttribute('data-float-menu-open','');
    arrange();
    attr(toggle,'aria-expanded',true);
    win.addEventListener('pointerdown',outside,true);
    win.addEventListener('focusin',outside,true);
    win.addEventListener('resize',resize);
    win.addEventListener('blur',dismiss);
    function focusItem(node){
      node.focus(preventScroll);
      keepVisible(body,node);
    }
    body.onkeydown=e=>{
      if(e.isComposing||e.defaultPrevented)return;
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(true);return;}
      if(e.repeat&&(e.key==='Enter'||e.key===' ')){e.preventDefault();e.stopPropagation();return;}
      if(e.ctrlKey||e.metaKey||e.altKey)return;
      const buttons=[...body.querySelectorAll('button:not(:disabled)')],n=buttons.indexOf(e.target);
      if(n<0)return;
      let next;
      if(e.key==='ArrowDown'||e.key==='Tab'&&!e.shiftKey)next=(n+1)%buttons.length;
      else if(e.key==='ArrowUp'||e.key==='Tab'&&e.shiftKey)next=(n+buttons.length-1)%buttons.length;
      else if(e.key==='Home')next=0;
      else if(e.key==='End')next=buttons.length-1;
      else return;
      e.preventDefault();
      focusItem(buttons[next]);
    };
    focusItem(body.querySelector('[data-float-action="split"],[data-float-action="join"]')||
      body.querySelector('[data-float-locate]')||exit);
  }
  function keydown(e){
    if(!shown||tabs.hidden||e.defaultPrevented||e.altKey||e.metaKey||e.ctrlKey||e.isComposing)return;
    const inTabs=tabs.contains(e.target),ids=shown.ids,n=ids.indexOf(id);
    if(e.shiftKey){
      if(!inTabs||!['ArrowLeft','ArrowRight'].includes(e.key))return;
      e.preventDefault();e.stopPropagation();
      actions.reorder(id,id,ids[n+(e.key==='ArrowLeft'?-1:1)]);return;
    }
    let index;
    if(e.key==='PageDown'||inTabs&&e.key==='ArrowRight')index=(n+1)%ids.length;
    else if(e.key==='PageUp'||inTabs&&e.key==='ArrowLeft')index=(n+ids.length-1)%ids.length;
    else if(inTabs&&e.key==='Home')index=0;
    else if(inTabs&&e.key==='End')index=ids.length-1;
    else return;
    e.preventDefault();e.stopPropagation();
    actions.select(ids[index]);
  }
  tabs.onkeydown=bar.onkeydown=keydown;
  function paintTrigger(group,visible,folded){
    const jump=folded&&compactAccess;
    const ready=visible||jump;
    if(!ready&&host.shadowRoot.activeElement===toggle&&!host.hidden)move.focus(preventScroll);
    toggle.hidden=!ready;
    host.toggleAttribute('data-float-menu-ready',ready);
    if(!ready)return;
    if(jump&&move.nextSibling!==toggle)move.after(toggle);
    if(!jump&&toggle.nextSibling!==move)move.before(toggle);
    const next=jump&&group?group.ids.length:jump||group?'layers':identity;
    if(next!==triggerIcon){
      triggerIcon=next;
      toggle.replaceChildren(typeof next==='number'?next+' 页':glyph(next));
    }
    label(toggle,jump?'切换到被挡住的浮窗'+(group?' · 当前 '+group.ids.length+' 页':''):
      group?.state.locked?'管理页签 · 位置已锁定':group?'管理页签，可拆出当前页':'合并浮窗');
  }
  function access(needed){
    if(menu||compactAccess===needed||host.hidden||!host.hasAttribute('data-float-minimized'))return;
    compactAccess=needed;
    paintTrigger(shown,false,true);
  }
  function render(group,available){
    drag.cancel();
    const folded=host.hasAttribute('data-float-minimized');
    if(!available||host.hidden||!folded)compactAccess=false;
    const visible=available&&!host.hidden&&!folded;
    if(menu)close(visible&&menu.contains(host.shadowRoot.activeElement));
    paintTrigger(group,visible,folded);
    shown=group;
    tabs.hidden=!group||!visible;
    if(!group||host.hidden){
      if(tabs.childElementCount)tabs.replaceChildren();
      content.removeAttribute('role');content.removeAttribute('id');content.removeAttribute('aria-labelledby');
      selected=null;return;
    }
    content.id='st-current-page';
    content.setAttribute('role','tabpanel');
    content.setAttribute('aria-labelledby','st-current-tab');
    const nodes=[];
    for(const [i,key] of group.ids.entries()){
      const view=actions.describe(key),active=id===key;
      let node=tabs.children[i];
      if(node?.dataset.floatTab!==key){
        node=button('',()=>{
          if(node.isConnected&&!host.hidden&&!tabs.hidden)actions.select(key);
        });
        node.dataset.floatTab=key;
        node.setAttribute('role','tab');
        node.setAttribute('aria-keyshortcuts','ArrowLeft ArrowRight Shift+ArrowLeft Shift+ArrowRight');
        node.append(el('span'));
        if(active){node.id='st-current-tab';node.setAttribute('aria-controls',content.id);}
        drag.attach(node,key);
      }
      node.tabIndex=active?0:-1;
      attr(node,'aria-selected',active);
      label(node,view.detail+' · 第 '+(i+1)+' 页，共 '+group.ids.length+' 页');
      text(node.firstChild,view.short);
      const short=brief.get(view.short);
      if(short){
        if(node.children.length===1)node.append(el('span','st-tab-brief'));
        text(node.lastChild,short);
      }else if(node.children.length>1)node.lastChild.remove();
      node.toggleAttribute('data-tab-long',!!short&&view.short.length>5);
      if(active)selected=node;
      nodes.push(node);
    }
    if(nodes.length!==tabs.childElementCount||nodes.some((node,i)=>tabs.children[i]!==node))tabs.replaceChildren(...nodes);
    tabs.dataset.count=String(nodes.length);
  }
  return {render,arrange,access,close,cancelDrag:drag.cancel,focus:()=>selected?.focus(preventScroll),contains:node=>tabs.contains(node),
    dispose(){drag.cancel();close();tabs.remove();toggle.remove();bar.onkeydown=null;}};
}
