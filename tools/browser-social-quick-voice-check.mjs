import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const cases = [
  ['classic', process.env.SGS_SOCIAL_CLIENT_SOURCE || '.tmp/poker-client-inspect/classic/sgsGame_a.sgs'],
  ['remastered', process.env.SGS_SOCIAL_REMASTERED_SOURCE || '.tmp/poker-client-inspect/remastered/main.sgs'],
];
const layaDir = process.env.SGS_LAYA_DIR || 'C:/Users/Admin/AppData/Local/Temp/sgsres/game';
const output = resolve('test-results/social/quick-voice');
const bundle = await build({ stdin: {
  contents: `export { createChatEnhancements } from './src/plugins/social/chat.js';
    export { ResourceScope } from './src/core/resources.js';`, resolveDir: process.cwd(),
}, bundle: true, write: false, format: 'iife', globalName: 'Check' });

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const report = [];
try {
  for (const [client, path] of cases) {
    const source = await readFile(path, 'utf8');
    const extract = (start, end) => {
      const from = source.indexOf(start), to = source.indexOf(end, from + start.length);
      assert.ok(from >= 0 && to > from, `${client} missing ${start}`);
      return source.slice(from, to);
    };
    const quick = extract('quickChatMsgNtf(t){', 'checkCallBack(t){');
    const methods = {
      quick,
      mute: extract('}AddUserBanChat(t', 'onRecError(t){').slice(1),
      chatSound: extract('static PlayChatSound(', 'static set MainVol('),
      skillSound: extract('static PlaySkillSound(', 'static StopLastGeneralSkillSound('),
    };
    const globals = [
      [quick, /([\w$]+)\.I\(\)\.SystemSets/, 'settings'],
      [quick, /([\w$]+)\.I\(\)\.GetFastVoById/, 'phrases'],
      [quick, /([\w$]+)\.CHANEL_GAMETABLE/, 'channels'],
      [quick, /([\w$]+)\.RemoveChars/, 'strings'],
      [quick, /([\w$]+)\.I\(\)\.GetSKillQuickChat/, 'voices'],
      [quick, /([\w$]+)\.GetFriendSeat/, 'table'],
      [quick, /new ([\w$]+);t\.Channel/, 'Message'],
      [quick, /([\w$]+)\.PlayChatSound/, 'Sound'],
      [methods.mute, /([\w$]+)\.I\(\)\.LocalServerTime/, 'clock'],
      [methods.mute, /([\w$]+)\.I\(\)\.ShowTextPrompt/, 'prompts'],
      [methods.mute, /([\w$]+)\.HALL_BAN_CHAT_RESULT3/, 'labels'],
    ].map(([body, pattern, role]) => {
      const name = body.match(pattern)?.[1];
      assert.ok(name, `${client} missing ${role}`);
      return [name, role];
    });
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.setContent('<body></body>');
    await page.addScriptTag({ path: resolve(layaDir, 'laya.core.min.js') });
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    const results = await page.evaluate(({ methods, globals }) => {
      const { createChatEnhancements, ResourceScope } = Check;
      const calls = [], names = ['场上玩家', '旁观玩家', '其他玩家'];
      const url = 'voice/spell/same-line.mp3';
      const Sound = new Function(`return class { ${methods.chatSound} ${methods.skillSound} }`)();
      Object.assign(Sound, { MainVol: 0.5, GeneralSkillVol: 0.9, playSound(path) {
        const channel = { path }; calls.push(channel); return channel;
      } });
      const singleton = value => ({ I: () => value });
      const fixtures = {
        Sound, Message: class {}, settings: singleton({ SystemSets: {} }),
        phrases: singleton({ GetFastVoById: () => ({ text: '普通短语' }) }),
        channels: { CHANEL_GAMETABLE: 2, CHANEL_CAMP: 13 },
        strings: { RemoveChars: text => text, F: () => '' },
        voices: singleton({ GetSKillQuickChat: (_, kind) => kind === 2 ? url : '武将台词' }),
        table: { GetFriendSeat: () => [{ PlayerInfo: { Nickname: names[0] } }] },
        clock: singleton({ LocalServerTime: 1000 }), prompts: singleton({ ShowTextPrompt() {} }), labels: {},
      };
      const makeChat = new Function(...globals.map(([name]) => name),
        `return class { ${methods.quick} ${methods.mute} }`);
      const Chat = makeChat(...globals.map(([, role]) => fixtures[role]));
      const oldType = 'SSCQuickChatmsgNtf', pbType = 'decodeSSCQuickChatmsgNtf';
      function makeProxy() {
        const nativeChat = new Chat(), seen = [], proxy = new Laya.EventDispatcher();
        Object.assign(nativeChat, { banChatList: [], banChatTimeCD: 60, banChatTimeDic: { get() {}, addStringKey() {} },
          dealChatMessage(message) { if (!this.IsUserBanChat(message.SpokerMan)) seen.push(message.ChatMsg); } });
        proxy.on(oldType, nativeChat, nativeChat.quickChatMsgNtf);
        proxy.on(pbType, nativeChat, nativeChat.quickChatMsgNtf);
        proxy.on('PubGsCUseSpell', nativeChat, () => Sound.PlaySkillSound(url, 1, undefined, true));
        return { proxy, nativeChat, seen };
      }
      const first = makeProxy(), second = makeProxy(), scope = new ResourceScope();
      let current = first;
      const chat = createChatEnhancements({ window, scope, native: { account: () => ({ id: '' }) },
        game: { getServerProxy: () => current.proxy } });
      const send = (target, type, sender, kind = 2, channel = 2) => {
        const payload = { id_kind: kind, id_str: kind === 2 ? `1_1_1_0;0;${channel}` : String(channel), spokesman: sender };
        return target.proxy.event(type, { Protocol: type === pbType ? { Data: { ProtoObj: payload } } : payload });
      };
      const steps = [];
      function record() { steps.push({ volumes: calls.splice(0).map(channel => channel.volume), text: first.seen.splice(0) }); }

      send(first, pbType, names[1]); record();
      first.nativeChat.AddUserBanChat(names[0]);
      first.nativeChat.AddUserBanChat(names[1]);
      send(first, oldType, names[0], 2, 13); send(first, pbType, names[1]); record();
      first.proxy.event('PubGsCUseSpell'); send(first, oldType, names[2]); record();
      send(first, pbType, names[2], 1); record();
      first.nativeChat.RemoveUserBanChat(names[1]);
      send(first, pbType, names[1]); record();
      current = second; chat.tick();
      second.nativeChat.AddUserBanChat(names[0]);
      send(second, pbType, names[0]); send(first, oldType, names[0]); record();
      chat.dispose();
      send(second, pbType, names[0]); record();
      const disposeErrors = scope.dispose();
      return { steps, disposeErrors, dispatchRestored: second.proxy.event === Laya.EventDispatcher.prototype.event };
    }, { methods, globals });
    assert.deepEqual(results, { steps: [
      { volumes: [0.5], text: ['武将台词'] }, { volumes: [], text: [] },
      { volumes: [0.9, 0.5], text: ['武将台词'] }, { volumes: [], text: ['普通短语'] },
      { volumes: [0.5], text: ['武将台词'] }, { volumes: [0.5], text: [] }, { volumes: [0.5], text: [] },
    ], disposeErrors: [], dispatchRestored: true }, client);
    assert.deepEqual(errors, []);
    report.push({ client, sha256: createHash('sha256').update(source).digest('hex'), ...results });
    await page.close();
  }
} finally { await browser.close(); }

await mkdir(output, { recursive: true });
await writeFile(resolve(output, 'report.json'), JSON.stringify({ passed: true, report }, null, 2));
console.log('Native quick-voice filter passed in classic and remastered Laya replays.');
