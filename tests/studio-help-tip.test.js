import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { helpTip } from '../src/ui/controls.js';

function fixture(t) {
  const dom = new JSDOM('<body><div></div><button>其他控件</button></body>');
  t.after(() => dom.window.close());
  const { document } = dom.window;
  const root = document.querySelector('div').attachShadow({ mode: 'open' });
  const host = helpTip(document, '刘备通过「仁德」交给你');
  root.append(host);
  const button = host.querySelector('button'), tip = host.querySelector('[role=tooltip]');
  const send = (at, type, pointerType = '') => at.dispatchEvent(Object.assign(
    new dom.window.Event(type, { bubbles:true, composed:true }), { pointerType }));
  const tap = (kind, target = button) => {
    send(target, 'pointerover', kind);
    send(target, 'pointerdown', kind);
    send(target, 'pointerup', kind);
    // Older touch clients can send a plain MouseEvent click after the pointer events.
    send(host, 'mouseenter');
    target.focus();
    target.click();
    send(host, 'mouseleave');
  };
  t.mock.timers.enable({apis:['setTimeout']});
  return { button, host, tip, outside:document.querySelector('button'), send, tap,
    wait:() => t.mock.timers.tick(250) };
}

for (const kind of ['touch','pen']) {
  test('说明轻点后保持，点本人、外部或切换焦点关闭 · ' + kind, t => {
    const { button, tip, outside, send, tap, wait } = fixture(t);
    tap(kind); wait();
    assert.equal(tip.hidden,false);
    assert.equal(button.getAttribute('aria-describedby'),tip.id);
    tap(kind); wait();
    assert.equal(tip.hidden,true);
    tap(kind); wait();
    send(tip,'pointerdown',kind);
    assert.equal(tip.hidden,false);
    send(outside,'pointerdown',kind);
    assert.equal(tip.hidden,true);
    tap(kind); wait();
    outside.focus();
    assert.equal(tip.hidden,true);
  });
}

test('混合输入时外接鼠标可继续悬停与移出，切换触控会取消延时关闭', t => {
  const { button, host, tip, send, tap, wait } = fixture(t);
  tap('touch');
  send(button,'pointerover','mouse');
  send(host,'mouseenter');
  send(host,'mouseleave');
  wait();
  assert.equal(tip.hidden,true);
  send(host,'mouseenter');
  send(host,'mouseleave');
  tap('pen');
  wait();
  assert.equal(tip.hidden,false);
  send(button,'pointerdown','mouse');
  button.click();
  send(host,'mouseleave'); wait();
  assert.equal(tip.hidden,true);
});

test('触摸取消后鼠标正常，键盘 Esc 和 Tab 切焦后不残留说明', t => {
  const { button, host, tip, outside, send, wait } = fixture(t);
  send(button,'pointerdown','touch');
  send(button,'pointercancel','touch');
  button.click();
  send(host,'mouseleave'); wait();
  assert.equal(tip.hidden,true);
  button.focus();
  assert.equal(tip.hidden,false);
  button.dispatchEvent(new button.ownerDocument.defaultView.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  assert.equal(tip.hidden,true);
  button.click();
  outside.focus();
  assert.equal(tip.hidden,true);
});
