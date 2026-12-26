import assert from 'node:assert/strict';
import test from 'node:test';
import { mountPluginUI } from '../src/ui/plugin-ui.js';
import { validateCard, queryCards } from '../src/plugins/recharge/legacy-cards.js';
import { activate } from '../src/plugins/recharge/index.js';
import { ResourceScope } from '../src/core/resources.js';
import { JSDOM } from 'jsdom';
test('legacy purchase requires exact fresh quote and explicit inactive state',()=>{const info={cards:[{cardType:2,cardId:12981201,payType:1,priceNum:1200}]},data={code:0,datas:[{type:2,bActive:false}]};assert.equal(validateCard(2,info,data).id,12981201);for(const bActive of [true,undefined,null])assert.throws(()=>validateCard(2,info,{code:0,datas:[{type:2,bActive}]}));assert.throws(()=>validateCard(3,info,data));info.cards[0].priceNum++;assert.throws(()=>validateCard(2,info,data));});
test('cancelled query removes both native event handlers',async()=>{const handlers=new Map(),proxy={on(e,c,f){handlers.set(e,f)},off(e){handlers.delete(e)}};const control=new AbortController();const promise=queryCards(proxy,{SendClientPrivilegeInfoReq(){},SendClientPrivilegeDataReq(){}},control.signal);assert.equal(handlers.size,2);control.abort();await assert.rejects(promise,/取消/);assert.equal(handlers.size,0);});

test('expiry reminders keep unknown distinct, deduplicate, reset account and release native listeners',async()=>{
 const dom=new JSDOM('<main></main>',{url:'https://web.sanguosha.com'}),scope=new ResourceScope(),handlers=new Map(),notes=[];let self={ClientId:1234567890};
 const proxy={_events:{},on(e,c,f){if(!handlers.has(e))handlers.set(e,[]);handlers.get(e).push({c,f});},off(e,c,f){handlers.set(e,(handlers.get(e)||[]).filter(x=>x.c!==c||x.f!==f));}};
 const send=rows=>handlers.get('ClientPrivilegeDataRep')?.forEach(x=>x.f({Protocol:{code:0,datas:rows}}));
 const values=new Map();let cleanup;
 const ctx={window:dom.window,document:dom.window.document,scope,settings:{get:(k,d)=>values.get(k)??d,set:(k,v)=>values.set(k,v)},notify:text=>notes.push(text),game:{getSelf:()=>self,getServerProxy:()=>proxy,getClass:()=>null}};
 ctx.ui={...mountPluginUI(ctx,()=>ctx),registerPanel(p){cleanup=p.render(dom.window.document.querySelector('main'));}};activate(ctx);
 send([{type:2,bActive:false}]);assert.equal(notes.length,0);
 const toggle=dom.window.document.querySelector('[aria-label="旧周卡到期提醒"]');assert.equal(toggle.checked,false);toggle.checked=true;toggle.dispatchEvent(new dom.window.Event('change'));
 send([{type:2}]);assert.equal(notes.length,0);send([{type:2,bActive:false}]);send([{type:2,bActive:false}]);assert.equal(notes.length,1);
 send([{type:2,bActive:true}]);send([{type:2,bActive:false}]);assert.equal(notes.length,2);
 self={ClientId:9876543210};send([{type:2,bActive:false}]);assert.equal(notes.length,2);
 cleanup();scope.dispose();assert.equal([...handlers.values()].flat().length,0);assert.equal(dom.window.document.querySelector('[data-sgs-recharge]'),null);dom.window.close();
});

