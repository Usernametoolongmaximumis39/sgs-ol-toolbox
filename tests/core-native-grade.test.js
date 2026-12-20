import assert from 'node:assert/strict';
import test from 'node:test';
import { projectMessage } from '../src/core/protocol.js';
import { createCardDiagnostics } from '../src/core/diagnostics.js';
import { readNativeGradeDisplay } from '../src/core/grade-diagnostics.js';
import { installMessageBridge, SessionJournal } from '../src/core/session.js';
import { createNativeGradeRecovery } from '../src/shared/native-grade.js';
import { installNativeGradeRecovery } from '../src/core/grade-recovery.js';
import { ResourceScope } from '../src/core/resources.js';

for (const star of [3, 4]) {
  test(`active legacy skins allow the pending rank ${star + 1} query and the original playback callback`, t => {
    const self = { ClientId: 71 }, scene = {}, requests = [], plays = [];
    const seat = { IsSelf: true, IsLegalOperable: true, grade: -2, General: { Gradation: 0 }, GeneralId: 51,
      set Grade(value) { this.grade = value; },
      ReqGeneralGradation() {
        if (this.grade > -2) return;
        this.grade = -1;
        if (this.PlayerInfo) requests.push(this.GeneralId);
      },
    };
    const ui = { seat }, game = { getSelf: () => self, isInGame: () => true, getScene: () => scene, getSelfSeatUI: () => ui };
    const manager = { slots: new Map([['skins', { scope: {}, module: { manifest: { version: '0.4.133' } } }]]) };
    let poll;
    installNativeGradeRecovery(game, () => ({ id: '71' }), manager, { watch(fn) { poll = fn; } }, { add() {} });
    seat.ReqGeneralGradation();
    poll();
    seat.PlayerInfo = self;
    seat.ReqGeneralGradation();
    assert.deepEqual(requests, [], 'native retry stopped at its pending marker');
    poll();
    assert.deepEqual(requests, [51]);
    assert.equal(seat.General.Gradation, 0);
    game.recoverNativeGrade(scene, ui); // a newer skins package may also poll
    assert.deepEqual(requests, [51]);
    const reply = Object.freeze({ Protocol: Object.freeze({ SeatIndex: 0, Star: star }) });
    const proxy = { event(type, packet) {
      assert.equal(this, proxy);
      assert.equal(type, 'ClientRoleGeneralStarRep');
      assert.equal(packet, reply);
      seat.Grade = seat.General.Gradation = packet.Protocol.Star;
      plays.push(seat.General.Gradation);
      return true;
    } };
    const scope = new ResourceScope();
    t.after(() => scope.dispose());
    installMessageBridge({ console: { log() {} } }, new SessionJournal(), scope, undefined,
      { getTargets: () => [{ name: 'ServerProxy', target: proxy }] });
    assert.equal(proxy.event('ClientRoleGeneralStarRep', reply), true);
    poll();
    assert.deepEqual(plays, [star]);
    assert.equal(seat.grade, star);
    assert.equal(seat.General.Gradation, star);
    assert.deepEqual(requests, [51]);
  });
}


test('a stalled rank query recovers once a Shanhe battle and the connection are ready, independently of artwork', () => {
  const self = { ClientId: 71 }, proxy = { IsOffline: false }, requests = [];
  const seat = { IsSelf: true, IsLegalOperable: true, General: { CardId: 51, Gradation: 0 }, GeneralId: 51, grade: -2,
    set Grade(value) { this.grade = value; },
    ReqGeneralGradation() {
      if (this.grade > -2) return;
      this.grade = -1;
      if (this.PlayerInfo && !proxy.IsOffline) requests.push(this.GeneralId);
    },
  };
  const ui = { seat, seatAvatar: { generalCard: null } };
  const scene = { SceneName: 'RogueLikeGameScene', SelfSeatUi: ui, waitFightId: true, gameManager: { GameStartPlay: false } };
  let time = 0;
  const check = createNativeGradeRecovery({ game: { getSelf: () => self, getServerProxy: () => proxy } }, () => time);
  seat.ReqGeneralGradation();
  check(scene, ui);
  seat.PlayerInfo = self;
  time += 10000;
  check(scene, ui);
  assert.deepEqual(requests, [], 'a previous seat can still be visible before this battle starts');
  scene.gameManager.GameStartPlay = true;
  proxy.IsOffline = true;
  check(scene, ui);
  time += 10000;
  check(scene, ui);
  assert.equal(seat.grade, -1);
  assert.deepEqual(requests, []);
  proxy.IsOffline = false;
  check(scene, ui);
  time += 5000;
  check(scene, ui);
  assert.deepEqual(requests, [51], 'unfinished wallpaper and portrait cannot hold a live rank query');
  assert.equal(seat.General.Gradation, 0, 'only the native reply may assign a rank');
  time += 10000;
  check(scene, ui);
  assert.deepEqual(requests, [51], 'at most one retry before a reply');
});

