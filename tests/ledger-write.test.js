import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { Settings } from '../src/core/storage.js';
import { thresholdEditor } from '../src/plugins/ledger/thresholds.js';

const gold=100016,jade=21223901,lamp=79000001,other=78000001;
const row=(ID,name,threshold)=>({ID,name,threshold});
const rows=[row(gold,'元宝',1320),row(jade,'传世玉玺',0.1),row(lamp,'祈福灯',0),row(other,'祈福灯',56)];
const key=(id,owner='A')=>'threshold:'+owner+':'+id;
function editor(t){
  const dom=new JSDOM('<body><span></span><div></div></body>');
  t.after(()=>dom.window.close());
  const {document}=dom.window,box=document.querySelector('div'),status=document.querySelector('span');
  const stored=new Map(rows.map(r=>[key(r.ID),JSON.stringify(r.threshold)]));
  const writes=[],blocked=new Set();
  let owner='A',noReads=false,late=false;
  const settings=new Settings({
    getItem(k){
      if(noReads)throw new DOMException('blocked','SecurityError');
      return stored.get(k);
    },
    setItem(k,v){
      writes.push([k,v]);
      if(blocked.has(k))throw new DOMException('do not expose raw exception','QuotaExceededError');
      stored.set(k,v);
    }
  },'');
  const ctx={native:{account:()=>({id:owner})},scope:new AbortController(),settings};
  const ui={el(tag,cls,text=''){const n=document.createElement(tag);n.className=cls;n.textContent=text;return n;}};
  const controller={setThreshold(id,value,account){
    if(owner!==account||value<0||!Number.isFinite(value))return false;
    settings.set(key(id,account),value);
    if(late)throw Error('after write');
    refresh();return true;
  }};
  const render=thresholdEditor(ctx,ui,controller,box,status);
  const refresh=(list=rows)=>render({who:{id:owner},items:list.map(r=>({...r,threshold:settings.get(key(r.ID,owner),r.threshold)}))},undefined,'预警');
  refresh();
  const input=id=>document.querySelector('label[data-asset-id="'+id+'"] input');
  const issue=id=>document.querySelector('.threshold-issue[data-asset-id="'+id+'"]');
  function change(id,value){
    const target=input(id);
    target.focus();target.value=String(value);
    target.oninput();target.onchange();return target;
  }
  return {status,blocked,stored,writes,ctx,input,issue,change,refresh,
    switchOwner(id){owner=id;},blockReads(){noReads=true;},failLate(){late=true;}};
}

test('写入受阻回到已确认值，保留原节点并允许同值重试',t=>{
  const f=editor(t);
  f.blocked.add(key(gold));
  const n=f.change(gold,420);
  assert.equal(n.value,'1320');assert.equal(f.stored.get(key(gold)),'1320');
  assert.equal(f.status.textContent,'1 项未保存');
  assert.equal(f.issue(gold).getAttribute('role'),'status');
  assert.match(f.issue(gold).textContent,/未保存.*已恢复 1320.*重试/);
  assert.doesNotMatch(f.issue(gold).textContent,/do not expose/);
  assert.equal(n.getAttribute('aria-describedby'),f.issue(gold).id);
  assert.equal(n.validationMessage,'');f.refresh();
  assert.equal(n,f.input(gold));assert(n.matches(':focus'));
  assert.equal(f.writes.length,1);
  f.blocked.clear();f.change(gold,420);
  assert.equal(f.writes.length,2);assert.equal(f.stored.get(key(gold)),'420');
  assert.equal(f.issue(gold),null);assert(!n.hasAttribute('aria-describedby'));
  assert.equal(f.status.textContent,'预警');
});

test('同名同尾、关闭零和小数分别恢复，其他项提交不清除错误',t=>{
  const f=editor(t);
  f.blocked.add(key(jade));f.blocked.add(key(lamp));
  assert.equal(f.change(jade,0).value,'0.1');assert.equal(f.change(lamp,80).value,'0');
  assert.equal(f.status.textContent,'2 项未保存');assert.match(f.issue(lamp).textContent,/79000001.*0（关闭）/);
  f.change(other,23);assert.equal(f.stored.get(key(other)),'23');
  assert.equal(f.status.textContent,'2 项未保存');
  f.blocked.delete(key(jade));f.change(jade,0);
  assert.equal(f.stored.get(key(jade)),'0');assert.equal(f.status.textContent,'1 项未保存');
  assert(f.issue(lamp));assert.equal(f.issue(jade),null);
  f.refresh(rows.filter(r=>r.ID!==lamp));
  assert.equal(f.issue(lamp),null);assert.equal(f.status.textContent,'预警');
});

test('写失败先核对其他窗口当前值，读取也受限才保留上一次确认的零',t=>{
  const f=editor(t);
  f.blocked.add(key(gold));f.blocked.add(key(lamp));
  f.input(gold).focus();f.stored.set(key(gold),'37');
  assert.equal(f.change(gold,420).value,'37');
  assert.match(f.issue(gold).textContent,/恢复 37/);
  f.blockReads();assert.equal(f.change(lamp,420).value,'0');
  assert(f.issue(lamp));assert.equal(f.stored.get(key(gold)),'37');
});

test('切号间隙和已卸载节点不提交旧值，错误提示不随账号迁移',t=>{
  const f=editor(t);
  f.blocked.add(key(gold));const old=f.change(gold,420);
  f.switchOwner('B');old.value='88';old.onchange();
  f.refresh();old.onchange();
  assert.equal(f.writes.length,1);assert(!old.isConnected);
  assert.equal(f.issue(gold),null);assert.equal(f.status.textContent,'预警');
  f.ctx.scope.abort();f.change(gold,33);assert.equal(f.writes.length,1);
});

test('输入校验失败保留原生纠错，写后通知出错不回退已保存的值',t=>{
  const f=editor(t);
  const invalid=f.change(gold,-5);
  assert.match(invalid.validationMessage,/非负整数/);
  assert.equal(f.writes.length,0);assert.equal(f.issue(gold),null);
  f.failLate();f.change(gold,420);
  assert.equal(f.stored.get(key(gold)),'420');
  assert.equal(invalid.value,'420');assert.equal(f.issue(gold),null);
});
