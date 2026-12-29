import test from 'node:test';
import assert from 'node:assert/strict';
import { createPluginNative } from '../src/core/plugin-native.js';
import {ResourceScope} from '../src/core/resources.js';
import { originalFrame } from './helpers/native-original-frame.js';
import { cleanPreferences } from '../src/shared/sync-preferences.js';
import {userId,captureFriends,normalizeRecord,normalizeDeletions,pinnedFirst} from '../src/plugins/social/model.js';
import {createFriendManagement} from '../src/plugins/social/friends.js';
test('friend identity uses padded client ID; invalid and missing identities stay unknown',()=>{
 assert.equal(userId(123),'0000000123');for(const n of [null,undefined,'',0,-1,2**32,1.5])assert.equal(userId(n),null);
 const r=captureFriends(normalizeRecord(null),[{id:null,name:'same'},{id:1000000001,name:'old'}],1).record;
 const next=captureFriends(r,[{id:1000000001,name:'new'}],2);
 assert.deepEqual(next.changes,[{id:'1000000001',from:'old',to:'new',at:2}]);
 assert.equal(captureFriends(next.record,[{id:1000000001,name:'new'}],3).changes.length,0);
 assert.equal(next.record.friends['1000000001'].name,'new');
 assert.deepEqual(pinnedFirst([{id:1},{id:2},{id:3}],['0000000002'],f=>f.id).map(f=>f.id),[2,1,3]);
});
test('corrupt historical entries cannot prevent loading valid friend data',()=>{
 const r=normalizeRecord({version:1,pins:[true,'1e9',1000000001],friends:{1000000001:{name:'好友',seenAt:1}},changes:[null,{}, {id:1000000001,from:'旧名',to:'新名',at:5}]});
 assert.deepEqual(r.pins,['1000000001']);assert.equal(r.friends['1000000001'].name,'好友');assert.deepEqual(r.changes,[{id:'1000000001',from:'旧名',to:'新名',at:5}]);
});
test('friend records retain all pins, names and deletions beyond the former limits', () => {
  const people = Array.from({ length: 2005 }, (_, i) => ({ id: userId(i + 1), name: 'friend' + i }));
  const before = captureFriends(normalizeRecord(null), people, 1).record;
  before.pins = people.map(row => row.id);
  const after = captureFriends(before, people.map(row => ({ ...row, name: row.name + 'changed' })), 2).record;
  const { friends } = cleanPreferences({ friends: after });
  assert.equal(Object.keys(friends.friends).length, people.length);
  assert.deepEqual(friends.pins, before.pins);
  assert.equal(friends.changes.length, people.length);
  assert.equal(normalizeDeletions(people.map(row => ({ ...row, at: 3 }))).length, people.length);
});
function fixture(){
 const scope=new ResourceScope(),storage=new Map(),messages=[],errors=[],requests=[];
 class User {static names=new Map();static GetNameInstance(n){return this.names.get(n)}static SendUserBaseInfo(n){requests.push(n)}}
 const self=new User();self.ClientId=1000000000;
 let rows=[];
 const a={GroupID:1,FriendNickname:'A',friendID:1,userData:{ClientId:1000000001}},b={GroupID:1,FriendNickname:'B',friendID:2,userData:{ClientId:1000000002}};
 const manager={GetGoodFriendsList(){return [a,b].sort(this.sortFriend)},GetFriendArrBygroupID(){return this.GetGoodFriendsList()},sortFriend:(a,b)=>a.FriendNickname.localeCompare(b.FriendNickname),GetFriendByNickName(n){return [a,b].find(f=>f.FriendNickname===n)}};
 class Sprite {constructor(){this.graphics={drawLines(){},drawLine(){}}}size(){}destroy(){this.destroyed=true}}
 const stage={_children:[]};const ctx={scope,window:{Laya:{stage,Sprite}},game:{getSelf:()=>self,getServerProxy:()=>({_events:{FsCAddFriendsNtf:{caller:manager}}})},storage:{get:k=>storage.get(k),set:(k,v)=>storage.set(k,structuredClone(v))},notify:m=>messages.push(m),reportError:e=>errors.push(e)};
 ctx.native=createPluginNative(ctx);
 function row(data){const r={data,vipIcon:{x:168,y:2,visible:false},vipSprite:{visible:false},addChild(p){this.pin=p},updateVipCrown(){this.vipIcon.visible=this.vipSprite.visible=false},updateGameStatus(){},initData(d){this.data=d}};rows.push(r);return r}
 return {scope,storage,messages,errors,requests,self,manager,a,b,stage,ctx,row};
}
test('原版截图恢复好友图标和行位置，不改置顶或请求资料', t => {
 const f = fixture(), capture = originalFrame(f.ctx);
 t.after(() => f.scope.dispose());
 const a = f.row(f.a), b = f.row(f.b);
 const view = { goodFriendsList: [a,b], gap: 2,
   itemResizeHandler() { this.goodFriendsList.forEach((item,i) => { item.y = 10 + i*22; item.height = 20; }); } };
 f.stage._children = [view,a,b];
 const runtime = createFriendManagement(f.ctx);
 runtime.togglePin('1000000002');
 capture(() => {
   assert.equal(b.pin.visible, false);
   assert.equal(b.vipSprite.visible, false);
   assert.deepEqual([a.y,b.y], [10,32]);
 });
 assert.deepEqual([a.y,b.y], [32,10]);
 assert.equal(b.pin.visible, true);
 assert.equal(b.vipSprite.visible, true);
 assert.equal(view.goodFriendsList[0], b);
 assert.deepEqual(f.requests, []);
});
test('native friend sorting, non-VIP pin and one-time rename are account isolated; disable restores owned UI',()=>{
 const f=fixture(),a=f.row(f.a),b=f.row(f.b),view={manager:f.manager,goodFriendsList:[a,b],itemResizeHandler(){this.layout=(this.layout||0)+1}};f.stage._children=[view,a,b];
 const run=createFriendManagement(f.ctx);
 assert.equal(run.togglePin('1000000002'),true);assert.equal(view.goodFriendsList[0],b);assert.equal(f.manager.GetGoodFriendsList()[0],f.b);
 assert.equal(b.pin.visible,true);assert.equal(b.vipSprite.visible,true);assert.equal(b.vipIcon.visible,false);
 assert.equal(run.togglePin('1000000002'),true);assert.equal(view.goodFriendsList[0],a);assert.equal(b.vipSprite.visible,false);assert.equal(run.togglePin('1000000002'),true);
 f.b.FriendNickname='B2';run.tick();assert.equal(f.messages.length,1);run.tick();assert.equal(f.messages.length,1);
 assert.equal(run.getRecord().changes[0].id,'1000000002');
 f.self.ClientId=1000000009;run.tick();assert.deepEqual(run.getRecord().pins,[]);assert.equal(run.getRecord().changes.length,0);
 f.scope.dispose();assert.equal(b.pin.destroyed,true);assert.equal(b.vipSprite.visible,false);assert.equal(Object.hasOwn(b,'initData'),true);
});
test('byte friendID is never persisted; unresolved users are requested once, storage failures preserve baseline',()=>{
 const f=fixture();f.a.userData=null;const run=createFriendManagement(f.ctx);assert.deepEqual(f.requests,['A']);run.tick();assert.deepEqual(f.requests,['A']);
 assert.equal(run.getRecord().friends['0000000001'],undefined);assert.equal(run.togglePin(1),false);
 f.b.FriendNickname='new';f.ctx.storage.set=()=>{throw Error('disk full')};run.tick();assert.equal(run.getRecord().friends['1000000002'].name,'B');assert.equal(f.messages.length,0);assert.match(run.getRecord().error,/disk full/);f.scope.dispose();
});

