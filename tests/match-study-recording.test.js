import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { setTimeout as flush } from 'node:timers/promises';
import { JSDOM } from 'jsdom';
import { createPluginNative } from '../src/core/plugin-native.js';
import { ResourceScope } from '../src/core/resources.js';
import { createRecording } from '../src/plugins/match-study/recording.js';
import { cleanDeal } from '../src/plugins/match-study/opening.js';
import { observeStudy } from '../src/plugins/match-study/observation.js';
import { observeChoices } from '../src/shared/stats/observe.js';
import { enable, record, nextSend, resultsRevision, studyScope } from '../src/shared/stats/store.js';
import { grantTraining, trainingRevision, boardRevision, legacyTrainingRevision } from '../src/shared/stats/training.js';

const deck = { CardList: [7123456], IsResume: false };
const starts = [deck, { Protocol: deck }, { ProtoObj: deck }, { Data: deck }, { msg: deck },
  { Data: { Protocol: deck } }, { Msg: { data: { protoObj: deck } } },
  { CardList: [], Protocol: { card_list: deck.CardList } }];

function sample(t, revision = trainingRevision, study = true, withRewards = false) {
  const bus = new EventEmitter(), scope = new ResourceScope();
  const state = { days: [], revoking: false };
  const f = {
    owner: { ClientId: 12345678 }, events: [], now: Date.UTC(2026, 11, 31), valid: true,
    scene: { SceneName: 'RogueLikeGameScene' },
    seats: [0, 1].map(Index => ({ Seat: { Index, IsFull: true, IsSelf: !Index, Hp: 3, MaxHp: 4,
      IsGeneralShow: true, General: { GeneralID: Index + 1 } } })),
    emit(name, data = {}) { bus.emit(name, data); },
    start(packet = deck) { f.emit('MsgGamePlayCardNtf', packet); },
    roster(Infos = [{SeatID:0,CharacterID:1},{SeatID:1,CharacterID:2}]) { f.emit('SmsgGameSetCharacter', { Infos }); },
    turn() { f.emit('MsgGameTurnNtf', { SeatID: 0, TurnCnt: 1 }); },
    play(target = 1) { f.emit('PubGsCUseCard', { SeatID:0, CardID:42, DestSeatIDs:[target] }); },
    end(extra = []) { f.emit('MsgGameOver', { Players: [{ SeatID:0, userId:12345678, Result:0 }, ...extra] }); },
    fight(packet) { f.start(packet); f.roster(); f.turn(); f.play(); f.end(); },
    get results() { return f.events.filter(e => e[0] === 'hill' && e[1].kind === 'w'); },
    get games() { return f.events.filter(e => e[0] === 'training').map(e => e[1]); },
  };
  const proxy = { on:(type, caller, fn) => bus.on(type, fn), off:(type, caller, fn) => bus.off(type, fn) };
  if (withRewards) f.scene.PveMgr = {
    ...proxy, AllDatas: { seasonData: { seasonId:6, roundId:1, difficulty:2, uniqueLogId:37 } },
  };
  const game = {
    getServerProxy: () => proxy, getSelf: () => f.owner, getScene: () => f.scene,
    getSelfSeatUI: () => f.seats[0], getSeatUIs: () => f.seats,
    getClass: k => k === 'GameContext' ? { GetSeatByUserId: () => ({Index:f.assigned ?? 0}), IsViewerOrReplay: () => !!f.viewer } : null,
    getSnapshot: () => ({ selfSeatId: 0, handCardIds: [42, 43], inGame: true }),
  };
  const ctx = { game, scope, window: globalThis, study, recording:createRecording() };
  ctx.native = createPluginNative(ctx);
  const dom = new JSDOM('<main><details data-shr-stats><div class="shr-body"></div></details></main>');
  f.panel = dom.window.document.querySelector('main');
  scope.add(ctx.recording.mount(f.panel));
  f.status = () => f.panel.querySelector('[data-study-diagnostics]');
  f.recording = ctx.recording;
  enable(state, globalThis, f.now, false, true, true, resultsRevision);
  state.permit.toolbox = study ? studyScope : true;
  if (revision) {
    grantTraining(state, f.now, 'f'.repeat(64));
    state.permit.training.rev = revision;
  }
  f.state = state;
  const observation = (study ? observeStudy : observeChoices)(ctx, state.permit, () => f.valid, (key, item, at) => {
    f.events.push([key, item]);
    record(state, globalThis, at, state.permit.epoch, key, item);
  }, assert.fail, () => f.now);
  f.close = observation.dispose;
  t.after(() => {
    f.close();
    assert.deepEqual(scope.dispose(), []);
    assert.deepEqual(bus.eventNames(), []);
    dom.window.close();
  });
  return f;
}

