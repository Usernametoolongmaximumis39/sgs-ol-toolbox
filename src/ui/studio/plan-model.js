export const planKey='studio.uiPlan.v2';
const legacyKey='studio.uiPlan.v1';
const migrated={classic:'core',launcher:'visor',toolbar:'rail',station:'dual',desktop:'dual',tabs:'dual'};

// Diagram data: [class, x, y, width, height, radius]
const frame=['f',1,1,58,46,3];
const row=(xs,y,width,height,first='a')=>xs.map((x,i)=>[i?'b':first,x,y,width,height,1]);
export const PLANS=[
  {id:'core',label:'中枢',note:'全能均衡，日常首选',
    art:[frame,['b',6,5,30,4,1],...row([6,23,40],12,14,5,'b'),['b',6,20,48,16,1],...row([6,16,26,36,46],40,8,4)]},
  {id:'visor',label:'平显',note:'对局极简条，四项数据常显',
    art:[['f',1,11,58,26,4],['b',6,15,24,3,1],...[6,19,32,45].map(x=>['a',x,21,9,7,1]),...row([6,23,40],31,14,3,'b')]},
  {id:'rail',label:'侧轨',note:'宽屏靠边停靠，内容满高',
    art:[frame,['b',5,5,40,35,1],['a',49,5,6,6,1],...[13,21,29,37].map(y=>['b',49,y,6,6,1]),['b',5,43,28,2,1]]},
  {id:'port',label:'母港',note:'局间主页，单手触控',
    art:[frame,...row([6,23,40],6,14,11,'b'),...row([6,23,40],20,14,11,'b'),...row([6,23,40],36,14,7)]},
  {id:'dual',label:'双域',note:'左选插件，右看内容',
    art:[frame,['b',5,5,50,4,1],['a',5,12,14,5,1],['b',5,19,14,5,1],['b',5,26,14,5,1],['b',22,12,33,25,1],...row([5,20],40,12,4,'b')]}
];
export const planIds=PLANS.map(plan=>plan.id);
export const planFor=id=>PLANS.find(plan=>plan.id===id)||PLANS[0];

export function readPlan(settings){
  const value=settings.get(planKey,null);
  if(planIds.includes(value))return value;
  if(value==null){
    const old=settings.get(legacyKey,null);
    if(typeof old==='string'&&Object.hasOwn(migrated,old)){
      // Copy the old choice once. A full disk only repeats the lookup.
      try{settings.set(planKey,migrated[old]);}catch{}
      return migrated[old];
    }
  }
  return 'core';
}

export function diagram(doc,art){
  const svg=tag=>doc.createElementNS('http://www.w3.org/2000/svg',tag);
  const root=svg('svg');
  root.setAttribute('viewBox','0 0 60 48');root.setAttribute('aria-hidden','true');
  root.classList.add('plan-art');
  for(const [cls,x,y,width,height,rx=0] of art){
    const rect=svg('rect');
    for(const [name,value] of Object.entries({class:cls,x,y,width,height,rx}))rect.setAttribute(name,value);
    root.append(rect);
  }
  return root;
}