test('login pages prioritize saved pins and the profile reply reorders only the verified friend before polling', t => {
 t.mock.timers.enable({apis:['setTimeout','setInterval']});
 const f = fixture(), handlers = new Map();
 t.after(() => f.scope.dispose());
 const proxy = f.ctx.game.getServerProxy();
 proxy.on = (type, _, fn) => handlers.set(type, fn);
 proxy.off = (type, _, fn) => { if (handlers.get(type) === fn) handlers.delete(type); };
 f.ctx.game.getServerProxy = () => proxy;

 const a = f.row(f.a), b = f.row(f.b);
 const reusedName = {...f.b, FriendNickname:'C'};
 const c = f.row(reusedName);
 const view = {manager:f.manager, goodFriendsList:[], itemResizeHandler(){}};
 f.stage._children = [view,a,b,c];
 let list = [];
 f.manager.GetGoodFriendsList = () => [...list].sort(f.manager.sortFriend);
 f.storage.set('friends:1000000000', {
   version:1, pins:['1000000002','1000000003','1000000004'],
   friends:{1000000002:{name:'B'},1000000003:{name:'C'},1000000004:{name:'Absent'}}, changes:[],
 });
 f.a.userData = f.b.userData = reusedName.userData = null;
 const runtime = createFriendManagement(f.ctx);
 assert.deepEqual(f.requests, []);

 list = [f.a,f.b,reusedName];
 view.goodFriendsList.push(a,b,c);
 handlers.get('FsCAddFriendsNtf')();
 t.mock.timers.tick(1);
 assert.deepEqual(f.requests, ['B','C']);
 assert.deepEqual(view.goodFriendsList, [a,b,c]);

 f.b.userData = {ClientId:1000000002};
 reusedName.userData = {ClientId:1000000099};
 assert.deepEqual(f.manager.GetGoodFriendsList(), [f.b,f.a,reusedName]);
 handlers.get('decodeClientUserBaseInfoRep')({Protocol:{Data:{ProtoObj:{nickname_usertempid:1000000002}}}});
 t.mock.timers.tick(1);
 assert.deepEqual(view.goodFriendsList, [b,a,c]);
 assert.equal(b.pin.visible, true);
 assert.equal(c.pin.visible, false);
 assert.deepEqual(f.requests, ['B','C']);

 t.mock.timers.tick(500);
 assert.deepEqual(f.requests, ['B','C','A']);
 f.self.ClientId = 1000000009;
 assert.deepEqual(f.manager.GetGoodFriendsList(), [f.a,f.b,reusedName]);
 runtime.dispose();
 assert.equal(handlers.size, 0);
});

