// Only identifiers from the ledger's short list of tracked resources are
// valid in a saved bar. A seasonal item retains its id after it expires.
const syntax=/^assets:([1-9]\d{0,9}):(元宝|传世玉玺|祈福灯|绘卷毛笔|秘钥|玉玺碎片|如意结)$/;
export const assetField=row=>'assets:'+row.id+':'+row.name;
export const validAsset=id=>syntax.test(id);
export const assetName=id=>syntax.exec(id)?.[2]||'余额';
export const assetNotes={
  unavailable:'请安装、启用或更新账本。',
  unknown:'等待当前账号信息。',
  loading:'正在读取本机余额…',
  error:'暂时无法读取余额。'
};
export function assetMetric(id,data){
  const raw=syntax.exec(id),itemId=raw?Number(raw[1]):null;
  const name=raw?.[2]||'余额',ready=data.status==='ok';
  const item=ready?data.items?.find(r=>r.id===itemId&&r.name===name):null;
  const count=item?.count;
  const known=Number.isSafeInteger(count)&&count>=0;
  const value=known?String(count):'—';
  const hint=!ready?assetNotes[data.status]||'暂无余额':!item?'当前账本未列出此物品':
    known?name+' '+value+(name==='元宝'?' · 包含普通、绑定和限时元宝':''):'等待游戏确认当前数量';
  return {id,name,value,itemId,hint:hint+(itemId?' · ID '+itemId:''),warning:false};
}
export function assetSummary(initial,data,item){
  if(data.status!=='ok')return {...initial,note:assetNotes[data.status]||'暂无余额'};
  const tags=item.favorites||[],names=new Map();
  const cells=data.items.map(assetField).filter(validAsset).map(id=>{
    const cell=assetMetric(id,data);
    cell.marked=tags.includes(id);
    names.set(cell.name,(names.get(cell.name)||0)+1);
    return cell;
  });
  for(const cell of cells)cell.duplicate=names.get(cell.name)>1;
  const known=cells.filter(cell=>cell.value!=='—').length;
  return {...initial,label:'当前余额 · 已确认 '+known+' 项',cells,hasPinned:!!tags.length,
    note:known<cells.length?'— 表示还没读到当前数量。':'元宝含绑定和限时元宝。'};
}
