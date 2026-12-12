import test from 'node:test';
import assert from 'node:assert/strict';
import { matchesReportReplay, rankedReportRelation, readReportReplay, reportReasons } from '../src/shared/report-replay.js';
import { reportFixture, reportFixturePlayers, reportFrame } from './fixtures/report-replay.js';

const [reporter, target, landlord] = reportFixturePlayers();
const report = { mode: 35, rawMode: 148, rawGroup: 3, gameId: null, reporter, target, reasons: ['烧条'] };
const read = options => readReportReplay(reportFixture(options));

test('ranked sides rotate with the starting seat and a premade pair has no reasons in either direction', async () => {
  for (let firstSeat = 0; firstSeat < 4; firstSeat++) {
    const order = [0, 1, 2, 3].map(i => (firstSeat + i) % 4);
    const replay = await read({ rawMode: 132, firstSeat, compressed: true, duoSeats: [order[3]] });
    assert.deepEqual(replay.rank, { firstSeat, duoSeats: [order[3]] });
    for (const [a, b] of [[0, 3], [3, 0], [1, 2], [2, 1], [0, 1], [2, 3]]) {
      const relation = rankedReportRelation(replay.rank, order[a], order[b]);
      const expected = a + b !== 3 ? 'opponent' : a === 0 || b === 0 ? 'duo' : 'teammate';
      assert.equal(relation, expected);
      assert.deepEqual(reportReasons(26, null, null, relation), expected === 'duo' ? [] : expected === 'opponent'
        ? ['烧条', '素质差', '挂机', '菜比'] : ['烧条', '武将框黑一片', '故意坑队友', '素质差', '挂机', '菜比']);
      const candidate = { mode: 26, rawMode: 132, rawGroup: 3, gameId: null, reasons: ['菜比'],
        reporter: replay.players[order[a]], target: replay.players[order[b]] };
      for (const rankRelation of ['opponent', 'teammate', 'duo']) {
        assert.equal(matchesReportReplay({ ...candidate, rankRelation }, replay), rankRelation === expected && expected !== 'duo');
      }
    }
  }
});

test('ranked replays require a consistent opening seat and support legacy binary openings', async () => {
  for (const firstSeat of [null, 4]) assert.equal(await read({ rawMode: 132, firstSeat }), null);
  for (const kind of [108031, 21272]) {
    const start = n => reportFrame(0, kind, kind === 21272 ? [n] : [8, n]);
    const selection = reportFrame(50, 21227, [1, 0, 1, 0, 1, 0]);
    const parsed = await read({ rawMode: 132, events: [start(0), selection] });
    assert.deepEqual(parsed.rank, { firstSeat: 0, duoSeats: [] });
    assert.equal(await read({ rawMode: 132, events: [start(0), start(1), selection] }), null);
  }
  assert.equal(rankedReportRelation({ firstSeat: 1 }, 0, 1), null);
  assert.deepEqual(reportReasons(26), []);
});

test('all seats must have unique identities and complete ranks, even outside the reported pair', async () => {
  const parsed = await read();
  assert.equal(matchesReportReplay(report, parsed), true);
  for (const change of [{ userCode: null }, { userCode: '0000000000' }, { userCode: '4000000001' },
    { officerLevel: null }, { officerLevel: 0 }, { officerLevel: 39 }, { figure: null }, { figure: 3 }]) {
    const players = [reporter, target, { ...landlord, ...change }];
    assert.equal(await read({ players }), null);
    assert.equal(matchesReportReplay(report, { ...parsed, players }), false);
  }
  for (const players of [[reporter, target], [reporter, target, null], [reporter, target, target]]) {
    assert.equal(matchesReportReplay(report, { ...parsed, players }), false);
  }
  const ranked = reportFixturePlayers(132);
  ranked[3].officerLevel = null;
  assert.equal(await read({ rawMode: 132, players: ranked }), null);
});

test('optional replay init IDs must agree with the header and the mandatory settlement at full uint64 precision', async () => {
  const gameId = '18446744073709551615', other = '18446744073709551614';
  for (const compressed of [false, true]) {
    const options = { gameId, headerGameId: null, compressed, zip: !compressed };
    assert.equal((await read({ ...options, initGameIds: [gameId, gameId] })).gameId, gameId);
    assert.equal(await read({ ...options, initGameIds: [other] }), null);
    assert.equal(await read({ ...options, initGameIds: [gameId, other] }), null);
    assert.equal(await read({ ...options, headerGameId: other, initGameIds: [gameId] }), null);
    assert.equal(await read({ ...options, initGameIds: [gameId], settlement: false }), null);
    assert.equal(await read({ ...options, extraBytes: reportFrame(60000, 107012, [8, 42]) }), null);
  }
});

test('only an actual deal or seat selection before settlement counts as play, including classic binary frames', async () => {
  const validSelection = [26, 4, 8, 0, 16, 1];
  for (const frame of [reportFrame(50, 108015, validSelection, true), reportFrame(50, 108015, [8, 1, ...validSelection]),
    reportFrame(50, 108001, [8, 1, 42, 2, 8, 1]), reportFrame(50, 21227, [1, 0, 1, 0, 1, 0])]) {
    assert.equal(matchesReportReplay(report, await read({ events: [frame] })), true);
  }
  for (const events of [[], [reportFrame(50, 108031, [8, 1])], [reportFrame(50, 108015, [8, 2, ...validSelection])],
    [reportFrame(50, 108015, [26, 4, 8, 4, 16, 1])],
    [reportFrame(50, 108015, [26, 4, 8, 1, 16, 0])], [reportFrame(50, 108001, [8, 1])],
    [reportFrame(50, 21227, [1, 0, 0, 1, 0])], [reportFrame(50, 21227, [1, 0, 7, 1, 0, 0])]]) {
    assert.equal(await read({ events, initGameIds: ['18446744073709551615'],
      extraBytes: reportFrame(61000, 108015, validSelection) }), null);
  }
});