test('native friend menu adds and removes native pin action with current stable target',()=>{
 const f=fixture();function button(label){return {label,on(e,c,fn){(this.events||={})[e]=fn},off(e,c,fn){if(this.events && this.events[e]===fn)delete this.events[e]},destroy(){this.destroyed=true}}}
 const menu={useType:5,userName:'B',userData:f.b.userData,allBtnList:[],showBtnList:[],getBtn(label){const b=button(label);this.allBtnList.push(b);return b},updateOptMenu(){this.showBtnList=[];this.layoutBtn()},layoutBtn(){this.layout=(this.layout||0)+1},removeSelf(){this.closed=true}};f.stage._children=[menu];
 const run=createFriendManagement(f.ctx);assert.equal(menu.showBtnList[0].label,'置顶好友');menu.showBtnList[0].events.click();assert.equal(run.getRecord().pins[0],'1000000002');
 menu.updateOptMenu();assert.equal(menu.showBtnList[0].label,'取消置顶');const b=menu.showBtnList[0];f.scope.dispose();assert.equal(b.destroyed,true);assert.equal(menu.showBtnList.length,0);assert.equal(menu.allBtnList.length,0);
});

test('flat native menu buttons release draw commands on every close and reopen',()=>{
 const f=fixture(), commands=[], removed=[];
 const menu={useType:5,userName:'B',allBtnList:[],showBtnList:[],
  getBtn(label){const command={text:label};commands.push(command);const b={label,on(){},off(){},clear(){commands.splice(commands.indexOf(command),1)}};this.allBtnList.push(b);return b},
  removeDrawChild(button,dispose){assert.equal(dispose,true);button.clear();removed.push(button)},
  updateOptMenu(){this.showBtnList=[];this.layoutBtn()},layoutBtn(){},removeSelf(){f.stage._children=[]}};
 f.stage._children=[menu];const runtime=createFriendManagement(f.ctx);
 for(let i=0;i<30;i++){
  assert.equal(commands.length,1);assert.equal(menu.showBtnList.length,1);
  f.stage._children=[];runtime.tick();assert.equal(commands.length,0);assert.equal(menu.allBtnList.length,0);
  f.stage._children=[menu];runtime.tick();menu.updateOptMenu();
 }
 assert.equal(removed.length,30);assert.deepEqual(f.scope.dispose(),[]);assert.equal(commands.length,0);assert.equal(menu.allBtnList.length,0);
});

