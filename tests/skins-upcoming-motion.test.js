import test from 'node:test';
import assert from 'node:assert/strict';
import { ResourceScope } from '../src/core/resources.js';
import { artRow } from '../src/plugins/skins/upcoming.js';
import { bindPreviewMotion, previewMotionFields, upcomingMotion } from '../src/plugins/skins/upcoming-motion.js';
import { createUpcomingBattle } from '../src/plugins/skins/upcoming-battle.js';

const special = [
  { skinID: '64602', isNewEffect: 1 }, { skinID: '32408', isNewEffect: 1 }, { skinID: '62303' },
  { skinID: '70001_1' }, { skinID: '70501', isNewEffect: 1 },
];
const entry = { skinId: 64602, name: '缚玺之蛸*谋袁术', baseId: 123 };
const ctx = { game: { getConfigData: () => ({ generalskin: { speciaSkin: special } }) } };
const root = 'res/runtime/pc/animate/skinEffect';

test('预告动态严格匹配官方特殊皮肤编号，水晶和其他形态不作为证据', () => {
  for (const id of [null, '64602', 0, NaN, 64600, 70001, 22901]) assert.equal(upcomingMotion(ctx, id), undefined);
  const card = artRow(ctx, { ...entry, skinId: 22901, crystal: true });
  assert.equal(card.skinBaseVo.canUpdateDynamic(), undefined);
  assert.deepEqual(previewMotionFields(card.motion), {});
  assert.equal(upcomingMotion({}, 64602), undefined);
  assert.deepEqual(upcomingMotion(ctx, 70501).actions, []);
  for (const id of [64602, 32408, 62303]) {
    const { motion, skinBaseVo } = artRow(ctx, { ...entry, skinId: id });
    const vo = previewMotionFields(motion);
    assert.equal(skinBaseVo.canUpdateDynamic(), true);
    assert.equal(vo.NewJudgeSkinID(), String(id));
    assert.equal(vo.DynamicSkinBigSkeletonUrlNew(), root + (id === 62303 ? 'New/' : 'Big/') + id);
    assert.equal(vo.DynamicSkinBigSkeletonUrlNew(1, true), root + (id === 62303 ? 'New/' : 'Small/') + id);
    assert.equal(vo.ShowDynamic, id !== 62303);
  }
});

test('牌局列表仅为有实际动态配置的皮肤提供动静切换，不改图鉴', () => {
  const item = [{ skinID: 64601, name: '另一款*谋袁术' }];
  const goods = [64602, 64603].map((id, index) => ({ ID: 123 + index, TypeID: 36, PicID: id,
    usedeffect: id, period: 315360000, PropPosID: 4, name: entry.name }));
  const data = { root: { manu: { item }, goodslist: { goods } }, generalskin: { speciaSkin: special } };
  const context = { game: { getConfigData: () => data }, window: {}, scope: new ResourceScope() };
  const options = createUpcomingBattle(context).options(100, {}, 646);
  assert.equal(options.length, 2);
  const animated = options.find(option => option.id === 64602);
  assert.equal(animated.dynamic, true);
  assert.equal(animated.vo.SeatAnimateUrl, root + 'Small/64602/daiji.json');
  assert.equal(options.find(option => option.id === 64603).dynamic, false);
  assert.equal(item.length, 1);
  context.scope.dispose();
});

function fixture(t) {
  const session = new ResourceScope(), row = artRow(ctx, entry), messages = [];
  const vo = { ...previewMotionFields(row.motion), SpellEffectData: [] };
  const fail = () => assert.fail('预览触发了装备、升级或预加载');
  const actor = { GetSkinBaseVO: () => null, GetDemoActionList: () => [], CreateSpineEffectNew() { this.spineRole = {}; },
    removeSpine() { this.spineRole = null; } };
  const popup = { skinBigSps: actor, previewDynamicAction: fail, onPreLoadDyRes: fail, onSecPwDynamic: fail, upDynamicAction: fail,
    showDynamicOrStaticSkin(enabled) { this.still = !enabled; if (enabled) actor.CreateSpineEffectNew(); },
    createSkillButton: (name, id, effect) => ({ name, id, effect }), clearEffect(effect) { effect.destroyed = true; } };
  bindPreviewMotion(popup, row, vo, session, () => !session.closed, value => messages.push(value));
  t.after(() => { if (!session.closed) assert.deepEqual(session.dispose(), []); });
  return { session, popup, actor, vo, messages, fail };
}

test('原生动态仅在点击后加载，通用技能演示占一格，切回静态会清理出框动效', t => {
  const { session, popup, actor, vo, fail } = fixture(t);
  popup.showDynamicOrStaticSkin(false);
  popup.onPreLoadDyRes();
  popup.onSecPwDynamic();
  popup.upDynamicAction();
  assert.equal(popup.still, true);
  for (const [name, id] of [['矜名', 3521], ['阵亡', 0], ['枭雄', 3522]]) assert.equal(popup.createSkillButton(name, id).name, name);
  assert.deepEqual(vo.SpellEffectData, [{ id: 3521, type: 0 }]);
  assert.equal(popup.createSkillButton('矜名', 3521, true).name, '技能');
  assert.equal(popup.createSkillButton('攻击', -999, true).name, '攻击');
  popup.previewDynamicAction();
  assert.equal(popup.still, false);
  assert.deepEqual(actor.GetDemoActionList(), [3, 4, 5]);
  const effect = popup.spineEffectOutNew = {};
  popup.previewDynamicAction();
  assert.equal(popup.still, true);
  assert.equal(effect.destroyed, true);
  assert.equal(actor.spineRole, null);
  assert.deepEqual(session.dispose(), []);
  assert.equal(popup.previewDynamicAction, fail);
  assert.deepEqual(actor.GetDemoActionList(), []);
});

test('客户端缺少动态索引或启动失败时恢复原画，保留再次尝试', t => {
  const { popup, actor, messages } = fixture(t);
  const play = actor.CreateSpineEffectNew;
  for (const method of [undefined, () => {}, () => { throw Error('loading'); }]) {
    actor.CreateSpineEffectNew = method;
    popup.showDynamicOrStaticSkin(false);
    popup.previewDynamicAction();
    assert.equal(popup.still, true);
  }
  assert.equal(messages.length, 3);
  actor.CreateSpineEffectNew = play;
  popup.previewDynamicAction();
  assert.equal(popup.still, false);
});
