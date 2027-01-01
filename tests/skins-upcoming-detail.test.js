import test from 'node:test';
import assert from 'node:assert/strict';
import { ResourceScope } from '../src/core/resources.js';
import { artRow } from '../src/plugins/skins/upcoming.js';
import { createUpcomingDetail } from '../src/plugins/skins/upcoming-detail.js';

function events() {
  const listeners = new Map();
  return { listeners,
    on(key, owner, fn) { listeners.set(key, [owner, fn]); },
    off(key, owner, fn) {
      const old = listeners.get(key);
      if (old?.[0] === owner && old[1] === fn) listeners.delete(key);
    },
    fire(key, arg) { const item = listeners.get(key); if (item) item[1].call(item[0], arg); },
  };
}

function fixture(t, cold = false) {
  const stage = {}, owner = { parent: stage }, scope = new ResourceScope();
  t.after(() => { if (!scope.closed) assert.deepEqual(scope.dispose(), []); });
  const state = { id: '11', messages: [], opened: 0, closes: 0, attempted: [], popup: null };
  const dict = { getStringKey: key => key === 'SkinInfoWindow' ? state.popup : null };
  const dispatcher = {
    ...events(), _events: { OPEN_WINDOW: { caller: { WindowInstanceDict: dict } } },
    ShowWindowAfterCloseOther(key, other, ...args) {
      assert.equal(key, 'SkinInfoWindow');
      assert.equal(other, null);
      state.opened++;
      const popup = state.popup = {
        args,
        reqGetWays() { state.attempted.push('query'); },
        composeBtnClick() { state.attempted.push('compose'); },
        decomposeSecPWWindow() { state.attempted.push('decompose'); },
        showRightInfo() { this.right = this.generalinfo.ItemID; },
        updateSkinInfo() { this.reflow = true; },
        showComposeOpt() {
          this.actions = [this.composeBtnClick, this.decomposeSecPWWindow];
          const vo = this.skinData.skinBaseVo;
          this.buttons = [vo.CanCompose || Boolean(this.isOfficer), vo.CanDecompose];
          this.wideFrame = this.is169;
        },
        init(hero = true) {
          this.parent = stage;
          this.skinImg = events();
          this.loadEff = { visible: true };
          this.maxBgBtn = events();
          this.generalinfo = hero ? { ItemID: args[0].generalID } : null;
          const [row] = this.args;
          if (!row.isGeneral && !row.skinBaseVo) return this.Close();
          this.skinData = row;
          this.isOfficer = true;
          this.is169 = row.skinBaseVo.Is169;
          this.showComposeOpt();
          this.showRightInfo();
          this.skinImg.skin = row.skinBaseVo.SkinBigUrl();
          this.reqGetWays();
        },
        Close() {
          state.closes++;
          assert.ok(this.loadEff, 'the real destroy method needs Init to finish');
          this.closeing = true;
          dispatcher.fire('windowPreClose', key);
          if (state.popup === this) state.popup = null;
        },
      };
      if (!cold) popup.init();
    },
  };
  const ctx = { scope, game: { getDispatcher: () => dispatcher, getSelf: () => ({ ClientId: state.id }) },
    window: { Laya: { stage } } };
  const detail = createUpcomingDetail(ctx, owner, message => state.messages.push(message));
  const card = artRow(ctx, { name: '紫幄垂珠*曹丕', skinId: 4311, baseId: 6197109 });
  return Object.assign(state, { owner, dispatcher, detail, card, scope });
}

test('native preview reflows its own buttons after loading, never calls item handlers or edits the grid', t => {
  const f = fixture(t);
  f.detail.open(f.card);
  f.detail.open(f.card);
  assert.equal(f.opened, 1);
  const p = f.popup;
  assert.match(p.skinImg.skin, /big\/static\/4311\.png/);
  p.skinImg.source = { sourceWidth: 1525, sourceHeight: 1080 };
  p.skinImg.fire('complete');
  assert.equal(p.reflow, true);
  assert.equal(p.wideFrame, false);
  assert.equal(p.isHor, true);
  assert.equal(p.right, 43);
  assert.deepEqual(p.buttons, [false, false]);
  p.actions.forEach(fn => fn.call(p));
  assert.deepEqual(f.attempted, []);
  assert.equal(f.card.skinBaseVo.skinname, '紫幄垂珠');
  assert.equal(f.card.skinBaseVo.SkinBigUrl, undefined);
  p.Close();
  assert.equal(f.dispatcher.listeners.size, 0);
  assert.equal(p.skinImg.listeners.size, 0);
  assert.equal(f.scope.cleanups.length, 0);
});

test('cold preview invalidated before Init closes at the native guard without a request or early destroy', t => {
  for (const cancel of [f => f.id++, f => f.owner.visible = false, f => f.detail.reset(), f => assert.deepEqual(f.scope.dispose(), [])]) {
    const f = fixture(t, true);
    f.detail.open(f.card);
    cancel(f);
    f.detail.check();
    assert.equal(f.closes, 0);
    f.popup.init();
    assert.equal(f.closes, 1);
    assert.deepEqual(f.attempted, []);
    assert.equal(f.detail.opened, false);
  }
});

test('missing artwork and unavailable heroes keep the detail usable without a replacement portrait', t => {
  for (const hero of [true, false]) {
    const f = fixture(t, true);
    f.detail.open(f.card);
    const p = f.popup;
    p.init(hero);
    p.skinImg.fire('error');
    p.skinImg.fire('error');
    assert.equal(p.skinData.artMissing, true);
    assert.equal(p.loadEff.visible, false);
    assert.equal(p.maxBgBtn.visible, false);
    assert.equal(p.right, hero ? 43 : undefined);
    assert.deepEqual(p.buttons, [false, false]);
    assert.deepEqual(f.messages, ['「紫幄垂珠 · 曹丕」暂无原画']);
    assert.equal(f.detail.opened, true);
    f.detail.reset();
    assert.equal(f.closes, 1);
  }
});

test('never affects a foreign window and drops late image events after account changes', t => {
  const f = fixture(t);
  f.detail.open(f.card);
  const old = f.popup, late = old.skinImg.listeners.get('error')[1];
  f.id++;
  f.detail.check();
  late();
  assert.equal(f.closes, 1);
  assert.deepEqual(f.messages, []);
  f.detail.open(f.card);
  const foreign = f.popup = { Close: () => assert.fail('foreign detail closed') };
  f.detail.check();
  f.detail.open(f.card);
  assert.equal(f.popup, foreign);
  assert.equal(f.opened, 2);
  assert.equal(f.dispatcher.listeners.size, 0);
});