test('study recognizes the journal’s eight clean opening envelopes without collecting any deck or identity', async t => {
  const f = sample(t);
  for (const packet of starts) { f.fight(packet); await flush(); }
  assert.equal(f.results.length, 8);
  assert.equal(f.games.length, 8);
  assert.equal(f.state.days[0].aiQueue.length, 8);
  for (const game of f.games) {
    assert.equal(game.mode, 1);
    assert.deepEqual(game.events.at(-1), [12, 0, 0, 2]);
    assert.deepEqual(game.events.filter(r => r[0] === 4), [[4, 0, 42, 43]]);
    assert.doesNotMatch(JSON.stringify(game), /7123456|12345678/);
  }
  assert.match(f.status().textContent, /完成 8 局，跳过 0 局/);
  assert.doesNotMatch(JSON.stringify(nextSend(f.state,'browser',f.state.days[0].day)), /诊断|7123456|12345678/);
});

test('deal admission checks every wrapper, handles cycles, and never reads a deck entry or hand alias', () => {
  const list = [];
  Object.defineProperty(list, '0', { get() { assert.fail('deck read'); } });
  const packet = { Data: { CardList:list }, get hand_cards() { assert.fail('hand read'); } };
  packet.msg = packet;
  assert.equal(cleanDeal(packet), true);
  assert.equal(cleanDeal({data:{cardList:new Uint32Array([1, 2])}}), true);
  for (const bad of [
    {CardList:[]}, {hand_cards:[1]}, {card_list:'x'}, {CardList:new Array(2049)},
    {...deck, msg:{card_list:[1,2]}}, { Data:{get CardList(){ throw Error('invalid'); }} },
    ...['IsResume','is_send','IsHide','IsReplay','IsViewer','hidden'].map(key => ({...deck, Msg:{data:{[key]:1}}})),
    {...deck, data:{IsVisible:0}}, {...deck, Msg:{IsShow:false}},
    Array.from({length:13}).reduce(obj => ({msg:obj}), deck),
  ]) assert.equal(cleanDeal(bad), false);
});

test('a verified late Shanhe seat can recover the original deal before the first turn', async t => {
  const f = sample(t);
  f.seats[0].Seat.IsFull = false;
  f.start({Data:deck});
  f.roster();
  f.now += 500;
  f.seats[0].Seat.IsFull = true;
  f.turn(); f.play(); f.end();
  // Invalid repeats arriving before the result observer runs must not evict its proof.
  for (let i = 0; i < 12; i++) f.end();
  await flush();
  assert.equal(f.results.length, 1);
  assert.equal(f.games.length, 1);
  assert.match(f.status().textContent, /完成 1 局，跳过 0 局/);
  assert.equal(f.games[0].events.filter(r => r[0] === 5).length, 1);
  assert.equal(f.state.days[0].aiQueue.length, 1);
});

test('late opening preserves only count-only draws in order before the first verified turn', async t => {
  const f = sample(t);
  f.seats[0].Seat.IsFull = false;
  f.start({ msg:deck });
  f.roster();
  f.emit('PubGsCMoveCard', { FromZone:1, ToZone:5, ToID:0, CardCount:2,
    get CardIDs() { assert.fail('private draw'); } });
  f.emit('GsCUpdateRoleDataExNtf', { SeatID:1 });
  f.emit('PubGsCMoveCard', { FromZone:1, ToZone:5, ToID:1, CardCount:3, CardIDs:[123456,234567,345678] });
  f.seats[0].Seat.IsFull = true;
  f.turn(); f.play(); f.end();
  await flush();
  assert.equal(f.games.length, 1);
  const rows = f.games[0].events;
  assert.deepEqual(rows.filter(r => r[0] === 11), [[11,255,0,1,5,2],[11,255,1,1,5,3]]);
  assert(rows.findLastIndex(r => r[0] === 11) < rows.findIndex(r => r[0] === 5));
  assert.doesNotMatch(JSON.stringify(rows), /123456|234567|345678/);
});

