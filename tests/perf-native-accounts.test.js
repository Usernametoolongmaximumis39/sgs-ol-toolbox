import test from 'node:test';
import assert from 'node:assert/strict';
import { readNativeAccount } from '../src/core/plugin-native.js';

const empty = { id: '', nickname: '' };

test('未暴露登录类时直接检查代理，切换账号和退出不复用旧身份', t => {
  const original = Object.getOwnPropertyDescriptor;
  let nullLookups = 0;
  t.mock.method(Object, 'getOwnPropertyDescriptor', (target, key) => {
    if (target == null) nullLookups++;
    return original(target, key);
  });
  let proxy = null, self = null;
  const game = {
    getClass: () => null,
    getServerProxy: () => proxy,
    getSelf: () => self,
    getLoginAccount: () => ({ id: '42', nickname: '重连' }),
  };
  assert.deepEqual(readNativeAccount({ game }), empty);
  const login = { IsOnLine: true };
  proxy = { _events: { error: [{ caller: { destroyed: true, IsOnLine: false } }, { caller: login }] } };
  assert.deepEqual(readNativeAccount({ game }), { id: '42', nickname: '重连' });
  self = { clientId: '57' };
  assert.deepEqual(readNativeAccount({ game }), { id: '57', nickname: '' });
  self.NickName = '其他账号';
  assert.deepEqual(readNativeAccount({ game }), { id: '57', nickname: '其他账号' });
  login.IsAccountLoggingOut = true;
  assert.deepEqual(readNativeAccount({ game }), empty);
  assert.equal(nullLookups, 0);
});

test('静态单例仅用数据属性，原生字段异常仍能继续读取备用字段', () => {
  let getterReads = 0, proxyReads = 0;
  const login = { IsOnLine: true };
  const type = {
    get instance() { getterReads++; throw new Error('不可实例化'); },
    _instance: login,
  };
  const game = {
    getClass: () => type,
    getServerProxy() { proxyReads++; },
    getSelf: () => ({ get ClientId() { throw new Error('原生字段不可用'); }, clientId: 17, nickname: '测试' }),
  };
  assert.deepEqual(readNativeAccount({ game }), { id: '17', nickname: '测试' });
  login.IsOnLine = false;
  assert.deepEqual(readNativeAccount({ game }), empty);
  assert.equal(getterReads, 0);
  assert.equal(proxyReads, 0);
});
