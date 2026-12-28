import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { manifest } from '../src/plugins/play-assist/index.js';

const output = resolve('test-results/peixiu/subtle');
const client = await readFile(process.env.SGS_CLASSIC_SOURCE || 'test-results/reference/client-static/sgsGame_a.js', 'utf8');
const hitStart = client.indexOf('getTextureByPosition(t,i){let s=null');
const hitEnd = client.indexOf('UpdateTweenPos(t)', hitStart);
assert.ok(hitStart >= 0 && hitEnd > hitStart, 'classic flat card hit testing is present in the cached client');
const nativeHitTest = client.slice(hitStart, hitEnd);
const laya = process.env.SGS_LAYA_CORE || resolve('../小抄屏蔽服务器/公告语料整理/临时/laya.core.min.js');
const bundle = (await build({
  stdin: { contents: [
    "export { default as plugin } from './src/plugins/play-assist/index.js';",
    "export { ResourceScope } from './src/core/resources.js';",
    "export { createNativeTheme } from './src/ui/native-theme.js';",
    "export { mountPluginUI } from './src/ui/plugin-ui.js';",
  ].join('\n'), resolveDir: process.cwd() },
  bundle: true, write: false, format: 'iife', globalName: 'PeixiuFixture',
})).outputFiles[0].text;
const checks = [], errors = [];
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });

