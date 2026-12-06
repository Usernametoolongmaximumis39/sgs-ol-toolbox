import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const out = resolve('test-results/knot-rate');
await mkdir(out, { recursive: true });
const source = await readFile(process.env.SGS_CLIENT_SOURCE || 'test-results/reference/client-static/sgsGame_a.js', 'utf8');
const start = source.indexOf('this.timesTitleTxt=', source.indexOf('"bless_qifu_times_bg"'));
const end = source.indexOf(',this.initData()', start);
assert.ok(start > 0 && end > start && end - start < 1200);
const layout = source.slice(start, end).replace(/\w+\.Create\(/g, 'Label.Create(')
  .replace(/\w+\.BLESSNEW_TIMES/g, '"祈福次数"').replace(/\w+\.HeiTi/g, '"Microsoft YaHei"');
const eventName = source.match(/\[28004\]="(\w+)"/)?.[1];
const lookup = source.match(/GetExchangeTimes\(t,i\)\{[^]*?return 0\}/)?.[0];
assert.equal(eventName, 'ClientExchangeInfoNtf');
assert.ok(lookup && lookup.length < 500);
const bundle = await build({ stdin: { contents: `
  export { createPluginNative } from './src/core/plugin-native.js';
  export { createKnotRate } from './src/plugins/ledger/knot-rate.js';
  export { ResourceScope } from './src/core/resources.js';
`, resolveDir: process.cwd() }, bundle: true, write: false, format: 'iife', globalName: 'Check' });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 340, height: 158 }, deviceScaleFactor: 1.5 });
  await page.setContent('<body style="margin:0"></body>');
  await page.addScriptTag({ path: resolve(process.env.SGS_LAYA_DIR || 'C:/Users/Admin/AppData/Local/Temp/sgsres/game', 'laya.core.min.js') });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.addScriptTag({ content: `window.layout = function(Label){${layout}}` });
  await page.addScriptTag({ content: `window.exchange = { ${lookup} };` });
  await page.evaluate(eventName => {
    Laya.init(340, 158);
    Laya.stage.bgColor = '#98714f';
    class Label extends Laya.Text {
      static Create(parent, text, fontSize, color, width, height, font) {
        const label = new Label();
        Object.assign(label, { text, fontSize, color, width, height, font });
        parent.addDrawChild(label);
        label.typeset();
        return label;
      }
      posInteger(x,y) { this.pos(Math.round(x), Math.round(y)); }
    }
    class Back extends Laya.Sprite {
      constructor() { super(); this.graphics.drawRect(0, 0, 129, 21, '#533822'); }
      posInteger(x,y) { this.pos(x,y); }
    }
    const task = Laya.stage.addChild(new Laya.Sprite()).pos(92, 103);
    task.addDrawChild = item => task.addChild(item);
    task.removeDrawChild = item => item.destroy();
    task.bgTex = task.addChild(new Back()).size(129,21).pos(0,-21);
    window.layout.call(task, Label);
    task.timesTitleNumTxt.text = '1803';
    const win = { taskUI: task, selectId: 108 };
    task.roundID = 108;
    const scope = new Check.ResourceScope();
    const state = { count: 41, id:880, exchange_id:1, times:1 };
    const proxy = new Laya.EventDispatcher();
    window.exchange.ExchangeItems = [state, { id:880, exchange_id:20, times:20 }, { id:866, exchange_id:1, times:999 }];
    proxy.on(eventName, window.exchange, () => {});
    const shop = { type:3, pram:'108', id:880, itemid:13411901, goods:[{ Id:1, exchangecount1:300 },{ Id:20, exchangecount1:1 }] };
    const windows = { BlessNewWindowView: win };
    class Manager { static managerList = []; }
    class WindowManager extends Manager { WindowInstanceDict = { getStringKey: k => windows[k] }; }
    const dispatcher = new Laya.EventDispatcher();
    dispatcher.on('OPEN_WINDOW', new WindowManager(), () => {});
    const ctx = { scope, window, game: {
      getDispatcher: () => dispatcher,
      getConfigData: () => ({ root:{ Common:[{ ...shop, pram:'104', id:866 }, shop] } }),
      getServerProxy: () => proxy, getClass: () => null
    } };
    ctx.native = Check.createPluginNative(ctx);
    const tick = Check.createKnotRate(ctx, round => round === 108 ? { id:13411901, count:state.count }
      : round === 114 ? { id:13412101, count:null } : null);
    window.fixture = { task, win, state, tick, scope, proxy, eventName, windows, Manager };
  }, eventName);
  const rate = () => page.evaluate(() => { const { task, tick } = fixture; tick(); return task._children.map(n => n.text || ''); });
  assert.deepEqual(await rate(), ['', '祈福次数:', '1803', '', '出节率:', '20.02%']);
  await page.waitForTimeout(120);
  await page.screenshot({ path: resolve(out, 'rate.png') });
  await page.evaluate(() => fixture.proxy.offAll(fixture.eventName));
  assert.equal((await rate()).at(-1), '待记录');
  await page.evaluate(() => fixture.proxy.on(fixture.eventName, window.exchange, () => {}));
  await page.evaluate(() => { fixture.state.count += 300; fixture.state.times = 0; });
  assert.equal((await rate()).at(-1), '20.02%');
  await page.evaluate(() => { fixture.task.timesTitleNumTxt.text = '0'; });
  assert.equal((await rate()).at(-1), '—');
  await page.evaluate(() => { fixture.win.selectId = fixture.task.roundID = 109; });
  assert.equal((await rate()).length, 3);
  await page.evaluate(() => { fixture.win.selectId = fixture.task.roundID = 108; });
  assert.equal((await rate()).length, 6);
  await page.evaluate(() => {
    const { win, task, Manager, proxy, eventName } = fixture;
    win.selectId = task.roundID = 114;
    task.timesTitleNumTxt.text = '1803';
    win.tongxinTxt = { text: '38' };
    proxy.offAll(eventName);
    Manager.managerList.push(window.exchange);
    window.exchange.ExchangeItems = [{ id:922, exchange_id:1, times:1 }, { id:922, exchange_id:3, times:1 },
      { id:917, exchange_id:1, times:999 }];
  });
  assert.equal((await rate()).at(-1), '请开商店');
  await page.evaluate(() => {
    fixture.windows.BlessNewShopWindow = { roundID:114, blessExchangeVO:{ id:922, itemid:13412101,
      goods:[{ Id:1, exchangecount1:1000 }, { Id:3, exchangecount1:450 }, { Id:26, exchangecount1:9 }] } };
  });
  assert.equal((await rate()).at(-1), '82.53%');
  await page.waitForTimeout(120);
  await page.screenshot({ path: resolve(out, 'anniversary.png') });
  await page.evaluate(() => {
    delete fixture.windows.BlessNewShopWindow;
    fixture.win.tongxinTxt.text = '20';
    window.exchange.ExchangeItems.push({ id:922, exchange_id:26, times:2 });
  });
  assert.equal((await rate()).at(-1), '82.53%');
  await page.evaluate(() => { fixture.win.tongxinTxt.text = '0'; });
  assert.equal((await rate()).at(-1), '81.42%');
  await page.evaluate(() => fixture.scope.dispose());
  assert.equal((await rate()).length, 3);
  console.log('Laya 模拟通过，使用经典版次数布局、模拟商店和背包。');
} finally { await browser.close(); }
