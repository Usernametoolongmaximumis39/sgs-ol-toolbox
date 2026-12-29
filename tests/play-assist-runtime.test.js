import test from 'node:test';
import assert from 'node:assert/strict';
import { PluginManager } from '../src/core/plugins.js';
import { ResourceScope } from '../src/core/resources.js';
import { createShanheAutoPlay } from '../src/plugins/cards/shanhe-auto-play.js';
import { gameViewForScene, selectGamePanels } from '../src/core/game-view.js';
import playAssist, { manifest as assistManifest } from '../src/plugins/play-assist/index.js';
import { EXTRA_IDS, pojunCards, miuyanCard, longyinCard, select } from '../src/plugins/play-assist/strategies.js';
import { createRuntime, SKILL_IDS, supported } from '../src/plugins/play-assist/runtime.js';
import { quandaoCounts } from '../src/plugins/play-assist/quandao.js';

test('play assist stays available on both Shanhe maps, in combat and on return', t => {
  const scope = new ResourceScope(), panels = [{ id: 'shanhetu', gameView: 'shanhe' }];
  t.after(() => scope.dispose());
  const stop = playAssist.activate({ scope, window: {}, settings: { get: (_, fallback) => fallback },
    game: { getScene: () => null }, ui: { registerPanel: panel => panels.push(panel) } });
  t.after(stop);
  for (const SceneName of ['GameScene', 'RogueLikeBigMapScene', 'RogueSmallMapScene', 'RogueLikeGameScene', 'RogueSmallMapScene', 'HallScene']) {
    const visible = selectGamePanels(panels, gameViewForScene({ SceneName }));
    assert.equal(visible.filter(p => p.category === 'game' && p.id === 'main').length, 1, SceneName);
  }
});

test('权道 counts native Sha including elemental variants and excludes delayed tricks', () => {
  const sha = name => ({FirstSkillId:1, FirstSkill:{Name:name}});
  const trick = delayed => ({FirstSkillId:delayed ? 11 : 8, FirstSkill:{IsJinNang:true,IsJudgeSkill:delayed}});
  assert.equal(quandaoCounts([sha('杀'),sha('火杀'),sha('雷杀'),sha('冰杀'),trick(false),trick(true),{FirstSkillId:2,FirstSkill:{}}]),'4/1');
  assert.equal(quandaoCounts([]),'0/0');
  assert.equal(quandaoCounts(undefined),null);
  assert.equal(quandaoCounts([{}]),null);
});

test('权道 display updates independently, restores on disable, reuse and disposal', t => {
  const f=fixture(t,{quandaoCount:true});
  f.item.Skill={SkillId:3184,Name:'权道'};f.item.label='权道';
  f.self.seat.HandCards=[{FirstSkillId:1,FirstSkill:{}},{FirstSkillId:8,FirstSkill:{IsJinNang:true,IsJudgeSkill:false}}];
  f.runtime.tick();assert.equal(f.item.label,'1/1');
  f.self.seat.HandCards=[];f.runtime.tick();assert.equal(f.item.label,'0/0');
  f.settings.quandaoCount=false;f.runtime.tick();assert.equal(f.item.label,'权道');
  f.settings.quandaoCount=true;f.runtime.tick();f.item.Skill={SkillId:3140};f.item.label='旧权道';f.runtime.tick();assert.equal(f.item.label,'旧权道');
  f.item.Skill={SkillId:3184};f.item.label='权道';f.runtime.tick();assert.equal(f.item.label,'0/0');
  f.runtime.dispose();assert.equal(f.item.label,'权道');
});
class Native {
  constructor() { this._events = {}; this.visible = true; }
  on(type,caller,method,args) { (this._events[type] ||= []).push({caller,method,args}); }
  off(type,caller,method) { this._events[type] = (this._events[type] || []).filter(h => { if (h.caller !== caller || h.method !== method) return true; h.method = null; h.args = null; h.caller = null; return false; }); }
  event(type,arg) { for (const h of [...(this._events[type] || [])]) h.method?.call(h.caller,arg); }
}
function fixture(t, options={}) {
  const scope = new ResourceScope(), settings = {...options}, saved = {}, proxy = new Native();
  const buttonClicks = [];
  let skillCalls = 0;
  const item = new Native(); Object.assign(item,{Skill:{SkillId:62,Name:'苦肉'},seat:{HasSkill:()=>false},activated:false});
  item.on('click',item,function(){ skillCalls++; this.autoReset ||= {Value:true}; if(options.nativeBar && this.activated) { this.Selected=true; self.cardContainer.selectCardContext={message:"是否发动苦肉"}; self.Pt?.Show(); } });
  const button = name => ({ _enabled:true, name, onClick() { buttonClicks.push(name); } });
  const ok = button('btnOK'), cancel = button('btnCancel');
  const self = {seat:{Index:0,Hp:3},skillItems:[item],buttonBar:{visible:true,btns:[ok,cancel],Show(){},Update(){}},cardContainer:{cardUis:[],selectCardContext:{}},spellSelector:{visible:false,Show(){}}};
  if (options.nativeBar) { self.Pt=self.buttonBar; delete self.buttonBar; }
  let scene = {SelfSeatUi:self,seatContainer:{seatUIs:[]}};
  const gc = {CanOperationInGame:()=>true,IsViewerOrReplay:()=>false};
  const ctx = {scope,window:{},ui:{},settings:{get:(k,f)=>saved[k]??f,set:(k,v)=>saved[k]=v},game:{getScene:()=>scene,getSnapshot:()=>({inGame:true}),getClass:()=>gc,getServerProxy:()=>proxy,getCardMeta:()=>({suit:3,type:2})},reportError:e=>{throw e;}};
  const nativeShow = (self.Pt || self.buttonBar).Show;
  const nativeSkillClick = item._events.click[0].method;
  const runtime = createRuntime(ctx,()=>settings); t.after(()=>{runtime.dispose();scope.dispose();});
  return {runtime,self,item,settings,saved,gc,proxy,ctx,nativeShow,nativeSkillClick,
    buttonClicks,get calls(){return buttonClicks.length;},get skillCalls(){return skillCalls;},setScene:s=>scene=s};
}
const flush = () => new Promise(r=>setTimeout(r,15));

test('opening HP updates reach the game through incomplete skill lists and observer failures', async t => {
  const f = fixture(t), errors = [];
  f.ctx.reportError = error => errors.push(error);
  f.runtime.tick();
  let count = 0;
  f.proxy.on('GsCUpdateHpNtf', {}, () => count++);
  f.self.skillItems = [null, f.item];
  f.proxy.event('MsgGameTurnNtf', { SeatID: 0 });
  f.proxy.event('GsCUpdateHpNtf', { SeatID: 0, HP: 3 });
  assert.equal(count, 1);
  const failure = new Error('seat layer not mounted');
  const container = f.ctx.game.getScene().seatContainer;
  Object.defineProperty(container, 'seatUIs', { configurable: true, get() { throw failure; } });
  f.proxy.event('GsCUpdateHpNtf', { SeatID: 0, HP: 2 });
  assert.equal(count, 2);
  assert.equal(errors.length, 0);
  delete container.seatUIs;
  await Promise.resolve();
  assert.deepEqual(errors, [failure]);
  f.proxy.on('GsCUpdateHpNtf', {}, () => { throw new Error('game failure'); });
  assert.throws(() => f.proxy.event('GsCUpdateHpNtf', {}), /game failure/);
});

test('Shanhe waits for a matching avatar before patching the native button bar', t => {
  const f = fixture(t);
  f.ctx.game.getScene().SceneName = 'RogueLikeGameScene';
  f.self.seat.General = null;
  f.self.seatAvatar = {};
  f.runtime.tick();
  assert.equal(f.self.buttonBar.Show, f.nativeShow);
  f.self.seat.General = {};
  f.runtime.tick();
  assert.equal(f.self.buttonBar.Show, f.nativeShow);
  f.self.seatAvatar.generalCard = f.self.seat.General;
  f.runtime.tick();
  assert.notEqual(f.self.buttonBar.Show, f.nativeShow);
  f.self.seat.General = null;
  f.runtime.tick();
  assert.equal(f.self.buttonBar.Show, f.nativeShow);
});

test('manual skill, equipment and Duel confirmations use the native bar without recast probes', t => {
  const { self, runtime } = fixture(t);
  const ok = { name:'btnOK', visible:true, _enabled:false };
  const reset = { name:'btnReset', visible:true, _enabled:false };
  const submissions = [];
  let selected = [];
  let required = 1;
  const callback = name => name === 'btnOK' && selected.length >= required;
  const submit = name => submissions.push([name, ...selected]);
  self.ButtonBar_UpdateCallback = callback;
  self.PlayCard_Result = submit;
  self.buttonBar = {
    thisObj:self, btns:[ok, reset], buttonEnabledFunc:callback, resultFuncs:[submit],
    Update() {
      assert.equal(this.buttonEnabledFunc, callback);
      for (const button of this.btns) button._enabled = this.buttonEnabledFunc.call(this.thisObj, button.name);
    },
    ApplyButton(name) { this.resultFuncs[0](name); },
  };
  runtime.tick();

  for (const [message, cards] of [['绮武', [1, 2, 3, 4]], ['装备 +1 马', [5]], ['决斗出杀', [6]]]) {
    selected = [];
    required = cards.length;
    self.cardContainer.selectCardContext = {
      Message: message,
      CardSelector: {
        get SelectedCount() { return selected.length; },
        get FirstSelectedCard() { assert.fail('recast code must not inspect the hand when native reset is disabled'); },
      },
    };
    for (const card of cards) {
      selected.push(card);
      self.buttonBar.Update();
      assert.equal(ok._enabled, selected.length === required);
    }
    self.buttonBar.ApplyButton('btnOK');
  }
  assert.deepEqual(submissions, [['btnOK', 1, 2, 3, 4], ['btnOK', 5], ['btnOK', 6]]);
});

test('automatic confirmation checks the native selector limit before submitting a multi-card skill', async t => {
  const f = fixture(t, { autoConfirm:true });
  f.self.cardContainer.selectCardContext = { Message:'绮武', CardSelector:{SelectCountMax:4, SelectedCount:1} };
  f.self.cardContainer.cardUis = [{selected:true}];
  f.self.buttonBar.Show();
  await flush();
  assert.equal(f.calls, 0);
});

test('auto-confirm leaves ambiguous, changing and unfinished hand selections manual', async t => {
  const f = fixture(t, { autoConfirm:true });
  const hand = f.self.cardContainer;
  hand.cardUis = [{selected:true}, {selected:false}, {selected:false}];
  for (const [label, fields] of [
    ['unknown limit', {}],
    ['zero limit', { SelectCountMax:0 }],
    ['negative limit', { SelectCountMax:-1 }],
    ['unlimited cards', { SelectCountMax:Infinity }],
    ['two cards despite an enabled OK', { SelectCountMin:1, SelectCountMax:2 }],
    ['selector permits more than the context', { SelectCountMax:1, CardSelector:{SelectCountMax:3} }],
    ['context permits more than the selector', { SelectCountMax:2, CardSelector:{SelectCountMax:1} }],
    ['minimum not reached', { SelectCountMax:1, CardSelector:{SelectCountMin:2} }],
    ['old UI selection', { SelectCountMax:1, CardSelector:{SelectedCount:0} }],
    ['another selected card outside the hand', { SelectCountMax:1, CardSelector:{SelectedCount:2} }],
    ['native selector still updating', { CardSelector:{SelectCountMax:1, SelectComplete:false} }],
    ['recycled selector', { SelectCountMax:1, CardSelector:{get SelectComplete() { throw Error('released'); }} }],
  ]) {
    hand.selectCardContext = { Message:'请选择要弃置的牌', Skill:{SkillId:872}, ...fields };
    f.self.buttonBar.Show();
    await flush();
    assert.equal(f.calls, 0, label);
  }
  hand.selectCardContext = { Message:'请选择一张牌', SelectCountMax:1 };
  hand.SelectContext = { Message:'请选择两张牌', SelectCountMax:2 };
  f.self.buttonBar.Show();
  await flush();
  assert.equal(f.calls, 0, 'a stale single-card context cannot submit a new multi-card prompt');
  hand.SelectContext = hand.selectCardContext = { Message:'请打出闪', CardSelector:{
    SelectCountMax:1, SelectCountMin:1, SelectedCount:1, SelectComplete:true,
  } };
  f.self.buttonBar.Update();
  await flush();
  assert.equal(f.calls, 1, 'a completed single response still submits via the original bar');
});

