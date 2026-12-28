import {pressed} from './controls.js';
import {slots} from './rail-model.js';

export function railMenu(ctx,host,shadow,trigger,{state,current,save}){
  const {win,ui,desk,viewport}=ctx,{el,icon,action,segments,toggle}=ui;
  const menu=el('section','rail-menu'),heading=el('div','rail-title'),title=el('strong','', '常用条');
  menu.hidden=true;menu.id='rail-settings';
  menu.setAttribute('role','group');menu.setAttribute('aria-label','常用条设置');
  trigger.setAttribute('aria-controls',menu.id);trigger.setAttribute('aria-expanded','false');
  const closeBtn=icon('收起设置','close',()=>hide(true));
  heading.append(title,closeBtn);
  const direction=segments('方向',[[false,'横排'],[true,'竖排']],state().vertical,vertical=>save({vertical}));
  const display=segments('常用条内容',[[false,'图标'],[true,'实时数字']],state().figures===true,figures=>save({figures}));
  display.title='未见牌、今日元宝、资产余额、今日战绩和剩余出杀可显示读数';
  const quantity=segments('每页最多显示',slots.map(n=>[n,String(n)]),state().slots,slots=>save({slots}));
  const lock=toggle('锁定位置',state().locked,locked=>save({locked}),()=>state()?.locked);
  const footer=el('div','rail-actions');
  const edit=action('整理常用','edit',()=>{
    if(!current())return;
    hide();desk.open('home',{sort:true});
  });
  const remove=action('移除常用条','close',()=>{
    if(!current())return;
    if(save({open:false}))hide();
  });
  footer.append(edit,remove);
  const hint=el('p','rail-cap','每页最多显示');
  menu.append(heading,direction,display,hint,quantity,lock,footer);
  shadow.append(menu);
  function outside(e){
    if(!e.composedPath().includes(host))hide();
  }
  let anchor;
  function hide(focus=false){
    if(menu.hidden)return;
    anchor=undefined;
    menu.hidden=true;
    win.removeEventListener('pointerdown',outside,true);
    win.removeEventListener('focusin',outside,true);
    win.removeEventListener('keydown',escape,true);
    win.removeEventListener('blur',lost);
    trigger.setAttribute('aria-expanded','false');
    if(focus&&!host.hidden)trigger.focus({preventScroll:true});
  }
  const lost=()=>hide();
  function place(){
    if(menu.hidden)return;
    const b=viewport(win),capsule=host.getBoundingClientRect();
    const right=b.x+b.width,bottom=b.y+b.height,gap=6;
    menu.style.maxHeight=Math.max(64,b.height-2*gap)+'px';
    menu.style.width=Math.min(238,Math.max(152,b.width-2*gap))+'px';
    const {width,height}=menu.getBoundingClientRect();
    const around=[
      [capsule.right+gap,capsule.y],[capsule.left-width-gap,capsule.y],
      [capsule.x,capsule.bottom+gap],[capsule.x,capsule.top-height-gap]
    ];
    if(!state().vertical)around.push(...around.splice(0,2));
    const [x,y]=anchor||around.find(([x,y],i)=>{
      const across=i<2?state().vertical:!state().vertical;
      return across?x>=b.x+gap&&x+width<=right-gap:y>=b.y+gap&&y+height<=bottom-gap;
    })||around[0];
    anchor=[x,y];
    menu.style.left=Math.max(b.x+gap,Math.min(right-width-gap,x))+'px';
    menu.style.top=Math.max(b.y+gap,Math.min(bottom-height-gap,y))+'px';
  }
  function refresh(){
    if(menu.hidden)return;
    const item=state();
    if(!item?.open){hide();return;}
    for(const [i,btn] of [...direction.children].entries())pressed(btn,!!i===item.vertical);
    for(const [i,btn] of [...display.children].entries())pressed(btn,!!i===(item.figures===true));
    for(const [i,btn] of [...quantity.children].entries())pressed(btn,slots[i]===item.slots);
    lock.querySelector('input').checked=item.locked;
    place();
  }
  trigger.onclick=()=>{
    if(!current())return;
    if(!menu.hidden){hide(true);return;}
    menu.hidden=false;
    trigger.setAttribute('aria-expanded','true');
    win.addEventListener('pointerdown',outside,true);
    win.addEventListener('focusin',outside,true);
    win.addEventListener('keydown',escape,true);
    win.addEventListener('blur',lost);
    refresh();
    closeBtn.focus({preventScroll:true});
  };
  // Safari does not necessarily focus a segment when the user clicks it.
  // Listen only while this menu is visible and still owns the interaction.
  function escape(e){
    if(menu.hidden||e.defaultPrevented||e.isComposing||e.key!=='Escape')return;
    e.preventDefault();e.stopPropagation();hide(true);
  }
  return {hide,refresh,place};
}