async function setup(options, jizhou = false, classic = false, qinzhou = false) {
  const context = await browser.newContext(options);
  await context.routeWebSocket('**/*', socket => socket.close());
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.setContent('<meta name="viewport" content="width=device-width, initial-scale=1"><body style="margin:0;background:#101918"><div data-sgs-toolbox="core"></div><aside id="assist-options" style="position:fixed;top:0;left:0;z-index:100;width:248px;background:#201e1a" hidden></aside></body>');
  await page.addScriptTag({ path: laya });
  await page.addScriptTag({ content: bundle });
  await page.evaluate(({ nativeMethod, jizhou, classic, qinzhou }) => {
    Laya.init(1320, 760);
    const stage = Laya.stage;
    stage.scaleMode = Laya.Stage.SCALE_SHOWALL;
    stage.alignH = Laya.Stage.ALIGN_CENTER;
    stage.alignV = Laya.Stage.ALIGN_MIDDLE;
    stage.bgColor = '#223434';
    const font = 'Microsoft YaHei';
    function sprite(parent, name, x, y, width, height, color) {
      const node = new Laya.Sprite();
      node.name = name; node.pos(x, y); node.size(width, height);
      if (color) node.graphics.drawRect(0, 0, width, height, color);
      parent.addChild(node);
      return node;
    }
    function text(parent, value, x, y, size, color) {
      const item = new Laya.Text();
      Object.assign(item, { text: value, font, fontSize: size, color, mouseEnabled: false });
      item.pos(x, y); parent.addChild(item);
      return item;
    }
    const layer = sprite(stage, 'BackgroundLayer', 0, 0, 1320, 760); layer.layerOrder = 1;
    const map = sprite(layer, 'PeiXiuMapBackground', 0, 0, 1320, 760);
    const eightSeats = jizhou || qinzhou;
    const tableWidth = classic ? 1080 : eightSeats ? 1220 : 1320;
    map.getTableViewportWidth = () => tableWidth;
    map.scrollEffect = eightSeats ? sprite(map, 'scrollEffect', 18, 70, 1180, 556, '#8c7355')
      : sprite(map, 'scrollEffect', 246, 156, 828, 384, '#8c7355');
    map.panel = eightSeats ? sprite(map, 'panel', 44, 154, 1090, 450, '#b69d73')
      : sprite(map, 'panel', 282, 189, 756, 322, '#b69d73');
    const cellWidth = eightSeats ? 146 : 132, cellHeight = qinzhou ? 50 : jizhou ? 48 : 43;
    const boardX = eightSeats ? 250 : 334, boardY = eightSeats ? 245 : 230;
    const mapLayers = ['boardLayer', 'selfLayer', 'boardEffectLayer'].map(name => {
      const root = sprite(map, name, boardX, boardY, cellWidth * 5, cellHeight * 5);
      map[name] = root;
      root.skewX = -10;
      return root;
    });
    map.layoutLayerRoots = function () {
      for (const root of mapLayers) root.pos(boardX, boardY);
    };
    map.boardRoot = sprite(map.boardLayer, 'boardRoot', 0, 0, cellWidth * 5, cellHeight * 5);
    map.cityNameRoot = sprite(map.boardLayer, 'cityNameRoot', eightSeats ? -56 : -34, 228 - boardY, 29, 42, '#5b3830');
    text(map.cityNameRoot, qinzhou ? '秦' : jizhou ? '冀' : '梁', 5, 7, 21, '#ffe8b5');
    const cells = qinzhou ? Array.from({ length: 25 }, (_, index) => index + 1)
      : jizhou ? [7, 8, 9, 11, 12, 13, 14, 17, 18, 19, 20, 23] : [3, 4, 7, 8, 9, 12, 13, 14, 18, 19, 20, 24];
    const mapConfig = { Cells: cells, PreCell: 13, name: qinzhou ? '秦州' : jizhou ? '冀州' : '梁州',
      SpecialCells: (qinzhou ? [[11, 1, 1], [15, 1, 2]]
        : jizhou ? [[17, 3, 2, 1], [11, 1, 1], [19, 2, 1], [9, 1, 2]] : [[4, 3, 4, 3], [12, 2, 1], [8, 1, 1], [20, 1, 2]])
        .map(([CellID, EffectID, Param1, Param2]) => ({ CellID, EffectID, Param1, Param2 })),
      RewardCells: (qinzhou ? [[11], [15]] : jizhou ? [[9, 16], [11, 48], [17, 17], [19, 15], [26, 18]]
        : [[4, 42], [8, 22], [12, 45], [20, 46], [26, 43]]).map(([CellID, RewardID]) => ({ CellID, RewardID })),
    };
    map.boardCellSlots = Array.from({ length: 25 }, (_, index) => {
      const node = sprite(map.boardRoot, 'cell-' + (index + 1),
        (index % 5) * cellWidth, Math.floor(index / 5) * cellHeight, cellWidth - 3, cellHeight - 3);
      node.visible = cells.includes(index + 1);
      return node;
    });
    if (qinzhou) {
      const marker = sprite(map.selfLayer, 'currentMarker', 2 * cellWidth + 58, 2 * cellHeight + 7, 30, 30);
      marker.graphics.drawCircle(15, 15, 13, '#376c56', '#fff3cb', 2);
      for (const cell of [11, 15]) {
        const tile = map.boardCellSlots[cell - 1];
        text(map.boardEffectLayer, '◆', tile.x + 61, tile.y + 11, 23, '#854828');
      }
    }
    function updateMap(currentPos, drawnCells) {
      map.mapState = { mapId: qinzhou ? 9 : jizhou ? 4 : 11, currentPos, drawnCells, mapConfig };
      for (const id of cells) {
        const tile = map.boardCellSlots[id - 1];
        const color = id === currentPos ? '#729875' : drawnCells.includes(id) ? '#cbb486'
          : mapConfig.RewardCells.some(city => city.CellID === id) ? '#d3a268' : '#e9d7ac';
        tile.graphics.clear();
        tile.graphics.drawRect(0, 0, tile.width, tile.height, color, '#8a6a47', 1);
      }
    }
    updateMap(13, []);
    const scene = sprite(stage, 'TableGameScene', 0, 0, 1320, 760);
    const avatars = eightSeats ? [
      [290, 8, '#78604c'], [506, 8, '#5b7050'], [722, 8, '#6b5054'],
      [0, 122, '#674244'], [0, 326, '#656152'], [1038, 122, '#565349'], [1038, 326, '#657050'],
    ].map(([x, y, color], index) => {
      const portrait = sprite(scene, 'seat-' + (index + 1), x, y, 168, 184, color);
      portrait.graphics.drawRect(0, 0, portrait.width, portrait.height, null, '#d4b587', 2);
      return portrait;
    }) : [];
    scene.seatContainer = { seatUIs: avatars.map(seatAvatar => ({ seatAvatar })) };
    const windowLayer = sprite(stage, 'WindowLayer', 0, 0, 1320, 760);
    windowLayer.layerOrder = 4;
    const self = sprite(scene, 'self', 0, 0, 1320, 760);
    scene.SelfSeatUi = self;
    self.seat = { IsSelf: true, IsDead: false, InOwnRound2: true, HasSkill: id => id === 4021 };
    const bar = classic ? sprite(self, 'buttonBar', 75, 530, tableWidth - 150, 80)
      : sprite(self, 'buttonBar', 0, 0, 1320, 760);
    if (classic) bar.SetActualSize = () => {};
    const okX = classic ? bar.width / 2 - 40 : 594;
    const okY = classic ? 40 : qinzhou ? 625 : jizhou ? 591 : 551;
    const ok = sprite(bar, 'btnOK', okX, okY, 80, 43, '#267065');
    const cancel = sprite(bar, 'btnCancel', ok.x + 114, ok.y, 80, 43, '#354340');
    text(ok, '确定', 20, 8, 20, '#fff3cb'); text(cancel, '取消', 20, 8, 20, '#fff3cb');
    bar.txtOptMsg = sprite(bar, 'action-prompt', classic ? 392 : 467, classic ? -12 : qinzhou ? 578 : jizhou ? 540 : 496, 310, 24);
    text(bar.txtOptMsg, '出牌阶段，请选择一张卡牌', 0, 1, 20, '#fff3cb');
    self.countdownTimer = classic ? sprite(self, 'countdown', 345, 550, 390, 12, '#9f352b')
      : sprite(self, 'countdown', 416, qinzhou ? 610 : jizhou ? 575 : 532, 390, 9, '#9f352b');
    const extraButtons = [];
    if (qinzhou) {
      const finish = sprite(bar, 'btnEnd', cancel.x + 114, ok.y, 80, 43, '#354340');
      text(finish, '结束', 20, 8, 20, '#fff3cb');
      const sort = sprite(bar, 'sort-cards', 182, 661, 96, 30, '#354340');
      text(sort, '整理手牌', 14, 5, 16, '#fff3cb');
      extraButtons.push(finish, sort);
    }
    let confirms = 0;
    ok.on('click', ok, () => confirms++);
    bar.btns = [ok, cancel, ...extraButtons].map(node => ({
      name: node.name, width: node.width, height: node.height, x: node.x, y: node.y,
      get visible() { return node.visible; },
    }));
    self.getButtonBar = () => bar;
    const handY = classic ? 591 : qinzhou ? 672 : 620;
    const hand = sprite(self, 'cardContainer', 0, handY, 1320, 760 - handY);
    hand.NORMAL_Y = classic ? 32 : 19;
    hand.SELECTED_Y = classic ? 15 : 10;
    hand.mouseThrough = true;
    self.cardContainer = hand;
    hand.cardUis = []; hand.equipCardUis = []; hand.textureList = [];
    hand.areChoosingCard = true; hand.selectCardContext = { Skill: { SkillId: 4023 } };
    hand.getTextureByPosition = new Function('Laya', 'return ({' + nativeMethod + '}).getTextureByPosition')(Laya);
    // The classic flat renderer resolves overlapping cards in reverse texture order on click.
    hand.graphics.drawRect(0, 0, hand.width, hand.height, '#1c2a27');
    hand.mouseThrough = false;
    hand.on('click', hand, event => hand.getTextureByPosition(event.stageX, event.stageY)?.ui.CardUI_Click(null));
    const cardMeta = new Map();
    function addCard(id, suit, name, x, y, equipped = false, number = 1, type = 0) {
      const width = equipped ? 116 : 83, height = equipped ? 29 : qinzhou ? 69 : 108;
      const visual = sprite(hand, name, x, y, width, height, equipped ? '#7b6d52' : '#e9d9b4');
      const symbols = ['', '♥', '♦', '♠', '♣'];
      const rank = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'][number - 1];
      text(visual, symbols[suit] + rank, 7, 4, equipped ? 16 : 20, suit <= 2 ? '#a72728' : '#2c2a26');
      text(visual, name, equipped ? 40 : 9, equipped ? 5 : 45, equipped ? 15 : 16, equipped ? '#fff3cb' : '#31271d');
      const ui = {
        Card: { CardId: id, FlowerOnSeat: suit, CardName: name, CardNumber: number,
          IsEquipCard: equipped || [3, 4, 5, 6, 7].includes(type), Type: type, Selected: false },
        Activated: true, clicks: 0,
        CardUI_Click() {
          this.clicks++;
          this.Card.Selected = !this.Card.Selected;
          visual.y = y - Number(this.Card.Selected) * (hand.NORMAL_Y - hand.SELECTED_Y);
        },
      };
      const face = { ui, mouseEnabled: true, renderVisible: true, render: hand, renderX: x,
        get renderY() { return visual.y; }, renderWidth: width, renderHeight: height, alpha: 1 };
      ui.bmpFace = face;
      hand.textureList.push(face);
      (equipped ? hand.equipCardUis : hand.cardUis).push(ui);
      cardMeta.set(id, { name, number });
      return ui;
    }
    addCard(10, 1, '火杀', 316, hand.NORMAL_Y, false, 9);
    addCard(11, 1, '桃', 379, hand.NORMAL_Y, false, 7);
    addCard(12, 1, '闪', 442, hand.NORMAL_Y, false, 12);
    addCard(13, 3, '过河拆桥', 505, hand.NORMAL_Y, false, 4, 1);
    addCard(14, 4, '冰杀', 568, hand.NORMAL_Y, false, 6);
    addCard(15, 2, '酒', 631, hand.NORMAL_Y);
    addCard(20, 1, '赤兔', 135, 45, true, 5, 6);
    addCard(21, 2, '方天画戟', 135, 77, true, 12, 3);
    let currentScene = scene, replay = false, slashLeft = null;
    const scope = new PeixiuFixture.ResourceScope();
    const themeListeners = new Set();
    const preferences = new Map([['autoConfirm', true]]);
    const dispatcher = new Laya.EventDispatcher();
    const themes = { current: { tokens: {} },
      subscribe(callback) { themeListeners.add(callback); return () => themeListeners.delete(callback); } };
    const context = { window, document, scope };
    const options = document.getElementById('assist-options');
    const hiddenPanels = new Set();
    const ui = { ...PeixiuFixture.mountPluginUI(context, () => context),
      registerViewportWarning() {
        const panel = {};
        return hidden => { if (hidden) hiddenPanels.add(panel); else hiddenPanels.delete(panel); };
      },
      nativeTheme: PeixiuFixture.createNativeTheme({ themes, window, scope }),
      registerPanel(panel) { scope.add(panel.render(options)); },
    };
    scope.add(PeixiuFixture.plugin.activate({ ...context, ui,
      settings: { get: (key, fallback) => preferences.get(key) ?? fallback, set: (key, value) => preferences.set(key, value) },
      game: { getScene: () => currentScene, getDispatcher: () => dispatcher, getSnapshot: () => ({ inGame: !!currentScene, isReplay: replay }),
        getClass: () => ({ IsViewerOrReplay: () => replay }), isReplay: () => replay,
        getRemainingSlash: () => slashLeft, getCardMeta: id => cardMeta.get(id) },
    }));
    window.fixture = {
      map, updateMap, hand, ok, bar, scene, self, scope, windowLayer, hiddenPanels, dispatcher,
      get confirms() { return confirms; },
      boardY,
      mapLayerYs: () => mapLayers.map(root => root.y),
      moveMiddlePortrait(y) { avatars[1].y = y; },
      setScene(value) { currentScene = value ? scene : null; },
      setReplay(value) { replay = value; },
      setSlashLeft(value) { slashLeft = value; },
      startDeal() {
        if (!cardMeta.has(30)) {
          const slash = addCard(30, 3, '雷电杀', 694, hand.NORMAL_Y, false, 10);
          delete slash.Card.CardName;
          delete slash.Card.CardNumber;
          addCard(31, 2, '顺手牵羊', 757, hand.NORMAL_Y, false, 11, 1);
          addCard(32, 1, '诸葛连弩', 820, hand.NORMAL_Y, false, 13, 3).CanBeSelected = false;
        }
        for (const ui of [...hand.cardUis, ...hand.equipCardUis]) if (ui.Card.Selected) ui.CardUI_Click(null);
        self.seat.InDealRound = true;
        hand.selectCardContext = { Purpose: 'deal' };
        hand.areChoosingCard = true;
      },
      showOptions(value) { options.hidden = !value; },
      addCard,
      light() {
        themes.current.tokens = { scheme: 'light', bg: '#f6f1e5', text: '#28251b',
          surface: '#fffbef', accent: '#74501c', border: '#a29275', danger: '#9e262e' };
        for (const callback of themeListeners) callback();
      },
      point(x, y) {
        const rect = document.getElementById('layaCanvas').getBoundingClientRect();
        return { x: rect.left + x * rect.width / stage.width, y: rect.top + y * rect.height / stage.height };
      },
      bounds(node, x = 0, y = 0, width = node.width, height = node.height) {
        const corners = [[x, y], [x + width, y], [x, y + height], [x + width, y + height]].map(([a, b]) => {
          const global = node.localToGlobal(new Laya.Point(a, b));
          return this.point(global.x, global.y);
        });
        return { left: Math.min(...corners.map(p => p.x)), top: Math.min(...corners.map(p => p.y)),
          right: Math.max(...corners.map(p => p.x)), bottom: Math.max(...corners.map(p => p.y)) };
      },
      bareMapRect() { return this.bounds(map.scrollEffect); },
      routeGeometry() {
        const tiles = map.boardCellSlots.filter(node => node.visible).map(node => this.bounds(node));
        return {
          table: this.bounds(map, 0, 0, map.getTableViewportWidth(), map.height),
          board: { left: Math.min(...tiles.map(box => box.left)), right: Math.max(...tiles.map(box => box.right)),
            top: Math.min(...tiles.map(box => box.top)), bottom: Math.max(...tiles.map(box => box.bottom)) },
          obstacles: [...avatars, map.cityNameRoot, ok, cancel, bar.txtOptMsg, self.countdownTimer, ...extraButtons]
            .filter(node => node.visible).map(node => this.bounds(node))
            .concat(hand.textureList.map(face => this.bounds(hand, face.renderX, face.renderY, face.renderWidth, face.renderHeight))),
        };
      },
    };
  }, { nativeMethod: nativeHitTest, jizhou, classic, qinzhou });
  await page.locator('.routes').waitFor({ state: 'attached' });
  await page.locator('.suits').waitFor({ state: 'attached' });
  return { page, context };
}

const selected = page => page.evaluate(() => [...fixture.hand.cardUis, ...fixture.hand.equipCardUis]
  .filter(ui => ui.Card.Selected).map(ui => ui.Card.CardId));
