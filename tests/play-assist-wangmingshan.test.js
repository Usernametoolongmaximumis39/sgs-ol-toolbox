import assert from 'node:assert/strict';
import test from 'node:test';
import { ResourceScope } from '../src/core/resources.js';
import { createRuntime } from '../src/plugins/play-assist/runtime.js';

function face(number, x = 0) {
  return {
    Card: { CardNumber:number, IsVirtualCard:false }, x, width:93, height:130,
    cardTagBtn: { label:'明置', y:102 }, children:[],
    getCardTagBtn() { return { background:{}, destroy() { this.destroyed = true; } }; },
    addDrawChild(tag) { this.children.push(tag); },
    removeDrawChild(tag) { this.children = this.children.filter(node => node !== tag); },
    Clear() { this.Card = null; return 1; },
    changeToolTip() { return this.Card; },
  };
}

function fixture(t) {
  const scope = new ResourceScope(), options = { wangmingshanAssist:true };
  const record = { Value:0 }, callbacks = new Map();
  const proxy = { on:(name, owner, fn) => callbacks.set(name, fn), off:name => callbacks.delete(name) };
  const seat = { Index:0, Hp:3, HasSkill:id => id === 3433, GetSeatState:id => id === 3433 && record };
  const hand = { cardUis:[face(1), face(7,94), face(13,188)], equipCardUis:[face(5)], virtualCardUis:[face(6)] };
  const scene = { SelfSeatUi:{ seat, cardContainer:hand } };
  const runtime = createRuntime({ scope, window:{}, ui:{}, settings:{ get:(_, d) => d },
    game:{ getScene:() => scene, getServerProxy:() => proxy, getSnapshot:() => ({ inGame:true, isReplay:scene.replay }) },
    reportError(error) { throw error; },
  }, () => options);
  t.after(() => scope.dispose());
  function labels() {
    runtime.tick();
    return hand.cardUis.map(ui => ui.children.map(tag => tag.label).join(''));
  }
  return { options, record, seat, scene, hand, labels, scope, callbacks };
}

test('弹雀按本人的原生记录计算绝对差，跨回合保留，断档不回溯', t => {
  const { record, seat, labels, hand, callbacks } = fixture(t);
  const empty = ['', '', ''];
  assert.deepEqual(labels(), empty);
  record.Value = 7;
  assert.deepEqual(labels(), ['差6','差0','差6']);
  const first = hand.cardUis[0].children[0];
  assert.equal(first.mouseEnabled, false);
  assert.equal(first.background.mouseEnabled, false);
  callbacks.get('MsgGameTurnNtf')({ SeatID:2 });
  callbacks.get('PubGsCUseCard')({ SeatID:2, CardID:77 });
  assert.deepEqual(labels(), ['差6','差0','差6']);
  record.Value = 13;
  assert.deepEqual(labels(), ['差12','差6','差0']);
  assert.equal(first, hand.cardUis[0].children[0]);
  for (const bad of [0, null, undefined, -1, 14, 4.5, '5', NaN]) {
    record.Value = bad;
    assert.deepEqual(labels(), empty);
  }
  assert.equal(first.destroyed, true);
  seat.SeatStateDic = { getNumberKey:id => id === 3433 ? { Value:1 } : null };
  seat.GetSeatState = () => { throw Error('不得创建状态'); };
  assert.deepEqual(labels(), ['差0','差6','差12']);
  seat.SeatStateDic.getNumberKey = () => undefined;
  assert.deepEqual(labels(), empty);
});