test('deferred seats reject conflicting identity, early play, excess draws, or a destroyed controller', async t => {
  for (const kind of ['wrongOwner','moved','earlyPlay','excess','destroyed','earlyPublicMove']) {
    const f = sample(t);
    const ui = f.seats[0];
    ui.Seat.IsFull = false;
    if (kind === 'destroyed') ui.destroyed = true;
    if (kind === 'wrongOwner') ui.Seat.PlayerInfo = { ClientId:999 };
    f.start();
    if (kind === 'moved') f.assigned = 1;
    if (kind === 'earlyPlay') f.play();
    if (kind === 'earlyPublicMove')
      f.emit('PubGsCMoveCard', { FromZone:5, ToZone:2, FromID:1, CardCount:1, CardIDs:[1] });
    for (let i = 0; i < (kind === 'excess' ? 17 : 1); i++)
      f.emit('PubGsCMoveCard', { FromZone:1, ToZone:5, ToID:1, CardCount:2 });
    f.assigned = 0;
    ui.destroyed = false; ui.Seat.IsFull = true;
    delete ui.Seat.PlayerInfo;
    f.roster(); f.turn(); f.play(); f.end();
    await flush();
    assert.equal(f.results.length, 1, kind);
    assert.equal(f.games.length, 0, kind);
    assert.match(f.status().textContent, /开局座位未就绪/);
  }
});

test('missing announcements and later NPC seats require explicit public evidence', async t => {
  const f = sample(t);
  const opponent = f.seats[1].Seat;
  Object.defineProperty(opponent, 'HandCards', {get(){assert.fail('opponent hand');}});
  f.start(); f.turn(); f.play();
  f.seats.push({ Seat:{Index:2, Hp:2, IsFull:true, IsGeneralShow:true, General:{GeneralID:17}} });
  f.emit('GsCUpdateRoleDataExNtf', {SeatID:2});
  f.play(2); f.end([{SeatID:2,Result:1}]);
  await flush();
  assert.equal(f.games.length, 1);
  assert.deepEqual(f.games[0].events.filter(r => r[0] === 2), [[2,0,1],[2,1,2],[2,2,17]]);
  f.start(); f.roster(); f.turn(); f.play(); f.end([{SeatID:3,Result:1}]);
  await flush();
  assert.equal(f.results.length, 2);
  assert.equal(f.games.length, 1);
  assert.match(f.status().textContent, /公开座位名单不全/);
});

test('a concealed announcement cannot be undone by a stale public portrait', async t => {
  const f = sample(t);
  f.start();
  f.roster([{SeatID:0, CharacterID:1},{SeatID:1,IsHide:true,get CharacterID(){assert.fail('hidden');}}]);
  f.turn(); f.play(); f.end();
  await flush();
  assert.equal(f.games.length, 1);
  assert.deepEqual(f.games[0].events.filter(r => r[0] === 2), [[2,0,1],[2,1,0]]);
});

test('no late starts from a turn, a stale marker, a different scene or a different seat', async t => {
  const f = sample(t);
  const self = f.seats[0].Seat;
  for (const kind of ['noDeal','expired','room','changed','viewer','replay','offline','masked','resumed','unready']) {
    self.IsFull = false;
    if (kind === 'viewer') f.viewer = true;
    if (kind === 'replay') f.scene.IsReplay = true;
    if (kind === 'offline') f.emit('MsgReconnectGame');
    if (kind !== 'noDeal') f.start(kind === 'resumed' ? { ...deck, Data:{isResume:1} }
      : kind === 'masked' ? { ...deck, msg:{isHide:true} } : deck);
    if (kind === 'expired') f.now += 3001;
    if (kind === 'room') f.scene = {...f.scene};
    if (kind === 'offline') f.emit('MsgReconnectGameHand');
    if (kind === 'changed') f.assigned = 1;
    f.viewer = f.scene.IsReplay = false;
    self.IsFull = kind !== 'unready';
    f.roster(); f.turn();
    f.assigned = 0;
    self.IsFull = true;
    f.play(); f.end();
    await flush();
    assert.equal(f.games.length, 0, kind);
  }
  f.fight();
  await flush();
  assert.equal(f.games.length, 1);
});

