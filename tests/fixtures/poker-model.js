import { ResourceScope } from '../../src/core/resources.js';
import { createPokerTransport } from '../../src/plugins/poker-lobby/live/transport.js';
import { createPokerTableState } from '../../src/plugins/poker-lobby/live/table-state.js';
import { createPokerAdvisor } from '../../src/plugins/poker-lobby/live/training-advisor.js';
import { tableControls } from '../../src/plugins/poker-lobby/live/model-autoplay.js';

// A synthetic live table. Both browser and node tests go through the plugin's
// protocol handlers. No credentials, recording, account or game connection.
export function modelFixture(window, { skill = 2, cards = [10400, 20400, 30700, 41400, 51600], landlord = 0,
    wild, managed = () => false, createAdvisor = createPokerAdvisor } = {}) {
  const listeners = new Map(), sent = [], messages = [];
  const proxy = {
    ConnId: 3, ConnectedSucess1: true,
    AddEventListener(id, owner, fn) { listeners.set(id, fn); },
    RemoveEventListener(id) { listeners.delete(id); },
    M(id, body) { sent.push(id); messages.push({ id, body }); },
  };
  const room = { TableId: 217500000, IsGameStart: true,
    GetTableSeatInfoByUserId: () => ({ ClientId: 7890123, SeatID: 1 }) };
  const seats = [0, 1, 2].map(id => ({ id, name: 'SecretName' + id }));
  const match = { proxy, room, seats, connection: 3, selfSeat: 1, account: '7890123', tableId: room.TableId };
  const player = { id: match.account, replay: false };
  const ctx = { scope: new ResourceScope(), window, native: { account: () => player },
    game: { isReplay: () => player.replay, getServerProxy: () => proxy } };
  const table = new ResourceScope();
  ctx.scope.add(() => table.dispose());
  const state = createPokerTableState(match);
  const advisor = createAdvisor(ctx, managed);
  const transport = createPokerTransport(ctx, table, match, (type, data) => {
    state.receive(type, data);
    advisor.onTableEvent(type, data, match.selfSeat);
  });
  function submit(kind, value) {
    const native = { play: 'play', pass: 'pass', general: 'selectGeneral', 'general-preview': 'preselectGeneral',
      bid: 'bid', skill: 'activateSkill', 'skill-choice': 'submitSkillChoice' };
    const action = state.begin(kind, value);
    if (!action) return false;
    const sent = transport[native[action.kind]](action.ids ?? action.value, action.wildRanks);
    if (!sent) state.sendFailed(action);
    refresh();
    return sent;
  }
  const controls = tableControls(state, () => transport, submit, () => !table.closed && room.IsGameStart);
  const refresh = advisor.attach(table, () => transport.canAdvise() ? state.view() : null, controls);
  function receive(id, data) {
    listeners.get(id)?.({ Protocol: { Id: id, Data: { ProtoObj: data } } });
    refresh();
  }
  receive(201000, { base_multiplier: 2 });
  receive(201013, { notify_generals: seats.map(({ id }) => ({ seat_id: id,
    generals: [{ id: id === 1 ? 7999 + skill : 8000 + id, skills: [id === 1 ? skill : id + 1] }] })) });
  receive(201019, { identities: [{ seat_id: landlord, identity_type: 1 }] });
  for (const { id } of seats) {
    receive(201005, { from_zone_info: { zone_type: 101 }, to_zone_info: { seat_id: id, zone_type: 201 },
      card_num: id === 1 ? cards.length : id === landlord ? 20 : 17,
      card_ids: (id === 1 ? cards : [31300]).map(card_id => ({ card_id, privateValue: 'HiddenData',
        ...(card_id === wild && { wild_spell_id: 28 }) })) });
  }
  receive(201021, { phase: 202, cur_seat_id: 1 });
  let index = 10100;
  const publicCard = [{ card_id: 10300 }];
  function played(fields) {
    receive(201004, { seat_id: 0, cards: publicCard, card_num: 1, put_typ: 1, put_score: 3, ...fields });
  }
  function turn(fields) {
    receive(201001, { opt_seat: 1, opt_index: { low: index++, high: 999991, unsigned: false },
      opt_time: 30, ...fields });
  }
  function follow(fields) {
    turn({ predecessor_seat_id: 0, predecessor_cards: publicCard, predecessor_typ: 1,
      predecessor_score: 3, ...fields });
  }
  return { ctx, advisor, state, player, transport, table, sent, messages, proxy, room, refresh, receive, turn, played, follow };
}
