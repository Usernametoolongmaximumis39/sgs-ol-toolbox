import test from 'node:test';
import assert from 'node:assert/strict';
import {planBarOrder as plan} from '../src/ui/studio/bar-order.js';
import {barColumns} from '../src/ui/studio/bar-flow.js';
const names=['name:桃','name:闪','ledger:expense','deck:total','core:slash','results:rate'];
const rows=()=>[{id:'b1',fields:names.slice(),opaque:'留存'},{id:'b2',fields:['ledger:income','name:杀']}];

test('a short final line balances without cutting a name or changing any figure slot',()=>{
  const widths=[88,92,105,132,134,111];
  assert.equal(barColumns(widths,662),0);
  assert.equal(barColumns(widths,568),3);
  assert.equal(barColumns(widths,286),2);
  assert.equal(barColumns(widths,251),1);
  assert.equal(barColumns([35],24),0);
  for(let w=100;w<=700;w++){
    const n=barColumns(widths,w);
    if(!n)assert(w>=662);
    else if(n>1){
      const cols=Array(n).fill(0);
      widths.forEach((x,i)=>cols[i%n]=Math.max(cols[i%n],x));
      assert(cols.reduce((a,b)=>a+b,0)<=w);
    }
  }
});

test('reorder all slots; only move the source and preserve the other relative ranks',()=>{
  for(let n=1;n<=6;n++)for(let i=0;i<n;i++)for(let j=0;j<n;j++){
    const data=rows();data[0].fields.length=n;
    const saved=structuredClone(data);
    const result=plan(data,'b1',names[i],'b1',j);
    if(i===j)assert.equal(result,undefined);
    else{
      assert.equal(result.side,i<j?'after':'before');
      assert.equal(result.fields[j],names[i]);
      assert.deepEqual(result.fields.filter(x=>x!==names[i]),names.slice(0,n).filter(x=>x!==names[i]));
    }
    assert.deepEqual(data,saved);
  }
});
test('copy is additive and rejects existing, full, locked, hidden or missing destinations',()=>{
  const data=rows();
  const p=()=>plan(data,'b1',names[1],'b2');
  const saved=structuredClone(data);
  assert.deepEqual(p(),{id:'b2',fields:[...data[1].fields,names[1]],index:2,action:'copy'});
  assert.deepEqual(data,saved);
  data[1].locked=true;assert.equal(p().reason,'已锁定');
  data[1].locked=false;
  data[1].fields.push(names[1]);assert.equal(p().reason,'已在栏中');
  data[1].fields=[...data[1].fields.slice(0,2),...names.slice(2)];assert.equal(p().reason,'已满');
  data[1].hidden=true;assert.equal(p(),undefined);
  data.pop();assert.equal(p(),undefined);
  data[0].locked=true;assert.equal(plan(data,'b1',names[1],'b1',3).reason,'已锁定');
  for(const i of [-1,6,NaN,true,'2',null,undefined])assert.equal(plan(rows(),'b1',names[1],'b1',i),undefined);
  assert.equal(plan(rows(),'b1','name:酒','b2'),undefined);
  assert.equal(plan(null,'b1',names[0],'b2'),undefined);
});
