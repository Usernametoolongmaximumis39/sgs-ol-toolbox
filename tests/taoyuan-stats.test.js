import test from 'node:test';
import assert from 'node:assert/strict';
import { readActivityStats } from '../src/plugins/taoyuan/stats.js';
import { createPluginNative } from '../src/core/plugin-native.js';

function mock() {
  const self = { ClientId: 12345, NickName: '玩家', bean: 123456 };
  const proxy = { _events: {} };
  const scene = { proxy };
  const layer = { _children: [] };
  const game = { getSelf: () => self, getScene: () => scene, getServerProxy: () => proxy, isReplay: () => false };
  const ctx = { window: { Laya: { stage: { _children: [{ ...layer, layerOrder: 4 }] } } }, game };
  ctx.native = createPluginNative(ctx);
  return { self, game, layer, scene, events: proxy._events, get: kind => readActivityStats(ctx, kind) };
}

test('只读取当前账号和原生军典展示等级，缺数据、换号或回放时不捏造等级', () => {
  const f = mock();
  const info = { JDLevel: 3, JDPointLevel: 65 };
  f.events[26104] = { caller: info };
  assert.deepEqual(f.get('name'), { gameName: '玩家' });
  assert.equal(f.get('level').gameId, '12345');
  assert.equal(f.get('level').value, '65');
  assert.equal(f.get('level').gameName, undefined);
  for (const value of [0, NaN, 7.9, null, -1]) {
    info.JDPointLevel = value;
    assert.deepEqual(f.get('level'), { gameId: '12345' });
  }
  f.game.getActivityManager = () => ({ JDPointLevel: 99 });
  assert.equal(f.get('level').value, '99');
  f.game.isReplay = () => true;
  assert.deepEqual(f.get('level'), {});
  f.game.isReplay = () => false;
  f.self.ClientId = 0;
  assert.deepEqual(f.get('name'), {});
});

test('2V2 读取当期当前成绩，保留星级段位，区分内部轮次和展示赛季', () => {
  const f = mock();
  const m = {
    NewTTrankData: { ttrankType: 7 },
    NewParWeiOriData: { curCycData: { roundId: 57, curRecord: { curLevel: { level: 19, star: 16 }, maxLevel: { level: 25 } } } },
    CurSessionVoById: { CycID: 57, ShowCycID: 12, EndTime: '20261231T235959' },
    CurRankTypeVo: { GetRankInfo: (l, s) => l === 19 && s === 16 ? { RankName: '无双枭雄' } : null },
  };
  f.events.ClientTTLevelAwardRep = [{ caller: m }];
  assert.equal(f.get('rank').value, '无双枭雄');
  assert.equal(f.get('rank').period, '2026-S12');
  m.CurSessionVoById.CycID = 56;
  assert.equal(f.get('rank').value, undefined);
  m.CurSessionVoById.CycID = 57;
  m.NewTTrankData.ttrankType = 1;
  assert.equal(f.get('rank').value, undefined);
});

test('公会战个人胜场双核对，不使用公会积分、他人成绩或未加载的零', () => {
  const f = mock();
  const m = { WinNum: 0, GuildScore: 60, PersonRank: 14, UserRankDatas: [{ userName: '其他', winNum: 9 }] };
  f.scene.gmManager = m;
  f.scene.guildWarInfoView = { selfWinNumTxt: { text: '0胜' } };
  assert.equal(f.get('wins').value, undefined);
  m.WinNum = 7;
  assert.equal(f.get('wins').value, undefined);
  f.scene.guildWarInfoView.selfWinNumTxt.text = '胜场7';
  assert.equal(f.get('wins').value, '7');
  m.UserRankDatas.push({ userName: '玩家', winNum: 6 });
  assert.equal(f.get('wins').value, undefined);
  m.UserRankDatas[1].winNum = 7;
  delete f.scene.guildWarInfoView;
  f.events[22818] = { caller: m };
  m.MatchStartTime = Date.now() / 1000 - 600;
  m.MatchEndTime = Date.now() / 1000 + 600;
  assert.equal(f.get('wins').value, '7');
  m.MatchEndTime = Date.now() / 1000 - 60;
  assert.equal(f.get('wins').value, undefined);
});

test('赢豆数只来自本人的普通斗地主月榜，排除周榜、技能版、其他角色、过期缓存及余额', () => {
  const f = mock();
  const row = { nickname: '玩家', rank_data: 86420, cur_pos: 17, last_update_time: Date.now() / 1000 };
  const manager = { GetSelfDataByType: t => [40, 42].includes(t) ? row : null };
  f.events.ClientUserRankingInfoRep = { caller: manager };
  assert.equal(f.get('beans').value, '86420');
  row.last_update_time -= 180;
  assert.equal(f.get('beans').value, undefined);
  row.last_update_time = Date.now() / 1000;
  const win = { name: 'RankWindow', selectType: 40, serverType: 42, rlManager: manager,
    selfRankItem: { visible: true, isSelf: true, serverType: 42, rankVal: row } };
  f.layer._children.push(win);
  assert.equal(f.get('beans').value, '86420');
  for (const type of [41, 175, 177, 15, 111]) {
    win.serverType = type;
    assert.equal(f.get('beans').value, undefined);
  }
  win.serverType = 40;
  row.nickname = '其他';
  assert.equal(f.get('beans').value, undefined);
  row.nickname = '玩家';
  row.rank_data = 0;
  assert.equal(f.get('beans').value, '0');
});