test('弹雀靠左跟随花色，原生状态移开后复位，手牌重叠时保留点数花色', t => {
  const { record, hand, labels } = fixture(t);
  record.Value = 13;
  const [a, b] = hand.cardUis;
  a.bmpFlower = { y:19, height:17 };
  assert.deepEqual(labels(), ['差12','差6','差0']);
  const tag = a.children[0];
  assert.deepEqual([tag.x, tag.y, tag.width, tag.height], [1,38,30,16]);
  a.bmpFlower.y += 3;
  labels();
  assert.equal(tag.y, 41);
  a.cardTagBtn.y = 55;
  labels();
  assert.ok(tag.y + tag.height <= 3);
  a.cardTagBtn.visible = false;
  a.bmpName = { x:9, y:36, height:68 };
  labels();
  assert.ok(tag.y + tag.height <= 3, '竖排牌名占用左侧时避开文字');
  a.bmpName.x = 32;
  b.x = 19;
  assert.equal(labels()[0], '12');
  assert.equal(tag.y, 41);
  assert.ok(tag.x + tag.width <= b.x);
  assert.equal(a.children[0], tag);
});

test('弹雀跳过虚拟、隐藏和无点数的牌，原有牌签、点击与复用不受影响', t => {
  const { record, hand, labels } = fixture(t);
  const [a,b,c] = hand.cardUis, clear = a.Clear, tip = a.changeToolTip;
  record.Value = 6;
  a.Card.IsVirtualCard = true;
  a.Card.VirtualShowOrignColorAndNumber = true;
  b.Card.CardNumber = 0;
  c.bmpFace = { visible:false };
  assert.deepEqual(labels(), ['', '', '']);
  assert.equal(hand.equipCardUis[0].children.length + hand.virtualCardUis[0].children.length, 0);
  a.Card.IsVirtualCard = false;
  b.Card.CardNumber = 7;
  c.bmpFace.visible = true;
  assert.deepEqual(labels(), ['差5','差1','差7']);
  assert.deepEqual(a.cardTagBtn, { label:'明置', y:102 });
  assert.equal(a.Clear(), 1);
  assert.equal(a.children.length, 0);
  assert.equal(a.Clear, clear);
  assert.equal(a.changeToolTip, tip);
  b.Card = { CardNumber:2 };
  assert.equal(b.changeToolTip(), b.Card);
  assert.equal(b.children.length, 0);
  hand.cardUis = [b,face(10,200)];
  assert.deepEqual(labels(), ['差4','差4']);
  assert.equal(c.children.length, 0);
  b.getCardTagBtn = () => b.cardTagBtn;
  b.Card = { CardNumber:3 };
  assert.deepEqual(labels(), ['', '差4']);
  assert.deepEqual(b.cardTagBtn, { label:'明置', y:102 });
});

test('弹雀只跟随本人技能，停用、观战、断线、切座与离局均移除牌签', t => {
  const { scene, seat, labels, hand, record, options, callbacks, scope } = fixture(t);
  record.Value = 8;
  for (const [obj,key] of [[options,'wangmingshanAssist'],[seat,'HasSkill'],[scene,'IsViewer'],
    [scene,'replay'],[seat,'IsDead'],[seat,'IsAiControl']]) {
    assert.deepEqual(labels(), ['差7','差1','差5']);
    const saved = obj[key];
    obj[key] = key === 'HasSkill' ? () => false : !saved;
    assert.deepEqual(labels(), ['', '', '']);
    obj[key] = saved;
  }
  labels();
  callbacks.get('MsgReconnectGame')();
  assert.ok(hand.cardUis.every(ui => !ui.children.length));
  scene.SelfSeatUi.seat = { ...seat, GetSeatState:() => ({ Value:0 }) };
  assert.deepEqual(labels(), ['', '', '']);
  scene.SelfSeatUi.seat = seat;
  assert.deepEqual(labels(), ['差7','差1','差5']);
  callbacks.get('MsgGameOver')();
  assert.deepEqual(labels(), ['', '', '']);
  callbacks.get('MsgGamePlayCardNtf')();
  assert.deepEqual(labels(), ['差7','差1','差5']);
  assert.deepEqual(scope.dispose(), []);
  assert.ok(hand.cardUis.every(ui => !ui.children.length));
});
