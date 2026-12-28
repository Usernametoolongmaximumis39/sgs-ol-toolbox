import {clamp} from './layouts.js';
import {resultFields,resultNames,resultMetric} from './result-summary.js';
import {assetField,assetMetric,assetName,validAsset} from './asset-summary.js';
export const FIELDS=['name:闪','name:桃','name:杀','name:酒','name:无懈可击','deck:total','ledger:expense','ledger:income','core:slash'];
export const GROUP_NAMES={name:'牌名',suit:'花色',number:'点数',deck:'牌堆',ledger:'元宝',core:'牌局',results:'战绩',assets:'余额'};
const known={'deck:total':'未见','ledger:expense':'支出','ledger:income':'收入','core:slash':'出杀',...resultNames};
export const metricOrigin=id=>/^(?:core|ledger|results|assets):/.test(id)?id.split(':')[0]:'deck';
export const itemName=id=>validAsset(id)?assetName(id):known[id]||id.slice(id.indexOf(':')+1);
export function fieldNames(fields){
  const names=fields.map(itemName);
  return names.map((name,i)=>{
    if(!validAsset(fields[i])||names.indexOf(name)===names.lastIndexOf(name))return name;
    const code=fields[i].split(':')[1],suffix=code.slice(-4);
    const ambiguous=fields.some((k,j)=>j!==i&&name===names[j]&&k.split(':')[1].endsWith(suffix));
    return name+' '+(ambiguous?code:suffix);
  });
}
export function validField(id) {
  return typeof id==='string' && (Object.hasOwn(known,id)||validAsset(id)||/^(?:name|suit|number):[^:\n\r]{1,48}$/.test(id));
}
export function readBars(layouts){
  const rows=layouts.bars();
  if(!Array.isArray(rows)||rows.length>8)return null;
  const ids=new Set();
  for(const row of rows) {
    if(typeof row?.id!=='string'||!/^b[1-8]$/.test(row.id)||ids.has(row.id)
      ||!Array.isArray(row.fields)||!row.fields.length||row.fields.length>6||!row.fields.every(validField)
      ||new Set(row.fields).size!==row.fields.length||!Number.isFinite(row.x)||!Number.isFinite(row.y)
      ||['stack','slim','hidden','locked'].some(k=>Object.hasOwn(row,k)&&typeof row[k]!=='boolean'))return null;
    ids.add(row.id);row.x=clamp(row.x);row.y=clamp(row.y);
  }
  return rows;
}
export function metricSource(ctx) {
  const {info,shell}=ctx,cache=new Map();
  const get=group=>{
    if(!cache.has(group))cache.set(group,group==='ledger'||group==='results'||group==='assets'?info.read(group):info.read('deck',group));
    return cache.get(group);
  };
  function available(group){
    if(group==='common')return FIELDS;
    if(group==='results')return resultFields;
    const data=get(group);
    if(data.status!=='ok')return [];
    if(group==='assets')return data.items.map(assetField).filter(validAsset);
    return [...new Set(data.rows.map(row=>group+':'+row.label).filter(validField))];
  }
  function metric(id) {
    const group=id.split(':')[0],name=itemName(id);
    const result=(value,hint,warning=false)=>({id,name,value:String(value),hint,warning});
    if(group==='core') {
      const el=shell.shadow.querySelector('[data-slash]');
      const value=el?.textContent||'—';
      return result(value,el?.getAttribute('aria-label')||'剩余出杀次数暂不可用');
    }
    const data=get(group==='deck'?'name':group);
    if(group==='results')return resultMetric(id,data);
    if(group==='assets')return assetMetric(id,data);
    if(data.status!=='ok'){
      const key=group==='ledger'?'ledger':'deck';
      return result('—',ctx.reading(key,data,info.layouts.get(key)).note||'暂无数据');
    }
    if(group==='ledger') {
      const value=id==='ledger:expense'?data.expense:data.income;
      return result(value,'今日已记录所有元宝'+name+' '+value+(data.partial?'，记录有缺口':''),!!data.partial);
    }
    const row=group==='deck'?data:data.rows.find(row=>row.label===name);
    if(!row)return result('—','本局牌表未列出此项');
    const value=(data.complete?'':'≤')+row.unseen;
    const source=data.self?(data.source==='both'?'合并':data.source+' 号'):'本号';
    return {...result(value,source+'未见 '+value+' / '+row.total+' 张，可能含他人手牌'+(data.complete?'':'，记录不全，仅显示上限')),
      total:row.total, unseen:row.unseen, source};
  }
  return {metric,available};
}
