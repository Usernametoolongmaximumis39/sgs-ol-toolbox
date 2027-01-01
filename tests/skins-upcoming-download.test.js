import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate as settle } from 'node:timers/promises';
import { JSDOM } from 'jsdom';
import { ResourceScope } from '../src/core/resources.js';
import { createSkinDownload } from '../src/plugins/skins/download.js';
import { previewArtUrl } from '../src/plugins/skins/upcoming-assets.js';
import { addSkinDetailControls } from './fixtures/skin-detail-action.js';

const entry = { skinId: 22901, name: '力撼天地*神典韦' };
const url = 'https://web.sanguosha.com/220/h5_2/res/runtime/pc/general/big/static/22901.png';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
function fixture(t) {
  const { window } = new JSDOM(), scope = new ResourceScope();
  const files = [], blobs = [], released = [], reads = [], messages = [], requests = [];
  const state = { id: 12, granted: false, settings: {} };
  t.after(() => { scope.dispose(); window.close(); });
  const stage = {}, skinBaseVo = {
    skinID: entry.skinId, skinname: '力撼天地',
    SkinBigUrl: form => form === 1 ? previewArtUrl(ctx, entry.skinId, 'art') : '',
  };
  const detail = { parent: stage, showMaxSkinWindow() {}, updateSkinInfo() {}, Close() {}, juexingState: 2,
    skinData: { artOnly: true, upcoming: entry, skinBaseVo }, skinImg: { localToGlobal: () => ({ x: 12, y: 12 }) } };
  const action = addSkinDetailControls(detail);
  detail.closeBtn.constructor.prototype.on = function (_event, _caller, activate) { this.click = activate; };
  const dispatcher = { _events: { OPEN_WINDOW: { caller: { WindowInstanceDict: { getStringKey: () => detail } } } } };
  window.Laya = { stage, Point: class {} };
  window.URL.createObjectURL = blob => 'blob:mock-' + blobs.push(blob);
  window.URL.revokeObjectURL = value => released.push(value);
  window.HTMLAnchorElement.prototype.click = function () { files.push([this.download, this.href]); };
  window.fetch = async (href, init) => {
    reads.push({ href, init });
    return state.response ?? new Response(png, { headers: { 'content-type': 'image/png' } });
  };
  const ctx = {
    window, document: window.document, scope, native: { account: () => state },
    game: { getDispatcher: () => dispatcher }, notify: text => messages.push(text),
    settings: { get: (key, fallback) => state.settings[key] ?? fallback },
    permissions: {
      has: key => key === 'files' && state.granted,
      request: key => new Promise(resolve => requests.push({ key, finish(ok) { state.granted = ok; resolve(ok); } })),
    },
  };
  const refresh = createSkinDownload(ctx), button = action('download');
  return { ctx, state, button, refresh, detail, files, blobs, reads, released, messages, requests };
}

test('未上线原图沿用原生详情下载按钮，按需请求一次文件许可，保存官方 PNG 原字节并回收对象 URL', async t => {
  const { ctx, button, files, blobs, reads, released, requests } = fixture(t);
  ctx.window.Laya.URL = { formatURL: path => 'https://web.sanguosha.com/220/h5_2/' + path + '?v=8' };
  assert.equal(button.label, '下载皮肤原图');
  assert.equal(requests.length, 0);
  button.click();
  assert.equal(button.enabled, false);
  button.click();
  assert.deepEqual(requests.map(r => r.key), ['files']);
  assert.deepEqual(reads, []);
  requests.shift().finish(true);
  await settle();
  assert.equal(button.enabled, true);
  assert.equal(reads.length, 1);
  assert.equal(reads[0].href, url + '?v=8');
  assert.equal(reads[0].init.credentials, 'omit');
  assert.equal(reads[0].init.redirect, 'error');
  assert.deepEqual(files, [['力撼天地_神典韦_22901_1.png', 'blob:mock-1']]);
  assert.deepEqual(Buffer.from(await blobs[0].arrayBuffer()), png);
  assert.equal(ctx.document.querySelector('a'), null);
  assert.deepEqual(released, []);
  ctx.scope.dispose();
  assert.deepEqual(released, ['blob:mock-1']);
});

test('拒绝授权、切号、缺图、离开预览及关闭设置后均不取图', async t => {
  const { button, refresh, state, detail, requests, reads, files } = fixture(t);
  button.click();
  requests.shift().finish(false);
  await settle();
  button.click();
  state.id++;
  requests.shift().finish(true);
  await settle();
  detail.skinData.artMissing = true;
  refresh();
  assert.equal(button.visible, false);
  button.click();
  detail.skinData.artMissing = false;
  refresh();
  assert.equal(button.visible, true);
  for (const key of ['advanced', 'quickDownload']) {
    state.settings = { [key]: false };
    refresh();
    assert.equal(button.visible, false);
    button.click();
  }
  state.settings = {};
  refresh();
  detail.Close();
  assert.equal(button.visible, false);
  button.click();
  assert.deepEqual(reads, []);
  assert.deepEqual(files, []);
});

test('原画缺失或伪装为图片的错误页均不下载，不使用缩略图、默认原皮或外站资源替代', async t => {
  const { ctx, button, state, detail, messages, reads, files } = fixture(t);
  ctx.window.Laya.URL = { formatURL: () => 'https://example.org/skinWin/22901p.png' };
  state.granted = true;
  state.response = new Response('', { status: 404 });
  button.click();
  await settle();
  assert.match(messages[0], /暂无原画/);
  state.response = new Response('<html>missing</html>', { headers: { 'content-type': 'image/png' } });
  button.click();
  await settle();
  assert.match(messages[1], /PNG/);
  detail.skinData.skinBaseVo.SkinBigUrl = () => 'https://example.org/skinWin/22901p.png';
  button.click();
  await settle();
  assert.match(messages[2], /地址无效/);
  assert.deepEqual(reads.map(r => r.href), [url, url]);
  assert.deepEqual(files, []);
});

test('下载期间撤权或切换卡片、关闭窗口、停用插件后不保存、不发过期通知', async t => {
  for (const cancel of [f => { f.state.granted = false; }, f => { f.detail.skinData.upcoming = { ...entry }; },
    f => { f.detail.skinData.artMissing = true; }, f => f.detail.Close(), f => f.ctx.scope.dispose()]) {
    const f = fixture(t);
    f.state.granted = true;
    f.button.click();
    assert.equal(f.reads.length, 1);
    cancel(f);
    await settle();
    assert.deepEqual(f.files, []);
    assert.deepEqual(f.messages, []);
  }
});
