import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';

// Run from the repository root. SGS_XUSHAO_NATIVE and SGS_LAYA_CORE can
// point to local copies of the classic 2026-12-02 assets.
// Only the extracted classes and character matcher are evaluated in the browser.
const nativePath = resolve(process.env.SGS_XUSHAO_NATIVE || process.env.SGS_CLIENT_SOURCE || 'test-results/reference/client-static/sgsGame_a.js');
const layaPath = resolve(process.env.SGS_LAYA_CORE || '../小抄屏蔽服务器/公告语料整理/临时/laya.core.min.js');
const output = resolve('test-results/play-assist/xushao-native-report.json');
await mkdir(resolve('test-results/play-assist'), { recursive: true });
const nativeSource = await readFile(nativePath, 'utf8');

function extract(startMarker, nextMarker) {
  const start = nativeSource.indexOf(startMarker);
  const end = nativeSource.indexOf(nextMarker, start + startMarker.length);
  assert.ok(start >= 0 && end > start, `classic asset marker ${startMarker}`);
  return nativeSource.slice(start, end);
}

const native = [
  'class lt {' + extract('static countChars(t)', 'class ot{'),
  extract('class jIs{', 'class $Is extends aTs{'),
  extract('class gai extends oei{', 'class Eai extends Vzt{'),
  extract('class $Is extends aTs{', 'class tCs extends EEs{'),
].join('\n');

function achievement(name, id, spell, start, end) {
  const stride = Math.floor(start / 6) === Math.floor(end / 6) ? 1 : 6;
  assert.equal((end - start) / stride + 1, Array.from(name).length);
  return { name, id, spell, start, end, cells: Array.from(name, (_, i) => start + i * stride) };
}

// IDs and skill IDs from the 2026-12-02 classic XSPJ table. The older
// achievement for the same skill is retained here as a negative fixture.
const horizontal = achievement('高贵的名门', 190, 102, 1, 5);
const vertical = achievement('虎豹骑首', 720, 3691, 6, 24);
const latest = achievement('年轻有为', 109, 872, 13, 16);
const last = achievement('驱虎吞狼', 181, 93, 31, 34);
const matched = achievement('治世之能臣', 412, 717, 19, 23);
const outsideVideo = achievement('年轻的贤君', 110, 872, 25, 29);
const orderedLines = [horizontal, vertical, latest, last];
const board = { horizontal, vertical, latest, last, matched, outsideVideo, eggCell: vertical.cells[1] };
const randomSamples = [0.1, 0.9, 0.4, 0.6];

const bundle = await build({
  stdin: {
    contents: "export { createRuntime } from './src/plugins/play-assist/runtime.js'; export { ResourceScope } from './src/core/resources.js'; export { resolveNativePalette } from './src/ui/native-theme.js';",
    resolveDir: process.cwd(),
  },
  bundle: true, write: false, format: 'iife', globalName: 'AssistNative',
});
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 850, height: 560 } });
const errors = [];
page.on('pageerror', error => errors.push(error.message));