test('native host binds before first positioning; visible menus never acquire a late row',()=>{
 const f=fixture(),base={label:'个人信息',height:20},frames=[];
 const menu={useType:5,userName:'B',showBtnList:[base],allBtnList:[base],height:80,y:50,
  getBtn(label){const b={label,height:20,on(){},off(){},destroy(){}};this.allBtnList.push(b);return b},
  layoutBtn(){this.height=60+20*this.showBtnList.length;if(this.y+this.height>140)this.y-=this.height},
  updateOptMenu(){this.showBtnList=[base];this.layoutBtn()},ShowOptMenu(){this.updateOptMenu()}};
 const host={optMenu:menu,addChild(node){node.parent=this;f.stage._children=[this,node]},ResetOptMenuPos(){},ShowUserOptMenu(){this.addChild(this.optMenu);menu.y=50;menu.ShowOptMenu();frames.push([menu.y,menu.height])}};
 f.stage._children=[];f.ctx.game.getScene=()=>({ged:{_events:{SHOW_TEXT_PROMPT:{caller:host}}}});
 const runtime=createFriendManagement(f.ctx);host.ShowUserOptMenu();
 assert.deepEqual(frames,[[-50,100]]);assert.equal(menu.showBtnList[0].label,'置顶好友');
 for(let i=0;i<10;i++)runtime.tick();assert.deepEqual([menu.y,menu.height],frames[0]);
 f.scope.dispose();
 const g=fixture();menu.showBtnList=[base];menu.height=80;menu.y=50;g.stage._children=[menu];
 const late=createFriendManagement(g.ctx);late.tick();assert.deepEqual([menu.y,menu.height],[50,80]);assert.equal(menu.showBtnList.length,1);
 menu.ShowOptMenu();assert.equal(menu.showBtnList.length,2);g.scope.dispose();
});

test('missing friends wait for loaded stable complete IDs, notify once across reloads and reset after re-add',t=>{
 const f=fixture(); let now=100000;const original=Date.now;Date.now=()=>now;t.after(()=>{Date.now=original;f.scope.dispose()});
 let list=[f.a,f.b]; f.manager.GetGoodFriendsList=()=>list;f.manager.firstPageCome=false;
 const run=createFriendManagement(f.ctx);list=[];run.tick();now+=6000;run.tick();assert.equal(f.messages.length,0);
 f.manager.firstPageCome=true;list=[{...f.a,userData:null}];run.tick();now+=6000;run.tick();assert.equal(f.messages.length,0);
 list=[f.a];run.tick();now+=6000;run.tick();assert.equal(f.messages.length,1);assert.match(f.messages[0],/1000000002.*可能你将其删除了或者被删除/);
 run.tick();assert.equal(f.messages.length,1);run.dispose();
 const reload=createFriendManagement(f.ctx);now+=6000;reload.tick();assert.equal(f.messages.length,1);
 list=[f.a,f.b];reload.tick();assert.ok(reload.getRecord().friends['1000000002'].missingAt);
 list=[f.a];reload.tick();now+=6000;reload.tick();assert.equal(f.messages.length,1);
 list=[f.a,f.b];reload.tick();now+=6000;reload.tick();assert.equal(reload.getRecord().friends['1000000002'].missingAt,undefined);
 list=[];reload.tick();now+=6000;reload.tick();assert.equal(f.messages.length,2);
 assert.match(f.messages[1],/1000000001/);assert.match(f.messages[1],/1000000002/);
});
test('successful native local deletion records the event quietly and purges the old friend data',t=>{
 const f=fixture();t.after(()=>f.scope.dispose());let list=[f.a,f.b];f.manager.GetGoodFriendsList=()=>list;f.manager.firstPageCome=true;
 f.manager.operatorFriendSuccess=function(p){if(p.Type===2)list=list.filter(x=>x.FriendNickname!==p.FriendName)};
 f.manager.GetFriendByNickName=name=>list.find(friend=>friend.FriendNickname===name);
 const original=f.manager.operatorFriendSuccess,run=createFriendManagement(f.ctx);run.togglePin('1000000002');f.b.FriendNickname='B2';run.tick();
 let deleted;run.onDeleted(id=>deleted=id);
 // A failed reply never reaches the native success handler.
 run.tick();assert.ok(run.getRecord().friends['1000000002']);assert.deepEqual(run.getRecord().manualDeletions,[]);
 const count=f.messages.length, packet={Type:2,GroupID:1,FriendName:'B2'};
 f.manager.operatorFriendSuccess(packet);
 f.manager.operatorFriendSuccess(packet);
 const saved=f.storage.get('friends:1000000000');assert.equal(deleted,'1000000002');assert.equal(saved.friends['1000000002'],undefined);assert.deepEqual(saved.pins,[]);assert.deepEqual(saved.changes,[]);
 const deletion=run.getRecord().manualDeletions[0];
 assert.deepEqual(deletion,{id:'1000000002',name:'B2',at:deletion.at}); assert.ok(deletion.at>0);
 assert.deepEqual(run.getRecord().manualDeletions,[deletion]);
 run.tick();assert.equal(f.messages.length,count);run.dispose();assert.equal(f.manager.operatorFriendSuccess,original);
 const reload=createFriendManagement(f.ctx);
 assert.deepEqual(reload.getRecord().manualDeletions,[deletion]);
 f.self.ClientId=1000000009;reload.tick();assert.deepEqual(reload.getRecord().manualDeletions,[]);
});