test('unknown, unoccupied and contradictory UI seats cannot invent a roster', async t => {
  const f = sample(t), model = f.seats[1].Seat;
  for (const variant of ['unspecified','empty','duplicate','noGeneral','stale','hidden']) {
    model.IsFull = variant === 'unspecified' ? undefined : variant !== 'empty';
    model.IsGeneralShow = variant === 'noGeneral' ? undefined : true;
    if (variant === 'duplicate') f.seats.push(f.seats[1]);
    f.seats[1].seatAvatar = variant === 'stale' ? {generalId:17} : undefined;
    if (variant === 'hidden') model.General = {GeneralID:90909,IsHide:true};
    f.start(); f.turn(); f.play(); f.end();
    if (variant === 'duplicate') f.seats.pop();
    await flush();
    if (variant === 'hidden') assert.doesNotMatch(JSON.stringify(f.games), /90909/);
    else assert.equal(f.games.length, 0, variant);
  }
});

test('skips are local, counted only for matched results, and a stale acknowledgment cannot repopulate them', async t => {
  const f = sample(t);
  f.turn(); f.play(); f.end(); f.end();
  await flush();
  assert.equal(f.results.length, 1);
  assert.equal(f.games.length, 0);
  assert.match(f.status().textContent, /跳过 1 局.*\n最近跳过 山河图 · 未识别到完整发牌/);
  f.start(); f.roster(); f.turn(); f.end();
  await flush();
  assert.match(f.status().textContent, /缺少回合或行动/);
  const receipt = f.recording.receipt(true);
  receipt(false);
  assert.match(f.status().textContent, /首段上传未确认/);
  f.recording.receipt(false)(true, true);
  assert.match(f.status().textContent, /整局已收齐/);
  assert.doesNotMatch(JSON.stringify(f.state), /上传未确认|缺少回合|诊断/);
  f.close();
  assert(f.status().hidden);
  receipt(false);
  assert.doesNotMatch(f.status().textContent, /首段上传未确认|山河图/);
});

test('study recording never extends an older grant, a results-only choice or a separate runtime', async t => {
  for (const [revision, study] of [[null,true],[legacyTrainingRevision,true],[boardRevision,true],[trainingRevision,false]]) {
    const f = sample(t,revision,study);
    f.fight({ Data: deck });
    await flush();
    assert.equal(f.results.length, 1);
    assert.equal(f.games.length, 0);
    assert(f.status().hidden);
    assert.equal(f.state.days[0].aiQueue, undefined);
    if (revision) {
      f.fight();
      await flush();
      assert.equal(f.games.length, 1);
    }
  }
});

test('a withdrawal or account change between deal and settlement clears the deferred opening', async t => {
  for (const disconnect of ['account','withdraw','login']) {
    const f = sample(t);
    f.seats[0].Seat.IsFull = false;
    f.start();
    if (disconnect === 'withdraw') f.valid = false;
    if (disconnect === 'account') f.owner.ClientId++;
    if (disconnect === 'login') f.emit('ClientLoginRep');
    f.roster();
    f.owner.ClientId = 12345678; f.valid = true;
    f.seats[0].Seat.IsFull = true;
    f.turn(); f.play(); f.end();
    await flush();
    assert.equal(f.games.length, 0);
  }
});

test('nested spectator and replay flags veto a wrapped deal regardless of spelling', () => {
  for (const key of ['isViewer', 'is_viewer', 'isReplay', 'is_replay'])
    assert.equal(cleanDeal({ ...deck, Data:{ msg:{ [key]:true } } }), false, key);
});

test('a count-only discard before the seat is known cannot stand in for an opening draw', async t => {
  const f = sample(t);
  f.seats[0].Seat.IsFull = false;
  f.start();
  f.emit('PubGsCMoveCard', { FromZone:5, FromID:1, ToZone:2, CardCount:1 });
  f.seats[0].Seat.IsFull = true;
  f.roster(); f.turn(); f.play(); f.end();
  await flush();
  assert.equal(f.results.length, 1);
  assert.equal(f.games.length, 0);
  assert.match(f.status().textContent, /开局座位未就绪/);
});

