import { integer } from './model.js';

// Compute labels from all visible items once, including unknown balances.
// A shared four-digit suffix needs the full ID on both colliding rows.
export function itemNumbers(items) {
  const groups = new Map(), seen = new Set(), labels = new Map();
  for (const row of items) {
    const id = Number(row.ID);
    if (!integer(id) || !id || seen.has(id)) continue;
    seen.add(id);
    let group = groups.get(row.name);
    if (!group) groups.set(row.name, group = new Map());
    const tail = String(id).slice(-4);
    if (!group.has(tail)) group.set(tail, []);
    group.get(tail).push(id);
  }
  for (const [name, group] of groups) {
    for (const [tail, members] of group) {
      if (name !== '如意结' && group.size === 1 && members.length === 1) continue;
      for (const id of members) labels.set(id, members.length > 1 ? String(id) : tail);
    }
  }
  return labels;
}

// Moving a focused input with insertBefore blurs it. Move only its siblings,
// and leave an already ordered list untouched on normal balance refreshes.
export function orderRows(container, rows) {
  let next = null;
  for (let index = rows.length - 1; index >= 0; index--) {
    const row = rows[index];
    if (row.parentNode !== container || (row.nextElementSibling !== next && !row.matches(':focus-within'))) {
      container.insertBefore(row, next);
    }
    next = row;
  }
}

export function signedChange(value, format) {
  if (!Number.isSafeInteger(value)) return '未知';
  return value === 0 ? '0' : (value > 0 ? '+' : '−') + format(Math.abs(value));
}

// A reported positive flow is an observation even during a partial session.
// A zero from a missing session, balance or pending read is not evidence.
export function showFlow(node, direction, amount, zeroKnown, format) {
  const income = direction === 'income';
  const state = !integer(amount) || (!amount && !zeroKnown) ? 'unknown' : amount ? 'observed' : 'zero';
  const value = state === 'unknown' ? '未知' : signedChange(income ? amount : -amount, format);
  const text = (income ? '收入 ' : '消耗 ') + value;
  if (node.textContent !== text) node.textContent = text;
  if (node.dataset.flowState !== state) node.dataset.flowState = state;
}