test('auto-confirm checks the target limit and selection count independently from the card', async t => {
  const f = fixture(t, { autoConfirm:true });
  const seats = f.ctx.game.getScene().seatContainer;
  f.self.cardContainer.selectCardContext = { Message:'请选择目标', SelectCountMax:1 };
  f.self.cardContainer.cardUis = [{selected:true}];
  seats.seatUIs = [{seat:{Selected:true}}, {seat:{Selected:false}}];
  for (const target of [
    {}, { SelectCountMax:3 }, { SelectCountMax:1, TargetSelector:{SelectCountMax:2} },
    { SelectCountMax:1, TargetSelector:{SelectedSeatCount:0} }, { SelectCountMax:1, SelectComplete:false },
  ]) {
    seats.selectContext = target;
    f.self.buttonBar.Show();
    await flush();
    assert.equal(f.calls, 0);
  }
  seats.selectContext = { SelectCountMax:1, TargetSelector:{SelectedSeatCount:1, SelectComplete:true} };
  f.self.buttonBar.Update();
  await flush();
  assert.equal(f.calls, 1);
  f.self.cardContainer.cardUis = [];
  f.self.cardContainer.selectCardContext = { Message:'请选择一名角色', SelectCountMax:0 };
  f.self.buttonBar.Show();
  await flush();
  assert.equal(f.calls, 2, 'a target-only prompt does not require a selected card');
});

test('a remembered skill cannot replace a manual conversion or the second target of another skill', async t => {
  const f = fixture(t, { skillLock:true, rapid:true, autoConfirm:true });
  const { self, item, runtime } = f, hand = self.cardContainer, seats = f.ctx.game.getScene().seatContainer;
  item.Skill = { SkillId:97, Name:'火计' };
  runtime.tick();
  assert.equal(runtime.toggle(97, true), true);
  item.activated = true;
  const card = { selected:true };
  hand.cardUis = [card];
  for (const [SkillId, max, targets] of [[3413, 1, 2], [27, 2, 1], [4023, Number.MAX_VALUE, 0]]) {
    const Skill = { SkillId, TargetCountMax:targets };
    self.selectedSkillItem = SkillId === 27 ? null : { Skill };
    hand.selectCardContext = { Purpose:'general', Skill, Message:'请选择', CardSelector:{
      SelectedCount:1, SelectCountMax:max, SelectComplete:max === 1,
    } };
    seats.selectContext = targets ? { Skill, SelectCountMax:targets, TargetSelector:{ SelectedSeatCount:1 } } : null;
    seats.seatUIs = targets ? [{ seat:{ Selected:true } }] : [];
    self.buttonBar.Show();
    runtime.tick(); await flush();
    assert.equal(f.skillCalls, 0, String(SkillId));
    assert.equal(f.calls, 0, String(SkillId));
    assert.equal(hand.selectCardContext.Skill, Skill);
    assert.equal(card.selected, true);
  }
  self.selectedSkillItem = null;
  hand.selectCardContext = { Purpose:'deal', Message:'出牌阶段' };
  card.selected = false;
  self.buttonBar.Show(); await flush();
  assert.equal(f.skillCalls, 1, 'the lock still works after returning to ordinary play');
  assert.deepEqual(f.saved.rememberedSkillIds, [97]);
});

for (const [purpose, min, max, specified] of [['discard',3,6,0], ['general',2,4,0], ['deal',1,1,3]]) {
  const prompt = specified ? 'a Peach request' : 'Yanru ' + purpose;
  for (const [rapid, autoConfirm] of [[false,false], [true,false], [false,true], [true,true]]) {
    const mode = `rapid: ${rapid}, auto-confirm: ${autoConfirm}`;
    test(`a remembered skill cannot interrupt ${prompt} (${mode})`, async t => {
      const f = fixture(t, { skillLock:true, rapid, autoConfirm });
      const { self, item, runtime } = f, hand = self.cardContainer;
      item.Skill = { SkillId:97, Name:'火计' };
      runtime.tick();
      assert.equal(runtime.toggle(97, true), true);
      const Skill = { SkillId:specified ? 0 : 3328 };
      const selector = { SelectCountMin:min, SelectCountMax:max, SelectedCount:0 };
      hand.selectCardContext = { Purpose:purpose, Skill, SpecifySkillId:specified, Message:'请选择手牌', CardSelector:selector };
      self.selectedSkillItem = purpose === 'general' ? { Skill } : null;
      item.activated = true;
      self.buttonBar.Show();
      await flush();
      assert.equal(f.skillCalls, 0, 'before the first click');
      assert.deepEqual(f.buttonClicks, [], 'do not confirm or cancel before a card is selected');
      for (const id of (specified ? [123] : [91,53,26])) {
        hand.cardUis.push({ Card:{CardId:id}, selected:true });
        selector.SelectedCount++;
        self.buttonBar.Update();
        await flush();
        assert.equal(f.skillCalls, 0, 'while selecting');
        assert.deepEqual(f.buttonClicks, specified && autoConfirm ? ['btnOK'] : [],
          'only auto-confirm a selected Peach, never cancel or submit a multi-card prompt');
      }
      self.selectedSkillItem = null;
      hand.cardUis = [];
      hand.selectCardContext = { Purpose:'deal', Message:'出牌阶段' };
      self.buttonBar.Show();
      await flush();
      assert.equal(f.skillCalls, 1);
      assert.deepEqual(f.saved.rememberedSkillIds, [97]);
    });
  }
}

test('a stale target skill must not select or submit a card in a new manual prompt', async t => {
  const f = fixture(t, { skillLock:true });
  f.item.Skill = { SkillId:3586, Name:'合击' };
  f.runtime.tick();
  f.runtime.toggle(3586, true);
  f.ctx.game.getScene().seatContainer.selectContext = { Skill:f.item.Skill };
  const chosen = [];
  f.self.cardContainer.cardUis = [{ Card:{ FirstSkillId:1, FlowerOnSeat:1 }, Activated:true,
    setSelected(value) { chosen.push(value); this.selected = value; } }];
  for (const context of [
    { Purpose:'general', Skill:{SkillId:3328}, CardSelector:{SelectCountMin:2, SelectCountMax:4} },
    { Purpose:'discard', Skill:{SkillId:3328}, SelectCountMax:6 },
    { Purpose:'deal', SpecifySkillId:3 },
  ]) {
    f.self.cardContainer.selectCardContext = context;
    f.self.buttonBar.Show();
    await flush();
    assert.deepEqual(chosen, []);
    assert.equal(f.calls, 0);
  }
});

test('anonymous card and target prompts keep unrelated remembered skills out, even with rapid clicks', async t => {
  const f = fixture(t, {skillLock:true, rapid:true, autoConfirm:true});
  const {self, item, runtime} = f, hand = self.cardContainer, layer = f.ctx.game.getScene().seatContainer;
  item.Skill = { SkillId:97, Name:'火计' };
  runtime.tick();
  runtime.toggle(97, true);
  item.activated = true;
  for (const [context, targets] of [
    [{Purpose:'none', CardSelector:{SelectCountMax:2}}, null],
    [{Purpose:'discard', SelectCountMin:2}, null],
    [{Purpose:'deal', SelectCountMax:1}, {Skill:{SkillId:405,TargetCountMax:2}}],
    [{Purpose:'general', Skill:{SkillId:3413}, SelectCountMax:1}, {TargetSelector:{SelectCountMax:2}}],
    [{Skill:item.Skill}, {SelectCountMax:2}],
    [{Purpose:'discard', CardSelector:{SelectCountMax:2}}, {Skill:item.Skill}],
  ]) {
    hand.selectCardContext = {Message:'请选择', ...context};
    layer.selectContext = targets;
    const ui = {Activated:true, Card:{Selected:false}, selected:false,
      CardUI_Click() { assert.fail('no changes to manual selections'); }};
    hand.cardUis = [ui];
    self.buttonBar.Show();
    await flush();
    ui.selected = ui.Card.Selected = true;
    self.buttonBar.Update();
    await flush();
    assert.equal(f.skillCalls,0);
    assert.equal(f.calls,0);
    assert.equal(ui.Card.Selected,true);
  }
  layer.selectContext = null;
  hand.selectCardContext = {Purpose:'deal', CardSelector:{SelectedCount:1}, Message:'请选择'};
  self.buttonBar.Show();
  await flush();
  assert.equal(f.skillCalls,0,'also preserve a manual ordinary card');
});

test('rapid-only skills retain the native click order, first-click throttle and teardown', t => {
  const f = fixture(t, {skillLock:true, rapid:true});
  const ui = new Native(), order = [];
  ui.Skill = {SkillId:4023, Name:'采风'};
  const native = () => { order.push('native'); ui.autoReset ||= {Value:true}; };
  ui.on('click',ui,native);
  ui.on('click',{},() => order.push('other'));
  f.self.skillItems = [ui];
  f.runtime.tick();
  assert.equal(ui._events.click[0].method,native);
  assert.equal(ui._events.mousedown,undefined);
  assert.equal(ui._events.rightmousedown,undefined);
  ui.event('click');
  assert.deepEqual(order,['native','other']);
  assert.equal(ui.autoReset.Value,false);
  f.settings.rapid = false;
  f.runtime.tick();
  assert.equal(ui.autoReset.Value,true);
  assert.equal(ui._events.click.length,2);
  assert.equal(ui._events.click[0].method,native);
});

test('native material clicks require the same model, face and selector and never force refused clicks', () => {
  for (const mode of ['ok','refused','stale','reused','faceOnly','wrongCard','fallback']) {
    const selector = {SelectedCards:[]}, context = {CardSelector:selector}, hand = {SelectContext:context};
    let calls = 0;
    const card = {Selected:false}, ui = {Card:card, selected:false, Activated:true,
      setSelected() { assert.fail('do not paint a selection'); }};
    function click() {
      calls++;
      if (mode === 'refused') return;
      ui.selected = true;
      if (mode !== 'faceOnly') card.Selected = true;
      selector.SelectedCards.push(mode === 'wrongCard' ? {} : card);
      if (mode === 'stale') context.CardSelector = {};
      if (mode === 'reused') ui.Card = {...card};
    }
    if (mode !== 'fallback') ui.CardUI_Click = click;
    hand.CardUI_Click = ({CardUi,Card}) => {
      assert.equal(CardUi,ui); assert.equal(Card,card); click();
    };
    const success = ['ok','fallback'].includes(mode);
    assert.equal(select(ui,true,hand),success,mode);
    if (success) assert.equal(select(ui,true,hand),true);
    assert.equal(calls,1);
  }
});

test('a remembered Luanji uses the native model once per card and stops if click 1 replaces the selector', async t => {
  for (const stale of [true,false]) {
    const f = arm(t,102,{autoConfirm:false}), hand = f.self.cardContainer;
    const calls = [], selector = {SelectCountMax:2,SelectedCards:[]};
    hand.cardUis = [1,2,3].map(id => ({
      Card:{CardId:id,FlowerOnSeat:1,Selected:false}, Activated:true, selected:false,
      setSelected(){ assert.fail('must click through the game'); },
      CardUI_Click() {
        calls.push(id);
        this.Card.Selected = this.selected = true;
        selector.SelectedCards.push(this.Card);
        if (stale) hand.selectCardContext.CardSelector = {SelectCountMax:1,SelectedCards:[]};
      },
    }));
    f.context('请选择两张花色相同的牌', {CardSelector:selector});
    await flush();
    assert.deepEqual(calls,stale?[1]:[1,2]);
    assert.equal(f.ok,stale?0:1);
    f.runtime.dispose();
  }
});

test('a stale or missing target selector must not let a lit OK submit the first half of a skill', async t => {
  const f = fixture(t, { autoConfirm:true }), { self } = f;
  const seats = f.ctx.game.getScene().seatContainer;
  const single = { SelectCountMax:1, TargetSelector:{ SelectedSeatCount:1, SelectComplete:true } };
  const pair = { SelectCountMax:2, TargetSelector:{ SelectedSeatCount:1, SelectComplete:false } };
  const hand = self.cardContainer;
  hand.cardUis = [{ selected:true }];
  hand.selectCardContext = { Purpose:'general', Message:'请选择目标', SelectCountMax:1, Skill:{ SkillId:3413 } };
  seats.seatUIs = [{ seat:{ Selected:true } }];
  seats.selectContext = single;
  self.SelectSeatContext = pair;
  self.buttonBar.Show(); await flush();
  assert.equal(f.calls, 0, 'seat layer and self disagree');
  self.SelectSeatContext = null;
  self.selectSeatContext = pair;
  self.buttonBar.Show(); await flush();
  assert.equal(f.calls, 0, 'lower-case client field also disagrees');
  seats.selectContext = self.selectSeatContext = null;
  seats.seatUIs = [];
  hand.selectCardContext.Skill.TargetCountMax = 2;
  self.buttonBar.Show(); await flush();
  assert.equal(f.calls, 0, 'no target layer yet');
  hand.selectCardContext.Skill = { SkillId:27, CardCountMax:2, TargetCountMax:1 };
  self.buttonBar.Show(); await flush();
  assert.equal(f.calls, 0, 'stale one-card limit for a two-card conversion');
  hand.selectCardContext.Skill = { SkillId:97, CardCountMin:1, CardCountMax:1, TargetCountMin:1, TargetCountMax:1 };
  seats.selectContext = self.selectSeatContext = { SelectCountMax:1 };
  self.buttonBar.Show(); await flush();
  assert.equal(f.calls, 0, 'a target context can exist before its minimum is bound');
  seats.seatUIs = [{ seat:{ Selected:true } }];
  seats.selectContext = self.selectSeatContext = single;
  self.buttonBar.Show(); await flush();
  assert.equal(f.calls, 1, 'a later complete single-card, single-target skill still works');
});

