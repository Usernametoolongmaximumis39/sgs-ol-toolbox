import { mountPluginUI } from '../src/ui/plugin-ui.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { ResourceScope } from '../src/core/resources.js';
import { renderHistory } from '../src/plugins/social/index.js';

test('social history renders full names safely and clears account data and resources', t => {
  const dom = new JSDOM('<main></main>'), scope = new ResourceScope();
  t.after(() => { scope.dispose(); dom.window.close(); });
  let data = { accountId: '1234567890', pins: ['2345678901'], friends: { '2345678901': { name: '新名字' } }, changes: [{ id: '2345678901', from: '<img onerror=alert(1)>', to: '新名字'.repeat(40), at: 1 }] };
  const parent = dom.window.document.querySelector('main');
  const ctx = { scope, document: dom.window.document, window: dom.window }; ctx.ui = mountPluginUI(ctx, () => ctx);
  const stop = renderHistory(ctx, parent, { getRecord: () => data });
  assert.equal(parent.querySelectorAll('img').length, 0);
  assert.equal(parent.querySelector('[data-social-chat-status]'), null);
  assert.equal(parent.querySelector('[data-social-chat-export]'), null);
  assert.equal(parent.querySelector('[data-social-status]').textContent, '');
  assert.doesNotMatch(parent.textContent, /原生官阶服务|图片加载中|导出聊天诊断|已记录/);
  assert.equal(parent.querySelector('strong').textContent, data.changes[0].from + ' → ' + data.changes[0].to);
  assert.match(parent.querySelector('small').textContent, /2345678901/);
  stop(); stop(); assert.equal(parent.children.length, 0);
  data = { accountId: null, friends: {}, pins: [], changes: [] };
  renderHistory(ctx, parent, { getRecord: () => data });
  assert.equal(parent.querySelector('[data-social-export]').disabled, true);
  assert.doesNotMatch(parent.textContent, /2345678901/);
  scope.dispose(); assert.equal(parent.children.length, 0); assert.equal(scope.cleanups.length, 0);
});

import { createLocalEmoji } from '../src/plugins/social/emoji.js';

test('native local emoji never dispatches chat and restores pooled cells on teardown', t => {
  const scope = new ResourceScope();
  t.after(() => scope.dispose());
  let id = 1, replay = false, viewer = false, sent = 0;
  const played = [];
  const seat = { Seat: { IsSelf: true }, SpeechBubbleLocation: 4,
    otherTopManager: { ShowBigFace: (...args) => played.push(args) } };
  const face = { CanShow: true, Data: 'face', EmojiID: 7, CanUse: () => false };
  const caller = { LoadCommonEmojis() {}, BigFaceList: [face, { ...face, CanShow: false, EmojiID: 8 }] };
  const ctx = { scope, native: { account: () => ({ id }) },
    window: { Laya: { timer: { _handlers: [{ caller, method: caller.LoadCommonEmojis }] } } },
    game: { getClass: () => ({ IsViewerOrReplay: () => viewer }), isReplay: () => replay, getSelfSeatUI: () => seat } };
  class Item {
    pos() {}
    on(type, target, fn) { this.fn = fn; }
    off(type, target, fn) { if (this.fn === fn) this.fn = null; }
    click() { this.fn?.({ currentTarget: this }); }
  }
  const ui = { visible: true, width: 280, itemPanel: { addChild() {} },
    removeItems() { this.itemList = []; },
    UpdateContent() {
      this.removeItems();
      this.itemList.push(Object.assign(new Item(), { Data: { EmojiID: 2 }, fn: () => sent++ }));
    } };
  const update = ui.UpdateContent;
  ui.UpdateContent();
  const local = createLocalEmoji(ctx);
  local.tick([{ bigFaceUI: ui }]);
  assert.equal(ui.itemList.length, 2);
  const item = ui.itemList[1];
  replay = true; item.click(); replay = false;
  viewer = true; item.click(); viewer = false;
  seat.Seat.IsSelf = false; item.click(); seat.Seat.IsSelf = true;
  id = 2; item.click(); id = 1;
  assert.deepEqual(played, []);
  item.click();
  assert.deepEqual(played, [[7, 4]]);
  assert.equal(sent, 0);
  ui.UpdateContent();
  assert.equal(item.fn, null);
  assert.equal(ui.itemList.length, 2);
  const next = ui.itemList[1];
  scope.dispose();
  assert.equal(ui.UpdateContent, update);
  assert.equal(next.fn, null);
  assert.equal(ui.itemList.length, 1);
  ui.itemList[0].click();
  assert.equal(sent, 1);
});
