import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { buildSync } from 'esbuild';
import { ResourceScope } from '../src/core/resources.js';
import { Settings } from '../src/core/storage.js';
import { createOrigin } from '../src/ui/studio/origin.js';

function setup(t, beta = false) {
  const {window: win} = new JSDOM('', {url:'https://web.sanguosha.com/220/h5_2/index.php',runScripts:'outside-only'});
  const scope = new ResourceScope();
  t.after(() => { scope.dispose(); win.close(); });
  Object.assign(win, {TextEncoder, TextDecoder, Response, AbortController, AbortSignal});
  const source = buildSync({
    entryPoints:['src/core/update-guard.js'], bundle:true, write:false, format:'iife', globalName:'guard',
    target:'chrome85', define:{__SGS_TOOLBOX_MICROCLIENT__:'true',__SGS_TOOLBOX_BETA__:String(beta)},
  }).outputFiles[0].text;
  win.eval(source);
  return {win,scope,watch: change => win.guard.updateGuard(win).watch(scope,change)};
}

for (const beta of [false,true]) test('desktop origin check uses a fresh channel receipt and shares startup work · '+beta,async t=>{
  const {win,scope,watch} = setup(t,beta);
  const calls = [], changes = [], settings = new Settings(win.localStorage);
  const origin = createOrigin({settings,current:'0.7.100'});
  const key = 'updatePolicy.v1.' + (beta ? 'micro-beta' : 'micro');
  settings.set(key,{first:Date.now()-8*86400000});
  Object.defineProperty(win.navigator,'onLine',{value:false});
  let respond;
  win.fetch = (url, options) => new Promise(resolve => { calls.push({url,options}); respond=resolve; });
  watch(reason => changes.push(reason));
  const call = win.__SGS_TOOLBOX_ORIGIN__;
  assert.equal(typeof call,'function');
  const manual = call('check');
  await new Promise(setImmediate);
  assert.equal(calls.length,1);
  assert.equal(calls[0].url,'https://update.3gs.xyz'+(beta?'/beta':'')+'/version.txt');
  assert.equal(calls[0].options.cache,'no-store');
  assert.equal(calls[0].options.credentials,'omit');
  const headers = {date:new Date().toUTCString()};
  respond(new Response('0.7.122\n',{headers}));
  const {checked} = await manual;
  await new Promise(setImmediate);
  assert.deepEqual(changes,['offline','']);
  assert.equal(checked.version,'0.7.122');
  assert.equal(origin.accept(checked),true);
  assert.equal(origin.accept((await call('status')).checked),false);
  checked.version='0.7.999';
  assert.equal((await call('status')).checked.version,'0.7.122');
  assert.equal(calls.length,1);
  await assert.rejects(call('install'));
  assert.equal(calls.length,1);
  const stale = call('check');
  await new Promise(setImmediate);
  respond(new Response('0.7.123',{headers:{...headers,age:'3601'}}));
  assert.equal((await stale).checked,undefined);
  assert.equal(origin.snapshot().version,'0.7.122');
  scope.dispose();
  assert.equal(win.__SGS_TOOLBOX_ORIGIN__,undefined);
  await call('check');
  assert.equal(calls.length,2);
});

test('desktop keeps an existing native origin bridge intact', async t=>{
  const {win,scope,watch} = setup(t);
  const calls = [];
  const native = win.__SGS_TOOLBOX_ORIGIN__ = async action => {
    calls.push(action);
    return {checked:{network:true,version:'0.7.120',at:Date.now()}};
  };
  watch(()=>{});
  await new Promise(setImmediate);
  assert.deepEqual(calls,['check']);
  scope.dispose();
  assert.equal(win.__SGS_TOOLBOX_ORIGIN__,native);
});
