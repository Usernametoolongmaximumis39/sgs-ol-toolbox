import test from 'node:test';
import assert from 'node:assert/strict';
import { ResourceScope } from '../src/core/resources.js';
import { createSkinControls } from '../src/plugins/skins/controls.js';
import { createFilterState } from '../src/plugins/skins/native-model.js';
import { layoutSkinSearch, nativeSearchButton, protectSkinSearch } from '../src/plugins/skins/native-search.js';

test('skin search places the native magnifier over the toolbar toggle, with clearance after both tab sets', () => {
  const view = {
    searchBtn: { width: 22, on() {} },
    pos(x, y) { this.x = x; this.y = y; },
    SetActualSize(width) { this.width = width; this.inputWidth = width - (this.searchBtn ? 5 + this.searchBtn.width : 0); },
  };
  for (const [group, end] of [['country', 434], ['quality', 501]]) {
    layoutSkinSearch(view, { group, searchOpen: true });
    assert.equal(nativeSearchButton(view), view.searchBtn);
    assert.ok(view.x > end && view.inputWidth >= 170);
    assert.ok(view.x + view.width < 724);
    const center = view.x + view.width - view.searchBtn.width / 2;
    assert.ok(center >= 686 && center < 715);
  }
  delete view.searchBtn;
  layoutSkinSearch(view, { group: 'quality', searchOpen: false });
  assert.equal(nativeSearchButton(view), null);
  assert.equal(view.visible, false);
  assert.deepEqual([view.x, view.width], [508, 170]);
});

test('a native magnifier replaces the opener while editing and retains the search on submit', t => {
  class Sprite {
    visible = true;
    children = [];
    graphics = { clear() {}, drawLine() {}, drawLines() {}, drawCircle() {}, drawRect() {} };
    addChild(node) { this.children.push(node); node.parent = this; }
    pos(x, y) { Object.assign(this, { x, y }); }
    size(width, height) { Object.assign(this, { width, height }); }
    on(type, caller, fn) { this[type] = fn.bind(caller); }
    off(type) { delete this[type]; }
    destroy() { this.destroyed = true; }
  }
  const scope = new ResourceScope();
  const window = Object.assign(new EventTarget(), { Laya: { Sprite, Text: Sprite, stage: new Sprite() } });
  const view = { visible: false, searchBtn: new Sprite(), searchInput: {} };
  const owner = Object.assign(new Sprite(), { searchView: view, tabGroup: { SelectedValue: 1 } });
  const state = createFilterState({ group: 'quality' });
  const controls = createSkinControls({ window, scope }, owner, state, () => {});
  t.after(() => { controls.dispose(); assert.equal(view.searchBtn.click, undefined); assert.deepEqual(scope.dispose(), []); });
  const opener = controls.root.children.find(node => node.name === 'skin-search');
  controls.paint();
  assert.equal(opener.visible, true);
  opener.click();
  assert.deepEqual([opener.visible, view.visible, view.searchBtn.visible, view.searchInput.focus], [false, true, true, true]);
  state.query = '老仙';
  controls.paint();
  assert.equal(opener.visible, false);
  view.searchBtn.click();
  assert.deepEqual([opener.visible, view.visible, view.searchInput.focus, state.query], [true, false, false, '老仙']);
});

function field() {
  const node = new EventTarget(), attributes = new Map([['name', 'shared'], ['autocomplete', 'on']]);
  return Object.assign(node, {
    value: '', autofilled: false,
    matches(selector) { if (selector === ':autofill') throw Error('old browser'); return this.autofilled; },
    getAttribute(key) { return attributes.get(key) ?? null; },
    setAttribute(key, value) { attributes.set(key, value); },
    removeAttribute(key) { attributes.delete(key); },
  });
}

function fixture(t) {
  const state = { query: '老仙' }, scope = new ResourceScope();
  const input = {
    type: 'text', nativeInput: field(),
    _focusIn() {
      const node = this.nativeInput;
      assert.equal(this.type, 'search');
      assert.equal(node.getAttribute('autocomplete'), 'off');
      assert.equal(node.getAttribute('name'), 'sgs-skin-search');
      node.value = state.query;
    },
    _focusOut() { this.text = this.nativeInput.value; },
    set focus(on) { this.focused = on; this.nativeInput.target = on ? this : null; if (on) this._focusIn(); else this._focusOut(); },
    get focus() { return this.focused; },
  };
  const undo = protectSkinSearch({ searchInput: { textField: input } }, state, (target, name, fn) => {
    const original = target[name];
    scope.patch(target, name, () => fn);
    return original;
  });
  t.after(() => { undo(); assert.deepEqual(scope.dispose(), []); });
  return { input, undo };
}

test('autofill and synthetic writes cannot replace the search term or leak into Laya blur', t => {
  const { input } = fixture(t);
  const node = input.nativeInput;
  input.focus = true;
  node.value = 'unwanted';
  node.dispatchEvent(new Event('input'));
  assert.equal(node.value, '老仙');
  node.value = 'composition';
  node.dispatchEvent(Object.assign(new Event('input'), { inputType: 'insertCompositionText', isComposing: true }));
  assert.equal(node.value, 'composition');
  node.value = 'paste';
  node.dispatchEvent(Object.assign(new Event('input'), { inputType: 'insertFromPaste' }));
  assert.equal(node.value, 'paste');
  node.autofilled = true;
  node.value = 'unwanted';
  node.dispatchEvent(Object.assign(new Event('input'), { inputType: 'insertReplacementText' }));
  assert.equal(node.value, '老仙');
  node.value = 'unwanted';
  input.focus = false;
  assert.equal(input.text, '老仙');
});

test('each skin search focus claims only its current DOM element and restores it on blur and disposal', t => {
  const { input, undo } = fixture(t);
  input.focus = true;
  const first = input.nativeInput;
  first.setAttribute('aria-label', 'later owner');
  input.focus = false;
  assert.equal(first.getAttribute('aria-label'), 'later owner');
  assert.equal(first.getAttribute('name'), 'shared');
  assert.equal(first.getAttribute('autocomplete'), 'on');
  const second = input.nativeInput = field();
  input.focus = true;
  assert.equal(second.getAttribute('data-1p-ignore'), 'true');
  first.value = 'changed';
  first.dispatchEvent(new Event('input'));
  assert.equal(first.value, 'changed');
  undo();
  assert.equal(input.type, 'text');
  assert.equal(input.focus, false);
  assert.equal(second.getAttribute('name'), 'shared');
  assert.equal(second.getAttribute('data-1p-ignore'), null);
  assert.equal(second.getAttribute('aria-label'), null);
});

test('a silent DOM value write is discarded before Laya commits the field on blur', t => {
  const { input } = fixture(t);
  input.focus = true;
  input.nativeInput.value = 'unwanted';
  input.focus = false;
  assert.equal(input.text, '老仙');
  input.focus = true;
  input.nativeInput.value = '新输入';
  input.nativeInput.dispatchEvent(Object.assign(new Event('input'), { inputType: 'insertCompositionText', isComposing: true }));
  input.focus = false;
  assert.equal(input.text, '新输入');
});
