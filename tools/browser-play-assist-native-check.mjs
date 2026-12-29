import { nativeWallpaperFixture } from './native-wallpaper-fixture.mjs';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const output = resolve('test-results/play-assist'); await mkdir(output, {recursive:true});
const bundle = await build({stdin:{contents:"export {createRuntime} from './src/plugins/play-assist/runtime.js';export {ResourceScope} from './src/core/resources.js';",resolveDir:process.cwd()},bundle:true,write:false,format:'iife',globalName:'AssistNative'});
// Replay the shipped SkillItem onMouse method, with real Laya dispatchers.
const nativeSource = await readFile(process.env.SGS_CLIENT_SOURCE || resolve('test-results/reference/client-static/sgsGame_a.js'),'utf8');
const mouseMethod = /onMouse\(\w+\)\{[^}]*this\.NeedHalfShow[\s\S]+?(?=set visible\(\w+\)\{)/.exec(nativeSource)?.[0];
assert.ok(mouseMethod?.includes('eventDispatcher.event'));
const browser = await chromium.launch({channel:'chrome',headless:true});
const page = await browser.newPage({viewport:{width:800,height:500}}), errors=[];
page.on('pageerror',e=>errors.push(e.message));
try {
  await page.setContent('<body style="margin:0"></body>');
  await page.addScriptTag({path:process.env.SGS_LAYA_CORE || resolve('../小抄屏蔽服务器/公告语料整理/临时/laya.core.min.js')});
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.evaluate((mouseMethod)=>{
    Laya.init(800,500); Laya.stage.bgColor='#172322';
    window.scope=new AssistNative.ResourceScope();window.values=new Map();window.config={skillLock:true,remember:true};window.clicks=0;
    const self=new Laya.Sprite(); Laya.stage.addChild(self);
    const seat={Index:0,Hp:3,IsDead:false,HasSkill:()=>false};self.seat=seat;
    window.item=new Laya.Sprite();item.pos(330,220);item.size(110,36);item.graphics.drawRect(0,0,110,36,'#39352b','#887346',1);self.addChild(item);
    const name=new Laya.Text();name.text='苦肉';name.fontSize=17;name.color='#eee3cc';name.pos(35,8);item.addChild(name);
    item.Skill={SkillId:62,Name:'苦肉'};item.seat=seat;item.activated=false;item.visible=true;
    item.eventDispatcher=new Laya.EventDispatcher();
    item.onMouse=new Function('Laya','MU','return ({'+mouseMethod+'}).onMouse')(Laya,{up:0,over:1,down:2});
    item.setStateChanged=()=>{};item.enabled=true;item.selectedEnabled=true;
    for(const event of ['click','mousedown','mouseup','mouseout']) item.on(event,item,item.onMouse);
    item.on=(...args)=>item.eventDispatcher.on(...args);
    item.off=(...args)=>item.eventDispatcher.off(...args);
    item.onClick=()=>{};
    item.on('click',item,item.onClick);
    item.on('click',item,function(){window.clicks++;if(item.activated){item.Selected=true;self.cardContainer.selectCardContext={message:'是否发动苦肉'};self.getButtonBar().Show();}});
    window.confirmations=0;
    self.skillItems=[item];self.Ai={visible:true,btns:[{name:'btnOK',_enabled:true,onClick(){window.confirmations++;}}],Show(){},Update(){}};self.cardContainer={cardUis:[]};
    self.getButtonBar=function(){return this.Ai;};
    window.scene={SceneName:'RogueLikeGameScene',SelfSeatUi:self,seatContainer:{seatUIs:[]}};
    window.palette={accent:'#c8ab6a',bg:'#172322'};
    window.runtime=AssistNative.createRuntime({window,document,scope,settings:{get:(k,d)=>values.has(k)?values.get(k):d,set:(k,v)=>values.set(k,v)},game:{getScene:()=>scene,getSnapshot:()=>({inGame:true}),getClass:()=>null},ui:{nativeTheme:{palette,watch:fn=>{fn();return()=>{}}}},notify:()=>{}},()=>config);
    runtime.tick();
  },mouseMethod);
  await page.mouse.move(380,238);await page.mouse.down();await page.waitForTimeout(650);await page.mouse.up();
  assert.equal(await page.evaluate(()=>runtime.getSkills()[0].locked),true);
  assert.equal(await page.evaluate(()=>clicks),0,'long press suppresses native click');
  await page.screenshot({path:resolve(output,'native-long-press.png')});
  await page.mouse.click(380,238);await page.waitForTimeout(80);
  assert.equal(await page.evaluate(()=>runtime.getSkills()[0].locked),false);
  assert.equal(await page.evaluate(()=>clicks),0,'unlock does not cast skill');
  await page.mouse.click(380,238);assert.equal(await page.evaluate(()=>clicks),1);
  await page.evaluate(()=>{item.activated=true;runtime.toggle(62);runtime.tick();});
  await page.waitForTimeout(100);
  assert.equal(await page.evaluate(()=>clicks),2,'native automatic skill selection');
  assert.equal(await page.evaluate(()=>confirmations),1,'native selection followed by confirmation');
  // Native minimum size is 58 x 26. Add the upper sibling AFTER the lower
  // button, so the old y=-13 label is covered just as in stacked skill rows.
  await page.evaluate(()=>{
    const self=scene.SelfSeatUi;self.pos(60,80);self.scale(2,2);
    item.pos(140,100);item.size(58,26);item.activated=false;
    const name=item.getChildAt(0);name.fontSize=13;name.pos(24,6);
    window.layoutSkills=[item];
    function skill(id,text,x,y){
      const sprite=new Laya.Sprite();sprite.pos(x,y);sprite.size(58,26);
      sprite.Skill={SkillId:id,Name:text};sprite.seat=self.seat;sprite.activated=false;
      const label=new Laya.Text();label.text=text;label.font='Microsoft YaHei';label.fontSize=13;label.pos(24,6);sprite.addChild(label);
      self.addChild(sprite);layoutSkills.push(sprite);return sprite;
    }
    const upper=skill(769,'极奢',140,74),left=skill(101,'制衡',80,100);
    self.skillItems=[item,upper,left];runtime.tick();runtime.toggle(769);runtime.toggle(101);
    window.renderSkills=light=>{
      Laya.stage.bgColor=light?'#e6e2d8':'#172322';
      Object.assign(palette,light?{accent:'#876722',bg:'#f8f6f0'}:{accent:'#c8ab6a',bg:'#172322'});
      for(const sprite of layoutSkills){
        sprite.graphics.clear();sprite.graphics.drawRect(0,0,sprite.width,sprite.height,light?'#ece7dc':'#39352b',light?'#a89775':'#887346',1);
        sprite.getChildAt(0).color=light?'#302b23':'#eee3cc';
      }
      runtime.tick();
    };
    renderSkills(false);
  });
  async function checkBadges(){
    const badges=await page.evaluate(()=>layoutSkills.map(sprite=>{
      const badge=sprite.getChildByName('sgs-play-assist-lock');
      return {x:badge.x,y:badge.y,width:badge.width,height:badge.height,buttonWidth:sprite.width,buttonHeight:sprite.height,visible:badge.visible,mouseEnabled:badge.mouseEnabled,text:badge.text};
    }));
    for(const badge of badges){
      assert.equal(badge.visible,true);assert.equal(badge.text,'自\n动');assert.equal(badge.mouseEnabled,false);
      assert.ok(badge.x>=0&&badge.y>=0&&badge.x+badge.width<=badge.buttonWidth&&badge.y+badge.height<=badge.buttonHeight,'badge stays inside its own skill button');
      assert.ok(badge.x>=badge.buttonWidth-8,'badge stays in native label right padding');
    }
    return badges;
  }
  const compactBadges=await checkBadges();
  await page.waitForTimeout(60);await page.screenshot({path:resolve(output,'native-stacked-dark.png')});
  await page.evaluate(()=>renderSkills(true));
  await page.waitForTimeout(60);await page.screenshot({path:resolve(output,'native-stacked-light.png')});
  // Native layout can resize/reuse skill buttons after they have been bound.
  await page.evaluate(()=>{
    item.size(110,32);item.Skill={SkillId:726,Name:'长技能名称'};item.getChildAt(0).text='长技能名称';
    item.pos(180,115);runtime.tick();runtime.toggle(726);renderSkills(false);
  });
  await checkBadges();
  assert.equal(await page.evaluate(()=>Array.from({length:item.numChildren},(_,i)=>item.getChildAt(i)).filter(n=>n.name==='sgs-play-assist-lock').length),1,'skill reuse leaves one badge');
  await page.waitForTimeout(60);await page.screenshot({path:resolve(output,'native-resized-long-name.png')});
  await page.evaluate(()=>{config.skillLock=false;runtime.tick();});
  assert.equal(await page.evaluate(()=>layoutSkills.every(s=>!s.getChildByName('sgs-play-assist-lock').visible)),true,'disabled setting hides every badge');
  await page.evaluate(()=>{config.skillLock=true;runtime.tick();});
  await checkBadges();
  // Clicking directly on the badge must still reach the original skill button.
  const badgePoint=await page.evaluate(()=>{
    const badge=item.getChildByName('sgs-play-assist-lock');
    return item.localToGlobal(new Laya.Point(badge.x+badge.width/2,badge.y+badge.height/2));
  });
  await page.mouse.click(badgePoint.x,badgePoint.y);
  assert.equal(await page.evaluate(()=>runtime.getSkills().find(s=>s.id===726).locked),false,'badge does not intercept unlock click');
  const qianfuPoint=await page.evaluate(()=>{
    item.Skill={SkillId:3750,Name:'迁附'};item.getChildAt(0).text='迁附';runtime.tick();
    return item.localToGlobal(new Laya.Point(50,16));
  });
  await page.mouse.move(qianfuPoint.x,qianfuPoint.y);await page.mouse.down();await page.waitForTimeout(650);await page.mouse.up();
  assert.equal(await page.evaluate(()=>runtime.getSkills().find(s=>s.id===3750).locked),true,'迁附 owns long-press auto lock');
  assert.equal(await page.evaluate(()=>runtime.getSkills().some(s=>s.id===3751)),false,'驭势 has no auto lock entry');
  await page.screenshot({path:resolve(output,'native-qianfu-lock.png')});
  await page.mouse.down({button:'right'});await page.waitForTimeout(650);await page.mouse.up({button:'right'});
  assert.equal(await page.evaluate(()=>runtime.getSkills().find(s=>s.id===3750).remembered),true,'real Sprite right hold saves existing temporary lock');
  assert.deepEqual(await page.evaluate(()=>values.get('rememberedSkillIds')),[3750]);
  await page.screenshot({path:resolve(output,'native-remembered.png')});
  await page.mouse.click(qianfuPoint.x,qianfuPoint.y);
  assert.equal(await page.evaluate(()=>runtime.getSkills().find(s=>s.id===3750).locked),false);
  assert.deepEqual(await page.evaluate(()=>values.get('rememberedSkillIds')),[],'left click cancels saved lock');

  await page.evaluate(()=>{
    item.Skill={SkillId:3184,Name:'权道'};
    Object.defineProperty(item,'label',{configurable:true,get:()=>item.getChildAt(0).text,set:v=>{item.getChildAt(0).text=v;}});
    item.label='权道';config.quandaoCount=true;
    scene.SelfSeatUi.seat.HandCards=[...Array.from({length:3},()=>({FirstSkillId:1,FirstSkill:{}})),...Array.from({length:5},()=>({FirstSkillId:8,FirstSkill:{IsJinNang:true,IsJudgeSkill:false}})),{FirstSkillId:11,FirstSkill:{IsJinNang:true,IsJudgeSkill:true}}];
    runtime.tick();
  });
  assert.equal(await page.evaluate(()=>item.label),'3/5');
  await page.screenshot({path:resolve(output,'native-quandao-count.png')});
  await page.evaluate(()=>{config.quandaoCount=false;runtime.tick();});
  assert.equal(await page.evaluate(()=>item.label),'权道');
  const luanji = await page.evaluate(async () => {
    const self = scene.SelfSeatUi, bar = self.getButtonBar(), calls = [];
    Object.assign(self.seat,{Index:0,Figure:1,IsFull:true,IsSameFigure:(a,b)=>(a<=2)===(b<=2)});
    const enemy = {Index:2,Figure:3,IsFull:true,IsDead:false};
    scene.seatContainer.seatUIs = [self,{seat:enemy}];
    const seats = [self.seat,{Index:1,Figure:0,IsFull:false,IsDead:false},enemy];
    scene.gameManager = {Seats:seats};
    item.Skill={SkillId:891,Name:'乱击'}; item.activated=false;
    runtime.tick(); runtime.toggle(891);
    bar.btns = [{name:'btnOK',_enabled:false},{name:'btnCancel',_enabled:true}];
    bar.Button_Click = btn => calls.push(btn.name);
    bar.txtOptMsg = {_innerHTML:'请选择一名角色，令其不成为<font color="#ffff00">万箭齐发</font>的目标'};
    self.cardContainer.selectCardContext={message:'请选择两张同花色的手牌'};
    scene.seatContainer.selectContext={Skill:{ID:891},SelectCountMin:1};
    async function ask() {
      bar.Show(); runtime.tick(); await new Promise(resolve=>setTimeout(resolve,30));
      return calls.length;
    }
    const solo = await ask();
    seats[1]={Index:1,Figure:2,IsFull:true,IsDead:false};
    const companion = await ask();
    delete scene.gameManager;
    const uiOnly = await ask();
    return {solo,companion,uiOnly,calls};
  });
  assert.deepEqual(luanji,{solo:1,companion:1,uiOnly:2,calls:['btnCancel','btnCancel']});

  await page.evaluate(()=>{runtime.dispose();scope.dispose();});
  assert.equal(await page.evaluate(()=>layoutSkills.every(s=>s.getChildByName('sgs-play-assist-lock')===null)),true);
  await page.mouse.click(450,330);assert.equal(await page.evaluate(()=>clicks),3,'original handler restored');
  await page.evaluate(() => scene.SelfSeatUi.destroy(true));

  const wuxieChecks = await page.evaluate(async () => {
    const scope = new AssistNative.ResourceScope(), proxy = new Laya.EventDispatcher();
    const self = new Laya.Sprite(), bar = new Laya.Sprite(), cancel = new Laya.Sprite();
    Laya.stage.addChild(self); self.addChild(bar); bar.addChild(cancel);
    self.seat = {Index:0}; self.Ai = bar;
    self.cardContainer = {cardUis:[], selectCardContext:{SpecifySkillId:13}};
    cancel.name = 'btnCancel'; cancel._enabled = true;
    bar.btns = [cancel]; bar.Show = () => { bar.visible = true; }; bar.Update = () => {};
    let cancellations = 0;
    cancel.on('click', bar, () => { cancellations++; bar.visible = false; });
    bar.Button_Click = btn => btn.event('click');
    let scene = {SceneName:'RogueLikeGameScene', SelfSeatUi:self};
    const assist = AssistNative.createRuntime({window, document, scope, ui:{}, settings:{get:(_key, fallback)=>fallback},
      game:{getScene:()=>scene, getSnapshot:()=>({inGame:true}), getClass:()=>null, getServerProxy:()=>proxy}}, () => ({skipWuxie:true}));
    const phase = (seat, round) => proxy.event('GsCGamephaseNtf', {Protocol:{SeatID:seat, Round:round}});
    async function inquiry(count, source = 8, target = 0) {
      bar.Show();
      proxy.event('GsCTriggerSpellNew', {Protocol:{TriggerSeatId:255, SrcSpellID:source, SrcSpellCasterSeat:1,
        TriggerSpellData:[{SpellId:13, SeatId:1, Targets:[target], Datas:[count]}]}});
      await new Promise(resolve => setTimeout(resolve, 30));
      return {cancellations, visible:bar.visible};
    }
    try {
      phase(0, 2);
      const ownDelayed = await inquiry(0, 15);
      const first = await inquiry(0), counter = await inquiry(1);
      const otherDelayed = await inquiry(0, 15, 1);
      phase(1, 4);
      const opponent = await inquiry(0);
      scene = {SceneName:'GameScene', SelfSeatUi:self};
      assist.tick();
      phase(0, 4);
      const ordinary = await inquiry(0);
      return {ownDelayed, first, counter, otherDelayed, opponent, ordinary};
    } finally { scope.dispose(); self.destroy(true); }
  });
  assert.deepEqual(wuxieChecks, {
    ownDelayed:{cancellations:0, visible:true}, first:{cancellations:1, visible:false}, counter:{cancellations:1, visible:true},
    otherDelayed:{cancellations:2, visible:false}, opponent:{cancellations:2, visible:true}, ordinary:{cancellations:2, visible:true},
  });

  await page.evaluate(() => {
    const scope = new AssistNative.ResourceScope(), self = new Laya.Sprite(), bar = new Laya.Sprite();
    Laya.stage.addChild(self); self.addChild(bar);
    const submissions = [], manualSubmissions = [], evaluations = [], options = {}, targets = [];
    let recastAllowed = true;
    let manual = null;
    const chain = { CardId:85, IsVirtualCard:false, FirstIndexSkillID:85, FirstSkillId:85,
      FirstSkill:{ CanRecast:true, get IsRecast() { return targets.length === 0; } } };
    const selector = { SelectedCount:1, FirstSelectedCard:chain };
    self.seat = {Index:0, InActiveState:true};
    Object.defineProperty(self, 'SelectedTargetSeatIDs', {get:() => targets.slice()});
    self.cardContainer = {cardUis:[{selected:true}], SelectContext:{Purpose:'deal', Message:'出牌阶段，请选择一张卡牌', CardSelector:selector}};
    self.getButtonBar = () => bar;
    self.ButtonBar_UpdateCallback = name => {
      evaluations.push(name);
      if (manual) return name === 'btnOK' && manual.cards.length === manual.required;
      if (selector.TurnCard) return name === 'btnOK' || (name === 'btnReset' && recastAllowed);
      return selector.SelectedCount === 1 && (name === 'btnReset' ? recastAllowed : targets.length > 0);
    };
    self.PlayCard_Result = name => {
      if (manual) manualSubmissions.push({ name, prompt:manual.prompt, cards:manual.cards.slice() });
      else submissions.push({name, targets:self.SelectedTargetSeatIDs});
    };
    self.cardContainer.SelectContext.SelectResultCallback = self.PlayCard_Result;
    bar.btns = ['btnOK', 'btnReset'].map((name, index) => {
      const button = new Laya.Sprite(), label = new Laya.Text();
      button.name = name;
      Object.defineProperty(button, 'enabled', {get() { return this._enabled; }, set(value) {
        this._enabled = value;
        this.graphics.clear();
        this.graphics.drawRect(0, 0, 110, 40, value ? '#6d4a2c' : '#39352b', '#887346');
      }});
      button.pos(276 + index * 128, 368); button.size(110, 40);
      label.text = index === 0 ? '确定' : '重铸'; label.fontSize = 18;
      label.color = '#f7ead3'; label.pos(36, 10);
      button.addChild(label); bar.addChild(button);
      button.on('click', bar, () => bar.Button_Click(button));
      return button;
    });
    bar.Update = function() {
      for (const button of this.btns) button.enabled = this.buttonEnabledFunc.call(this.thisObj, button.name);
    };
    bar.Show = function() {
      this.thisObj = self; this.buttonEnabledFunc = self.ButtonBar_UpdateCallback;
      this.resultFuncs = [self.PlayCard_Result]; this.Update();
    };
    bar.ApplyButton = function(name) { this.resultFuncs.forEach(fn => fn.call(this.thisObj, name)); };
    bar.Button_Click = function(button) {
      if (!button.enabled) return;
      button.enabled = false; this.ApplyButton(button.name);
    };
    const scene = {SceneName:'GameScene', SelfSeatUi:self};
    const assist = AssistNative.createRuntime({window, document, scope, ui:{}, settings:{get:(_key, fallback)=>fallback},
      game:{getScene:()=>scene, getSnapshot:()=>({inGame:true}), getClass:()=>null}}, () => options);
    bar.Show();
    window.ironChain = {bar, submissions, manualSubmissions, evaluations, options, targets, selector, chain,
      startManual(prompt, required) {
        options.autoConfirm = false;
        manual = { prompt, required, cards:[] };
        self.cardContainer.SelectContext = { Message:prompt, CardSelector:{
          get SelectedCount() { return manual.cards.length; },
          get FirstSelectedCard() { throw new Error('recast inspected a manual selector'); },
          SelectCountMax:required,
        } };
        bar.Show();
      },
      select(card) { manual.cards.push(card); bar.Update(); },
      restoreChain() {
        manual = null;
        self.seat.InActiveState = true;
        self.selectedSkillItem = null;
        selector.TurnCard = null;
        selector.FirstSelectedCard = chain;
        self.cardContainer.SelectContext = { Purpose:'deal', Message:'出牌阶段，请选择一张卡牌',
          CardSelector:selector, SelectResultCallback:self.PlayCard_Result };
        bar.Show();
      },
      useAsMaterial(refresh) {
        selector.TurnCard = { FirstSkillId:3 };
        if (refresh) bar.Update();
      },
      excludeRecast(reason) {
        const context = self.cardContainer.SelectContext;
        if (reason === 'specific response') context.SpecifySkillId = 3;
        if (reason === 'non-idle phase') self.seat.InActiveState = false;
        if (reason === 'selected skill') self.selectedSkillItem = {};
        if (reason === 'skill-card selector') context.Skill = { ID:3 };
        if (reason === 'non-deal selector') context.Purpose = 'discard';
        if (reason === 'other result callback') context.SelectResultCallback = () => {};
        if (reason === 'virtual Iron Chain') selector.FirstSelectedCard = { ...chain, IsVirtualCard:true };
        if (reason === 'converted into Iron Chain') selector.FirstSelectedCard = { ...chain, FirstIndexSkillID:3 };
        if (reason === 'generated Iron Chain') selector.FirstSelectedCard = { ...chain, CardId:0 };
        bar.Update();
      },
      setRecastAllowed:allowed => { recastAllowed = allowed; }, dispose:() => { assist.dispose(); scope.dispose(); }};
  });
  const ironChainOK = () => page.evaluate(() => ironChain.bar.btns[0]._enabled);
  assert.equal(await ironChainOK(),true,'zero targets enables native OK with default settings');
  assert.deepEqual(await page.evaluate(() => ironChain.evaluations), ['btnOK', 'btnReset'], 'native buttons are evaluated only by the original update');
  await page.evaluate(() => { ironChain.options.autoConfirm = true; ironChain.bar.Update(); });
  await page.waitForTimeout(80);
  assert.deepEqual(await page.evaluate(() => ironChain.submissions),[],'generic auto-confirm leaves zero targets manual');
  await page.screenshot({path:resolve(output,'native-iron-chain-recast.png')});
  await page.mouse.click(330,388);
  await page.mouse.click(458,388);
  assert.equal(await page.evaluate(() => ironChain.submissions.length),1,'the two recast buttons share the native disabled state after submission');
  await page.evaluate(() => ironChain.bar.Update());
  await page.mouse.click(458,388);
  await page.mouse.click(330,388);
  assert.equal(await page.evaluate(() => ironChain.submissions.length),2,'clicking native recast also consumes the OK alias');
  for (const targets of [[1], [1,2]]) {
    await page.evaluate(targets => { ironChain.targets.splice(0, Infinity, ...targets); ironChain.bar.Update(); },targets);
    assert.equal(await ironChainOK(),true);
    await page.mouse.click(330,388);
  }
  await page.evaluate(() => { ironChain.targets.length = 0; ironChain.bar.Update(); });
  assert.equal(await ironChainOK(),true,'deselecting the last target re-enables recast');
  await page.evaluate(() => { ironChain.setRecastAllowed(false); ironChain.bar.Update(); });
  assert.equal(await ironChainOK(),false,'native recast restriction also disables OK');
  await page.mouse.click(330,388);
  await page.evaluate(() => {
    ironChain.setRecastAllowed(true);
    ironChain.selector.FirstSelectedCard = {FirstSkillId:8}; ironChain.bar.Update();
  });
  assert.equal(await ironChainOK(),false,'another card keeps the native OK state');
  const ironChainChecks = await page.evaluate(() => ironChain.submissions);
  assert.deepEqual(ironChainChecks,[{name:'btnReset',targets:[]},{name:'btnReset',targets:[]},{name:'btnOK',targets:[1]},{name:'btnOK',targets:[1,2]}]);
  for (const refresh of [true, false]) {
    await page.evaluate(refresh => {
      ironChain.options.autoConfirm = false;
      ironChain.restoreChain();
      ironChain.useAsMaterial(refresh);
    }, refresh);
    await page.mouse.click(330,388);
  }
  const ironChainMaterialChecks = await page.evaluate(() => ironChain.submissions.slice(-2));
  assert.deepEqual(ironChainMaterialChecks, [{name:'btnOK', targets:[]}, {name:'btnOK', targets:[]}]);
  await page.evaluate(() => { ironChain.restoreChain(); ironChain.setRecastAllowed(false); });
  await page.mouse.click(330,388);
  assert.equal(await ironChainOK(), false, 'an expired alias cannot act as a disabled native OK');
  assert.equal(await page.evaluate(() => ironChain.submissions.length), ironChainChecks.length + ironChainMaterialChecks.length);
  await page.evaluate(() => ironChain.setRecastAllowed(true));
  const recastExclusions = ['specific response', 'non-idle phase', 'selected skill', 'skill-card selector', 'non-deal selector',
    'other result callback', 'virtual Iron Chain', 'converted into Iron Chain', 'generated Iron Chain'];
  for (const reason of recastExclusions) {
    await page.evaluate(reason => { ironChain.restoreChain(); ironChain.excludeRecast(reason); }, reason);
    assert.equal(await ironChainOK(),false, `${reason} does not acquire the recast alias`);
  }
  const prompts = [['绮武', [1, 2, 3, 4]], ['装备 +1 马', [5]], ['决斗出杀', [6]]];
  for (const [prompt, cards] of prompts) {
    await page.evaluate(([prompt, count]) => ironChain.startManual(prompt, count), [prompt, cards.length]);
    for (const [index, card] of cards.entries()) {
      await page.evaluate(card => ironChain.select(card), card);
      assert.equal(await ironChainOK(), index === cards.length - 1, `${prompt} preserves the game's native confirm state`);
    }
    await page.mouse.click(330,388);
  }
  const manualChecks = await page.evaluate(() => ironChain.manualSubmissions);
  assert.deepEqual(manualChecks, prompts.map(([prompt, cards]) => ({ name:'btnOK', prompt, cards })));
  await page.evaluate(() => { ironChain.restoreChain(); ironChain.dispose(); });
  assert.equal(await ironChainOK(),false,'disabling the plugin restores the native OK state immediately');
  await page.evaluate(()=>Laya.stage.removeChildren());
  await checkHuamu(page,process.env.SGS_CLIENT_SOURCE || resolve('test-results/reference/client-static/sgsGame_a.js'),resolve(output,'huamu.png'));
  assert.deepEqual(errors,[]);
  await writeFile(resolve(output,'native-report.json'),JSON.stringify({checks:['化木 native tags / 良缘桃酒 / 虚拟无色 / 丈八红黑 / cleanup','long press / release suppression / unlock / native confirmation','58x26 stacked rows / adjacent skills / multiple locks','badge inside button / dark and light themes','resize / skill reuse / setting toggle','badge click passes through / cleanup restores handler','迁附 native long press owns lock / 驭势 absent','山河图 initial Wuxie cancels via Ai; self-targeted delayed tricks, counters, opponent turns and ordinary battles stay manual','铁索 zero-target OK dispatches native recast, selected targets dispatch native OK, converted cards and specific responses keep native behaviour'],compactBadges,wuxieChecks,ironChainChecks,ironChainMaterialChecks,recastExclusions,manualChecks,errors},null,2));
  console.log('PASS Laya long press / stacked badges / resize / unlock / cleanup / 山河图无懈 / 铁索连环 / 绮武 / 装备 / 决斗');
}finally{await browser.close();}

// Offline only. Run the cached client's hand refresh and state-label methods in Laya.

async function checkHuamu(page, source, output) {
  const { nativeMethod, nativeClass } = await nativeWallpaperFixture(source);
  const methods = ['skillOrStateDataChange','skillCardLabelChange','cardMultiSkillCheck']
    .map(name => nativeMethod('rti',name)).join(',');
  const result = await page.evaluate(({methods, remark, stateClass, color}) => {
    const proxy = new Laya.EventDispatcher(), scope = new AssistNative.ResourceScope();
    const build = new Function('jni','vei','y9t','xGt','F9t',`
      class rE { get Opened(){return false} get CardWordsOpened(){return this.Opened} }
      class HF {static None=0;static Red=1;static Black=2;static Heart=1;static Diamond=2;static Spade=3;static Club=4;static ${color}}
      ${stateClass}
      return [new Mp(),{${remark}},{${methods}}]`);
    const [state,seat,container] = build({GetActiveTraitItems:()=>[]},{GetCardTag:()=>''},
      {GetInstance:()=>({Name:'化木'})},{HUAMU_ONLINE:3114},class {});
    Object.assign(seat,{Index:0, HasSkill:id=>id===3114, GetSeatState:id=>id===515 && state,
      seatStateDic:{forEach:fn=>fn(515,state)}, SetCardChangeRes:()=>'', SetCardUIRes:()=>''});
    const self={seat,cardContainer:container,skillItems:[]}, scene={SelfSeatUi:self};
    Object.assign(container,{seat,updateCardAvatarSkill(){},cardUis:[1,2,3,4].map(FlowerOnSeat=>({
      Card:{FlowerOnSeat,TagArr1:[],AddCardTag(tag){this.TagArr1.push(tag)}},
      SetChangeSkill(){},UpdataCardMultiSkill(){},UpdateMultiSkill(){},IsSkillChangeStatus(){}
    }))});
    const runtime=AssistNative.createRuntime({scope,window,settings:{get:(_,v)=>v},ui:{},game:{getScene:()=>scene,getSnapshot:()=>({inGame:true}),
      getServerProxy:()=>proxy,getClass:()=>null},reportError:e=>{throw e;}},()=>({}));
    const results=[];
    for(const [i,title] of ['良缘桃','良缘酒','虚拟无色','丈八红黑','停用后'].entries()){
      if(i===4) runtime.dispose();
      else proxy.event('MsgNtfUseCardType',{Protocol:{castSeatId:0,useType:1,type:i===2?1:2,
        spellId:[3,82,1,1][i],fromSpellId:i<2?3116:0,color:0,cardIds:i===3?[1,2]:[]}});
      const tags=container.cardUis.map(ui=>ui.Card.TagArr1.join(''));
      results.push(tags);
      const row=new Laya.Text();
      row.fontSize=20;row.color='#f2d9ab';row.pos(35,40+48*i);
      row.text=title.padEnd(8,'　')+tags.map((tag,j)=>['红桃','方块','黑桃','梅花'][j]+' '+(tag||'——')).join('     ');
      Laya.stage.addChild(row);
    }
    scope.dispose();
    return results;
  },{methods,remark:nativeMethod('Ggs','SetCardUIRemark'),stateClass:nativeClass('Mp'),color:nativeMethod('HF','GetColorByFlower')});
  const all=Array(4).fill('化木');
  assert.deepEqual(result,[['','','化木','化木'],['化木','化木','',''],all,all,Array(4).fill('')]);
  await page.waitForTimeout(120);
  await page.screenshot({path:output});
}