test('single-card skill confirmation can use an Iron Chain as material', async t => {
  const f = fixture(t, { autoConfirm:true });
  const card = { FirstSkillId:85 };
  f.self.cardContainer.selectCardContext = { Purpose:'general', Message:'请选择一张牌弃置',
    SelectCountMin:1, SelectCountMax:1, CardSelector:{ SelectedCount:1, FirstSelectedCard:card } };
  f.self.cardContainer.cardUis = [{ Card:card, selected:true }];
  f.self.buttonBar.Show();
  await flush();
  assert.equal(f.calls, 1);
});

test('a virtual card played using Iron Chain as material keeps the native confirmation', t => {
  const { self, runtime } = fixture(t);
  const ironChain = { CardId:85, IsVirtualCard:false, FirstIndexSkillID:85, FirstSkillId:85,
    FirstSkill:{CanRecast:true, IsRecast:true} };
  const resolved = { FirstSkillId:3 };
  const context = { Purpose:'deal', CardSelector:{ SelectedCount:1, FirstSelectedCard:ironChain, TurnCard:resolved } };
  self.cardContainer.selectCardContext = context;
  self.seat.InActiveState = true;
  self.SelectedTargetSeatIDs = [];
  const ok = { name:'btnOK', visible:true, _enabled:true };
  const reset = { name:'btnReset', visible:true, _enabled:true };
  const submissions = [];
  self.ButtonBar_UpdateCallback = () => true;
  self.PlayCard_Result = name => submissions.push(name);
  context.SelectResultCallback = self.PlayCard_Result;
  self.buttonBar = { thisObj:self, btns:[ok, reset], buttonEnabledFunc:self.ButtonBar_UpdateCallback,
    resultFuncs:[self.PlayCard_Result], Update() {}, ApplyButton(name) { this.resultFuncs[0](name); } };
  runtime.tick();
  self.buttonBar.Update();
  self.buttonBar.ApplyButton('btnOK');
  assert.deepEqual(submissions, ['btnOK']);
  assert.equal(reset._enabled, true);
});

test('Pei Xiu prompts stay manual even with generic auto-confirm enabled', async t => {
  const f = fixture(t, { autoConfirm: true, peixiuAssist: true });
  const hand = f.self.cardContainer;
  hand.cardUis = [{ selected: true }];
  for (const [message, signal] of [
    ['是否向北绘制所有地图', { SpecifySkillId: 4022 }],
    ['请选择采风弃牌', { Skill: { SkillId: 4023 } }],
  ]) {
    hand.selectCardContext = { message, SelectCountMin: 1, SelectCountMax: 1, ...signal };
    f.self.buttonBar.Show();
    await flush();
    assert.equal(f.calls, 0);
  }
  hand.selectCardContext = { message: '请选择牌', SelectCountMin: 1, SelectCountMax: 1 };
  f.self.buttonBar.Show();
  await flush();
  assert.equal(f.calls, 1);
});

test('one snapshot per assist tick and deferred actions recheck a changed scene', async t => {
  const f = fixture(t, { autoConfirm: true, quandaoCount: true });
  const getSnapshot = f.ctx.game.getSnapshot, getScene = f.ctx.game.getScene;
  let snapshots = 0, scenes = 0;
  f.ctx.game.getSnapshot = () => { snapshots++; return getSnapshot(); };
  f.ctx.game.getScene = () => { scenes++; return getScene(); };
  f.self.cardContainer.selectCardContext = { message: '请选择牌', SelectCountMin: 1, SelectCountMax: 1 };
  f.self.cardContainer.cardUis = [{ selected: true }];
  f.runtime.tick();
  assert.deepEqual([snapshots, scenes], [1, 1]);
  f.setScene({});
  await flush();
  assert.equal(f.calls, 0);
});

test('idle assist skips full snapshots and reacts to a newly enabled native prompt', async t => {
  const f = fixture(t, { quandaoCount: true });
  const scene = f.ctx.game.getScene();
  let checks = 0;
  f.ctx.game.isInGame = () => { checks++; return true; };
  f.ctx.game.isReplay = current => { assert.equal(current, scene); return false; };
  f.ctx.game.getSnapshot = () => assert.fail('lightweight checks cover this scene');
  f.runtime.tick();
  await flush();
  assert.equal(checks, 1, 'an idle tick does not queue a second action check');

  f.settings.autoConfirm = true;
  f.self.cardContainer.selectCardContext = { message: '请选择牌', SelectCountMin: 1, SelectCountMax: 1 };
  f.self.cardContainer.cardUis = [{ selected: true }];
  f.self.buttonBar.Show();
  await flush();
  assert.equal(f.calls, 1);
});

test('ordinary assist leaves native poker buttons and skill listeners to the table', async t => {
  const f = fixture(t, { autoConfirm: true, skillLock: true, rapid: true });
  const ordinary = f.ctx.game.getScene();
  f.self.cardContainer.selectCardContext = { message: '请选择牌', SelectCountMin: 1, SelectCountMax: 1 };
  f.self.cardContainer.cardUis = [{ selected: true }];
  f.runtime.tick();
  assert.notEqual(f.self.buttonBar.Show, f.nativeShow);

  f.setScene({ ...ordinary, sceneName: 'PokerTableGameScene' });
  f.runtime.tick();
  await flush();
  assert.equal(f.calls, 0);
  assert.equal(f.runtime.toggle(62), false);
  assert.equal(f.self.buttonBar.Show, f.nativeShow);
  assert.equal(f.item._events.click[0].method, f.nativeSkillClick);
  f.item.event('click');
  assert.equal(f.skillCalls, 1);

  f.setScene(ordinary);
  f.runtime.tick();
  await flush();
  assert.equal(f.calls, 1);
});

test('山河图 gives ready skills priority over selecting and confirming ordinary cards', async t => {
  const f = fixture(t, { skillLock: true, rapid: true });
  f.runtime.dispose();
  const { self, item } = f;
  const scene = f.ctx.game.getScene(), hand = self.cardContainer, bar = self.buttonBar;
  scene.SceneName = 'RogueLikeGameScene';
  Object.assign(self.seat, { IsSelf: true, InActiveState: true, GetAllZhanfaIds: () => [2190] });
  Object.assign(bar.btns[0], { enabled: true });
  bar.btns.push({ name: 'btnDiscard', enabled: true });
  const trick = { CardId: 10, FirstSkillId: 9 };
  hand.cardUis = [{ Activated: true, Card: trick }];
  hand.AreChoosingCard = true;
  function ordinaryPrompt() {
    hand.selectCardContext = { Purpose: 'deal', Message: '出牌阶段，请选择一张卡牌',
      CardSelector: { SelectCountMax: 1, SelectedCount: 0, FirstSelectedCard: null } };
  }
  ordinaryPrompt();
  let selected = 0;
  hand.CardUI_Click = ({ Card }) => {
    selected++;
    Object.assign(hand.selectCardContext.CardSelector, { SelectedCount: 1, FirstSelectedCard: Card });
  };
  // Model a native submission whose next operation window arrives asynchronously.
  item.on('click', item, () => { item.activated = false; });
  const manager = new PluginManager({ journal: { events: [], subscribe: () => () => {} },
    store: { list: async () => [], put: async () => {} },
    settings: { namespace: () => f.ctx.settings }, context: f.ctx });
  t.after(() => manager.dispose());
  const state = { active: true }, listeners = new Set();
  let runtime, cards;
  manager.registerBuiltin({ manifest: { ...assistManifest, id: 'cards' }, initialState: () => state,
    activate(ctx) { cards = createShanheAutoPlay(ctx); } });
  manager.registerBuiltin({ manifest: assistManifest,
    activate(ctx) { runtime = createRuntime(ctx, () => f.settings); return runtime; } });
  await manager.init();
  cards.toggle(false);
  const update = () => cards.update({ scene, self, state, toolbarReady: true, execute: true, listeners });

  runtime.toggle(62);
  item.activated = true;
  update(); // Cards tick first, but the skill runs before automatic selection.
  assert.equal(f.skillCalls, 1);
  update();
  assert.equal(selected, 0, 'the same window waits for the skill response');
  ordinaryPrompt();
  update();
  assert.equal(selected, 1, 'a locked but inactive skill lets ordinary play resume');

  item.activated = true;
  runtime.tick();
  await flush(); // Skill tick first while the ordinary card is ready to confirm.
  update();
  assert.equal(f.skillCalls, 2);
  assert.equal(f.calls, 0, 'cards must yield before confirming a card too');
  await manager.disable('play-assist');
  update();
  assert.equal(f.calls, 1, 'disabling the plugin releases priority immediately');
});

test('狂骨 draws at one HP or above and recovers below one HP', async t => {
  const f = fixture(t,{skillLock:true});
  f.item.Skill = {SkillId:295}; f.runtime.tick(); f.runtime.toggle(295);
  const chosen = [];
  Object.assign(f.self.spellSelector,{visible:true,spell:{SkillId:295},
    btnList:[1,2].map(sendData => ({_enabled:true,data:{sendData}})),
    btnClick(btn){chosen.push(btn.data.sendData);}});
  for (const [hp, expected] of [[-2,1],[0,1],[1,2],[2,2],[3,2],['1',2],['2',2],[undefined],[null],[''],[NaN]]) {
    f.self.seat.Hp = hp;
    const before = chosen.length;
    f.self.spellSelector.Show(); f.runtime.tick(); await flush();
    const expectedCount = before + Number(expected !== undefined);
    assert.equal(chosen.length,expectedCount,`HP ${hp}`);
    if (expected !== undefined) assert.equal(chosen.at(-1),expected,`HP ${hp}`);
    f.runtime.tick(); await flush();
    assert.equal(chosen.length,expectedCount,'same prompt submits once');
  }
});
test('baseline whitelist and conditional judgement support',()=>{
  assert.equal(SKILL_IDS.length,25+EXTRA_IDS.length); assert.equal(supported({Skill:{SkillId:48},seat:{HasSkill:()=>false}}),false);
  assert.equal(supported({Skill:{SkillId:48},seat:{HasSkill:id=>id===45}}),true);
});
test('auto confirm requires explicit selections and submits once per Show',async t=>{
  const f=fixture(t,{autoConfirm:true}); f.self.cardContainer.selectCardContext={message:'请选择牌',SelectCountMin:1,SelectCountMax:1};
  f.runtime.tick(); await flush(); assert.equal(f.calls,0);
  f.self.cardContainer.cardUis=[{selected:true}];f.runtime.tick();await flush();assert.equal(f.calls,1);
  f.runtime.tick();await flush();assert.equal(f.calls,1);
  f.self.buttonBar.Show();await flush();assert.equal(f.calls,2);
});
test('skip peach preserves self and unknown target; viewer and game over block actions',async t=>{
  const f=fixture(t,{skipTao:true}); f.self.cardContainer.selectCardContext={SpecifySkillId:3};
  f.runtime.tick();await flush();assert.equal(f.calls,0);
  f.gc.NextSpellTargets=[0];f.runtime.tick();await flush();assert.equal(f.calls,0);
  f.gc.NextSpellTargets=[1];f.runtime.tick();await flush();assert.equal(f.calls,1);
  f.gc.IsViewer=true;f.self.buttonBar.Show();f.runtime.tick();await flush();assert.equal(f.calls,1);
  f.gc.IsViewer=false;f.runtime.tick();f.proxy.event('MsgGameOver');await flush();assert.equal(f.calls,1);
});
test('Peach prompts keep self-rescue manual on conflicting targets and remembered Kurou from a different general',async t=>{
  const f = fixture(t, { skillLock:true, skipTao:true });
  const actions = [];
  f.runtime.toggle(62, true);
  f.self.buttonBar.Button_Click = button => actions.push(button.name);
  const card = { Card:{ FirstSkillId:3 }, activated:true, setSelected(value){ this.selected = value; actions.push('peach'); } };
  f.self.cardContainer.cardUis = [card];
  f.self.cardContainer.selectCardContext = { Purpose:'deal', SpecifySkillId:3 };
  f.self.skillItems = [];
  const seats = f.ctx.game.getScene().seatContainer;
  const ask = async target => { f.gc.NextSpellTargets = [target]; f.self.buttonBar.Show(); await flush(); };
  seats.seatUIs = [{ seat:{ Index:0, IsAskingTao:true } }];
  await ask(1);
  seats.seatUIs = [];
  f.self.seat.Hp = 0;
  await ask(1);
  await ask(0);
  assert.deepEqual(actions, []);
  f.self.skillItems = [f.item];
  await ask(0);
  assert.deepEqual(actions, ['peach','btnOK']);
});

