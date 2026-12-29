import test from 'node:test';
import assert from 'node:assert/strict';
import { projectMessage } from '../src/core/protocol.js';

test('投影只复用字段规则，保留消息签名顺序、别名优先级及空列表回退', () => {
  const inner = { SpellID: 9, SeatID: 2, card_ids: [1, { cardId: 7, extra: true }], Targets: [] };
  const packet = { Protocol: inner, seat_id: 0, CardIDs: [], IsSend: false };
  const first = projectMessage('PubGsCUseSpell', packet);
  assert.equal(JSON.stringify(first),
    '{"SeatID":0,"SpellID":9,"CardIDs":[1,{"cardId":7}],"DestSeatIDs":[],"isSend":false}');
  inner.card_ids[1].cardId = 8;
  const next = projectMessage('PubGsCUseSpell', packet);
  assert.deepEqual(first.CardIDs, [1, { cardId: 7 }]);
  assert.deepEqual(next.CardIDs, [1, { cardId: 8 }]);
  assert.deepEqual(projectMessage('MsgReconnectGame', packet), {});
});

test('包装对象循环与别名重复时每层只遍历一次，不枚举原生对象', () => {
  let wrapperReads = 0, seatReads = 0, enumerations = 0;
  const inner = new Proxy({
    get Protocol() { wrapperReads++; return inner; },
    get SeatID() { seatReads++; throw new Error('unavailable'); },
    seat_id: 3, TurnCnt: 4,
  }, { ownKeys() { enumerations++; return []; } });
  const packet = { Protocol: inner, Data: inner, ProtoObj: inner };
  assert.deepEqual(projectMessage('MsgGameTurnNtf', packet), { SeatID: 3, TurnCnt: 4 });
  assert.deepEqual([wrapperReads, seatReads, enumerations], [1, 1, 0]);
});

test('包装队列仍限制为 12 项，列表限额和标量裁剪仍有效', () => {
  const packet = {};
  let tail = packet;
  for (let i = 1; i < 12; i++) tail = tail.Protocol = {};
  tail.SeatID = 2;
  tail.Protocol = { SpellID: 7 };
  assert.deepEqual(projectMessage('PubGsCUseSpell', packet), { SeatID: 2 });
  assert.throws(() => projectMessage('PubGsCUseSpell', { Targets: Array(33) }), /DestSeatIDs/);
  const ids = [0, null, false, 'x'.repeat(257), undefined, 1n];
  assert.deepEqual(projectMessage('PubGsCUseCard', { CardIDs: ids }).CardIDs,
    [0, null, false, 'x'.repeat(256), undefined, undefined]);
});
