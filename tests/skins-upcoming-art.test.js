import test from 'node:test';
import assert from 'node:assert/strict';
import { ResourceScope } from '../src/core/resources.js';
import { createUpcomingArt, previewArtPath, previewArtUrl } from '../src/plugins/skins/upcoming-art.js';

const entry = { skinId: 22901, name: '力撼天地*神典韦' };
const base = 'https://web.sanguosha.com/220/h5_2/res/runtime/pc/general/';

function events() {
  const listeners = new Map();
  return {
    on(type, caller, fn) { listeners.set(type, { caller, fn }); },
    off(type, caller, fn) {
      const old = listeners.get(type);
      if (old?.caller === caller && old.fn === fn) listeners.delete(type);
    },
    emit(type, value) { listeners.get(type)?.fn(value); },
    listeners,
  };
}

function fixture(t, loading = false) {
  const stage = {}, owner = { parent: stage }, scope = new ResourceScope();
  t.after(() => scope.dispose());
  const f = { owner, scope, account: 1, messages: [], opened: [], popup: null };
  const dict = { getStringKey: key => key === 'BigSkinWindow' ? f.popup : null };
  const dispatcher = f.dispatcher = {
    ...events(), _events: { OPEN_WINDOW: { caller: { WindowInstanceDict: dict } } },
    _(key, ...args) {
      f.opened.push([key, ...args]);
      f.popup = {
        args,
        mount() { this.parent = stage; this.skinImg = events(); dispatcher.emit('OPENED_WINDOW', key); },
        Close() { this.closeing = true; dispatcher.emit('windowPreClose', key); f.popup = null; },
      };
      if (!loading) f.popup.mount();
    },
  };
  f.ctx = { window: { Laya: { stage } }, scope, game: { getDispatcher: () => dispatcher, getSelf: () => ({ ClientId: f.account }) } };
  f.art = createUpcomingArt(f.ctx, owner, message => f.messages.push(message));
  return f;
}

test('preview uses only numeric official assets and preserves the native URL version', () => {
  const ctx = { window: { Laya: { URL: { formatURL: path => path + '?v=123' } } } };
  assert.equal(previewArtPath(22901), 'res/runtime/pc/general/skinWin/22901p.png');
  assert.equal(previewArtUrl(ctx, 22901, 'art'), base + 'big/static/22901.png?v=123');
  assert.equal(previewArtUrl(ctx, 22901, 'seat'), '');
  assert.equal(previewArtUrl(ctx, 22901, 'shop'), '');
  ctx.window.Laya.URL.formatURL = path => 'https://elsewhere.invalid/' + path;
  assert.equal(previewArtUrl(ctx, 22901, 'art'), base + 'big/static/22901.png');
  for (const id of [0, -1, 1.5, '22901', '../other', null]) assert.equal(previewArtUrl(ctx, id), '');
});

test('uses the game big art window once with no skin lookup ID or acquisition request', t => {
  const f = fixture(t);
  f.art.open(entry);
  const { skinImg } = f.popup;
  f.art.open(entry);
  assert.deepEqual(f.opened.map(row => row.slice(0, 3)), [['BigSkinWindow', 0, 1]]);
  assert.equal(skinImg.skin, base + 'big/static/22901.png');
  skinImg.emit('complete');
  assert.equal(skinImg.listeners.size, 0);
  assert.deepEqual(f.messages, []);
  f.popup.Close();
  assert.equal(f.scope.cleanups.length, 0);
  assert.equal(f.dispatcher.listeners.size, 0);
});

test('an unlisted skin may have no artwork, never substitute a seat portrait or thumbnail', t => {
  const f = fixture(t, true);
  f.art.open({ name: '百兽哮林*花鬘', skinId: 43605 });
  f.dispatcher.emit('OPENED_WINDOW', 'SkinWindow');
  f.popup.mount();
  const { skinImg } = f.popup;
  assert.equal(skinImg.skin, base + 'big/static/43605.png');
  skinImg.emit('error');
  assert.equal(skinImg.skin, base + 'big/static/43605.png');
  assert.deepEqual(f.messages, ['「百兽哮林 · 花鬘」暂无原画']);
  assert.equal(skinImg.listeners.size, 0);
  assert.equal(f.scope.cleanups.length, 0);
  assert.equal(f.popup, null);
  assert.equal(f.dispatcher.listeners.size, 0);
});

test('neither missing images nor a cancelled window leave a blank modal or listeners', t => {
  const f = fixture(t);
  f.art.open(entry);
  const { skinImg } = f.popup;
  skinImg.emit('error');
  skinImg.emit('error');
  assert.deepEqual(f.messages, ['「力撼天地 · 神典韦」暂无原画']);
  assert.equal(f.popup, null);
  assert.equal(skinImg.listeners.size, 0);
  const later = fixture(t, true);
  later.art.open(entry);
  later.art.reset();
  later.dispatcher.emit('OPENED_WINDOW', 'BigSkinWindow');
  assert.equal(later.popup, null);
  assert.equal(later.dispatcher.listeners.size, 0);
});

test('account changes and detached owners suppress late missing-art prompts', t => {
  for (const invalidate of [f => f.account++, f => { f.owner.parent = null; },
    f => { f.owner.visible = false; }, f => { f.popup.parent = null; }]) {
    const f = fixture(t);
    f.art.open(entry);
    const { skinImg } = f.popup;
    invalidate(f);
    skinImg.emit('error');
    assert.equal(f.popup, null);
    assert.equal(skinImg.skin, base + 'big/static/22901.png');
    assert.deepEqual(f.messages, []);
  }
});

test('a delayed error from a prior selection cannot affect the next art window', t => {
  const f = fixture(t);
  f.art.open(entry);
  const lateError = f.popup.skinImg.listeners.get('error').fn;
  f.art.open({ skinId: 43605, name: '百兽哮林*花鬘' });
  lateError();
  assert.equal(f.popup.skinImg.skin, base + 'big/static/43605.png');
  assert.equal(f.opened.length, 2);
  assert.deepEqual(f.messages, []);
});

test('does not use or close an existing, replaced or untracked game window', t => {
  const f = fixture(t);
  f.art.open(entry);
  const other = { args: [12345, 1], Close: () => assert.fail('foreign window was closed') };
  f.popup = other;
  f.art.reset();
  f.art.open(entry);
  assert.equal(f.popup, other);
  delete f.dispatcher._events;
  f.art.open(entry);
  assert.equal(f.opened.length, 1);
});
