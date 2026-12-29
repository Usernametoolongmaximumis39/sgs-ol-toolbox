import test from 'node:test';
import assert from 'node:assert/strict';
import { modelFixture } from './fixtures/poker-model.js';
import { createGameAdvisor } from '../src/plugins/poker-lobby/live/local-advisor.js';

const flush = () => new Promise(resolve => setImmediate(resolve));
const proof = '1'.repeat(32);
const ticket = 'sgspoker1.4000.' + proof + '.' + '2'.repeat(32);
const prompt = low => ({ opt_seat:1, opt_time:20, opt_index:{high:8,low} });
const result = { move:{type:1, rank:7, score:7, cards:[{id:30700, rank:7, suit:3}]}, reason:4 };
const settled = (beans, id = '1234567890') => ({ settled:true, settlement:{raw:{game_id:id}},
  player:{seat:1,role:3,result:beans < 0 ? 1 : 0,beans} });
const hand = [40600,31500,40700,20900,30900,10500,10900,31300,20500,11400,11000,40300,40500,20800,10600,11500,31000];

async function start(t, settings, auto = false) {
  const calls = [], win = Object.assign(new EventTarget(), { performance });
  let ws, network = 0;
  win.fetch = () => { network++; throw Error(); };
  win.WebSocket = class {
    constructor(url, protocol) {
      ws = this;
      this.protocol = protocol;
      this.readyState = 1;
      queueMicrotask(() => this.receive({type:'hello',proof}));
    }
    send(raw) {
      const data = JSON.parse(raw);
      if (data.type === 'pair') queueMicrotask(() => this.receive({type:'ready',
        health:{version:'XS4.5',model:'test',modelVersion:'v4.5',modelScheme:'B'}}));
      else calls.push(data);
    }
    receive(data) { this.onmessage?.({data:JSON.stringify(data)}); }
    close() { this.readyState = 3; }
  };
  const f = modelFixture(win, { ...settings, createAdvisor:createGameAdvisor });
  t.after(() => { f.ctx.scope.dispose(); assert.equal(network,0); });
  const local = f.advisor.local;
  await local.connect(ticket);
  assert.equal(local.view().connected,true);
  if (auto) local.takeover(true);
  const reply = async (answer = result, id = calls.at(-1).id) => {
    ws.receive({id,ok:true,result:answer});
    await flush();
  };
  return { ...f, local, calls, reply, ws };
}

test('本地默认只提示，同一手不重复查询，不发送身份、原生令牌或暗牌，云端互斥', async t => {
  const f = await start(t);
  await f.advisor.enable(true);
  assert.equal(f.advisor.view().enabled,false);
  f.turn();
  f.refresh();
  assert.equal(f.calls.length,1);
  const {q,op,changed} = f.calls[0];
  assert.equal(op,'play');
  assert.equal(changed,0);
  assert.equal(q.baseRate,2);
  assert.doesNotMatch(JSON.stringify(q), /7890123|SecretName|HiddenData|999991|31300|tableId|account|nickname|optionKey/);
  await f.reply();
  assert.match(f.local.view().suggestion,/7/);
  assert.deepEqual(f.sent,[]);
  f.played({seat_id:1,cards:[{card_id:30700}],put_score:7});
  f.turn();
  assert.equal(f.calls.at(-1).changed,1);
  f.player.id = '987654';
  f.advisor.syncAccount();
  assert.equal(f.local.view().connected,false);
  assert.equal(f.ws.readyState,3);
});

test('单局接管核对本席实体牌和轮次，响应只执行一次，结束不自动重开', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  const f = await start(t,{},true);
  f.turn();
  await f.reply();
  f.refresh();
  t.mock.timers.tick(1000);
  assert.deepEqual(f.sent,[201002]);
  assert.equal(f.messages[0].body.putCards[0].card_id,30700);
  f.advisor.onTableEvent('end',{},1);
  f.local.takeover(true);
  assert.equal(f.local.view().taking,false);
  assert.equal(f.calls.length,1);
});

test('模型选将和叫抢限制在当前菜单，无法指示换将', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  const f = await start(t,{cards:hand},true);
  f.receive(201021,{phase:101});
  f.receive(201006,{...prompt(1), general_ids:[8000,8012,8001]});
  assert.deepEqual(f.calls[0].q,[8000,8012,8001]);
  await f.reply({id:8001});
  t.mock.timers.tick(1000);
  assert.deepEqual(f.sent,[201007,201010]);
  f.receive(201011,{result_id:0});
  f.receive(201014,{...prompt(2),grab_times:1});
  assert.equal(f.calls.at(-1).op,'bid');
  assert.equal(f.calls.at(-1).q.grabTimes,1);
  assert.equal(f.calls.at(-1).q.hand.length,17);
  await f.reply({id:1});
  t.mock.timers.tick(1000);
  assert.equal(f.messages.at(-1).body.grab,1);
  const g = await start(t,{},true);
  g.receive(201021,{phase:101});
  g.receive(201006,{...prompt(3),general_ids:[8000,8012,8001]});
  await g.reply({id:8001,kind:'swap',slot:2});
  t.mock.timers.tick(1000);
  assert.equal(g.local.view().taking,false);
  assert.deepEqual(g.sent,[]);
});

