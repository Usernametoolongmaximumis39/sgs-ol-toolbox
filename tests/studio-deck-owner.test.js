import test from 'node:test';
import assert from 'node:assert/strict';
import {ResourceScope} from '../src/core/resources.js';
import {createInfoSources} from '../src/core/info-sources.js';
import {createInformation} from '../src/ui/studio/information.js';
import {protectLegacyDeck} from '../src/core/legacy-deck-view.js';

function fixture(t){
  const sources=createInfoSources(),scope=new ResourceScope();
  const state={id:'81001'},identities=[],changes=[],retired=[];
  t.after(()=>scope.dispose());
  const journal={sessionId:1,subscribe(fn){this.dispatch=fn;return ()=>{};}};
  function deal(){journal.sessionId++;journal.dispatch({type:'MsgGamePlayCardNtf',payload:{CardList:[1,2,3]}});}
  const info=createInformation({
    settings:{get(){}},scope,game:{getScene:()=>({SceneName:'GameScene'})},owner:()=>state.id,
    shell:{},infoSources:sources,sceneWatch:{watch:fn=>{state.check=fn;return ()=>{};}},journal
  });
  const mount=(label,legacy=false)=>{
    const plugin=new ResourceScope();scope.add(()=>plugin.dispose());
    let current=true;
    sources.register('cards',{
      ...legacy?{}:{setDeckCurrent(...args){
        assert.equal(args.length,1);assert.equal(typeof args[0],'boolean');
        assert(!retired.includes(label));current=args[0];changes.push([label,current]);
      }},
      read(){
        assert(current);
        return {status:'ok',complete:true,session:journal.sessionId,ids:[1,2,3],seen:[1],rows:[]};
      }
    },plugin);
    return ()=>{plugin.dispose();retired.push(label);};
  };
  sources.register('ledger',{read:()=>({status:'ok'}),setDeckCurrent(){identities.push(state.id);}},scope);
  t.after(()=>assert.deepEqual(identities,[]));
  return {mount,info,state,changes,deal};
}

test('only the card view is retired on account change, before the layout is announced',t=>{
  const {mount,info,state,changes,deal}=fixture(t);
  const stop=mount('one');
  deal();assert.equal(info.read('deck').unseen,2);
  const views=[];
  info.subscribe((_,reason)=>{if(reason==='account')views.push([info.read('deck').status,changes.at(-1)]);});
  state.id='81002';
  assert.equal(info.read('deck').status,'unknown');
  state.check();state.check();
  assert.deepEqual(views,[['unknown',['one',false]]]);
  assert.deepEqual(changes,[['one',false]]);
  stop();mount('two');
  assert.deepEqual(changes.at(-1),['two',false]);
  assert.equal(info.read('deck').status,'unknown');
  deal();assert.equal(info.read('deck').unseen,2);
  assert.deepEqual(changes,[['one',false],['two',false],['two',true]]);
  state.id='';state.check();
  assert.equal(info.read('deck').status,'unknown');
  state.id='81002';state.check();
  assert.equal(info.read('deck').unseen,2);
  assert.deepEqual(changes.slice(-2),[['two',false],['two',true]]);
});

test('a legacy card plugin needs no new methods and a deal may arrive before the identity poll',t=>{
  const {mount,info,state,deal}=fixture(t);
  mount('old',true);
  state.id='81002';state.check();
  assert.equal(info.read('deck').status,'unknown');
  deal();assert.equal(info.read('deck').unseen,2);
  state.id='81003';deal();
  assert.equal(info.read('deck').unseen,2);
  assert.equal(info.layouts.status().account,'81003');
});

test('only a matching old card build receives an idle view, without replay or state mutation',()=>{
  const digest='46b16c03898b311239621d1a8b5d8ec679a59ba01b62ef6a98041e1a79fe082a';
  const sources=createInfoSources();
  const scope=new ResourceScope(),views=[];
  scope.run=(fn,...args)=>fn(...args);
  const initialState=()=>({active:false});
  const slot={scope,module:{manifest:{id:'cards',version:'0.1.132'},initialState},
    state:{active:true,deckStartSeq:4},cursor:71,listeners:new Map([[value=>views.push(value),()=>{}]])};
  const original=slot.state;
  sources.setDeckCurrent(false);
  for (const candidate of [null,'',digest.slice(0,-1)+'f']) {
    protectLegacyDeck(slot,scope,sources,candidate);
    assert.equal(slot.retiredDeck,undefined);
  }
  for (const manifest of [{id:'cards',version:'0.1.131'},{id:'other',version:'0.1.132'}]) {
    const other={...slot,module:{initialState,manifest}};
    protectLegacyDeck(other,scope,sources,digest);
    assert.equal(other.retiredDeck,undefined);
  }
  assert.deepEqual(views,[]);
  protectLegacyDeck(slot,scope,sources,digest);
  assert.equal(slot.retiredDeck.active,false);
  assert.equal(slot.state,original);
  assert.equal(slot.cursor,71);
  sources.setDeckCurrent(false);assert.equal(views.length,1);
  sources.setDeckCurrent(true);assert.equal(views[1],original);
  assert.equal(slot.retiredDeck,undefined);
  sources.setDeckCurrent(false);
  scope.dispose();
  assert.equal(slot.retiredDeck,undefined);
  sources.setDeckCurrent(true);assert.equal(views.length,3);
});
