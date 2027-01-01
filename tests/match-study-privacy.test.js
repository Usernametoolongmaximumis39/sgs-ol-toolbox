import test from 'node:test';
import assert from 'node:assert/strict';
import { projectPacket, faceId } from '../src/plugins/match-study/packets.js';
import { cardPacketWrappers } from '../src/shared/card-packet-fields.js';
import { action } from '../src/shared/stats/recorder-events.js';

const project = (type, packet, latest = true) => {
  const clean = projectPacket(type, packet, latest);
  return clean ? action(type, clean, true, {}, latest) : [];
};
const use = 'PubGsCUseCard', move = 'PubGsCMoveCard';

test('every known wrapper vetoes a visible outer card before the first identity read', () => {
  let reads = 0;
  for (const outer of cardPacketWrappers) for (const inner of cardPacketWrappers) {
    for (const veto of [{IsHide:true}, {is_hidden:1}, {IsVisible:false}, {is_show:'0'}, {hidden:true}]) {
      const packet = { SeatID:1, get CardID(){ reads++; return 9628; }, [outer]:{[inner]:veto} };
      assert.deepEqual(project(use, packet), []);
    }
    for (const veto of [{IsReplay:true}, {is_viewer:1}, {IsResume:1}])
      assert.throws(() => project(use, { get CardID(){ reads++; }, [outer]:{[inner]:veto} }));
  }
  assert.equal(reads, 0);
});

test('nested concealed generals remain placeholders without inspecting a hidden character', () => {
  let reads = 0;
  for (const flags of [{hidden:true}, {IsHideGeneral:true}, {IsGeneralShow:false}]) {
    const Infos = [{SeatID:1, get CharacterID(){ reads++; }, Msg:{protocol:flags}}];
    assert.deepEqual(project('SmsgGameSetCharacter', {data:{Infos}}), [[2,1,0]]);
  }
  assert.equal(reads, 0);
});

test('public actions keep validated integer targets and reject conflicting or oversized lists', () => {
  for (const k of cardPacketWrappers) {
    const body = {seatId:1, spellId:12, cardId:37, Targets:new Uint16Array([0, 2])};
    assert.deepEqual(project(use, { [k]:body }), [[7,1,37,12,1,0,2]]);
    assert.deepEqual(project('PubGsCUseSpell', { [k]:body }), [[8,1,12,0,0,2]]);
    assert.deepEqual(project('MsgGameTurnNtf', { [k]:{seatId:1,turnCount:3} }), [[5,1,3]]);
    assert.throws(() => project(use, {CardID:35, [k]:body}));
  }
  for (const bad of [new DataView(new ArrayBuffer(8)), [0,1.1], [255], new Int16Array(9), [null], '2'])
    assert.throws(() => project(use, {SeatID:1, CardID:37, Targets:bad}));
});

test('moving cards consult only explicit face lists for unambiguous public destinations', () => {
  let reads = 0;
  const base = {FromID:0,ToID:1,FromZone:5,ToZone:2,CardCount:1,
    get hand_cards(){ reads++; }, get CardIDs(){ reads++; return [999]; }};
  for (const [to, extra] of [[1,{}],[5,{}],[8,{}],[10,{}],[2,{MoveType:21}],[2,{msg:{hidden:1}}],[2,{msg:{ToZone:1}}]]) {
    const packet = Object.create(base);
    Object.assign(packet, extra, {ToZone:to});
    assert.deepEqual(project(move, packet), [[11,0,1,5,to,1]]);
  }
  assert.equal(reads, 0);
  for (const n of [2,3,6,7]) assert.deepEqual(project(move, {msg:{FromZone:1,ToZone:n,CardCount:1,CardIDs:[87]}}),
    [[11,255,255,1,n,1,87]]);
  const hidden = { msg:{hidden:1}, get CardID(){ reads++; return 9628; } };
  assert.equal(faceId(hidden), undefined);
  assert.deepEqual(project(move, {FromZone:1, ToZone:2, CardCount:1, CardIDs:[{Card:hidden}]}), [[11,255,255,1,2,1]]);
  assert.equal(reads, 0);
});

test('legacy grants never inspect an unauthorized card getter or broaden a public source zone', () => {
  let reads = 0;
  const p = {FromZone:2,ToZone:3,CardCount:1,get CardIDs(){reads++;return [901];}};
  assert.equal(projectPacket(move,p,false,false).CardIDs,undefined);
  p.FromZone=5;
  assert.equal(projectPacket(move,p,false,true).CardIDs,undefined);
  assert.equal(reads,0);
  assert.deepEqual(projectPacket(move,p,true,true).CardIDs,[901]);
  assert.equal(reads,1);
});

test('draft getters require the exact requested seat and do not read a nested hidden list', () => {
  let calls=0, reads=0;
  const p = { randomHt:{ get(me) {
    assert.equal(me,2);
    calls++;
    return { SeatID:2, get Datas(){ reads++; return [212]; }, data:{Msg:{is_hidden:true}} };
  }} };
  const old = projectPacket('MsgGameDealCharacterPaiwei',p,true,false);
  assert.equal(old.randomHt,undefined);
  const q = projectPacket('MsgGameDealCharacterPaiwei',p,true);
  assert.equal(calls,0);
  assert.equal(q.randomHt.get(2),undefined);
  assert.equal(calls,1);
  assert.equal(reads,0);
});

test('flattening a new envelope cannot give an AI-2 grant a new source of movement faces', () => {
  const pair = {FromZone:6, ToZone:2, CardCount:1};
  let reads=0;
  const cards={get CardIDs(){reads++;return [73];}};
  assert.deepEqual(project(move,{...pair,msg:cards},false),[[11,255,255,6,2,1]]);
  assert.deepEqual(project(move,{Data:pair,Protocol:cards},false),[[11,255,255,6,2,1]]);
  assert.equal(reads,0);
  assert.deepEqual(project(move,{...pair,Protocol:cards},false),[[11,255,255,6,2,1,73]]);
  assert.deepEqual(project(move,{...pair,msg:cards},true),[[11,255,255,6,2,1,73]]);
  assert.deepEqual(project(move,{...pair,CardIDs:[{CardID:73,Card:{}}]}),[[11,255,255,6,2,1]]);
});
