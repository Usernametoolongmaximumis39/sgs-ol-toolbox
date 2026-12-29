import {panelViewport} from '../shared/panel-viewport.js';

// Keep a clear path to the next click, even when
// the player has expanded the HUD or moved it to the middle of the game.
const clamp=(v,left,right)=>Math.max(left,Math.min(right,Math.round(v)));
const overlap=(a,b,c,d)=>Math.max(0,Math.min(b,d)-Math.max(a,c));
export function noticePosition(area,box,obstacles,top=false){
  const {width:w,height:h}=box,margin=8;
  const x0=area.left+margin,x1=area.right-margin-w;
  const y0=area.top+margin,y1=area.bottom-margin-h;
  const cx=clamp((area.left+area.right-w)/2,x0,x1);
  const desired=clamp(top?area.top+22:area.bottom-h-22,y0,y1);
  const xs=new Set([cx]),ys=new Set([desired]);
  const edges=obstacles.filter(b=>b.right>b.left&&b.bottom>b.top);
  for(const b of edges){
    xs.add(clamp(b.left-w-margin,x0,x1));
    xs.add(clamp(b.right+margin,x0,x1));
    if(!top&&b.primary){
      ys.add(clamp(b.top-h-margin,y0,y1));
      ys.add(clamp(b.bottom+margin,y0,y1));
    }
  }
  if(!top)ys.add(clamp(area.top+22,y0,y1));
  let best;
  for(const y of ys)for(const x of xs){
    const move=Math.abs(x-cx)+1.4*Math.abs(y-desired);
    let hit=0;
    for(const b of edges){
      hit+=overlap(x,x+w,b.left-4,b.right+4)*overlap(y,y+h,b.top-4,b.bottom+4)*(b.primary?12:1);
    }
    if(!best||hit<best.hit||hit===best.hit&&move<best.move)best={x,y,hit,move};
  }
  return {x:best.x,y:best.y};
}

export function placeNotice(win,host,node,fallback){
  const root=host.shadowRoot;
  if(!root||!node.getBoundingClientRect)return ()=>{};
  let closed=false,frame,topLayer=false;
  // A docked HUD has a transform. A manual popover keeps fixed coordinates
  // in the visual viewport, with no autofocus or light dismissal.
  if(node.showPopover&&node.isConnected){
    try{node.setAttribute('popover','manual');node.showPopover();topLayer=true;}
    catch{node.removeAttribute('popover');}
  }
  const controls='.nav,.qd-bar,.qd-title,.footer,.brand,.status,.st-context,.compact,.manage-tabs,.st-height,.wb-directory[open]';
  const auxiliaries=['widget-','floating-','bar-','rail-'].map(id=>'[data-sgs-toolbox^="'+id+'"]').join(',');
  function position(){
    frame=undefined;
    if(closed||!host.isConnected||!node.isConnected)return;
    // Older webviews will otherwise animate the message offscreen together
    // with the translated sidebar. The existing warning layer is unscaled.
    if(!topLayer&&fallback?.host?.isConnected&&node.parentNode!==fallback&&host.hasAttribute('data-edge-docked')){
      fallback.append(node);
    }
    const area=panelViewport(win),top=node.dataset.position==='top';
    const blocks=[];
    const add=(item,primary=false)=>{
      const rect=item?.getBoundingClientRect?.();
      if(!rect?.width||!rect.height)return;
      const {left,right,bottom,top}=rect;
      blocks.push({left,right,top,bottom,primary});
    };
    if(!host.hasAttribute('data-edge-hidden')){
      add(host);
      for(const target of root.querySelectorAll(controls))add(target,true);
      if(root.activeElement?.matches('button,input,textarea,select,a'))add(root.activeElement,true);
    }
    for(const item of win.document.querySelectorAll(auxiliaries)){
      if(item.shadowRoot&&!item.hidden)add(item);
    }
    const margin=area.right-area.left;
    let limit=margin-16;
    const hud=blocks[0];
    if(hud&&!hud.primary){
      const side=Math.max(hud.left-area.left,area.right-hud.right)-18;
      if(side>=Math.min(284,margin*.46))limit=Math.min(side,limit);
    }
    node.style.maxWidth='min(36em,'+Math.max(1,Math.floor(limit))+'px)';
    const box=node.getBoundingClientRect();
    const {x,y}=noticePosition(area,box,blocks,top);
    // Correct for a transformed ancestor in engines without popovers.
    const dx=topLayer?0:box.left-(parseFloat(node.style.left)||0);
    const dy=topLayer?0:box.top-(parseFloat(node.style.top)||0);
    node.style.left=Math.round(x-dx)+'px';
    node.style.top=Math.round(y-dy)+'px';
  }
  const schedule=()=>{
    if(!closed&&frame===undefined){
      if(win.requestAnimationFrame)frame=win.requestAnimationFrame(position);
      else position();
    }
  };
  // Chromium 85 ignores inset. Clear the default bottom:22px before
  // measuring, or setting top stretches the notice across the viewport.
  Object.assign(node.style,{transform:'none',margin:'0',right:'auto',bottom:'auto',left:'0px',top:'0px'});
  position();
  const resize=win.ResizeObserver&&new win.ResizeObserver(schedule);
  resize?.observe(host);
  const move=win.MutationObserver&&new win.MutationObserver(schedule);
  move?.observe(host,{attributes:true,attributeFilter:['style','data-edge-hidden','data-edge-docked','data-collapsed','data-theme-scheme']});
  const visual=win.visualViewport;
  win.addEventListener('resize',schedule);
  visual?.addEventListener('resize',schedule);
  visual?.addEventListener('scroll',schedule);
  return ()=>{
    closed=true;
    if(frame!==undefined)win.cancelAnimationFrame(frame);
    resize?.disconnect();move?.disconnect();
    win.removeEventListener('resize',schedule);
    visual?.removeEventListener('resize',schedule);
    visual?.removeEventListener('scroll',schedule);
  };
}
