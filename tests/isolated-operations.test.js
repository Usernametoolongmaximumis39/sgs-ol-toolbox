import test from 'node:test';
import assert from 'node:assert/strict';
import { createOperations } from '../src/core/isolation/operations.js';
import { PluginScope } from '../src/core/plugin-scope.js';
import { ThemeRegistry } from '../src/core/themes.js';

function fixture(t) {
  const scope = new PluginScope({ refused: assert.fail, failed: assert.fail });
  t.after(() => scope.dispose());
  const manifest = { id: 'demo.isolated', name: '工具箱核心',
    permissions: ['game', 'account', 'appearance', 'notify', 'clipboard', 'files'] };
  const notices = [], dismissed = [], writes = [], blobs = [], clicks = [], revoked = [];
  const state = { current: true, scene: null, inGame: false, self: null, login: {} };
  const game = {
    getClass: name => name === 'LoginManager' ? state.login : null,
    getSelf: () => state.self, getLoginAccount: () => state.fallback,
    getScene: () => state.scene, isInGame: () => state.inGame,
    getSnapshot: () => assert.fail('不得读取完整牌局快照'),
  };
  const context = {
    game, themes: new ThemeRegistry({ get: (_, fallback) => fallback }),
    notify(message) { notices.push(message); return () => dismissed.push(message); },
    window: {
      navigator: { clipboard: {
        readText: () => assert.fail('不得读取剪贴板'),
        writeText: async value => { writes.push(value); return { private: true }; },
      } },
      Blob, URL: {
        createObjectURL(blob) { blobs.push(blob); return 'blob:test-' + blobs.length; },
        revokeObjectURL(url) { revoked.push(url); },
      },
    },
    document: { createElement(tag) {
      assert.equal(tag, 'a');
      return { click() { clicks.push([this.download, this.href]); } };
    } },
  };
  const run = createOperations({ context, manifest, scope, current: () => state.current });
  return { run, manifest, scope, state, game, context, notices, dismissed, writes, blobs, clicks, revoked };
}

test('游戏场景仅返回固定枚举和对局标志，不回传原生名称、牌或玩家对象', async t => {
  const { run, state } = fixture(t);
  for (const [name, scene] of [['LoginScene', 'login'], ['sgs.HallScene', 'hall'],
    ['TableScene', 'room'], ['RoomScene', 'room'], ['PrivateHallScene', 'unknown'],
    ['秘密', 'unknown'], [null, 'unknown'], [{ toString: () => 'HallScene' }, 'unknown']]) {
    state.scene = name && { SceneName: name, handCards: [12], token: 'private' };
    assert.deepEqual(await run('game', []), { scene, inGame: false });
  }
  state.inGame = true;
  assert.deepEqual(await run('game', []), { scene: 'game', inGame: true });
  state.inGame = { private: true };
  assert.equal(await run('game', []), false);
});

test('仅投影本人的公开 ID、昵称，延用登录、重连、离线和退出校验', async t => {
  const { run, state } = fixture(t);
  const empty = { id: '', nickname: '' };
  assert.deepEqual(await run('account', []), empty);
  state.self = { ClientId: 42, NickName: '三国', Uuid: 'opaque', SessionKey: 'private' };
  assert.deepEqual(await run('account', []), { id: '42', nickname: '三国' });
  state.login = { IsOnLine: true };
  state.fallback = { id: '99', nickname: '重连', get password() { throw Error('不得读取凭据'); } };
  state.self = { clientId: '42' };
  assert.deepEqual(await run('account', []), { id: '42', nickname: '' });
  state.self = null;
  assert.deepEqual(await run('account', []), { id: '99', nickname: '重连' });
  state.self = { ClientId: '99', Nickname: '同一账号' };
  state.login.IsOnLine = false;
  assert.deepEqual(await run('account', []), empty);
  state.login = { IsOnLine: true, IsAccountLoggingOut: true };
  assert.deepEqual(await run('account', []), empty);
});

test('原生资料的异常对象不被转成字符串，主题不泄露标识、样式令牌和其他主题', async t => {
  const { run, context, state } = fixture(t);
  let coerced = 0;
  const hidden = { toString() { coerced++; return '123'; }, token: 'private' };
  state.self = { ClientId: hidden, nickname: '本人' };
  assert.deepEqual(await run('account', []), { id: '', nickname: '' });
  for (const nickname of [hidden, 'a\u202eb', 'a'.repeat(65)]) {
    state.self = { ClientId: 7, nickname };
    assert.deepEqual(await run('account', []), { id: '7', nickname: '' });
  }
  assert.deepEqual(await run('appearance', []), { name: '玄金', scheme: 'dark' });
  context.themes.override('demo', { scheme: 'light', accent: '#123456' });
  assert.deepEqual(await run('appearance', []), { name: '玄金', scheme: 'light' });
  context.themes = { current: { id: 'hidden', tokens: { scheme: hidden } },
    list: () => [{ id: 'other', name: '其他' }, { id: 'hidden', name: hidden }] };
  assert.deepEqual(await run('appearance', []), { name: '', scheme: '' });
  assert.equal(coerced, 0);
});

