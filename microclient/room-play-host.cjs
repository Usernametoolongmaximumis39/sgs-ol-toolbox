'use strict';

const roomPlay = require('./room-play-ipc.cjs');
const FRESH_MS = 2400;
const RESCAN_MS = 1200;
const CHOICE_ARRIVAL_MS = 250;
const MAX_CARDS = 128;
const suitOrder = [4, 1, 3, 2]; // Spades, hearts, clubs, diamonds.
const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
const accountId = value => typeof value === 'string' && /^[1-9]\d{0,19}$/.test(value);
const tableId = value => typeof value === 'string' && /^[1-9]\d{0,14}$/.test(value);
const gameId = value => typeof value === 'string' && /^[\w-]{1,80}$/.test(value) ? value : '';
const nickname = value => typeof value === 'string' ? value.slice(0, 48).trim() : '';

function readBattle(value) {
  if (!value || typeof value.room !== 'string' || (!tableId(value.room) && !/^team:[1-9]\d{0,19}$/.test(value.room)) ||
      !integer(value.epoch, 1, Number.MAX_SAFE_INTEGER) || !integer(value.seat, 0, 31) ||
      !Array.isArray(value.roster) || value.roster.length > 32 || !accountId(value.roster[value.seat])) return null;
  const { room, epoch, seat, busy } = value;
  const roster = value.roster.map(id => accountId(id) ? id : '');
  const account = roster[seat];
  const phase = ['table', 'team', 'settled'].includes(value.phase) ? value.phase : 'battle';
  const team = accountId(value.team) && Array.isArray(value.teamMembers) && value.teamMembers.length === 2 &&
    value.teamMembers.every(accountId) && value.teamMembers.includes(account) && new Set(value.teamMembers).size === 2 ? value.team : '';
  if (phase === 'team' && (!team || room !== 'team:' + team)) return null;
  const prompt = value.prompt;
  const key = integer(prompt?.id, 1, Number.MAX_SAFE_INTEGER) ? `${epoch}:${prompt.id}` : '';
  const kind = ['play', 'wuxie'].includes(prompt?.kind) && key ? prompt.kind : '';
  const cards = [];
  if (kind === 'wuxie' && Array.isArray(prompt.cards) && prompt.cards.length <= MAX_CARDS) {
    const seen = new Set();
    for (const card of prompt.cards) {
      if (!integer(card?.id, 1, 65534) || seen.has(card.id) || !suitOrder.includes(card.suit) || !integer(card.rank, 1, 13)) continue;
      seen.add(card.id);
      cards.push({ id: card.id, suit: card.suit, rank: card.rank });
    }
    cards.sort((a, b) => suitOrder.indexOf(a.suit) - suitOrder.indexOf(b.suit) || a.rank - b.rank || a.id - b.id);
  }
  return { room, game: gameId(value.game), epoch, seat, roster, account, phase, nickname: nickname(value.nickname), general: nickname(value.general),
    team, teamMembers: team ? value.teamMembers : [], rank: value.rank === true, master: accountId(value.master) ? value.master : '',
    leader: accountId(value.leader) && team && value.teamMembers.includes(value.leader) ? value.leader : '',
    playedRoom: tableId(value.playedRoom) ? value.playedRoom : '', playedGame: gameId(value.playedGame),
    round: integer(value.round, 1, Number.MAX_SAFE_INTEGER) ? value.round : 0, ended: value.ended === true,
    canReady: value.canReady === true, ready: value.ready === true,
    manualReady: integer(value.manualReady, 1, Number.MAX_SAFE_INTEGER) ? value.manualReady : 0,
    nextResult: ['GameResultWindow', 'GameMvpWindow', 'TTResultWindow'].includes(value.nextResult) ? value.nextResult : '',
    busy: busy === true, key: kind ? key : '', kind, cards, coordinated: kind === 'play' && prompt.coordinated === true,
    pass: kind === 'wuxie' && prompt.pass === true, skill: kind === 'wuxie' && prompt.skill === true };
}

function sameBattle(a, b) {
  return a.room === b.room && (!a.game || !b.game || a.game === b.game) && a.seat !== b.seat &&
    a.roster[a.seat] !== b.roster[b.seat] && a.roster[b.seat] === b.roster[b.seat] && b.roster[a.seat] === a.roster[a.seat];
}

