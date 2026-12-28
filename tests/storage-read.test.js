import assert from 'node:assert/strict';
import test from 'node:test';
import { Settings } from '../src/core/storage.js';

test('可选读取回调区分键缺失、无存储、拒读和损坏，旧调用仍返回 fallback', () => {
  const errors = [], failed = e => errors.push(e.name);
  const storage = { getItem(key) {
    if (key === 'sgstoolbox:ledger:denied') throw new DOMException('test', 'SecurityError');
    return ({ 'sgstoolbox:ledger:zero': '0', 'sgstoolbox:ledger:invalid': '{' })[key] ?? null;
  } };
  const settings = new Settings(storage).namespace('ledger');
  assert.equal(settings.get.length, 2);
  assert.equal(settings.get('zero', 8, failed), 0);
  assert.equal(settings.get('missing', 8, failed), 8);
  assert.equal(settings.get('denied', 9), 9);
  assert.equal(settings.get('invalid', 7), 7);
  assert.deepEqual(errors, []);
  assert.equal(settings.get('denied', 10, failed), 10);
  assert.equal(settings.get('invalid', 11, failed), 11);
  assert.equal(new Settings(undefined).get('none', 12, failed), 12);
  assert.deepEqual(errors, ['SecurityError', 'SyntaxError', 'Error']);
});

test('临时值和账号记录仍先于本机读，账号记录原异常保持可见', () => {
  const settings = new Settings({ getItem() { throw new Error('unexpected'); } });
  const failed = () => assert.fail('不应访问本机设置');
  settings.records = { owns: key => key.endsWith('account'), get(key) {
    assert.equal(key, 'sgstoolbox:ledger:account');
    return 6;
  } };
  const scope = settings.namespace('ledger');
  scope.set('in-memory', 0, true);
  assert.equal(scope.get('in-memory', 7, failed), 0);
  assert.equal(scope.get('account', 7, failed), 6);
  settings.records.get = () => { throw new Error('Database not ready'); };
  assert.throws(() => scope.get('account', 7, failed), /Database not ready/);
});