const settle = () => new Promise(resolve => setImmediate(resolve));
function checkout(t, permissions) {
  const dom = new JSDOM('<main></main>', { url: 'https://web.sanguosha.com' });
  const { window } = dom, { document } = window;
  const scope = new ResourceScope(), handlers = new Map(), buys = [];
  const state = { self: { ClientId: 12345 }, quotes: 0, active: false, buys };
  const emit = (type, Protocol) => {
    for (const fn of handlers.get(type)?.values() ?? []) fn({ Protocol });
  };
  const welfare = {
    SendClientPrivilegeInfoReq() {
      state.quotes++;
      queueMicrotask(() => emit('ClientPrivilegeInfoRep', {
        cards: [{ cardType: 2, cardId: 12981201, payType: 1, priceNum: state.price ?? 1200 }],
      }));
    },
    SendClientPrivilegeDataReq() {
      queueMicrotask(() => emit('ClientPrivilegeDataRep', { code: 0, datas: [{ type: 2, bActive: state.active }] }));
    },
  };
  const buyer = { WebDirectReq: (...args) => buys.push(args) };
  state.proxy = {
    _events: { ClientPrivilegeInfoRep: { caller: welfare }, ClientDirectPurchaseRep: { caller: buyer } },
    on(type, owner, fn) {
      if (!handlers.has(type)) handlers.set(type, new Map());
      handlers.get(type).set(owner, fn);
    },
    off(type, owner) { handlers.get(type)?.delete(owner); },
  };
  const ctx = { window, document, scope, permissions,
    game: { getSelf: () => state.self, getClass: () => null, getServerProxy: () => state.proxy } };
  const panel = document.querySelector('main');
  ctx.ui = { ...mountPluginUI(ctx, () => ctx), registerPanel(spec) { state.close = spec.render(panel); } };
  t.after(() => { scope.dispose(); window.close(); });
  activate(ctx);
  state.click = async text => {
    const button = [...panel.querySelectorAll('button')].find(el => el.textContent === text);
    assert.ok(button && !button.disabled && !button.closest('[hidden]'), text);
    button.click();
    await settle();
  };
  state.status = () => panel.querySelector('[role=status]').textContent;
  return state;
}

test('direct purchase asks only on confirmation and denial never sends an order or consumes the duplicate guard', async t => {
  const requests = [];
  let response = false;
  const state = checkout(t, { request(name, reason) { requests.push({ name, reason }); return response; } });
  await state.click('旧周卡');
  await state.click('取消');
  assert.deepEqual(requests, []);
  await state.click('旧周卡');
  assert.equal(state.quotes, 2);
  await state.click('确认并继续');
  assert.equal(requests[0].name, 'spend');
  assert.match(requests[0].reason, /旧周卡/);
  assert.match(state.status(), /未打开直购/);
  assert.deepEqual(state.buys, []);
  response = true;
  await state.click('旧周卡');
  await state.click('确认并继续');
  assert.equal(state.quotes, 4);
  assert.deepEqual(state.buys, [[12981201, 1]]);
  await state.click('旧周卡');
  assert.match(state.status(), /本次已打开过/);
  assert.equal(requests.length, 2);
});

test('switching accounts before confirmation cancels even the permission request', async t => {
  let asks = 0;
  const state = checkout(t, { request() { asks++; return true; } });
  await state.click('旧周卡');
  state.self = { ClientId: 67890 };
  await state.click('确认并继续');
  assert.equal(asks, 0);
  assert.deepEqual(state.buys, []);
});

test('an outstanding spend request is bound to the original account, panel, connection, current price and grant', async t => {
  for (const scenario of ['closed', 'switched', 'reconnected', 'active', 'repriced', 'revoked', 'error', 'dismissed']) {
    await t.test(scenario, async t => {
      let answer, fail;
      const state = checkout(t, {
        request: () => new Promise((resolve, reject) => { answer = resolve; fail = reject; }),
        has: () => scenario !== 'revoked',
      });
      await state.click('旧周卡');
      await state.click('确认并继续');
      assert.equal(typeof answer, 'function');
      assert.equal(state.quotes, 1);
      assert.deepEqual(state.buys, []);
      if (scenario === 'closed') state.close();
      if (scenario === 'switched') state.self = { ClientId: 67890 };
      if (scenario === 'reconnected') state.proxy = { ...state.proxy };
      if (scenario === 'active') state.active = true;
      if (scenario === 'repriced') state.price = 1201;
      if (scenario === 'error') fail(Error('permission error'));
      else answer(scenario === 'dismissed' ? undefined : true);
      await settle();
      assert.deepEqual(state.buys, []);
      assert.equal(state.quotes, ['active', 'repriced', 'revoked'].includes(scenario) ? 2 : 1);
    });
  }
});

test('cores without a permissions API still require confirmation and a second quote', async t => {
  const state = checkout(t);
  await state.click('旧周卡');
  assert.deepEqual(state.buys, []);
  await state.click('确认并继续');
  assert.equal(state.quotes, 2);
  assert.deepEqual(state.buys, [[12981201, 1]]);
});
