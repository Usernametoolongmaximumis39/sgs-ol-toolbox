// Synthetic game signals for the isolated test context. Never load this in an actual game.
import { ResourceScope } from '../src/core/resources.js';
import { createPluginNative } from '../src/core/plugin-native.js';
import { startCoreStats } from '../src/core/stats/index.js';
import { compilePackage, verifyPackage } from '../src/core/packages.js';
import { CONTROL_STYLES } from '../src/ui/controls.js';

class Bus {
  events = new Map();
  on(name, owner, fn) {
    if (!this.events.has(name)) this.events.set(name, new Map());
    this.events.get(name).set(fn, owner);
  }
  off(name, owner, fn) {
    if (this.events.get(name)?.get(fn) === owner) this.events.get(name).delete(fn);
  }
  emit(name, value = {}) {
    for (const [fn, owner] of this.events.get(name) || []) fn.call(owner, value);
  }
  count() {
    return [...this.events.values()].reduce((sum, v) => sum + v.size, 0);
  }
}

window.mountTest = async (pkg, platform, account) => {
  const proxy = new Bus(),
    manager = new Bus(),
    scope = new ResourceScope();
  const host = document.querySelector('[data-sgs-toolbox="core"]');
  const shadow = host.shadowRoot || host.attachShadow({ mode: 'open' });
  shadow.innerHTML =
    '<style>' +
    CONTROL_STYLES +
    '</style><section data-core-settings></section>';
  const style = document.createElement('style');
  style.textContent =
    ':host{display:block;box-sizing:border-box;color:var(--sgs-text);font:inherit;background:var(--sgs-bg);padding:10px}main{display:block;min-width:0}.open{color:var(--sgs-accent);background:var(--sgs-surface);border:1px solid var(--sgs-border);border-radius:6px;font:inherit;font-weight:600;min-height:34px;width:100%;margin-bottom:6px}';
  shadow.append(style);
  const stage = {},
    scene = { SceneName: 'Lobby', parent: stage },
    self = { ClientId: account, NickName: 'PERSONAL_SAMPLE' };
  const dispatcher = { _events: { OPEN_WINDOW: { caller: { WindowInstanceDict: new Map() } } } };
  window.Laya = { stage };
  Object.assign(proxy, { ConnectedSucess1: true, ConnId: 15 });
  Object.assign(manager, {
    CurrenFightId: 4084,
    GetAllSkillInfo: () => ({ userSkills: [881] }),
    AllDatas: {
      seasonData: { seasonId: 6, roundId: 2, difficulty: 1, uniqueLogId: 22558891 },
      gameData: { itemId: [2012, 999], myGeneral: { uGeneralId: 5 } },
    },
    RogueLikeDataReq() {
      throw Error('No game requests in the fixture');
    },
  });
  let ownSeat = 0;
  const game = {
    getSelf: () => self,
    getServerProxy: () => proxy,
    getDispatcher: () => dispatcher,
    getScene: () => scene,
    isInGame: () => scene.playing === true || scene.SceneName === 'GameScene',
    isReplay: () => false,
    getSnapshot: () => ({ selfSeatId: ownSeat, handCardIds: [31, 42], inGame: true, isReplay: false }),
    getSeatUIs: () =>
      [ownSeat, ownSeat === 0 ? 1 : 0].map((Index) => ({
        Seat: {
          Index,
          Hp: 3,
          MaxHp: 4,
          HandCardCount: 2,
          IsDead: false,
          EquipCards: [{ CardID: 71 }, { CardID: 888811, IsHide: true }],
          JudgeCards: [{ CardID: 81 }],
        },
      })),
    getClass: (k) =>
      k === 'RogueLikePveManager'
        ? manager
        : k === 'GameContext'
          ? {
              GetSeatByUserId: () => ({ Index: ownSeat, FixedViewId: ownSeat + 1 }),
              IsViewerOrReplay: () => false,
            }
          : null,
  };
  // The core owns the client even when no plugin or settings view is mounted.
  const settings = shadow.querySelector('[data-core-settings]');
  let runnerActive = false;
  const stats = startCoreStats({
    window,
    document,
    scope,
    game,
    core: { platform },
    runnerEnabled: () => runnerActive,
  });
  let panel, release, releaseStats, disableRunner;
  if (pkg) {
    const runner = new ResourceScope();
    const ctx = {
      window,
      document,
      scope: runner,
      game,
      core: { platform },
      ui: {
        registerPanel: (p) => {
          panel = p;
        },
      },
    };
    ctx.native = createPluginNative(ctx);
    const instance = compilePackage(await verifyPackage(pkg, { requireContract: true }));
    await instance.activate(ctx);
    const toggle = document.createElement('button');
    toggle.className = 'open';
    toggle.dataset.pluginToggle = 'shanhe-run';
    toggle.textContent = '山河图挂机';
    const main = document.createElement('main');
    main.dataset.pluginGroup = 'shanhe-run';
    shadow.append(toggle, main);
    runnerActive = true;
    stats.sync();
    disableRunner = scope.add(() => {
      runnerActive = false;
      release?.();
      runner.dispose();
      main.remove();
      toggle.remove();
      if (!scope.closed) stats.sync();
    });
  }
  const closeSettings = () => {
    releaseStats?.();
    releaseStats = null;
  };
  const mount = () => {
    closeSettings();
    releaseStats = stats.mount(settings);
    release?.();
    if (runnerActive) release = panel.render(shadow.querySelector('main'));
  };
  mount();
  function sequence(Infos, count = 1, clean = false) {
    const target = ownSeat === 0 ? 1 : 0;
    proxy.emit('MsgGamePlayCardNtf', { CardList: [31, 42, 53], IsResume: false });
    if (Infos.length === 4) {
      proxy.emit('SmsgGameSetCharacter', {
        Infos: Infos.map((r) => (r.SeatID === target ? { SeatID: target, IsHide: true, CharacterID: 888812 } : r)),
      });
      proxy.emit('PubGsCUseCard', { IsHide: true, CardID: 888813 });
      proxy.emit('SmsgGameSetCharacter', { Infos: [Infos[target]] });
    } else proxy.emit('SmsgGameSetCharacter', { Infos });
    proxy.emit('PubGsCMoveCard', { FromZone: 3, ToZone: 2, CardCount: 1, CardIDs: [57] });
    for (const [FromZone, ToZone, id] of [
      [5, 2, 67],
      [1, 3, 68],
      [5, 6, 69],
      [5, 7, 70],
      [2, 5, 888814],
    ])
      proxy.emit('PubGsCMoveCard', { FromZone, ToZone, CardCount: 1, CardIDs: [id] });
    proxy.emit('PubGsCMoveCard', { FromZone: 5, ToZone: 2, CardCount: 1, MoveType: 21, CardIDs: [888814] });
    if (!clean)
      proxy.emit('PubGsCMoveCard', { FromZone: 5, ToZone: 2, CardCount: 1, IsHide: true, CardIDs: [888814] });
    for (let turn = 1; turn <= count; turn++) {
      proxy.emit('MsgGameTurnNtf', { SeatID: ownSeat, TurnCnt: turn });
      proxy.emit('GsCGamephaseNtf', { SeatID: ownSeat, Round: 0 });
      proxy.emit('PubGsCUseCard', {
        SeatID: ownSeat,
        CardID: 31,
        useType: 1,
        DestSeatIDs: [target],
        raw: 'PRIVATE_FIELD',
      });
      proxy.emit('PubGsCUseSpell', { SeatID: ownSeat, SpellID: 88, EffectIndex: 1, DestSeatIDs: [target] });
      proxy.emit('GsCUpdateHpNtf', { SeatID: target, HP: 2 });
    }
  }
  function match(number, type, group, model, seat, heroes, results, roles = []) {
    ownSeat = seat;
    Object.assign(scene, { SceneName: 'GameScene', ModeID: type, GroupID: group, Multiple: 2 });
    const Players = heroes.map((_, i) => ({
      SeatID: i,
      userId: i === seat ? self.ClientId : i + 10,
      Result: results[i],
      Figure: roles[i],
    }));
    const Infos = Players.map((p, i) => ({
      ClientID: p.userId,
      SeatID: p.SeatID,
      CharacterID: heroes[i],
    }));
    proxy.emit('ClientSitdownRep', { Result: 1, TypeID: type, GroupID: group, SeatID: seat });
    proxy.emit('GsCModifyUserseatNtf', { IsGameStart: true, Infos });
    if (type === 132)
      proxy.emit('MsgGameDealCharacterPaiwei', {
        randomHt: new Map([
          [seat, { SeatID: seat, Datas: [21, 22] }],
          [seat + 1, { Datas: [888815] }],
        ]),
      });
    if (type === 148 || type === 149)
      proxy.emit('MsgGameDealCharacter', { Type: 1, SeatID: seat, Datas: [31, 32] });
    proxy.emit('GsCFirstPhaseRole', { SeatID: 0 });
    sequence(Infos);
    proxy.emit('MsgGameOver', {
      Protocol: { Data: { ProtoObj: { game_id: number } } },
      ModeType: type,
      GoupID: group,
      GameModel: model,
      Players,
    });
  }
  window.demo = {
    observing: () => proxy.count() + manager.count(),
    screen(name, playing = false) {
      Object.assign(scene, { SceneName: name, playing });
    },
    map() {
      Object.assign(scene, { SceneName: 'RogueSmallMapScene', ModeID: 151, PveMgr: manager });
    },
    reward() {
      manager.emit('CLIENT_ROGUE_EVENT_SELECT_NTF', {
        eventType: 3,
        eventId: 701,
        data: [
          {
            type: 6,
            id: 100,
            subData: [
              { type: 2, id: 2079, num: 1 },
              { type: 2, id: 2070, num: 1 },
              { type: 2, id: 2013, num: 1 },
            ],
          },
        ],
      });
      manager.emit('CLIENT_ROGUE_EVENT_SELECT_REP', {
        eventType: 3,
        eventId: 701,
        result: 0,
        selectData: [{ id: 2079 }],
      });
    },
    remount: mount,
    closeSettings,
    disableRunner,
    account: (id) => {
      self.ClientId = id;
      document.dispatchEvent(new Event('visibilitychange'));
    },
    end() {
      closeSettings();
      release?.();
      const remaining = settings.childElementCount + (shadow.querySelector('main')?.childElementCount || 0);
      scope.dispose();
      return [proxy.count(), manager.count(), remaining];
    },
    fight(turns = 1, clean = false) {
      ownSeat = 0;
      Object.assign(scene, { SceneName: 'RogueLikeGameScene', ModeID: 151 });
      sequence(
        [
          { SeatID: 0, CharacterID: 5 },
          { SeatID: 1, CharacterID: 6 },
        ],
        turns,
        clean
      );
      const result = { Players: [{ SeatID: 0, userId: self.ClientId, Result: 0 }], raw: 'PRIVATE_FIELD' };
      proxy.emit('MsgGameOver', result);
      proxy.emit('MsgGameOver', result);
      manager.GameOverData = { seasonId: 6, bWin: true, score: 2468 };
      manager.emit('CLIENT_ROGUE_GAMEOVER_REP');
      manager.emit('CLIENT_ROGUE_GAMEOVER_REP');
    },
    rank(number) {
      match(number, 132, 3, 7, 0, [1, 3, 4, 5], [0, 1, 1, 0]);
    },
    lord(number, isLandlord = true, won = false) {
      const lord = isLandlord === won ? 0 : 1;
      match(
        number,
        isLandlord ? 148 : 149,
        3,
        33,
        isLandlord ? 1 : 2,
        [6, 7, 8],
        [1 - lord, lord, 1 - lord],
        [3, 1, 3]
      );
    },
    solo(number) {
      match(number, 160, 2, 37, 0, [9, 10], [0, 1]);
    },
  };
};