test('rewards belong only to the first deal, even when its seat verification times out', async t => {
  for (const elapsed of [3000, 3001]) {
    const f = sample(t, trainingRevision, true, true);
    f.scene.SceneName = 'RogueSmallMapScene';
    f.emit('CLIENT_ROGUE_EVENT_SELECT_NTF', { eventId:4351, eventType:3,
      data:[{type:6, subData:[{id:2079}, {id:2070}]}] });
    f.emit('CLIENT_ROGUE_EVENT_SELECT_REP', { eventId:4351, eventType:3, result:0, selectData:[{id:2079}] });
    f.scene.SceneName = 'RogueLikeGameScene';
    f.seats[0].Seat.IsFull = false;
    f.start();
    f.now += elapsed;
    f.seats[0].Seat.IsFull = true;
    f.roster(); f.turn(); f.play(); f.end();
    await flush();
    f.fight();
    await flush();
    assert.equal(f.results.length, 2);
    assert.equal(f.games.length, elapsed === 3000 ? 2 : 1);
    if (elapsed === 3000)
      assert.deepEqual(f.games[0].events.filter(r => r[0] === 18), [[18, 0, 2079, 2079, 2070]]);
    assert.deepEqual(f.games.at(-1).events.filter(r => r[0] === 18), []);
  }
});

test('Data, msg and typed targets work through the real listener, queue and settlement', async t => {
  const f = sample(t);
  for (const wrap of [v => ({Data:v}), v => ({msg:v}), v => ({Msg:{data:{ProtoObj:v}}}), v => ({Protocol:v})]) {
    f.start(wrap(deck));
    f.emit('SmsgGameSetCharacter', wrap({Infos:[{SeatID:0,CharacterID:1},{SeatID:1,CharacterID:2}]}));
    f.emit('GsCGamephaseNtf', wrap({seatId:0,round:4}));
    f.emit('PubGsCUseCard', wrap({SeatID:0,CardID:44,DestSeatIDs:new Uint8Array([1])}));
    f.emit('PubGsCUseSpell', wrap({SrcSeatID:1,SpellID:99,Targets:new Uint16Array([0])}));
    f.emit('GsCUpdateHpNtf', wrap({SeatID:1,HP:2}));
    f.end();
    await flush();
  }
  assert.equal(f.results.length, 4);
  assert.equal(f.state.days[0].aiQueue.length, 4);
  for (const game of f.games) assert.deepEqual(game.events.filter(r => [6,7,8,9].includes(r[0])),
    [[6,0,4],[7,0,44,0,1,1],[8,1,99,0,0],[9,1,32770]]);
});

test('a quiet seat that became ready on time is not lost when the first turn arrives late', async t => {
  const f = sample(t);
  f.seats[0].Seat.IsFull = false;
  f.start(); f.roster();
  f.emit('PubGsCMoveCard', {FromZone:1,ToZone:5,CardCount:4,ToID:0});
  f.now += 50;
  f.seats[0].Seat.IsFull = true;
  await flush(110);
  f.now += 3150;
  f.turn(); f.play(); f.end();
  await flush();
  assert.equal(f.games.length,1);
  assert.deepEqual(f.games[0].events.find(r => r[0] === 11),[11,255,0,1,5,4]);
  assert.match(f.status().textContent, /开局已确认 1 局/);
});

test('a public occupied reinforcement can first appear on HP, without a synthetic refresh', async t => {
  for (const shown of [true,false]) {
    const f = sample(t);
    f.start(); f.roster(); f.turn(); f.play();
    f.seats.push({Seat:{Index:2, IsFull:true, IsGeneralShow:shown, Hp:1, General:{GeneralID:5025}}});
    f.emit('GsCUpdateHpNtf',{msg:{SeatID:2,HP:1}});
    f.end([{SeatID:2,Result:1}]);
    await flush();
    assert.deepEqual(f.games[0].events.filter(r => r[0] === 2 && r[1] === 2),[[2,2,shown ? 5025 : 0]]);
  }
});

