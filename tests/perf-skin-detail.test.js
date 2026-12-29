import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { ResourceScope } from '../src/core/resources.js';
import { createSkinDetailAction } from '../src/shared/skin-detail-action.js';

for (const kind of ['background', 'download']) {
  test(`skin detail ${kind} does not invalidate styles while already hidden`, t => {
    const { window } = new JSDOM();
    const scope = new ResourceScope();
    t.after(() => { scope.dispose(); window.close(); });
    const action = createSkinDetailAction({ scope, window, document: window.document }, kind, () => {});
    const proxy = window.document.querySelector('button');
    const observer = new window.MutationObserver(() => {});
    observer.observe(proxy, { attributes: true, attributeFilter: ['hidden'] });
    for (let i = 0; i < 100; i++) action.hide();
    assert.equal(observer.takeRecords().length, 0);
    proxy.hidden = false;
    observer.takeRecords();
    action.hide();
    action.release();
    assert.equal(proxy.hidden, true);
    assert.equal(observer.takeRecords().length, 1);
    scope.dispose();
    assert.equal(proxy.isConnected, false);
    observer.disconnect();
  });
}
