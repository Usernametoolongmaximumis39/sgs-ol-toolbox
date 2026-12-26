import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as flush } from 'node:timers/promises';
import { ResourceScope } from '../src/core/resources.js';
import { createRuntime } from '../src/plugins/play-assist/runtime.js';

function fixture(t) {
  const scope = new ResourceScope(), options = { sunhanhuaAssist:true }, clicks = [];
  const seat = { Index:0, Hp:3 };
  const selector = {
    visible:false, txtOptMsg:{}, btnList:[],
    set OperateMessage(value) { this.txtOptMsg._innerHTML = value; },
    Show(spell, rows) {
      this.seat = seat;
      this.spell = spell;
      this.visible = true;
      this.OperateMessage = '原提示';
      this.btnList = rows.map((Data, i) => Object.assign(this.btnList[i] ?? {}, { Data, label:Data.label, _enabled:Data.enabled }));
    },
    UpdateBtnState(message) { if (message) this.OperateMessage = message; },
    btnClick(button) { clicks.push(button.Data.sendData); },
    onTouch({target}) { if (!this.blocked) this.btnClick(target); },
  };
  const hand = { seat, cardUis:[], equipCardUis:[], AreChoosingCard:true,
    PrivateUpdateCardUis() {
      const rule = this.selectCardContext.CardSelector;
      return this.equipCardUis.map(ui => rule.isEquipedCardAllow(ui.Card));
    },
  };
  const self = { seat, cardContainer:hand, spellSelector:selector };
  const scene = { SelfSeatUi:self };
  const runtime = createRuntime({ scope, settings:{ get:(_, d) => d }, window:{}, ui:{},
    game:{ getScene:() => scene, getSnapshot:() => ({ inGame:true, isReplay:scene.replay }) },
    reportError(error) { throw error; },
  }, () => options);
  t.after(() => scope.dispose());
  const showWeapon = (...enabled) => selector.Show({ SkillId:4029, Seat:seat },
    [2, 1].map(sendData => ({ sendType:0, sendData, enabled:enabled.includes(sendData) })));
  return { runtime, seat, scene, hand, selector, options, clicks, showWeapon };
}

test('华光只改主菜单可见文字，关闭时还原最近提示，不改回调或复用后的按钮', t => {
  const { selector, seat, options, runtime } = fixture(t);
  const spell = { SkillId:4026, Seat:seat, selectedOption:0, onSelectMainOption() {},
    GetEquippedCaiLianData:() => ({ zone:9 }) };
  const rows = [2, 0, 1].map(n => ({ label:['取消','置入彩莲','修改彩莲'][n], enabled:n !== 2,
    thisObject:spell, callBack:spell.onSelectMainOption, callBackParams:[n] }));
  selector.Show(spell, rows);
  const labels = () => selector.btnList.map(b => b.label);
  assert.deepEqual(labels(), ['切换花色','取消','切换形态']);
  assert.equal(selector.btnList[0]._enabled, false);
  assert.equal(rows[0].label, '修改彩莲');
  assert.deepEqual(rows[0].callBackParams, [2]);
  assert.match(selector.txtOptMsg._innerHTML, /必须替换.*无法取消.*当前形态：宝物/);
  spell.GetEquippedCaiLianData = () => { throw new Error('装备区尚未就绪'); };
  selector.UpdateBtnState('刷新后');
  assert.match(selector.txtOptMsg._innerHTML, /当前形态：未知/);
  options.sunhanhuaAssist = false;
  runtime.tick();
  assert.deepEqual(labels(), ['修改彩莲','取消','置入彩莲']);
  assert.equal(selector.txtOptMsg._innerHTML, '刷新后');
  options.sunhanhuaAssist = true;
  runtime.tick();
  assert.equal(labels()[0], '切换花色');
  selector.Show({ SkillId:10, Seat:seat }, [{label:'其他按钮'}]);
  runtime.dispose();
  assert.deepEqual(labels(), ['其他按钮']);
  assert.equal(selector.txtOptMsg._innerHTML, '原提示');
});

test('荡魔不依赖通用自动确定。每次询问提交一次，手动先点或原生拒绝时不补发', async t => {
  const { selector, runtime, clicks, showWeapon } = fixture(t);
  showWeapon(2);
  selector.UpdateBtnState();
  await flush();
  runtime.tick();
  await flush();
  assert.deepEqual(clicks, [2]);
  showWeapon(1);
  selector.onTouch({ target:selector.btnList[1] });
  await flush();
  assert.deepEqual(clicks, [2, 1]);
  selector.blocked = true;
  showWeapon(1);
  await flush();
  assert.deepEqual(clicks, [2, 1]);
});

test('荡魔在等待期间换询问、失去控制权、可选范围不明确或停用时不提交', async t => {
  const { selector, scene, seat, options, clicks, showWeapon, runtime } = fixture(t);
  options.autoConfirm = true;
  for (const edit of [
    () => showWeapon(1, 2), () => showWeapon(), () => { selector.visible = false; },
    () => { selector.spell.SkillId = 4030; }, () => { selector.spell.Seat = {}; },
    () => { selector.btnList[0].Data.sendData = 1; }, () => { selector.btnList[0].Data.callBack = () => {}; },
    () => { selector.btnList[0].Data.enabled = true; }, () => { selector.btnList[1]._enabled = false; },
    () => { selector.btnList.push({ Data:{ label:'取消' } }); },
    () => { scene.IsViewer = true; }, () => { scene.replay = true; },
    () => { seat.IsAiControl = true; }, () => { options.sunhanhuaAssist = false; },
    () => runtime.dispose(),
  ]) {
    showWeapon(1);
    edit();
    await flush();
    assert.deepEqual(clicks, [], String(edit));
    scene.replay = scene.IsViewer = seat.IsAiControl = false;
    options.sunhanhuaAssist = true;
  }
});

test('彩莲只在选手牌且不接受该装备时收起，所有形态都保留合法用途和已有选择', t => {
  const { hand, seat, options, runtime } = fixture(t);
  const card = { Equipped:true, Seat:seat, FirstSkill:{ ID:4027 } };
  hand.equipCardUis = [{ Card:card }, { Card:{ Equipped:true, FirstSkill:{ ID:10 } } }];
  const selector = { IsAllowCardType(mask) { return !!(this.CardType & mask); }, isEquipedCardAllow:() => true };
  const original = selector.isEquipedCardAllow;
  hand.selectCardContext = { CardSelector:selector };
  function check(type, visible) {
    selector.CardType = type;
    assert.deepEqual(hand.PrivateUpdateCardUis(), [visible, true]);
    assert.equal(selector.isEquipedCardAllow, original);
  }
  for (const [zone, subtype] of [[1,64],[2,2048],[9,2097152]]) {
    card.CardZoneType = zone;
    for (const type of [1, 16, 256, 512]) check(type, false);
    for (const type of [4, 5, 1 | subtype, subtype, 0]) check(type, true);
  }
  card.Selected = true;
  check(1, true);
  card.Selected = false;
  options.sunhanhuaAssist = false;
  check(1, true);
  options.sunhanhuaAssist = true;
  seat.IsAiControl = true;
  check(1, true);
  seat.IsAiControl = false;
  selector.isEquipedCardAllow = () => { throw new Error('原生失败'); };
  const throwing = selector.isEquipedCardAllow;
  assert.throws(() => hand.PrivateUpdateCardUis(), /原生失败/);
  assert.equal(selector.isEquipedCardAllow, throwing);
  selector.isEquipedCardAllow = original;
  runtime.dispose();
  check(1, true);
});
