import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import { buildSync } from 'esbuild';
import { JSDOM } from 'jsdom';

const host = readFileSync('microclient/host.cjs', 'utf8');
const accountsHost = readFileSync('microclient/accounts-host.cjs', 'utf8');
function desktop(accounts, overrides = {}) {
  const source = host.slice(host.indexOf('const pendingTickets ='),
    host.indexOf("ipcMain.handle('sgs-toolbox:channel-shell:v1'"));
  return runInNewContext(source + '\nhandleDesktopTools', { accounts, pluginClients: new Set(), path, crypto, app:{getPath:()=>'.'},
    fs:{readFileSync:()=>'[]'}, saveLocalJSON(){}, ...overrides });
}
test('start page feedback transport is pinned to version, submission and status APIs',async()=>{
  for(const isBeta of [false,true]){
    const calls=[];
    const handle=desktop({toolsVisible:()=>true,toolsMain:()=>true,toolsGuest:()=>({}),toolsOpenTabs:()=>[]},{isBeta,Buffer,
      startDownload(url,limit,timeout,label,options){
        calls.push({url,options});return {promise:Promise.resolve(Buffer.from('{"ok":true}'))};
      }});
    const action='desktop:feedback-center';
    await handle(null,{action,operation:'versions'});
    assert.equal(calls[0].url,'https://redeem.3gs.xyz/feedback/web'+(isBeta?'?beta':''));
    assert.equal(calls[0].options.body,undefined);
    await handle(null,{action,operation:'submit',data:{category:'question',receipt:'a'.repeat(64)}});
    assert.equal(calls[1].url,'https://redeem.3gs.xyz/feedback/web');
    assert.equal(calls[1].options.headers.Origin,'https://tools.3gs.xyz');
    assert.equal(JSON.parse(calls[1].options.body).category,'question');
    await handle(null,{action,operation:'status',data:{receipt:'a'.repeat(64)}});
    assert.equal(calls[2].url,'https://redeem.3gs.xyz/feedback/web/status');
    assert.equal((await handle(null,{action,operation:'status',data:{receipt:'a'.repeat(1024)}})).status,413);
    await assert.rejects(handle(null,{action,operation:'https://example.com'}),/操作无效/);
    await assert.rejects(handle(null,{action:'desktop:feedback-page',hash:'abc'}),/未知/);
    await assert.rejects(handle(null,{action:'desktop:feedback',path:'/web'}),/请求无效/);
    await handle(null,{action:'desktop:feedback',path:'/bind',data:{ticket:'A'.repeat(24)}});
    assert.equal(calls[3].url,'https://redeem.3gs.xyz/feedback/bind');
    assert.equal(calls[3].options.headers.Origin,'https://web.sanguosha.com');
  }
});

const plugins = { action: 'desktop:plugins', operation: 'snapshot', poll: true };
const guest = { action: 'desktop:guest', operation: 'snapshot', poll: true };

test('desktop snapshot skips script reads, but operations still validate the latest installed core', async () => {
  let reads = 0;
  const versions = [];
  const handle = desktop(null, {
    loadUpdate: () => ({ current: { source: '1.0.' + ++reads } }),
    scriptIdentity: version => ({ version }),
    sharedPlugins: { desktop(request, version) { versions.push(version); return { state: {} }; } },
  });
  for (let i = 0; i < 5; i++) await handle(null, plugins);
  assert.equal(reads, 0);
  for (const operation of ['install', 'enable', 'rollback', 'restoreBuiltin']) {
    await handle(null, { ...plugins, operation });
  }
  assert.deepEqual(versions.slice(5), ['1.0.1', '1.0.2', '1.0.3', '1.0.4']);
});

