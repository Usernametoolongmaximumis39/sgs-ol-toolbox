import { heroCatalog } from '../../shared/table-journal.js';
import { watchOutcome } from '../../shared/session-outcome.js';
import { accountStore, check } from '../../shared/field-panel.js';

const empty = () => ({ pairs: {}, goal: null });
function validate(data) {
  check(data.pairs && typeof data.pairs === 'object' && !Array.isArray(data.pairs));
  for (const [key, row] of Object.entries(data.pairs)) {
    check(/^[1-9][0-9]*-[1-9][0-9]*$/.test(key) && Number.isSafeInteger(row.games) &&
      Number.isSafeInteger(row.wins) && row.games >= row.wins && row.wins >= 0);
  }
  const g = data.goal;
  if (g) check(typeof g.name === 'string' && g.name.length <= 32 && Number.isSafeInteger(g.target) &&
    g.target > 0 && g.target <= 9999 && Number.isSafeInteger(g.wins) && g.wins >= 0);
  return data;
}

export function credit(data, s, won, lookup) {
  const mine = new Set((s.heroes[s.self] || []).filter(Boolean));
  const others = new Set(Object.entries(s.heroes).filter(([seat]) => Number(seat) !== s.self)
    .flatMap(([, ids]) => ids.filter(Boolean)));
  const pairs = { ...data.pairs };
  for (const a of mine) for (const b of others) {
    const key = a + '-' + b;
    const old = pairs[key] || { games: 0, wins: 0 };
    pairs[key] = { games: old.games + 1, wins: old.wins + Number(won) };
  }
  let goal = data.goal;
  if (won && goal && [...mine].some(id => goal.name === lookup(id).label || goal.name === '#' + id)) {
    goal = { ...goal, wins: goal.wins + 1 };
  }
  return { pairs, goal };
}

export function track(ctx) {
  const store = accountStore(ctx, 'companions', empty, validate);
  const lookup = heroCatalog(ctx), views = new Set();
  const refresh = () => views.forEach(draw => draw());
  let owner, pending;
  ctx.subscribe((s, event) => {
    if (event.payload?.isSend) return;
    if (event.type === 'ClientLoginRep') pending = String(event.payload.userID ?? '');
    if (pending && event.type === 'toolbox:snapshot' && String(ctx.game.getLoginAccount?.()?.id) === pending) {
      store.login({ type: 'ClientLoginRep', payload: { userID: pending } });
      pending = null;
      refresh();
    }
    if (store.login(event)) { owner = null; refresh(); }
    if (event.type === 'MsgGamePlayCardNtf') owner = store.id;
    if (s.partial || s.viewer || event.type === 'ClientLoginRep') owner = null;
  });
  watchOutcome(ctx, (s, result) => {
    if (owner && store.id === owner && store.save(credit(store.value, s, result === '胜', lookup))) refresh();
    owner = null;
  }, () => { owner = null; });

  return (ui, getOwner) => {
    const { el, button, input } = ui;
    const box = el('details', 'sgs-fold');
    const name = input('精确武将名或 #编号'), count = input('目标胜场', 'number');
    count.min = '1'; count.max = '9999'; name.maxLength = 32;
    name.placeholder = '精确武将名或 #编号';
    const status = el('p'), rows = el('div');
    let revision, visible = 12;
    const save = button('设定目标', 'check', () => {
      const text = name.value.trim(), target = Number(count.value);
      if (!text || !Number.isInteger(target) || target < 1 || target > 9999) return ctx.notify('请填写武将名与 1–9999 的整数胜场。');
      if (!store.id || String(getOwner()) !== store.id) return;
      const wins = store.value.goal?.name === text ? store.value.goal.wins : 0;
      if (store.save({ ...store.value, goal: { name: text, target, wins } }, revision)) refresh();
    });
    const more = button('更多同场记录', 'chevron', () => { visible += 12; draw(); });
    box.append(el('summary', '', '同场记录与胜场目标'), el('p', 'muted',
      '本机自定目标。断线重连或中途加入局跳过不计。标、界、谋等版本按精确名称区分，可填 #编号。更换目标武将从零开始。'),
      name, el('span', 'muted', '目标胜场'), count, save, status, el('p', 'muted',
      '仅统计启用后完整结算时已亮明的武将。双将分别记功，同场含敌我，胜场按本人结果统计。'), rows, more);
    function draw() {
      const ready = store.id && String(getOwner()) === store.id;
      if (revision !== store.revision || !ready) {
        revision = store.revision;
        name.value = ''; count.value = '3'; visible = 12;
      }
      save.disabled = name.disabled = count.disabled = !ready;
      const { pairs, goal } = store.value;
      status.textContent = !ready ? '等待账号确认' : goal ? goal.name + ' · ' + goal.wins + ' / ' + goal.target + ' 胜' : '尚未设定';
      const list = ready ? Object.entries(pairs).sort((a,b) => b[1].games - a[1].games) : [];
      more.hidden = list.length <= visible;
      rows.replaceChildren(...list.slice(0,visible).map(([key, row]) =>
        el('p', '', key.split('-').map(id => lookup(Number(id)).label).join(' × ') +
          ' · ' + row.wins + ' 胜 / 共同出场 ' + row.games + ' 局')));
    }
    views.add(draw);
    return { box, draw, dispose: () => views.delete(draw) };
  };
}
