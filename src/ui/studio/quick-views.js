import {label} from './controls.js';
import {lookup} from './parts-catalog.js';

const pair=['cards.slash','cards.pile'];
export const isTactics=keys=>keys.length===pair.length&&pair.every(key=>keys.includes(key));

function opener(ctx,keys,title,caption=title){
  const {ui,parts}=ctx;
  const node=ui.action(caption,'pop',()=>open(),'st-quick-view');
  node.dataset.quickView=keys.join(' ');
  label(node,'单独显示'+title+' · 可拖到游戏中');
  function open(point){
    if(!node.isConnected||node.getRootNode()!==ctx.shell.shadow)return;
    parts.openMany(keys,point);
  }
  parts.attach(node,keys[0],(_,point)=>open(point),title);
  return node;
}
export function attachTactics(ctx,row){
  row.classList.add('st-battle');
  row.firstChild.lastChild.textContent='未见牌';
  label(row.firstChild,'单独显示未见牌 · 可拖到游戏中');
  row.firstChild.after(opener(ctx,pair,'出杀与牌堆'));
}

// Place links next to the original status. In the detached view the plugin
// continues rendering these nodes, including synchronization and error text.
// The action never toggles a preference, retries a reward or requests a sync.
export function quickViews(ctx,panel,section){
  let anchor,key;
  if(panel.id==='daily-rewards:main'){
    anchor=section.querySelector('[data-daily-rewards]>[data-rewards-status]');
    key='daily-rewards.status';
  }else if(panel.id==='shanhetu:main'){
    anchor=section.querySelector('[data-shanhetu]>.sh-main-chrome');
    key='shanhetu.journey';
  }
  if(!anchor||!ctx.parts)return;
  const {ui}=ctx,{name}=lookup.get(key);
  const group=ui.el('div','st-split-link');
  group.append(ui.el('strong','',name),opener(ctx,[key],name,'单独显示'));
  anchor.before(group);
}