test('only visible page and floating shells poll, with their own open tabs and a fresh post-await check', async () => {
  const owners = { a: { id: 'a' }, b: { id: 'b' }, c: { id: 'c', floating: true } };
  let visible = 'a', stores = 0, executions = 0, onExecute;
  const tabs = [{ id: 'a', open: true }, { id: 'b', open: true }, { id: 'c', open: true },
    { id: 'd', open: false, accountId: 'saved' }];
  const globals = {
    tabWindows: { page: shell => owners[shell], visible: () => visible, isFloating: id => owners[id]?.floating },
    tabs: () => ({ current: () => ({ tabs }) }),
    shells: new Set(['root', 'a', 'b', 'c']),
    visibleTab: shell => owners[shell]?.floating ? shell : visible,
    isGameURL: () => true,
    state: { guests: new Map(tabs.map(({ id }) => [id, { contents: {
      getURL: () => 'https://web.sanguosha.com/', isDestroyed: () => false,
      async executeJavaScript() { executions++; onExecute?.(); return { result: { session: id } }; },
    } }])) },
    handle() {},
  };
  const accounts = runInNewContext('(function(){' +
    accountsHost.slice(accountsHost.indexOf('function canManage('), accountsHost.indexOf('async function moveWindow(')) +
    accountsHost.slice(accountsHost.indexOf('function toolsVisible('), accountsHost.lastIndexOf('module.exports')) + ')()', globals);
  const handle = desktop(accounts, { sharedPlugins: { desktop() { stores++; return { state: {} }; } } });
  for (const shell of globals.shells) {
    const snapshot = await handle(shell, guest);
    const market = await handle(shell, plugins);
    if (shell === 'root' || shell === 'b') {
      assert.ok(snapshot.parked && market.parked);
    } else {
      assert.equal(snapshot.state.session, shell);
      assert.deepEqual([...snapshot.openTabIds], [shell]);
    }
  }
  assert.equal(executions, 2);
  assert.equal(stores, 2);
  assert.equal((await handle('c', { ...guest, tabId: 'a' })).state, null);
  assert.equal((await handle('a', { ...guest, tabId: 'c' })).state, null);
  await assert.rejects(handle('b', { ...guest, operation: 'mail-read', tabId: 'a' }), /请求无效/);
  onExecute = () => { visible = 'b'; };
  assert.equal((await handle('a', guest)).parked, true);
  owners.c.floating = false;
  assert.equal((await handle('c', guest)).parked, true);
  assert.equal((await handle('b', guest)).state.session, 'b');
  globals.tabWindows = null;
  assert.deepEqual([...accounts.toolsOpenTabs('root')], ['a', 'b', 'c']);
  onExecute = () => { visible = 'a'; tabs[1].open = false; };
  const stale = await handle('root', guest);
  assert.equal(stale.state, null);
  assert.deepEqual([...stale.openTabIds], ['a', 'c']);
});

test('desktop keeps ticket notices across switches and parked or stale results, releases closed views even when hidden', async t => {
  const { outputFiles } = buildSync({ entryPoints: ['microclient/tools-shell.js'], bundle: true,
    write: false, format: 'iife', target: 'chrome85' });
  const { window } = new JSDOM('<body><div id="sgs-window-core"></div></body>',
    { runScripts: 'outside-only', url: 'http://localhost' });
  t.after(() => window.close());
  // The stock Windows 1.1.6 shell runs Chromium 85 before the game core loads.
  delete window.Object.hasOwn;
  Object.assign(window, { TextDecoder, TextEncoder, Response });
  let sequence = 0;
  const snapshot = (tabId, openTabIds, session = tabId) => ({
    tabId, openTabIds, state: tabId && { session, version: '0.7.77-lite', sequence: ++sequence,
      account: {}, plugins: [], issues: [], bundledIssues: [], builtins: [] },
  });
  let result = snapshot('a', ['a']);
  window.__SGS_TOOLBOX_CHANNEL__ = async request => {
    if (request.action === 'desktop:plugins') return { parked: true };
    if (request.action === 'desktop:guest' && request.operation === 'snapshot' && request.poll) return result;
    throw Error(request.action);
  };
  const step = () => new Promise(resolve => setImmediate(resolve));
  const refresh = next => {
    result = next;
    window.dispatchEvent(new window.CustomEvent('sgs-toolbox-accounts-state'));
    return step();
  };
  window.eval(outputFiles[0].text);
  await step();
  const root = window.document.getElementById('sgs-toolbox-desktop-tools').shadowRoot;
  const toggle = root.querySelector('[data-open=feedback]');
  const form = () => root.querySelector('.content .feedback-ticket');
  toggle.click(); await step();
  const first = form();
  assert.equal(first.querySelector('textarea,input'),null);
  await refresh({...snapshot('a',['a']),ticketNotice:'added'});
  await refresh(snapshot('b', ['a', 'b']));
  const second = form();
  assert.notEqual(second, first);
  await refresh({...snapshot('b',['a','b']),ticketNotice:'retry'});
  await refresh({ parked: true });
  assert.equal(form(), second);
  let resolveStale;
  await refresh(new Promise(resolve => { resolveStale = resolve; }));
  await refresh(snapshot('a', ['a', 'b']));
  resolveStale(snapshot(null, [])); await step();
  assert.equal(form(), first);
  assert.match(form().textContent, /已自动绑定/);
  await refresh(snapshot('b', ['a', 'b']));
  assert.match(form().textContent, /自动重试/);
  const switched = snapshot('b',['a','b']);
  switched.state.account.id = '10';
  await refresh(switched);
  assert.doesNotMatch(form().textContent, /自动重试/);
  toggle.click();
  await refresh(snapshot('a', ['a']));
  assert.equal(second.isConnected, false);
  toggle.click(); await step();
  await refresh(snapshot('b', ['a', 'b']));
  assert.notEqual(form(), second);
  assert.doesNotMatch(form().textContent, /自动重试/);
  await refresh(snapshot('a', ['a'], 'changed'));
  assert.notEqual(form(), first);
  await refresh(snapshot(null, []));
  assert.equal(form(), null);
});