function sameDuo(a, b) {
  return !!a.team && a.team === b.team && a.account !== b.account && a.teamMembers.includes(b.account) && b.teamMembers.includes(a.account);
}

function afterSameGame(a, b) {
  return a.ended && b.ended && !!a.playedRoom && a.playedRoom === b.playedRoom &&
    (!a.playedGame || !b.playedGame || a.playedGame === b.playedGame);
}

function sameRoom(a, b) {
  if (sameBattle(a, b) || sameDuo(a, b) && afterSameGame(a, b)) return true;
  // Room seat numbers can change when a player leaves the result screen.
  return tableId(a.room) && a.room === b.room && (a.phase === 'table' || b.phase === 'table') &&
    a.account !== b.account && a.roster.includes(b.account) && b.roster.includes(a.account);
}

function createRoomPlay({ state, current, select, ready, notify, roster: publishRoster }) {
  let revision = 0, lastView, timer, choice, pendingCycle, lastRoster, currentRoster = [];

  function live(guest) {
    return guest && ready(guest) && Date.now() - guest.battleAt < FRESH_MS ? guest.battle : null;
  }
  function context() {
    const { active, tabs } = current();
    const source = state.guests.get(active);
    const own = live(source);
    if (!own) return { source, peers: [] };
    const peers = [];
    for (const tab of tabs) {
      if (!tab.open || tab.id === active) continue;
      const guest = state.guests.get(tab.id);
      const battle = live(guest);
      if (battle && sameRoom(own, battle)) peers.push({ guest, battle });
    }
    return { source, own, peers };
  }
  function send(guest, channel, value) {
    if (!guest?.document || !ready(guest)) return false;
    try { guest.contents.send(channel, guest.document, value); return true; } catch (_) { return false; }
  }
  function focused() {
    return state.window?.isFocused() && state.window.isVisible() && !state.window.isMinimized();
  }
  function syncLiveMedia() {
    const { active, tabs } = current();
    const multiTab = tabs.filter(tab => tab.open).length > 1;
    const keepRunning = multiTab && focused();
    for (const guest of state.guests.values()) {
      const enabled = !!keepRunning && live(guest)?.phase === 'battle';
      const background = enabled && guest.tabId !== active;
      const media = enabled ? background ? 'background' : 'foreground' : '';
      if (media === (guest.liveMedia ?? '')) continue;
      if (send(guest, roomPlay.action, { type: 'live-media', enabled, background })) guest.liveMedia = media;
    }
  }
  function activate({ guest, battle }) {
    if (!focused() || !live(guest)) return false;
    try { select(guest.tabId); } catch (_) { return false; }
    guest.seenPrompt = battle.key;
    choice = null;
    pendingCycle = null;
    notify(guest.tabId);
    refresh();
    return true;
  }
  function coordinateReady(source, own, peers) {
    const duoPair = peer => sameDuo(own, peer.battle) && afterSameGame(own, peer.battle);
    const roomPair = peer => tableId(own.room) && peer.battle.room === own.room &&
      own.master && own.master === peer.battle.master && !sameDuo(own, peer.battle);
    for (const peer of peers) {
      const { guest, battle } = peer;
      const duo = duoPair(peer);
      const table = roomPair(peer) && battle.master !== battle.account;
      const type = battle.phase === 'settled' && battle.ended && battle.nextResult ? 'settle' :
        battle.canReady && (battle.phase === 'table' || battle.phase === 'team' && duo) ? 'ready' : '';
      if (!type || (!duo && !table) || (type === 'settle' && !afterSameGame(own, battle))) continue;
      const key = `${battle.epoch}:${battle.round}:${type}:${type === 'settle' ? battle.nextResult : ''}`;
      if (guest.sentReady === key) continue;
      if (send(guest, roomPlay.action, { type, room: battle.room, epoch: battle.epoch, round: battle.round, result: battle.nextResult })) {
        guest.sentReady = key;
      }
    }
    if (!['table', 'team'].includes(own.phase) || !own.manualReady || own.manualReady === source.seenReady || !focused()) return false;
    const next = own.phase === 'team' ? peers.find(duoPair) :
      peers.find(peer => roomPair(peer) && peer.battle.account === own.master);
    // The other account can still be reporting the previous stage of the round.
    if (!next || (next.battle.phase !== own.phase &&
        (next.battle.phase !== 'settled' || !afterSameGame(own, next.battle)))) return false;
    if (own.phase === 'team' && !next.battle.ready && next.battle.leader !== next.battle.account) return false;
    source.seenReady = own.manualReady;
    if (activate(next)) return true;
    source.seenReady = 0;
    return false;
  }
  function refresh() {
    clearTimeout(timer);
    syncLiveMedia();
    const { source, own, peers } = context();
    const roster = own ? [{ guest: source, battle: own }, ...peers].map(({ guest, battle }) => ({
      tab: guest.tabId, active: guest === source, nickname: battle.nickname, general: battle.general,
      master: !battle.rank && tableId(battle.room) && battle.master === battle.account,
    })) : [];
    const rosterKey = JSON.stringify(roster);
    if (rosterKey !== lastRoster) { lastRoster = rosterKey; currentRoster = roster; publishRoster?.(roster); }
    const groups = [];
    const numbered = [];
    for (const pair of peers) {
      const { guest, battle } = pair;
      if (own.phase !== 'battle' || battle.phase !== 'battle' || battle.kind !== 'wuxie' ||
          (!battle.cards.length && !battle.skill && !battle.pass)) continue;
      const cards = battle.cards.map(card => {
        numbered.push({ pair, id: card.id });
        return { ...card, number: numbered.length };
      });
      groups.push({ tab: guest.tabId, nickname: battle.nickname || `${battle.seat + 1} 号位`, general: battle.general, key: battle.key,
        skill: battle.skill, pass: battle.pass, cards });
    }
    const ownPass = own?.pass ? own.key : '';
    const signature = JSON.stringify([source?.document, own?.room, own?.epoch, ownPass, peers.length > 0, groups]);
    if (lastView?.signature !== signature || lastView?.source !== source) {
      if (lastView?.source && lastView.source !== source) send(lastView.source, roomPlay.view, null);
      lastView = { source, signature, revision: ++revision, numbered, groups };
      send(source, roomPlay.view, { revision, room: own?.room, epoch: own?.epoch, canSwitch: peers.length > 0,
        canPass: !!ownPass || groups.some(group => group.pass), groups });
    }
    if (own?.key) source.seenPrompt = own.key;
    if (pendingCycle) {
      if (source !== pendingCycle.source || !focused() || Date.now() >= pendingCycle.until ||
          source.battle?.room !== pendingCycle.room || source.battle?.epoch !== pendingCycle.epoch) pendingCycle = null;
      else if (cycleTarget(source, peers)) return;
    }
    if (own && coordinateReady(source, own, peers)) return;
    let choiceDue = Infinity;
    if (own?.phase === 'battle' && focused()) {
      for (const next of peers) {
        const { guest, battle } = next;
        if (battle.phase !== 'battle' || battle.kind !== 'play' || battle.key === guest.seenPrompt) continue;
        const hold = guest.promptArrival;
        if (own.key || own.busy) {
          if (battle.coordinated && own.key) hold.waitedFor = source;
          continue;
        }
        if (battle.coordinated && hold.waitedFor !== source && Date.now() < hold.until) {
          choiceDue = Math.min(choiceDue, hold.until);
          if (hold.rescanned !== source) {
            hold.rescanned = source;
            send(source, roomPlay.action, { type: 'rescan' });
          }
          continue;
        }
        if (activate(next)) return;
      }
    }
    const expiry = [...state.guests.values()].filter(live).map(guest => guest.battleAt + FRESH_MS);
    const due = Math.min(pendingCycle?.until ?? Infinity, choiceDue, ...expiry);
    if (Number.isFinite(due)) timer = setTimeout(refresh, Math.max(1, due - Date.now()));
  }
  function update(guest, value, document) {
    if (guest.document !== document) {
      guest.document = document;
      guest.promptArrival = null;
      guest.seenPrompt = '';
      guest.seenReady = 0;
      guest.sentReady = '';
      guest.liveMedia = '';
    }
    const battle = readBattle(value);
    const now = Date.now();
    if (battle?.key && (!guest.promptArrival || guest.battle?.key !== battle.key)) {
      guest.promptArrival = { until: now + CHOICE_ARRIVAL_MS };
    }
    guest.battle = battle;
    guest.battleAt = now;
    refresh();
  }
  function clear(guest) {
    guest.battle = guest.document = null;
    guest.promptArrival = null;
    guest.seenPrompt = '';
    guest.seenReady = 0;
    guest.sentReady = '';
    guest.liveMedia = '';
    if (choice?.guest === guest || choice?.source === guest) choice = null;
    if (pendingCycle?.source === guest) pendingCycle = null;
    refresh();
  }
  function cycleTarget(source, peers) {
    if (!peers.length) return false;
    const order = current().tabs.map(tab => tab.id);
    const next = peers.find(({ guest: peer }) => order.indexOf(peer.tabId) > order.indexOf(source.tabId)) ?? peers[0];
    return activate(next);
  }
  function cycle(guest) {
    if (!focused()) return false;
    const { source, peers } = context();
    if (!source?.battle || (guest && guest !== source)) return false;
    if (cycleTarget(source, peers)) return true;
    // Recheck cached peers on demand if a background page missed its heartbeat.
    // Only fresh, matching snapshots can complete the switch.
    const candidates = current().tabs.filter(tab => tab.open && tab.id !== source.tabId)
      .map(tab => state.guests.get(tab.id))
      .filter(target => target?.battle && ready(target) && sameRoom(source.battle, target.battle));
    if (!candidates.length) return false;
    pendingCycle = { source, room: source.battle.room, epoch: source.battle.epoch, until: Date.now() + RESCAN_MS };
    for (const target of [source, ...candidates]) send(target, roomPlay.action, { type: 'rescan' });
    refresh();
    return true;
  }
  function refreshOtherHand(guest) {
    if (!focused() || current().tabs.filter(tab => tab.open).length !== 2) return false;
    const { source, own, peers } = context();
    const target = peers[0];
    if ((guest && guest !== source) || own?.phase !== 'battle' || target?.battle.phase !== 'battle' ||
        !target.battle.round || !sameBattle(own, target.battle)) return false;
    const { battle } = target;
    return send(target.guest, roomPlay.action, { type: 'mulligan', room: battle.room, round: battle.round });
  }
  function command(guest, request) {
    if (request?.type === 'switch') return cycle(guest);
    if (request?.type === 'mulligan') return refreshOtherHand(guest);
    if (!focused()) return;
    const { source, own, peers } = context();
    if (guest !== source || !own || request?.room !== own.room || request.epoch !== own.epoch) return;
    if (request.type === 'pass') {
      if (own.phase !== 'battle') return;
      for (const { guest: target, battle } of [{ guest, battle: own }, ...peers]) {
        if (battle.phase === 'battle' && battle.pass) send(target, roomPlay.action, { type: 'pass', key: battle.key, room: battle.room });
      }
      return;
    }
    if (lastView?.source !== guest || request.revision !== lastView.revision) return;
    if (request.type === 'account') {
      if (!lastView.groups.some(group => group.tab === request.tab)) return;
      const peer = peers.find(({ guest: target }) => target.tabId === request.tab);
      if (peer) activate(peer);
      return;
    }
    if (request.type === 'use' && integer(request.number, 1, lastView.numbered.length)) {
      const { pair, id } = lastView.numbered[request.number - 1];
      const livePair = peers.find(({ guest: target, battle }) => target === pair.guest && battle.key === pair.battle.key &&
        battle.cards.some(card => card.id === id));
      if (!livePair) return;
      const { guest: target, battle } = livePair;
      choice = { source, guest: target, revision: lastView.revision, at: Date.now() };
      send(target, roomPlay.action, { type: 'use', key: battle.key, room: battle.room, id, revision: lastView.revision });
      return;
    }
  }
  function result(guest, value) {
    if (choice?.guest !== guest || choice.revision !== value || Date.now() - choice.at > FRESH_MS) return;
    const { source, peers } = context();
    const peer = peers.find(pair => pair.guest === guest);
    if (source === choice.source && peer) activate(peer);
    choice = null;
  }
  return { update, clear, command, cycle, refreshOtherHand, result, refresh, roster: () => currentRoster };
}

module.exports = { roomPlay, createRoomPlay };
