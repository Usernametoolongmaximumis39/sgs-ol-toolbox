import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGameAdapter } from '../src/core/game.js';
import { ResourceScope } from '../src/core/resources.js';
import { SessionJournal } from '../src/core/session.js';
import { projectMessage } from '../src/core/protocol.js';

function setup(t) {
  const journal = new SessionJournal(), scope = new ResourceScope();
  t.after(() => scope.dispose());
  const seat = { Index: 0, InDealRound: true, ShaNoLimit: true, shaInfo: { NoLimit: true },
    GetSeatState: () => ({ Targets: [0, 1, 0, 0, 9999] }), GetStateValue: () => 8 };
  const self = { seat, zhanFaItems: [{ PlotID: 2209 }] };
  const scene = { SceneName: 'RogueLikeGameScene', SelfSeatUi: self };
  const config = JSON.parse(readFileSync(new URL('./fixtures/physical-slash-config.json', import.meta.url), 'utf8'));
  const win = { __SGS_TOOLBOX_DEMO__: { scene }, CtrUtil: { AllDatas: { 'sys_playcard.sgs': config } } };
  const game = createGameAdapter(win, scope, null, { journal, watchScene: false });
  const send = (type, data = {}) => journal.push(type, projectMessage(type, data));
  const phase = (Round, SeatID = 0) => send('GsCGamephaseNtf', { SeatID, Round });
  const slash = () => send('MsgNtfUseCardType', { CastSeatID: 0, SpellID: 1, useType: 1 });
  return { seat, self, journal, send, phase, slash, left: game.getRemainingSlash };
}

test('稳定进攻 counts six actual uses despite unlimited, bonus and unchanged ordinary counters', t => {
  const { seat, self, send, phase, slash, left } = setup(t);
  phase(0);
  assert.equal(left(), 6);
  phase(4);
  send('PubGsCUseCard', { Protocol: { seatId: 0, spellID: 0, cardId: 6, UseType: 1 } });
  assert.equal(left(), 5);
  send('PubGsCUseCard', { SeatID: 1, SpellID: 1, useType: 1 });
  send('PubGsCUseCard', { SeatID: 0, SpellID: 1, useType: 2 });
  send('PubGsCUseCard', { SeatID: 0, SpellID: 8, CardID: 6, useType: 1 });
  send('MsgNtfUseCardType', { CastSeatID: 0, SpellID: 1, useType: 1, isSend: true });
  send('PubGsCUseSpell', { SeatID: 0, SpellID: 1, DestSeatIDs: [1, 2] });
  assert.equal(left(), 5);
  send('MsgNtfUseCardType', { castSeatId: 0, spellId: 11111, useType: 1 });
  assert.equal(left(), 4);
  seat.shaInfo.NoLimit = seat.ShaNoLimit = false;
  seat.GetSeatState = () => ({ Targets: [1, 1] });
  phase(5); phase(4);
  assert.equal(left(), 4);
  send('PubGsCUseCard', { SeatID: 0, SpellID: 11112, CardIDs: [6, 112], useType: 1 });
  assert.equal(left(), 3);
  send('PubGsCUseCard', { SeatID: 0, CardIDs: [1279], useType: 1 });
  assert.equal(left(), 2);
  send('MsgNtfUseCardType', { CastSeatID: 0, SpellID: 11114, useType: 1 });
  assert.equal(left(), 1);
  slash(); assert.equal(left(), 0);
  slash(); assert.equal(left(), 0);
  self.zhanFaItems = [];
  assert.equal(left(), 8, 'normal bonus restored without tactic');
});

test('稳定进攻 follows the seat, including late icons, extra turns and native prohibitions', t => {
  const { seat, self, send, phase, slash, left } = setup(t);
  self.zhanFaItems[0].destroyed = true;
  send('MsgGameTurnNtf', { SeatID: 0, TurnCnt: 1 });
  phase(0); slash(); phase(0);
  assert.equal(left(), Infinity);
  seat.GetAllZhanfaIds = () => [2209];
  assert.equal(left(), 5);
  seat.GetAllZhanfaIds = () => [];
  seat.HasSkill = id => id === 13197;
  assert.equal(left(), 5);
  seat.shaInfo.Disabled = true; assert.equal(left(), 0);
  seat.shaInfo.Disabled = false;
  phase(4); phase(0); assert.equal(left(), 6);
  slash(); assert.equal(left(), 5);
  phase(0, 1); slash(); assert.equal(left(), 6);
  phase(0); assert.equal(left(), 6);
  seat.IsDead = true; assert.equal(left(), null);
});

test('稳定进攻 never invents a fresh quota after a gap, resume, logout or exit', t => {
  const { journal, send, phase, slash, left } = setup(t);
  assert.equal(left(), null);
  send('MsgGamePlayCardNtf', { CardList: [6] });
  assert.equal(left(), 6);
  for (const type of ['toolbox:gap', 'MsgReconnectGame', 'MsgReconnectGameHand', 'ClientLoginRep',
    'MsgGameOver', 'ClientLeavetableRep', 'MsgGamePlayCardNtf']) {
    phase(0); phase(4); slash(); assert.equal(left(), 5);
    journal.push(type, { CardList: [6], IsResume: true });
    phase(4); slash(); assert.equal(left(), null);
  }
  phase(0); assert.equal(left(), 6);
});
