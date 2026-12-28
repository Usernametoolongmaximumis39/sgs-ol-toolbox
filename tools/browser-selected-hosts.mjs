// No live server or user profile. Drive the actual built panels with local fixtures.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createMarketServer } from './market-server.mjs';

const market = await createMarketServer({ rootDir:'release/market', port:0 });
const errors = [];
let browser;
try {
  browser = await chromium.launch({ channel:process.env.SGS_BROWSER || 'chrome' });
  const page = await browser.newPage({ viewport:{ width:1024, height:900 } });
  page.setDefaultTimeout(6000);
  page.setDefaultNavigationTimeout(30000);
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => route.request().url().startsWith(market.url + '/') ? route.continue() : route.abort());
  const host = page.locator('[data-sgs-toolbox="core"]');
  const open = async (file, category) => {
    await page.goto(market.url+'/dev/'+file+'.html');
    await page.waitForFunction(() => window[Symbol.for('sgs.ol.toolbox.core')]?.manager);
    await host.locator('[data-category='+category+']').click();
  };
  const push = (type, data={}) => page.evaluate(([type,data]) => {
    window[Symbol.for('sgs.ol.toolbox.core')].journal.push(type,data);
  }, [type,data]);
  const fits = async box => {
    await box.evaluate(node => { node.style.maxWidth='248px'; });
    assert.ok(await box.evaluate(node => node.scrollWidth <= node.clientWidth+2), 'narrow panel overflow');
  };
  await open('index','game');
  // The demo starts its own deal on a load timer. Finish that deal before injecting events.
  await page.waitForFunction(() => document.getElementById('event-log')?.textContent.includes('MsgGamePlayCardNtf'));
  const cards = host.locator('.sgs-card-settings');
  await cards.locator('summary').first().click();
  for (const key of ['notes','large','trail','peek']) {
    const input = cards.locator('[data-setting='+key+']');
    assert.equal(await input.isChecked(),false);
    await input.evaluate(node => node.click());
  }
  await push('MsgGamePlayCardNtf',{CardList:[1,2,3,4]});
  await push('toolbox:snapshot',{inGame:true,selfSeatId:0,seats:[{seatId:0},{seatId:1}]});
  await push('MsgGameTurnNtf',{SeatID:0,TurnCnt:1});
  const memo = cards.getByPlaceholder(/空格分隔/).first();
  await memo.fill('甲 乙');
  await push('PubGsCMoveCard',{FromZone:1,ToZone:5,ToID:0,FromPosition:65280,MoveType:1,CardCount:1,CardIDs:[1]});
  assert.equal(await memo.inputValue(),'乙');
  await push('PubGsCMoveCard',{FromZone:1,ToZone:5,ToID:0,MoveType:1,CardCount:1,CardIDs:[2]});
  assert.equal(await memo.inputValue(),'');
  await push('PubGsCUseCard',{SeatID:0, CardID:3,useType:1});
  assert.match(await host.locator('.sgs-card-trail').innerText(),/♦/);
  const peek = page.locator('.sgs-card-glance');
  await page.keyboard.press('F8');
  assert.equal(await peek.isVisible(), false);
  await memo.blur();
  await page.keyboard.down('F8');
  await peek.waitFor();
  assert.match(await peek.innerText(),/使用 1 次.*[\s\S]*入弃/);
  await page.keyboard.up('F8');
  assert.equal(await peek.isVisible(),false);
  await fits(cards);
  await host.locator('[data-category=manage]').click();
  await host.locator('[data-management-tab=appearance]').click();
  const flow = host.locator('[data-plugin-group=themes-flow]');
  const toggle = flow.getByLabel('按局势动态换色');
  assert.equal(await toggle.isChecked(), false);
  await toggle.evaluate(n => n.click());
  await push('MsgGameTurnNtf',{SeatID:0,TurnCnt:2});
  const layers = () => page.evaluate(() => window[Symbol.for('sgs.ol.toolbox.core')].themes.layers.size);
  assert.equal(await layers(),1);
  await push('ClientLeavetableRep');
  assert.equal(await layers(),0);
  await fits(flow);
  await page.goto(market.url+'/dev/info.html?plugin=appearances');
  await host.locator('[data-category=info]').click();
  await push('ClientLoginRep', { userID:41 });
  const records = host.getByText('同场记录与胜场目标',{exact:true}).first();
  await records.click();
  assert.match(await records.locator('..').innerText(),/双将分别记功/);
  await fits(records.locator('..'));
  const box = records.locator('..');
  await box.locator('input').first().fill('#11');
  await box.getByText('设定目标',{exact:true}).click();
  const settle = async partial => {
    await push('MsgGamePlayCardNtf',{CardList:[1,2,3],IsResume:partial});
    await push('toolbox:snapshot',{inGame:true,selfSeatId:0,seats:[{seatId:0},{seatId:1}]});
    await push('SmsgGameSetCharacter',{Infos:[{SeatID:0,CharacterID:11},{SeatID:1,CharacterID:12}]});
    const Players = [{ SeatID:0,Result:0 },{ SeatID:1,Result:1 }];
    await push('MsgGameOver',{Players});
    await push('MsgGameOver',{Players});
  };
  await settle(false);
  await settle(true);
  assert.match(await box.innerText(),/1 \/ 3 胜/);
  assert.match(await box.innerText(),/1 胜 \/ 共同出场 1 局/);
  await open('ledger','info');
  const tab = host.locator('[data-plugin-toggle="ledger"]');
  if (await tab.getAttribute('aria-current') !== 'true') {
    if (!await tab.isVisible()) await host.locator('.st-choose').click();
    await tab.click();
  }
  const budget = host.getByText('活动保底预算',{exact:true}).locator('..');
  await budget.locator('summary').click();
  for (const [i,value] of ['100','10','1','1000','2099-10-01'].entries()) {
    await budget.locator('input').nth(i).fill(value);
  }
  await budget.getByText(/还差 1112 元宝/).waitFor();
  await fits(budget);
  assert.deepEqual(errors,[]);
  console.log('PASS Chrome · 卡牌顶底、轨迹与 F8、动态主题、同场记录、账本保底，248px 布局');
} finally {
  await browser?.close();
  await market.close();
}
