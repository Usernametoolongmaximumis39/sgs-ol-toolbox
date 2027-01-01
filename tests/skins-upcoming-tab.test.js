import assert from 'node:assert/strict';
import test from 'node:test';
import { ResourceScope } from '../src/core/resources.js';
import { createSkinControls } from '../src/plugins/skins/controls.js';
import { activeFilterCount, createFilterState, matchesSkin } from '../src/plugins/skins/native-model.js';
import { layoutSkinSearch } from '../src/plugins/skins/native-search.js';

class Sprite {
  visible = true;
  children = [];
  graphics = {
    clear() {}, drawLine() {}, drawLines() {}, drawRect() {}, drawCircle() {},
    drawTexture: texture => { this.texture = texture.id; },
  };
  addChild(node) { this.children.push(node); node.parent = this; return node; }
  size(width, height) { Object.assign(this, { width, height }); }
  pos(x, y) { Object.assign(this, { x, y }); }
  on(key, caller, fn) { this[key] = fn.bind(caller); }
  off(key) { delete this[key]; }
  event(key) { this[key]?.(); }
  destroy() { this.destroyed = true; }
}

function fixture(t) {
  const stage = new Sprite(), owner = stage.addChild(new Sprite()), scope = new ResourceScope();
  owner.NEW_TYPE_VALUE = 99;
  owner.tabGroup = { SelectedValue: owner.NEW_TYPE_VALUE };
  owner.searchView = Object.assign(new Sprite(), { SetActualSize: Sprite.prototype.size });
  const window = Object.assign(new EventTarget(), { Laya: { stage, Sprite, Text: Sprite },
    RES: { GetRes: id => id.startsWith('tab_select_') && { id, width: 69, height: 38 } } });
  const state = createFilterState({ group: 'quality' });
  let reads = 0;
  const paint = () => { layoutSkinSearch(owner.searchView, state); controls.paint(); };
  const controls = createSkinControls({ window, scope }, owner, state, paint, () => reads++);
  t.after(() => {
    controls.dispose();
    assert.equal(controls.root.destroyed, true);
    assert.equal(stage.focus, null);
    assert.deepEqual(scope.dispose(), []);
  });
  paint();
  const find = name => controls.root.children.flatMap(node => [node, ...node.children]).find(node => node.name === name);
  const key = key => window.dispatchEvent(Object.assign(new Event('keydown'), { key }));
  return { state, owner, find, key, stage, reads: () => reads };
}

test('预告页签沿用品质、势力页签的贴图和键盘操作，避开已读与搜索', t => {
  const { state, owner, find, key, stage, reads } = fixture(t);
  const tab = find('skin-upcoming'), nav = tab.parent, read = find('skin-read-all');
  const hint = find('sgs-skin-upcoming-hint'), search = find('skin-search');
  for (const previous of ['skin-quality-4', 'skin-country-4']) {
    assert.equal(tab.x - find(previous).x, 67);
    assert.equal(tab.x + tab.width, nav.width);
    assert.equal(read.visible, true);
    assert.ok(read.x > nav.x + nav.width && read.x + read.width < search.x);
    find(previous).click();
    const selection = owner.tabGroup.SelectedValue;
    key('Tab');
    assert.equal(stage.focus, tab);
    key('Enter');
    assert.equal(owner.tabGroup.SelectedValue, selection);
    assert.equal(state.upcoming, true);
    assert.deepEqual(nav.children.filter(n => n.visible && n.texture === 'tab_select_yes_normal'), [tab]);
    assert.equal(hint.visible, true);
    assert.ok(hint.x > nav.x + nav.width && hint.x + hint.width < search.x);
    assert.equal(read.visible, false);
    read.event('click');
    assert.equal(reads(), 0);
    search.click();
    assert.equal(hint.visible, false);
    assert.ok(owner.searchView.x > nav.x + nav.width);
    search.click();
    find('skin-quality-new').click();
    assert.equal(state.upcoming, false);
    assert.equal(hint.visible, false);
    if (state.group === 'quality') {
      find('skin-group').click();
      find('skin-group-country').click();
    }
  }
  read.click();
  assert.equal(reads(), 1);
});

test('独立预告页保留搜索，清除互斥条件，重置筛选或再次点选不退出', t => {
  const { state, find } = fixture(t);
  Object.assign(state, { query: '神典韦', craft: 'yes', ownership: 'owned', quality: 4 });
  const tab = find('skin-upcoming');
  tab.click();
  assert.equal(state.query, '神典韦');
  assert.equal(state.quality, 4);
  assert.equal(state.craft, 'all');
  assert.equal(state.ownership, 'all');
  assert.equal(activeFilterCount(state), 1);
  find('skin-filter').click();
  find('skin-filter-quality-3').click();
  tab.click();
  assert.deepEqual(state.qualities, [3]);
  const row = { skinBaseVo: {} };
  assert.equal(matchesSkin(row, { quality: 3 }, state, () => true), true);
  assert.equal(matchesSkin(row, { quality: 4 }, state, () => true), false);
  find('skin-reset-all').click();
  assert.equal(state.upcoming, true);
  assert.equal(state.query, '');
  assert.equal(activeFilterCount(state), 0);
  assert.equal(find('skin-reset-all').visible, false);
  find('skin-quality-4').click();
  assert.equal(state.upcoming, false);
  find('skin-filter').click();
  find('skin-preset-upcoming').click();
  assert.equal(state.upcoming, true);
  assert.equal(activeFilterCount(state), 1);
  find('skin-reset-all').click();
  assert.equal(state.upcoming, false);
  assert.equal(state.quality, 4);
});
