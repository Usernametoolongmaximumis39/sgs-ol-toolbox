import test from 'node:test';
import assert from 'node:assert/strict';
import {insertFavorite,insertionEdge} from '../src/ui/studio/favorite-order.js';

test('收藏只在指定位置插入，保留未安装的扩展和显示顺序',()=>{
  const keys=Object.freeze(['part:cards.slash','future.unknown','window:deck']);
  assert.deepEqual(insertFavorite(keys,'window:ledger',1),
    {action:'add',at:1,next:['part:cards.slash','window:ledger','future.unknown','window:deck']});
  assert.deepEqual(insertFavorite(keys,'effects').next,[...keys,'effects']);
  assert.equal(insertFavorite(keys,keys[0]).action,'kept');
  assert.deepEqual(insertFavorite(keys,'window:deck',0).next,['window:deck',...keys.slice(0,2)]);
  assert.deepEqual(insertFavorite(keys,keys[0],3).next,[...keys.slice(1),keys[0]]);
  for(const gap of [0,1])assert.deepEqual(insertFavorite(keys,keys[0],gap),{action:'kept',at:0});
});

test('收藏满额仍可调整位置，损坏记录和过期坐标不会触发写入',()=>{
  const full=Array.from({length:24},(_,i)=>'item-'+i);
  assert.deepEqual(insertFavorite(full,'new'),{action:'full'});
  assert.equal(insertFavorite(full,full[0],24).next.length,24);
  for(const data of [null,{},['a','a'],[...full,'extra']])assert.deepEqual(insertFavorite(data,'a',0),{action:'invalid'});
  for(const n of [-1,25,2.2,NaN])assert.deepEqual(insertFavorite(full,'a',n),{action:'invalid'});
});

test('任意页任意位置拖动均只改变目标与被跨过项目的相对顺序',()=>{
  const full=Array.from({length:24},(_,i)=>'slot-'+i);
  for(let from=0;from<24;from++)for(let gap=0;gap<=24;gap++){
    const id=full[from],result=insertFavorite(full,id,gap);
    const list=result.next||full;
    assert.equal(list.indexOf(id),gap-Number(gap>from));
    assert.equal(new Set(list).size,24);
    assert.deepEqual(list.filter(x=>x!==id),full.filter(x=>x!==id));
    assert.equal(result.action,list.indexOf(id)===from?'kept':'move');
  }
});

test('可见页尾的空格、项目间隙和跳过的未知项按真实索引处理',()=>{
  const items=[{node:'first',start:46,end:100,index:4},{node:'last',start:106,end:160,index:7}];
  assert.equal(insertionEdge([],1),undefined);
  assert.deepEqual(insertionEdge(items,49),{anchor:'first',gap:4,side:'before'});
  assert.deepEqual(insertionEdge(items,101),{anchor:'first',gap:5,side:'after'});
  assert.deepEqual(insertionEdge(items,104),{anchor:'last',gap:7,side:'before'});
  assert.deepEqual(insertionEdge(items,234),{anchor:'last',gap:8,side:'after'});
});
