import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openTaoyuanStore } from '../microclient/taoyuan-store.cjs';

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'sgs-taoyuan-'));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  const calls = [];
  // Emulate just the DPAPI wrapper. Actual data encryption runs in every test.
  const protect = async (operation, bytes) => {
    calls.push(operation);
    return Buffer.from(bytes);
  };
  return { dir, calls, file: join(dir, 'sgs-toolbox-taoyuan.json'), open: () => openTaoyuanStore(dir, protect) };
}

test('桃园授权、交易占位和草稿加密保存，多个读者各取副本，运行锁随进程退出', async t => {
  const { dir, file, calls, open } = setup(t);
  const store = await open();
  assert.equal(store.get('ty.access.v1'), undefined);
  const auth = { session: 'fixture-only', settings: { sign: true } };
  store.set('ty.access.v1', auth);
  auth.settings.sign = false;
  store.get('ty.access.v1').settings.sign = false;
  assert.equal(store.get('ty.access.v1').settings.sign, true);
  store.set('ty.fold', false);
  store.set('ty.log.v1.22', { day: '2026-12-31' });
  store.set('ty.book.22', { items: ['11'] });
  store.set('ty.submitted.22', { key: 'first' });
  store.set('ty.submitted.22.123', { key: 'second' });
  store.set('taoyuan.creation.draft.v1', { title: '测试文章' });
  const saved = readFileSync(file, 'utf8');
  assert.doesNotMatch(saved, /fixture-only|测试文章|ty\.access/);
  store.set('ty.runner.v1', { owner: 'task1' });
  assert.equal(store.get('ty.runner.v1').owner, 'task1');
  assert.equal(readFileSync(file, 'utf8'), saved);
  assert.deepEqual(calls, ['Protect']);
  const reopened = await open();
  assert.deepEqual(calls, ['Protect', 'Unprotect']);
  assert.equal(reopened.get('ty.runner.v1'), undefined);
  assert.equal(reopened.get('ty.fold'), false);
  assert.deepEqual(reopened.get('ty.access.v1'), { session: 'fixture-only', settings: { sign: true } });
  assert.deepEqual(reopened.get('ty.submitted.22.123'), { key: 'second' });
  assert.equal(reopened.get('taoyuan.creation.draft.v1').title, '测试文章');
  reopened.delete('ty.access.v1');
  reopened.delete('taoyuan.creation.draft.v1');
  const final = await open();
  assert.equal(final.get('ty.access.v1'), undefined);
  assert.equal(final.get('taoyuan.creation.draft.v1'), undefined);
  assert.equal(final.get('ty.log.v1.22').day, '2026-12-31');
  assert.equal(readdirSync(dir).length, 1);
});

test('桃园活动、冷却和按账号及帖子区分的核对回执可以跨重启读取并清除', async t => {
  const { open } = setup(t);
  const store = await open();
  const entries = {
    'ty.activities.v1.71806': { checkedAt: 100, items: [{ id: '123' }] },
    'ty.cooldown.v1.71806': 500,
    'ty.verified.v1.71806.post.123': { at: 103, status: 'sent', postId: '124' },
    'ty.verified.v1.71806.reply.123': { at: 105, status: 'seen' },
  };
  for (const [key, value] of Object.entries(entries)) store.set(key, value);
  const current = await open();
  for (const [key, value] of Object.entries(entries)) {
    assert.deepEqual(current.get(key), value);
    assert.equal(current.get(key.replace('71806', '71807')), undefined);
    current.delete(key);
  }
  const reopened = await open();
  for (const key of Object.keys(entries)) assert.equal(reopened.get(key), undefined);
});

test('桃园存储只接受助手键，拒绝超限、非法值和旧实例覆盖', async t => {
  const { open, file } = setup(t);
  const store = await open();
  store.set('ty.fold', false);
  const saved = readFileSync(file);
  for (const name of ['__proto__', 'ty.access', 'ty.runner.v2', 'ty.book.0', 'ty.log.v1.11.x',
    'ty.activities.v1.0', 'ty.cooldown.v1.22.x', 'ty.verified.v1.22.post', 'ty.verified.v1.22.reply.0',
    'ty.verified.v1.22.any.123', 'ty.verified.v1.22.post.123.extra', 'ty.verified.v1.22.reply.123456789012345678901',
    'ty.submitted.22.0', 'ty.book.123456789012345678901', 'ty.fold\n', ['ty.fold'], null]) {
    assert.throws(() => store.get(name), /存储项/);
    assert.throws(() => store.set(name, true), /存储项/);
    assert.throws(() => store.delete(name), /存储项/);
  }
  for (const value of [undefined, 1n, 'x'.repeat(4 * 1024 * 1024)]) {
    assert.throws(() => store.set('ty.fold', value), /内容无效或过大/);
  }
  assert.equal(store.get('ty.fold'), false);
  assert.deepEqual(readFileSync(file), saved);
  const other = await open();
  other.set('ty.fold', true);
  assert.throws(() => store.delete('ty.fold'), /原文件已保留/);
  assert.equal(store.get('ty.fold'), false);
  assert.equal((await open()).get('ty.fold'), true);
});

test('损坏、篡改、超限和 Windows 用户不匹配一律保留桃园文件，不泄露内容', async t => {
  const { dir, open, file } = setup(t);
  const store = await open();
  store.set('ty.access.v1', { session: 'fixture-only' });
  const saved = readFileSync(file, 'utf8');
  const record = JSON.parse(saved);
  const failsClosed = error => /原文件已保留/.test(error.message) && !/fixture-only/.test(error.message);
  await assert.rejects(openTaoyuanStore(dir, async () => { throw Error('fixture-only'); }), failsClosed);
  assert.equal(readFileSync(file, 'utf8'), saved);
  for (const damaged of ['', '{"fixture-only"', 'x'.repeat(6 * 1024 * 1024 + 1),
    JSON.stringify({ ...record, version: 2 }), JSON.stringify({ ...record, tag: Buffer.alloc(16).toString('base64') }),
    JSON.stringify({ ...record, data: Buffer.from('fixture-only').toString('base64') })]) {
    writeFileSync(file, damaged);
    await assert.rejects(open(), failsClosed);
    assert.throws(() => store.set('ty.fold', true), failsClosed);
    assert.equal(readFileSync(file, 'utf8'), damaged);
  }
});
