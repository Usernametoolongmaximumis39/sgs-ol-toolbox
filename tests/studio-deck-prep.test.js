import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareNames} from '../src/ui/studio/deck-prep.js';
import {createLayouts} from '../src/ui/studio/layouts.js';
import {intents} from '../src/ui/studio/search-intent.js';
import {deckFields,mergePins} from '../src/ui/studio/deck-choices.js';
import {validField} from '../src/ui/studio/metrics.js';

test('search distinguishes preparing a hand from counting cards and opting into storage',()=>{
  for(const label of ['下局准备','开局前选牌','下一局显示未见牌','發牌前選牌名','下局关注牌','未见牌准备在哪里？']){
    assert.deepEqual(intents(label),[{kind:'prep',plugin:'cards'}],label);
  }
  for(const q of ['还有几张桃','未见牌','查本局手牌','下局准备出什么牌','普通牌局','出杀次数','明牌位置']){
    assert(!intents(q).some(x=>x.kind==='prep'),q);
  }
  for(const q of ['关注牌','设置关注牌','通用关注','關注牌怎麼設置']){
    assert.deepEqual(intents(q),[{kind:'prep',plugin:'cards',defaults:true}]);
  }
});

test('pregame labels use the same field IDs as live counts',()=>{
  const names=deckFields('name');
  assert(deckFields('common').every(key=>names.includes(key)));
  for(const key of ['name:红杀','name:万箭齐发','name:诸葛连弩','name:+1马'])assert(names.includes(key));
  assert.deepEqual(deckFields('suit'),['suit:♥ 红桃','suit:♦ 方块','suit:♠ 黑桃','suit:♣ 梅花']);
  assert.equal(deckFields('number').length,13);
  const fields=[...names,...deckFields('suit'),...deckFields('number')];
  assert.equal(new Set(fields).size,fields.length);
  assert(fields.every(validField));
  assert.deepEqual(mergePins(['桃'],['name:桃','number:K','suit:♥ 红桃']),['桃','number:K','suit:♥ 红桃']);
});

test('saved defaults follow the account, respect explicit lists and survive moves, undo and reload',()=>{
  let id='1',mode='hall';
  const base={schema:1,auto:true,links:{'mode-3':'battle'},extension:{future:true},layouts:{
    battle:{items:{deck:{favorites:['桃']}}},shanhe:{items:{deck:{favorites:[]}}}
  }};
  const rows=new Map([['infoLayouts.v1:1',base]]);
  const create=()=>createLayouts({settings:{get:key=>rows.get(key),set:(key,value)=>rows.set(key,value)},owner:()=>id,mode:()=>mode});
  let l=create();
  const chosen=['suit:♥ 红桃','name:酒','number:K'];
  assert(l.saveDeckDefaults(chosen));
  chosen.pop();
  assert.deepEqual(rows.get('infoLayouts.v1:1').layouts,base.layouts);
  assert.deepEqual(l.get('deck','mode-3').favorites,['桃']);
  assert.deepEqual(l.get('deck','shanhe').favorites,[]);
  assert(l.undo());assert.deepEqual(l.get('deck').favorites,[]);
  assert(l.redo());mode='mode-18';l=create();
  assert.equal(l.get('deck').group,'suit');
  assert(l.update('deck',{x:.5}));
  assert(l.saveDeckDefaults(['name:无懈可击']));
  assert.deepEqual(l.get('deck').favorites,['name:无懈可击']);
  assert(l.update('deck',{favorites:['number:A']}));
  assert(l.saveDeckDefaults(['name:闪']));
  assert.deepEqual(l.get('deck').favorites,['number:A']);
  assert.deepEqual(rows.get('infoLayouts.v1:1').extension,base.extension);
  id='2';l.sync();assert.deepEqual(l.deckDefaults().favorites,[]);
  id='1';l.sync();assert.deepEqual(l.deckDefaults().favorites,['name:闪']);
  assert(!l.saveDeckDefaults(Array(31).fill('name:闪')));
  rows.set('infoLayouts.v1:1',{...base,'studio.deckDefaults':{version:2}});
  l=create();assert(!l.deckDefaults().editable);assert(!l.saveDeckDefaults([]));
  assert.deepEqual(rows.get('infoLayouts.v1:1')['studio.deckDefaults'],{version:2});
});

test('a bare favorite and modern name refer to the same choice; other groups keep order and spelling',()=>{
  const pins=['桃','suit:♥ 红桃','number:A','name:酒','custom:某种统计'];
  const updated=prepareNames(pins,['桃','酒','闪','闪','杀']);
  assert.deepEqual(updated,[...pins,'name:闪','name:杀']);
  assert.deepEqual(prepareNames(pins,['桃','酒'],true),['suit:♥ 红桃','number:A','custom:某种统计']);
  const full=Array.from({length:30},(_,i)=>'number:'+i);
  assert.equal(prepareNames(full,['闪']),null);
  assert.equal(prepareNames(full.slice(2),['闪','桃']).length,30);
  assert.equal(prepareNames(full.slice(1),['闪','桃']),null);
  assert.equal(pins[0],'桃');
});

test('layout targeting follows links without selecting the layout or editing the hall',()=>{
  for(const auto of [true,false])for(const favorites of [['桃'],undefined,null,'桃',{},[{}],['桃','桃'],Array(31).fill('闪')]){
    const value={schema:1,auto,manual:'custom-1',links:{battle:'custom-1','mode-18':'custom-1'},
      layouts:{'custom-1':{name:'旧名单',items:{deck:{favorites,open:false,other:1}}}}};
    const before=structuredClone(value);
    const store={get:()=>value,set(){throw Error('reading should never save');}};
    const model=createLayouts({settings:store,mode:()=>'hall',owner:()=>'88001'});
    const target=model.deckTarget('mode-18');
    assert.equal(target.key,'custom-1');
    assert.equal(target.same,!auto);
    assert.equal(target.name,'旧名单');
    assert.equal(target.editable,favorites===undefined||Array.isArray(favorites)&&favorites.length===1&&favorites[0]==='桃');
    assert.deepEqual(value,before);
  }
});
