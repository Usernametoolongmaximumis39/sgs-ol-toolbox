import assert from 'node:assert/strict';
import test from 'node:test';
import { ResourceScope } from '../src/core/resources.js';
import { createLocalSkins } from '../src/plugins/skins/local.js';
import { createMatchSkinSelector } from '../src/plugins/skins/match-selector.js';
import { upcomingSeatUrl } from '../src/plugins/skins/upcoming-battle.js';

const dian = { skinId: 22901, name: '力撼天地*神典韦', baseId: 6200009 };
const cao = { skinId: 4311, name: '紫幄垂珠*曹丕', baseId: 6197109 };
const next = () => new Promise(resolve => setImmediate(resolve));
const savedSkin = settings => settings.get('localSkin.77.229');

class Sprite {
  _children = [];
  events = new Map();
  graphics = { drawTexture() {}, clear() {} };
  addChild(node) { return this.addChildAt(node, this._children.length); }
  addChildAt(node, i) { node.parent = this; this._children.splice(i, 0, node); return node; }
  pos(x, y) { Object.assign(this, { x, y }); }
  size(width, height) { Object.assign(this, { width, height }); }
  on(type, caller, fn) { this.events.set(type, fn.bind(caller)); }
  off(type) { this.events.delete(type); }
  destroy() {
    this.destroyed = true;
    if (this.parent) this.parent._children.splice(this.parent._children.indexOf(this), 1);
    this.parent = null;
  }
}
class Texture {
  constructor(width, height) { Object.assign(this, typeof width === 'object' ? width : { width, height }); }
  loadImageSource(image) { this.image = image; }
  destroy() { this.destroyed = true; }
}
function table(t) {
  const scope = new ResourceScope(), images = [], settings = new Map(), hooks = [], sent = [], messages = [];
  t.after(() => { if (!scope.closed) assert.deepEqual(scope.dispose(), []); });
  const account = { id: '77' }, stage = new Sprite();
  const win = Object.assign(new EventTarget(), {
    AbortController, setTimeout, clearTimeout, document: new EventTarget(),
    Laya: { stage, Sprite, Text: Sprite, Texture, Texture2D: Texture, Rectangle: class {} },
    Image: class {
      naturalWidth = 146;
      naturalHeight = 172;
      set src(url) { this.url = url; images.push(this); }
    },
  });
  const general = { SkinId: 0, CardName: '神典韦' };
  const seat = { IsSelf: true, Index: 0, GeneralId: 229, General: general, IsFaceUp: () => true };
  const avatar = Object.assign(new Sprite(), { generalCard: general, skinItemID: 0, width: 146, height: 172,
    skinTex: { visible: true }, SetSkin(id) { sent.push(['SetSkin', id]); } });
  const self = { seat, seatAvatar: avatar };
  const state = { playing: true }, scene = { SceneName: 'GameScene', SelfSeatUi: self };
  const goods = { root: { goodslist: { goods: [dian, cao].map(entry => ({ ID: entry.baseId, name: entry.name,
    PicID: entry.skinId, usedeffect: entry.skinId, TypeID: 36, PropPosID: 4, period: 315360000 })) } } };
  const config = { root: { manu: { item: [{ skinID: 22902, name: '未开售*神典韦', SellTime: '20900101;20901231' }] } } };
  const presale = { skinID: 22902, generalID: 229, skinname: '未开售', skinlevel1: () => 1,
    canUpdateDynamic: () => false, IsSkinShow: true, IsInComposeTime: false, SellRemainTime: 3000 };
  const manager = { GetOnlineSKinList: () => [], GetGeneralSkinIncludeHide: () => [presale], GetSkinListBySkinID: () => [] };
  const game = { getScene: () => state.playing ? scene : null, isInGame: () => state.playing,
    getSelfSeatUI: () => self, getSeatUIs: () => [self], getClass: name => name === 'GeneralSkinManager' ? manager : null,
    getConfigData: key => ({ cha_gs_dbs_fs_skininfo: config, sys_gs_dbs_fs_goodsbaseinfo: goods })[key] };
  const ctx = { window: win, scope, game, settings, native: { account: () => account }, notify: s => messages.push(s),
    ui: { onOriginalScreenshot: fn => hooks.push(fn), nativeTheme: { palette: {}, watch: () => () => {}, surface: {} } } };
  settings.set('unlockSkin', true);
  const local = createLocalSkins(ctx);
  return { ctx, local, state, seat, scope, settings, avatar, images, messages, account, hooks, stage, presale, sent };
}

