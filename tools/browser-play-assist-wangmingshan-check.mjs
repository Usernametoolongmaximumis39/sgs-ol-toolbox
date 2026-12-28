import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { sourceScene } from '../tests/fixtures/native-card-tags.js';
import { nativeWallpaperFixture } from './native-wallpaper-fixture.mjs';

const out = resolve('test-results/play-assist/wangmingshan');
await mkdir(out, { recursive:true });
const file = resolve('test-results/reference/client-static/sgsGame_a.js');
const client = await readFile(file,'utf8');
const type = /\.r\("TanQue",(\w+)\)/.exec(client)[1];
const update = (await nativeWallpaperFixture(file)).nativeMethod(type,'UpdateRoleDataResponse');
const id = Number(/static DATA_TANQUE=(\d+)/.exec(client)[1]);
assert.equal(id,3433);
const bundle = await build({ stdin:{ resolveDir:process.cwd(), contents:
  "export {createRuntime} from './src/plugins/play-assist/runtime.js'; export {ResourceScope} from './src/core/resources.js';" },
  bundle:true, write:false, format:'iife', globalName:'Assist' });
const browser = await chromium.launch({ channel:'chrome', headless:true });
const page = await browser.newPage({ viewport:{ width:630, height:200 }, hasTouch:true, offline:true });
const errors = [], views = {};
page.on('pageerror', error => errors.push(error.message));
try {
  await page.setContent('<body style="margin:0"></body>');
  await page.addScriptTag({ path:process.env.SGS_LAYA_CORE || resolve(homedir(),'AppData/Local/Temp/sgsres/game/laya.core.min.js') });
  await page.addScriptTag({ content:bundle.outputFiles[0].text });
  await page.addScriptTag({ content:await sourceScene(file) });
  await page.evaluate(({ update, id }) => {
    // Real client record update and card tag methods. Use mock transport,
    // hand data, art and textures, as in the offline card-source exercise.
    const TanQue = new Function('rE', 'return class extends class { UpdateRoleDataResponse(){} } {' + update + '}')({ DATA_TANQUE:id });
    const spell = new TanQue(), data = new Map(), scope = new Assist.ResourceScope();
    const { CardUI, text } = window.sourceHand;
    Laya.init(630,200);
    Laya.stage.bgColor = '#17201f';
    const self = Laya.stage.addChild(new Laya.Sprite());
    const seat = self.seat = { Index:0, HasSkill:n => n === id,
      SeatStateDic:{ getNumberKey:n => data.get(n) }, UpdateState:(n,Value) => data.set(n,{ Value }) };
    const scene = { SelfSeatUi:self }, hand = self.cardContainer = { cardUis:[] };
    const title = text(self,'',18,12,16);
    let clicks = 0;
    for (const [i, [name, rank, num]] of [['闪','♦A',1],['杀','♣4',4],['桃','♥7',7],
      ['无懈可击','♠Q',12],['酒','♠K',13],['虚拟牌','',6]].entries()) {
      const card = new CardUI({ CardId:i+1, CardName:name, CardNumber:num, rank, red:/[♦♥]/.test(rank),
        IsVirtualCard:i === 5, TagArr1:i === 3 ? ['明置','应变'] : [] }, i % 2 === 1, true);
      self.addChild(card);
      card.bmpFlower = { y:19, height:17 };
      card.pos(18 + i*100,52);
      card.on('click', card, () => clicks++);
      hand.cardUis.push(card);
    }
    hand.cardUis[3].AddCardTag('暂存');
    const runtime = Assist.createRuntime({ window, document, ui:{}, scope, settings:{ get:(_,d) => d },
      game:{ getScene:() => scene, getSnapshot:() => ({inGame:true}) }, reportError(error) { throw error; } },
      () => ({ wangmingshanAssist:true }));
    window.demo = { hand, scope, runtime, clicks:() => clicks,
      snapshot() {
        runtime.tick();
        return hand.cardUis.map(ui => {
          const tag = ui.getChildByName('sgs-toolbox-tanque');
          if (!tag) return null;
          return { text:tag.label, x:tag.x, y:tag.y, w:tag.width, h:tag.height, mouse:tag.mouseEnabled, visible:tag.visible };
        });
      },
      show(n, gap) {
        spell.UpdateRoleDataResponse({ IsSpell:true, Datas:n ? [n] : [] }, seat);
        title.text = '弹雀   /   ' + (n ? '上一张点数为 ' + n : '没有可用点数');
        hand.cardUis.forEach((card,i) => card.x = 18 + gap*i);
        return this.snapshot();
      } };
  }, { update, id });
  const snap = async (name, rank, gap = 100) => {
    const rows = views[name] = await page.evaluate(([n,g]) => demo.show(n,g), [rank,gap]);
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    await page.screenshot({ path:resolve(out,name+'.png') });
    for (const row of rows.filter(Boolean)) {
      assert.equal(row.mouse,false);
      assert.equal(row.visible,true);
      assert.ok(row.x >= 0 && row.x+row.w <= gap && row.y >= -20 && row.y+row.h < 130);
      assert.ok(row.x <= 2 && row.x + row.w <= 31 && row.y >= 38 && row.y + row.h <= 55,
        '点差须贴左边缘，位于花色下方并避开插图中央及下方牌签');
    }
    return rows.map(row => row?.text || '');
  };
  const empty = Array(6).fill('');
  assert.deepEqual(await snap('none',0),empty);
  assert.deepEqual(await snap('hand',7),['差6','差3','差0','差5','差6','']);
  const mark = views.hand[0];
  await page.mouse.click(18+mark.x+10,52+mark.y+8);
  await page.touchscreen.tap(18+100+mark.x+10,52+mark.y+8);
  assert.equal(await page.evaluate(() => demo.clicks()),2);
  assert.deepEqual(await snap('overlap',1,48),['差0','差3','差6','差11','差12','']);
  assert.deepEqual(await snap('tight',13,25),['12','9','6','1','0','']);
  assert.deepEqual(await snap('dense',13,19),['12','9','6','1','0','']);
  assert.deepEqual(await page.evaluate(() => {
    const ui = demo.hand.cardUis[3];
    return [ui.cardTagBtn, ui.cardTagBtn2, ui.cardTagBtn3].map(tag => tag.label);
  }),['明置','应变','暂存']);
  assert.deepEqual(await snap('cleared',0),empty);
  await page.evaluate(() => { demo.show(5,100); demo.scope.dispose(); });
  assert.ok((await page.evaluate(() => demo.snapshot())).every(row => !row));
  assert.deepEqual(errors,[]);
  await writeFile(resolve(out,'native.json'),JSON.stringify({type,id,views,errors},null,2));
  console.log('PASS 弹雀记录、普通与扁平牌签、重叠、鼠标、触摸、虚拟牌与清理');
} finally { await browser.close(); }