test('automatic tickets follow the submitting account, survive restart, retry and isolate beta mail', async () => {
  for (const isBeta of [false,true]) {
    let now = 100, userId = '', state = 'pending', saved = '[]', fail = true, switched = false;
    const receipt = '4'.repeat(64), ticket = 'A'.repeat(24), token = 'e'.repeat(64);
    const bindings=[], keys=[], errors=[];
    const contents = {
      getURL:()=> 'https://web.sanguosha.com/',
      async executeJavaScript(command) {
        const handler = ({operation,args}) => {
          if (operation === 'snapshot') return {session:'f'.repeat(32), account:{id:userId}};
          if (switched || args[2] !== userId) throw Error('账号已切换');
          keys.push(args[0]);
          if (operation === 'mail-read') return token;
        };
        return runInNewContext(command,{location:{href:contents.getURL()},window:{__SGS_TOOLBOX_MICRO_TOOLS__:handler}});
      },
    };
    const restart = () => desktop({
      toolsMain:shell=>shell==='main', toolsVisible:()=>true, toolsOpenTabs:()=>['a'],toolsGuest:()=>({id:'a',contents})
    },{
      isBeta, Buffer, Date:{now:()=>now}, fs:{readFileSync:()=>saved},
      saveLocalJSON(file,rows){ saved=JSON.stringify(rows); },
      startDownload(url,limit,timeout,label,options){
        let result = {state:'pending'};
        if (url.endsWith('/status')) {
          result=state==='approved'?{state,ticket}:{state};
          if (JSON.parse(options.body).receipt!==receipt) errors.push('wrong receipt');
        }
        if (url.endsWith('/bind')) {
          bindings.push(JSON.parse(options.body));
          if (fail) return {promise:Promise.reject(Object.assign(Error(),{statusCode:503}))};
          result={ok:true};
        }
        return {promise:Promise.resolve(Buffer.from(JSON.stringify(result)))};
      },
    });
    let handle=restart();
    const submit = () => handle('main',{action:'desktop:feedback-center',operation:'submit',data:{receipt,message:'private'}});
    const tick = async (shell='main') => {
      now+=65000;
      const result=await handle(shell,guest);
      await new Promise(resolve=>setImmediate(resolve));
      return result.ticketNotice;
    };
    await submit();
    assert.equal(JSON.parse(saved)[0].owner,'');
    userId='66';
    await tick('floating');
    assert.equal(JSON.parse(saved)[0].owner,'');
    userId='42';
    await tick();
    assert.equal(JSON.parse(saved)[0].owner,'42');
    assert.ok(!saved.includes('private'));
    state='approved';
    handle=restart();
    userId='77';
    await tick();
    assert.equal(bindings.length,0);
    userId='42';
    switched=true;
    await tick();
    assert.equal(bindings.length,0);
    switched=false;
    assert.equal(await tick(),'retry');
    assert.equal(bindings.length,1);
    assert.ok(!saved.includes(token));
    fail=false;
    assert.equal(await tick(),'retry');
    assert.equal(await tick(),'added');
    assert.equal(saved,'[]');
    assert.deepEqual(bindings,[{ticket,userId,replyToken:token},{ticket,userId,replyToken:token}]);
    assert.deepEqual([...new Set(keys)],[(isBeta?'web-token:':'token:')+userId]);
    await submit();
    assert.equal(JSON.parse(saved)[0].owner,'42');
    userId='77';
    await tick();
    assert.equal(bindings.length,2);
    state='vague';
    userId='42';
    await tick();
    assert.equal(saved,'[]');
    assert.equal(bindings.length,2);
    assert.deepEqual(errors,[]);
  }
});
