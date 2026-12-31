import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { ResourceScope } from '../src/core/resources.js';
import { createMatchSessions } from '../src/core/match-sessions.js';
import { Settings } from '../src/core/storage.js';
import { PluginManager } from '../src/core/plugins.js';
import { SessionJournal } from '../src/core/session.js';
import { bundlePlugin, makePluginPackage, publicMarketPluginIds, devBundledPackages } from '../tools/plugin-packages.mjs';
import { createFixturePins } from './helpers/plugin-pins.js';

test('only a verified independent package can open the study session, closed on disable', async t => {
  const { window } = new JSDOM('<main/>', {url:'https://web.sanguosha.com/220/h5_2/index.php', pretendToBeVisual:true});
  const { nativePins, pin } = createFixturePins();
  const study = pin(await makePluginPackage(await bundlePlugin('match-study')));
  const original = pin(await makePluginPackage(await bundlePlugin('appearances')));
  assert.deepEqual(devBundledPackages([study, original]), [study, original]);
  assert(publicMarketPluginIds.includes(study.manifest.id));
  assert.doesNotMatch(original.code, /openMatchSession|data-shr-stats/);
  assert.doesNotMatch(study.code, /\b(?:fetch|WebSocket)\s*\(/);
  let sessions = 0, panel;
  const host = createMatchSessions(fn => {
    sessions++;
    fn({ state:'verified' });
    return () => sessions--;
  }, () => manager, window);
  const manager = new PluginManager({
    nativePins, journal: new SessionJournal(), settings: new Settings(window.localStorage),
    store:{ async list(){ return []; }, async put(){} }, onChange:host.sync,
    context:{ window, document:window.document, openMatchSession:host.open, game:{ getSelf:()=>null },
      ui:{ registerPanel(spec){ panel = spec; return () => { panel = null; }; } } },
  });
  t.after(() => { manager.dispose(); window.close(); });
  await manager.init();
  await manager.install(study);
  assert.equal(sessions, 1);
  const main = window.document.querySelector('main');
  for(let i=0;i<2;i++){
    const close = panel.render(main);
    assert(main.querySelector('[data-shr-stats]'));
    close();
    assert(!main.childElementCount);
    assert.equal(sessions, 1);
  }
  await manager.disable('match-study');
  assert.equal(sessions, 0);
  assert.equal(panel, null);
});

test('host restricts routes, login and session lifetime', async () => {
  const calls = [], parent = new ResourceScope();
  let update;
  const host = createMatchSessions(fn => { update = fn; }, () => null, {
    setTimeout, clearTimeout,
    async fetch(url, options){
      calls.push(url);
      assert.equal(options.credentials, 'omit');
      assert.equal(options.redirect, 'error');
      return { ok:true, json:async()=>({ok:true, recorded:1, removed:1}) };
    },
  });
  const session = host.open(parent);
  assert.equal(host.open(parent),null);
  session.observeVerification(value => assert.deepEqual(Object.keys(value), ['state']));
  const post = route => session.post({route, body:{}}, parent.signal);
  assert.throws(()=>post('submit'),/inactive/);
  update({state:'verified'});
  await post('submit');
  await assert.rejects(post('other'),/route/);
  update({state:'denied'});
  assert.throws(()=>post('submit'),/inactive/);
  await post('withdraw');
  parent.dispose();
  assert.throws(()=>post('submit'),/inactive/);
  assert.deepEqual(calls,['https://sgs-toolbox.com/v1/submit','https://sgs-toolbox.com/v1/withdraw']);
});
