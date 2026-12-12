import test from 'node:test';
import assert from 'node:assert/strict';
import { ResourceScope } from '../src/core/resources.js';
import { installEdgeSwipe } from '../src/ui/edge-swipe.js';

function setup(t, hidden = false) {
  const scope = new ResourceScope(), host = new EventTarget(), win = new EventTarget(), actions = [];
  t.after(() => scope.dispose());
  const attrs = new Set(['data-edge-docked']);
  if (hidden) attrs.add('data-edge-hidden');
  host.hasAttribute = name => attrs.has(name);
  installEdgeSwipe({ win, host, scope, mobile: () => true,
    reveal() { actions.push('open'); attrs.delete('data-edge-hidden'); },
    hide() { actions.push('hide'); attrs.add('data-edge-hidden'); } });
  function send(type, x = 0, y = 0, id = 1) {
    const target = type === 'pointerdown' ? host : win;
    return target.dispatchEvent(Object.assign(new Event(type), {
      pointerId: id, isPrimary: id === 1, pointerType: 'touch', clientX: x, clientY: y,
    }));
  }
  const click = detail => host.dispatchEvent(Object.assign(new Event('click', { cancelable: true }), { detail }));
  return { actions, attrs, send, click, scope };
}

test('docked tab tap opens once without activating the newly exposed button or swallowing keyboard clicks', t => {
  const { send, click, actions } = setup(t, true);
  send('pointerdown', 305, 90);
  send('pointerup', 301, 91);
  assert.deepEqual(actions, ['open']);
  assert.equal(click(1), false);
  assert.equal(click(0), true);
  send('pointerdown', 204, 50);
  send('pointerup', 204, 50);
  assert.equal(click(1), true);
});

test('coalesced motion uses the release coordinate and ignores another pointer ending', t => {
  const { send, actions, scope } = setup(t, true);
  send('pointerdown', 290);
  send('pointercancel', 0, 0, 2);
  send('pointerup', 235, 2);
  send('pointerdown', 20);
  send('pointermove', 44);
  send('pointerup', 95, 3);
  assert.deepEqual(actions, ['open', 'hide']);
  scope.dispose();
  send('pointerdown', 290); send('pointerup', 210);
  assert.deepEqual(actions, ['open', 'hide']);
});

test('vertical scrolling, cancellation, multiple touches and undocking end pending gestures', t => {
  const { send, actions, attrs } = setup(t);
  send('pointerdown'); send('pointermove', 4, 35); send('pointerup', 100, 35);
  send('pointerdown'); send('pointercancel'); send('pointerup', 100);
  send('pointerdown'); send('pointerdown', 2, 2, 2); send('pointerup', 100);
  send('pointerdown'); attrs.delete('data-edge-docked'); send('pointerup', 100);
  assert.deepEqual(actions, []);
});
