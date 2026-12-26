import { openDesk, node, number, timestamp, clock, download } from './desk.js';
import { balanceWorkbook } from './excel.js';

const byId = id => document.getElementById(id);
const elements = Object.fromEntries(['sync-time', 'account', 'account-search', 'reload', 'balances'].map(id => [id, byId(id)]));
const view = new URLSearchParams(location.search).get('view');
if (view) elements['account-search'].hidden = true;
let current, expiryTimer;
const saveBalances = byId('save-balances'), fold = byId('fold-balances');
const accountLabel = () => elements.account.selectedOptions[0]?.textContent || '当前账号';
let visible = [];
fold.onclick = () => {
  const hidden = elements.balances.hidden = !elements.balances.hidden;
  fold.textContent = hidden ? '展开余额' : '收起余额';
  fold.setAttribute('aria-expanded', String(!hidden));
};
saveBalances.onclick = async () => {
  const snapshot = visible;
  const balances = snapshot.filter(row => !row.expiresAt || row.expiresAt > Date.now());
  if (!balances.length) return;
  saveBalances.disabled = true;
  try {
    const blob = await balanceWorkbook(balances, accountLabel());
    if (visible === snapshot) download(blob, '重要物品余额.xlsx');
  } catch (error) {
    if (visible === snapshot) {
      byId('error').textContent = '余额导出失败 · ' + error.message;
      byId('error').hidden = false;
    }
  } finally { if (visible === snapshot) saveBalances.disabled = false; }
};

const balanceIconRoot = 'https://web.sanguosha.com//220/miniGame/release/laya2/res/runtime/m/shop/GiveBuy/';
// PicID values from the game's goods table. The active 如意结 variants share artwork.
const balanceIconIds = new Map([
  ['元宝', 70], ['传世玉玺', 33059], ['祈福灯', 80042], ['绘卷毛笔', 33414],
  ['秘钥', 33747], ['密钥', 33747], ['玉玺碎片', 33424], ['如意结', 33700],
]);
function balance(row) {
  const card = node('div', undefined, 'balance');
  const name = node('span', undefined, 'balance-name');
  name.append(node('span', row.name));
  if (row.name === '如意结') name.append(node('small', row.id, 'balance-id'));
  name.title = `物品 ID ${row.id}`;
  card.append(name, node('strong', number.format(row.count)), timestamp(row.at));
  const iconId = balanceIconIds.get(row.name);
  if (iconId) {
    const image = node('img', undefined, 'balance-icon');
    image.alt = '';
    image.decoding = 'async';
    image.addEventListener('error', () => { image.hidden = true; }, { once: true });
    image.src = `${balanceIconRoot}${iconId}.png`;
    card.append(image);
  }
  if (row.review) card.append(node('small', '同时间数量不一致 · 待核对', 'balance-review'));
  return card;
}

function arrangeBalances(cards, resizing = false) {
  const grid = elements.balances;
  const gap = parseFloat(getComputedStyle(grid).columnGap);
  const capacity = Math.max(1, Math.floor((grid.getBoundingClientRect().width + gap) / (130 + gap)));
  const rowCount = Math.min(cards.length, Math.max(grid.clientWidth >= 1220 ? 1 : 2, Math.ceil(cards.length / capacity)));
  if (resizing && grid.childElementCount === rowCount) return;
  const perRow = Math.floor(cards.length / rowCount), extra = cards.length % rowCount;
  let start = 0;
  const rows = Array.from({ length: rowCount }, (_, index) => {
    const group = node('div', undefined, 'balance-row');
    const end = start + perRow + Number(index < extra);
    group.append(...cards.slice(start, end));
    start = end;
    return group;
  });
  grid.replaceChildren(...rows);
}

function drawBalances(rows) {
  clearTimeout(expiryTimer);
  const now = Date.now(), available = rows.filter(row => !row.expiresAt || row.expiresAt > now);
  visible = available;
  saveBalances.disabled = !available.length;
  if (available.length) arrangeBalances(available.map(balance));
  else elements.balances.replaceChildren(node('p', '暂无已观察的数量', 'muted'));
  const next = Math.min(Infinity, ...available.flatMap(row => row.expiresAt ? [row.expiresAt] : []));
  if (Number.isFinite(next)) expiryTimer = setTimeout(() => drawBalances(available), Math.min(next - now, 2147483647));
}

new ResizeObserver(() => {
  const cards = [...elements.balances.querySelectorAll('.balance')];
  if (cards.length) arrangeBalances(cards, true);
}).observe(elements.balances);

function draw(data) {
  current = data.account;

  elements.account.replaceChildren(...data.accounts.map(row => new Option(row.label, row.key)));
  if (current) elements.account.value = current;
  elements.account.parentElement.hidden = data.accounts.length === 0;
  elements['sync-time'].textContent = !data.accounts.length && elements['account-search'].value.trim() ? '没有匹配的账号'
    : data.updatedAt ? `上次账本同步 ${clock.format(data.updatedAt)}` : '暂无账本同步记录';
  drawBalances(data.balances);
}
async function read(query, signal) {
  const response = await fetch('/ledger/read' + (view ? '?view=' + encodeURIComponent(view) : ''), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal, cache: 'no-store',
    body: JSON.stringify({ ...query, account: current || undefined, accountQuery: elements['account-search'].value }),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}
const desk = openDesk({ read, draw, privateView: true, label: accountLabel });

function changeAccount(account, debounce) {
  current = account;
  clearTimeout(expiryTimer);
  visible = [];
  saveBalances.disabled = true;
  elements.balances.replaceChildren();
  elements['sync-time'].textContent = '正在读取本机记录…';
  if (!current) elements.account.replaceChildren();
  desk.reload({ resetPage: true, debounce });
}
elements.account.addEventListener('change', () => changeAccount(elements.account.value));
elements['account-search'].addEventListener('input', () => changeAccount(null, true));
elements.reload.addEventListener('click', () => desk.reload());
