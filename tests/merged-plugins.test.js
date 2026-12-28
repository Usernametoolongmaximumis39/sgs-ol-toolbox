import assert from 'node:assert/strict';
import test from 'node:test';
import { shiftNotes } from '../src/plugins/cards/helpers.js';
import { gap } from '../src/plugins/ledger/budget.js';
import { credit } from '../src/plugins/appearances/companions.js';

test('顶底按方位独立滚动，方向不明、洗牌及未知数量立即清空', () => {
  const notes = [['判定','桃'],['留给队友']];
  const draw = { FromZone:1, ToZone:5, CardCount:1, FromPosition:65280 };
  assert.deepEqual(shiftNotes(notes,draw), [['桃'],notes[1]]);
  assert.deepEqual(shiftNotes(notes,{ ...draw, FromPosition:0 }), [notes[0],[]]);
  for (const change of [{ FromPosition:null }, { FromPosition:1 }, { CardCount:undefined }, { FromZone:9 }]) {
    assert.deepEqual(shiftNotes(notes,{ ...draw,...change }), [[],[]]);
  }
});
test('同场分母含负局，双将分别记功，精确版本胜场不混算', () => {
  const data = { pairs:{}, goal:{ name:'界刘备',target:3,wins:0 } };
  const s = { self:0, heroes:{ 0:[1,2], 1:[3,4] } };
  const lookup = id => ({ label:id === 1 ? '刘备' : '关羽' });
  const first = credit(data,s,true,lookup);
  assert.equal(first.goal.wins,0);
  const next = credit(first,s,false,lookup);
  assert.deepEqual(next.pairs['2-4'],{ wins:1,games:2 });
  assert.equal(Object.keys(next.pairs).length,4);
  assert.equal(credit(next,s,true,() => ({ label:'界刘备' })).goal.wins,1);
});
test('预算使用现有余额，按保底向上取整，未知余额与零保底不估算', () => {
  assert.deepEqual(gap(40,100,30,8,10), { draws:9, missing:50 });
  assert.deepEqual(gap(0,3,4,1,100), { draws:0, missing:0 });
  assert.equal(gap(null,10,0,1,1),null);
  assert.equal(gap(100,10,0,0,100),null);
});