test('预告只引用对应的官方座位图，选肤模型按本人武将过滤且保持稳定', t => {
  const { ctx, local } = table(t);
  const base = 'https://web.sanguosha.com/220/h5_2/res/runtime/pc/general/seat/static/';
  ctx.window.Laya.URL = { formatURL: path => 'https://elsewhere.invalid/' + path };
  assert.equal(upcomingSeatUrl(ctx, 4311), base + '4311.png');
  ctx.window.Laya.URL.formatURL = path => path + '?v=23';
  assert.equal(upcomingSeatUrl(ctx, 22901), base + '22901.png?v=23');
  for (const id of [0, 1, 22900, '22901', 4.5]) assert.equal(upcomingSeatUrl(ctx, id), '');
  assert.equal(local.sameNameSkins(229, []).size, 0);
  const options = local.sameNameSkins(229, [], true);
  assert.deepEqual([...options.keys()], [22902, 22901]);
  assert.equal(options.get(22901).vo.SkinSeatUrl, base + '22901.png?v=23');
  assert.equal(local.sameNameSkins(229, [], true).get(22901).vo, options.get(22901).vo);
  assert.equal(local.sameNameSkins(43, [], true).get(4311).upcoming.name, cao.name);
});

test('选将时保存后按账号和武将上场，切号、开关、暗将、恢复及卸载不改变原装', async t => {
  const { local, state, account, avatar, scope, images, seat, sent, settings, hooks } = table(t);
  state.playing = false;
  settings.set('unlockSkin', false);
  await assert.rejects(local.selectUpcoming(dian), /本地解锁皮肤/);
  assert.equal(images.length, 0);
  settings.set('unlockSkin', true);
  await assert.rejects(local.selectUpcoming(dian, true), /当前牌局/);
  state.playing = true;
  seat.IsFaceUp = () => false;
  const saved = local.selectUpcoming(dian, true);
  images.at(-1).onload();
  assert.equal(await saved, 'saved');
  assert.deepEqual(savedSkin(settings), { kind: 'upcoming', id: dian.skinId });
  local.refresh();
  assert.equal(images.length, 1);
  seat.IsFaceUp = () => true;
  local.refresh();
  const pending = images.at(-1);
  account.id = '78';
  local.refresh();
  assert.equal(settings.get('localSkin.78.229'), undefined);
  assert.equal(pending.onload, null);
  assert.equal(avatar.skinTex.visible, true);
  account.id = '77';
  local.refresh();
  images.at(-1).onload();
  await next();
  assert.equal(avatar.skinTex.visible, false);
  assert.equal(avatar._children[0].name, 'sgs-local-skin-portrait');
  const captures = [];
  for (const hook of hooks) hook({ set: (...args) => captures.push(args), hide() {} });
  assert.ok(captures.some(([node, key, value]) => node === avatar.skinTex && key === 'visible' && value === true));
  settings.set('unlockSkin', false);
  local.refresh();
  assert.equal(avatar.skinTex.visible, true);
  assert.equal(avatar._children.length, 0);
  settings.set('unlockSkin', true);
  local.refresh();
  images.at(-1).onload();
  await next();
  assert.equal(avatar.skinTex.visible, false);
  local.clearNative(229);
  assert.equal(savedSkin(settings), null);
  assert.equal(avatar.skinTex.visible, true);
  const selecting = local.selectUpcoming(dian);
  images.at(-1).onload();
  assert.equal(await selecting, 'applied');
  assert.equal(avatar.skinTex.visible, false);
  assert.deepEqual(scope.dispose(), []);
  assert.equal(avatar.skinTex.visible, true);
  assert.equal(avatar._children.length, 0);
  assert.equal(seat.General.SkinId, 0);
  assert.deepEqual(sent, []);
});

test('开局自动动态先于座位尺寸就绪时仍恢复预告，刷新不重复加载', async t => {
  const { local, avatar, settings, images, sent } = table(t);
  settings.set('localSkin.77.229', { kind: 'upcoming', id: dian.skinId });
  avatar.defaultDynamicSkinId = () => 22903;
  avatar.skinBaseVO = { skinID: 22903, SeatAnimateUrl: 'motion' };
  settings.set('unlockDynamic', true);
  avatar.width = 0;
  local.refresh();
  assert.equal(images.length, 0);
  assert.deepEqual(sent, [['SetSkin', 0]]);
  avatar.width = 146;
  for (let i = 0; i < 4; i++) local.refresh();
  assert.equal(images.length, 1);
  images.at(-1).onload();
  await next();
  assert.equal(avatar.skinTex.visible, false);
  assert.equal(savedSkin(settings).id, dian.skinId);
});

