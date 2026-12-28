import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSync } from 'esbuild';
import { JSDOM } from 'jsdom';

for (const beta of [false,true]) test('工单定时通知、账号隔离和公测信箱互不覆盖 · '+(beta?'beta':'dev'),async t=>{
  const {window}=new JSDOM('<body/>',{runScripts:'outside-only'});
  t.after(()=>window.close());
  const source=buildSync({entryPoints:['src/core/feedback.js'],bundle:true,write:false,format:'iife',globalName:'feedback',
    define:{__SGS_TOOLBOX_BETA__:String(beta)}}).outputFiles[0].text;
  window.eval(source);
  const saved = new Map([['token:42','a'.repeat(64)],['seen:42',beta?18:0]]);
  let poll,active='42',notices=0,view,reply=false;
  const calls=[];
  const after=()=>new Promise(resolve=>setImmediate(resolve));
  function post(kind){
    return async (path,body)=>{
      assert.equal(path,'/replies');
      calls.push([kind,body.tokens[0],body.received[0]]);
      const sequence=kind==='beta'?19:1;
      const item={sequence,mailbox:0,message:'问题',reply:kind,repliedAt:1700000000};
      return {status:200,body:{items:reply && body.received[0]<sequence?[item]:[]}};
    };
  }
  const inbox=window.feedback.createFeedbackInbox({win:window,getAccount:()=>({id:active}),
    scope:{interval(fn,ms){poll=fn;assert.equal(ms,60000);}},
    storage:{get:(key,value)=>saved.get(key)??value,set:(key,v)=>saved.set(key,v)},
    post:post(beta?'beta':'ticket'),webPost:post('ticket'),
    onChange:entry=>{view=entry;},onUnread:()=>notices++});
  inbox.check();await after();
  const token=await inbox.webToken(active);
  assert.equal(token===saved.get('token:42'),!beta);
  inbox.refresh();await after();
  assert.equal(view.unread,false);
  reply=true;
  poll();await after();
  assert.ok(view.unread);
  assert.equal(notices,beta?2:1);
  assert.deepEqual(Array.from(view.items,x=>x.reply).sort(),beta?['beta','ticket']:['ticket']);
  inbox.markRead();
  poll();await after();
  assert.equal(notices,beta?2:1);
  assert.equal(view.unread,false);
  assert.equal(view.items.length,beta?2:1);
  assert.deepEqual(calls.at(-1),['ticket',token,1]);
  if(beta)assert.deepEqual(calls.at(-2),['beta','a'.repeat(64),19]);
  active='43';inbox.check();await after();
  assert.equal(view.items.length,0);
  assert.equal(view.unread,false);
});
