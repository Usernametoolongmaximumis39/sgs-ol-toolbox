import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { EventEmitter } from 'node:events';
import { pathToFileURL } from 'node:url';
import { createStore } from '../microclient/accounts-store.cjs';
import { register } from '../microclient/accounts-host.cjs';
import { ipc } from '../microclient/account-pages.cjs';

// The real CurrentUser round trip runs in microclient-accounts-check --passwords-only.
// This fake codec also lets tests simulate a different user and a failing worker.
async function codec(channel, op, input) {
  if (op === 'Protect') return Buffer.from(channel + ':' + input.toString('base64'));
  assert.equal(op, 'Unprotect');
  assert.ok(input.toString().startsWith(channel + ':'));
  return Buffer.from(input.toString().slice(2), 'base64');
}
function setup(t, transform = codec) {
  const dir = mkdtempSync(join(tmpdir(), 'sgs-microclient-accounts-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return { dir, store: createStore(() => dir, transform),
    file: id => join(dir, 'sgs-toolbox-accounts-' + id + '.dpapi') };
}

test('manual credentials stay in the selected channel and subsequent successful logins retain names and IDs', async t => {
  const { dir, file, store } = setup(t);
  const first = await store.add(1, { username: ' Shared ', password: '  space  ', name: '  官服  ' });
  const second = await store.add(3, { username: 'shared', password: 'partner', name: '渠道' });
  assert.notEqual(first.id, second.id);
  assert.equal((await store.get(1, first.id)).password, '  space  ');
  assert.equal(await store.get(3, first.id), undefined);
  const snapshot = readFileSync(file(1));
  await assert.rejects(store.add(1, { username: 'SHARED', password: 'duplicate' }), /已保存/);
  assert.equal((await store.save(1, { username: 'shared', password: '  space  ' })).changed, false);
  assert.equal((await store.edit(1, first.id, '官服')).changed, false);
  assert.deepEqual(readFileSync(file(1)), snapshot);
  assert.equal((await store.edit(1, first.id, '新备注', 'update')).id, first.id);
  assert.equal((await store.rename(1, first.id, '保留')).changed, true);
  assert.equal((await store.get(1, first.id)).password, 'update');
  const result = await store.save(1, { username: 'shared', password: 'native', name: 'must not replace' });
  assert.deepEqual(result, { id: first.id, changed: true, updated: true });
  const reopened = createStore(() => dir, codec);
  assert.deepEqual(await reopened.list(1), [{ id: first.id, username: 'shared', name: '保留' }]);
  assert.equal((await reopened.get(1, first.id)).password, 'native');
  await reopened.remove(1, first.id);
  assert.deepEqual(await reopened.list(1), []);
  await assert.rejects(reopened.edit(1, first.id, '不存在'), /删除/);
  assert.deepEqual(await reopened.list(3), [{ id: second.id, username: 'shared', name: '渠道' }]);
  assert.equal((await reopened.get(3, second.id)).password, 'partner');
});

test('credential validation rejects invalid manual imports and preserves an existing entry on invalid edit', async t => {
  const { dir, store } = setup(t);
  for (const channel of [2, 7, 8, '1', 'vivo', null]) {
    assert.throws(() => store.add(channel, { username:'test', password:'test' }), /渠道/);
  }
  for (const invalid of [{ username: ' ' }, { username: 'x\ny' }, { username: 'x'.repeat(129) },
    { password: '' }, { password: 'x'.repeat(257) }, { password: { value: 'x' } },
    { name: '💡'.repeat(33) }, { name: '控制\u202e' }]) {
    await assert.rejects(store.add(1, { username: 'test', password: 'pass', ...invalid }), /账号|密码|备注/);
  }
  assert.deepEqual(readdirSync(dir), []);
  const name = '💡'.repeat(32);
  const { id } = await store.add(1, { username: 'x'.repeat(128), password: 'a'.repeat(256), name });
  for (const invalid of ['', null, 'x'.repeat(257)]) await assert.rejects(store.edit(1, id, '', invalid), /密码/);
  assert.equal((await store.get(1, id)).password, 'a'.repeat(256));
  assert.equal((await store.get(1, id)).name, name);
});

test('unreadable, truncated, invalid or wrong-channel files are never replaced and cannot expose parsing details', async t => {
  const { file, store } = setup(t);
  const validElsewhere = await codec(3, 'Protect', Buffer.from(JSON.stringify({ version: 1, entries: [] })));
  const malformed = await codec(1, 'Protect', Buffer.from('{"raw":"do-not-leak"'));
  const invalid = await codec(1, 'Protect', Buffer.from(JSON.stringify({version: 1, entries: [{id: 'too-short'}]})));
  for (const damaged of [Buffer.alloc(0), validElsewhere, malformed, invalid, Buffer.alloc(1024 * 1024 + 1)]) {
    writeFileSync(file(1), damaged);
    await assert.rejects(store.list(1), /无法读取本机密码/);
    await assert.rejects(store.save(1, { username: 'test', password: 'not-in-error' }), error =>
      /原文件已保留/.test(error.message) && !/not-in-error|do-not-leak/.test(error.message));
    assert.deepEqual(readFileSync(file(1)), damaged);
  }
  writeFileSync(file(1), await codec(1, 'Protect', Buffer.from('{"version":1,"entries":[]}')));
  assert.deepEqual(await store.list(1), []);
});

test('temporary encryption and size failures leave cache and file untouched, then a retry succeeds', async t => {
  let failure, last;
  const { file, store, dir } = setup(t, async (channel, op, input) => {
    last = input;
    if (failure === 'crypt') throw Error('private-worker-text');
    if (failure === 'size') return Buffer.alloc(1024 * 1024 + 1);
    return codec(channel, op, input);
  });
  const { id } = await store.add(1, { username: 'test', password: 'original' });
  const saved = readFileSync(file(1));
  for (failure of ['crypt', 'size']) {
    await assert.rejects(store.edit(1, id, '修改', 'change'), e => /未覆盖/.test(e.message) && !e.message.includes('private-worker-text'));
    assert.ok(last.every(v => v === 0));
    assert.deepEqual(saved, readFileSync(file(1)));
    assert.equal((await store.get(1, id)).password, 'original');
    assert.equal(readdirSync(dir).length, 1);
  }
  failure = null;
  await store.edit(1, id, '重试', 'retried');
  assert.equal((await store.get(1, id)).password, 'retried');
});

test('same-channel updates serialize and quit waits for all queued writes, independent of other channels', async t => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const { store, dir } = setup(t, async (channel, op, input) => {
    if (channel === 1) await gate;
    return codec(channel, op, input);
  });
  assert.equal(store.pendingWrites(), null);
  const first = store.add(1, { username: 'one', password: 'original', name: '保留备注' });
  const duplicate = assert.rejects(store.add(1, { username: 'ONE', password: 'another' }), /已保存/);
  const update = store.save(1, { username: 'one', password: 'latest' });
  const second = store.save(1, { username: 'two', password: 'separate' });
  let finished = false;
  const writes = store.pendingWrites().then(() => { finished = true; });
  await store.add(3, { username: 'one', password: 'independent' });
  assert.equal(finished, false);
  release();
  await writes;
  assert.equal(store.pendingWrites(), null);
  await duplicate;
  assert.equal((await first).id, (await update).id);
  const persisted = createStore(() => dir, codec);
  assert.equal((await persisted.get(1, (await second).id)).password, 'separate');
  assert.equal((await persisted.get(1, (await first).id)).password, 'latest');
  assert.equal((await persisted.get(1, (await first).id)).name, '保留备注');
  assert.equal((await persisted.list(1)).length, 2);
  assert.equal((await persisted.list(3)).length, 1);
});

