import {read} from '../../shared/safe-read.js';
import {SHANHE_MAP_SCENES, SHANHE_BATTLE_SCENE} from '../../shared/shanhe-scenes.js';
import {isNativePokerTable} from '../../shared/poker-table-mode.js';
import {createLayouts, GROUPS} from './layouts.js';
import {createRoomDeck} from './room-deck.js';

export function playMode(scene, mode) {
  const name = read(() => scene.SceneName || scene.sceneName || scene.name);
  if (!name || read(() => scene.visible) === false) return;
  if (SHANHE_MAP_SCENES.has(name) || name === SHANHE_BATTLE_SCENE) return 'shanhe';
  if (isNativePokerTable(scene) || /DouDiZhu/i.test(name)) return 'poker';
  if (['HallScene','ModeScene','MatchServerScene','ActivityModeScene'].includes(name)) return 'hall';
  if (!/GameScene|TableScene/.test(name)) return;
  const id = Number(read(() => scene.ModeID ?? scene.modeId) ?? mode);
  return Number.isSafeInteger(id) && id > 0 && id <= 99999999 ? 'mode-' + id : 'battle';
}

export function deckCounts(local, pair, choice) {
  if (local.status !== 'ok') return local;
  const valid = pair && local.complete && local.seq === pair.seq && local.connected !== false;
  const source = valid && ['A','B','both'].includes(choice) ? choice : 'self';
  const seen = new Set(source === 'self' || source === pair?.self || source === 'both' ? local.seen : []);
  if (source === 'both' || source !== 'self' && source !== pair.self) {
    for (const id of pair.peerSeen) seen.add(id);
  }
  function count(ids) {
    let unseen = 0;
    for (const id of ids) if (!seen.has(id)) unseen++;
    return unseen;
  }
  const rows = local.rows.map(row => ({
    label:row.label, subgroup:row.subgroup, unseen:count(row.ids), total:row.ids.length
  }));
  // Categories may overlap. Count unique card ids from the deck itself.
  return {status:'ok', total:local.ids.length, unseen:count(local.ids), rows,
    complete:local.complete && local.connected !== false, source};
}