test('seat grade projection reads only decoded scalars, including a real first rank at seat zero', () => {
  let reads = 0;
  const reply = { SeatIndex: 0, Star: 0, get Data() { reads++; }, get ProtoObj() { reads++; } };
  assert.deepEqual(projectMessage('ClientRoleGeneralStarRep', { Protocol: reply }), { SeatIndex: 0, Star: 0 });
  assert.deepEqual(projectMessage('ClientRoleGeneralStarRep', { Star: '4', SeatIndex: 255 }), {});
  assert.deepEqual(projectMessage('ClientRoleGeneralStarRep', { Protocol: reply, isSend: true }), { SeatIndex: 0, Star: 0, isSend: true });
  assert.equal(reads, 0);
});

test('the export keeps the latest reply for the current seat past event eviction, and forgets it on a new game or leave', () => {
  const journal = new SessionJournal();
  const diagnostics = createCardDiagnostics({ journal, maxEvents: 1 });
  const latest = () => diagnostics.snapshot({ seatGrade: { seatIndex: 2 } }).seatGrade.observedReply;
  journal.push('MsgGamePlayCardNtf', { CardList: [1] });
  journal.push('ClientRoleGeneralStarRep', { SeatIndex: 2, Star: 4 });
  journal.push('ClientRoleGeneralStarRep', { SeatIndex: 1, Star: 3 });
  journal.push('MsgGameTurnNtf', { SeatID: 1 });
  assert.deepEqual(latest(), { star: 4, seq: 2 });
  journal.push('MsgGamePlayCardNtf', { CardList: [2] }); assert.equal(latest(), null);
  journal.push('ClientRoleGeneralStarRep', { SeatIndex: 2, Star: 0 }); assert.equal(latest().star, 0);
  journal.push('ClientLeavetableRep', {}); assert.equal(latest(), null);
});

test('the live display report distinguishes a known five-star seat showing the ordinary frame, and exports no resource URL', () => {
  const secret = 'secret', scene = { ModeID: 24 }, seat = { IsSelf: true, Index: 0, grade: 4, Gradation: 4,
    General: { CardId: 91, RealGradation: 4 }, PlayerInfo: { nickname: secret }, ReqGeneralGradation() { assert.fail('must stay read-only'); } };
  const cover = { texture: { url: 'https://example.test/seat/self_general_frame.png?x=' + secret }, visible: true, alpha: 1 };
  const ui = { seat, otherTopManager: { selfCover: cover }, bg: { texture: { url: secret } } };
  const game = { getScene: () => scene, getClass: () => null, isReplay: () => false, getSelfSeatUI: () => ui, isInGame: () => true };
  const data = readNativeGradeDisplay(game);
  assert.equal(data.effectiveGrade, 4); assert.equal(data.queryGrade, 4); assert.equal(data.mode, 24);
  assert.equal(data.frame, 'self_general_frame'); assert.equal(data.handBackground, 'unknown'); assert.equal(data.generalBackground, null);
  assert.doesNotMatch(JSON.stringify(data), /secret|https:|nickname/);
  seat.IsSelf = false; assert.equal(readNativeGradeDisplay(game), undefined);
  seat.IsSelf = true; game.isReplay = () => true; assert.equal(readNativeGradeDisplay(game), undefined);
});
