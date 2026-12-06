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

function nextLine(win, attempted) {
  if (win.isDraging || win.selectIds.length) return null;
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
      const key = `${spell}:${start}:${end}`;
      if (attempted.has(key)) continue;
      const cells = chars.map((_, i) => start + i * step);
      if (cells.every((index, i) => available[index] && win.gridSkillIdArr[index] === spell && win.WordsStr[index] === chars[i])) {
        return { key, cells };
      }
    }
  }
  return null;
}

export function createXushaoAssist(ctx, activeScene) {
  // The native window allocates a new WordsStr for every board, even on reuse.
  const submissionsByBoard = new WeakMap();
  let pending = null;
  function clear() {
    if (pending) clearTimeout(pending.timer);
    pending = null;
  }
  function update(scene) {
    const win = ownBoard(ctx, scene);
    if (!win || win.isDraging || win.selectIds.length) { clear(); return; }
    const words = win.WordsStr;
    if (pending?.win === win && pending.words === words) return;
    clear();
    let board = submissionsByBoard.get(words);
    if (!board) {
      board = { attempted: new Set(), awaiting: null };
      submissionsByBoard.set(words, board);
    }
    // The game updates matchedIds when it confirms a completed line.
    if (board.awaiting) {
      if (!board.awaiting.every(index => win.matchedIds.includes(index))) return;
      board.awaiting = null;
    }
    if (!nextLine(win, board.attempted)) return;
    const timer = setTimeout(() => {
      pending = null;
      try {
        if (ownBoard(ctx, activeScene()) !== win || win.WordsStr !== words) return;
        const line = nextLine(win, board.attempted);
        if (!line) return;
        // The native match handler clears the drag on the final letter. Let
        // mouse-up finish its normal cleanup, including the progress display.
        board.attempted.add(line.key);
        board.awaiting = line.cells;
        win.onItemDragStart(line.cells[0]);
        for (const index of line.cells.slice(1)) win.onItemMouseIn(index);
        if (!win.destroyed) win.onItemDragEnd(line.cells[line.cells.length - 1]);
        update(activeScene());
      } catch (error) { ctx.reportError?.(error); }
    }, 1000 + Math.floor(Math.random() * 2001));
    pending = { win, words, timer };
  }
  return { clear, update };
}