const clickCount = page => page.evaluate(() => fixture.hand.cardUis.map(ui => ui.clicks));
const point = (page, x, y) => page.evaluate(([px, py]) => fixture.point(px, py), [x, y]);
const rightOn = async (page, x, y) => { const p = await point(page, x, y); await page.mouse.click(p.x, p.y, { button: 'right' }); };
const button = (page, suit) => page.locator(`[data-sgs-peixiu] button[data-suit="${suit}"]`);
async function setFont(page, offset) {
  await page.evaluate(value => document.querySelector('[data-sgs-toolbox="core"]').style.setProperty('--sgs-font-offset', value + 'px'), offset);
  await page.waitForFunction(size => {
    const item = document.querySelector('[data-sgs-peixiu]')?.shadowRoot.querySelector('.slot-suit');
    return item && getComputedStyle(item).fontSize === size + 'px';
  }, 15 + offset);
}
function intersects(a, b) {
  return a.x < b.right && a.x + a.width > b.left && a.y < b.bottom && a.y + a.height > b.top;
}
async function layout(page) {
  await page.locator('.routes').waitFor();
  await page.locator('.suits').waitFor();
  const { table, board, obstacles } = await page.evaluate(() => fixture.routeGeometry());
  const routes = await page.locator('.routes').boundingBox();
  const suits = await page.locator('.suits').boundingBox();
  const confirm = await page.evaluate(() => fixture.bounds(fixture.ok));
  assert.ok(routes && suits);
  assert.ok(!intersects(routes, board), 'routes are outside the visible native map cells');
  assert.deepEqual(obstacles.filter(box => intersects(routes, box)), [],
    `routes clear the portraits, controls, cards and region seal (${JSON.stringify(routes)})`);
  assert.ok(routes.x >= table.left && routes.x + routes.width <= table.right && routes.y >= 0
    && routes.y + routes.height <= page.viewportSize().height, 'routes stay within the visible game width and viewport');
  const inTable = routes.y >= table.top && routes.y + routes.height <= table.bottom;
  const gaps = [board.top - (routes.y + routes.height), routes.y - board.bottom,
    board.left - (routes.x + routes.width), routes.x - board.right];
  const gutterGaps = [table.top - (routes.y + routes.height), routes.y - table.bottom];
  assert.ok((inTable ? gaps : gutterGaps).some(gap => gap >= 7 && gap <= 10), 'routes dock to the visible grid or the edge of a letterboxed table');
  assert.ok(!intersects(suits, board), 'suit buttons are outside the visible map cells');
  assert.ok(obstacles.every(box => !intersects(suits, box)), 'suit buttons clear native portraits, cards and controls');
  assert.ok(!intersects(routes, confirm), 'routes are outside the native confirm button');
  assert.ok(suits.x + suits.width < confirm.left, 'suit buttons are to the left of the native confirm button');
  assert.ok(suits.y >= table.top && suits.x >= table.left
    && suits.x + suits.width <= table.right && suits.y + suits.height <= table.bottom,
  'suit buttons stay inside the visible table');
  assert.ok(!intersects(routes, { left: suits.x, top: suits.y, right: suits.x + suits.width, bottom: suits.y + suits.height }));
  assert.ok(await page.locator('.suits').evaluate(group => [...group.querySelectorAll('button')].every(button => {
    const { x, y, width, height } = button.getBoundingClientRect();
    return group.getRootNode().elementFromPoint(x + width / 2, y + height / 2) === button;
  })), 'every fixed suit button receives clicks at its center');
  assert.ok(await page.locator('.routes').evaluate(node => {
    const rows = [...node.querySelectorAll('li')];
    return rows.length > 0 && rows.every(row => row.querySelector('.route-status') && row.querySelector('.route-steps .slot'));
  }), 'every route shows its status and individual card steps during Caifeng');
  return { routes, board, suits };
}

