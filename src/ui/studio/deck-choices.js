// Choices are labels only. A count always comes from the current deal.
const choices={
  common:['闪','桃','杀','酒','无懈可击','决斗','顺手牵羊','过河拆桥','无中生有'],
  basic:['闪','桃','杀','酒','普通杀','火杀','雷杀','冰杀','红杀','黑杀','毒','闪闪'],
  trick:['无懈可击','决斗','顺手牵羊','过河拆桥','无中生有','南蛮入侵','万箭齐发','桃园结义','五谷丰登',
    '借刀杀人','火攻','铁索连环','乐不思蜀','兵粮寸断','闪电','远交近攻','知己知彼','以逸待劳',
    '调虎离山','联军盛宴','挟天子以令诸侯','水淹七军','树上开花'],
  equip:['诸葛连弩','青龙偃月刀','青釭剑','雌雄双股剑','丈八蛇矛','贯石斧','方天画戟','麒麟弓',
    '朱雀羽扇','古锭刀','寒冰剑','三尖两刃刀','八卦阵','仁王盾','白银狮子','藤甲','护心镜','木牛流马','太平要术','玉玺','+1马','-1马'],
  suit:['♥ 红桃','♦ 方块','♠ 黑桃','♣ 梅花'],
  number:['A','2','3','4','5','6','7','8','9','10','J','Q','K']
};
const groupFor=page=>page==='suit'||page==='number'?page:'name';
export function deckFields(page){
  const labels=page==='name'?[...choices.basic,...choices.trick,...choices.equip]:choices[page];
  return labels.map(name=>groupFor(page)+':'+name);
}
export const pinKey=key=>!key.includes(':')?'name:'+key:key;
export function mergePins(pins,ids,remove=false){
  const keys=new Set(ids.map(pinKey));
  if(remove)return pins.filter(pin=>!keys.has(pinKey(pin)));
  for(const pin of pins)keys.delete(pinKey(pin));
  return pins.length+keys.size<=30?[...pins,...keys]:null;
}

export function deckPicker(ui,select,changeGroup){
  const {el,button,segments}=ui;
  const pages=[['common','常用'],['basic','基本'],['trick','锦囊'],['equip','装备'],['suit','花色'],['number','点数']];
  let page='common',savedPage='common',signature,selection,context;
  const grid=el('div','st-prep-grid');
  grid.setAttribute('role','group');
  const tabs=segments('关注牌分类',pages,page,id=>{
    if(!tabs.isConnected)return;
    savedPage=page=id;
    changeGroup(groupFor(id));
  });
  tabs.classList.add('st-prep-tabs');
  const count=button('',()=>{
    page=page==='selected'?savedPage:'selected';
    changeGroup();
  },'st-prep-count');
  function paint(list,disabled,scope){
    const saved=new Set(list.map(pinKey));
    const selected=page==='selected';
    count.textContent=selected?'返回分类':'已选 '+saved.size+' 项';
    count.setAttribute('aria-pressed',String(selected));
    count.title=selected?'返回之前的分类':'查看已选的关注牌';
    for(const [index,tab] of [...tabs.children].entries())tab.setAttribute('aria-pressed',String(page===pages[index][0]));
    // An unpin in the selected list must not move the next choice under
    // the pointer. Forget the old positions when leaving this list/scope.
    if(!selected||context!==scope)selection=undefined;
    context=scope;
    if(selected){
      selection??=new Set();
      for(const id of saved)selection.add(id);
    }
    const token=selected?JSON.stringify([...selection]):page;
    if(signature!==token){
      signature=token;
      const ids=selected?[...selection]:deckFields(page);
      const nodes=ids.map(id=>{
        const title=id.slice(id.indexOf(':')+1);
        const pick=button(title,()=>{if(pick.isConnected&&!pick.disabled)select(id);});
        pick.dataset.prepId=id;
        if(id.startsWith('name:'))pick.dataset.prepName=title;
        if(!/^(name|number|suit):/.test(id))pick.dataset.unknown='';
        if(title.length>4)pick.dataset.long='';
        return pick;
      });
      if(!nodes.length)nodes.push(el('span','st-prep-empty','还未选牌，点上方分类添加'));
      grid.dataset.group=page;
      grid.setAttribute('aria-label',selected?'已选关注牌':'选择关注的'+pages.find(([id])=>id===page)[1]);
      grid.replaceChildren(...nodes);grid.scrollTop=0;
    }
    for(const pick of grid.querySelectorAll('button')){
      const on=saved.has(pick.dataset.prepId);
      pick.setAttribute('aria-pressed',String(on));
      pick.disabled=disabled||pick.hasAttribute('data-unknown');
      pick.title=pick.hasAttribute('data-unknown')?'保留其他版本的关注':(on?'取消关注':'关注')+pick.textContent;
    }
  }
  return {count,tabs,grid,paint,group:()=>groupFor(savedPage)};
}
