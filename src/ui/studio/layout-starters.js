// Create the same v1 items the normal window and bar editors create. A
// starter contains presentation choices only, never live counts or identity.
export const starters=[
  {id:'strip',name:'一行数字',icon:'compact',detail:'挑几个常看的数字'},
  {id:'battle',name:'记牌与战绩',icon:'cards',detail:'余牌和今日胜率',windows:['deck','results']},
  {id:'spending',name:'余额与收支',icon:'wallet',detail:'道具与今日花销',windows:['assets','ledger']},
  {id:'edges',name:'贴边待用',icon:'dock',detail:'点一下再展开',windows:['deck','ledger','results','assets']}
];
export const starterFields=[
  'name:闪','name:桃','name:杀','core:slash','name:无懈可击','deck:total',
  'results:rate','ledger:expense'
];
export function starterItems(id,{right=false,brief=false,bottom=false,fields,windows,edgeValue=true}={}){
  const starter=starters.find(s=>s.id===id);
  if(!starter)return null;
  const x=right ? .984 : .016;
  if(id==='strip'){
    fields??=starterFields.slice(0,4);
    if(!Array.isArray(fields)||!fields.length||fields.length>6||new Set(fields).size!==fields.length
      ||!fields.every(f=>starterFields.includes(f)))return null;
    return {'studio.bars':{version:1,rows:[{id:'b1',fields:[...fields],x,y:bottom ? .961 : .039}]}};
  }
  const edge=id==='edges';
  const chosen=windows??starter.windows;
  if(!Array.isArray(chosen)||!chosen.length||new Set(chosen).size!==chosen.length||
    !chosen.every(k=>starter.windows.includes(k)))return null;
  const keys=starter.windows.filter(k=>chosen.includes(k)),items={};
  for(const [i,key] of keys.entries()){
    const y=edge?(i+.5)/keys.length:keys.length>1&&i===1 ? .93 : .07;
    items[key]={open:true,edge,x:edge?Number(right):x,y,width:key==='deck'?258:248,compact:!!brief&&key!=='ledger'};
    if(edge)items[key].edgeValue=!!edgeValue;
    if(key==='deck')items[key].group='name';
  }
  return items;
}

export function starterName(name,existing){
  if(!existing.includes(name))return name;
  for(let n=2;n<=128;n++)if(!existing.includes(name+' '+n))return name+' '+n;
  return '';
}
