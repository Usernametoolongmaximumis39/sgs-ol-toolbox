import assert from 'node:assert/strict';
import test from 'node:test';
import { EventEmitter } from 'node:events';
import { resolve } from 'node:path';
import { Script } from 'node:vm';
import { buildTaoyuanHelper } from '../tools/build-microclient.mjs';
import { register, communityPage, internalURL, storage, supportLegacyRouter } from '../microclient/taoyuan-host.cjs';

const community = 'https://xh.sanguosha.cn/pc/ol#taoyuan';
const game = 'https://web.sanguosha.com/220/h5_2/index.php';

test('助手只挂在内置的桃园和创作页，登录回调留在微端且不运行助手', () => {
  for (const url of [community, 'https://xh.sanguosha.cn/creation/post?from=pc', 'https://xh.sanguosha.cn/pc/ol/article/1']) {
    assert.ok(internalURL(url) && communityPage(url));
  }
  for (const url of ['https://passport.sanguosha.com/login', 'https://open.weixin.qq.com/connect', 'https://xh.sanguosha.cn/pc']) {
    assert.ok(internalURL(url));
    assert.ok(!communityPage(url));
  }
  for (const url of ['http://xh.sanguosha.cn/pc/ol', 'https://xh.sanguosha.cn.invalid/', 'https://u@xh.sanguosha.cn/pc/ol',
    'https://xh.sanguosha.cn:1920/pc/ol', 'file:///tmp/index.html', 'javascript:alert(1)', 'about:blank', game]) {
    assert.ok(!internalURL(url) && !communityPage(url));
  }
});

test('游戏助手只获得当前授权版本引用，暂停保留凭据，换号后拒绝旧写入、跨站草稿与授权', () => {
  const key = 'ty.access.v1';
  const data = new Map();
  const store = { get: key => structuredClone(data.get(key)), set: (key, value) => data.set(key, structuredClone(value)) };
  const first = { id: '101', revision: '1', session: 'fixture-one' };
  assert.throws(() => storage(store, true, 'set', key, first));
  storage(store, false, 'set', key, first);
  const view = storage(store, true, 'get', key);
  assert.ok(view.session && view.session !== first.session);
  const update = { ...view, revision: '2', paused: true };
  storage(store, true, 'set', key, update);
  assert.deepEqual(store.get(key), { ...first, revision: '2', paused: true });
  assert.throws(() => storage(store, true, 'set', key, view));
  assert.throws(() => storage(store, true, 'delete', key));
  assert.throws(() => storage(store, true, 'get', 'taoyuan.creation.draft.v1'));
  storage(store, false, 'set', key, { id: '102', revision: '3', session: 'fixture-two' });
  assert.throws(() => storage(store, true, 'set', key, update));
  assert.equal(storage(store, false, 'get', key).session, 'fixture-two');
});

test('内置助手随底层加载，只把专用预载发给已登记的顶层页面，换页后旧引用不可用', async () => {
  const helper = await buildTaoyuanHelper(resolve(import.meta.dirname, '..'));
  assert.match(helper.version, /^\d+\.\d+\.\d+$/);
  assert.doesNotMatch(helper.helper, /127\.0\.0\.1:17321|GM_registerMenuCommand/);
  const ipcMain = Object.assign(new EventEmitter(), { handle(name, fn) { this.on(name, fn); } });
  const guest = { isDestroyed: () => false, getURL: () => game };
  const app = new EventEmitter();
  const api = register({ ...helper, app, ipcMain, topFrameURL: e => e.url,
    isGame: (p, url) => p === guest && url === game });
  assert.equal(api.preload(guest, community), '');
  assert.equal(api.preload({}, game), '');
  assert.equal(api.preload(guest, 'http://web.sanguosha.com/220/h5_2/index.php'), '');
  const source = api.preload(guest, game);
  new Script(source);
  assert.match(source, /executeJavaScriptInIsolatedWorld/);
  const ticket = source.match(/"([a-f0-9]{48})",true,/)[1];
  assert.equal(api.preload(guest, game), '');
  const open = ipcMain.listeners('sgs-toolbox:taoyuan-open:v1')[0];
  assert.equal(open({ sender: guest, url: '' }, ticket), false);
  assert.equal(open({ sender: guest, url: game }, 'wrong'), false);
  api.forget(guest);
  assert.equal(open({ sender: guest, url: game }, ticket), false);
  assert.ok(!api.preload(guest, game).includes(ticket));
});

test('旧内核路由兼容只处理指定脚本，摘要不符或断网时保留原请求', async () => {
  let handler, router, reads = 0;
  const profile = { webRequest: { onBeforeRequest({ urls }, cb) { [router] = urls; handler = cb; } } };
  supportLegacyRouter(profile, async url => {
    assert.equal(url, router);
    if (++reads === 2) throw Error('offline');
    return Buffer.from('static{this.contextType=d.AppRouterContext}');
  });
  const send = patch => new Promise(resolve => handler({ url: router, method: 'GET', resourceType: 'script', ...patch }, resolve));
  for (const patch of [{ method: 'POST' }, { url: router + '?a=1' }, { resourceType: 'mainFrame' }]) {
    assert.deepEqual(await send(patch), {});
  }
  assert.equal(reads, 0);
  assert.deepEqual(await send(), {});
  assert.deepEqual(await send(), {});
  assert.equal(reads, 2);
});
