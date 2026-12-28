import assert from 'node:assert/strict';
import {test} from 'node:test';
import {editSlots,editStep,liveTarget} from '../src/ui/studio/order-slots.js';

const ids=['cards','future.one','part:cards.slash','window:ledger','future.two','ledger'];

test('removed rows occupy their original positions until the editor closes',()=>{
  const initial=editSlots(null,ids);
  const first=editStep(initial,1,'remove');
  const both=editStep(first.slots,4,'remove');
  assert.deepEqual(both.keys,['cards','part:cards.slash','window:ledger','ledger']);
  assert.equal(editSlots(both.slots,both.keys),both.slots);
  assert.equal(editStep(both.slots,4,'remove'),undefined);
  assert.equal(editStep(both.slots,3,'restore'),undefined);
  assert.equal(liveTarget(both.slots,0,4),3);
  assert.equal(liveTarget(both.slots,5,1),2);
  assert.equal(liveTarget(both.slots,2,1),2);
  const moved=editStep(both.slots,5,'move',0);
  assert.deepEqual(moved.keys,['ledger','cards','part:cards.slash','window:ledger']);
  assert.deepEqual(moved.slots.filter(s=>s.removed).map(s=>s.id),['future.one','future.two']);
  const second=editStep(moved.slots,4,'restore');
  assert.deepEqual(editStep(second.slots,1,'restore').keys,['ledger','future.one','cards','part:cards.slash','future.two','window:ledger']);
  assert.deepEqual(initial,ids.map(id=>({id})));
});

test('a different order, missing data and a newly added item replace undo slots',()=>{
  const one=editStep(editSlots(null,ids),0,'remove');
  for(const next of [one.keys.toReversed(),[],ids,[...one.keys,'new.plugin']]){
    const slots=editSlots(one.slots,next);
    assert.deepEqual(slots,next.map(id=>({id})));
    assert.notEqual(slots,one.slots);
  }
});

test('restore any removal subset in any order, from one row to the 24-slot limit',()=>{
  for(let n=1;n<=24;n++){
    const originals=Array.from({length:n},(_,i)=>'old-'+i);
    for(let step=1;step<=4;step++){
      let slots=editSlots(null,originals);
      for(let at=0;at<n;at+=step)slots=editStep(slots,at,'remove').slots;
      const deleted=slots.map((s,i)=>s.removed?i:null).filter(i=>i!=null);
      for(const at of [...deleted.filter((_,i)=>i%2),...deleted.filter((_,i)=>!(i%2)).reverse()]){
        const update=editStep(slots,at,'restore');
        slots=editSlots(update.slots,update.keys);
        assert.equal(slots,update.slots);
      }
      assert.deepEqual(slots,originals.map(id=>({id})));
    }
  }
});
