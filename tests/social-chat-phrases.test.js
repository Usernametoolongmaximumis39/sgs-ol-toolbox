import assert from 'node:assert/strict';
import test from 'node:test';
import { CHAT_PHRASES, sendChatPhrase } from '../src/plugins/social/chat-phrases.js';

const phrase = CHAT_PHRASES[0];

function fixture(channel = 3) {
  const stage = {};
  const chat = { parent: stage, currentShowChanel: channel, maxChars: 30 };
  const bar = { parent: chat, visible: true };
  const input = { parent: bar, displayedInStage: true, visible: true, text: '' };
  const sends = [];
  const errors = [];
  chat.chatInput = input;
  chat.pTitleView = { parent: chat, visible: true, NickName: '测试好友' };
  chat.sendHandler = function () {
    assert.equal(this, chat);
    sends.push([this.currentShowChanel, input.text]);
    input.text = '';
  };
  const ctx = { window: { Laya: { stage } }, game: { getScene: () => ({ chatViewUI: chat }) }, reportError: error => errors.push(error) };
  return { ctx, chat, bar, input, sends, errors };
}

test('55 distinct phrases use the native text send handler and keep its channel', () => {
  assert.equal(new Set(CHAT_PHRASES).size, 55);
  assert.ok(CHAT_PHRASES.every(line => line && line.length <= 30 && !line.includes('\n')));
  for (const channel of [2, 3, 4, 6, 7]) {
    const { ctx, input, sends } = fixture(channel);
    assert.equal(sendChatPhrase(ctx, phrase), '');
    assert.deepEqual(sends, [[channel, phrase]]);
    assert.equal(input.text, '');
  }
});

test('blocks world, read-only and unknown channels before touching the native input', () => {
  for (const [channel, message] of [[0, /诏令/], [1, /系统频道/], [5, /无法快捷发言/], [99, /无法快捷发言/]]) {
    const { ctx, input, sends } = fixture(channel);
    assert.match(sendChatPhrase(ctx, phrase), message);
    assert.equal(input.text, '');
    assert.deepEqual(sends, []);
  }
});

test('a mounted input inside a hidden or detached bar cannot send', () => {
  const { ctx, input, bar, sends } = fixture();
  bar.visible = false;
  assert.match(sendChatPhrase(ctx, phrase), /展开/);
  bar.visible = true;
  bar.parent = null;
  assert.match(sendChatPhrase(ctx, phrase), /展开/);
  assert.equal(input.displayedInStage, true);
  assert.deepEqual(sends, []);
});

test('honors native viewer restrictions, private recipients and the channel length limit', () => {
  const { ctx, input, chat, sends } = fixture();
  chat.DisableViwerTalk = true;
  assert.match(sendChatPhrase(ctx, phrase), /无法快捷发言/);
  chat.DisableViwerTalk = false;
  input.mouseEnabled = false;
  assert.match(sendChatPhrase(ctx, phrase), /无法快捷发言/);
  input.mouseEnabled = true;
  chat.currentShowChanel = 4;
  chat.pTitleView.visible = false;
  assert.match(sendChatPhrase(ctx, phrase), /私聊对象/);
  chat.pTitleView.visible = true;
  chat.pTitleView.NickName = '';
  assert.match(sendChatPhrase(ctx, phrase), /私聊对象/);
  chat.currentShowChanel = 3;
  chat.maxChars = 2;
  assert.match(sendChatPhrase(ctx, phrase), /字数限制/);
  assert.deepEqual(sends, []);
});

test('preserves native drafts and pending shares, and removes temporary text after a failed send', () => {
  const { ctx, input, chat, sends, errors } = fixture();
  input.text = '原来的草稿';
  assert.match(sendChatPhrase(ctx, phrase), /草稿/);
  assert.equal(input.text, '原来的草稿');
  input.text = '';
  chat.shareuiparm = '原生分享';
  assert.match(sendChatPhrase(ctx, phrase), /分享/);
  assert.equal(chat.shareuiparm, '原生分享');
  assert.deepEqual(sends, []);
  chat.shareuiparm = null;
  const failure = new Error('native send failed');
  chat.sendHandler = () => { throw failure; };
  assert.match(sendChatPhrase(ctx, phrase), /调用失败/);
  assert.deepEqual(errors, [failure]);
  assert.equal(input.text, '');
  chat.sendHandler = () => { input.text = '原生新文本'; };
  sendChatPhrase(ctx, phrase);
  assert.equal(input.text, '原生新文本');
});