try {
  await page.route('**/*', route => route.abort());
  await page.clock.install({ time: new Date(0) });
  await page.clock.pauseAt(1000);
  await page.setContent('<body style="margin:0"></body>');
  await page.addScriptTag({ path: layaPath });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.evaluate(({ native, board, randomSamples }) => {
    Laya.init(850, 560);
    Laya.stage.bgColor = '#201e1a';
    const scope = new AssistNative.ResourceScope();
    const dispatcher = new Laya.EventDispatcher();
    const layer = new Laya.Sprite();
    layer.name = 'WindowLayer';
    layer.mouseEnabled = true;
    Laya.stage.addChild(layer);
    const self = new Laya.Sprite();
    self.seat = { IsSelf: true, Index: 2 };
    self.cardContainer = { cardUis: [] };
    self.skillItems = [];
    Laya.stage.addChild(self);
    const scene = { SceneName: 'GameScene', SelfSeatUi: self, ged: dispatcher };
    let currentScene = scene, replay = false, liveWindow, startTime, randomCalls, timers, gestures, packets, replies;
    let autoReply = true;
    let issues = [];
    let config = {};
    const manager = { gamePopUpWindowDict: { getStringKey: name => name === 'PingJianWindow' ? liveWindow : null } };
    dispatcher.on('OPEN_WINDOW', manager, function () {});

    class Panel extends Laya.Sprite {
      enterWindow() { this.inited = true; }
      Close() { this.removeSelf(); }
      ShowCountdownTimer() {}
    }
    class Paintable extends Laya.Sprite {
      posInteger(x, y) { this.pos(x, y); }
      InitEffect() {}
      playEffect() {}
    }
    class Text extends Laya.Text {
      posInteger(x, y) { this.pos(x, y); }
    }
    class CellSkin extends Laya.EventDispatcher {
      constructor() {
        super();
        this.sprite = new Laya.Sprite();
        this.sprite.mouseEnabled = true;
        this.hideTex = {};
        this.selectBg = {};
        this.textField = {};
        for (const event of [Laya.Event.MOUSE_DOWN, Laya.Event.MOUSE_OVER, Laya.Event.MOUSE_UP]) {
          this.sprite.on(event, this, () => this.event(event));
        }
      }
      get x() { return this.sprite.x; }
      get y() { return this.sprite.y; }
      get width() { return this.sprite.width; }
      get height() { return this.sprite.height; }
      get visible() { return this.sprite.visible; }
      set alpha(value) { this.sprite.alpha = value; }
      size(width, height) { this.sprite.size(width, height); }
      posInteger(x, y) { this.sprite.pos(x, y); }
      InitSkin(skin) {
        this.sprite.graphics.clear();
        const paper = skin === 'pingjian_item_bg_link' ? '#dfd2b0' : this.selectBg.visible ? '#ffe7a8' : '#faf0d8';
        this.sprite.graphics.drawRect(0, 0, this.width, this.height, paper, '#a38a59');
      }
    }
    const entries = [board.horizontal, board.vertical, board.latest, board.last, board.matched, board.outsideVideo];
    const byId = new Map(entries.map(entry => [entry.id, entry]));
    const nativeCorpus = {
      breakForEach(fn) { for (const entry of byId.values()) if (fn(entry.id, entry)) return; },
    };
    const nativeLookup = { I: () => ({
      GetGameSpellsExtendsVoByIdDif: () => ({ Str: '甲' }),
      GetPingJianDataById: id => byId.get(id),
      GetPingJianDatas: () => nativeCorpus,
    }) };
    const skill = { SkillId: 3911, ActiveTip: '评鉴', DefensiveTip: '协助' };
    const nativeCalls = {
      SendRoleSpellOptRep(seat, skillId, positions) {
        const win = liveWindow;
        const entry = [...byId.values()].find(({ start, end }) => start === positions[0] && end === positions[1]);
        packets.push({ seat, skillId, positions, time: Date.now() - startTime, name: entry?.name });
        if (!autoReply || !entry || seat !== self.seat.Index || skillId !== skill.SkillId) return;
        // Reply asynchronously through the original UpdateWindow/changeData path.
        setTimeout(() => {
          if (liveWindow !== win || !win.parent) return;
          replies.push({ name: entry.name, time: Date.now() - startTime });
          win.accepted.push(entry);
          win.UpdateWindow([win.accepted.length, ...win.accepted.flatMap(({ start, end, id, spell }) => [start, end, id, spell]),
            0, win.hideIds.length, ...win.hideIds]);
          dispatcher.event('UPDATE_WINDOW', 'PingJianWindow');
        }, win.replyDelay);
      },
    };
    const getGameContext = { SelfSeatIndex: self.seat.Index, CanOperationInGame: () => true };
    const names = ['aTs', 'oei', 'Cei', 'j_', '$_', 'Okt', 'zOt', 'aJ', 'Se', 'Qri', 'jni', 'xGt', 'Spi', 'gpi'];
    const PingJianWindow = new Function(...names, `${native}\nreturn $Is;`)(
      Panel, CellSkin, Paintable, Paintable, Text, { LISHU: 'serif' }, { GetRes: () => null }, nativeLookup,
      { Init() {}, RandomArrSync: ([filler], size) => Array(size).fill(filler) }, nativeCalls,
      getGameContext, { SHILUN: skill.SkillId }, { CurrentViewActionId: 0 }, { Close: 1 },
    );
    const proto = PingJianWindow.prototype;
    for (const name of ['initLightEff', 'initRoleEff', 'playSound', 'playGeziEffect', 'playEggEff', 'playCellsFadeIn', 'updateSkillList']) {
      proto[name] = function () {};
    }
    proto.createTxt = function () { return new Text(); };
    for (const [name, kind] of [['onItemDragStart', 'start'], ['onItemMouseIn', 'through'], ['onItemDragEnd', 'end']]) {
      const original = proto[name];
      proto[name] = function (cell) {
        gestures.push({ kind, cell, time: Date.now() - startTime });
        return original.call(this, cell);
      };
    }

    const nativeTheme = { palette: AssistNative.resolveNativePalette() };
    const runtime = AssistNative.createRuntime({
      window, document, scope, ui: { nativeTheme }, settings: { get: (_key, fallback) => fallback },
      game: {
        getScene: () => currentScene, getStage: () => Laya.stage, getDispatcher: () => dispatcher,
        getSnapshot: () => ({ inGame: true, isReplay: replay }),
        getClass: name => name === 'GameContext' ? getGameContext : name === 'PingJianWindow' ? PingJianWindow : null,
      },
      reportError: error => issues.push(error.stack),
    }, () => config);

    const originalTimeout = window.setTimeout.bind(window);
    const originalRandom = Math.random;
    function open(options = {}) {
      config = {};
      currentScene = scene;
      if (liveWindow?.parent) liveWindow.Close();
      runtime.tick();
      startTime = Date.now();
      randomCalls = []; timers = []; gestures = []; packets = []; replies = []; issues = [];
      Math.random = () => {
        const value = randomSamples[randomCalls.length % randomSamples.length];
        randomCalls.push({ value, time: Date.now() - startTime });
        return value;
      };
      window.setTimeout = (callback, delay, ...args) => {
        if (delay >= 1000 && delay <= 3000) timers.push({ delay, time: Date.now() - startTime });
        return originalTimeout(callback, delay, ...args);
      };
      replay = Boolean(options.replay);
      autoReply = options.noReply !== true;
      const win = new PingJianWindow();
      win.name = 'PingJianWindow';
      win.mouseEnabled = true;
      win.accepted = [];
      win.replyDelay = options.replyDelay ?? 220;
      win.size(850, 560);
      win.roleSpEff = { x: 200, y: 190 };
      win.confirm_btn = {};
      win.helpBtn = {};
      win.hinderBtn = {};
      win.contentSprite = new Laya.Sprite();
      win.contentSprite.mouseEnabled = true;
      win.contentSprite.addDrawChild = cell => win.contentSprite.addChild(cell.sprite);
      win.addChild(win.contentSprite);
      win.enterWindow(null, { seat: options.foreign ? { IsSelf: false, Index: 1 } : self.seat,
        Skill: options.wrongSkill ? { ...skill, SkillId: 62 } : skill, param: 0,
        params: [entries.length, ...entries.flatMap(({ start, end, id }) => [start, end, id, 0]), 0] });
      if (options.invalidLines) {
        win.WordsStr[board.horizontal.end] = '甲';
        win.gridSkillIdArr[board.vertical.end] = board.horizontal.spell;
        for (const cell of board.latest.cells) win.gridSkillIdArr[cell] = board.matched.spell;
        for (const cell of board.last.cells) {
          win.gridSkillIdArr[cell] = 0;
          win.WordsStr[cell] = '甲';
        }
        // The letters have valid group IDs but straddle two rows.
        Array.from(board.last.name, (char, i) => {
          win.gridSkillIdArr[28 + i] = board.last.spell;
          win.WordsStr[28 + i] = char;
        });
      }
      if (options.view) win.enterViewMode({});
      if (!options.foreign) {
        const { start, end, id, spell } = board.matched;
        win.accepted = [board.matched];
        win.changeData([1, start, end, id, spell, 0, 1, board.eggCell]);
        win.updateItemUI();
        win.items[board.eggCell].Hide = true;
      }
      if (options.manual) win.items[0].event(Laya.Event.MOUSE_DOWN);
      if (!options.unmounted) layer.addChild(win);
      if (options.hiddenLayer) layer.visible = false;
      liveWindow = win;
      config.xushaoAssist = options.disabled !== true;
      if (options.cached) dispatcher.event('OPEN_WINDOW', { WindowName: 'PingJianWindow' });
      else dispatcher.event('OPENED_WINDOW', 'PingJianWindow');
    }
    window.fixture = {
      open,
      disable() { config.xushaoAssist = false; runtime.tick(); },
      close() { liveWindow.Close(); dispatcher.event('windowClosed', 'PingJianWindow'); },
      theme(light) {
        nativeTheme.palette = AssistNative.resolveNativePalette(light
          ? { scheme: 'light', bg: '#faf5eb', text: '#302b23', accent: '#825c22' } : {});
        runtime.tick();
      },
      beginManual() { liveWindow.items[0].event(Laya.Event.MOUSE_DOWN); },
      endManual() { liveWindow.items[0].event(Laya.Event.MOUSE_UP); runtime.tick(); },
      drag(cells) {
        const { items } = liveWindow;
        items[cells[0]].event(Laya.Event.MOUSE_DOWN);
        for (const cell of cells.slice(1)) items[cell].event(Laya.Event.MOUSE_OVER);
        items[cells.at(-1)].event(Laya.Event.MOUSE_UP);
      },
      point(index) {
        const cell = liveWindow.items[index];
        return [cell.x + cell.width / 2, cell.y + cell.height - 6];
      },
      replaceScene() { currentScene = null; runtime.tick(); },
      state() {
        const win = liveWindow;
        const preview = win.contentSprite.getChildByName('sgs-xushao-lines');
        const hints = (preview?.graphics.cmds || []).filter(cmd => cmd.cmdID === 'DrawLine' && cmd.lineWidth === 2)
          .map(cmd => [cmd.fromX, cmd.fromY, cmd.toX, cmd.toY]);
        return { randomCalls, timers, gestures, packets, replies, issues, cells: win.items.length,
          hints, preview: !!preview, interactive: preview?.mouseEnabled, patched: Object.hasOwn(win, 'checkSelectIds'),
          ink: preview?.graphics.cmds?.find(cmd => cmd.cmdID === 'DrawLine' && cmd.lineWidth === 2)?.lineColor,
          matchedIds: win.matchedIds, hiddenIds: win.hideIds, eggTextVisible: win.items[board.eggCell].topTxt.visible,
          selectIds: win.selectIds, isDraging: win.isDraging };
      },
      resetLayer() { layer.visible = true; },
      dispose() { runtime.dispose(); scope.dispose(); Math.random = originalRandom; window.setTimeout = originalTimeout; },
    };
  }, { native, board, randomSamples });

  const state = () => page.evaluate(() => fixture.state());
  const open = options => page.evaluate(options => fixture.open(options), options ?? {});
  const advance = ms => page.clock.runFor(ms);
  const checks = {};
  const screenshot = name => page.screenshot({ path: resolve('test-results/play-assist', `xushao-${name}.png`),
    clip: { x: 134, y: 32, width: 365, height: 317 } });

  await open();
  const initial = await state();
  assert.deepEqual(initial.issues, []);
  assert.equal(initial.interactive, false);
  assert.equal(initial.hints.length, orderedLines.length, 'all hints appear on open, without a runtime tick');
  assert.deepEqual(initial.hints.map(([x, y, toX, toY]) => [toX - x, toY - y]), [[220, 0], [0, 141], [165, 0], [165, 0]]);
  assert.deepEqual(initial.selectIds, []);
  assert.deepEqual(initial.packets, []);
  assert.equal(initial.cells, 36);
  assert.deepEqual(initial.hiddenIds, [board.eggCell]);
  assert.equal(initial.eggTextVisible, false, 'the egg hides the native label before the drag');
  await advance(999);
  await screenshot('open');
  assert.deepEqual((await state()).gestures, [], 'the first complete achievement waits at least 1 second');
  await advance(601);
  assert.deepEqual((await state()).hints, initial.hints.slice(1), 'native confirmation removes only the finished hint');
  await advance(8299);
  const ordered = await state();
  assert.deepEqual(ordered.issues, []);
  assert.deepEqual(ordered.packets.map(({ seat, skillId, positions, name }) => ({ seat, skillId, positions, name })),
    orderedLines.map(({ start, end, name }) => ({ seat: 2, skillId: 3911, positions: [start, end], name })));
  assert.deepEqual(ordered.gestures, orderedLines.flatMap(({ cells }, i) => {
    const time = ordered.packets[i].time;
    return [{ kind: 'start', cell: cells[0], time }, ...cells.slice(1).map(cell => ({ kind: 'through', cell, time })),
      { kind: 'end', cell: cells.at(-1), time }];
  }), 'each native drag traverses its complete horizontal or vertical line');
  assert.deepEqual(ordered.randomCalls.map(call => call.value), randomSamples);
  assert.equal(ordered.timers.length, orderedLines.length, 'one random timer per achievement');
  assert.deepEqual(ordered.replies.map(reply => reply.name), orderedLines.map(line => line.name));
  for (const [index, timer] of ordered.timers.entries()) {
    assert.ok(timer.delay >= 1000 && timer.delay <= 3000, 'the sampled delay stays in the requested range');
    assert.ok(timer.time >= (ordered.replies[index - 1]?.time ?? 0), 'the next timer starts after the previous native reply');
    assert.ok(Math.abs(ordered.packets[index].time - timer.time - timer.delay) <= 1, 'the native drag runs when its own timer expires');
  }
  assert.equal(new Set(ordered.timers.map(timer => timer.delay)).size, orderedLines.length, 'different samples produce different delays');
  assert.deepEqual(new Set(ordered.matchedIds), new Set([...matched.cells, ...orderedLines.flatMap(line => line.cells)]));
  assert.deepEqual(ordered.hiddenIds, [board.eggCell]);
  assert.equal(ordered.preview, false);
  checks.preview = initial.hints;
  checks.ordered = { draws: ordered.randomCalls, timers: ordered.timers, packets: ordered.packets, replies: ordered.replies,
    eggHiddenCell: board.eggCell, previouslyMatched: matched.name, outsideVideo: outsideVideo.name };

  for (const reason of ['invalidLines', 'foreign', 'view', 'replay', 'unmounted', 'hiddenLayer', 'wrongSkill', 'disabled']) {
    await open({ [reason]: true });
    await advance(3300);
    const result = await state();
    assert.deepEqual(result.issues, [], reason);
    assert.deepEqual(result.gestures, [], reason);
    assert.deepEqual(result.packets, [], reason);
    assert.equal(result.preview, false, reason);
    checks[reason] = true;
    await page.evaluate(() => fixture.resetLayer());
  }

  await open({ manual: true });
  await advance(3300);
  let result = await state();
  assert.deepEqual(result.hints, initial.hints, 'a manual selection keeps the routes visible');
  assert.deepEqual(result.gestures.map(({ kind, cell }) => [kind, cell]), [['start', 0]]);
  assert.equal(result.isDraging, true);
  assert.deepEqual(result.packets, []);
  await page.evaluate(() => fixture.endManual());
  await advance(5000);
  result = await state();
  assert.deepEqual(result.gestures.map(({ kind, cell }) => [kind, cell]), [['start', 0], ['end', 0]]);
  assert.deepEqual(result.selectIds, [0], 'an existing manual selection stays untouched even when not dragging');
  assert.deepEqual(result.issues, []);
  assert.deepEqual(result.packets, []);
  checks.manual = true;

  await page.evaluate(() => fixture.theme(true));
  await advance(50);
  assert.notEqual((await state()).ink, initial.ink);
  assert.deepEqual((await state()).hints, initial.hints);
  await screenshot('light');
  await page.evaluate(() => fixture.theme(false));
  assert.equal((await state()).ink, initial.ink);
  checks.theme = true;

  await open({ cached: true, replyDelay: 2300 });
  assert.deepEqual((await state()).hints, initial.hints, 'cached board does not wait for a resource event');
  await advance(660);
  // Move a real pointer directly along the guide, including both endpoints.
  for (const cell of horizontal.cells) {
    await page.mouse.move(...await page.evaluate(cell => fixture.point(cell), cell));
    await advance(40);
    if (cell === horizontal.start) { await page.mouse.down(); await advance(40); }
    if (cell === horizontal.cells[2]) await screenshot('manual');
  }
  await page.mouse.up();
  await advance(60);
  assert.deepEqual((await state()).packets.map(packet => packet.name), [horizontal.name]);
  await page.evaluate(cells => fixture.drag(cells), vertical.cells);
  await advance(2100);
  result = await state();
  assert.deepEqual(result.packets.map(packet => packet.name), [horizontal.name, vertical.name]);
  assert.deepEqual(result.replies, []);
  assert.equal(result.timers.filter(timer => timer.delay !== 2300).length, 1);
  await advance(560);
  assert.deepEqual((await state()).hints, initial.hints.slice(2));
  await advance(3000);
  result = await state();
  assert.deepEqual(result.issues, []);
  assert.deepEqual(result.packets.map(packet => packet.name), [horizontal.name, vertical.name, latest.name]);
  assert.ok(result.packets[2].time >= result.replies[1].time + 2800, 'automated input resumes after both manual replies');
  checks.manualOvertake = { packets: result.packets, replies: result.replies };

  await open({ noReply: true });
  await advance(11000);
  result = await state();
  assert.deepEqual(result.packets.map(packet => packet.name), [horizontal.name]);
  assert.equal(result.randomCalls.length, 1, 'no other timer is started without a reply');
  assert.deepEqual(result.matchedIds, matched.cells);
  assert.deepEqual(result.issues, []);
  checks.noReply = { packets: result.packets, replies: result.replies };
  await page.evaluate(cells => fixture.drag(cells), latest.cells);
  assert.deepEqual((await state()).packets.map(packet => packet.name), [horizontal.name, latest.name],
    'waiting for the automatic reply never blocks manual input');

  await open({ replyDelay: 4500 });
  await advance(5500);
  result = await state();
  assert.deepEqual(result.packets.map(packet => packet.name), [horizontal.name]);
  assert.deepEqual(result.replies, []);
  await advance(3600);
  result = await state();
  assert.deepEqual(result.packets.map(packet => packet.name), [horizontal.name, vertical.name]);
  assert.ok(result.packets[1].time - result.replies[0].time >= 2800);
  assert.deepEqual(result.issues, []);
  checks.slowReply = { timers: result.timers, packets: result.packets, replies: result.replies };

  for (const action of ['beginManual', 'disable', 'close', 'replaceScene', 'dispose']) {
    await open();
    await advance(500);
    assert.equal((await state()).randomCalls.length, 1, `${action} occurs during the first delay`);
    await page.evaluate(action => fixture[action](), action);
    await advance(3400);
    const result = await state();
    assert.deepEqual(result.issues, [], action);
    assert.deepEqual(result.gestures.map(({ kind, cell }) => [kind, cell]), action === 'beginManual' ? [['start', 0]] : [], action);
    assert.deepEqual(result.packets, [], action);
    assert.equal(result.preview, action === 'beginManual', action);
    assert.equal(result.patched, action === 'beginManual', action);
    checks[action] = true;
  }

  assert.deepEqual(errors, []);
  await writeFile(output, JSON.stringify({ classicSourceSha256: createHash('sha256').update(nativeSource).digest('hex'),
    simulation: 'Local classic PingJianWindow and cell classes on Laya with synthetic server replies', checks }, null, 2) + '\n');
  console.log(`PASS 许劭原生评鉴离线演练 ${output}`);
} finally {
  await browser.close();
}