test('开局菜单不全或非法出牌时提示手动操作', async t => {
  const f = await start(t,{},true);
  f.receive(201021,{phase:101});
  f.receive(201006,{...prompt(1),general_ids:[8000,8012]});
  assert.equal(f.local.view().taking,false);
  assert.match(f.local.view().status,/手动/);
  const g = await start(t,{},true);
  g.turn();
  await g.reply({move:{...result.move, cards:[{id:10700,rank:7,suit:1}]},reason:0});
  assert.equal(g.local.view().taking,false);
  assert.deepEqual(g.sent,[]);
});

test('技能响应保留本地菜单校验，推理超时停下且不采用迟到结果', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  const f = await start(t,{landlord:1},true);
  f.receive(201030,{...prompt(5),opt_type:6,options:[0,1]});
  t.mock.timers.tick(1000);
  assert.equal(f.calls.length,0);
  assert.deepEqual(f.messages.at(-1).body.options,[0]);
  const g = await start(t,{},true);
  g.turn();
  t.mock.timers.tick(8501);
  assert.equal(g.local.view().taking,false);
  assert.match(g.local.view().status,/超时/);
  await g.reply();
  t.mock.timers.tick(1200);
  assert.deepEqual(g.sent,[]);
});

test('权限未获准或等待授权时取消配对，不创建本机连接', async t => {
  let opened = 0;
  const win = Object.assign(new EventTarget(),{performance,WebSocket:class { constructor() { opened++; } }});
  const f = modelFixture(win,{createAdvisor:createGameAdvisor});
  t.after(()=>f.ctx.scope.dispose());
  const local = f.advisor.local;
  let granted = false;
  f.ctx.permissions = {has:()=>granted,request:async()=>false};
  await local.connect(ticket);
  assert.equal(local.view().connected,false);
  assert.match(local.view().status,/未允许/);
  let finish;
  f.ctx.permissions.request = ()=>new Promise(resolve=>{finish=resolve;});
  const pending = local.connect(ticket);
  local.disconnect();
  granted = true;
  finish(true);
  await pending;
  assert.equal(opened,0);
  assert.equal(local.view().connecting,false);
});

test('手动停止、权限撤销、失联和卸载都清除延时操作，旧局回复不能生效', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  for (const stop of [f => f.local.takeover(false), f => f.advisor.manual(), f => f.ws.onclose(),
    f => f.ctx.scope.dispose(), f => f.table.dispose(), f => { f.ctx.permissions = {has:()=>false}; },
    f => f.proxy.ConnId++, f => { f.player.replay = true; }]) {
    const f = await start(t,{},true);
    f.turn();
    await f.reply();
    stop(f);
    t.mock.timers.tick(1500);
    assert.equal(f.local.view().taking,false);
    assert.deepEqual(f.sent,[]);
  }
  const g = await start(t,{},true);
  g.turn();
  g.turn();
  await g.reply(result,1);
  t.mock.timers.tick(1000);
  assert.deepEqual(g.sent,[]);
  await g.reply(result,2);
  t.mock.timers.tick(1000);
  assert.deepEqual(g.sent,[201002]);
});

async function lobbyFixture(t) {
  const f = await start(t);
  f.table.dispose();
  const actions = {
    starts:0, stops:0, assignedTable:77, automaticPhase:'idle', canStartAutomatic:true,
    startAutomatic(allow) {
      if (!allow()) return false;
      this.starts++;
      this.automaticPhase = 'queued';
      return true;
    },
    cancelAutomatic() { this.stops++; this.automaticPhase = 'cancelling'; return true; },
  };
  const lobby = { actions:()=>actions,happyBeans:()=>800 };
  const enter = (matchActions = actions) => {
    const table = new f.ctx.scope.constructor();
    f.ctx.scope.add(()=>table.dispose());
    const match = {account:f.player.id,proxy:f.proxy,connection:f.proxy.ConnId,selfSeat:1,
      tableId:77,room:{TableId:77},seats:[{id:1,clientId:f.player.id}]};
    actions.automaticPhase = 'seated';
    f.advisor.attach(table,()=>null,{read:()=>null},{match,matchActions});
    return { match, leave(){ match.room.TableId=0; actions.automaticPhase='idle'; table.dispose(); } };
  };
  const end = data=>f.advisor.onTableEvent('end',data,1);
  return { ...f, actions, lobby, enter, end };
}

