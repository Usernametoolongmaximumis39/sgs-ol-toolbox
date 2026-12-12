import { shownBattleWindow } from './native-window.js';
import { XUSHAO_POOL } from './xushao-pool.js';

const SIDE = 6;
const CELLS = SIDE * SIDE;
const titlesBySpell = new Map(XUSHAO_POOL.map(({ spell, name }) => [spell, Array.from(name)]));
const fullGrid = value => Array.isArray(value) && value.length === CELLS;

function ownBoard(ctx, scene) {
  const seat = scene?.SelfSeatUi?.seat;
  if (seat?.IsSelf !== true || scene.isNormalOver) return null;
  const win = shownBattleWindow(ctx, ctx.window.Laya?.stage, scene, 'PingJianWindow');
  if (!win || win.seat !== seat || win.viewMode || win.hasPicked || win.mouseEnabled === false
    || Number(win.Skill?.ID ?? win.Skill?.SkillId) !== 3911 || win.row !== SIDE
    || !fullGrid(win.items) || !fullGrid(win.WordsStr) || !fullGrid(win.gridSkillIdArr)
    || !Array.isArray(win.matchedIds) || !Array.isArray(win.selectIds)
    || typeof win.onItemDragStart !== 'function' || typeof win.onItemMouseIn !== 'function'
    || typeof win.onItemDragEnd !== 'function') return null;
  return win;
}

function availableLines(win) {
  const lines = [];
  // Eggs cover the lettering. The underlying cell is still selectable.
  const available = win.items.map((item, index) =>
    !!item && !item.destroyed && item.type !== 1 && !win.matchedIds.includes(index));
  for (let start = 0; start < CELLS; start++) {
    const spell = win.gridSkillIdArr[start];
    const chars = titlesBySpell.get(spell);
    if (!available[start] || !chars || chars[0] !== win.WordsStr[start]) continue;
    for (const step of [1, SIDE]) {
      const end = start + (chars.length - 1) * step;
      if (end >= CELLS || (step === 1 && Math.floor(start / SIDE) !== Math.floor(end / SIDE))) continue;
      const cells = chars.map((_, i) => start + i * step);
      if (cells.every((index, i) => available[index] && win.gridSkillIdArr[index] === spell && win.WordsStr[index] === chars[i])) {
        lines.push({ key: `${spell}:${start}:${end}`, cells });
      }
    }
  }
  return lines;
}

// The game's selected and linked skins change the meaning of a cell. Keep
// hints in the same coordinate space, clear of the glyphs and hit targets.
function showLines(ctx, current, lines) {
  const { win } = current;
  const host = win.contentSprite, Sprite = ctx.window.Laya?.Sprite;
  if (!lines.length || !host?.addChild || host.destroyed || !Sprite) {
    current.preview?.destroy();
    current.preview = null;
    return;
  }
  const palette = ctx.ui?.nativeTheme?.palette;
  const ink = palette?.highlight || '#ffdf89', edge = palette?.shadow || '#33200e';
  const signature = [ink, edge, ...lines.map(line => line.key)].join('|');
  if (current.preview?.parent !== host || current.preview.destroyed) {
    current.preview?.destroy();
    const preview = current.preview = new Sprite();
    preview.name = 'sgs-xushao-lines';
    preview.mouseEnabled = false;
    host.addChild(preview);
  } else if (current.signature === signature) return;
  const g = current.preview.graphics;
  g.clear();
  for (const { cells } of lines) {
    const start = win.items[cells[0]], end = win.items[cells[cells.length - 1]];
    const vertical = cells[1] - cells[0] === SIDE;
    const dx = vertical ? 7 : start.width / 2, dy = vertical ? start.height / 2 : start.height - 6;
    const x = start.x + dx, y = start.y + dy, toX = end.x + dx, toY = end.y + dy;
    if (![x, y, toX, toY].every(Number.isFinite)) continue;
    g.drawLine(x, y, toX, toY, edge, 4);
    g.drawLine(x, y, toX, toY, ink, 2);
    g.drawCircle(x, y, 3.5, ink, edge, 1);
    g.drawPoly(toX, toY, vertical ? [-4, -4, 4, -4, 0, 5] : [-4, -4, -4, 4, 5, 0], ink, edge, 1);
  }
  current.signature = signature;
}

export function createXushaoAssist(ctx, activeScene) {
  // The native window allocates a new WordsStr for every board, even on reuse.
  const submissionsByBoard = new WeakMap();
  let current = null;
  function cancelTimer() {
    current?.cancel?.();
    if (current) current.cancel = null;
  }
  function clear() {
    cancelTimer();
    current?.restore?.();
    current?.preview?.destroy();
    current = null;
  }
  function attach(win) {
    clear();
    const words = win.WordsStr;
    let board = submissionsByBoard.get(words);
    if (!board) {
      board = { attempted: new Set(), awaiting: new Set() };
      submissionsByBoard.set(words, board);
    }
    const view = current = { win, words, board };
    if (typeof win.checkSelectIds === 'function' && ctx.scope?.patch) {
      // A complete manual drag can start and finish between two ticks.
      // Native checkSelectIds clears a successful match before the reply.
      view.restore = ctx.scope.patch(win, 'checkSelectIds', original => function (...args) {
        if (current !== view || this.WordsStr !== words || view.automatic) return original.apply(this, args);
        cancelTimer();
        const selected = this.selectIds.slice();
        const result = original.apply(this, args);
        if (selected.length && !this.selectIds.length) {
          for (const cell of selected) board.awaiting.add(cell);
        }
        return result;
      });
    }
  }
  function update(scene) {
    const win = ownBoard(ctx, scene);
    if (!win) { clear(); return; }
    if (current?.win !== win || current.words !== win.WordsStr) attach(win);
    const view = current, { board, words } = view;
    const lines = availableLines(win);
    showLines(ctx, view, lines);
    if (win.isDraging || win.selectIds.length || !lines.length) { cancelTimer(); return; }
    for (const index of board.awaiting) if (!win.matchedIds.includes(index)) return;
    board.awaiting.clear();
    if (view.cancel || !lines.some(line => !board.attempted.has(line.key))) return;
    const timer = setTimeout(() => {
      if (current !== view) return;
      cancelTimer();
      try {
        if (ownBoard(ctx, activeScene()) !== win || win.WordsStr !== words) { clear(); return; }
        if (win.isDraging || win.selectIds.length || board.awaiting.size) return;
        const line = availableLines(win).find(line => !board.attempted.has(line.key));
        if (!line) return;
        // The native match handler clears the drag on the final letter. Let
        // mouse-up finish its normal cleanup, including the progress display.
        board.attempted.add(line.key);
        for (const index of line.cells) board.awaiting.add(index);
        view.automatic = true;
        win.onItemDragStart(line.cells[0]);
        for (const index of line.cells.slice(1)) win.onItemMouseIn(index);
        if (!win.destroyed) win.onItemDragEnd(line.cells[line.cells.length - 1]);
        update(activeScene());
      } catch (error) { ctx.reportError?.(error); }
      finally { view.automatic = false; }
    }, 1000 + Math.floor(Math.random() * 2001));
    const cancel = () => clearTimeout(timer);
    view.cancel = ctx.scope?.add(cancel) ?? cancel;
  }
  function onWindow(event) {
    if ((event?.WindowName ?? event) !== 'PingJianWindow') return;
    try { update(activeScene()); } catch (error) { ctx.reportError?.(error); }
  }
  return { clear, update, onWindow };
}
