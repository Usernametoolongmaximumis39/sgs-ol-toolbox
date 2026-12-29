import test from 'node:test';
import assert from 'node:assert/strict';
import { ResourceScope } from '../src/core/resources.js';
import { originalFrame } from './helpers/native-original-frame.js';
import { createShopButtonReveal, createShopPurchaseGuard } from '../src/plugins/shanhetu/shop-button.js';

function fixture() {
  const scope = new ResourceScope(), controller = createShopButtonReveal({ scope });
  const leftView = { shopBtn: { visible: false }, UpdateShopData(show = false) { this.shopBtn.visible = show; return 'updated'; } };
  return { scope, controller, leftView, scene: { SceneName: 'RogueSmallMapScene', leftView } };
}
test('原版截图读取商店按钮最新原生显示状态，渲染异常不改变商店和显示设置', t => {
  const ctx = { scope: new ResourceScope() }, capture = originalFrame(ctx);
  t.after(() => ctx.scope.dispose());
  const controller = createShopButtonReveal(ctx), button = { visible: false };
  const leftView = { shopBtn: button, UpdateShopData(value) { button.visible = value; } };
  controller.refresh({ SceneName: 'RogueSmallMapScene', leftView });
  assert.throws(() => capture(() => { assert.equal(button.visible, false); throw Error('绘制失败'); }), /绘制失败/);
  assert.equal(button.visible, true);
  leftView.UpdateShopData(true);
  capture(() => assert.equal(button.visible, true));
  assert.equal(button.visible, true);
});
test('late map button is revealed and native refresh cannot hide it again', () => {
  const f = fixture(), original = f.leftView.UpdateShopData;
  f.controller.refresh({ SceneName: f.scene.SceneName });
  f.controller.refresh(f.scene); assert.equal(f.leftView.shopBtn.visible, true);
  assert.equal(f.leftView.UpdateShopData(false), 'updated'); assert.equal(f.leftView.shopBtn.visible, true);
  f.scope.dispose(); assert.equal(f.leftView.shopBtn.visible, false); assert.equal(f.leftView.UpdateShopData, original);
});
test('native opening remains visible after disabling; hidden state is restored on battle and replacement', () => {
  const f = fixture(); f.controller.refresh(f.scene); f.leftView.UpdateShopData(true);
  f.controller.clear(); assert.equal(f.leftView.shopBtn.visible, true);
  f.leftView.shopBtn.visible = false; f.controller.refresh(f.scene);
  const old = f.leftView.shopBtn; f.leftView.shopBtn = { visible: false };
  f.controller.refresh(f.scene); assert.equal(old.visible, false); assert.equal(f.leftView.shopBtn.visible, true);
  f.controller.refresh({ ...f.scene, SceneName: 'RogueLikeGameScene' }); assert.equal(f.leftView.shopBtn.visible, false);
  f.controller.refresh(f.scene); assert.equal(f.leftView.shopBtn.visible, true);
  f.scope.dispose(); assert.equal(f.leftView.shopBtn.visible, false);
});
test('only native shop clicks are guarded, including a recycled handler, and all hooks are reversible', () => {
  const scope = new ResourceScope(), log = [];
  const guard = createShopPurchaseGuard({ scope, game: { getDispatcher: () => ({ ShowTextPrompt: text => log.push(text) }) } }, () => false);
  const send = () => log.push('send'), manager = { SendClientRoguoLikeBuyShopItem: send };
  const handler = {}, other = { method: () => log.push('other') };
  const item = id => {
    const card = { onBuyBtnClick: () => log.push(id) };
    Object.assign(handler, { caller: card, method: card.onBuyBtnClick });
    other.caller = card;
    card.tongqianBtn = { parent: card, _events: { click: [handler, other] } };
    return card;
  };
  guard(manager, { itemList: [item(1)] });
  handler.method();
  const second = item(2);
  guard(manager, { itemList: [second] });
  handler.method();
  other.method();
  assert.deepEqual(log, ['商店未开放', '商店未开放', 'other']);
  guard(manager, null);
  assert.equal(handler.method, second.onBuyBtnClick);
  guard(null, null);
  assert.equal(manager.SendClientRoguoLikeBuyShopItem, send);
  guard(manager, { itemList: [second] });
  const later = handler.method = () => log.push('later');
  scope.dispose();
  assert.equal(handler.method, later);
  assert.equal(manager.SendClientRoguoLikeBuyShopItem, send);
});
