import { integer, YUANBAO, JADE_SEAL } from './model.js';

export function resourceName(id,name) {
  return id===YUANBAO?'元宝':id===JADE_SEAL?'传世玉玺':name==='密钥'?'秘钥':name;
}

// A window may outlive the tab with the actual ledger. Read only the local
// client's confirmed counts. In particular, don't fall back to a cached remote
// balance and never project comparisons, login information or inventory stacks.
export function assetOverview(native, owner, inventoryReady, currencyReady, visible) {
  const missing=status=>({status,partial:false,items:[]});
  const account=native.account().id;
  if(!account)return missing('unknown');
  if(owner!==account)return missing('loading');
  const items=[],seen=new Set(),ready=inventoryReady&&native.inventoryComplete();
  for(const item of visible()){
    const id=Number(item.ID);
    if(!integer(id)||!id||seen.has(id))continue;
    const name=resourceName(id,item.name);
    if(!['元宝','传世玉玺','祈福灯','绘卷毛笔','秘钥','玉玺碎片','如意结'].includes(name))continue;
    const count=id===YUANBAO ? (currencyReady?native.yuanbao():null) : (ready?native.count(id):null);
    items.push({id,name,count:integer(count)?count:null});
    seen.add(id);
  }
  if(native.account().id!==account)return missing('loading');
  if(!items.length)return missing('loading');
  return {status:'ok',partial:items.some(item=>item.count===null),items};
}
