import test from 'node:test';
import assert from 'node:assert/strict';
import {SessionJournal,installMessageBridge} from '../src/core/session.js';
import {ResourceScope} from '../src/core/resources.js';
import {PluginManager} from '../src/core/plugins.js';
import {trackDeckEvents} from '../src/core/deck-events.js';
import {initialState,reduce,CARD_JOURNAL_EVENTS} from '../src/plugins/cards/model.js';

const deal='MsgGamePlayCardNtf';
const packet={CardList:[1,2,3,4,5,6,7,8]};
const hand=(...handCardIds)=>({inGame:true,selfSeatId:0,modeId:1,seats:[],handCardIds});
const cards={manifest:{id:'cards',journalEvents:CARD_JOURNAL_EVENTS},initialState,reduce};
const seen=state=>Object.values(state.cards).filter(x=>x.seen).map(x=>x.id);
function game(t,historyLimit){
  const journal=new SessionJournal({historyLimit}),scope=new ResourceScope();
  const login={id:'42'};
  const deckEvents=trackDeckEvents(journal,scope,()=>login);
  const manager=new PluginManager({journal,settings:{namespace:()=>({})},deckEvents,context:{}});
  t.after(()=>{manager.dispose();scope.dispose();});
  const counter={manifest:{id:'counter'},initialState:()=>[],reduce:(history,e)=>[...history,e.seq]};
  const load=m=>{const s=manager.makeSlot(m,{});manager.attachSlot(m.manifest.id,s);return s;};
  const other=load(counter);
  const snap=(...ids)=>journal.push('toolbox:snapshot',hand(...ids));
  return {journal,scope,login,deckEvents,manager,other,snap,load:()=>load(cards)};
}

test('foreign snapshots are excluded from live state, subscribers and later card replay only',t=>{
  const {journal,login,other,snap,load,deckEvents}=game(t);
  const live=load(),calls=[];
  live.scope={run:(fn,...a)=>fn(...a)};
  live.listeners.set((_,e)=>calls.push(e.seq),()=>{});
  journal.push(deal,packet);snap(1,2);snap(3,4);
  assert.deepEqual(seen(live.state),[1,2,3,4]);
  const original=live.state;
  login.id='73';const foreign=snap(5,6,7);
  journal.push('ClientLeavetableRep',{});
  journal.push('MsgReconnectGame',{});
  login.id='';snap(8);
  assert.equal(live.state,original);
  assert.equal(live.cursor,journal.seq);
  assert.deepEqual(calls,[1,2,3]);
  assert.deepEqual(other.state,[1,2,3,4,5,6,7]);
  assert(!deckEvents.accepts(foreign));
  assert.deepEqual(Object.keys(foreign),['seq','sessionId','type','payload','at']);
  assert.deepEqual(foreign.payload,hand(5,6,7));
  live.scope=null;
  login.id='42';snap(8);
  assert.deepEqual(seen(live.state),[1,2,3,4,8]);
  assert.deepEqual(load().state,live.state);
  login.id='73';const fresh=load();
  assert.deepEqual(fresh.state,live.state);
  journal.push(deal,packet);snap(5,6,7);
  assert.equal(deckEvents.dealOwner(),'73');
  assert.deepEqual(seen(fresh.state),[5,6,7]);
  login.id='42';snap(1,2,3);
  const restored=load();
  assert.deepEqual(seen(restored.state),[5,6,7]);
  login.id='73';journal.push('ClientLeavetableRep',{});
  assert.deepEqual(seen(restored.state),[]);
});

test('queued moves keep the sender observed before the delivery task, even across a new mount',async t=>{
  const {scope,journal,deckEvents,login,load}=game(t);
  const target={event:()=>42};
  const bridge=installMessageBridge({console:{log(){}}},journal,scope,()=>{},{
    getTargets:()=>[{name:'ServerProxy',target}],deckEvents
  });
  assert.equal(target.event(deal,packet),42);
  login.id='73';await bridge.flush();
  const start=journal.events[0];
  assert.equal(deckEvents.dealOwner(),'42');
  assert.equal(deckEvents.observed(),'73');
  assert(deckEvents.accepts(start));
  target.event('PubGsCMoveCard',{FromZone:5,ToZone:2,CardIDs:[6]});
  login.id='42';await bridge.flush();
  assert(!deckEvents.accepts(journal.events[1]));
  const s=load();assert.equal(s.cursor,2);
  assert.equal(s.state.lastSeq,1);
  target.event('PubGsCMoveCard',{FromZone:5,ToZone:2,CardIDs:[8]});
  login.id='73';await bridge.flush();
  assert(deckEvents.accepts(journal.events[2]));
  assert.equal(s.state.lastSeq,3);
  assert.deepEqual(load().state,s.state);
  assert(!JSON.stringify(journal.events).includes('sender'));
});