test('断开保留本页流水，建议、接管一局与连打独立记账，切号清空', async t => {
  const {local,enter,end,lobby,actions,player,advisor} = await lobbyFixture(t);
  const first = enter();
  end({});
  end(settled(null));
  assert.equal(local.view().series.rows.length,0);
  end(settled(740,null));
  end(settled(740));
  first.leave();
  local.takeover(true);
  local.match(lobby);
  assert.equal(actions.starts,0);
  const second = enter();
  end(settled(-500,'56789'));
  second.leave();
  local.match(lobby);
  await flush();
  const third = enter();
  advisor.onTableEvent('surrender',{accepted:true,opponent:true},1);
  assert.equal(advisor.canReturn(third.match),true);
  end(settled(230,'56790'));
  third.leave();
  local.stopMatch();
  await flush();
  assert.equal(actions.starts,1);
  local.disconnect();
  const ledger = local.view().series;
  assert.deepEqual([ledger.income,ledger.cost,ledger.wins],[970,500,2]);
  assert.deepEqual(ledger.rows.map(r=>[r.mode,r.beans]),[['连打',230],['单局',-500],['建议',740]]);
  await local.connect(ticket);
  assert.equal(local.view().series,ledger);
  local.disconnect();
  const original = player.id;
  player.id = '123';
  assert.equal(local.view().series,null);
  advisor.syncAccount();
  player.id = original;
  assert.equal(local.view().series,null);
});

test('自动匹配只触发一次，等待取消回执时不再申请或接管，换号不代发取消', async t => {
  t.mock.timers.enable({apis:['setInterval']});
  for (const scenario of ['cancel','late','switch','wrong']) {
    const {local,lobby,actions,enter,player,advisor} = await lobbyFixture(t);
    local.match(lobby);
    local.match(lobby);
    await flush();
    local.takeover(true);
    assert.equal(local.view().taking,false);
    assert.equal(actions.starts,1);
    if (scenario==='switch') {
      player.id = '99';
      advisor.syncAccount();
    } else if (scenario==='wrong') enter({...actions});
    else {
      local.stopMatch();
      local.stopMatch();
      t.mock.timers.tick(500);
      assert.equal(local.view().matching,true);
      assert.equal(local.view().canMatch,false);
      if (scenario==='late') enter();
      else { actions.automaticPhase='idle'; t.mock.timers.tick(300); }
    }
    assert.equal(actions.stops,['switch','wrong'].includes(scenario) ? 0 : 1);
    assert.equal(local.view().matching,false);
    assert.equal(local.view().continuous,false);
    assert.equal(local.view().taking,false);
  }
});

test('缺结算、异常离桌、手动、托管、重连及服务器拒绝时取消下一局', async t => {
  for (const cause of ['missing','room','manual','trustee','sync','ack','permission','disconnect']) {
    const {local,lobby,actions,enter,end,advisor,ctx} = await lobbyFixture(t);
    local.match(lobby);
    await flush();
    const table = enter();
    assert.equal(local.view().continuous,true);
    if (cause==='manual') advisor.manual();
    if (cause==='ack') advisor.onTableEvent('ack',{accepted:false},1);
    if (cause==='trustee') advisor.onTableEvent('trustee',{enabled:true,seat:1},1);
    if (cause==='sync') advisor.onTableEvent('sync',{},1);
    if (cause==='permission') ctx.permissions={has:()=>false};
    end(cause==='missing' ? {} : settled(600));
    if (!['missing','room','disconnect'].includes(cause)) assert.equal(advisor.canReturn(table.match),false);
    table.leave();
    if (cause==='room') table.match.room.TableId=78;
    if (cause==='disconnect') local.disconnect();
    await flush();
    assert.equal(actions.starts,1,cause);
    assert.equal(local.view().continuous,false,cause);
    assert.equal(local.view().taking,false,cause);
  }
});

test('同桌金额或局号冲突撤回本笔，跨桌重复局号不重记也不续打', async t => {
  for (const conflict of [settled(120),settled(90,'555'),settled(-90),null]) {
    const {local,lobby,actions,enter,end,advisor} = await lobbyFixture(t);
    const first = enter();
    end(settled(-40,'555'));
    first.leave();
    local.match(lobby);
    await flush();
    const second = enter();
    if (conflict) end(settled(90));
    end(conflict || settled(-40,'555'));
    assert.equal(advisor.canReturn(second.match),false);
    assert.match(local.view().status,/结算重复或不一致/);
    second.leave();
    await flush();
    assert.equal(actions.starts,1);
    assert.deepEqual(local.view().series.rows.map(r=>r.beans),[-40]);
  }
});