test('提醒固定标注真实插件 ID，隐藏消除句柄，停用后清理', async t => {
  const { run, notices, dismissed, scope } = fixture(t);
  assert.equal(await run('notify', ['  <b>正文</b>  ']), true);
  assert.deepEqual(notices, ['【隔离插件 · demo.isolated】<b>正文</b>']);
  assert.equal(await run('notify', ['测'.repeat(160)]), true);
  assert.deepEqual(dismissed, [notices[0]]);
  scope.dispose();
  assert.deepEqual(dismissed, notices);
});

test('剪贴板只写纯文字，文件为 UTF-8 文本，下载链接在延时和卸载路径均释放', async t => {
  const { run, scope, writes, clicks, blobs, revoked } = fixture(t);
  const value = '内容🥢\r\n\t<b>原文</b>\n';
  assert.equal(await run('clipboard', [value]), true);
  assert.equal(await run('clipboard', ['x'.repeat(4096)]), true);
  assert.deepEqual(writes, [value, 'x'.repeat(4096)]);
  let release;
  scope.timeout = callback => { release = callback; return 1; };
  assert.equal(await run('files', ['测试-1 号.txt', value]), true);
  assert.deepEqual(clicks, [['测试-1 号.txt', 'blob:test-1']]);
  assert.equal(blobs[0].type, 'text/plain;charset=utf-8');
  assert.equal(await blobs[0].text(), value);
  assert.deepEqual(revoked, []);
  release();
  assert.deepEqual(revoked, ['blob:test-1']);
  assert.equal(await run('files', ['a'.repeat(60) + '.txt', 'x'.repeat(16384)]), true);
  scope.dispose();
  assert.deepEqual(revoked, ['blob:test-1', 'blob:test-2']);
});

test('拒绝未知操作、参数个数或类型不符、控制字符、危险名称及超限文本', async t => {
  const { run, manifest, notices, writes, blobs } = fixture(t);
  for (const name of ['constructor', 'toString', '__proto__', 'network', ...manifest.permissions]) {
    assert.equal(await run(name, {}), false);
    assert.equal(await run(name, [null]), false);
    assert.equal(await run(name, ['x.txt', 'y', 'z']), false);
  }
  const bad = [23, { text: 'x' }, ['x'], '\u0000', '\u0007', '\u0085', '\u202e', '\u2066', '\ud800', 'a\rb'];
  for (const value of bad) {
    assert.equal(await run('notify', [value]), false);
    assert.equal(await run('clipboard', [value]), false);
    assert.equal(await run('files', ['safe.txt', value]), false);
  }
  for (const name of ['../x.txt', 'a\\b.txt', ' a.txt', 'x .txt', 'a.exe.txt', 'a.txt.exe', 'a.html',
    '.txt', 'x:y.txt', 'x\n.txt', 'a\u202e.txt', 'con.txt', 'NUl.txt', 'Aux.txt', 'COM1.txt',
    'lpt9.txt', 'a'.repeat(61) + '.txt', { filename: 'file.txt' }]) {
    assert.equal(await run('files', [name, 'body']), false);
  }
  for (const message of ['', ' ', 'a\tb', 'a\nb', 'x'.repeat(161)]) assert.equal(await run('notify', [message]), false);
  assert.equal(await run('files', ['ok.txt', 'x'.repeat(16385)]), false);
  assert.equal(await run('clipboard', ['']), false);
  assert.equal(await run('clipboard', ['x'.repeat(4097)]), false);
  manifest.permissions = ['game'];
  assert.equal(await run('notify', ['未声明']), false);
  assert.deepEqual([notices, writes, blobs], [[], [], []]);
});

test('授权失效、执行异常和销毁均返回 false，不向调用者暴露错误和原生对象', async t => {
  const { run, scope, state, context, notices, revoked } = fixture(t);
  const fail = () => { throw Error('private'); };
  context.document.createElement = () => ({ click: fail });
  assert.equal(await run('files', ['safe.txt', 'data']), false);
  assert.deepEqual(revoked, ['blob:test-1']);
  context.game.getScene = fail;
  assert.equal(await run('game', []), false);
  const clipboard = context.window.navigator.clipboard;
  clipboard.writeText = async () => fail();
  assert.equal(await run('clipboard', ['text']), false);
  let finish;
  clipboard.writeText = () => new Promise(resolve => { finish = resolve; });
  const pending = run('clipboard', ['text']);
  state.current = false;
  finish({ token: 'private' });
  assert.equal(await pending, false);
  assert.equal(await run('notify', ['授权已失效']), false);
  state.current = true;
  scope.dispose();
  assert.equal(await run('notify', ['已销毁']), false);
  assert.deepEqual(notices, []);
});