test('catch-up retains replay gaps and an unrelated event cannot revive an old deck',t=>{
  const {journal,manager,login,snap,load}=game(t,3);
  journal.push(deal,packet);snap(1);snap(2);
  login.id='73';snap(3);snap(4);
  assert.equal(journal.snapshot().omittedEvents,2);
  const slot=load();
  assert.equal(slot.cursor,journal.seq);
  assert.equal(slot.state.historyComplete,false);
  assert(!seen(slot.state).includes(3));
  login.id='42';journal.push(deal,packet);snap(5);
  assert.deepEqual(seen(slot.state),[5]);
  assert.equal(slot.state.historyComplete,true);
  assert.equal(manager.errors.length,0);
});

test('mid-game entry binds to actual card activity, never a lobby or a poker snapshot',t=>{
  const {journal,deckEvents,login,load,snap}=game(t);
  const live=load();
  journal.push('toolbox:snapshot',{inGame:false});
  journal.push('toolbox:snapshot',{inGame:true,pokerTable:true});
  journal.push('toolbox:snapshot',{inGame:true,pokerReplay:true});
  journal.push('ClientLoginRep',{userID:42});
  assert.equal(deckEvents.dealOwner(),undefined);
  login.id='73';
  const move=(...CardIDs)=>journal.push('PubGsCMoveCard',{FromZone:5,ToZone:2,CardIDs});
  const first=move(1,2);
  assert(deckEvents.started(first));
  assert.equal(deckEvents.dealOwner(),'73');
  const a=live.state;
  login.id='42';
  assert(!deckEvents.accepts(move(3,4)));
  snap(5,6);
  assert.equal(live.state,a);
  assert.deepEqual(load().state,a);
  login.id='73';
  journal.push('ClientLeavetableRep',{});
  assert.equal(deckEvents.dealOwner(),undefined);
  login.id='42';
  snap(7,8);
  assert.equal(deckEvents.dealOwner(),'42');
  assert.deepEqual(seen(load().state),[7,8]);
});

test('a leftover hand before login does not claim the next partial game, live or replayed',t=>{
  const {deckEvents,login,load,snap}=game(t);
  const s=load();
  login.id='';
  assert(!deckEvents.accepts(snap(1,2)));
  assert.equal(deckEvents.dealOwner(),undefined);
  login.id='42';
  const first=snap(5,6);
  assert(deckEvents.started(first));
  assert.deepEqual(seen(s.state),[5,6]);
  assert.deepEqual(load().state,s.state);
});

test('a confirmed leave hands off a full game, a request or a different player cannot',t=>{
  const {journal,login,deckEvents,load,snap}=game(t);
  const s=load();
  journal.push(deal,packet);snap(1,2);
  journal.push('ClientLeavetableRep',{isSend:true});
  assert.equal(deckEvents.dealOwner(),'42');
  login.id='73';journal.push('ClientLeavetableRep',{});
  assert.equal(deckEvents.dealOwner(),'42');
  assert.deepEqual(seen(s.state),[1,2]);
  login.id='42';journal.push('ClientLeavetableRep',{});
  assert.equal(deckEvents.dealOwner(),undefined);
  assert(!deckEvents.accepts(snap(5,6)));
  assert.equal(deckEvents.dealOwner(),undefined);
  assert.deepEqual(seen(s.state),[]);
  login.id='73';snap(3,4);
  assert.equal(deckEvents.dealOwner(),'73');
  assert.deepEqual(seen(s.state),[3,4]);
  assert.deepEqual(load().state,s.state);
});
