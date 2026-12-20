import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { connectionPanel } from '../src/ui/connections.js';

test('disabled public nodes stay off, account verification is separate from connectivity', async t => {
  const win = new JSDOM('').window;
  t.after(() => win.close());
  // Use the same signal implementation as the Node fetch transport.
  Object.assign(win, { AbortController, AbortSignal });
  const calls = [];
  win.fetch = async (url, options) => {
    calls.push(url);
    if (url.endsWith('/health')) return Response.json({ok:true,protocol:'redeem-https-json/1'});
    if (url.endsWith('/catalog.json')) return Response.json({schemaVersion:1,plugins:[]});
    return Response.json({error:url.includes('report.')?'empty_body':'invalid_request'}, {status:400});
  };
  let publish;
  const el = (tag, text = '') => Object.assign(win.document.createElement(tag), { textContent: text });
  const root = el('section');
  const dispose = connectionPanel(el, win, {get:key => key !== 'githubDirectNodes'}, listener => {
    publish = listener;
    return () => { publish = null; };
  }).render(root);
  publish({state:'temporary',until:Date.now()+60000});
  assert.match(root.textContent,/临时可用至/);
  await root.querySelector('button').onclick();
  assert.match(root.textContent,/5 \/ 5 已连接/);
  assert.match(root.textContent,/公共节点已关/);
  assert.match(root.textContent,/联网校验暂未完成/);
  assert.equal(calls.length,5);
  assert.equal(calls.filter(url=>url.includes('raw.githubusercontent.com')).length,1);
  assert.ok(calls.every(url=>!url.includes('update.3gs.xyz') && !url.includes('toolbox/access')));
  publish({state:'verified'});
  assert.match(root.textContent,/联网校验已通过/);
  assert.doesNotMatch(root.textContent,/临时可用至/);
  dispose();
  assert.equal(publish,null);
});

