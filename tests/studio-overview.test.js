import test from 'node:test';
import assert from 'node:assert/strict';
import {boardSettings,boardState,changeBoard} from '../src/ui/studio/overview-model.js';
import {Settings} from '../src/core/storage.js';

const pref='studio.overview.v1:';
function storage(){
  const local=new Map();
  const usable={getItem:k=>local.get(k)??null,setItem:(k,v)=>local.set(k,v)};
  const settings=new Settings(usable);
  return {settings,local,full:owner=>settings.prefix+pref+owner};
}
test('副屏布局是独立的显示偏好，打开和临时放大不会写入旧布局',()=>{
  const {settings,local}=storage();
  settings.set('infoLayouts.v1:22',{active:2,windows:{deck:{open:false}}});
  const previous=[...local.entries()];
  const a=boardSettings(settings,22);
  assert.deepEqual([...local.entries()],previous);
  assert.equal(a.change('hidden','deck'),true);
  assert.equal(a.change('brief','ledger'),false);
  assert.equal(a.change('zoom'),true);assert.equal(a.change('group','number'),true);
  assert.equal(a.change('move','assets','results'),true);
  assert.equal(a.change('move','unknown','deck'),false);
  assert.deepEqual(a.current.order,['deck','ledger','assets','results']);
  assert.deepEqual(a.current.hidden,['deck']);
  assert.equal(a.current.group,'number');
  assert.deepEqual(boardSettings(settings,22).current,a.current);
  assert.deepEqual(boardSettings(settings,23).current,boardState());
  assert.deepEqual([...local.entries()][0],previous[0]);
});
test('副屏最少保留一个内容区，移动和还原不写丢已有的扩展',()=>{
  const {settings}=storage();
  const extended={...boardState(),future:{opaque:[12,'保留']}};
  settings.set(pref+3,extended);
  const prefs=boardSettings(settings,3);
  for(const k of ['results','ledger','assets'])assert(prefs.change('hidden',k));
  const last=prefs.current;
  assert.equal(prefs.change('hidden','deck'),false);
  assert.deepEqual(last.hidden,['results','ledger','assets']);
  assert.equal(prefs.change('group','other'),false);
  assert.equal(prefs.change('move','deck','assets'),true);
  assert.deepEqual(last.order,boardState().order);
  assert.deepEqual(changeBoard(last,'hidden','assets').hidden,['results','ledger']);
  assert(prefs.change('reset'));
  assert.deepEqual(settings.get(pref+3),extended);
});
test('无权覆盖、并发变更、未来格式和损坏偏好都切到临时调整',()=>{
  const {settings,local,full}=storage();
  const a=boardSettings(settings,7),b=boardSettings(settings,7);
  assert(a.change('zoom'));
  assert(b.change('group','suit'));assert.equal(b.temporary,true);
  assert.deepEqual(a.current,settings.get(pref+7));
  const corrupt=['null','{','[]',...[
    {version:3},{order:['ledger']},{hidden:['ledger','ledger']},{brief:['thirdparty']},{zoom:1.2},{group:null},
    {brief:['ledger']},{order:['deck','results','assets','assets']},{hidden:boardState().order}
  ].map(p=>JSON.stringify({...boardState(),...p}))];
  for(const value of corrupt){
    local.set(full(77),value);
    const draft=boardSettings(settings,77);
    assert(draft.temporary);
    assert(draft.change('brief','deck'));assert(draft.change('reset'));
    assert.equal(local.get(full(77)),value);
  }
  const noSpace=new Settings({getItem:()=>null,setItem(){throw Error('full');}});
  const draft=boardSettings(noSpace,151);
  assert(draft.change('zoom'));assert.equal(draft.current.zoom,1);assert(draft.temporary);
});
