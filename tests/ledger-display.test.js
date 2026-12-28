import assert from 'node:assert/strict';
import test from 'node:test';
import { itemNumbers, orderRows, showFlow, signedChange } from '../src/plugins/ledger/asset-display.js';

const item=(ID,name='祈福灯')=>({ID,name});
test('账本同名编号兼顾未知余额、重排与同尾号，只有如意结始终带编号',()=>{
  const items=[
    { ...item(79000001), count:0 }, { ...item(79000002), count:null },
    { ...item(79010001), count:null },item(100016,'元宝'),item(79000007,'如意结')
  ];
  const expected=new Map([[79000001,'79000001'],[79010001,'79010001'],[79000002,'0002'],[79000007,'0007']]);
  assert.deepEqual(itemNumbers(items),expected);
  assert.deepEqual(itemNumbers([...items].reverse()),expected);
  assert.deepEqual(itemNumbers(items.slice(0,2)),new Map([[79000001,'0001'],[79000002,'0002']]));
  assert.deepEqual(itemNumbers([items[0],items[0]]),new Map());
  assert.deepEqual(itemNumbers([item(1,'甲'),item(2,'乙')]),new Map());
  assert.deepEqual(itemNumbers([item(null),item(''),item(-4),item(undefined),item('bad'),item(79000001)]),new Map());
  assert.deepEqual(itemNumbers([]),new Map());
});

const format=n=>n.toLocaleString('zh-CN');
const flow=(dir,n,known)=>{
  const node={dataset:{}};
  showFlow(node,dir,n,known,format);
  return [node.textContent,node.dataset.flowState];
};
test('已确认的零收支没有正负号，有收入和消耗时各自保留符号',()=>{
  assert.deepEqual(flow('income',0,true),['收入 0','zero']);
  assert.deepEqual(flow('expense',-0,true),['消耗 0','zero']);
  assert.deepEqual(flow('income',1042,true),['收入 +1,042','observed']);
  assert.deepEqual(flow('expense',1042,true),['消耗 −1,042','observed']);
  assert.equal(signedChange(-0,format),'0');
  assert.equal(signedChange(-100,format),'−100');
  assert.equal(signedChange(100,format),'+100');
});
test('未确认状态不把零和缺失数字显示成实际收支，已观察到的非零金额仍可见',()=>{
  for(const amount of [null,undefined,NaN,Infinity,'0',-1]){
    assert.deepEqual(flow('income',amount,true),['收入 未知','unknown']);
    assert.deepEqual(flow('expense',amount,false),['消耗 未知','unknown']);
  }
  assert.deepEqual(flow('income',0,false),['收入 未知','unknown']);
  assert.deepEqual(flow('expense',0,false),['消耗 未知','unknown']);
  assert.deepEqual(flow('expense',30,false),['消耗 −30','observed']);
  assert.deepEqual(flow('income',30,false),['收入 +30','observed']);
});

test('任意重排不移动正在编辑的输入节点，正常刷新不重插行',()=>{
  const permutations=a=>a.length?a.flatMap((v,i)=>permutations(a.filter((_,j)=>j!==i)).map(t=>[v,...t])):[[]];
  for(const order of permutations([0,1,2,3]))for(let active=0;active<4;++active){
    const elements=[],moves=[];
    const host={insertBefore(n,next){
      assert.notEqual(n.id,active);
      const old=elements.indexOf(n);
      if(old>=0)elements.splice(old,1);
      const index=next===null?elements.length:elements.indexOf(next);
      assert(index>=0);elements.splice(index,0,n);moves.push(n.id);
    }};
    for(let id=0;id<4;++id)elements.push({
      id,parentNode:host,matches:selector=>selector===':focus-within'&&id===active,
      get nextElementSibling(){return elements[elements.indexOf(this)+1]??null;}
    });
    const desired=order.map(i=>elements[i]);
    orderRows(host,desired);assert.deepEqual(elements.map(n=>n.id),order);
    moves.length=0;orderRows(host,desired);assert.deepEqual(moves,[]);
  }
});
