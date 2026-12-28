import { read } from '../shared/safe-read.js';

// Only caller-supplied, known field names are examined. Never enumerate a
// game model: there may be private information or getters with side effects.
export function first(object, ...keys) {
  if (object == null) return;
  for (const key of keys) {
    const value = read(() => object[key]);
    if (value != null) return value;
  }
}
export const list = (value, max = 128) =>
  Array.isArray(value) || (ArrayBuffer.isView(value) && !(value instanceof DataView))
    ? Array.from(value.slice(0, max)) : [];
export function number(value, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^-?\d{1,16}$/.test(value))) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= minimum && n <= maximum ? n : null;
}
export const seatNumber = value => number(value, 0, 254);
export function text(value, max = 100) {
  if (!['string', 'number'].includes(typeof value)) return '';
  return String(value).slice(0, 2048).replace(/<[^>]*>/g, '').replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, max);
}
export function identifier(value) {
  if (typeof value === 'number' && !Number.isSafeInteger(value)) return null;
  const id = text(value, 96);
  return /^[a-zA-Z0-9_-]{1,90}$/.test(id) && id !== '0' ? id : null;
}
export function visible(node) {
  if (!node) return false;
  for (let n = node, i = 0; n && i < 32; i++, n = n.parent) {
    if (n.destroyed || n.visible === false || n._visible === false || n.isClosing || n.closeing ||
        n.displayedInStage === false || n.renderVisible === false || n.alpha === 0) return false;
  }
  return true;
}
export const controlEnabled = node => visible(node) && !node.disabled && node.enabled !== false && node._enabled !== false;
export const named = node => text(first(node, 'SceneName', 'sceneName', 'name') || node?.constructor?.name);
export const selected = node => !!(node?.selected || node?.Selected || node?.Card?.Selected || node?.Skill?.Selected);
export const cardId = card => number(typeof card === 'object'
  ? first(card, 'CardId', 'CardID', 'ID', 'Id', 'cardId', 'id') : card, 1);
export function cardView(game, item) {
  const card = item?.Card || item?.card || item;
  if (!card || card.IsHide || card.isHide || item.IsHide || item.isHide) return { hidden: true };
  const id = cardId(card);
  if (!id) return { hidden: true };
  const meta = read(() => game.getCardMeta(id));
  return {
    id, name: text(first(card, 'CardName', 'Name', 'name') || meta?.name) || null,
    suit: number(first(card, 'FlowerOnSeat', 'CardFlower', 'suit') ?? meta?.suit, 1, 4),
    point: number(first(card, 'CardNumber', 'number') ?? meta?.number, 1, 13),
  };
}
export function simulated(win) {
  return !!win?.__SGS_TOOLBOX_DEMO__ && ['localhost', '127.0.0.1', '[::1]'].includes(win.location?.hostname);
}
export function nonce(win, bytes = 12) {
  return Array.from(win.crypto.getRandomValues(new Uint8Array(bytes)), n => n.toString(16).padStart(2, '0')).join('');
}