test('remember toggle and handler recovery preserve native click and rapid descriptor',async t=>{
  const f=fixture(t,{skillLock:true,remember:true,rapid:true});
  assert.equal(f.runtime.toggle(62,true),true); assert.deepEqual(f.saved.rememberedSkillIds,[62]);
  f.item.event('click');assert.equal(f.skillCalls,1);assert.equal(f.item.autoReset.Value,false);
  f.settings.remember=false;f.runtime.tick();assert.deepEqual(f.saved.rememberedSkillIds,[62],'obsolete setting has no effect');
  f.settings.rapid=false;f.runtime.tick();assert.equal(f.item.autoReset.Value,true);
  f.runtime.dispose();f.item.event('click');assert.equal(f.skillCalls,2);
});
test('long press cancels on mouseout, activates at 500ms and suppresses release click',async t=>{
  const f=fixture(t,{skillLock:true});f.gc.IsRoguelike1v1=true;
  f.item.event('mousedown');f.item.event('mouseout');await new Promise(r=>setTimeout(r,520));assert.equal(f.runtime.getSkills()[0].locked,false);
  f.item.event('mousedown');await new Promise(r=>setTimeout(r,520));assert.equal(f.runtime.getSkills()[0].locked,true);
  f.item.event('mouseup');f.item.event('click');assert.equal(f.skillCalls,0);
  f.item.event('mousedown');f.item.event('mouseup');f.item.event('click');assert.equal(f.runtime.getSkills()[0].locked,false);assert.equal(f.skillCalls,0);
});
test('Wuxie remains manual in ordinary and unknown scenes while assist still skips', async t => {
  for (const name of ['GameScene', 'UnknownRogueScene', undefined]) {
    const f = fixture(t, {skipWuxie:true, skipAssist:true});
    f.ctx.game.getScene().SceneName = name;
    f.self.cardContainer.selectCardContext = {SpecifySkillId:13};
    f.runtime.tick();
    await flush();
    assert.equal(f.calls, 0, `${name}: preserves the native prompt without inquiry data`);

    Object.assign(f.gc, {IsRoguelike1v1:true, IsRogueLike:true, IsPveRoguelike:true});
    f.self.seat.InOwnRound2 = true;
    f.proxy.event('GsCTriggerSpellNew', {Protocol:{TriggerSeatId:0, SrcSpellID:8,
      FirstTriggerParam:{SpellId:13, Datas:[0]}}});
    f.self.buttonBar.Show();
    await flush();
    assert.equal(f.calls, 0, `${name}: ignores generic mode flags even with a first inquiry`);

    f.self.cardContainer.selectCardContext = {};
    f.self.buttonBar.btns[0].label = '助战';
    f.self.buttonBar.Show();
    await flush();
    assert.equal(f.calls, 1, `${name}: skips assist independently`);
  }
});
test('山河图 uses the native Wuxie count across phases and preserves counter inquiries', async t => {
  const f = fixture(t, {skipWuxie:true});
  f.ctx.game.getScene().SceneName = 'RogueLikeGameScene';
  const bar = f.self.Ai = f.self.buttonBar;
  delete f.self.buttonBar;
  const clicks = [];
  bar.btns = [{name:'btnCancel', _enabled:true}];
  bar.Button_Click = btn => clicks.push(btn.name);
  f.runtime.tick();
  const phase = (seat, round) => f.proxy.event('GsCGamephaseNtf', {Protocol:{SeatID:seat, Round:round}});
  async function ask(count, {source = 8001, recipient = 255, skill = 13} = {}) {
    f.self.cardContainer.selectCardContext = {SpecifySkillId:skill};
    bar.Show();
    f.proxy.event('GsCTriggerSpellNew', {Protocol:{TriggerSeatId:recipient, SrcSpellID:source,
      SrcSpellCasterSeat:0, TriggerSpellData:[{SpellId:skill, SeatId:1, Datas:count === undefined ? [] : [count]}]}});
    await flush();
  }
  await ask(0);
  assert.equal(clicks.length, 0, 'unknown turn');
  phase(0, 2);
  bar.Show();await flush();
  assert.equal(clicks.length, 0, 'phase change clears the previous inquiry');
  await ask(0);
  assert.deepEqual(clicks, ['btnCancel'], 'first inquiry during judgement, with no physical card metadata');
  bar.Show();await flush();
  assert.equal(clicks.length, 1, 'one cancellation per inquiry even if the bar is shown again');
  phase(0, 4);
  for (const count of [1, 2, undefined, null, '']) await ask(count);
  await ask(0, {source:13});
  await ask(0, {recipient:1});
  assert.equal(clicks.length, 1, 'counter chains, incomplete data and another seat’s inquiry stay manual');
  phase(1, 4);
  await ask(0);
  assert.equal(clicks.length, 1, 'opponent turn');
  phase(0, 5);
  f.settings.skipWuxie = false;
  await ask(0, {recipient:0});
  assert.equal(clicks.length, 1, 'disabled switch');
  f.settings.skipWuxie = true;
  await ask(0, {recipient:250});
  assert.deepEqual(clicks, ['btnCancel', 'btnCancel'], 'first inquiry in discard phase');
});
test('山河图 reconnect uses the native seat turn state and the Wuxie option cancel', async t => {
  const f = fixture(t, {skipWuxie:true});
  f.ctx.game.getScene().name = 'RogueLikeGameScene';
  const choices = [];
  Object.assign(f.self.spellSelector, {visible:true, spell:{SkillId:13},
    btnList:[0, 255].map(sendData => ({_enabled:true, data:{sendData, callBack(){}}})),
    btnClick(btn){choices.push(btn.data.sendData);}});
  async function ask(count, source = 8) {
    f.self.spellSelector.Show();
    f.proxy.event('GsCTriggerSpellNew', {Protocol:{TriggerSeatId:0, SrcSpellID:source,
      FirstTriggerParam:{SpellId:13, Targets:[0], Datas:[count]}}});
    await flush();
  }
  f.self.seat.InOwnRound2 = false;
  await ask(0);
  assert.deepEqual(choices, []);
  f.self.seat.InOwnRound2 = true;
  await ask(1);
  await ask(0, 15);
  assert.deepEqual(choices, []);
  await ask(0);
  assert.deepEqual(choices, [255]);
  f.self.spellSelector.Show();
  await flush();
  assert.deepEqual(choices, [255], 'the same inquiry is not cancelled twice');
  assert.equal(f.calls, 0, 'uses the selector cancel, not the underlying button bar');
});
test('山河图 preserves delayed tricks on the player across rounds', async t => {
  const f = fixture(t, {skipWuxie:true, autoConfirm:true});
  f.ctx.game.getScene().SceneName = 'RogueLikeGameScene';
  f.self.seat.Index = 2;
  f.self.cardContainer.selectCardContext = {SpecifySkillId:13, message:'无懈可击询问中'};
  f.self.cardContainer.cardUis = [{selected:true}];
  f.runtime.tick();
  async function ask(source, targets, nativeSpell) {
    f.proxy.event('GsCTriggerSpellNew', {Protocol:{TriggerSeatId:255, SrcSpellID:source,
      SrcSpellCasterSeat:1, SrcSpell:nativeSpell,
      TriggerSpellData:[{SpellId:13, SeatId:1, Targets:targets, Datas:[0]}]}});
    f.self.buttonBar.Show();
    await flush();
  }
  for (const source of [15, 84, 11]) {
    f.proxy.event('MsgGameTurnNtf', {Protocol:{SeatID:2}});
    await ask(source, [2]);
    assert.equal(f.calls, 0, `retains delayed trick ${source} from another seat`);
  }
  await ask(8001, [2], {IsJinNang:true, IsJudgeSkill:true});
  await ask(15, []);
  await ask(11, [255]);
  assert.equal(f.calls, 0, 'retains native delayed tricks and delayed tricks with unknown targets');
  await ask(15, [1]);
  assert.equal(f.calls, 1, 'skips a delayed trick affecting only another seat');
  await ask(8, [2]);
  assert.equal(f.calls, 2, 'skips an immediate trick as before');
});
test('fire attack never retries or submits a different prompt when the native click fails or replaces the bar',async t=>{
  for(const mode of ['refused','replaced','none']){
    const f=fixture(t,{fireAttack:true}), hand=f.self.cardContainer;
    let clicks=0, ok=0, cancel=0;
    f.self.buttonBar.btns[0].onClick=()=>ok++;
    f.self.buttonBar.btns[1].onClick=()=>cancel++;
    f.self.seat.LastAttackByTheSkill={ID:83};
    hand.selectCardContext={message:'请选择一张卡牌用于展示'};
    hand.cardUis=[{Activated:mode!=='none',selected:false,Card:{Selected:false},CardUI_Click(){
      clicks++;
      if(mode==='replaced'){
        this.Card.Selected=this.selected=true;
        hand.selectCardContext={message:'请选择两张手牌',SelectCountMax:2};
        f.self.buttonBar.Show();
      }
    }}];
    f.runtime.tick();
    await flush();
    assert.deepEqual([clicks,ok,cancel],mode==='none'?[0,0,1]:[1,0,0],mode);
    f.runtime.dispose();
  }
});

test('fire attack conversion selects the legal card and ordinary Wuxie choices stay manual',async t=>{
  const f=fixture(t,{fireAttack:true,skipWuxie:true});const convert = new Native();Object.assign(convert,{Skill:{SkillId:3744},activated:true,Selected:false});
  const card={activated:false,selected:false,setSelected(v){this.selected=v;}};convert.on('click',convert,()=>{convert.Selected=!convert.Selected;card.activated=convert.Selected;});
  f.self.skillItems.push(convert);f.self.seat.HasSkill=id=>id===3744;f.self.seat.LastAttackByTheSkill={ID:83};f.self.cardContainer.cardUis=[card];f.self.cardContainer.selectCardContext={message:'弃置红色的手牌，对目标造成伤害'};
  f.runtime.tick();await flush();assert.equal(card.selected,true);assert.equal(f.calls,1);
  let clicks=0;Object.assign(f.self.spellSelector,{visible:true,spell:{SkillId:13},btnList:[{_enabled:true,data:{sendData:255}}],btnClick(){clicks++;}});
  f.runtime.tick();await flush();f.self.spellSelector.Show();await flush();assert.equal(clicks,0);
});
test('制衡, 同花色, 鬼才 and 250 keep their specific selection rules',async t=>{
  const f=fixture(t,{skillLock:true});const setSkill=id=>{f.item.Skill={SkillId:id,Name:String(id)};f.item.seat.HasSkill=()=>true;f.runtime.tick();f.runtime.toggle(id);f.self.buttonBar.Show();};
  let all=0;f.self.cardContainer.AllSelectHandCards=()=>all++;f.self.cardContainer.cardUis=[{activated:true,setSelected(v){this.selected=v;}}];setSkill(101);f.self.cardContainer.selectCardContext={Skill:{SkillId:101}};f.runtime.tick();await flush();assert.equal(all,0);assert.equal(f.self.cardContainer.cardUis[0].selected,true);assert.equal(f.calls,1);
  setSkill(102);f.self.cardContainer.selectCardContext={Skill:{SkillId:102}};f.self.cardContainer.cardUis=[1,1,2].map(suit=>({activated:true,Card:{FlowerOnSeat:suit},setSelected(v){this.selected=v;}}));f.runtime.tick();await flush();assert.equal(f.self.cardContainer.cardUis.filter(c=>c.selected).length,2);assert.equal(f.calls,2);
  setSkill(48);f.self.cardContainer.selectCardContext={Skill:{SkillId:48},message:'鬼才'};f.runtime.tick();await flush();assert.equal(f.calls,2);f.proxy.event('PubGsCMoveCard',{ToZone:3,ToID:255,CardIDs:[9]});f.runtime.tick();await flush();assert.equal(f.calls,3);
  setSkill(250);let chosen='';Object.assign(f.self.spellSelector,{visible:true,spell:{SkillId:250},btnList:['摸一张牌','令其摸两张牌'].map(label=>({_enabled:true,data:{label}})),btnClick(b){chosen=b.data.label;}});
  f.runtime.tick();await flush();assert.equal(chosen,'');f.proxy.event('MsgGameTurnNtf',{SeatID:0});f.runtime.tick();await flush();assert.equal(chosen,'令其摸两张牌');
});
test('new scene preserves only remembered locks; round passed cancels pending operations',async t=>{
  const f=fixture(t,{skillLock:true,remember:true,autoConfirm:true});f.runtime.toggle(62,true);
  const next={SelfSeatUi:{...f.self,seat:{...f.self.seat}},seatContainer:{seatUIs:[]}};f.setScene(next);f.runtime.tick();assert.equal(f.runtime.getSkills()[0].locked,true);
  f.runtime.toggle(62);f.runtime.toggle(62);f.runtime.tick();f.setScene({...next});f.runtime.tick();assert.equal(f.runtime.getSkills()[0].locked,false);
  next.SelfSeatUi.cardContainer={cardUis:[{selected:true}],selectCardContext:{message:'选择牌',SelectCountMax:1}};f.runtime.tick();f.proxy.event('MsgGameRoundNtf',{isPassed:true});await flush();assert.equal(f.calls,0);assert.deepEqual(f.runtime.getSkills(),[]);
});
test('pause retains local locks and unsupported skills have no long-press listeners',t=>{
  const f=fixture(t,{skillLock:true});f.runtime.toggle(62);f.gc.CanOperationInGame=()=>false;f.runtime.tick();assert.equal(f.runtime.getSkills()[0].locked,true);
  const other=new Native();other.Skill={SkillId:99999};f.self.skillItems.push(other);f.gc.CanOperationInGame=()=>true;f.runtime.tick();assert.equal(other._events.mousedown,undefined);
});