test('only an explicit public use counts as a virtual play, a passive tactic is never a decision', async t => {
  const f = sample(t, trainingRevision, true, true);
  const valid = {CastSeatID:0,SpellID:111,useType:1};
  for (const payload of [{ ...valid, useType:2 }, {...valid, CastSeatID:255}, {...valid, msg:{hidden:1}},
    {...valid, SpellID:0}, valid]) {
    f.scene.PveMgr.UserGameData = {itemId:[2001]};
    f.start(); f.roster(); f.turn();
    f.emit('decodeRogueLikeItemEffectNtf',{ItemID:2001, ItemParams:[0], error_id:0});
    f.emit('MsgNtfUseCardType', {Data:payload});
    f.end();
    await flush();
  }
  assert.equal(f.results.length,5);
  assert.equal(f.games.length,1);
  assert.deepEqual(f.games[0].events.filter(r=>r[0]===7 || r[0]===8),[[7,0,0,111,1]]);
});

test('hidden, conflicting, replayed and interrupted inputs cannot leave a private value in the journal', async t => {
  const f = sample(t);
  let reads=0;
  for (const veto of [{hidden:1}, {IsReplay:true}, {is_viewer:1}, {IsResume:true}]) {
    f.start(); f.roster(); f.turn(); f.play();
    f.emit('PubGsCUseCard',{ SeatID:1, get CardID(){ reads++;return 441144; }, msg:{Data:veto} });
    f.end();
    await flush();
  }
  assert.equal(reads,0);
  assert.equal(f.games.length,1);
  assert.doesNotMatch(JSON.stringify(f.state), /441144/);
  f.start(); f.turn(); f.play();
  f.emit('CsClientReconnectinfoNtf');
  f.end();
  await flush();
  assert.match(f.status().textContent,/录制中断/);
  f.fight();
  await flush();
  assert.equal(f.games.length,2);
});

test('old grants retain their original action paths. Scripted clicks never enable diagnostic sharing', async t => {
  for (const revision of [legacyTrainingRevision, boardRevision, trainingRevision]) {
    const f = sample(t,revision);
    const box = f.status();
    box.open = box.closest('[data-shr-stats]').open = true;
    box.querySelector('input').click();
    f.start(); f.roster();
    f.emit('GsCGamephaseNtf',{Data:{SeatID:0,Round:1}});
    f.play(); f.end();
    await flush();
    assert.equal(f.results.length,1);
    assert.equal(f.games.length, Number(revision===trainingRevision));
    assert.equal(f.recording.diagnostics(f.state.days[0].day),undefined);
    assert.equal(box.querySelector('input').checked,false);
    assert.doesNotMatch(JSON.stringify(f.state),/recording-1|diagnostics/);
  }
});

test('one concealed equipment slot never erases public neighbours or runs hidden getters', async t => {
  const f=sample(t);
  let reads=0;
  const hidden={data:{Msg:{is_hidden:1}},get CardID(){reads++; return 614453;}};
  f.seats[1].Seat.EquipCards=[{Card:{CardID:39}},hidden];
  f.seats[1].Seat.JudgeCards=[{CardID:40},{Card:hidden}];
  Object.defineProperty(f.seats[1].Seat,'HandCards',{get(){reads++;return [614453];}});
  f.fight();
  await flush();
  assert.equal(reads,0);
  assert.deepEqual(f.games[0].events.filter(r=>r[0]===13||r[0]===14),[[13,1,39],[14,1,40]]);
  assert.doesNotMatch(JSON.stringify(f.state),/614453/);
});

test('distinct enqueue and receipt counters ignore retries and stale callbacks, and stay local', t => {
  const f=sample(t), saved=f.recording.queued(), first=f.recording.receipt(true,'q');
  const last=f.recording.receipt(false,'q');
  saved('q'); saved('q');
  first(false); first(true,false); first(true,false); last(true,true); last(true,true);
  assert.match(f.status().textContent,/已入队 1 局.*\n本次入队中，首段已确认 1 局，整局收齐 1 局/);
  f.close();
  saved('late'); last(true,true);
  assert.doesNotMatch(f.status().textContent,/收齐 1 局|已入队/);
});