export function createInformation({api, settings, owner, game, journal, scope, sceneWatch, shell, infoSources:sources, guidance, deckEvents, microclient}) {
  let currentMode, lastPlayed, lastInGame, ownerAtDeal = deckEvents?.dealOwner()??owner(), ended = false, settled = false, choice = 'self', pending;
  const layouts = createLayouts({
    owner, mode:() => playMode(read(() => game.getScene()), currentMode), settings, scope,
    win:shell.host?.ownerDocument?.defaultView, notify:shell.notify
  });
  const listeners = new Set(), keys = new Set();
  let layoutOwner = layouts.status().account;
  sources.setDeckCurrent?.(ownerAtDeal===layoutOwner);
  const clock = () => Math.floor((Date.now() + 28800000) / 86400000);
  let day = clock();
  function emit(key, reason) {
    if (scope.closed) return;
    for (const fn of [...listeners]) {
      try { fn(key, reason); } catch (error) { console.warn('[工具箱信息窗]', error); }
    }
  }
  function invalidate(key) {
    if (scope.closed) return;
    keys.add(key);
    if (pending != null) return;
    pending = scope.timeout(() => {
      pending = undefined;
      const queue = [...keys];
      keys.clear();
      for (const k of queue) emit(k, 'data');
    }, 100);
  }
  function localDeck(group) {
    if (ended || ownerAtDeal !== owner()) return {status:'unknown'};
    const result = sources.read('deck',group);
    return result.status === 'ok' && result.session !== journal.sessionId ? {status:'unknown'} : result;
  }
  const room = microclient ? createRoomDeck({owner, read:localDeck, changed() {
    if (!room.current()) choice = 'self';
    emit('deck','pair');
  }}) : null;
  if (room) {
    const bridge = api.roomDeck = Object.freeze({publish:room.publish, receive:room.receive});
    scope.add(() => {
      if (api.roomDeck === bridge) delete api.roomDeck;
      room.forget();
    });
  }
  scope.add(layouts.subscribe(reason => {
    if (reason === 'account') {
      layoutOwner = layouts.status().account;
      settled = false;
      lastPlayed = currentMode = undefined;
      shell.setBattleState?.(false);
      sources.setDeckCurrent?.(ownerAtDeal === layoutOwner);
      room?.forget();
    }
    if (reason === 'layout' || reason === 'scene') {
      choice = 'self';
      if (layouts.status().environment === 'hall') settled = false;
    }
    emit(['deck','ledger','results','assets'].includes(reason) ? reason : null, reason);
  }));
  scope.add(journal.subscribe(event => {
    const {type,payload}=event;
    if(deckEvents&&deckEvents.observed()!==layoutOwner)layouts.sync();
    if(type!=='MsgGamePlayCardNtf'&&deckEvents?.started(event)){
      ownerAtDeal=deckEvents.dealOwner();
      settled=false;
      ended=false;
      sources.setDeckCurrent?.(ownerAtDeal===layoutOwner);
    }
    if (type === 'toolbox:snapshot') {
      const next = payload?.inGame && payload.modeId || undefined;
      if (currentMode !== next || lastInGame !== payload?.inGame) {
        currentMode = next;
        lastInGame = payload?.inGame;
        layouts.sync();
      }
      // The departing table can emit another in-game snapshot after settlement.
      // Use the same owner and session boundary as the information window.
      if (typeof payload?.inGame === 'boolean') {
        const live = payload.inGame && !ended && !payload.isReplay && !payload.pokerTable && !payload.pokerReplay &&
          ownerAtDeal === layoutOwner && (!deckEvents || deckEvents.accepts(event));
        shell.setBattleState?.(live, journal.incomplete);
      }
    } else if (type === 'MsgGamePlayCardNtf') {
      ownerAtDeal = deckEvents?.dealOwner()??owner();
      settled = false;
      layouts.sync();
      sources.setDeckCurrent?.(ownerAtDeal===layoutOwner);
      ended = false;
      shell.setBattleState?.(ownerAtDeal === layoutOwner, journal.incomplete, true);
      room?.forget();
      emit('deck', 'deal');
    } else if (deckEvents&&!deckEvents.accepts(event)) {
      return;
    } else if (!payload?.isSend&&(type === 'ClientLeavetableRep' || type === 'MsgGameOver')) {
      if(type==='MsgGameOver'&&ownerAtDeal===layoutOwner)settled=true;
      ended = true;
      shell.setBattleState?.(false);
      currentMode = undefined;
      room?.forget();
      emit('deck','leave');
    } else if (/Reconnect|Disconnect|toolbox:gap/.test(type)) {
      shell.setBattleState?.(undefined, true);
      room?.forget();
      invalidate('deck');
    }
  }));
  scope.add(sources.subscribe((key, reason) => {
    // The first balance event can precede the scene watcher. Retire the old
    // view immediately, then let the new account's data refresh as usual.
    if (key === 'ledger' && reason === 'changed' && layoutOwner !== owner()) layouts.sync();
    if (key === 'deck') {
      if (reason === 'removed') room?.forget();
      else room?.invalidate();
      if (reason === 'opened' && !ended && ownerAtDeal === owner()) {
        layouts.sync();
        const {environment} = layouts.status();
        if (environment !== 'hall' && localDeck('name').status === 'ok') {
          lastPlayed = environment;
          guidance.observeDeck(journal.sessionId);
        }
      }
    }
    if (reason === 'registered' || reason === 'removed') emit(key, reason);
    else invalidate(key);
  }));
  scope.add(sceneWatch.watch(() => {
    layouts.sync();
    room?.expire();
    if (clock() !== day) {
      day = clock();
      emit('ledger', 'day');
      emit('results', 'day');
    }
  }, 500, true));

  function localStatus(key, requestedGroup) {
    if (scope.closed || layouts.status().account !== owner()) return {status:'unknown'};
    if (key === 'ledger' || key === 'results' || key === 'assets') return sources.read(key);
    if (key !== 'deck') return {status:'unavailable'};
    // Every secondary view chooses its grouping without changing the main window.
    const group = GROUPS.some(([id]) => id === requestedGroup) ? requestedGroup : layouts.get(key).group;
    const local = localDeck(group), pair = room?.current(), data = deckCounts(local, pair, choice);
    if (data.status !== 'ok' || !local.complete || local.connected === false || !pair || local.seq !== pair.seq) {
      choice = 'self';
      return data;
    }
    return {...data, self:pair.self, peer:String(pair.peerName || '').slice(0,28),
      source:data.source === 'self' ? pair.self : data.source};
  }
  function update(key, changes, target) {
    if (scope.closed || layouts.sync()) return false;
    const written = layouts.update(key, changes, target);
    if (written && key === 'deck' && changes.open) guidance.markUsed('deck');
    return written;
  }
  return {
    layouts, owner, has:sources.has, read:localStatus, update, inventorySize:sources.inventorySize,
    sceneShortcut() {
      const {environment}=layouts.status();
      if(environment==='hall')return 'hall';
      if(settled)return 'results';
      return environment==='shanhe'||environment==='poker'?environment:'battle';
    },
    refreshLedger(account) {
      if (!account || scope.closed || account !== owner() || account !== layouts.status().account) return;
      // Older providers ignore the optional hint and return their current view.
      sources.read('ledger', 'refresh');
    },
    markViewed:() => guidance.markUsed('deck'),
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    details(account) {
      return !account || account !== owner() || scope.closed ? false : sources.details('ledger',account);
    },
    results(account) {
      return !account || account !== owner() || scope.closed ? false : sources.details('results',account);
    },
    assets(account,id) {
      return !account || account !== owner() || scope.closed ? false : sources.details('assets',account,id);
    },
    suggestions() {
      return {canPin:!!lastPlayed && sources.has('deck'), pinned:layouts.get('deck',lastPlayed).open, lastPlayed};
    },
    ...room && {share:{enabled:room.sharing, allow:room.allow, choose(source) {
      if (!room.current() || !['A','B','both'].includes(source)) return false;
      choice = source;
      emit('deck','choice');
      return true;
    }}}
  };
}