test('native private dispatcher: long press, automatic selection and confirmation, unlock and restore',async t=>{
  const f=fixture(t,{skillLock:true});
  const item=new Native(), dispatcher=new Native(); let casts=0, decoration=0;
  item.eventDispatcher=dispatcher; item.Skill={SkillId:62,Name:'苦肉'};item.seat=f.self.seat;item.activated=true;
  item.onClick=()=>decoration++;
  item.onMouse=function(e){if(e.type==='click'&&!this.activated)return;this.eventDispatcher.event(e.type,e);};
  // Outer Laya listeners and private business listeners are intentionally separate.
  Native.prototype.on.call(item,'click',item,item.onMouse);
  item.on=(...args)=>dispatcher.on(...args);item.off=(...args)=>dispatcher.off(...args);
  item.on('click',item,item.onClick);
  function skillClick(){casts++;item.Selected=true;f.self.cardContainer.selectCardContext={message:'是否发动苦肉'};f.self.buttonBar.Show();}
  item.on('click',item,skillClick);
  f.self.skillItems=[item];f.runtime.tick();
  f.gc.IsRoguelike1v1=true;item.onMouse({type:'mousedown'});await new Promise(r=>setTimeout(r,540));
  await flush();await flush();
  assert.equal(f.runtime.getSkills()[0].locked,true);
  assert.equal(casts,1,'automatic click reaches business handler exactly once');
  assert.equal(f.calls,1,'selected native prompt is confirmed even with autoConfirm off');
  item.onMouse({type:'mouseup'});item.onMouse({type:'click'});
  assert.equal(casts,1,'release click suppressed after automatic cast');
  item.onMouse({type:'mousedown'});item.onMouse({type:'mouseup'});item.onMouse({type:'click'});
  assert.equal(casts,1);assert.equal(f.runtime.getSkills()[0].locked,false);
  f.runtime.dispose();item.onMouse({type:'click'});assert.equal(casts,2);
  assert.ok(decoration>=3,'unrelated native listener remains installed');
  assert.equal(dispatcher._events.click.filter(h=>h.method===skillClick).length,1);
});

test('every unconditional skill with an active button reaches its native activation and confirmation path',async t=>{
  for(const id of SKILL_IDS.filter(id=>![39,870,3750,3753,...EXTRA_IDS].includes(id))){
    const f=fixture(t,{skillLock:true});f.item.Skill={SkillId:id,Name:'技能'+id};f.item.activated=true;
    f.item.on('click',f.item,()=>{f.item.Selected=true;f.self.cardContainer.selectCardContext={message:'是否发动技能'+id};f.self.buttonBar.Show();});
    f.runtime.tick();assert.equal(f.runtime.toggle(id),true);await flush();await flush();
    const expected = [484,3876].includes(id) ? 0 : 1;
    assert.equal(f.skillCalls,expected,'activation '+id);assert.equal(f.calls,expected,'confirmation '+id);
    f.runtime.dispose();
  }
});

test('集智 uses each variant’s native draw prompt and only 界 cancels the optional discard', async t => {
  const f = fixture(t, {skillLock:true});
  const {self} = f, bar = self.buttonBar, selector = self.spellSelector, submissions = [];
  const standard = {SkillId:39, Name:'集智'}, boundary = {SkillId:870, Name:'集智'};
  f.item.Skill = standard;
  f.item.activated = true;
  self.skillItems.push({Skill:boundary});
  self.StartSelectSkillItem = () => {};
  self.SpellTouch_ConfirmResult = () => {};
  self.SpellEffect_PlayCardResult = () => {};
  bar.thisObj = self;
  bar.Button_Click = button => submissions.push(button.name);
  f.setScene({...f.ctx.game.getScene()});
  f.runtime.tick();

  function ask(skill) {
    self.StartSelectSkillItem(null, skill);
    bar.resultFuncs = [self.SpellTouch_ConfirmResult];
    bar.Show();
  }
  function followup(skill, max = 0) {
    self.cardContainer.selectCardContext = {Skill:skill, CardSelector:{SelectCountMax:max, CanCancel:true}};
    bar.resultFuncs = [self.SpellEffect_PlayCardResult];
    bar.Show();
  }
  ask(standard);
  await flush();
  assert.deepEqual(submissions, [], 'requires opt-in for the skill');
  assert.equal(f.runtime.toggle(39), true);
  self.StartSelectSkillItem();
  await flush();
  assert.deepEqual(submissions, ['btnOK'], 'reads the skill at native Show even if the skill bar later updates');
  ask(boundary);
  await flush();
  assert.equal(submissions.length, 1, 'standard lock does not enable boundary');
  assert.equal(f.runtime.toggle(870), true);
  await flush();
  assert.deepEqual(submissions, ['btnOK', 'btnOK']);
  f.runtime.tick();
  await flush();
  assert.equal(submissions.length, 2, 'non-basic draw has no follow-up');
  followup(standard);
  await flush();
  followup(boundary, 1);
  await flush();
  assert.equal(submissions.length, 2, 'other card selections stay manual');
  bar.btns[1]._enabled = false;
  followup({ID:870});
  await flush();
  assert.equal(submissions.length, 2, 'waits for the native cancel button to be enabled');
  bar.btns[1]._enabled = true;
  bar.Update();
  await flush();
  bar.Update();
  await flush();
  assert.deepEqual(submissions, ['btnOK', 'btnOK', 'btnCancel']);
  assert.equal(f.skillCalls, 0, 'never clicks the skill icon to start a prompt');

  selector.visible = true;
  const trigger = {_enabled:true, Data:{callBackParams:[{FirstTriggerParam:{SpellId:870}}]}};
  selector.btnList = [{_enabled:true, Data:{callBackParams:[{FirstTriggerParam:{SpellId:687}}]}}, trigger];
  selector.btnClick = selected => {
    assert.equal(selected, trigger);
    submissions.push('集智');
    selector.visible = false;
    ask(boundary);
  };
  selector.Show();
  await flush();
  await flush();
  assert.deepEqual(submissions, ['btnOK', 'btnOK', 'btnCancel', '集智', 'btnOK']);
  ask(standard);
  self.seat = {...self.seat};
  await flush();
  assert.equal(submissions.length, 5, 'a scheduled prompt cannot submit after the seat changes');
});

test('closure-local GameContext does not block 苦肉 / 极奢 or native rapid throttle',async t=>{
  const {nativeMethods}=await import('./fixtures/play-assist-native-methods.js');
  for(const id of [62,769]){
    const f=fixture(t,{skillLock:true,rapid:true});f.ctx.game.getClass=()=>null;
    const item=new Native();let selections=0,blocked=0;
    Object.assign(item,{Skill:{SkillId:id,Name:id===62?'苦肉':'极奢'},seat:f.self.seat,activated:true});
    item.skill={ID:id,OnOpenWindowOrUseSkill:()=>false};item.G=function(v){this.selected=v;this.Selected=v;selections++;f.self.cardContainer.selectCardContext={message:'是否发动'+item.Skill.Name};f.self.buttonBar.Show();};
    const methods=nativeMethods({timer:{once(){},clear(){}}},{CanOperationInGame:()=>true,IsCountryWar:false},{DIANZAN:-1},{I:()=>({ShowTextPrompt(){blocked++;}})},{Click_Tips:'节流'},{});
    item.on('click',item,methods.M);f.self.skillItems=[item];f.runtime.tick();
    assert.equal(f.runtime.toggle(id),true);await flush();await flush();
    assert.equal(selections,1);assert.equal(f.calls,1);
    // The actual native handler constructs its throttle on first click.
    assert.equal(item.autoReset.Value,false);
    f.runtime.toggle(id);item.event('click');item.event('click');
    assert.equal(selections,3);assert.equal(blocked,0);
    f.settings.rapid=false;f.runtime.tick();item.autoReset.Value=false;
    item.event('click');item.event('click');assert.equal(blocked,1,'native throttle restored');
    f.runtime.dispose();
  }
});
test('missing GameContext still respects replay, scene viewer, death and trusteeship',async t=>{
  const f=fixture(t,{skillLock:true,rapid:true});f.ctx.game.getClass=()=>null;
  f.ctx.game.getSnapshot=()=>({inGame:true,isReplay:true});assert.equal(f.runtime.toggle(62),false);
  f.ctx.game.getSnapshot=()=>({inGame:true});f.self.seat.IsAiControl=true;assert.equal(f.runtime.toggle(62),false);
  f.self.seat.IsAiControl=false;f.self.seat.IsDead=true;assert.equal(f.runtime.toggle(62),false);
  f.self.seat.IsDead=false;f.ctx.game.getScene().IsViewer=true;assert.equal(f.runtime.toggle(62),false);
});

 test('official Pt without legacy alias: long press, repeated activation, unlock and rapid restore',async t=>{
  const f=fixture(t,{skillLock:true,rapid:true,nativeBar:true});f.ctx.game.getClass=()=>null;
  f.item.activated=true;
  f.ctx.game.getScene().SceneName='RogueLikeGameScene';f.runtime.tick();f.item.event('mousedown');await new Promise(r=>setTimeout(r,540));await flush();await flush();
  assert.equal(f.runtime.getSkills()[0].locked,true);assert.equal(f.skillCalls,1);assert.equal(f.calls,1);
  f.item.event('mouseup');f.item.event('click');assert.equal(f.skillCalls,1);
  f.item.Selected=false;f.runtime.tick();await flush();await flush();
  assert.equal(f.skillCalls,2);assert.equal(f.calls,2);assert.equal(f.item.autoReset.Value,false);
  f.item.event('mousedown');f.item.event('mouseup');f.item.event('click');
  assert.equal(f.runtime.getSkills()[0].locked,false);assert.equal(f.skillCalls,2);
  f.settings.rapid=false;f.runtime.tick();assert.equal(f.item.autoReset.Value,true);
});
test('skill bindings survive absent bar and adopt a newly created Pt',async t=>{
  const f=fixture(t,{skillLock:true,rapid:true,nativeBar:true});const bar=f.self.Pt;delete f.self.Pt;
  f.runtime.tick();assert.equal(f.runtime.toggle(62),true);
  f.self.Pt=bar;f.item.activated=true;
  f.runtime.tick();await flush();await flush();assert.equal(f.calls,1);
});

test('official confirm uses SpriteButton onMouse before inherited onClick',async t=>{
 const f=fixture(t,{autoConfirm:true,nativeBar:true});let sent=0;
 f.self.Pt.btns=[{name:'btnOK',_enabled:true,onClick(){throw Error('inherited click requires native event');},onMouse(e){assert.equal(e.type,'click');sent++;}}];
 f.self.cardContainer.cardUis=[{selected:true}];f.self.cardContainer.selectCardContext={message:'确定',SelectCountMax:1};
 f.runtime.tick();await flush();assert.equal(sent,1);
});


test('unknown mode requires two seconds and early release cancels locking',async t=>{
  const f=fixture(t,{skillLock:true});f.ctx.game.getClass=()=>null;
  f.item.event('mousedown');await new Promise(r=>setTimeout(r,600));
  assert.equal(f.runtime.getSkills()[0].locked,false);
  f.item.event('mouseup');await new Promise(r=>setTimeout(r,1500));
  assert.equal(f.runtime.getSkills()[0].locked,false);
  f.item.event('mousedown');await new Promise(r=>setTimeout(r,2100));
  assert.equal(f.runtime.getSkills()[0].locked,true);
  f.item.event('mouseup');f.item.event('click');assert.equal(f.skillCalls,0);
});


test('迁附 replaces 驭势 as the lockable skill',t=>{
  const f=fixture(t,{skillLock:true});
  assert.equal(supported({Skill:{SkillId:3751}}),false);
  for(const id of [3750,3753]) assert.equal(supported({Skill:{SkillId:id}}),true);
  f.item.Skill={SkillId:3751,Name:'驭势'};f.runtime.tick();
  assert.equal(f.runtime.toggle(3751),false);assert.deepEqual(f.runtime.getSkills(),[]);
});

