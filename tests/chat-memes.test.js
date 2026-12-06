import test from 'node:test';
import assert from 'node:assert/strict';
import { MEMES, sendMeme } from '../src/plugins/chat-memes/memes.js';
import { manifest } from '../src/plugins/chat-memes/index.js';

const text = MEMES[0];
const context = chat => ({ game: { getScene: () => ({ chatViewUI: chat }) } });

test('聊天热梗提供 55 条纯文字台词和稳定的工具入口', () => {
  assert.equal(MEMES.length, 55);
  assert.equal(new Set(MEMES).size, 55);
  assert.ok(MEMES.every(line => typeof line === 'string' && line.trim() && !line.includes('\n')));
  assert.equal(manifest.id, 'chat-memes');
  assert.deepEqual(manifest.categories, ['tools']);
});

test('没有打开聊天或聊天没有挂在舞台上时不发送', () => {
  const input = { text: '' };
  const chat = { chatInput: input, sendHandler() { assert.fail(); } };
  assert.equal(sendMeme(context(undefined), text), 'no-chat');
  assert.equal(sendMeme(context({ ...chat, visible: false }), text), 'no-chat');
  assert.equal(sendMeme(context({ ...chat, displayedInStage: false }), text), 'no-chat');
  assert.equal(sendMeme(context({ ...chat, chatInput: { ...input, visible: false } }), text), 'no-chat');
  assert.equal(input.text, '');
});

test('聊天草稿和原生分享内容仍可继续编辑', () => {
  const input = { text: '草稿' };
  const chat = { chatInput: input, sendHandler() { assert.fail(); } };
  assert.equal(sendMeme(context(chat), text), 'has-draft');
  assert.equal(input.text, '草稿');
  input.text = '';
  chat.shareuiparm = '原生分享';
  assert.equal(sendMeme(context(chat), text), 'has-draft');
  assert.equal(chat.shareuiparm, '原生分享');
  assert.equal(input.text, '');
});

test('使用游戏发送入口和当前频道，游戏决定是否发出', () => {
  const sent = [];
  const input = { text: '' };
  const chat = { chatInput: input, currentShowChanel: 'team',
    sendHandler() { sent.push([this.currentShowChanel, input.text]); input.text = ''; } };
  assert.equal(sendMeme(context(chat), text), null);
  assert.deepEqual(sent, [['team', text]]);
  assert.equal(input.text, '');
});

test('发送入口缺失、拒绝或抛错时不遗留热梗文本', () => {
  const input = { text: '' };
  const chat = { chatInput: input };
  assert.equal(sendMeme(context(chat), text), 'no-send');
  chat.sendHandler = () => {};
  assert.equal(sendMeme(context(chat), text), null);
  assert.equal(input.text, '');
  chat.sendHandler = () => { throw Error('native chat unavailable'); };
  assert.equal(sendMeme(context(chat), text), 'error');
  assert.equal(input.text, '');
  chat.sendHandler = () => { input.text = '原生替换的文本'; };
  sendMeme(context(chat), text);
  assert.equal(input.text, '原生替换的文本');
});