test('only a committed live login frame on the correct channel receives save permission, including after toggling', async t => {
  const {dir} = setup(t);
  const shellFile = join(dir, 'index_wd.html');
  const app = Object.assign(new EventEmitter(), { getPath: () => dir });
  const ipcMain = Object.assign(new EventEmitter(), { handle() {} });
  const partition = {};
  const host = register({ app, ipcMain, session: { fromPartition: () => partition }, shellFile,
    channelState: () => ({ channels: [{id:1, name:'官服'}, {id:3, name:'4399'}], running:1 }), isGameURL: () => false });
  const shell = Object.assign(new EventEmitter(), { getType: () => 'window', getURL: () => pathToFileURL(shellFile).href,
    isDestroyed: () => false, executeJavaScript: async () => {} });
  app.emit('web-contents-created', {}, shell);
  shell.emit('did-frame-navigate', {}, shell.getURL(), 200, '', true, 31, 41);
  shell.emit('did-finish-load');
  const source = { sender: shell, frameId:41, processId:31 };
  const call = request => host.handle(source, request);
  await call({ action: 'tabs:create', channelId: 1 });
  const url = 'https://web.sanguosha.com/login/air/client/h5/index';
  const partner = 'https://my.4399.com/yxsgs/wd-home';
  let location = url;
  const sent = [];
  const guest = Object.assign(new EventEmitter(), {
    session:partition, getURL: () => location, getProcessId: () => 10, isDestroyed: () => false,
    isAudioMuted: () => false, setAudioMuted() {}, isLoadingMainFrame: () => false, send: (...message) => sent.push(message)
  });
  shell.emit('did-attach-webview', {}, guest);
  const request = (name, override) => {
    const event = { sender: guest, frameId:20, processId:10, ...override };
    ipcMain.emit(name, event, { username: 'invalid-sender', password:'private' });
    return event.returnValue;
  };
  const denied = override => {
    assert.equal(request(ipc.ready, override), false);
    assert.equal(request(ipc.save, override), false);
  };
  const commit = () => guest.emit('did-frame-navigate', {}, location, 200, '', true, 10, 20);
  denied();
  commit();
  denied({ frameId:21 });
  denied({ processId:11 });
  denied({ senderFrame:{ url, parent:{} } });
  denied({ senderFrame:{ url:partner, parent:null } });
  denied({ senderFrame:{ url, parent:null, routingId:20, processId:11 } });
  assert.equal(request(ipc.save), false, 'the guest has not announced readiness');
  assert.equal(request(ipc.ready), true);
  await assert.rejects(host.handle({ sender: guest, frameId:20, processId:10 }, { action:'accounts:list' }), /外壳/);
  await assert.rejects(host.handle({ ...source, frameId:42 }, { action:'accounts:auto-save', channelId:1, enabled:false }), /外壳/);
  await assert.rejects(call({action:'accounts:auto-save', channelId:1, enabled:'true'}), /设置无效/);
  assert.equal(await call({ action:'accounts:auto-save', channelId:1, enabled:false }), false);
  assert.deepEqual(sent.pop(), [ipc.autoSave, false]);
  denied();
  assert.equal(await call({ action:'accounts:auto-save', channelId:1, enabled:true }), true);
  assert.deepEqual(sent.pop(), [ipc.autoSave, true]);
  assert.equal(request(ipc.ready), true);
  guest.emit('did-start-navigation', {}, partner, false, true, 10, 20);
  denied();
  for (location of [partner, url + '?olCId=1', 'https://example.com/']) {
    commit();
    denied();
  }
  location = url;
  commit();
  assert.equal(request(ipc.ready), true);
  await call({ action:'tabs:close', tabId:'primary' });
  denied();
  assert.deepEqual(readdirSync(dir), ['sgs-toolbox-game-tabs.json']);
});