test('迁附 selects one native-legal card, preserves targets and waits for native OK',async t=>{
  for(const id of [3750,3753]) for(const [colour,trick] of [['黑','过河拆桥'],['红','火攻']]){
    const f=fixture(t,{skillLock:true});f.item.Skill={SkillId:id,Name:'迁附'};f.runtime.tick();f.runtime.toggle(id);
    const selected=[];const illegal={activated:false,setSelected(){throw Error('illegal card');}};
    const card={activated:true,selected:false,setSelected(v){this.selected=v;selected.push(this);}};
    const extra={activated:true,selected:false,setSelected(){throw Error('second card');}};
    f.self.cardContainer.cardUis=[illegal,card,extra];
    f.self.cardContainer.selectCardContext={Skill:{SkillId:id},message:'请选择一张'+colour+'色牌，当'+trick+'使用'};
    const ok=f.self.buttonBar.btns[0];ok._enabled=false;
    f.runtime.tick();await flush();assert.equal(selected.length,1);assert.equal(f.calls,0);
    f.self.seat.Selected=false;ok._enabled=true;f.self.buttonBar.Show();await flush();
    assert.equal(f.calls,1);assert.equal(selected.length,1);assert.equal(f.self.seat.Selected,false);
    f.runtime.tick();await flush();assert.equal(f.calls,1);f.runtime.dispose();
  }
});

test('locked 迁附 cancels topdeck and 驭势 prompts, without enabling autoConfirm',async t=>{
  for(const id of [3750,3753]){
    const f=fixture(t,{skillLock:true});f.item.Skill={SkillId:id,Name:'迁附'};f.runtime.tick();f.runtime.toggle(id);
    let cancel=0,confirm=0;f.self.buttonBar.btns[0].onClick=()=>confirm++;f.self.buttonBar.btns[1].onClick=()=>cancel++;
    f.self.cardContainer.selectCardContext={Skill:{SkillId:id},message:'是否将弃置的牌置于牌堆顶'};
    f.runtime.tick();await flush();assert.equal(cancel,1);assert.equal(confirm,0);
    f.self.cardContainer.selectCardContext={Skill:{SkillId:3751},message:'请选择一名角色，对其发动驭势'};
    f.self.buttonBar.Show();await flush();assert.equal(cancel,2);assert.equal(confirm,0);
    f.runtime.toggle(id);f.self.buttonBar.Show();await flush();assert.equal(cancel,2);
  }
});

test('迁附 selector declines optional prompts and leaves unknown prompts manual',async t=>{
  const f=fixture(t,{skillLock:true});f.item.Skill={SkillId:3750,Name:'迁附'};f.runtime.tick();f.runtime.toggle(3750);
  let picked=[];Object.assign(f.self.spellSelector,{visible:true,spell:{SkillId:3750},txtOptMsg:{_innerHTML:'是否将弃置的牌置于牌堆顶'},btnList:[{_enabled:true,data:{sendData:1}},{_enabled:true,data:{sendData:255}}],btnClick:b=>picked.push(b.data.sendData)});
  f.self.spellSelector.Show();await flush();assert.deepEqual(picked,[255]);
  f.self.spellSelector.spell.SkillId=3751;f.self.spellSelector.Show();await flush();assert.deepEqual(picked,[255,255]);
  f.self.spellSelector.spell.SkillId=3750;f.self.spellSelector.txtOptMsg._innerHTML='未知询问';f.self.spellSelector.Show();await flush();assert.deepEqual(picked,[255,255]);
});


test('迁附 multi-trigger prompt uses native callback Cancel rather than activating topdeck',async t=>{
  for(const field of ['FirstTriggerParam','TriggerSpellData']){
    const f=fixture(t,{skillLock:true,autoConfirm:true});f.item.Skill={SkillId:3750,Name:'迁附'};f.runtime.tick();f.runtime.toggle(3750);
    let cast=0,cancelled=0;
    const trigger=field==='FirstTriggerParam'?{FirstTriggerParam:{SpellId:3750}}:{TriggerSpellData:[{SpellId:3750}]};
    const activate={_enabled:true,data:{label:'迁附',callBack:()=>cast++,callBackParams:[trigger,{},true]}};
    const cancel={_enabled:true,data:{label:'取消',callBack:()=>cancelled++,callBackParams:[null,{},false]}};
    Object.assign(f.self.spellSelector,{visible:true,spell:null,btnList:[activate,cancel],btnClick:b=>b.data.callBack()});
    f.self.spellSelector.Show();await flush();assert.equal(cast,0);assert.equal(cancelled,1);
    f.runtime.tick();await flush();assert.equal(cancelled,1);f.runtime.dispose();
  }
});

test('迁附 default ask and current bar topdeck text override stale conversion context',async t=>{
  for(const text of ['是否发动<font color="#ffff00">迁附</font>','是否将弃置的牌置于牌堆顶']){
    const f=fixture(t,{skillLock:true,autoConfirm:true,fireAttack:true});f.item.Skill={SkillId:3750,Name:'迁附'};f.runtime.tick();f.runtime.toggle(3750);
    let ok=0,cancel=0;f.self.buttonBar.btns[0].onClick=()=>ok++;f.self.buttonBar.btns[1].onClick=()=>cancel++;
    f.self.cardContainer.cardUis=[{selected:true}];
    f.self.cardContainer.selectCardContext={Skill:{SkillId:3750},message:'请选择一张黑色牌，当过河拆桥使用'};
    f.self.buttonBar.txtOptMsg={_innerHTML:text};f.self.buttonBar.Show();await flush();
    assert.equal(ok,0);assert.equal(cancel,1);
  }
});


test('missing or disabled Cancel never falls through to topdeck confirmation',async t=>{
  for(const selector of [false,true]){
    const f=fixture(t,{skillLock:true,autoConfirm:true});f.item.Skill={SkillId:3750,Name:'迁附'};f.runtime.tick();f.runtime.toggle(3750);
    f.self.cardContainer.selectCardContext={message:'是否发动迁附'};f.self.cardContainer.cardUis=[{selected:true}];
    let ok=0;f.self.buttonBar.btns[0].onClick=()=>ok++;f.self.buttonBar.btns[1]._enabled=false;
    if(selector) Object.assign(f.self.spellSelector,{visible:true,spell:null,btnList:[{_enabled:true,data:{callBackParams:[{FirstTriggerParam:{SpellId:3750}}],callBack(){}}}],btnClick(){ok++;}});
    f.runtime.tick();await flush();assert.equal(ok,0);
  }
});


function card({suit=1,skill=1,type=0,available=true,equipped=false}={}) {
  return {activated:available,selected:false,Card:{FlowerOnSeat:suit,FirstSkillId:skill,Type:type,Equipped:equipped},setSelected(v){this.selected=v;}};
}
function arm(t,id,options={}) {
  const f=fixture(t,{skillLock:true,autoConfirm:true,...options});f.item.Skill={SkillId:id,Name:'技能'+id};f.runtime.tick();f.runtime.toggle(id);
  let ok=0,cancel=0;f.self.buttonBar.btns[0].onClick=()=>ok++;f.self.buttonBar.btns[1].onClick=()=>cancel++;
  return {...f,get ok(){return ok;},get cancel(){return cancel;},context(message,extra={}){f.self.cardContainer.selectCardContext={Skill:{SkillId:id},message,...extra};f.self.buttonBar.Show();f.runtime.tick();}};
}
function selfTarget(f) {
 const target={Activated:true,seat:{Index:0,Selected:false},seatClickHandler(){this.seat.Selected=true;}};
 f.ctx.game.getScene().seatContainer.seatUIs=[target];return target;
}

test('烈弓 / 伤逝 / 落英 / 破军 standard and boundary IDs confirm',async t=>{
 for(const id of [71,297,3264,419,401,414,3389]){
  const f=arm(t,id);f.context('是否发动技能'+id);await flush();assert.equal(f.ok,1,'confirm '+id);f.runtime.dispose();
 }
});

test('remembered 界破军 leaves 标破军 manual in the next match and their locks remain independent', async t => {
  const f = fixture(t, { skillLock: true });
  const boundary = { SkillId: 3389, Name: '破军' };
  const standard = { SkillId: 414, Name: '破军' };
  f.item.Skill = boundary;
  f.runtime.tick();
  assert.equal(f.runtime.toggle(3389, true), true);

  f.item.Skill = standard;
  f.setScene({ ...f.ctx.game.getScene() });
  f.runtime.tick();
  assert.equal(f.runtime.getSkills()[0].locked, false);

  const ask = async context => {
    f.self.cardContainer.selectCardContext = { ...context, message: '是否发动<font>破军</font>' };
    f.self.buttonBar.Show();
    await flush();
  };
  await ask({ Skill: { ID: 414 } });
  assert.equal(f.calls, 0, 'the explicit standard skill ID overrides the remembered variant');
  await ask({});
  assert.equal(f.calls, 0, 'a shared skill name does not restore the other variant');

  assert.equal(f.runtime.toggle(414, true), true);
  await ask({});
  assert.equal(f.calls, 1, 'the current variant still works on a text-only prompt');
  f.item.event('mousedown');
  f.item.event('mouseup');
  f.item.event('click');
  assert.equal(f.runtime.getSkills()[0].locked, false);
  assert.equal(f.skillCalls, 0, 'the unlock click does not cast the skill');
  assert.deepEqual(f.saved.rememberedSkillIds, [3389]);

  await ask({ SpecifySkillId: 414 });
  assert.equal(f.calls, 1, 'the unlocked variant stays manual after a fresh prompt');
  f.item.Skill = boundary;
  f.setScene({ ...f.ctx.game.getScene() });
  f.runtime.tick();
  assert.equal(f.runtime.getSkills()[0].remembered, true);
  await ask({ Skill: boundary });
  assert.equal(f.calls, 2);
});

test('破军 native confirm prompt identifies the version even with a stale card context', async t => {
  const f = fixture(t, { skillLock: true });
  const boundary = { SkillId: 3389, Name: '破军' };
  const standard = { ID: 414, Name: '破军' };
  f.item.Skill = boundary;
  f.self.skillItems.push({ Skill: { ...standard, SkillId: 414 } });
  f.self.StartSelectSkillItem = () => {};
  f.self.SpellTouch_ConfirmResult = () => {};
  f.setScene({ ...f.ctx.game.getScene() });
  f.runtime.tick();
  assert.equal(f.runtime.toggle(3389, true), true);

  const bar = f.self.buttonBar;
  bar.txtOptMsg = { _innerHTML: '是否发动<font>破军</font>' };
  bar.Show();
  await flush();
  assert.equal(f.calls, 0, 'a text-only prompt is ambiguous when both versions are available');

  bar.resultFuncs = [f.self.SpellTouch_ConfirmResult];
  f.self.cardContainer.selectCardContext = { Skill: boundary, message: '是否发动破军' };
  f.self.StartSelectSkillItem(null, standard);
  bar.Show();
  await flush();
  assert.equal(f.calls, 0, 'the native ask identifies the unlocked version');

  f.self.StartSelectSkillItem(null, boundary);
  bar.Show();
  await flush();
  assert.equal(f.calls, 1, 'the locked version still confirms in the same scene');
});

