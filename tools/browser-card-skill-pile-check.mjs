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
  const emit = payload => page.evaluate(payload => window.__SGS_DEMO_EMIT__(payload), payload);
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
  await skillMove(3543, 8, 2, { FromZoneParam: 3543, CardIDs: [21,23], CardCount: 2 });
  await skillMove(3543, 1, 5, { ToID: 0, MoveType: 1, CardCount: 2 });
  await recordBottom('思泣结算，从堆顶补摸两张', [25,24]);
  await page.screenshot({ path: 'test-results/skill-pile/siqi-after-three.png' });
  await skillMove(3544, 5, 2, { FromID: 0, CardIDs: [32], MoveType: 4 });
  await skillMove(3543, 2, 1, { ToPosition: 65282 });
  await skillMove(3544, 1, 8, { FromPosition: 65282, ToZoneParam: 3544, MoveType: 6, CardCount: 2, CardIDs: [30,29] });
  await skillMove(3544, 8, 5, { FromZoneParam: 3544, ToID: 0, CardIDs: [29] });
  await skillMove(3544, 8, 2, { FromZoneParam: 3544, CardIDs: [30] });
  await recordBottom('巧织弃红牌触发思泣，翻堆顶后取一张', [25,24,32]);
  await page.screenshot({ path: 'test-results/skill-pile/qiaozhi-after-selection.png' });
  await skillMove(0, 1, 5, { FromPosition: 0, ToID: 1, MoveType: 1 });
  await recordBottom('后来从堆底摸走刚放回的红牌', [25,24]);
  await page.keyboard.up('2');
  const yichengSteps = [];
  const recordTop = async (steps, step, ids) => {
    await waitForCount(0, ids.length);
    assert.deepEqual(await shown(), ids, step);
    assert.equal(await overlay.locator('.sgs-card-hud-caption').textContent(), '牌堆顶 · 最顶在左');
    steps.push({ step, shownLeftToRight: ids });
  };
  for (const exchangeAll of [false, true]) {
    await emit({ ClassName: 'MsgGamePlayCardNtf', CardList: Array.from({ length: 12 }, (_, i) => i + 21) });
    await skillMove(0, 1, 5, { FromPosition: 65280, ToID: 0, CardIDs: [21,22,23,24], CardCount: 4 });
    for (const id of [22,21]) await skillMove(3543, 5, 1, { FromID: 0, ToPosition: 0, CardIDs: [id] });
    await emit({ ClassName: 'decodeGameDealPileTopCardList', IsResume: true, list_card_id: [31,30,29] });
    const prompt = (Type, Params) => emit({ ClassName: 'GsCRoleOptTargetNtf', SpellID: 3440, SeatID: 0, SrcSeatID: 0, Type, Params });
    const order = MData => emit({ ClassName: 'MsgClientOperateInGameNtf', Type: 0, MsgID: 9, SeatID: 0, MData });
    await prompt(28, [31,30]);
    await waitForCount(0, 3);
    await page.keyboard.down('1');
    await recordTop(yichengSteps, '易城亮牌，保留更深一张', [31,30,29]);
    await skillMove(3440, 1, 3, { MoveType: 6, CardCount: 2 });
    await order([31,23]);
    await skillMove(3440, 3, 5, { ToID: 0, CardIDs: [30] });
    await skillMove(3440, 5, 3, { FromID: 0, CardIDs: [23] });
    await prompt(29, [31,23]);
    await recordTop(yichengSteps, '交换后的展示牌仍在处理区', [29]);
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
  assert.deepEqual(errors, []);
  await writeFile('test-results/skill-pile/xuelingyun.json', JSON.stringify({ environment: 'local browser simulation', pluginVersion, steps }, null, 2) + '\n');
  await writeFile('test-results/skill-pile/yicheng.json', JSON.stringify({ environment: 'local browser simulation', pluginVersion, steps: yichengSteps }, null, 2) + '\n');
  await writeFile('test-results/skill-pile/zongxuan.json', JSON.stringify({ environment: 'local browser simulation', pluginVersion, steps: zongxuanSteps }, null, 2) + '\n');
  await writeFile('test-results/skill-pile/zhenhuan.json', JSON.stringify({ environment: 'local browser simulation', pluginVersion, steps: zhenhuanSteps }, null, 2) + '\n');
  console.log('Siqi, Qiaozhi, Jieli, Wengua, Guanxing, Yi Cheng, Zongxuan and Zhenhuan HUD pile sequences passed. Evidence in test-results/skill-pile.');
} finally { await browser.close(); await market.close(); }
