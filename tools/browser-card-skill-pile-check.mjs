import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createMarketServer } from './market-server.mjs';
import cardsPlugin from '../src/plugins/cards/index.js';
const market = await createMarketServer({ port: 0 });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
await mkdir('test-results/skill-pile', { recursive: true });
try {
  const page = await browser.newPage({ viewport: { width: 1100, height: 800 } });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(market.url + '/dev/index.html');
  const overlay = page.locator('[data-sgs-cards-overlay]');
  await overlay.locator('.sgs-card-hud-actions').waitFor();
  const pluginVersion = await page.evaluate(() => window[Symbol.for('sgs.ol.toolbox.core')].manager.slots.get('cards').module.manifest.version);
  assert.equal(pluginVersion, cardsPlugin.manifest.version, 'test the currently built card package');
  // Finish the demo's delayed opening deal before injecting another sequence.
  await page.waitForFunction(() => document.querySelector('#event-log')?.textContent.includes('MsgGamePlayCardNtf'));
  const emit = async payload => {
    const prior = await page.evaluate(payload => {
      const previous = window[Symbol.for('sgs.ol.toolbox.core')].journal.seq;
      window.__SGS_DEMO_EMIT__(payload);
      return previous;
    }, payload);
    // The bridge delivers a deal asynchronously. Press keys after the old
    // game's transient views have been retired, even for identical decks.
    if (payload.ClassName === 'MsgGamePlayCardNtf') {
      await page.waitForFunction(seq => window[Symbol.for('sgs.ol.toolbox.core')].manager.slots.get('cards').state.deckStartSeq > seq, prior);
    }
  };
  const waitForCount = (side, count) => page.waitForFunction(({ side, count }) => {
    const buttons = document.querySelector('[data-sgs-cards-overlay]').shadowRoot.querySelectorAll('.sgs-card-hud-actions button');
    return Number(buttons[side]?.textContent.trim().split(' ').at(-1)) === count;
  }, { side, count });
  // Start a fresh pile. The demo opening has already dealt cards 1–4 to hand.
  await page.evaluate(() => {
    const { scene, cards } = window.__SGS_TOOLBOX_DEMO__;
    for (const ui of scene.seatContainer.seatUIs) {
      ui.seat.HandCards = []; ui.seat.HandCardCount = 0; ui.seat.HandShowCardIDs = [];
      if (ui.cardContainer) ui.cardContainer.cardUis = [];
    }
    cards[1] = { ...cards[1], suit: 2 };
  });
  await emit({ ClassName: 'MsgGamePlayCardNtf', CardList: [1,2,3,4,5,6,7,8,9] });
  await emit({ ClassName: 'GsCRoleOptTargetNtf', SpellID: 3543, Type: 28, Params: [3,2,1] });
  const bottom = overlay.locator('.sgs-card-hud-actions button').nth(1);
  await page.waitForFunction(() => document.querySelector('[data-sgs-cards-overlay]').shadowRoot.querySelectorAll('.sgs-card-hud-actions button')[1].textContent.includes('3'));
  await bottom.click();
  const shown = () => overlay.locator('.sgs-card-hud-list [data-card-id]').evaluateAll(nodes => nodes.map(n => Number(n.dataset.cardId)));
  assert.deepEqual(await shown(), [1,2,3]);
  assert.equal(await overlay.locator('.sgs-card-hud-caption').textContent(), '牌堆底 · 最底在右');
  await page.screenshot({ path: 'test-results/skill-pile/siqi-bottom.png' });
  await emit({ ClassName: 'GsCRoleOptTargetNtf', Protocol: { spell_id: 3483, opt_type: 28, params: [3,2,4,5,6,8,9] } });
  const top = overlay.locator('.sgs-card-hud-actions button').first();
  await page.waitForFunction(() => document.querySelector('[data-sgs-cards-overlay]').shadowRoot.querySelector('.sgs-card-hud-actions button').textContent.includes('3'));
  await top.click();
  assert.deepEqual(await shown(), [4,5,6]);
  await page.screenshot({ path: 'test-results/skill-pile/jieli-top.png' });
  await emit({ ClassName: 'PubGsCMoveCard', FromZone: 1, FromPosition: 65280, ToZone: 5, ToID: 0, CardIDs: [], CardCount: 1, MoveType: 1 });
  await page.waitForFunction(() => document.querySelector('[data-sgs-cards-overlay]').shadowRoot.querySelector('.sgs-card-hud-actions button').textContent.includes('2'));
  assert.deepEqual(await shown(), [5,6]);

  await emit({ ClassName: 'MsgGamePlayCardNtf', CardList: [1,2,3,4,5,6,7,8,9] });
  const actor = await page.evaluate(() => window[Symbol.for('sgs.ol.toolbox.core')].manager.slots.get('cards').state.selfSeatId);
  assert.ok(Number.isInteger(actor));
  await emit({ ClassName: 'GsCRoleOptTargetNtf', SpellID: 3266, Type: 29, Param: 0,
    SrcSeatID: actor, TargetSeatID: 255, Params: [0,4,1,0,2,3,0,1,1,0,3,4,0] });
  await waitForCount(0, 4);
  if (!await overlay.locator('.sgs-card-hud-caption').isVisible()) await top.click();
  assert.deepEqual(await shown(), [4,2,1,3]);
  await page.screenshot({ path: 'test-results/skill-pile/guangu-top.png' });

  const transfer = fields => emit({ ClassName: 'PubGsCMoveCard', CardCount: 1, CardIDs: [], MoveType: 15, ...fields });
  for (const { shownSide, destination, drawFrom, button, screenshot } of [
    { shownSide: 1, destination: 0, drawFrom: 65280, button: bottom, screenshot: 'wengua-bottom' },
    { shownSide: 0, destination: 65280, drawFrom: 0, button: top, screenshot: 'wengua-top' },
  ]) {
    await emit({ ClassName: 'MsgGamePlayCardNtf', CardList: [1, 2, 3, 4, 5, 6, 7, 8] });
    await emit({ ClassName: 'MsgGameTurnNtf', SeatID: 0, TurnCnt: 1 });
    await transfer({ FromZone: 1, FromID: 255, FromPosition: 65280, ToZone: 5, ToID: 0, CardIDs: [3] });
    await transfer({ FromZone: 5, FromID: 0, ToZone: 5, ToID: 1, CardIDs: [3], SpellID: 780 });
    await transfer({ FromZone: 5, FromID: 1, FromPosition: 65282, ToZone: 1, ToID: 255, ToPosition: destination, SpellID: 780 });
    await waitForCount(shownSide, 1);
    await button.click();
    assert.deepEqual(await shown(), [3]);
    for (const recipient of [0, 1]) {
      await transfer({ FromZone: 1, FromID: 255, FromPosition: drawFrom, ToZone: 5, ToID: recipient, SpellID: 780 });
    }
    await page.waitForFunction(() => {
      const { journal, manager } = window[Symbol.for('sgs.ol.toolbox.core')];
      const draw = journal.events.findLast(event => event.type === 'PubGsCMoveCard' &&
        event.payload.SpellID === 780 && event.payload.FromZone === 1 && event.payload.ToID === 1);
      return draw && manager.slots.get('cards').state.lastSeq >= draw.seq;
    });
    assert.deepEqual(await shown(), [3]);
    await page.screenshot({ path: 'test-results/skill-pile/' + screenshot + '.png' });
    await transfer({ FromZone: 1, FromID: 255, FromPosition: destination, ToZone: 5, ToID: 2 });
    await waitForCount(shownSide, 0);
    assert.deepEqual(await shown(), []);
  }

  await emit({ ClassName: 'MsgGamePlayCardNtf', CardList: [1, 2, 3, 4, 5, 6, 7, 8] });
  await transfer({ SpellID: 35, FromZone: 1, FromID: 255, FromPosition: 65280, ToZone: 8, ToID: 0,
    CardIDs: [1, 2, 3, 4, 5], CardCount: 5, MoveType: 6 });
  for (const { edge, packet } of [{ edge: 65280, packet: [2, 1, 3] }, { edge: 0, packet: [5, 4] }]) {
    await transfer({ SpellID: 35, FromZone: 8, FromID: 0, ToZone: 1, ToID: 255, ToPosition: edge,
      CardIDs: packet, CardCount: packet.length });
  }
  for (const { side, edge, cards, remaining, label } of [
    { side: 0, edge: 65280, cards: [3, 1, 2], remaining: [1, 2], label: 'top' },
    { side: 1, edge: 0, cards: [5, 4], remaining: [5], label: 'bottom' },
  ]) {
    await waitForCount(side, cards.length);
    const shortcut = String(side + 1);
    await page.keyboard.down(shortcut);
    assert.deepEqual(await shown(), cards);
    await page.screenshot({ path: `test-results/skill-pile/guanxing-${label}.png` });
    await transfer({ FromZone: 1, FromID: 255, FromPosition: edge, ToZone: 5, ToID: side + 1, MoveType: 1 });
    await waitForCount(side, remaining.length);
    assert.deepEqual(await shown(), remaining);
    await page.keyboard.up(shortcut);
  }
  const steps = [];
  const recordBottom = async (step, ids) => {
    await waitForCount(1, ids.length);
    await page.waitForFunction(() => {
      const { journal, manager } = window[Symbol.for('sgs.ol.toolbox.core')];
      const event = journal.events.findLast(e => ['PubGsCMoveCard', 'GsCRoleOptTargetNtf'].includes(e.type));
      return event && manager.slots.get('cards').state.lastSeq >= event.seq;
    });
    const displayed = await shown();
    assert.deepEqual(displayed, ids, step);
    assert.equal(await overlay.locator('.sgs-card-hud-caption').textContent(), '牌堆底 · 最底在右');
    steps.push({ step, shownLeftToRight: displayed });
  };
  await page.evaluate(() => {
    const cards = window.__SGS_TOOLBOX_DEMO__.cards;
    for (const [id, name, suit, number, type] of [
      [21,'闪',1,2,1], [22,'桃',1,6,1], [23,'火杀',2,4,1], [24,'无中生有',1,7,2], [25,'闪',2,9,1],
      [28,'杀',3,8,1], [29,'酒',4,9,1], [30,'决斗',3,1,2], [31,'过河拆桥',4,3,2], [32,'桃',1,8,1],
    ]) cards[id] = { id, name, suit, number, type };
  });
  await emit({ ClassName: 'MsgGamePlayCardNtf', CardList: Array.from({length:12}, (_,i) => i + 21) });
  const skillMove = (SpellID, FromZone, ToZone, fields = {}) =>
    transfer({ SpellID, FromZone, ToZone, SrcSeatID: 0, ...fields });
  await skillMove(0, 1, 5, { FromPosition: 65280, ToID: 0, CardIDs: [21,22,23,24,25], CardCount: 5 });
  for (const id of [25,24,23,22,21]) await skillMove(3543, 5, 1, { FromID: 0, ToPosition: 0, CardIDs: [id] });
  await emit({ ClassName: 'decodeGameDealPileTopCardList', IsResume: true, list_card_id: [32,31,30,29,28] });
  const siqiChoices = Params => emit({ ClassName: 'GsCRoleOptTargetNtf', SpellID: 3543, SrcSeatID: 0, Type: 28, Params });
  await waitForCount(1, 5);
  await page.keyboard.down('2');
  await siqiChoices([21,22,23]);
  await recordBottom('思泣亮出三张，尚无移牌', [25,24,23,22,21]);
  await skillMove(3543, 1, 8, { FromPosition: 65282, ToZoneParam: 3543, MoveType: 6, CardCount: 3 });
  await siqiChoices([22]);
  await recordBottom('三张进入技能区，再次选牌', [25,24]);
  await skillMove(3543, 8, 3, { FromZoneParam: 3543, CardIDs: [22], MoveType: 2 });
  await skillMove(3543, 8, 2, { FromZoneParam: 3543, CardIDs: [0,23], CardCount: 2 });
  await skillMove(3543, 1, 5, { ToID: 0, MoveType: 1, CardCount: 2 });
  await recordBottom('思泣结算，从堆顶补摸两张', [25,24]);
  await page.screenshot({ path: 'test-results/skill-pile/siqi-after-three.png' });
  await page.keyboard.up('2');
  await page.keyboard.down('3');
  assert.equal(await overlay.locator('.sgs-card-hud-caption').textContent(), '本回合弃牌 · 新的在右');
  const publicDiscards = await shown();
  assert.deepEqual(publicDiscards, [21,23]);
  steps.push({ step: '思泣的公开弃牌', shownLeftToRight: publicDiscards });
  await page.screenshot({ path: 'test-results/skill-pile/siqi-public-discard.png' });
  await page.keyboard.up('3');
  await page.keyboard.down('2');
  await skillMove(0, 5, 5, { FromID: 0, ToID: 1, CardIDs: [32] });
  await skillMove(3544, 5, 2, { SrcSeatID: 1, FromID: 1, CardIDs: [32], MoveType: 4 });
  await skillMove(3543, 2, 1, { SrcSeatID: 1, ToPosition: 65282 });
  await skillMove(3544, 1, 8, { SrcSeatID: 1, FromPosition: 65282, ToZoneParam: 3544, MoveType: 6, CardCount: 2, CardIDs: [30,29] });
  await skillMove(3544, 8, 5, { SrcSeatID: 1, FromZoneParam: 3544, ToID: 1, CardIDs: [0] });
  await skillMove(3544, 8, 2, { SrcSeatID: 1, FromZoneParam: 3544, CardIDs: [30] });
  await recordBottom('巧织弃红牌触发思泣，翻堆顶后取一张', [25,24,32]);
  const qiaozhiHand = overlay.locator('.sgs-card-seat-reveal[data-seat-id="1"]');
  await qiaozhiHand.locator('[data-card-id="29"]:not(.is-possible)').waitFor();
  assert.equal(await qiaozhiHand.locator('[data-card-id="30"]').count(), 0);
  await page.screenshot({ path: 'test-results/skill-pile/qiaozhi-after-selection.png' });
  await skillMove(0, 1, 5, { FromPosition: 0, ToID: 1, MoveType: 1 });
  await recordBottom('后来从堆底摸走刚放回的红牌', [25,24]);
  await page.keyboard.up('2');
  const yichengSteps = [];
  const recordTop = async (steps, step, ids, displayCount = 0) => {
    const caption = displayCount ? '易城展示 · 待结算' : '牌堆顶 · 最顶在左';
    const buttonText = displayCount ? `展 ${displayCount}` : `顶 ${ids.length}`;
    await page.waitForFunction(({ caption, ids, buttonText }) => {
      const root = document.querySelector('[data-sgs-cards-overlay]').shadowRoot;
      const shown = Array.from(root.querySelectorAll('.sgs-card-hud-list [data-card-id]'), el => Number(el.dataset.cardId));
      return root.querySelector('.sgs-card-hud-actions button').textContent === buttonText &&
        root.querySelector('.sgs-card-hud-caption').textContent === caption &&
        shown.length === ids.length && shown.every((id, i) => id === ids[i]);
    }, { caption, ids, buttonText });
    assert.deepEqual(await shown(), ids, step);
    assert.equal(await overlay.locator('.sgs-card-hud-caption').textContent(), caption);
    if (displayCount && ids.length > displayCount) {
      assert.equal(await overlay.locator('.sgs-card-hud-pile-caption').textContent(), '牌堆顶 · 最顶在左');
    }
    steps.push({ step, buttonText, caption, shownLeftToRight: ids });
  };
  const zuilunSteps = [];
  await page.evaluate(() => {
    const { cards } = window.__SGS_TOOLBOX_DEMO__;
    for (const [id, name, suit, number] of [[41, '桃', 1, 5], [42, '桃', 2, 12], [43, '杀', 3, 9]]) {
      cards[id] = { id, name, suit, number, type: 1 };
    }
  });
  await emit({ ClassName: 'MsgGamePlayCardNtf', CardList: [41,42,43,24,25] });
  await page.waitForFunction(() => window[Symbol.for('sgs.ol.toolbox.core')].manager.slots.get('cards').state.deckIds.includes(41));
  await page.evaluate(() => window[Symbol.for('sgs.ol.toolbox.core')].journal.push('toolbox:snapshot', { selfSeatId: 0 }));
  await emit({ ClassName: 'decodeGameDealPileTopCardList', IsResume: true, list_card_id: [42,41,43,24,25] });
  await page.keyboard.down('1');
  await recordTop(zuilunSteps, '罪论发动前的牌堆顶', [42,41,43,24,25]);
  await skillMove(818, 1, 3, { FromPosition: 0, CardCount: 3, CardIDs: [42,41,43], MoveType: 6 });
  await emit({ ClassName: 'GsCRoleOptTargetNtf', SpellID: 818, SeatID: 0, SrcSeatID: 0, Type: 29, Param: 1, Params: [42,41,43] });
  for (const Datas of [[0,1,1], [2,3,2], [0]]) {
    await emit({ ClassName: 'CGsRoleSpellOptRep', SpellID: 0, SeatID: 0, Type: 12, Datas });
  }
  await skillMove(818, 3, 5, { ToID: 0, CardIDs: [43] });
  await recordTop(zuilunSteps, '罪论获得黑桃九杀，回顶尚未发生', [24,25]);
  await skillMove(818, 3, 1, { ToPosition: 0, CardCount: 2, CardIDs: [0,0] });
  await recordTop(zuilunSteps, '换序后先放回红桃五桃和方片Q桃', [41,42,24,25]);
  await page.screenshot({ path: 'test-results/skill-pile/zuilun-return.png' });
  await emit({ ClassName: 'GsCUpdateRoleDataExNtf', SeatID: 0, IsSpell: false, DataID: 16, Datas: [0,0,818] });
  await skillMove(3912, 1, 5, { ToID: 0, MoveType: 1 });
  await recordTop(zuilunSteps, '濯名摸走红桃五桃，方片Q桃成为堆顶', [42,24,25]);
  assert.deepEqual(await page.evaluate(() => {
    const state = window[Symbol.for('sgs.ol.toolbox.core')].manager.slots.get('cards').state;
    return [state.cards[41].locations, state.cards[43].locations];
  }), [['5:0'], ['5:0']]);
  await page.screenshot({ path: 'test-results/skill-pile/zuilun-after-draw.png' });
  await writeFile('test-results/skill-pile/zuilun.json', JSON.stringify({ environment: 'local browser simulation', pluginVersion, steps: zuilunSteps }, null, 2) + '\n');
  await page.keyboard.up('1');

  const prompt = (Type, Params) => emit({ ClassName: 'GsCRoleOptTargetNtf', SpellID: 3440, SeatID: 0, SrcSeatID: 0, Type, Params });
  const order = MData => emit({ ClassName: 'MsgClientOperateInGameNtf', Type: 0, MsgID: 9, SeatID: 0, MData });
  await emit({ ClassName: 'MsgGamePlayCardNtf', CardList: Array.from({ length: 12 }, (_, i) => i + 21) });
  await page.keyboard.down('1');
  await skillMove(3440, 1, 3, { MoveType: 21, FromPosition: 0, CardCount: 2, CardIDs: [31,30] });
  await recordTop(yichengSteps, '仅展示的牌仍在堆顶', [31,30]);
  await page.screenshot({ path: 'test-results/skill-pile/yicheng-only-show.png' });
  await page.keyboard.up('1');
  for (const CardIDs of [[31,30], []]) {
    await emit({ ClassName: 'MsgGamePlayCardNtf', CardList: Array.from({ length: 12 }, (_, i) => i + 21) });
    await page.keyboard.down('1');
    await skillMove(3440, 1, 3, { MoveType: 6, CardCount: 2, CardIDs });
    if (!CardIDs.length) {
      await recordTop(yichengSteps, '未知移牌尚未亮出牌面', []);
      await prompt(28, [31,30]);
    }
    await recordTop(yichengSteps, CardIDs.length ? '移到处理区即亮牌' : '选择窗口亮牌，尚未操作', [31,30], 2);
    await page.screenshot({ path: `test-results/skill-pile/yicheng-${CardIDs.length ? 'visible-transfer' : 'opening-prompt'}.png` });
    await page.keyboard.up('1');
  }
  for (const exchangeAll of [false, true]) {
    await emit({ ClassName: 'MsgGamePlayCardNtf', CardList: Array.from({ length: 12 }, (_, i) => i + 21) });
    await skillMove(0, 1, 5, { FromPosition: 65280, ToID: 0, CardIDs: [21,22,23,24], CardCount: 4 });
    for (const id of [22,21]) await skillMove(3543, 5, 1, { FromID: 0, ToPosition: 0, CardIDs: [id] });
    await emit({ ClassName: 'decodeGameDealPileTopCardList', IsResume: true, list_card_id: [31,30,29] });
    await prompt(28, [31,30]);
    await waitForCount(0, 3);
    await page.keyboard.down('1');
    await recordTop(yichengSteps, '易城亮牌，保留更深一张', [31,30,29]);
    await skillMove(3440, 1, 3, { MoveType: 6, CardCount: 2 });
    await recordTop(yichengSteps, '亮牌移至处理区，仍可查看明牌和堆顶', [31,30,29], 2);
    if (!exchangeAll) await page.screenshot({ path: 'test-results/skill-pile/yicheng-pending.png' });
    await order([31,23]);
    await skillMove(3440, 3, 5, { ToID: 0, CardIDs: [30] });
    await skillMove(3440, 5, 3, { FromID: 0, CardIDs: [23] });
    await prompt(29, [31,23]);
    await recordTop(yichengSteps, '交换后的展示牌仍在处理区', [31,23,29], 2);
    if (exchangeAll) {
      await order([30,24]);
      await skillMove(3440, 5, 1, { FromID: 0, CardCount: 2 });
      await skillMove(3440, 3, 5, { ToID: 0, CardCount: 2, CardIDs: [31,23] });
      await recordTop(yichengSteps, '整手交换，按拖动后的顺序放回', [30,24,29]);
    } else {
      await order([]);
      await skillMove(3440, 3, 1, { CardCount: 2 });
      await recordTop(yichengSteps, '取消整手交换，放回等量交换后的牌', [31,23,29]);
    }
    await waitForCount(1, 2);
    await page.screenshot({ path: `test-results/skill-pile/yicheng-${exchangeAll ? 'reorder' : 'cancel'}.png` });
    await skillMove(0, 1, 5, { FromPosition: 65280, ToID: 1, MoveType: 1 });
    await recordTop(yichengSteps, '摸走堆顶第一张', exchangeAll ? [24,29] : [23,29]);
    await page.keyboard.up('1');
  }
  const zongxuanSteps = [];
  for (const { skill, discarder, label, screenshot, ToPosition } of [
    { skill: 452, discarder: 0, label: '虞翻', screenshot: 'standard', ToPosition: 0 },
    { skill: 3421, discarder: 1, label: '界虞翻（上家弃牌）', screenshot: 'boundary', ToPosition: 65282 },
  ]) {
    await emit({ ClassName: 'MsgGamePlayCardNtf', CardList: Array.from({ length: 12 }, (_, i) => i + 21) });
    await skillMove(0, 1, 5, { FromPosition: 65280, ToID: discarder, CardIDs: [21,22,23,24,25], CardCount: 5 });
    for (const id of [25,24]) await skillMove(3543, 5, 1, { FromID: discarder, ToPosition: 0, CardIDs: [id] });
    await skillMove(0, 5, 2, { FromID: discarder, CardIDs: [21,22,23], CardCount: 3, MoveType: 4 });
    await emit({ ClassName: 'decodeGameDealPileTopCardList', IsResume: true, list_card_id: [31,30] });
    if (skill === 452) await skillMove(skill, 2, 2, { CardIDs: [21,22,23], CardCount: 3, MoveType: 21 });
    else await emit({ ClassName: 'GsCRoleOptTargetNtf', SpellID: skill, SeatID: 0, SrcSeatID: 0, Type: 24, Params: [21,22,23] });
    await waitForCount(0, 2);
    await page.keyboard.down('1');
    await recordTop(zongxuanSteps, `${label}选择弃牌，保留原堆顶`, [31,30]);
    await skillMove(skill, 2, 1, { ToPosition, CardIDs: [23,21], CardCount: 2 });
    await recordTop(zongxuanSteps, `${label}确认回堆，按摸牌顺序展示`, [21,23,31,30]);
    await waitForCount(1, 2);
    await waitForCount(2, 1);
    await page.screenshot({ path: `test-results/skill-pile/zongxuan-${screenshot}.png` });
    await skillMove(0, 1, 5, { FromPosition: 65280, ToID: 2, MoveType: 1 });
    await recordTop(zongxuanSteps, `${label}摸走堆顶第一张`, [23,31,30]);
    await page.keyboard.up('1');
    await page.keyboard.down('3');
    assert.deepEqual(await shown(), [22]);
    await page.keyboard.up('3');
  }
  const zhenhuanSteps = [];
  await emit({ ClassName: 'MsgGamePlayCardNtf', CardList: [21,22,23,24,25,28,29,30,31,32] });
  await skillMove(0, 1, 2, { FromPosition: 65280, CardIDs: [21,22,23], CardCount: 3, MoveType: 4 });
  await emit({ ClassName: 'decodeGameDealPileTopCardList', IsResume: true, list_card_id: [31,30] });
  await waitForCount(2, 3);
  await page.keyboard.down('1');
  await recordTop(zhenhuanSteps, '震寰发动前的已知堆顶', [31,30]);
  await emit({ ClassName: 'PubGsCUseSpell', SeatID: 0, SpellID: 7180, Params: [25] });
  await skillMove(7180, 2, 1, { ToPosition: 65280, CardIDs: [23,21,22], CardCount: 3 });
  await waitForCount(2, 0);
  await recordTop(zhenhuanSteps, '按组洗回三张，保留下面两张已知牌', [31,30]);
  const unknowns = overlay.locator('.sgs-card-hud-list .sgs-card-chip.is-possible');
  assert.deepEqual(await unknowns.allTextContents(), ['？','？','？']);
  await page.screenshot({ path: 'test-results/skill-pile/zhenhuan-top.png' });
  await skillMove(0, 1, 5, { FromPosition: 65280, ToID: 1, CardCount: 3, MoveType: 1 });
  await unknowns.first().waitFor({ state: 'detached' });
  await recordTop(zhenhuanSteps, '三张摸完后露出原先的两张', [31,30]);
  await page.keyboard.up('1');
  const tianhouSteps = [];
  await emit({ ClassName: 'MsgGamePlayCardNtf', CardList: [21,22,23,24,25,28,29,30,31,32] });
  await skillMove(0, 1, 5, { FromPosition: 65280, ToID: 0, CardIDs: [21,22], CardCount: 2 });
  await emit({ ClassName: 'decodeGameDealPileTopCardList', IsResume: true, list_card_id: [31,30,29,28] });
  await waitForCount(0, 4);
  await page.keyboard.down('1');
  await emit({ ClassName: 'GsCRoleOptTargetNtf', SpellID: 3903, SeatID: 0, SrcSeatID: 0, TargetSeatID: 255, Type: 28, Param: 0, Params: [3,2,31,30,29,21,22] });
  await recordTop(tianhouSteps, '天候2025查看堆顶三张，保留更深一张', [31,30,29,28]);
  await skillMove(3903, 1, 10, { FromPosition: 65282, ToID: 0, CardIDs: [29,30,31], CardCount: 3 });
  await skillMove(3903, 5, 10, { FromID: 0, ToID: 0, CardIDs: [21], CardCount: 1 });
  await skillMove(3903, 10, 1, { FromID: 0, ToID: 255, FromPosition: 65282, ToPosition: 0, CardCount: 3 });
  await skillMove(3903, 10, 5, { FromID: 0, ToID: 0, CardIDs: [30], CardCount: 1 });
  await recordTop(tianhouSteps, '天候2025交换单张后按原槽位回顶', [31,21,29,28]);
  await emit({ ClassName: 'GsCRoleOptTargetNtf', SpellID: 3903, SeatID: 0, SrcSeatID: 0, Type: 29, Params: [0,31,21,29] });
  await recordTop(tianhouSteps, '天候2025二段选牌通知保持更深堆顶', [31,21,29,28]);
  await page.screenshot({ path: 'test-results/skill-pile/tianhou2025-top.png' });
  await skillMove(0, 1, 5, { FromPosition: 65280, ToID: 1, MoveType: 1 });
  await recordTop(tianhouSteps, '摸走天候2025堆顶第一张', [21,29,28]);
  await page.keyboard.up('1');
  const qieyiSteps = [];
  await emit({ ClassName: 'MsgGamePlayCardNtf', CardList: Array.from({ length: 12 }, (_, i) => i + 21) });
  await skillMove(3652, 1, 1, { FromPosition: 0, CardIDs: [31,30], CardCount: 2, MoveType: 21 });
  await waitForCount(0, 2);
  await page.keyboard.down('1');
  await recordTop(qieyiSteps, '切议展示的两张牌按顺序记入牌堆顶', [31,30]);
  await page.screenshot({ path: 'test-results/skill-pile/qieyi-top.png' });
  await skillMove(3652, 1, 5, { ToID: 0 });
  await recordTop(qieyiSteps, '切议获得第一张后，堆顶剩下第二张', [30]);
  await skillMove(0, 1, 5, { FromPosition: 65280, ToID: 1, MoveType: 1 });
  await recordTop(qieyiSteps, '第二张被摸走后，清空已知堆顶', []);
  await page.keyboard.up('1');

  // Cover a long, pinned, explicitly sorted list with two transient views.
  const discardIds = Array.from({ length: 72 }, (_, i) => i + 1);
  await page.evaluate(ids => {
    const { cards } = window.__SGS_TOOLBOX_DEMO__;
    const names = ['闪', '杀', '桃', '酒', '火杀'];
    for (const id of ids) cards[id] = { id, name: names[id % names.length], suit: 1 + id % 4, number: 1 + id % 13, type: 1 };
  }, discardIds);
  await emit({ ClassName: 'MsgGamePlayCardNtf', CardList: discardIds });
  await emit({ ClassName: 'PubGsCMoveCard', FromID: 0, FromZone: 5, ToID: 255, ToZone: 2,
    CardIDs: discardIds, CardCount: discardIds.length, MoveType: 2 });
  await waitForCount(2, discardIds.length);
  const discard = overlay.locator('.sgs-card-hud-actions button').nth(2);
  const scroll = overlay.locator('.sgs-card-hud-scroll');
  const number = overlay.locator('.sgs-card-hud-list').getByRole('button', { name: '点数', exact: true });
  const captureHud = async name => {
    const clip = await overlay.locator('.sgs-card-hud').evaluate(hud => {
      const box = hud.getBoundingClientRect(), list = hud.querySelector('.sgs-card-hud-list').getBoundingClientRect();
      return { x: box.left - 4, y: box.top - 4, width: list.right - box.left + 8, height: list.bottom - box.top + 8 };
    });
    await page.screenshot({ clip, path: 'test-results/skill-pile/shortcut-' + name + '.png' });
  };
  await discard.click();
  await overlay.locator('.sgs-card-hud-more').click();
  await number.click();
  await page.mouse.move(5,5);
  const storedOrder = await shown();
  assert.equal(storedOrder.length, discardIds.length);
  assert.notDeepEqual(storedOrder, discardIds);
  const offset = await scroll.evaluate(el => { el.scrollTop = 218; return el.scrollTop; });
  assert.ok(offset > 0);
  await page.keyboard.down('4');
  const caption = overlay.locator('.sgs-card-hud-caption');
  assert.equal(await caption.innerText(), '本回合弃牌 · 花色顺序');
  assert.notDeepEqual(await shown(), storedOrder);
  assert.equal(await scroll.evaluate(el => el.scrollTop), 0);
  assert.equal(await discard.getAttribute('aria-pressed'), 'true');
  assert.match(await discard.getAttribute('title'), /按住 3.*4 花色/);
  await captureHud('held');
  await page.keyboard.down('2');
  assert.equal(await caption.innerText(), '牌堆底 · 最底在右');
  await page.keyboard.up('2');
  assert.equal(await caption.innerText(), '本回合弃牌 · 花色顺序');
  await page.keyboard.up('4');
  assert.equal(await caption.innerText(), '本回合弃牌 · 点数顺序');
  assert.deepEqual(await shown(), storedOrder);
  assert.equal(await scroll.evaluate(el => el.scrollTop), offset);
  assert.equal(await number.evaluate(b => b.getRootNode().activeElement === b), true);
  await captureHud('restored');
  assert.deepEqual(errors, []);
  await writeFile('test-results/skill-pile/xuelingyun.json', JSON.stringify({ environment: 'local browser simulation', pluginVersion, steps }, null, 2) + '\n');
  await writeFile('test-results/skill-pile/yicheng.json', JSON.stringify({ environment: 'local browser simulation', pluginVersion, steps: yichengSteps }, null, 2) + '\n');
  await writeFile('test-results/skill-pile/zongxuan.json', JSON.stringify({ environment: 'local browser simulation', pluginVersion, steps: zongxuanSteps }, null, 2) + '\n');
  await writeFile('test-results/skill-pile/zhenhuan.json', JSON.stringify({ environment: 'local browser simulation', pluginVersion, steps: zhenhuanSteps }, null, 2) + '\n');
  await writeFile('test-results/skill-pile/tianhou2025.json', JSON.stringify({ environment: 'local browser simulation', pluginVersion, steps: tianhouSteps }, null, 2) + '\n');
  await writeFile('test-results/skill-pile/qieyi.json', JSON.stringify({ environment: 'local browser simulation', pluginVersion, steps: qieyiSteps }, null, 2) + '\n');
  console.log('Siqi, Qiaozhi, Jieli, Wengua, Guanxing, Yi Cheng, Zongxuan, Zhenhuan, TianHou2025 and Qieyi HUD pile sequences passed. Evidence in test-results/skill-pile.');
} finally { await browser.close(); await market.close(); }
