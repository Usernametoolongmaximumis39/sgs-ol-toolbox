import { orderRows } from './asset-display.js';

// A ledger update can insert newer entries above the one under review.
// Reuse the existing disclosure for this account and visible page only.
function anchor(root, list) {
  const bounds = root.getBoundingClientRect(), focus = root.getRootNode().activeElement;
  const visible = node => {
    const box = node.getBoundingClientRect();
    return box.bottom > bounds.top && box.top < bounds.bottom;
  };
  if (focus && list.contains(focus) && visible(focus)) return focus;
  if (root.scrollTop <= 0) return;
  const opened = [...list.querySelectorAll('details[open]')].find(visible);
  if (opened) return opened;
  if (list.getBoundingClientRect().top <= bounds.top) return [...list.children].find(visible);
}

export function logRows(root, list, el) {
  let owner, entries = new Map();
  return function prepare(account, automatic) {
    const keep = !!account && automatic && owner === account;
    const previous = keep ? entries : new Map();
    const line = keep && anchor(root, list);
    const top = line ? line.getBoundingClientRect().top : 0;
    owner = account;
    entries = new Map();
    return (rows, paint) => {
      const order = new Set();
      for (const row of rows) {
        let entry = row.id && previous.get(row.id);
        if (!entry) {
          const article = el('article', 'row'), details = el('details'), raw = el('p');
          details.append(el('summary', '', '具体日志 · 物品 ID 与记录详情'), raw);
          article.append(details);
          entry = {article, details, raw};
        }
        previous.delete(row.id);
        const payload = JSON.stringify(row, null, 2);
        if (payload !== entry.raw.textContent) {
          // Corrections update the visible text, not the keyboard target.
          const content = list.ownerDocument.createDocumentFragment();
          paint(content, row);
          while (entry.details.previousSibling) entry.details.previousSibling.remove();
          entry.details.before(content);
          entry.raw.textContent = payload;
        }
        order.add(entry.article);
        entries.set(row.id, entry);
      }
      for (const old of [...list.children]) if (!order.has(old)) old.remove();
      orderRows(list, [...order]);
      if (!order.size) list.append(el('p', 'empty', '没有符合筛选条件的日志'));
      if (line && list.contains(line)) root.scrollTop += line.getBoundingClientRect().top - top;
    };
  };
}
