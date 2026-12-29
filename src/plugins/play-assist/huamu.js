import { field, read } from '../../shared/info-runtime.js';

const HUAMU = 3114, LIANGYUAN = 3116, DATA_HUAMU = 515;
const RED = 1, BLACK = 2;
const liangyuanColor = id => id === 3 ? RED : id === 82 ? BLACK : undefined;

export function createHuamuHint(ctx) {
  let active;
  ctx?.ui?.onOriginalScreenshot?.(tx => {
    if (!active) return;
    const { self, state, words } = active, hand = self.cardContainer;
    if (!hand || hand.destroyed || state.CardStateCardWords !== words ||
        typeof hand.skillOrStateDataChange !== 'function') return;
    // This is the native CARD_LABLE_STATE_CHANGE painter. Restore its
    // inherited label provider without touching the server's Targets/Value.
    const keys = ['CardStateCardWords', 'CardWordsOpened'];
    const original = keys.map(key => Object.getOwnPropertyDescriptor(state, key));
    if (!original.every(item => item?.configurable)) return;
    tx.defer(() => {
      keys.forEach((key, i) => Object.defineProperty(state, key, original[i]));
      if (!hand.destroyed) hand.skillOrStateDataChange();
    });
    for (const key of keys) delete state[key];
    hand.skillOrStateDataChange();
  });
  function repaint(self) {
    read(() => self.cardContainer.skillOrStateDataChange());
  }
  function clear() {
    if (!active) return;
    const { self, state, words } = active;
    active = null;
    if (state.CardStateCardWords === words) {
      delete state.CardStateCardWords;
      delete state.CardWordsOpened;
      repaint(self);
    }
  }
  function show(self, color) {
    if (![0, RED, BLACK].includes(color)) return clear();
    const state = self.seat.GetSeatState?.(DATA_HUAMU);
    if (!state || typeof state.CardStateCardWords !== 'function') return clear();
    if (active?.state !== state) {
      clear();
      // Keep server Value/Targets intact. Only the hand label reads this view.
      if (Object.hasOwn(state, 'CardStateCardWords') || Object.hasOwn(state, 'CardWordsOpened')) return;
      const original = state.CardStateCardWords;
      const targets = [];
      const view = Object.create(state, { Opened: { value: true }, Targets: { value: targets } });
      const words = card => original.call(view, card);
      Object.defineProperties(state, {
        CardWordsOpened: { configurable: true, value: true },
        CardStateCardWords: { configurable: true, value: words }
      });
      active = { self, state, targets, words };
    }
    // Native compares the target to GetColorByFlower (0/1/2). No color matches -1.
    active.targets[0] = color === 0 ? -1 : color;
    repaint(self);
  }
  function observe(self, kind, packet) {
    const data = packet?.Protocol ?? packet;
    const seat = self.seat;
    const cast = kind === 'convert';
    const owner = cast ? field(data, 'castSeatId') ?? field(data, 'CastSeatID') : field(data, 'SeatID');
    if (owner == null || owner !== seat.Index || field(data, 'isSend')) return;
    if (kind === 'spell') {
      if (field(data, 'SpellID') !== LIANGYUAN || !seat.HasSkill?.(HUAMU)) return;
      // LiangYuan can report the choice without any hand-card IDs.
      const color = liangyuanColor(field(data, 'Params')?.[0]);
      if (color) show(self, color);
      return;
    }
    if ((field(data, 'useType') ?? field(data, 'usetype') ?? 1) !== 1) return;
    if (!cast) return clear(); // Ordinary physical cards have native role-data updates.
    if (!seat.HasSkill?.(HUAMU)) return clear();
    const from = field(data, 'fromSpellId') ?? field(data, 'FromSpellID');
    const spell = field(data, 'spellId') ?? field(data, 'SpellID');
    const material = from === LIANGYUAN ? liangyuanColor(spell) : undefined;
    show(self, material ?? field(data, 'color') ?? field(data, 'Color'));
  }
  function update(self, live) {
    if (active && (!live || active.self !== self || !self.seat.HasSkill?.(HUAMU) ||
        self.seat.GetSeatState(DATA_HUAMU) !== active.state)) clear();
  }
  return { observe, clear, update, get active() { return !!active; } };
}
