import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';
const out = 'test-results/player-info'; await mkdir(out, { recursive: true });
const source = await readFile(process.env.SGS_CLIENT_SOURCE || 'test-results/reference/client-static/sgsGame_a.js', 'utf8');
// Match the native method bodies by stable fields, since bundle symbols change between builds.
const method = source.match(/SetFigure\((\w+),\w+=0\)\{this\.figureValue=\1,[^{}]+\}(?=get FigurePosGlobal\(\))/)?.[0];
const contextName = method?.match(/(\w+)\.IsFigureMode/)?.[1];
const figureSource = source.match(/getFigureSource\(\w+,\w+=0\)\{.{1,1200}?\}(?=showTipHandler\(\))/s)?.[0];
const rebelSubFigure = Number(source.match(/static JUKOU=(\d+)/)?.[1]);
const settingsName = method?.match(/(\w+)\.I\(\)\.SystemSets/)?.[1];
const menuName = method?.match(/(\w+)\.I\(\)\.RemoveUserOptFigure/)?.[1];
assert.ok(contextName && settingsName && menuName && figureSource && rebelSubFigure, 'native figure manager methods and dependencies');
const updatePlayerName = source.match(/UpdatePlayerName\(\w+\)\{this\.playerNameTxt[^{}]*this\.playerLevelTxt[^{}]*\}(?=layoutDistance\()/)?.[0];
const nameContext = updatePlayerName?.match(/([\w$]+)\.IsMatchOB/)?.[1];
const setNameVisible = source.match(/SetPlayNameVisible\(\w+\)\{this\.playerNameVisible=[^{}]+\}/)?.[0];
assert.ok(nameContext && setNameVisible, 'native name strip methods and dependencies');
const addEventListener = source.match(/AddEventListener\(\w+,\w+,\w+,\w+\)\{[^{}]+this\.on\(\w+\.GetProtocolNameById\([^{}]+\}/)?.[0];
const protocolName = addEventListener?.match(/(\w+)\.GetProtocolNameById/)?.[1];
assert.ok(protocolName, 'native proxy registration method');
const protocolNames = Object.fromEntries([20508, 21208].map(id => {
  const match = source.match(new RegExp('t\\[' + id + '\\]="([^"]+)"'));
  assert.ok(match); return [id, match[1]];
}));
const drawStatus = source.match(/updateSeatState\(([\w$]+)\)\{let [\w$]+;if\(\1.IsZhanFaState.*?(?=delMultiState\([\w$]+\)\{)/s)?.[0];
const statusType = drawStatus?.match(/([\w$]+)\.DATA_LONGCHUAN_TAP/)?.[1];
const labelType = drawStatus?.match(/\.NeedOperate\?\([\w$]+=new [\w$]+,[^)]*\)\):\([\w$]+=new ([\w$]+),/)?.[1];
const flagContext = drawStatus?.match(/([\w$]+)\.LCZBRemovePos/)?.[1];
assert.ok(statusType && labelType && flagContext, 'native seat status drawing method');
const otherLabels = [...new Set([...drawStatus.matchAll(/instanceof ([\w$]+)/g)].map(match => match[1]))]
  .filter(name => name !== labelType);
const classField = source.indexOf('this.stateId='+statusType+'.DATA_PLAYSER_ONLINE_STATUS');
const statusClass = source.slice(source.lastIndexOf('class ', classField), source.indexOf('class ', classField));
const flagsType = statusClass.match(/([\w$]+)\.gsuserstate_trusteeship/)?.[1];
const serverClock = statusClass.match(/([\w$]+)\.I\(\)\.ServerTime/)?.[1];
assert.ok(flagsType && serverClock && statusClass.includes('get NeedShow'), 'native seat status class');
const bundle = await build({ stdin: { contents: `export {createIdentityHints} from './src/plugins/player-info/identity.js';export {ResourceScope} from './src/core/resources.js';
  export {createSeatLabels} from './src/plugins/player-info/seat-labels.js';
  export {createTrusteeshipLabels} from './src/plugins/player-info/trusteeship.js';
  export {createPluginNative} from './src/core/plugin-native.js';`, resolveDir: process.cwd() }, bundle: true, format: 'iife', globalName: 'Check', write: false });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 650 } }), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setContent('<body style="margin:0"></body>');
  await page.addScriptTag({ path: process.env.SGS_LAYA_CORE || resolve('../小抄屏蔽服务器/公告语料整理/临时/laya.core.min.js') });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.evaluate(({ method, figureSource, contextName, settingsName, menuName, addEventListener, protocolName, protocolNames, rebelSubFigure }) => {
    Laya.init(1000, 650); Laya.stage.bgColor = '#182321';
    window.scope = new Check.ResourceScope(); window.seats = [];
    window.rc = { TableId: 307300001, IsGameStart: true, TableSetting: { RandMode: 5 }, TabbleSeatInfos: { datum: [] } };
    window.figureContext = { IsFigureMode: false, IsSpecialFigure: false };
    const { SetFigure, getFigureSource } = new Function(contextName, settingsName, menuName, 'return ({' + method + ',' + figureSource + '})')(
      figureContext, {}, { I: () => ({ RemoveUserOptFigure() {} }) },
    );
    const figureResList = ['figure_m_0', 'figure_1', 'figure_2', 'figure_3', 'figure_4'];
    const roles = new Map(figureResList.map((key, i) => [key, ['未知', '主公', '忠臣', '反贼', '内奸'][i]]));
    roles.set('figure_special_' + rebelSubFigure, '巨寇');
    for (let i = 0; i < 8; i++) {
      const host = new Laya.Sprite(); host.pos(55 + i % 4 * 240, 80 + Math.floor(i / 4) * 270);
      host.graphics.drawRect(0, 0, 165, 190, '#343b35', '#786947', 1); Laya.stage.addChild(host);
      const text = new Laya.Text(); text.pos(40, 30); text.fontSize = 24; text.color = '#e1bd76'; text.text = '未知'; host.addChild(text);
      const name = new Laya.Text(); name.text = `房间${i + 1}号`; name.fontSize = 17; name.color = '#ddd5c0'; name.pos(35, 135); host.addChild(name);
      const fm = { figureValue: 0, figureResList, currentFigure: { visible: true }, get Figure() { return this.figureValue; },
        setCurrentFigure(value) { this.currentFigure.texture = value; text.text = roles.get(value); }, layout() {}, SetFigure, getFigureSource };
      seats.push({ seat: { Figure: 0, PlayerInfo: { ClientId: 100 + i } }, figureManager: fm });
      rc.TabbleSeatInfos.datum.unshift({ SeatID: i, ClientId: 100 + i });
    }
    // Deliberately rotate native UI order: only account mapping may determine role.
    seats.push(seats.shift());
    const proxy = new Laya.EventDispatcher();
    proxy.AddEventListener = new Function(protocolName, 'return ({' + addEventListener + '}).AddEventListener')({ GetProtocolNameById: id => protocolNames[id] });
    proxy.AddEventListener(20508, rc, function clientTableInfoRep() {});
    proxy.AddEventListener(21208, rc, function ServerProxy_StartGame() {});
    const ctx = { scope, game: { getClass: () => null, getServerProxy: () => proxy, getSeatUIs: () => seats.slice(0, window.readySeats) } };
    ctx.native = Check.createPluginNative(ctx);
    window.identityCtx = ctx;
    window.runtime = Check.createIdentityHints(ctx);
    window.snapshot = { inGame: true, isReplay: false };
    window.readySeats = 4;
    runtime.update(snapshot, false);
  }, { method, figureSource, contextName, settingsName, menuName, addEventListener, protocolName, protocolNames, rebelSubFigure });
  assert.deepEqual(await page.evaluate(() => seats.map(s => s.figureManager.Figure)), [2, 2, 4, 3, 0, 0, 0, 0]);
  await page.evaluate(() => { rc.TabbleSeatInfos.datum.length = 4; readySeats = 8; runtime.update(snapshot, false); });
  assert.deepEqual(await page.evaluate(() => seats.map(s => s.figureManager.Figure)), [2, 2, 4, 3, 3, 3, 3, 1]);
  await page.evaluate(() => seats[1].figureManager.SetFigure(0));
  assert.equal(await page.evaluate(() => seats[1].figureManager.Figure), 2, 'native opening refresh restores the hint');
  await page.screenshot({ path: `${out}/identity-native-filled.png` });
  await page.evaluate(() => { runtime.update(snapshot, false); seats[0].figureManager.SetFigure(4); runtime.update(snapshot, false); });
  assert.equal(await page.evaluate(() => seats[0].figureManager.Figure), 4);
  await page.evaluate(() => runtime.update(snapshot, true));
  assert.deepEqual(await page.evaluate(() => seats.map(s => s.figureManager.Figure)), [4, 0, 0, 0, 0, 0, 0, 0]);
  await page.evaluate(() => { readySeats = 8; runtime.update(snapshot, false); scope.dispose(); scope.dispose(); });
  assert.deepEqual(await page.evaluate(() => seats.map(s => s.figureManager.Figure)), [4, 0, 0, 0, 0, 0, 0, 0]);
  await page.screenshot({ path: `${out}/identity-native-disposed.png` });
  await page.evaluate(() => {
    identityCtx.game.getClass = name => name === 'GameContext' ? figureContext : null;
    rc.TableId = 602200001;
    rc.TabbleSeatInfos.datum = Array.from({ length: 8 }, (_, i) => ({ SeatID: 7 - i, ClientId: 107 - i }));
    for (const { figureManager } of seats) figureManager.SetFigure(0);
    const specialScope = new Check.ResourceScope();
    window.specialScope = specialScope;
    window.specialRuntime = Check.createIdentityHints({ ...identityCtx, scope: specialScope });
    specialRuntime.update(snapshot, false);
  });
  const textures = () => page.evaluate(() => seats.map(s => s.figureManager.currentFigure.texture));
  assert.deepEqual(await textures(), Array(8).fill('figure_m_0'), 'ordinary Supreme leaves identities unknown');
  await page.evaluate(() => { figureContext.IsSpecialFigure = rc.TableSetting.isHiddenCurrents = true; specialRuntime.update(snapshot, false); });
  assert.deepEqual(await textures(), Array(8).fill('figure_m_0'), 'Dark Currents in Supreme leaves identities unknown');
  await page.screenshot({ path: `${out}/identity-supreme-unmarked.png` });
  const expectedRoles = ['figure_2', 'figure_2', 'figure_4', 'figure_3', 'figure_3', 'figure_3', 'figure_3', 'figure_1'];
  for (const table of [307300001, 307400001]) for (const rule of [5, 6, 7]) {
    await page.evaluate(([table, rule]) => {
      rc.TableId = table;
      rc.TableSetting = { RandMode: rule, isHiddenCurrents: false };
      figureContext.IsSpecialFigure = false;
      specialRuntime.update(snapshot, false);
    }, [table, rule]);
    assert.deepEqual(await textures(), expectedRoles);
    await page.evaluate(() => {
      rc.TableSetting.isHiddenCurrents = true;
      seats[0].figureManager.SetFigure(0);
    });
    assert.equal((await textures())[0], 'figure_m_0', 'no stale hint during native refresh');
    await page.evaluate(() => {
      figureContext.IsSpecialFigure = true;
      specialRuntime.update(snapshot, false);
      specialRuntime.update(snapshot, false);
    });
    assert.deepEqual(await textures(), Array(8).fill('figure_m_0'), 'Dark Currents overrides all custom rules');
  }
  await page.evaluate(() => {
    figureContext.IsSpecialFigure = rc.TableSetting.isHiddenCurrents = false;
    specialRuntime.update(snapshot, false);
  });
  assert.deepEqual(await textures(), expectedRoles);
  await page.evaluate(id => { figureContext.IsSpecialFigure = true; seats[3].figureManager.SetFigure(3, id); }, rebelSubFigure);
  assert.deepEqual((await textures()).slice(3, 5), [`figure_special_${rebelSubFigure}`, 'figure_3']);
  await page.evaluate(() => { specialRuntime.update(snapshot, false); });
  assert.deepEqual(await textures(), Array.from({ length: 8 }, (_, i) => i === 3 ? `figure_special_${rebelSubFigure}` : 'figure_m_0'));
  await page.screenshot({ path: `${out}/identity-dark-currents.png` });
  await page.evaluate(() => { figureContext.IsSpecialFigure = false; specialRuntime.update(snapshot, false); });
  assert.deepEqual((await textures()).slice(3, 5), [`figure_special_${rebelSubFigure}`, 'figure_3']);
  await page.evaluate(() => { rc.TableSetting.RandMode = 1; specialRuntime.update(snapshot, false); });
  assert.deepEqual(await textures(), Array.from({ length: 8 }, (_, i) => i === 3 ? `figure_special_${rebelSubFigure}` : 'figure_m_0'));
  await page.evaluate(() => specialScope.dispose());
  assert.deepEqual((await textures()).slice(3, 5), [`figure_special_${rebelSubFigure}`, 'figure_m_0']);
  await page.evaluate(({ updatePlayerName, nameContext, setNameVisible }) => {
    Laya.stage.removeChildren();
    const scope = new Check.ResourceScope(), mode = { ModeID: 74, IsHideUserInfo: false };
    const game = { GetModeVO: () => mode };
    const UpdatePlayerName = new Function(nameContext, 'return ({' + updatePlayerName + '}).UpdatePlayerName')(game);
    const SetPlayNameVisible = new Function('return ({' + setNameVisible + '}).SetPlayNameVisible')();
    class NativeText extends Laya.Text {
      static Create(container, value, size, color) {
        const text = new NativeText();
        text.text = value; text.font = 'Microsoft YaHei'; text.fontSize = size; text.color = color;
        text.valign = 'middle'; text.visible = false;
        container.addChild(text);
        return text;
      }
      clear() { this.destroy(); }
    }
    const players = [
      { ClientId: 1234567890, UserLevel: 188, ShowName: '青梅煮酒' },
      { ClientId: 2100876543, UserLevel: 20, ShowName: '山有扶苏' },
      { ClientId: 4000000001, UserLevel: 100, ShowName: '普通小杀', IsRobot: true },
      { ClientId: 41, UserLevel: 1, ShowName: '我方座位' },
    ];
    const table = players.map((PlayerInfo, index) => {
      const width = index === 1 ? 112 : 146;
      const host = new Laya.Sprite();
      host.pos(92 + 220 * index, 170);
      host.graphics.drawRect(0, 0, width, 172, '#39362e', '#987e55', 1);
      Laya.stage.addChild(host);
      let visible = true;
      const top = {
        textSprite: new Laya.Sprite(), textVisible: true, playerNameVisible: true,
        get visible() { return visible; },
        set visible(value) { visible = value; this.SetPlayNameVisible(this.playerNameVisible); },
        getPlayNameSize: () => width < 120 ? 11 : 12,
        createPlayerNameBg() {
          if (this.playerNameBg) return;
          const bg = this.playerNameBg = new Laya.Sprite();
          bg.width = width; bg.height = 17;
          bg.graphics.drawRect(0, 0, 1, 1, '#201e19', null, 0, true);
          host.addChildAt(bg, 0);
        },
        createPlayerName() {
          this.playerNameTxt ||= NativeText.Create(this.textSprite, '', 12, '#ffffff');
          if (index !== 3) this.playerLevelTxt ||= NativeText.Create(this.textSprite, '', 11, '#ffffff');
        },
        UpdatePlayerName, SetPlayNameVisible,
        layout() {
          const { playerNameBg: bg, playerLevelTxt: level, playerNameTxt: name } = this;
          if (!bg || !name) return;
          name.height = level ? 17 : bg.height;
          if (level) { level.fontSize = 11; level.pos(19, 0); level.height = 17; }
          name.pos(level ? level.x + level.textWidth + 5 : 0, 0);
        },
      };
      host.addChild(top.textSprite);
      const figureManager = new Laya.Sprite();
      figureManager.pos(width - 32, 14); figureManager.size(30, 24);
      figureManager.graphics.drawRect(0, 0, 30, 24, '#614638', '#b67b55', 1);
      const role = NativeText.Create(figureManager, ['忠', '反', '反', '主'][index], 14, '#ffe2ab');
      role.pos(8, 4); role.visible = true;
      host.addChild(figureManager);
      if (index !== 2) { top.createPlayerNameBg(); top.createPlayerName(); top.UpdatePlayerName(PlayerInfo); top.layout(); }
      return { seat: { PlayerInfo, IsFull: true }, otherTopManager: top, figureManager };
    });
    let paint, selfSource = 'ui';
    const ctx = { scope, window, game: { getClass: () => game,
      getSelfSeatUI: () => selfSource === 'ui' ? table[3] : undefined,
      getSelf: () => selfSource === 'account' ? players[3] : undefined,
    }, themes: { current: { tokens: {} } },
      ui: { nativeTheme: { watch(fn) { paint = fn; return () => { paint = null; }; } } } };
    const strip = Check.createSeatLabels(ctx), snapshot = { inGame: true };
    const update = (rows = table) => strip.update(snapshot, mode.ModeID, rows);
    update();
    window.seatStrip = {
      values: () => table.map(({ otherTopManager: t }) => {
        const name = t.playerNameTxt, level = t.playerLevelTxt, robot = t.textSprite.getChildByName('sgs-seat-robot');
        return { name: name?.visible ? name.text : null, level: level?.visible ? level.text : null, robot: robot?.visible || false,
          nativeLayout: !level?.visible || (level.x === 19 && level.y === 0 && name.y === 0
            && name.x === level.x + level.textWidth + 5 && level.height === 17),
          height: t.playerNameBg?.height ?? null };
      }),
      layout: () => table.forEach(({ otherTopManager: top }) => top.layout()),
      refresh: () => table.forEach(({ seat, otherTopManager: top }) => top.UpdatePlayerName(seat.PlayerInfo)),
      level(value) { players[1].UserLevel = value; update(); },
      hiddenName() {
        table[0].otherTopManager.playerNameTxt.visible = false;
        table[0].otherTopManager.playerLevelTxt.visible = false;
        update();
      },
      self(source) { selfSource = source; table[3].seat.IsSelf = source === 'seat'; update(); },
      selfNative: () => table[3].otherTopManager.UpdatePlayerName === UpdatePlayerName && !table[3].otherTopManager.playerLevelTxt,
      botVisible(value) { table[2].otherTopManager.visible = value; },
      replace() { table[1].seat.PlayerInfo = { ClientId: 1000000037, ShowName: '新玩家' }; update(); },
      anonymize(value) { mode.IsHideUserInfo = value; game.IsFilterUserInfo = value; update(); },
      theme(color, scheme) { ctx.themes.current.tokens.scheme = scheme; paint({ accent: color }); },
      stop() { scope.dispose(); },
      released: () => !paint && table.every(({ otherTopManager: t }) => t.UpdatePlayerName === UpdatePlayerName)
        && !table[2].otherTopManager.playerNameBg && !table[3].otherTopManager.playerLevelTxt,
    };
  }, { updatePlayerName, nameContext, setNameVisible });
  const values = () => page.evaluate(() => seatStrip.values());
  const first = await values();
  assert.deepEqual(first.map(row => row.level), ['Lv188', 'Lv20', null, null]);
  assert.deepEqual(first.map(row => row.name), ['青梅煮酒', '山有扶苏', null, '我方座位']);
  assert.ok(first.every(row => row.nativeLayout && row.height === 17) && first[2].robot);
  for (const source of ['ui', 'seat', 'account']) {
    assert.ok(await page.evaluate(source => { seatStrip.self(source); return seatStrip.selfNative(); }, source),
      'the local seat remains native when identified by ' + source);
  }
  await page.evaluate(() => seatStrip.hiddenName());
  assert.deepEqual(await values(), first, 'native name strip restored without a separate row');
  await page.evaluate(() => { seatStrip.refresh(); seatStrip.layout(); seatStrip.botVisible(false); });
  assert.equal((await values())[2].robot, false);
  await page.evaluate(() => { seatStrip.botVisible(true); seatStrip.level(200); });
  assert.equal((await values())[1].level, 'Lv200');
  assert.ok((await values())[2].robot);
  await page.screenshot({ path: `${out}/seat-labels-native.png` });
  await page.evaluate(() => { seatStrip.theme('#77521d', 'light'); seatStrip.replace(); });
  assert.equal((await values())[1].name, '新玩家', 'seat reuse follows the new player');
  await page.screenshot({ path: `${out}/seat-labels-native-light.png` });
  await page.evaluate(() => seatStrip.anonymize(true));
  assert.equal((await values()).some(row => row.level || row.robot), false);
  await page.evaluate(() => { seatStrip.anonymize(false); seatStrip.stop(); });
  assert.ok(await page.evaluate(() => seatStrip.released()));
  assert.deepEqual((await values()).map(row => row.level), ['Lv188', 'Lvundefined', null, null]);
  await writeFile(`${out}/seat-labels-native-report.json`, JSON.stringify({ passed: true, checks: [
    'native name and level in one row at 112/146px', 'own seat stays native via seat UI, seat flag, and account',
    'late levels and seat reuse', 'robot icon without changing strip height', 'native layout and visibility refresh',
    'anonymous mode', 'scope cleanup',
  ], liveServer: false }, null, 2));
  await page.evaluate(({ drawStatus, statusType, labelType, flagContext, otherLabels, statusClass, flagsType, serverClock }) => {
    Laya.stage.removeChildren();
    const scope = new Check.ResourceScope(), mode = { IsShowTuoGuan: false };
    const game = { GetModeVO: () => mode, SelfSeatIndex: 0 };
    const flags = Object.fromEntries(['normal', 'trusteeship', 'leave', 'escape', 'disconnect', 'escape_dead',
      'HostIntelligence', 'escape_no_punish', 'ServerTrusteeship'].map((key, index) => ['gsuserstate_'+key, index+1]));
    class BaseStatus {
      static DATA_PLAYSER_ONLINE_STATUS = 600;
      constructor(seat) { this.seat = seat; }
      get ID() { return this.stateId; }
      get NeedLayout() { return true; }
      get Opened() { return this.Value > 0; }
      Close() { this.Value = 0; }
    }
    class TextStatus extends Laya.Text {
      textField = { _innerHTML: '' };
      SetSeatState(_seat, state) {
        this.text = this.textField._innerHTML = state.ShowText;
        this.color = '#ffefad'; this.fontSize = 22;
      }
    }
    const NativeStatus = new Function(statusType, flagsType, flagContext, serverClock, 'return (' + statusClass + ')')(
      BaseStatus, flags, game, { I: () => ({ ServerTime: 1 }) });
    const updateSeatState = new Function(statusType, labelType, flagContext, ...otherLabels,
      'return ({' + drawStatus + '}).updateSeatState')(BaseStatus, TextStatus, game, ...otherLabels.map(() => class {}));
    const table = Array.from({ length: 5 }, (_, Index) => {
      const seat = { Index, IsSelf: Index === 0, IsDead: Index === 3 };
      const state = new NativeStatus(seat);
      seat.SeatStateDic = { getNumberKey: id => id === 600 ? state : null };
      const stateContainer = new Laya.Sprite();
      stateContainer.pos(70 + Index * 180, 190);
      Laya.stage.addChild(stateContainer);
      const caption = new Laya.Text();
      caption.text = `${Index + 1} 号座位`; caption.fontSize = 20; caption.color = '#ffffff';
      caption.pos(0, -40); stateContainer.addChild(caption);
      const labels = new Map();
      const ui = { seat, state, stateContainer, stateCardState: [], updateSeatState, seatStateDict: {
        get: key => labels.get(key), has: key => labels.has(key),
        add: (key, label) => labels.set(key, label), del: key => labels.delete(key),
      }, layoutStateIcons() {} };
      return ui;
    });
    const proxy = new Laya.EventDispatcher();
    proxy.on('MsgPlayerFlagChange', {}, ({ seat, flag }) => {
      const ui = table[seat];
      ui.state.Value = flag < 2 ? 0 : flag;
      if (ui.state.NeedShow) ui.updateSeatState(ui.state);
    });
    let enabled = true, snapshot = { inGame: true }, seatUIs = table;
    const ctx = { scope, game: {
      getClass: () => null, getSelf: () => ({ ClientId: 1, NickName: 'self' }), getServerProxy: () => proxy,
      getSeatUIs: () => seatUIs, getSelfSeatUI: () => table[0],
    } };
    ctx.native = Check.createPluginNative(ctx);
    const runtime = Check.createTrusteeshipLabels(ctx, () => enabled, () => runtime.update(snapshot));
    window.trusteeCheck = {
      flag(seat, flag) { proxy.event('MsgPlayerFlagChange', { seat, flag }); },
      labels: () => table.map(ui => ui.seatStateDict.get(ui.state)?.text ?? null),
      value: seat => table[seat].state.Value,
      toggle(value) { enabled = value; runtime.update(snapshot); },
      changeMode(value) { mode.IsShowTuoGuan = value; },
      switchScene(value, uis = table) { snapshot = value; seatUIs = uis; runtime.update(snapshot); },
      dispose() { scope.dispose(); },
    };
  }, { drawStatus, statusType, labelType, flagContext, otherLabels, statusClass, flagsType, serverClock });
  await page.evaluate(() => {
    trusteeCheck.flag(0, 7);
    trusteeCheck.flag(1, 2);
    trusteeCheck.flag(2, 7);
    trusteeCheck.flag(3, 9);
    trusteeCheck.flag(4, 5);
  });
  const labels = () => page.evaluate(() => trusteeCheck.labels());
  const threeLabels = ['托管', '托管', '托管', null, '断线'];
  await page.waitForFunction(expected => JSON.stringify(trusteeCheck.labels()) === JSON.stringify(expected), threeLabels);
  await page.screenshot({ path: `${out}/trusteeship-native.png` });
  await page.evaluate(() => trusteeCheck.toggle(false));
  assert.deepEqual(await labels(), ['托管', null, null, null, '断线']);
  assert.equal(await page.evaluate(() => trusteeCheck.value(1)), 2, 'turning off never changes the native seat state');
  await page.evaluate(() => trusteeCheck.toggle(true));
  assert.deepEqual(await labels(), threeLabels, 'an existing trustee is visible immediately on enable');
  await page.evaluate(() => { trusteeCheck.flag(1, 5); trusteeCheck.flag(2, 1); });
  assert.deepEqual(await labels(), ['托管', '断线', null, null, '断线']);
  await page.evaluate(() => {
    trusteeCheck.changeMode(true); trusteeCheck.flag(2, 7); trusteeCheck.toggle(false);
  });
  assert.deepEqual(await labels(), ['托管', '断线', '托管', null, '断线'], 'native mode display survives disabling the option');
  await page.evaluate(() => {
    trusteeCheck.flag(2, 1);
    trusteeCheck.changeMode(false); trusteeCheck.toggle(true); trusteeCheck.flag(4, 9);
  });
  await page.waitForFunction(() => trusteeCheck.labels()[4] === '托管');
  await page.evaluate(() => { trusteeCheck.flag(4, 5); trusteeCheck.flag(4, 9); });
  await page.waitForFunction(() => trusteeCheck.labels()[4] === '托管');
  await page.evaluate(() => trusteeCheck.switchScene({ inGame: true, isReplay: true }));
  assert.deepEqual(await labels(), ['托管', '断线', null, null, null], 'replay cleanup keeps native labels');
  await page.evaluate(() => trusteeCheck.switchScene({ inGame: true }));
  assert.equal((await labels())[4], '托管');
  await page.evaluate(() => trusteeCheck.switchScene({ inGame: true }, []));
  assert.equal((await labels())[4], null, 'removed seats are cleaned up');
  await page.evaluate(() => { trusteeCheck.switchScene({ inGame: true }); trusteeCheck.dispose(); });
  assert.deepEqual(await labels(), ['托管', '断线', null, null, null], 'disposal only removes plugin labels');
  await writeFile(`${out}/trusteeship-native-report.json`, JSON.stringify({ passed: true,
    checks: ['incoming native seat statuses', 'original visibility and text', 'settings toggles', 'live state changes',
      'replay and seat cleanup', 'native self and disconnect labels preserved', 'scope disposal'], liveServer: false }, null, 2));
  assert.deepEqual(errors, []);
  await writeFile(`${out}/identity-native-report.json`, JSON.stringify({ passed: true, errors, liveServer: false, source: 'client-static/sgsGame_a.js figure manager SetFigure and getFigureSource', checks: ['real Laya renderer', 'native SetFigure replay', 'closed-over controller recovery', 'mode from native table ID', 'shuffled waiting seats and rotated battle seats matched by account', 'seats load incrementally and verified roles persist after waiting roster shrinks', 'unknown icon restored synchronously after opening refresh', 'official update retained', 'gap clears owned UI', 'idempotent disposal', 'Supreme never gets hints, with or without Dark Currents', 'practice modes 73/74 with rules 5/6/7 only outside Dark Currents', 'Dark Currents blocks zero refresh before next tick', 'native special mode and random Identity Practice clear hints and preserve revealed sub-figures'] }, null, 2));
  console.log('Player info Laya checks passed.');
} finally { await browser.close(); }
