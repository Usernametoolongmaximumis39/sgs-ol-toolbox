import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createMarketServer } from './market-server.mjs';
const market = await createMarketServer({ port: 0 });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
await mkdir('test-results/skill-pile', { recursive: true });
try {
  const page = await browser.newPage({ viewport: { width: 1100, height: 800 } });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(market.url + '/dev/index.html');
  const overlay = page.locator('[data-sgs-cards-overlay]');
  await overlay.locator('.sgs-card-hud-actions').waitFor();
  // Finish the demo's delayed opening deal before injecting another sequence.
  await page.waitForFunction(() => document.querySelector('#event-log')?.textContent.includes('MsgGamePlayCardNtf'));
  const emit = payload => page.evaluate(payload => window.__SGS_DEMO_EMIT__(payload), payload);
  const waitForCount = (side, count) => page.waitForFunction(({ side, count }) => {
    const buttons = document.querySelector('[data-sgs-cards-overlay]').shadowRoot.querySelectorAll('.sgs-card-hud-actions button');
    return Number(buttons[side]?.textContent.trim().split(' ').at(-1)) === count;
  }, { side, count });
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
  assert.deepEqual(errors, []);
  console.log('Siqi, Jieli, Wengua and Guanxing: HUD pile order and draw consumption passed; screenshots in test-results/skill-pile.');
} finally { await browser.close(); await market.close(); }