test('武圣 red, 武娘 nonbasic and 谬焰 majority black suit select one without choosing targets',async t=>{
 for(const id of [33,878,3796,3274]){
  const f=arm(t,id);const target=selfTarget(f);
  f.self.cardContainer.cardUis=[card({suit:1}),card({suit:3,type:1}),card({suit:4,type:3}),card({suit:4,type:1})];
  f.self.buttonBar.btns[0]._enabled=false;
  f.context(id===3274?'请选择一张黑色牌当火攻使用':id===3796?'请选择一张非基本牌当杀使用':'选择一张红色的手牌或者装备');await flush();
  const picked=f.self.cardContainer.cardUis.filter(c=>c.selected);assert.equal(picked.length,1);
  assert.equal(target.seat.Selected,false);assert.equal(f.ok,0);
  assert.equal(picked[0],f.self.cardContainer.cardUis[id===3274?2:id===3796?1:0]);
  f.runtime.dispose();
 }
});
test('武娘 lose HP only in 山河 with HP above two; otherwise cancels',async t=>{
 for(const [shanhe,hp,want] of [[true,3,1],[true,2,0],[false,4,0]]){
  const f=arm(t,3796);f.ctx.game.getScene().SceneName=shanhe?'RogueLikeGameScene':'GameScene';f.self.seat.Hp=hp;
  f.self.cardContainer.cardUis=[card()];f.self.cardContainer.cardUis[0].selected=true;
  f.context('是否失去1点体力重置镇南');await flush();assert.equal(f.ok,want);assert.equal(f.cancel,1-want);f.runtime.dispose();
 }
});
test('百出 chooses draw; 怀远 targets self then chooses draw; unknown 百出 choices stay manual',async t=>{
 for(const id of [3338,3081]){
  const f=arm(t,id);let sends=[];const target=selfTarget(f);
  if(id===3081){f.context('请选择一名角色');await flush();assert.equal(target.seat.Selected,true);assert.equal(f.ok,1);}
  Object.assign(f.self.spellSelector,{visible:true,spell:{SkillId:id},btnList:[{_enabled:true,data:{sendData:0,label:'回复1点体力'}},{_enabled:true,data:{sendData:id===3338?1:3,label:'摸一张牌'}}],btnClick:b=>sends.push(b.data.sendData)});
  f.self.spellSelector.Show();await flush();assert.deepEqual(sends,[id===3338?1:3]);f.runtime.dispose();
 }
});
test('应援 uses Cancel in direct and trigger callback prompts, never activates',async t=>{
 const f=arm(t,384);f.context('是否发动应援');await flush();assert.equal(f.ok,0);assert.equal(f.cancel,1);
 let yes=0,no=0;Object.assign(f.self.spellSelector,{visible:true,spell:null,btnList:[{_enabled:true,data:{callBack(){yes++;},callBackParams:[{FirstTriggerParam:{SpellId:384}}]}},{_enabled:true,data:{label:'取消',callBack(){no++;},callBackParams:[null]}}],btnClick:b=>b.data.callBack()});
 f.self.spellSelector.Show();await flush();assert.equal(yes,0);assert.equal(no,1);
});
test('卫戍 draws to self; discard stays manual even with autoConfirm enabled',async t=>{
 const f=arm(t,3084),target=selfTarget(f);f.context('请选择一名角色，令其摸1张牌');await flush();assert.equal(target.seat.Selected,true);assert.equal(f.ok,1);
 f.context('请选择一名角色，弃置其1张牌');await flush();assert.equal(f.ok,1);assert.equal(f.cancel,0);
});
test('合击 uses red Sha only; black Sha / duel / unknown cards never submit',async t=>{
 for(const cards of [[card({suit:3})],[card({skill:8})],[card({suit:1})]]){
  const f=arm(t,3586);f.self.cardContainer.cardUis=cards;f.context('请选择一张杀或决斗对目标使用');await flush();
  assert.equal(f.ok,cards[0].Card.FirstSkillId===1 && cards[0].Card.FlowerOnSeat===1?1:0);f.runtime.dispose();
 }
});
test('龙吟 requires own turn and own red Sha; discard prioritizes 闪桃酒无懈',async t=>{
 for(const id of [446,21003]) for(const [seat,suit,want] of [[0,1,1],[0,3,0],[1,1,0]]){
  const f=arm(t,id);f.ctx.game.getCardMeta=()=>({suit,type:0});
  f.proxy.event('MsgGameTurnNtf',{SeatID:seat});f.proxy.event('PubGsCUseCard',{SeatID:seat,SpellID:1,CardID:12});
  const cards=[card({skill:1}),card({skill:13}),card({skill:2})];f.self.cardContainer.cardUis=cards;
  f.context('请选择一张要弃置的牌');await flush();assert.equal(f.ok,want);assert.equal(cards[2].selected,want===1);f.runtime.dispose();
 }
});
test('覆载 selects equipped equipment and only virtual 无中生有',async t=>{
 const f=arm(t,3824);f.self.cardContainer.cardUis=[];
 const equipment=card({type:4,equipped:true}),wuzhong=card({skill:7,type:1}),jiedao=card({skill:12,type:1});
 f.self.cardContainer.equipCardUis=[equipment];f.self.cardContainer.virtualCardUis=[jiedao,wuzhong];
 f.context('请将一张装备牌当借刀或无中生有使用');await flush();assert.equal(equipment.selected,true);assert.equal(wuzhong.selected,true);assert.equal(jiedao.selected,false);assert.equal(f.ok,1);
});
test('破军 ordering covers armour, treasure, equipment equalization, hand, rest and HP cap',()=>{
 const armour=card({type:4}),treasure=card({type:7}),weapon=card({type:3}),horse=card({type:5}),hand=card();
 assert.deepEqual(pojunCards([hand],[weapon,armour,horse,treasure],4,1),[armour,treasure,weapon,hand]);
 assert.deepEqual(pojunCards([hand],[weapon,armour,horse,treasure],20,4),[armour,treasure,hand,weapon,horse]);
 assert.deepEqual(pojunCards([hand],[weapon,armour],1,0),[armour]);
 assert.equal(pojunCards([hand],[weapon],2,NaN),null);
});


test('strategy preferences preserve native illegality and random fallback only after preferred cards',()=>{
 const blocked=card({skill:2});blocked.CanBeSelected=false;
 const inactive=card({skill:3,available:false});inactive.CanBeSelected=true;
 const a=card({skill:1}),b=card({skill:8});
 assert.equal(longyinCard([blocked,inactive,a,b],()=>0.99),b);
 const spade1=card({suit:3}),spade2=card({suit:3,available:false}),club=card({suit:4});
 assert.equal(miuyanCard([spade1,spade2,club]),spade1);
});
test('locked default 应援 prompt without select context still cancels; ordinary conversion works after declines',async t=>{
 const f=arm(t,384);f.self.cardContainer.selectCardContext={message:'是否发动应援'};f.self.cardContainer.cardUis=[card()];f.self.cardContainer.cardUis[0].selected=true;
 f.runtime.tick();await flush();assert.equal(f.ok,0);assert.equal(f.cancel,1);
});
test('mixed 应援 and 烈弓 trigger list may activate only 烈弓',async t=>{
 const f=arm(t,384);const other=new Native();other.Skill={SkillId:71,Name:'烈弓'};f.self.skillItems.push(other);f.runtime.tick();f.runtime.toggle(71);
 let picked=[];Object.assign(f.self.spellSelector,{visible:true,btnList:[384,71].map(id=>({_enabled:true,data:{callBackParams:[{FirstTriggerParam:{SpellId:id}}]}})),btnClick:b=>picked.push(b.data.callBackParams[0].FirstTriggerParam.SpellId)});
 f.self.spellSelector.Show();await flush();assert.deepEqual(picked,[71]);
});


test('current native bar preserves 武娘 HP and 卫戍 discard boundaries over stale contexts',async t=>{
 for(const id of [3796,3084]){
  const f=arm(t,id);selfTarget(f);f.self.cardContainer.cardUis=[card({type:1})];f.self.cardContainer.cardUis[0].selected=true;
  f.self.buttonBar.txtOptMsg={_innerHTML:id===3796?'是否失去1点体力重置镇南':'请选择一名角色，弃置其1张牌'};
  f.context(id===3796?'请选择一张非基本牌当杀使用':'请选择一名角色，令其摸1张牌');await flush();
  assert.equal(f.ok,0);assert.equal(f.cancel,id===3796?1:0);f.runtime.dispose();
 }
});


test('怀远 selects self through seatClickHandler before choosing draw, without an onMouse method',async t=>{
 const f=arm(t,3081);let clicks=0,draws=0;
 const own={Activated:true,Seat:{Index:0,Selected:false},seatClickHandler(){clicks++;this.Seat.Selected=true;Object.assign(f.self.spellSelector,{visible:true,spell:{ID:3081},btnList:[{_enabled:true,data:{sendData:3,label:'【摸1张牌】'}}],btnClick(){draws++;}});f.self.spellSelector.Show();}};
 f.ctx.game.getScene().seatContainer.seatUIs=[own];
 f.context('请选择一名角色');await flush();await flush();
 assert.equal(own.Seat.Selected,true);assert.equal(clicks,1);assert.equal(draws,1);
 f.runtime.tick();await flush();assert.equal(clicks,1);assert.equal(draws,1);
});


test('龙吟 accepts native turn packet without SeatID and lowercase spellID for a red Sha',async t=>{
 const f=arm(t,21003);f.self.seat.InOwnRound=true;f.ctx.game.getCardMeta=()=>({suit:2,type:0,name:'杀',cardClass:'Sha'});
 f.proxy.event('MsgGameTurnNtf',{Protocol:{TurnCnt:1}});
 f.proxy.event('PubGsCUseCard',{Protocol:{SeatID:0,CardID:99,spellID:1,useType:0}});
 f.context('是否发动龙吟');await flush();assert.equal(f.ok,1);
 f.self.cardContainer.cardUis=[card({skill:2})];f.context('请选择一张要弃置的牌');await flush();assert.equal(f.ok,2);
});
test('龙吟 uses phase seat and native zero spellID card definition, preserving black/offturn rejection',async t=>{
 for(const [suit,seat,own,want] of [[2,0,true,1],[3,0,true,0],[2,1,false,0]]){
  const f=arm(t,446);f.self.seat.InOwnRound=own;f.ctx.game.getCardMeta=()=>({suit,name:'杀',cardClass:'Sha'});
  f.proxy.event('MsgGameTurnNtf',{TurnCnt:1});f.proxy.event('GsCGamephaseNtf',{SeatID:seat,Round:4});
  f.proxy.event('PubGsCUseCard',{SeatID:seat,CardID:99,spellID:0});
  f.context('是否发动龙吟');await flush();assert.equal(f.ok,want);f.runtime.dispose();
 }
});


test('龙吟 accepts arbitrary red-card conversions through use-card and use-spell plus native trigger proof',async t=>{
 for(const mode of ['card','spell']) for(const conversion of [33,878,3796,99999]){
  const f=arm(t,21003);f.self.seat.InOwnRound=true;f.ctx.game.getCardMeta=()=>({suit:2,name:'闪',type:0});
  if(mode==='card') f.proxy.event('PubGsCUseCard',{SeatID:0,CardID:99,spellID:conversion});
  else f.proxy.event('PubGsCUseSpell',{SeatID:0,SpellID:conversion,CardIDs:[99],Spell:{IsThis:n=>n===1}});
  f.proxy.event('GsCTriggerSpellNew',{SrcSpellID:conversion,SrcSpellCasterSeat:0,FirstTriggerParam:{SpellId:21003,SeatId:0}});
  f.context('是否发动龙吟');await flush();assert.equal(f.ok,1,mode+' '+conversion);f.runtime.dispose();
 }
});
test('conversion material colour and final Sha identity are both required for 龙吟',async t=>{
 for(const [suits,trigger,expected] of [[[1,2],446,1],[[1,3],446,0],[[3,4],446,0],[[1,2],13,0]]){
  const f=arm(t,446);f.self.seat.InOwnRound=true;f.ctx.game.getCardMeta=n=>({suit:suits[n-1],name:'闪'});
  f.proxy.event('PubGsCUseSpell',{SeatID:0,SpellID:99999,CardIDs:[1,2],Spell:{IsThis:n=>n===1}});
  f.proxy.event('GsCTriggerSpellNew',{SrcSpellID:1,SrcSpellCasterSeat:0,TriggerSpellData:[{SpellId:trigger,SeatId:0}]});
  f.context('是否发动龙吟');await flush();assert.equal(f.ok,expected);f.runtime.dispose();
 }
});

for (const id of [102,891]) for (const officialPrompt of [false,true]) test(`乱击 ${id} removal targets (official=${officialPrompt}) confirm once`, async t => {
  const f=fixture(t,{skillLock:true});
  f.item.Skill={SkillId:id,Name:'乱击'};
  f.runtime.tick();f.runtime.toggle(id);
  const scene=f.ctx.game.getScene();
  scene.seatContainer.selectContext={Skill:{SkillId:officialPrompt ? 8 : id},SelectCountMin:0};
  scene.seatContainer.seatUIs=[{seat:{Selected:false}}];
  f.self.cardContainer.selectCardContext={message:officialPrompt ? '请选择一名角色，令其不成为<font color="#ffff00">万箭齐发</font>的目标' : '请选择要取消的目标',SelectCountMax:2};
  f.runtime.tick();await flush();assert.equal(f.calls,0,'zero targets stays manual');
  scene.seatContainer.seatUIs[0].seat.Selected=true;
  f.self.buttonBar.btns[0]._enabled=false;
  f.runtime.tick();await flush();assert.equal(f.calls,0,'disabled confirmation stays manual');
  f.self.buttonBar.btns[0]._enabled=true;
  f.self.buttonBar.Update();await flush();assert.equal(f.calls,1);
  f.runtime.tick();await flush();assert.equal(f.calls,1,'no duplicate submission');
  f.runtime.toggle(id);f.self.buttonBar.Show();await flush();assert.equal(f.calls,1,'unlocked skill stays manual');
});

test('界乱击 uses current activity room without global GameContext or target context', async t => {
  const f=fixture(t,{skillLock:true}), scene=f.ctx.game.getScene();
  f.ctx.game.getClass=()=>null;
  f.item.Skill={SkillId:891,Name:'乱击'};
  Object.assign(f.self.seat,{Figure:1,IsSameFigure:(a,b)=>a===b});
  scene.seatContainer.seatUIs=[f.self,{seat:{Index:1,Figure:3,IsDead:false}}];
  f.self.buttonBar.txtOptMsg={_innerHTML:'请选择一名角色，令其不成为万箭齐发的目标'};
  f.runtime.tick(); f.runtime.toggle(891);
  f.proxy.event('ClientSitdownRep',{Protocol:{Result:1,RealModel:1}});
  await flush(); assert.equal(f.calls,0);
  f.proxy.event('CsClientReconnectinfoNtf',{Protocol:{TypeID:106}});
  f.self.buttonBar.Show(); await flush(); assert.deepEqual(f.buttonClicks,['btnCancel']);
  f.proxy.event('ClientSitdownRep',{Protocol:{Result:1,RealModel:1}});
  f.self.buttonBar.Show(); await flush(); assert.equal(f.calls,1);
});

