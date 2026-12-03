import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DAILY_LIMIT, addCodes, boundToday, dayKey, emptyState, markBound, normalizeCode, normalizeState,
  pendingCodes, pendingText, remainingToday, removeCode, shareText, unmarkBound,
} from '../src/plugins/invite-bind/bind-lib.js';

test('绑定码只认 8 位含字母的，脏输入一律拒绝', () => {
  assert.equal(normalizeCode(' atdurwts '), 'ATDURWTS');
  assert.equal(normalizeCode('12345678'), null, '纯数字不是码');
  assert.equal(normalizeCode('ATDURWT'), null, '7 位');
  assert.equal(normalizeCode('ATDURWTSX'), null, '9 位');
  assert.equal(normalizeCode('ATDURW-T'), null, '含符号');
  assert.equal(normalizeCode(undefined), null);
});

test('从整段聊天记录里按顺序去重挑码', () => {
  const text = '我的码 atdurwts\n另一个 ABC12345\n还有 abc12345 重复\n20261129 不是码';
  const state = emptyState();
  const result = addCodes(state, text, 1000);
  assert.deepEqual(result.added, ['ATDURWTS', 'ABC12345'], '大小写归一、同一段里重复只收一次');
  assert.equal(state.codes.length, 2);
  assert.equal(result.duplicates, 0, '提取阶段已经去重');
});

test('重复粘贴同一批码不会重复入库', () => {
  const state = emptyState();
  addCodes(state, 'AAAAAAAA BBBBBBBB');
  const again = addCodes(state, 'AAAAAAAA BBBBBBBB');
  assert.deepEqual(again.added, []);
  assert.equal(again.duplicates, 2);
});

test('加入时跳过自己的码与已存在的码', () => {
  const state = emptyState();
  state.myCode = 'ZZZZZZZZ';
  addCodes(state, 'AAAAAAAA BBBBBBBB');
  const second = addCodes(state, 'AAAAAAAA ZZZZZZZZ');
  assert.deepEqual(second.added, []);
  assert.equal(second.duplicates, 2);
  assert.deepEqual(state.codes.map(item => item.code), ['AAAAAAAA', 'BBBBBBBB']);
});

test('每天 3 个名额，同日重复标记不重复计数，撤销会还名额', () => {
  const state = emptyState();
  const today = '2026-11-29';
  addCodes(state, 'AAAAAAAA BBBBBBBB CCCCCCCC DDDDDDDD');
  assert.equal(remainingToday(state, today), DAILY_LIMIT);
  assert.equal(markBound(state, 'AAAAAAAA', today).ok, true);
  assert.equal(markBound(state, 'AAAAAAAA', today).ok, false);
  assert.equal(boundToday(state, today), 1);
  markBound(state, 'BBBBBBBB', today);
  markBound(state, 'CCCCCCCC', today);
  assert.equal(remainingToday(state, today), 0);
  assert.equal(markBound(state, 'DDDDDDDD', today).ok, true, '数据层不拦，界面负责禁用按钮');
  assert.equal(boundToday(state, today), 4);
  unmarkBound(state, 'CCCCCCCC');
  assert.equal(remainingToday(state, today), 0);
  unmarkBound(state, 'DDDDDDDD');
  assert.equal(remainingToday(state, today), 1);
});

test('第二天名额重置，但已绑记录保留', () => {
  const state = emptyState();
  addCodes(state, 'AAAAAAAA BBBBBBBB');
  markBound(state, 'AAAAAAAA', '2026-11-29');
  assert.equal(boundToday(state, '2026-11-30'), 0);
  assert.equal(remainingToday(state, '2026-11-30'), DAILY_LIMIT);
  assert.deepEqual(pendingCodes(state), ['BBBBBBBB'], '已绑过的不再出现在待绑里');
});

test('存档归一化：脏数据不抛错，字段越界会被丢弃', () => {
  assert.deepEqual(normalizeState(null), emptyState());
  assert.deepEqual(normalizeState({ myCode: 'bad', codes: 'nope' }), emptyState());
  const state = normalizeState({
    myCode: 'atdurwts',
    codes: [
      { code: 'AAAAAAAA', boundAt: '2026-11-29' },
      { code: 'AAAAAAAA' },
      { code: '!!!!!!!!' },
      { code: 'BBBBBBBB', boundAt: 'oops', note: 'x'.repeat(80) },
    ],
  });
  assert.equal(state.myCode, 'ATDURWTS');
  assert.deepEqual(state.codes.map(item => item.code), ['AAAAAAAA', 'BBBBBBBB']);
  assert.equal(state.codes[0].boundAt, '2026-11-29');
  assert.equal(state.codes[1].boundAt, '', '非法日期归零');
  assert.equal(state.codes[1].note.length, 40, '备注截断到 40 字');
});

test('删除与待绑清单', () => {
  const state = emptyState();
  addCodes(state, 'AAAAAAAA BBBBBBBB');
  assert.equal(removeCode(state, 'aaaaaaaa'), true);
  assert.deepEqual(pendingCodes(state), ['BBBBBBBB']);
  assert.equal(removeCode(state, 'CCCCCCCC'), false);
  assert.match(pendingText(state), /待绑 1 个/);
  assert.match(pendingText(emptyState()), /没有待绑/);
});

test('互绑宣言包含我的码与剩余名额，没填码时也给得出话', () => {
  const state = emptyState();
  state.myCode = 'ATDURWTS';
  addCodes(state, 'AAAAAAAA');
  markBound(state, 'AAAAAAAA', dayKey());
  const text = shareText(state, dayKey());
  assert.match(text, /ATDURWTS/);
  assert.match(text, /还剩 2\/3/);
  assert.match(shareText(emptyState()), /还没填/);
});