test('conflicting names for the same ID do not toggle the saved name or replay its rename notice',t=>{
 const f=fixture();t.after(()=>f.scope.dispose());
 const renamed={...f.b,FriendNickname:'B2'};
 let list=[f.a,f.b];f.manager.GetGoodFriendsList=()=>list;
 const run=createFriendManagement(f.ctx);
 list=[f.a,f.b,renamed];run.tick();run.tick();list.reverse();run.tick();
 assert.equal(run.getRecord().friends['1000000002'].name,'B');assert.deepEqual(f.messages,[]);
 list=[f.a,renamed];run.tick();run.tick();
 assert.equal(run.getRecord().changes.length,1);assert.equal(f.messages.length,1);
 run.dispose();
 const reload=createFriendManagement(f.ctx);reload.tick();assert.equal(f.messages.length,1);
 renamed.FriendNickname='B3';reload.tick();assert.equal(f.messages.length,2);
});

test('a saved deletion suppresses stale friend snapshots even when cleanup needs a retry',t=>{
 const f=fixture(); let now=100000;const original=Date.now;Date.now=()=>now;t.after(()=>{Date.now=original;f.scope.dispose()});
 let list=[f.a,f.b];f.manager.GetGoodFriendsList=()=>list;f.manager.firstPageCome=true;
 f.manager.operatorFriendSuccess=()=>{list=[f.a]};
 const run=createFriendManagement(f.ctx), save=f.ctx.storage.set;
 f.ctx.storage.set=(key,value)=>{if(key.startsWith('friends:'))throw Error('disk full');save(key,value)};
 f.manager.operatorFriendSuccess({Type:2,GroupID:1,FriendName:'B'});
 assert.equal(run.getRecord().manualDeletions.length,1);assert.match(run.getRecord().error,/disk full/);
 run.tick();assert.equal(run.getRecord().manualDeletions.length,1);run.dispose();
 f.ctx.storage.set=save;
 const reload=createFriendManagement(f.ctx);now+=6000;reload.tick();
 assert.equal(reload.getRecord().friends['1000000002'],undefined);
 assert.equal(reload.getRecord().manualDeletions.length,1);assert.deepEqual(f.messages,[]);
});
test('missing friend persistence failure retries without consuming notice',t=>{
 const f=fixture();let now=100000;const original=Date.now;Date.now=()=>now;t.after(()=>{Date.now=original;f.scope.dispose()});
 let list=[f.a,f.b];f.manager.firstPageCome=true;f.manager.GetGoodFriendsList=()=>list;const run=createFriendManagement(f.ctx);
 list=[];run.tick();now+=6000;const save=f.ctx.storage.set;f.ctx.storage.set=()=>{throw Error('full')};run.tick();assert.equal(f.messages.length,0);
 f.ctx.storage.set=save;run.tick();assert.equal(f.messages.length,1);
});

test('friend changes share the upper banner and switching account clears previous notices',t=>{
 const f=fixture(),shown=[];let clears=0,now=100000;const original=Date.now;Date.now=()=>now;
 t.after(()=>{Date.now=original;f.scope.dispose()});let list=[f.a,f.b];f.manager.GetGoodFriendsList=()=>list;f.manager.firstPageCome=true;
 const run=createFriendManagement(f.ctx,{clear(){clears++},showMessage(message){shown.push(message)}});
 f.a.FriendNickname='A2';run.tick();assert.match(shown[0],/可能改名/);assert.equal(f.messages.length,0);
 list=[f.a];run.tick();now+=6000;run.tick();assert.match(shown[1],/1000000002.*可能你将其删除了或者被删除/);assert.equal(f.messages.length,0);
 const before=clears;f.self.ClientId=1000000009;run.tick();assert.equal(clears,before+1);
});