for (const mode of ['IsPveRoguelike','IsActivityGame','IsPaiwei']) test(`界乱击 skips only with confirmed enemies in ${mode}`, async t => {
  const f=fixture(t,{skillLock:true}), scene=f.ctx.game.getScene();
  f.item.Skill={SkillId:891,Name:'乱击'};
  const ally={Index:1,Figure:2,IsDead:false}, enemy={Index:2,Figure:3,IsDead:false};
  f.self.seat.Figure=1;
  Object.assign(f.gc,{SelfFigure:1,Seats:[f.self.seat,ally,enemy],IsFriend:i=>i===1});
  scene.seatContainer.seatUIs=[f.self,{seat:ally},{seat:enemy}];
  scene.seatContainer.selectContext={Skill:{SkillId:mode==='IsActivityGame'?891:8},SelectCountMin:1};
  f.self.cardContainer.selectCardContext={message:mode==='IsActivityGame'?'请选择要取消的目标':'请选择一名角色，令其不成为万箭齐发的目标'};
  f.runtime.tick(); f.runtime.toggle(891);
  const tick=async()=>{f.runtime.tick();await flush();};
  f.gc[mode]=true;
  await tick(); assert.equal(f.calls,0,'living teammate');
  ally.IsDead=true; f.gc.IsFigureMode=true;
  await tick(); assert.equal(f.calls,0,'hidden identities');
  f.gc.IsFigureMode=false; enemy.Figure=0;
  await tick(); assert.equal(f.calls,0,'unknown figure');
  enemy.Figure=3; f.self.buttonBar.btns[1]._enabled=false;
  await tick(); assert.equal(f.calls,0,'disabled cancel');
  f.self.buttonBar.btns[1]._enabled=true;
  await tick(); await tick(); assert.deepEqual(f.buttonClicks,['btnCancel']);
  enemy.Selected=true; f.self.buttonBar.Show(); await tick();
  assert.deepEqual(f.buttonClicks,['btnCancel','btnOK']);
});

for (const id of [97,3260,101,3269,102,891,3750,3753]) test(`conversion ${id} prefers legal Wuxie`, async t=>{
 const f=fixture(t,{skillLock:true});f.item.Skill={SkillId:id,Name:'转换'};f.runtime.tick();f.runtime.toggle(id);
 const card=(spell,suit,activated=true)=>({activated,Card:{FirstSkillId:spell,FlowerOnSeat:suit},setSelected(v){this.selected=v;}});
 const cards=[card(1,1),card(1,1),card(13,3,false),card(2,3),card(13,3)];
 f.self.cardContainer.cardUis=cards;
 f.self.cardContainer.selectCardContext={Skill:{SkillId:id},message:'请选择一张黑色牌，当过河拆桥使用'};
 f.runtime.tick();await flush();assert.equal(cards[4].selected,true);assert.equal(cards[2].selected,undefined);
 assert.equal(cards.filter(c=>c.selected).length,[102,891].includes(id)?2:1);
});

test('right hold remembers, left press cancels saved choice; short hold and mouseout do not save',async t=>{
 const f=fixture(t,{skillLock:true});f.gc.IsRoguelike1v1=true;
 f.item.event('rightmousedown');f.item.event('rightmouseup');await new Promise(r=>setTimeout(r,530));
 assert.equal(f.runtime.getSkills()[0].locked,false);
 f.item.event('rightmousedown');await new Promise(r=>setTimeout(r,530));f.item.event('rightmouseup');
 assert.equal(f.runtime.getSkills()[0].remembered,true);assert.deepEqual(f.saved.rememberedSkillIds,[62]);
 f.item.event('mousedown');f.item.event('mouseup');f.item.event('click');
 assert.equal(f.runtime.getSkills()[0].locked,false);assert.deepEqual(f.saved.rememberedSkillIds,[]);assert.equal(f.skillCalls,0);
});

for (const shanhe of [true,false]) test(`mobile staged hold (shanhe=${shanhe}) enables then remembers`,async t=>{
 const f=fixture(t,{skillLock:true});f.gc.IsRoguelike1v1=shanhe;
 const messages=[];f.ctx.notify=m=>messages.push(m);
 f.item.event('mousedown',{nativeEvent:{touches:[{}]}});
 await new Promise(r=>setTimeout(r,shanhe?550:2050));
 assert.equal(f.runtime.getSkills()[0].locked,true);assert.equal(f.runtime.getSkills()[0].remembered,false);
 assert.match(messages[0],/继续按住可记住/);
 await new Promise(r=>setTimeout(r,shanhe?2500:3000));
 assert.equal(f.runtime.getSkills()[0].remembered,true);f.item.event('mouseup');f.item.event('click');assert.equal(f.skillCalls,0);
});

test('only explicitly remembered skills restore after reload; obsolete global memory is ignored',t=>{
 const f=fixture(t,{skillLock:true,remember:true});
 f.saved.lockedSkillIds=[62];f.runtime.dispose();
 let runtime=createRuntime(f.ctx,()=>f.settings);assert.equal(runtime.getSkills()[0].locked,false);
 runtime.toggle(62,true);runtime.dispose();
 runtime=createRuntime(f.ctx,()=>f.settings);assert.equal(runtime.getSkills()[0].remembered,true);
 runtime.toggle(62);runtime.dispose();
 runtime=createRuntime(f.ctx,()=>f.settings);assert.equal(runtime.getSkills()[0].locked,false);runtime.dispose();
});

for (const id of [484,3876]) test(`强识 ${id} keeps reveal manual and confirms only draw after enabling`, async t => {
  const f=fixture(t,{skillLock:true,autoConfirm:true});
  f.item.Skill={SkillId:id,Name:'强识'}; f.item.activated=true; f.runtime.tick();
  f.self.cardContainer.selectCardContext={Skill:{SkillId:id},message:'是否发动强识，摸一张牌'};
  await flush(); assert.equal(f.calls,0); assert.equal(f.skillCalls,0);
  f.runtime.toggle(id);
  f.self.cardContainer.selectCardContext.message='请选择一名角色，对其发动强识';
  f.self.cardContainer.cardUis=[{selected:true,activated:true,setSelected(){throw new Error('must not select hand');}}];
  f.self.buttonBar.Show(); await flush(); assert.equal(f.calls,0); assert.equal(f.skillCalls,0);
  f.self.cardContainer.selectCardContext.message='请选择一张要展示的手牌';
  f.self.buttonBar.Show(); await flush(); assert.equal(f.calls,0);
  f.self.cardContainer.selectCardContext.message='是否发动<font>强识</font>，摸一张牌';
  f.self.buttonBar.Show(); await flush(); assert.equal(f.calls,1);
  f.runtime.tick(); await flush(); assert.equal(f.calls,1);
  f.self.buttonBar.Show(); await flush(); assert.equal(f.calls,2);
  let choices=[];
  Object.assign(f.self.spellSelector,{visible:true,spell:{SkillId:id},txtOptMsg:{_innerHTML:'是否摸一张牌'},btnList:[{_enabled:true,data:{sendData:0}},{_enabled:true,data:{sendData:1}}],btnClick(b){choices.push(b.data.sendData);}});
  f.self.spellSelector.Show(); await flush(); assert.deepEqual(choices,[1]);
  f.runtime.tick(); await flush(); assert.deepEqual(choices,[1]);
  f.self.spellSelector.txtOptMsg._innerHTML='请选择展示的手牌';
  f.self.spellSelector.Show(); await flush(); assert.deepEqual(choices,[1]);
  f.runtime.toggle(id); f.self.spellSelector.txtOptMsg._innerHTML='是否摸一张牌';
  f.self.spellSelector.Show(); await flush(); assert.deepEqual(choices,[1]);
});

 test('武娘 hidden hand window submits once and ignores unavailable cards',async t=>{
 const f=arm(t,3796);let sent=[],closed=0;
 const win={name:'SelectCardWindow',visible:true,Skill:{SkillId:3796,SelectCardCountWhenResponse:1,SelectCardComplete:ids=>sent.push(ids)},handCardUis:[{CanBeSelected:false,Card:{CardId:8}},{CanBeSelected:true,Card:{CardId:9}}],Close(){closed++;this.visible=false;},enterWindow(){this.visible=true;}};
 f.ctx.game.getScene()._children=[win];f.runtime.tick();await flush();assert.deepEqual(sent,[[9]]);assert.equal(closed,1);
 f.runtime.tick();await flush();assert.equal(sent.length,1);
 win.enterWindow();f.runtime.tick();await flush();assert.equal(sent.length,2);
 });
test('武娘 uses the current native bar prompt ahead of a stale card context',async t=>{
  const f=arm(t,3796), bar=f.self.buttonBar;
  f.self.getButtonBar=()=>bar;
  delete f.self.buttonBar;
  f.self.cardContainer.selectCardContext={message:'请选择一名角色，弃置其1张牌'};
  bar.txtOptMsg={_innerHTML:'是否失去1点体力重置镇南'};
  f.runtime.tick();bar.Show();await flush();
  assert.equal(f.cancel,1);
  assert.equal(f.ok,0);
});
test('武娘 takes armour before other equipment, then hands; unavailable cards are excluded',async t=>{
 const f=arm(t,3796), sent=[];
 const ui=(id,type,extra={})=>({CanBeSelected:true,Card:{CardId:id,FirstSkill:{Type:type}},...extra});
 const hand=ui(1,0), weapon=ui(2,3), armour=ui(3,4);
 const win={name:'SelectCardWindow',visible:false,Skill:{ID:3796,SelectCardCountWhenResponse:1,SelectCardComplete:ids=>sent.push(ids)},handCardUis:[hand],equipCardUis:[],Close(){this.visible=false;},enterWindow(){this.visible=true;}};
 f.ctx.game.getScene()._children=[win];f.runtime.tick();
 for(const [equipment,want] of [ [[weapon,armour],3], [[weapon],2], [[],1], [[{...armour,CanBeSelected:false},weapon],2], [[{...armour,destroyed:true},{...weapon,visible:false}],1] ]){
  win.equipCardUis=equipment;win.enterWindow();f.runtime.tick();await flush();assert.deepEqual(sent.at(-1),[want]);
  const count=sent.length;f.runtime.tick();await flush();assert.equal(sent.length,count);
 }
 hand.CanBeSelected=false;win.equipCardUis=[];win.enterWindow();f.runtime.tick();await flush();assert.equal(sent.length,5);
});

test('化木按良缘桃酒和无色用牌刷新原生标记，忽略打出和他人用牌', t => {
  const { self, runtime, proxy, gc } = fixture(t);
  class State {
    get CardWordsOpened() { return this.Opened; }
    CardStateCardWords(card) { return this.Opened && card.color !== this.Targets[0] ? '化木' : ''; }
  }
  const state = Object.assign(new State(), { Opened:false, Targets:[2] });
  self.seat.HasSkill = id => id === 3114;
  self.seat.GetSeatState = id => { assert.equal(id,515); return state; };
  let labels;
  self.cardContainer.skillOrStateDataChange = () => {
    labels = [1,2,0].map(color => state.CardWordsOpened ? state.CardStateCardWords({color}) : '');
  };
  const use = data => proxy.event('MsgNtfUseCardType', { Protocol: { castSeatId:0, useType:1, ...data } });
  proxy.event('PubGsCUseSpell', { SeatID:0, SpellID:3116, Params:[3,0], CardIDs:[] });
  assert.deepEqual(labels,['','化木','化木']);
  use({ fromSpellId:3116, spellId:82, color:0 });
  assert.deepEqual(labels,['化木','','化木']);
  use({ type:1, color:0, cardIds:[] });
  assert.deepEqual(labels,['化木','化木','化木']);
  gc.CanOperationInGame = () => false;
  runtime.tick();
  gc.CanOperationInGame = () => true;
  use({ color:2, castSeatId:1 });
  use({ color:1, useType:2 });
  proxy.event('PubGsCUseCard',{SeatID:0,useType:2});
  assert.deepEqual(labels,['化木','化木','化木']);
  use({ type:2, color:1, cardIds:[2,4] });
  assert.deepEqual(labels,['','化木','化木']);
  use({ type:2, color:0, cardIds:[2,3] });
  assert.deepEqual(labels,['化木','化木','化木']);
  assert.deepEqual(state.Targets,[2]);
  assert.equal(state.Opened,false);
  for (const reset of [() => use({}), () => proxy.event('PubGsCUseCard',{SeatID:0,useType:1}),
    () => proxy.event('MsgGameTurnNtf',{SeatID:1}), () => proxy.event('GsCGamephaseNtf',{Round:0}),
    () => proxy.event('MsgReconnectGame',{}), () => runtime.dispose()]) {
    use({color:0});
    assert.equal(labels[0],'化木');
    reset();
    assert.deepEqual(labels,['','','']);
    assert.equal(state.CardStateCardWords,State.prototype.CardStateCardWords);
    assert.equal(Object.hasOwn(state,'CardWordsOpened'),false);
  }
});