test('观战、回放或镜头指向他人时不应用预告，异步加载结束再核对', async t => {
  const { local, ctx, avatar, settings, seat, images } = table(t);
  settings.set('localSkin.77.229', { kind: 'upcoming', id: dian.skinId });
  const context = { IsViewer: true, IsViewerOrReplay: () => true };
  const lookup = ctx.game.getClass;
  ctx.game.getClass = name => name === 'GameContext' ? context : lookup(name);
  local.refresh();
  assert.equal(local.sameNameSkins(229, [], true).size, 0);
  context.IsViewer = false;
  local.refresh();
  context.IsViewerOrReplay = () => false;
  seat.IsSelf = false;
  local.refresh();
  assert.equal(images.length, 0);
  await assert.rejects(local.selectUpcoming(dian), /当前牌局/);
  seat.IsSelf = true;
  local.refresh();
  assert.equal(images.length, 1);
  context.IsViewer = true;
  images.at(-1).onload();
  await next();
  assert.equal(avatar.skinTex.visible, true);
});

test('图片不可用、选肤窗口关闭、选项被替换及加载中卸载均不覆盖前一次选择', async t => {
  const { local, images, avatar, sent, scope, settings } = table(t);
  const initial = local.selectUpcoming(dian);
  images.at(-1).onload();
  await initial;
  const old = avatar._children[0], other = { ...dian, skinId: 22902 };
  let active = true;
  const missing = local.selectUpcoming(other);
  images.at(-1).onerror();
  await assert.rejects(missing, /座位图/);
  const closed = local.selectUpcoming(other, false, () => active);
  active = false;
  images.at(-1).onload();
  await assert.rejects(closed, /已失效/);
  assert.equal(avatar._children[0], old);
  const first = local.selectUpcoming(other), second = local.selectUpcoming(dian);
  await assert.rejects(first, /已取消/);
  images.at(-1).onload();
  await second;
  assert.equal(savedSkin(settings).id, dian.skinId);
  const late = local.selectUpcoming(other);
  scope.dispose();
  await assert.rejects(late, /已取消/);
  assert.equal(savedSkin(settings).id, dian.skinId);
  assert.equal(avatar.skinTex.visible, true);
  assert.deepEqual(sent, []);
});

test('原生选肤列表合并预售卡和道具预告，仅本地应用，阻断装备与合成', async t => {
  const { local, ctx, stage, presale, images, sent, avatar } = table(t);
  const owner = stage.addChild(Object.assign(new Sprite(), { _className_: 'ChangeSkinWindow', generalID: 229 }));
  const stock = [presale];
  const view = owner.selectView = { realGeneralID: 229, list: stock, itemList: [], pannelContent: new Sprite(),
    pannel: {}, itemClick: () => sent.push('equip'), composeSkinClick: () => sent.push('compose'),
    closeSelectSure: () => sent.push('confirm'),
    updateContent() {
      this.itemList = this.list.map((entry, i) => Object.assign(new Sprite(), { SkinID: entry.skinID, HasSkin: false,
        width: 154, height: 182, x: i * 154, y: 0, skinData: entry }));
    } };
  owner.Close = () => { if (view.clickCheck) view.closeSelectSure(); owner.destroy(); };
  const check = createMatchSkinSelector(ctx, local);
  assert.deepEqual(view.itemList.map(card => card.SkinID), [22902, 22901]);
  assert.equal(view.list, stock);
  assert.equal(stock.length, 1);
  for (const card of view.itemList) {
    view.itemClick({ currentTarget: card });
    view.composeSkinClick(card);
    view.closeSelectSkinId = card.SkinID;
    view.closeSelectSure();
  }
  const action = view.pannelContent._children.find(node => node.name === 'sgs-local-skin-22901');
  action.events.get('click')();
  images.at(-1).onload();
  await next();
  assert.equal(owner.destroyed, true);
  assert.equal(avatar.skinTex.visible, false);
  assert.equal(savedSkin(ctx.settings).id, dian.skinId);
  check();
  // A general with zero released skins still has a synthetic classic card.
  // Resetting from that card may not submit a real selection.
  owner.destroyed = false;
  stage.addChild(owner);
  view.list = [];
  view.closeSelectSkinId = 0;
  check();
  view.clickCheck = true;
  owner.Close();
  assert.equal(savedSkin(ctx.settings), null);
  assert.equal(avatar.skinTex.visible, true);
  assert.deepEqual(sent, []);
});