async function detailedLayout(page, offset = 0, { above = false, centered = false, routeCount = 3 } = {}) {
  await page.locator('.routes .slot').first().waitFor();
  await setFont(page, offset);
  const { table, board, obstacles } = await page.evaluate(() => fixture.routeGeometry());
  const routes = page.locator('.routes');
  const bounds = await routes.boundingBox();
  assert.ok(bounds && bounds.x >= table.left - 1 && bounds.x + bounds.width <= table.right + 1
    && bounds.y >= 0 && bounds.y + bounds.height <= page.viewportSize().height + 1,
  'detailed routes stay within the table width and the visible viewport');
  if (above) assert.ok(bounds.y + bounds.height < board.top, 'detailed routes dock above the grid');
  if (above) {
    assert.ok(!intersects(bounds, board), 'the detailed panel stays clear of the grid');
    assert.ok(obstacles.every(box => !intersects(bounds, box)), 'detailed routes clear the portraits, controls and cards');
  }
  if (centered) assert.ok(Math.abs(bounds.x + bounds.width / 2 - (board.left + board.right) / 2) <= 1,
    'the detailed panel is centered over the visible grid');
  const rows = await routes.evaluate((node, fontOffset) => {
    const rect = node.getBoundingClientRect();
    const fits = node.scrollWidth <= node.clientWidth + 1;
    const textColor = getComputedStyle(node).color;
    const fitsAcross = (inner, outer) => inner.left >= outer.left - .5 && inner.right <= outer.right + .5;
    const rows = [...node.querySelectorAll('li')].map(row => {
      const head = row.querySelector('.route-head'), steps = row.querySelector('.route-steps');
      const number = head.querySelector('.route-no'), status = head.querySelector('.route-status');
      const headRect = head.getBoundingClientRect();
      const tops = [headRect.top];
      const labels = [...steps.querySelectorAll('.slot')].map(slot => {
        const box = slot.getBoundingClientRect();
        tops.push(box.top);
        const suit = slot.querySelector('.slot-suit'), rank = slot.querySelector('.slot-rank');
        const name = slot.querySelector('.slot-name'), missing = slot.classList.contains('missing');
        const separator = slot.previousElementSibling;
        const firstStep = slot.hasAttribute('data-first-step');
        const slotStyle = getComputedStyle(slot);
        const aligned = [...slot.children].every(part => {
          const partRect = part.getBoundingClientRect();
          return fitsAcross(partRect, box) && partRect.top >= box.top - .5 && partRect.bottom <= box.bottom + .5;
        }) && (!separator || Math.abs(separator.getBoundingClientRect().top + separator.getBoundingClientRect().height / 2
          - (box.top + box.height / 2)) < 1);
        const styled = getComputedStyle(suit).fontSize === `${15 + fontOffset}px`
          && (!rank || getComputedStyle(rank).fontSize === `${12 + fontOffset}px`)
          && (!name || getComputedStyle(name).color === textColor && getComputedStyle(name).fontSize === `${14 + fontOffset}px`)
          && (!firstStep || name && getComputedStyle(name).fontWeight === '700')
          && (slot.classList.contains('red') ? getComputedStyle(suit).color !== textColor : getComputedStyle(suit).color === textColor)
          && slotStyle.borderTopStyle === (missing ? 'dashed' : 'solid');
        return { label: slot.textContent, styled, aligned, fits: fitsAcross(box, rect) && box.left >= headRect.right,
          firstStep, missing, title: slot.title, nameLength: [...(name?.textContent ?? '')].length };
      });
      const needs = [...head.querySelectorAll('.need-group')].map(group => {
        const icon = group.querySelector('.need-suit'), symbol = icon.textContent;
        const color = getComputedStyle(icon).color;
        return { text: group.textContent, visible: icon.offsetWidth > 0 && fitsAcross(group.getBoundingClientRect(), headRect),
          correctColor: (color !== textColor) === '♥♦'.includes(symbol) };
      });
      return { index: number.textContent, status: status.textContent, needs, title: head.title,
        opacity: getComputedStyle(row).opacity,
        aria: row.getAttribute('aria-label'), playable: row.hasAttribute('data-playable'), labels,
        layout: fitsAcross(headRect, rect) && headRect.right < steps.getBoundingClientRect().left
          && Math.max(...tops) - Math.min(...tops) <= 2
          && [number, status].every(badge => getComputedStyle(badge).fontSize === `${11 + fontOffset}px`),
      };
    });
    return { rows, fits,
      hasPlayable: node.querySelector('ol').hasAttribute('data-has-playable') };
  }, offset);
  assert.ok(rows.fits, 'visible routes fit at their intrinsic width');
  assert.equal(rows.rows.length, routeCount);
  assert.equal(rows.hasPlayable, rows.rows.some(row => row.playable));
  let lastMissing = 0;
  for (const [index, row] of rows.rows.entries()) {
    const missing = row.labels.filter(slot => slot.missing).length;
    assert.ok(missing >= lastMissing, 'routes are sorted by missing steps');
    lastMissing = missing;
    assert.equal(row.index, String(index + 1));
    assert.equal(row.status, missing ? `缺${missing}` : '可走');
    const gaps = row.labels.filter(slot => slot.missing).map(slot => slot.label);
    assert.ok(row.needs.every(group => group.visible && group.correctColor));
    assert.deepEqual(row.needs.map(group => group.text), [...new Set(gaps)].map(suit => {
      assert.match(suit, /^[♠♥♦♣]$/u);
      const count = gaps.filter(name => name === suit).length;
      return suit + (count > 1 ? '×' + count : '');
    }));
    for (const slot of row.labels.filter(slot => slot.missing)) assert.ok(row.title.includes(slot.title.slice(1)));
    assert.equal(row.playable, missing === 0);
    assert.equal(row.opacity, rows.hasPlayable && missing ? '0.72' : '1');
    assert.equal(row.aria, `路线${index + 1}（${row.status}）：${row.labels.map(slot => slot.title).join('、')}`);
    assert.ok(row.layout, 'the route head and all cards are on a single line');
    for (const [step, slot] of row.labels.entries()) {
      assert.equal(slot.firstStep, step === 0 && !slot.missing);
      assert.ok(slot.styled && slot.aligned && slot.fits, `route ${row.index}, step ${step + 1}: ${slot.label}`);
      assert.ok(slot.nameLength <= 2, `the card name in ${slot.label} is at most two characters`);
      assert.doesNotMatch(slot.title, /赤兔|方天画戟|诸葛连弩/u);
      assert.doesNotMatch(slot.label, /\uFE0E/u);
    }
  }
  return rows.rows;
}
async function smallLayout(page, offset, routeCount = 3) {
  const routes = page.locator('.routes');
  await routes.locator('.slot').first().waitFor({ state: 'attached' });
  await setFont(page, offset);
  const mode = await routes.getAttribute('data-mode');
  assert.ok(await routes.isVisible(), `visible routes at ${JSON.stringify(page.viewportSize())} offset ${offset}`);
  if (!mode) await detailedLayout(page, offset, { above: true, routeCount });
  const result = await routes.evaluate(node => {
    const { table, board, obstacles } = fixture.routeGeometry();
    const box = node.getBoundingClientRect();
    const suits = node.getRootNode().querySelector('.suits');
    const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    const clear = r => r.top >= 0 && r.bottom <= innerHeight && r.left >= table.left - .5 && r.right <= table.right + .5
      && ![board, ...obstacles].some(b => overlaps(r, b));
    const visible = row => getComputedStyle(row).visibility !== 'hidden';
    const rows = [...node.querySelectorAll('li')].filter(visible);
    const inside = child => {
      const b = child.getBoundingClientRect();
      return b.width > 0 && b.height > 0 && b.left >= box.left - .5 && b.right <= box.right + .5
        && b.top >= box.top - .5 && b.bottom <= box.bottom + .5;
    };
    const path = fixture.map.boardRoot.getChildByName('sgs-peixiu-path');
    const arrows = path?.graphics.cmds?.filter(cmd => cmd.cmdID === 'DrawPoly') || [];
    const active = node.querySelector('li[data-current]');
    const direction = cmd => {
      const [x,y,a,b,c,d] = cmd.points;
      return Math.abs(a+c-2*x) > Math.abs(b+d-2*y) ? (a+c > 2*x ? '♥' : '♠') : (b+d > 2*y ? '♦' : '♣');
    };
    const buttons = [...node.querySelectorAll('button'), ...suits.querySelectorAll('button')]
      .filter(button => visible(button) && button.offsetWidth);
    return {
      count: rows.length, warnings: fixture.hiddenPanels.size, clear: clear(box),
      fits: node.scrollWidth <= node.clientWidth + 1 && rows.every(row =>
        [...row.querySelectorAll('.slot,.route-head,.slot-suit')].every(inside)) && inside(node.querySelector('.forecast-button')),
      arrows: path?.visible && !path.mouseEnabled && path.mouseThrough && path.parent === fixture.map.boardRoot
        && arrows.length > 0 && direction(arrows[0]) === active.querySelector('.slot-suit').textContent
        && !path.graphics.cmds.some(cmd => cmd.cmdID === 'DrawCircle' || cmd.cmdID === 'FillText')
        && !/[←↑→↓]/.test(node.innerText) && !node.querySelector('[data-dir]'),
      suits: suits.hidden || (clear(suits.getBoundingClientRect()) && !overlaps(box, suits.getBoundingClientRect())),
      buttons: buttons.every(button => {
        const b = button.getBoundingClientRect();
        return b.width >= 24 && b.height >= 24 && button.contains(node.getRootNode().elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
      }),
    };
  });
  assert.deepEqual(result, { count: mode === 'page' ? 1 : routeCount, warnings: 0, clear: true,
    fits: true, arrows: true, suits: true, buttons: true }, JSON.stringify({ mode, offset, ...page.viewportSize(), result }));
  return mode || 'full';
}

async function assertGuideClear(page) {
  const result = await page.locator('.city-guide').evaluate(node => {
    const { board, obstacles } = fixture.routeGeometry();
    const root = node.getRootNode(), b = node.getBoundingClientRect();
    const reserved = [board, ...obstacles.slice(fixture.scene.seatContainer.seatUIs.filter(ui => ui.seatAvatar.visible).length),
      ...[...root.querySelectorAll('.routes,.suits,.city-overview')].filter(el => !el.hidden).map(el => el.getBoundingClientRect())];
    const clash = reserved.filter(r => b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top);
    const outer = node.querySelector('header'), body = node.querySelector('.city-scroll');
    return { clash, fits: b.width > 0 && b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight
      && outer.scrollWidth <= outer.clientWidth + 1 && body.clientHeight > 30 && body.scrollWidth <= body.clientWidth + 1 };
  });
  assert.deepEqual(result, { clash: [], fits: true }, JSON.stringify({ ...page.viewportSize(), result }));
}

async function checkGuide(page, name, touch = false) {
  const trigger = page.locator('.routes .forecast-button');
  const guide = page.locator('.city-guide');
  const cardState = await selected(page);
  if (touch) await trigger.tap();
  else await trigger.press('Enter');
  await guide.waitFor({ timeout: 2500 });
  assert.equal(await trigger.getAttribute('aria-expanded'), 'true');
  const { header, labels, fits } = await guide.evaluate(node => {
    const b = node.getBoundingClientRect();
    const body = node.querySelector('.city-scroll');
    return { header: node.querySelector('strong').textContent,
      labels: [...node.querySelectorAll('.city-skill')].map(item => item.textContent),
      fits: b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight
        && body.clientHeight > 30 && body.scrollWidth <= body.clientWidth + 1 };
  });
  assert.ok(fits);
  await assertGuideClear(page);
  assert.match(header, /回合末/);
  assert.equal(await guide.locator('.unlocked .city-skill:visible').count(), 1);
  assert.equal(await guide.locator('.upcoming').isVisible(), false);
  assert.equal(labels.length, 5);
  assert.match(labels[0], /^本州/);
  if (labels[0].includes('梁州')) {
    assert.ok(labels.some(line => /汉中绘制时向南移3格.*交换手牌/.test(line)));
    assert.match(labels[0], /梁州.*成为【杀】的目标/);
  }
  await take(page, name);
  await guide.getByRole('button', { name: '继续绘制' }).click();
  assert.equal(await guide.locator('.upcoming .city-skill:visible').count(), 4);
  assert.match(await guide.locator('.upcoming .forecast-summary').innerText(), /第\d+步起随机出 3 项/);
  assert.equal(await guide.locator('.unlocked').isVisible(), false);
  await assertGuideClear(page);
  await take(page, name + '-future');
  await guide.locator('.city-scroll').evaluate(body => { body.scrollTop = body.scrollHeight; });
  assert.ok(await guide.locator('.city-skill').last().evaluate(item =>
    item.getBoundingClientRect().bottom <= item.closest('.city-scroll').getBoundingClientRect().bottom + 1));
  await guide.getByRole('button', { name: '现在结束' }).click();
  assert.equal(await guide.locator('.unlocked').isVisible(), true);
  assert.equal(await guide.locator('.upcoming').isVisible(), false);
  if (touch) await guide.getByRole('button', { name: '收起回合末预览' }).tap();
  else await page.keyboard.press('Escape');
  assert.equal(await guide.isVisible(), false);
  assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
  assert.deepEqual(await selected(page), cardState);
  assert.equal(await page.evaluate(() => fixture.confirms), 0);
}
const take = (page, name) => page.screenshot({ path: resolve(output, name + '.png') });
async function clickFireSlash(page) {
  const card = await point(page, 335, 665);
  await page.mouse.click(card.x, card.y);
  await page.locator('.routes ol[data-has-hit]').waitFor();
  const rows = await page.locator('.routes li').evaluateAll(items => items.map(row => ({
    hit: row.hasAttribute('data-hit'),
    slots: [...row.querySelectorAll('.slot[data-hit]')].map(slot => [
      slot.textContent, slot.hasAttribute('data-first-step'), getComputedStyle(slot).animationName,
    ]),
    opacity: getComputedStyle(row).opacity,
  })));
  assert.deepEqual(rows, [
    { hit: true, slots: [['♥9火杀', true, 'peixiu-hit-pulse']], opacity: '1' },
    { hit: true, slots: [['♥9火杀', true, 'peixiu-hit-pulse']], opacity: '1' },
    { hit: false, slots: [], opacity: '0.56' },
  ]);
  return card;
}

try {
  const desktop = await setup({ viewport: { width: 1320, height: 760 } });
  const { page } = desktop;
  await page.evaluate(() => fixture.showOptions(true));
  const toggle = page.getByRole('switch', { name: '裴秀辅助', exact: true });
  assert.equal(await toggle.isChecked(), true);
  await toggle.press('Space');
  await page.locator('[data-sgs-peixiu]').waitFor({ state: 'detached' });
  await toggle.press('Space');
  await page.locator('.routes').waitFor();
  assert.equal(await page.locator('[data-sgs-peixiu]').count(), 1);
  await page.evaluate(() => fixture.showOptions(false));
  checks.push('出牌辅助开关可启停裴秀路线和花色按钮，重新开启只挂载一套');
  const { suits: fixedSuits } = await layout(page);
  const signature = () => page.evaluate(() => {
    const root = fixture.map.boardRoot;
    const path = root.getChildByName('sgs-peixiu-path');
    if (!path) return undefined;
    let opacity = 1;
    const stack = [], arrows = [];
    for (const c of path.graphics.cmds) {
      if (c.cmdID === 'Save') stack.push(opacity);
      if (c.cmdID === 'Alpha') opacity *= c.alpha;
      if (c.cmdID === 'Restore') opacity = stack.pop();
      if (c.cmdID === 'DrawPoly') arrows.push({ shape: [c.x, c.y, ...c.points], ink: c.fillColor, opacity });
    }
    if (opacity !== 1 || stack.length) throw new Error('unbalanced preview transparency');
    return arrows;
  });
  const initialPath = await signature();
  assert.equal(initialPath.filter(c => c.opacity === 1).length, 1, 'only the first slide from 13 to 12 is bright');
  assert.deepEqual(initialPath.map(c => c.opacity), [1, .58, .36, .36], 'one step north and two cells east fade with distance');
  assert.ok(initialPath.slice(1).every(c => c.ink !== initialPath[0].ink));
  await take(page, 'liangzhou-map');
  await page.locator('.route-head').nth(2).press('Enter');
  assert.notDeepEqual(await signature(), initialPath);
  await page.locator('.route-head').first().click();
  assert.deepEqual(await signature(), initialPath);
  const auto = page.locator('.route-auto');
  assert.equal(await auto.getAttribute('aria-pressed'), 'false', 'the first plan can be pinned');
  await page.locator('.routes .slot').nth(3).hover();
  const fourth = await signature();
  const main = fourth.filter(c => c.opacity === 1);
  assert.equal(main.length, 4, 'one northward step and the three triggered southward slides');
  assert.equal(main[0].ink, initialPath[0].ink);
  assert.ok(main.slice(1).every(cmd => cmd.ink !== initialPath[0].ink));
  assert.ok(fourth.slice(4).every(c => c.opacity > 0 && c.opacity < main[0].opacity));
  await take(page, 'liangzhou-turn');
  await page.mouse.move(1, 1);
  assert.deepEqual(await signature(), initialPath);
  await page.locator('.routes .slot').first().focus();
  await page.keyboard.press('ArrowRight');
  assert.notDeepEqual(await signature(), initialPath);
  await page.keyboard.press('Home');
  assert.deepEqual(await signature(), initialPath);
  await auto.click();
  assert.equal(await auto.getAttribute('aria-pressed'), 'true');
  await page.evaluate(() => { fixture.map.isPlayingMoveTween = true; });
  await page.waitForFunction(() => !fixture.map.boardRoot.getChildByName('sgs-peixiu-path'));
  await page.evaluate(() => { fixture.map.isPlayingMoveTween = false; });
  await page.waitForFunction(() => !!fixture.map.boardRoot.getChildByName('sgs-peixiu-path'));
  assert.deepEqual(await signature(), initialPath);
  checks.push('地图原生层突出当前一步及其自动转向，后两步逐级淡化，随方案、悬停和键盘预览更新，移动时隐藏');
  await checkGuide(page, 'liangzhou-guide');
  await page.locator('.forecast-button').click();
  await page.getByRole('button', { name: '继续绘制' }).click();
  await page.locator('.route-head').nth(1).click();
  await assertGuideClear(page);
  assert.match(await page.locator('.upcoming:visible .forecast-summary').innerText(), /^路线 2/);
  await take(page, 'manual-skills');
  await page.keyboard.press('Escape');
  await auto.click();
  assert.ok(await page.locator('.routes li').count() >= 2);
  await page.evaluate(() => {
    fixture.bar.pos(68, -35);
    fixture.hand.cardUis[0].CardUI_Click();
  });
  await page.locator('button[data-suit="1"][aria-pressed="mixed"]').waitFor();
  assert.deepEqual((await layout(page)).suits, fixedSuits, 'moving the native bar and picking a card leaves the suits in place');
  await page.evaluate(() => {
    fixture.bar.pos(0, 0);
    fixture.hand.cardUis[0].CardUI_Click();
  });
  await page.locator('button[data-suit="1"][aria-pressed="false"]').waitFor();
  const before = await page.locator('.routes').innerText();
  await rightOn(page, 335, 665);
  await rightOn(page, 180, 715);
  assert.equal(await page.locator('.lock').count(), 2);
  const heartBox = await button(page, 1).boundingBox();
  await button(page, 1).click();
  assert.deepEqual(await selected(page), [11, 12, 20]);
  await button(page, 3).click();
  assert.deepEqual(await selected(page), [11, 12, 13, 20]);
  assert.deepEqual(await Promise.all([1, 3].map(suit => button(page, suit).getAttribute('aria-pressed'))), ['true', 'true']);
  await page.mouse.click(heartBox.x + heartBox.width / 2, heartBox.y + heartBox.height / 2);
  assert.deepEqual(await selected(page), [13]);
  assert.equal(await button(page, 1).getAttribute('aria-pressed'), 'false');
  const manualHeart = await point(page, 395, 665);
  await page.mouse.click(manualHeart.x, manualHeart.y);
  await page.locator('button[data-suit="1"][aria-pressed="mixed"]').waitFor();
  await button(page, 1).press('Enter');
  assert.deepEqual(await selected(page), [11, 12, 13, 20]);
  await button(page, 1).click({ button: 'right' });
  assert.deepEqual(await selected(page), [13, 14, 15]);
  await button(page, 3).focus();
  await page.keyboard.press('Shift+Enter');
  assert.deepEqual(await selected(page), [11, 12, 14, 15, 20]);
  assert.equal(await page.evaluate(() => fixture.confirms), 0);
  await take(page, 'desktop-dark');
  await rightOn(page, 335, 665);
  assert.equal(await page.locator('.lock').count(), 1);
  await button(page, 1).click();
  assert.deepEqual(await selected(page), [10, 11, 12, 14, 15, 20]);
  await page.evaluate(() => {
    for (const card of fixture.hand.cardUis) card.Activated = false;
    fixture.hand.equipCardUis[0].CardUI_Click();
  });
  await page.locator('button[data-suit="1"][aria-pressed="false"]').waitFor();
  await button(page, 1).click();
  assert.deepEqual(await selected(page), [10, 11, 12, 14, 15, 20], 'equipped cards are selectable on their own');
  await page.evaluate(() => { for (const card of fixture.hand.cardUis) card.Activated = true; });
  checks.push('手牌与装备可按花色叠加、取消、补齐和反选，只有装备可选时也能批选，锁定和手动确定照常');

  await page.locator('.route-head').nth(1).click();
  const expectedTail = (await page.locator('li[data-current] .slot-suit').allTextContents()).slice(1);
  await page.evaluate(() => fixture.updateMap(12, [12]));
  await page.waitForFunction(value => document.querySelector('[data-sgs-peixiu]').shadowRoot.querySelector('.routes').innerText !== value, before);
  await page.waitForFunction(length => document.querySelector('[data-sgs-peixiu]').shadowRoot
    .querySelectorAll('li[data-current] .slot-suit').length === length, expectedTail.length);
  assert.deepEqual(await page.locator('li[data-current] .slot-suit').allTextContents(), expectedTail);
  assert.equal(await auto.getAttribute('aria-pressed'), 'false');
  await page.evaluate(() => fixture.updateMap(9, [12, 8]));
  await page.locator('.forecast-button[title*="3 选 1"]').click();
  assert.equal(await auto.getAttribute('aria-pressed'), 'true', 'a different landing restores automatic suggestions');
  assert.equal(await page.locator('.city-guide .unlocked .city-skill').count(), 3);
  assert.match(await page.locator('.city-guide .threshold').innerText(), /再绘一城/);
  await take(page, 'liangzhou-stop');
  await page.getByRole('button', { name: '继续绘制' }).click();
  assert.match(await page.locator('.upcoming .forecast-summary').innerText(), /第1步起随机/);
  await take(page, 'liangzhou-continue');
  await page.evaluate(() => fixture.updateMap(7, [4, 12, 20]));
  await page.locator('.routes li[aria-label="路线1（可走）：黑桃4过河拆桥"]').waitFor();
  assert.equal(await page.locator('.routes li').count(), 1);
  await page.locator('.forecast-button').click();
  assert.match(await page.locator('.unlocked .forecast-summary').innerText(), /4 项中随机出 3/);
  const entries = await page.locator('.unlocked .city-skill').allTextContents();
  assert.equal(await page.locator('.unlocked .instant').count(), 0);
  assert.match(await page.locator('.upcoming .city-skill').textContent(), /^第1步巴西/);
  assert.equal(entries.filter(line => line.startsWith('已绘')).length, 3);
  assert.equal(await page.evaluate(() => fixture.confirms), 0);
  await page.evaluate(() => {
    fixture.updateMap(13, []);
    const state = fixture.map.mapState;
    state.mapId = 3;
    state.mapConfig = { ...state.mapConfig, name: '冀州',
      Cells: [7,8,9,11,12,13,14,17,18,19,20,23],
      RewardCells: [[9,16],[11,48],[17,17],[19,15],[26,18]].map(([CellID,RewardID]) => ({ CellID, RewardID })),
      SpecialCells: [{ CellID: 17, EffectID: 3, Param1: 2, Param2: 1 }] };
  });
  await page.locator('.forecast-button[title*="6 项"]').click();
  assert.equal(await page.locator('.unlocked .city-skill').count(), 6);
  assert.ok((await page.locator('.unlocked .city-skill').allTextContents()).some(s => s.startsWith('推测巴西')));
  await page.evaluate(() => { fixture.dispatcher.event('ROUND_STATE_INIT'); fixture.updateMap(13, []); });
  await page.locator('.forecast-button[title*="1 项"]').waitFor();
  checks.push('回合末区分已解锁、未绘和前图推测，三项到四项提示抽选，连续回合重置');
  await page.evaluate(() => {
    fixture.updateMap(7, [4, 12, 20]);
    fixture.map.mapState.mapConfig = {
      ...fixture.map.mapState.mapConfig, Cells: [7, 8, 25], RewardCells: [{ CellID: 8 }, { CellID: 25 }],
    };
  });
  await page.locator('.routes').waitFor({ state: 'hidden' });
  assert.equal(await page.locator('.city-guide').isVisible(), false);
  // From Liangzhou's starting cell a southward slide lands on 18. The
  // remaining cities no longer admit a complete route.
  await page.evaluate(() => fixture.updateMap(18, []));
  const overview = page.locator('.city-overview');
  await overview.filter({ hasText: '未绘 4' }).waitFor();
  assert.equal(await page.locator('.routes').isVisible(), false);
  assert.equal(await signature(), undefined);
  await overview.press('Enter');
  await page.getByText('回合末 · 茂著', { exact: true }).waitFor();
  await assertGuideClear(page);
  assert.equal(await page.locator('.city-skill:visible').count(), 1);
  await page.getByRole('button', { name: '继续绘制' }).click();
  assert.equal(await page.locator('.city-skill:visible').count(), 4);
  await assertGuideClear(page);
  assert.equal(await page.locator('.city-skill small').allTextContents().then(labels => labels.join(',')), '本州,未绘,未绘,未绘,未绘');
  assert.equal(await page.evaluate(() => fixture.confirms), 0);
  await take(page, 'liangzhou-overview');
  await overview.click();
  assert.equal(await page.locator('.city-guide').isVisible(), false);
  await overview.click();
  await page.evaluate(() => fixture.updateMap(13, []));
  await page.locator('.routes').waitFor();
  assert.equal(await overview.isVisible(), false);
  assert.equal(await page.locator('.city-guide').isVisible(), false);
  await page.locator('.forecast-button').click();
  assert.equal(await page.locator('.city-guide .views').isVisible(), true);
  await page.keyboard.press('Escape');
  checks.push('无法全绘时可单独查城池技能，不推荐残缺路线，回到可全绘局面后恢复走向');
  await page.evaluate(() => { fixture.map.isScrollDisappearPlaying = true; });
  await page.locator('.routes').waitFor({ state: 'hidden' });
  assert.deepEqual(await page.locator('.suits').boundingBox(), fixedSuits);
  await page.evaluate(() => { fixture.map.isScrollDisappearPlaying = false; fixture.updateMap(13, []); });
  await page.locator('.routes').waitFor();

  await page.evaluate(() => fixture.startDeal());
  await page.locator('.suits').waitFor({ state: 'hidden' });
  const darkDeal = await detailedLayout(page, 0, { above: true });
  const layerOrder = await page.locator('[data-sgs-peixiu]').evaluate(host => {
    const mock = document.createElement('div');
    mock.className = 'sgs-cards-overlay';
    mock.style.cssText = 'position:fixed;inset:0;z-index:2147482900;pointer-events:auto';
    document.body.append(mock);
    try {
      const slot = host.shadowRoot.querySelector('.routes .slot');
      const { x, y, width, height } = slot.getBoundingClientRect();
      const stack = document.elementsFromPoint(x + width / 2, y + height / 2);
      const hostOrder = stack.indexOf(host);
      const mockOrder = stack.indexOf(mock);
      return {
        hostZ: Number(getComputedStyle(host).zIndex),
        mockZ: Number(getComputedStyle(mock).zIndex),
        paintsAboveMock: hostOrder >= 0 && mockOrder > hostOrder,
      };
    } finally {
      mock.remove();
    }
  });
  assert.equal(layerOrder.hostZ, 2147482950);
  assert.equal(layerOrder.mockZ, 2147482900);
  assert.ok(layerOrder.hostZ > layerOrder.mockZ && layerOrder.hostZ < 2147483000);
  assert.ok(layerOrder.paintsAboveMock, 'the route hint is above the overlapping revealed-cards overlay');
  await page.evaluate(() => {
    const popup = fixture.skinWindow = fixture.windowLayer.addChild(new Laya.Sprite());
    popup._className_ = 'ChangeSkinWindow';
    popup.pos(300, 80).size(713, 509);
    popup.graphics.drawRect(0, 0, 713, 509, '#24201c');
  });
  await page.locator('.routes').waitFor({ state: 'hidden', timeout: 2000 });
  await page.screenshot({ path: resolve(output, 'skin-window.png') });
  await page.evaluate(() => fixture.skinWindow.destroy(true));
  await page.locator('.routes').waitFor({ timeout: 2000 });
  assert.deepEqual(await detailedLayout(page, 0, { above: true }), darkDeal);
  assert.deepEqual(darkDeal.map(row => row.status), ['可走', '可走', '缺1']);
  assert.deepEqual(darkDeal[0].labels.map(slot => slot.label), ['♥9火杀', '♦A酒', '♠4过拆', '♦J顺手', '♠10雷杀']);
  assert.deepEqual(darkDeal[0].labels.map(slot => slot.title),
    ['红桃9火杀', '方片A酒', '黑桃4过河拆桥', '方片J顺手牵羊', '黑桃10雷电杀']);
  await take(page, 'desktop-deal-dark');
  await page.evaluate(() => {
    const other = { Index: 1, HandCardCount: 0, UnSelectReason: 7 };
    fixture.scene.gameManager = { Seats: [fixture.self.seat, other] };
    for (const ui of fixture.hand.cardUis.filter(ui => [13, 31].includes(ui.Card.CardId))) {
      ui.Card.FirstSkill = { TargetCountMin: 1, TargetSelector: {
        IsAllowSeat(seat) {
          if (seat !== other) return false;
          seat.UnSelectReason = 0;
          return seat.HandCardCount > 0;
        },
      } };
      ui.RollOvered = ui.Card.CardId === 13;
    }
  });
  await page.locator('.routes ol:not([data-has-playable])').waitFor();
  const noTargets = await detailedLayout(page);
  assert.deepEqual(noTargets.map(row => row.status), ['缺2', '缺2', '缺3']);
  assert.ok(noTargets.every(row => row.labels.every(slot => !/过拆|顺手/u.test(slot.label))));
  assert.equal(await page.locator('.routes [data-hit]').count(), 0);
  assert.equal(await page.evaluate(() => fixture.scene.gameManager.Seats[1].UnSelectReason), 7);
  await take(page, 'desktop-deal-no-targets');
  await page.evaluate(() => {
    fixture.hand.cardUis.find(ui => ui.Card.CardId === 13).RollOvered = false;
    fixture.scene.gameManager.Seats[1].HandCardCount = 1;
  });
  await page.locator('.routes ol[data-has-playable]').waitFor();
  assert.deepEqual(await detailedLayout(page), darkDeal, 'a new legal target restores both tricks');
  checks.push('拆顺亮起但无目标时显示缺牌，悬停不误亮同花色路线，对方获得手牌后恢复推荐');
  const detailedList = await page.locator('.routes ol').elementHandle();
  const fireSlash = await clickFireSlash(page);
  await take(page, 'desktop-deal-hit-dark');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.ok(await page.locator('.routes .slot[data-hit]').evaluateAll(slots => slots.length === 2
    && slots.every(slot => getComputedStyle(slot).animationName === 'none' && getComputedStyle(slot).boxShadow !== 'none')));
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  const assertDetailedListKept = async () => {
    assert.ok(await detailedList.evaluate(list => list.isConnected && list.querySelector('.route-steps .slot')));
    assert.equal(await page.locator('.suits').isVisible(), false);
  };
  await page.evaluate(() => { fixture.self.SelectSeatContext = {}; });
  await page.mouse.move(655, 280);
  await page.waitForTimeout(350);
  await assertDetailedListKept();
  assert.equal(await page.locator('.routes .slot[data-hit]').count(), 2, 'selected cards stay highlighted while picking targets');
  await page.mouse.click(fireSlash.x, fireSlash.y);
  await page.locator('.routes ol:not([data-has-hit])').waitFor();
  await page.evaluate(() => {
    fixture.hand.selectCardContext = null;
    fixture.hand.areChoosingCard = false;
    for (const ui of fixture.hand.cardUis) ui.Activated = false;
  });
  await page.waitForTimeout(350);
  await assertDetailedListKept();
  await detailedList.dispose();
  await page.evaluate(() => {
    delete fixture.self.SelectSeatContext;
    for (const ui of fixture.hand.cardUis) ui.Activated = true;
    fixture.startDeal();
    fixture.setSlashLeft(0);
  });
  await page.locator('.routes ol:not([data-has-playable])').waitFor();
  const limited = await detailedLayout(page);
  assert.deepEqual(limited.map(row => row.status), ['缺1', '缺1', '缺2']);
  assert.ok(limited.every(row => row.labels.every(slot => !/杀/u.test(slot.label))));
  await page.evaluate(() => {
    fixture.hand.selectCardContext = { Purpose: 'discard' };
    for (const ui of fixture.hand.cardUis) ui.Activated = false;
  });
  await page.waitForTimeout(350);
  assert.deepEqual(await detailedLayout(page), limited, 'temporary discard restrictions do not replace ordinary play restrictions');
  assert.equal(await page.locator('.suits').isVisible(), false);
  await page.evaluate(() => {
    for (const ui of fixture.hand.cardUis) ui.Activated = true;
    fixture.startDeal();
    fixture.setSlashLeft(Infinity);
    fixture.light();
  });
  await page.locator('.routes ol[data-has-playable]').waitFor();
  await page.waitForFunction(() => document.querySelector('[data-sgs-peixiu]').style.getPropertyValue('--sgs-bg') === '#f6f1e5');
  for (const offset of [-2, -1, 0, 2]) {
    await detailedLayout(page, offset, { above: true });
    if (offset === 0) await take(page, 'desktop-deal-light');
  }
  await setFont(page, 0);
  await clickFireSlash(page);
  await take(page, 'desktop-deal-hit-light');
  checks.push('选目标、出牌结算空窗和其他弃牌窗口均保持详细路线，出杀次数变化后重新计算');
  checks.push('深浅主题点击红桃火杀同时高亮前两条路线，第三条降噪，减少动画时保留静态高亮');

  await page.evaluate(() => {
    fixture.hand.selectCardContext = { Skill: { SkillId: 4023 } };
    fixture.hand.areChoosingCard = true;
  });
  await page.locator('.suits').waitFor();
  await page.locator('.routes ol:not([data-has-hit])').waitFor();
  assert.deepEqual(await page.locator('.routes .slot').allTextContents(), darkDeal.flatMap(row => row.labels.map(slot => slot.label)));
  for (const offset of [-2, -1, 0, 2]) {
    await detailedLayout(page, offset, { above: true });
    await layout(page);
  }
  await setFont(page, 0);
  await take(page, 'desktop-light');
  await page.evaluate(() => {
    const slash = fixture.hand.cardUis.find(ui => ui.Card.CardId === 10);
    fixture.hand.cardUis = fixture.hand.cardUis.filter(ui => ui !== slash);
    fixture.hand.textureList = fixture.hand.textureList.filter(face => face !== slash.bmpFace);
  });
  await page.locator('.routes .slot[title="红桃9火杀"]').first().waitFor({ state: 'hidden' });
  await detailedLayout(page, 0, { above: true });
  checks.push('从正常出牌切入采风时仍逐步显示牌名、点数和缺牌状态，手牌离手后更新走法');
  checks.push('地图位置及已绘格变化更新路线，地图关闭时收起提示，检查了深浅主题和四档字号');

  await page.evaluate(() => {
    const [removed] = fixture.hand.equipCardUis.splice(1, 1);
    fixture.hand.textureList = fixture.hand.textureList.filter(face => face !== removed.bmpFace);
    fixture.addCard(22, 4, '护甲', 135, 77, true);
  });
  await page.locator('.lock').waitFor({ state: 'hidden' });
  await page.evaluate(() => { fixture.hand.selectCardContext = { Skill: { SkillId: 3910 } }; });
  await page.locator('.suits').waitFor({ state: 'hidden' });
  await page.evaluate(() => fixture.setReplay(true));
  await page.locator('.routes').waitFor({ state: 'hidden' });
  await page.evaluate(() => fixture.setReplay(false));
  await page.locator('.routes').waitFor();
  await page.evaluate(() => fixture.setScene(false));
  await page.locator('.routes').waitFor({ state: 'hidden' });
  await page.evaluate(() => fixture.scope.dispose());
  assert.equal(await page.locator('[data-sgs-peixiu]').count(), 0);
  checks.push('移除换出的装备锁，其他选牌、回放、离桌和停用时收起相应界面');
  await desktop.context.close();

  const classic = await setup({ viewport: { width: 1320, height: 760 } }, false, true);
  const classicRow = (await layout(classic.page)).suits;
  const classicAnchors = await classic.page.evaluate(() => ({
    hand: fixture.bounds(fixture.hand), confirm: fixture.bounds(fixture.ok), countdown: fixture.bounds(fixture.self.countdownTimer),
  }));
  assert.ok(classicRow.y < classicAnchors.hand.top && classicRow.y + classicRow.height > classicAnchors.hand.top);
  assert.ok(Math.abs(classicRow.y + classicRow.height / 2 - (classicAnchors.confirm.top + classicAnchors.confirm.bottom) / 2) <= .5);
  assert.ok(!intersects(classicRow, classicAnchors.countdown));
  await classic.page.evaluate(() => {
    fixture.bar.pos(68, -35);
    fixture.hand.cardUis[0].CardUI_Click();
  });
  await classic.page.locator('button[data-suit="1"][aria-pressed="mixed"]').waitFor();
  assert.deepEqual(await classic.page.locator('.suits').boundingBox(), classicRow);
  await classic.context.close();
  checks.push('经典版带聊天栏的采风按钮与原生确定同排，可使用手牌容器顶部留白，操作栏平移和手牌上浮时坐标一致');

  const reference = await setup({ viewport: { width: 2041, height: 1212 } });
  await layout(reference.page);
  await reference.context.close();

  const practice = await setup({ viewport: { width: 1850, height: 1207 } }, true);
  const practicePage = practice.page;
  const initialPlacement = await layout(practicePage);
  const nativeYs = await practicePage.evaluate(() => fixture.mapLayerYs());
  const portraitY = await practicePage.evaluate(() => fixture.scene.seatContainer.seatUIs[1].seatAvatar.y);
  await take(practicePage, 'jizhou-route-position');
  await practicePage.evaluate(() => fixture.moveMiddlePortrait(103));
  await practicePage.locator('.routes[data-mode]').waitFor();
  await layout(practicePage);
  await practicePage.evaluate(() => {
    const portrait = fixture.scene.seatContainer.seatUIs[1].seatAvatar;
    portrait.y = -90;
    portrait.height = 420;
  });
  await practicePage.locator('.routes').waitFor({ state: 'hidden' });
  assert.deepEqual(await practicePage.evaluate(() => fixture.mapLayerYs()), nativeYs);
  assert.deepEqual(await practicePage.locator('.suits').boundingBox(), initialPlacement.suits);
  assert.equal(await practicePage.evaluate(() => fixture.hiddenPanels.size), 1);
  await take(practicePage, 'jizhou-route-hidden');
  await practicePage.evaluate(y => {
    fixture.scene.seatContainer.seatUIs[1].seatAvatar.height = 184;
    fixture.moveMiddlePortrait(y);
  }, portraitY);
  await practicePage.locator('.routes').waitFor();
  assert.deepEqual((await layout(practicePage)).routes, initialPlacement.routes);
  assert.equal(await practicePage.evaluate(() => fixture.hiddenPanels.size), 0);
  await practicePage.evaluate(() => { fixture.startDeal(); fixture.setSlashLeft(2); });
  const jizhouDeal = await detailedLayout(practicePage, 0, { above: true, centered: true });
  assert.deepEqual(jizhouDeal.map(row => row.status), ['可走', '可走', '可走']);
  await take(practicePage, 'jizhou-deal-above');
  await practice.context.close();
  checks.push('冀州八人桌：上方被武将牌占用时只隐藏路线，地图和花色按钮留在原位，空间恢复后重显');

  const qinzhou = await setup({ viewport: { width: 1320, height: 760 } }, false, false, true);
  const qin = qinzhou.page;
  const originalMap = await qin.evaluate(() => Array(3).fill(fixture.boardY));
  const shifted = await layout(qin);
  const shiftedYs = await qin.evaluate(() => fixture.mapLayerYs());
  assert.ok(shiftedYs.every(y => y === shiftedYs[0] && y > originalMap[0]));
  assert.ok(shifted.board.bottom + 8 <= await qin.evaluate(() => fixture.bounds(fixture.bar.txtOptMsg).top));
  assert.equal(await qin.evaluate(() => fixture.hiddenPanels.size), 0);
  await qin.evaluate(() => { fixture.map.layoutLayerRoots(); fixture.map.layoutLayerRoots(); });
  await qin.waitForFunction(y => fixture.mapLayerYs().every(next => next === y), shiftedYs[0]);
  assert.deepEqual((await layout(qin)).routes, shifted.routes);
  await take(qin, 'qinzhou-route-shifted');
  await qin.evaluate(() => fixture.moveMiddlePortrait(125));
  await qin.waitForFunction(() => fixture.hiddenPanels.size > 0);
  await qin.locator('.routes').waitFor({ state: 'hidden' });
  assert.deepEqual(await qin.evaluate(() => fixture.mapLayerYs()), originalMap);
  await qin.evaluate(() => {
    fixture.scene.seatContainer.seatUIs.slice(0, 3).forEach(seat => { seat.seatAvatar.visible = false; });
    fixture.startDeal();
  });
  const qinRoutes = await detailedLayout(qin, 0, { above: true, centered: true, routeCount: 2 });
  assert.deepEqual(qinRoutes.map(row => row.status), ['可走', '可走']);
  await qin.evaluate(() => { fixture.map.layoutLayerRoots(); fixture.map.layoutLayerRoots(); });
  assert.deepEqual(await qin.evaluate(() => fixture.mapLayerYs()), originalMap);
  await take(qin, 'qinzhou-deal-original-position');
  await qin.evaluate(() => {
    fixture.moveMiddlePortrait(8);
    fixture.scene.seatContainer.seatUIs.slice(0, 3).forEach(seat => { seat.seatAvatar.visible = true; });
  });
  await qin.waitForFunction(() => fixture.mapLayerYs().every(y => y > fixture.boardY));
  await detailedLayout(qin, 0, { above: true, centered: true, routeCount: 2 });
  await take(qin, 'qinzhou-deal-shifted');
  await qin.evaluate(() => { fixture.map.isScrollDisappearPlaying = true; });
  await qin.locator('.routes').waitFor({ state: 'hidden' });
  assert.deepEqual(await qin.evaluate(() => fixture.mapLayerYs()), originalMap);
  assert.equal(await qin.evaluate(() => fixture.hiddenPanels.size), 0);
  await qin.evaluate(() => { fixture.map.isScrollDisappearPlaying = false; });
  await qin.waitForFunction(() => fixture.mapLayerYs().every(y => y > fixture.boardY));
  await qin.evaluate(() => fixture.scope.dispose());
  assert.deepEqual(await qin.evaluate(() => fixture.mapLayerYs()), originalMap);
  assert.equal(await qin.locator('[data-sgs-peixiu]').count(), 0);
  await qinzhou.context.close();
  checks.push('秦州五行棋盘：同步下移三层避开武将牌，重排不累加，空间不足才隐藏，收卷和停用均复位');

  const mobile = await setup({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const touchPage = mobile.page;
  const session = await mobile.context.newCDPSession(touchPage);
  await layout(touchPage);
  async function hold(position, dragTo) {
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [position] });
    if (dragTo) await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [dragTo] });
    await touchPage.waitForTimeout(570);
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await touchPage.waitForTimeout(110);
  }
  const card = await point(touchPage, 335, 665);
  const equipment = await point(touchPage, 180, 715);
  const initialClicks = await clickCount(touchPage);
  await hold(card);
  assert.deepEqual(await clickCount(touchPage), initialClicks, 'holding the card suppresses the release tap');
  await hold(equipment);
  assert.equal(await touchPage.locator('.lock').count(), 2);
  await button(touchPage, 1).tap();
  assert.deepEqual(await selected(touchPage), [11, 12, 20]);
  await button(touchPage, 2).tap();
  assert.deepEqual(await selected(touchPage), [11, 12, 15, 20]);
  const heart = await button(touchPage, 1).boundingBox();
  await hold({ x: heart.x + heart.width / 2, y: heart.y + heart.height / 2 });
  assert.deepEqual(await selected(touchPage), [13, 14, 15], 'holding a suit selects the complement');
  await take(touchPage, 'mobile-landscape');
  await hold(card);
  assert.equal(await touchPage.locator('.lock').count(), 1);
  const ordinary = await point(touchPage, 339, 668);
  await touchPage.touchscreen.tap(ordinary.x, ordinary.y);
  await touchPage.waitForFunction(() => fixture.hand.cardUis[0].Card.Selected);
  await hold(await point(touchPage, 455, 665), await point(touchPage, 495, 665));
  assert.equal(await touchPage.locator('.lock').count(), 1, 'dragging is not a lock gesture');
  assert.equal(await touchPage.evaluate(() => fixture.confirms), 0);
  checks.push('移动端长按锁定、解除及反选，普通轻点仍由游戏处理，拖动不触发锁定');
  await touchPage.evaluate(() => fixture.startDeal());
  const layouts = [];
  for (const offset of [-2, -1, 0, 2]) {
    layouts.push(await smallLayout(touchPage, offset));
    if (offset === 0) await take(touchPage, 'mobile-deal-landscape');
  }
  await mobile.context.close();
  for (const [width, height, name, jizhou, qinzhou] of [[390, 844, 'mobile-portrait', false], [1180, 820, 'tablet-landscape', false],
    [768, 1024, 'tablet-portrait', true], [540, 820, 'tablet-split', true], [960, 540, 'small-desktop', true],
    [844, 390, 'mobile-eight', true], [640, 360, 'compact-eight', true], [640, 360, 'compact-qin', false, true],
    [1024, 576, 'small-eight', true]]) {
    const sized = await setup({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 }, jizhou, false, qinzhou);
    const suitRow = sized.page.locator('.suits');
    await suitRow.waitFor({ timeout: 4000 });
    const fixed = await suitRow.boundingBox();
    assert.ok(fixed, name);
    if (name === 'tablet-split') assert.ok(fixed.y >= await sized.page.evaluate(() => fixture.routeGeometry().table.bottom));
    for (const offset of [-2, -1, 0, 2]) {
      layouts.push(await smallLayout(sized.page, offset, qinzhou ? 2 : 3));
      assert.deepEqual(await suitRow.boundingBox(), fixed);
      if (offset === 0) await take(sized.page, name);
      if (!qinzhou && offset === 0) await checkGuide(sized.page, name + '-guide', true);
      else {
        await sized.page.locator('.forecast-button').tap();
        await assertGuideClear(sized.page);
        await sized.page.locator('.city-guide .views button').last().tap();
        await assertGuideClear(sized.page);
        await sized.page.keyboard.press('Escape');
      }
    }
    await button(sized.page, 1).tap();
    assert.deepEqual(await selected(sized.page), [10, 11, 12, 20]);
    assert.deepEqual(await suitRow.boundingBox(), fixed);
    assert.ok((await sized.page.evaluate(() => fixture.routeGeometry().obstacles)).every(box => !intersects(fixed, box)),
      `${name} keeps the raised cards clear of the shortcuts`);
    await button(sized.page, 1).tap();
    assert.deepEqual(await selected(sized.page), []);
    await sized.page.evaluate(() => {
      fixture.bar.pos(68, -35);
      fixture.hand.cardUis[0].CardUI_Click();
      fixture.map.isScrollDisappearPlaying = true;
    });
    await sized.page.locator('.routes').waitFor({ state: 'hidden' });
    assert.deepEqual(await suitRow.boundingBox(), fixed);
    await sized.page.evaluate(() => { fixture.hand.selectCardContext = { Purpose: 'deal' }; });
    await suitRow.waitFor({ state: 'hidden' });
    await sized.page.evaluate(() => {
      fixture.bar.pos(0, 0);
      fixture.hand.selectCardContext = { Skill: { SkillId: 4023 } };
      fixture.map.isScrollDisappearPlaying = false;
    });
    await sized.page.waitForFunction(expected => {
      const suits = document.querySelector('[data-sgs-peixiu]').shadowRoot.querySelector('.suits');
      return !suits.hidden === expected && (expected || fixture.hiddenPanels.size > 0);
    }, Boolean(fixed));
    assert.deepEqual(await suitRow.boundingBox(), fixed);
    await sized.page.evaluate(() => { fixture.startDeal(); fixture.light(); });
    await suitRow.waitFor({ state: 'hidden' });
    for (const offset of [-2, -1, 0, 2]) {
      layouts.push(await smallLayout(sized.page, offset, qinzhou ? 2 : 3));
      if (offset === 0 && name === 'tablet-portrait') await take(sized.page, 'tablet-deal-portrait');
    }
    if (name === 'mobile-eight') {
      const pg = sized.page, strip = pg.locator('.routes'), pick = pg.locator('.route-picker button');
      const original = await strip.boundingBox();
      await pick.nth(1).tap();
      assert.equal(await pg.locator('li:visible .route-no').textContent(), '2');
      await pick.nth(2).press('Enter');
      assert.equal(await pg.locator('li:visible .route-no').textContent(), '3');
      await checkGuide(pg, 'mobile-eight-light', true);
      await pg.evaluate(() => { fixture.hand.cardUis[0].RollOvered = true; });
      await pg.locator('li[data-hit]').first().waitFor({ state: 'attached', timeout: 2500 });
      assert.equal(await pg.locator('li[data-current] .route-no').textContent(), '3');
      assert.equal(await pg.locator('li[data-current]').evaluate(row => getComputedStyle(row).opacity), '1');
      await pg.locator('.route-auto').tap();
      await pg.locator('li[data-current][data-hit]').waitFor({ timeout: 2500 });
      await pg.evaluate(() => { fixture.hand.cardUis[0].RollOvered = false; });
      await pg.locator('li[data-current]').getByText('1', { exact: true }).waitFor({ state: 'attached' });
      assert.deepEqual(await strip.boundingBox(), original);
      await pg.locator('.forecast-button').click();
      await pg.locator('.city-guide').waitFor();
      await pg.evaluate(() => { fixture.map.isScrollDisappearPlaying = true; });
      await pg.locator('.city-guide').waitFor({ state: 'hidden' });
      assert.equal(await pg.evaluate(() => fixture.confirms), 0);
      await pg.evaluate(() => { fixture.map.isScrollDisappearPlaying = false; });
      await strip.waitFor();
    }
    const pg = sized.page;
    await pg.evaluate(() => {
      for (const ui of fixture.hand.cardUis) ui.CanBeSelected = ui.Activated = false;
    });
    await pg.waitForFunction(() => !document.querySelector('[data-sgs-peixiu]').shadowRoot.querySelector('.slot:not(.missing)'));
    const missing = await pg.locator('.routes').evaluate(node => {
      const b = node.getBoundingClientRect(), { board, obstacles } = fixture.routeGeometry();
      const active = node.querySelector('li[data-current]');
      const needs = [...active.querySelectorAll('.slot.missing .slot-suit')].map(el => el.textContent);
      const summary = active.querySelector('.route-need');
      const groups = [...summary.querySelectorAll('.need-group')];
      return { visible: !node.hidden && b.width > 0 && node.scrollWidth <= node.clientWidth + 1
          && ![board, ...obstacles].some(r => b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top),
        summary: summary.offsetWidth > 0 && needs.length > 0 && groups.length === new Set(needs).size && needs.every(suit => {
          const count = needs.filter(other => suit === other).length, suffix = count > 1 ? '×' + count : '';
          return groups.some(group => group.offsetWidth > 0 && group.textContent === suit + suffix);
        }),
        taps: [...active.querySelectorAll('.slot')].every(slot => slot.offsetWidth >= 24 && slot.offsetHeight >= 24) };
    });
    assert.deepEqual(missing, { visible: true, summary: true, taps: true }, JSON.stringify({ name, missing }));
    await pg.locator('.forecast-button').tap();
    await assertGuideClear(pg);
    await take(pg, name + '-missing');
    await sized.context.close();
  }
  assert.equal(layouts.length, 76);
  for (const kind of ['full', 'compact', 'page', 'wrap']) assert.ok(layouts.includes(kind), kind);
  checks.push('花色按钮落在用户截图中「确定」左侧、手牌上方的空位，移动原生按钮栏、选牌、收卷和下次采风时坐标一致');
  checks.push('76 组横屏、竖屏及分屏布局，四档字号均显示路线，花色按钮避让原生控件和抬起的手牌，完整遮挡时仍单独告警');
  checks.push('地图路径、回合末候选及后续解锁，键盘、触摸、分页、手牌高亮、收卷复位与手动确定');
  checks.push('手选方案保留到下个落点，偏航回到自动，预览时可切换方案，窄屏无可用手牌仍展示缺少的花色和张数');
  assert.deepEqual(errors, []);
  console.log(checks.join('\n'));
} finally {
  await browser.close();
  await writeFile(resolve(output, 'browser-report.json'), JSON.stringify({ version: manifest.version, checks, errors }, null, 2));
}
