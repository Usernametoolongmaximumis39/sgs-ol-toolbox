import { spendReason } from './permissions.js';

// Account-owned opt-ins and a durable send journal. Never infer success from a send.
export const LANDLORD_BEAN = 9030201;
export const SILVER = 100011;
export const GUILD_TOKEN = 100019;
export const EXCHANGE_DELAY = 5000;
const natural = n => Number.isSafeInteger(n) && n >= 0;
export const exchangeEligible = row => !!row && Number.isSafeInteger(row.id) && row.id > 0
  && [1, 2, 3].includes(row.period) && natural(row.limit) && row.limit > 0
  && natural(row.price) && row.price > 0 && natural(row.bought) && row.bought < row.limit
  && row.owned === false && row.unlocked === true;

export function createExchangeController({ adapter, settings, grants, now = () => Date.now(), enabled = () => true }) {
  const currency = adapter.currency ?? LANDLORD_BEAN;
  const silver = currency === SILVER, guild = currency === GUILD_TOKEN;
  const unit = guild ? '公会令牌' : silver ? '银两' : '地主豆';
  const hint = '可在斗地主商店、银两道具页或公会令牌商店选择自动兑换';
  let owner = '', day = '', data = {}, countdown = null, status = hint, stopped = false;
  const key = () => `account:${owner}:${guild ? 'guild-exchange' : silver ? 'silver-exchange' : 'shop-exchange'}`;
  const save = () => settings.set(key(), data);
  function sync(reload = false) {
    const next = adapter.account(), nextDay = adapter.day();
    if (owner !== next) {
      owner = next; reload = true;
      countdown = null; day = ''; adapter.invalidate();
    }
    // Another window can cancel an opt-in or record a send during our countdown.
    // Refresh on business operations, not once per rendered shop item.
    if (reload) data = { selected: [], wait: {}, journal: {}, ...(owner ? settings.get(key(), {}) : {}) };
    if (day !== nextDay) { day = nextDay; countdown = null; adapter.invalidate(); }
    return !!owner && !!day;
  }
  function selected(id) { return sync() && data.selected.includes(id); }
  function toggle(id, value) {
    if (stopped || !sync(true)) return;
    data.selected = data.selected.filter(item => item !== id);
    if (value) data.selected.push(id);
    if (value) grants?.retry('spend');
    // Deselecting never erases an unresolved purchase journal.
    delete data.wait[id]; save(); countdown = null;
    adapter.invalidate(); tick();
  }
  function tick() {
    if (stopped || !sync(true)) { countdown = null; return; }
    if (!enabled()) { countdown = null; status = '商店自动兑换已暂停'; return; }
    if (!data.selected.length) { countdown = null; status = hint; return; }
    const snapshot = adapter.readSelection
      ? adapter.readSelection([...data.selected, ...Object.keys(data.journal).map(Number)], reply)
      : adapter.snapshot();
    if (!snapshot?.ready || snapshot.currency !== currency || !natural(snapshot.balance)) {
      countdown = null; status = `等待${unit}商店及限购数据`; return;
    }
    const { balance, rows } = snapshot;
    // A sent request blocks all subsequent purchases until both limit and balance settle.
    for (const [id, attempt] of Object.entries(data.journal)) {
      const row = rows.find(item => String(item.id) === id);
      const settled = row ? row.bought >= attempt.bought + attempt.count : currency === LANDLORD_BEAN && attempt.confirmed === true;
      if (settled && (currency === LANDLORD_BEAN ? balance !== attempt.balance : balance < attempt.balance)) {
        delete data.journal[id]; save();
      } else if (attempt.day !== day) {
        // Fresh daily limit data permits a new day, never a same-day blind resend.
        delete data.journal[id]; save();
      } else {
        countdown = null; status = '等待兑换结果与余额同步，暂不重复购买'; return;
      }
    }
    let candidate;
    for (const id of data.selected) {
      const row = rows.find(item => item.id === id);
      if (!exchangeEligible(row)) continue;
      const wait = data.wait[id];
      if (wait && wait.balance === balance) continue;
      if (wait) { delete data.wait[id]; save(); }
      const count = Math.min(row.limit - row.bought, Math.floor(balance / row.price), row.maxPerBuy ?? Infinity);
      if (!count) { data.wait[id] = { balance }; save(); continue; }
      candidate = { ...row, count, balance, day }; break;
    }
    if (!candidate) {
      countdown = null;
      const pending = silver && data.selected.some(id => !natural(rows.find(row => row.id === id)?.bought));
      status = pending ? '等待银两商品及限购数据' : `已达限购上限或等待${unit}余额变化`;
      return;
    }
    if (grants && !grants.has('spend')) {
      // The next tick starts a fresh five-second countdown after consent.
      countdown = null;
      void grants.request('spend', `商店自动兑换会扣除${unit}。` + spendReason);
      status = grants.blocked('spend') ? '未获得消费与道具权限，已暂停兑换' : '等待消费与道具权限';
      return;
    }
    const fingerprint = row => JSON.stringify([row.id, row.price, row.bought, row.limit, row.period, row.interval, row.count, row.balance, row.day]);
    if (!countdown || fingerprint(countdown) !== fingerprint(candidate)) {
      countdown = { ...candidate, until: now() + EXCHANGE_DELAY };
    }
    const seconds = Math.max(0, Math.ceil((countdown.until - now()) / 1000));
    status = `${candidate.name || '所选商品'} ×${candidate.count} · ${seconds} 秒后兑换（消耗 ${candidate.count * candidate.price} ${unit}）`;
    if (seconds) return;
    // Re-read at expiry; adapter.buy also checks identity, currency, price and count.
    const attempt = { ...candidate }, expectedOwner = owner;
    countdown = null;
    try {
      adapter.buy(attempt, () => {
        if (stopped || grants?.has('spend') === false || !sync(true) || owner !== expectedOwner || day !== attempt.day ||
            !enabled() || !data.selected.includes(attempt.id) || Object.keys(data.journal).length ||
            data.wait[attempt.id]?.balance === attempt.balance) throw new Error('兑换条件已变化');
        data.journal[attempt.id] = attempt;
        try { save(); }
        catch (error) { delete data.journal[attempt.id]; throw error; }
      });
      if (data.journal[attempt.id]) status = '已提交兑换，等待游戏确认';
    } catch {
      status = data.journal[attempt.id] ? '兑换未确认，等待商店重新同步' : '兑换条件已变化，等待商店重新同步';
    }
  }
  function reply(id, result) {
    if (stopped || !natural(id) || !Number.isInteger(result) || !sync(true)) return;
    const attempt = data.journal[id];
    if (!attempt || attempt.day !== day || attempt.confirmed) return;
    if (result === 0) {
      data.journal[id].confirmed = true; save();
    } else {
      const balance = adapter.snapshot()?.balance;
      data.wait[id] = { balance: natural(balance) ? balance : data.journal[id].balance };
      delete data.journal[id]; save(); status = `兑换失败，等待${unit}余额变化`;
    }
    tick();
  }
  return { tick, toggle, selected, reply,
    view() { sync(); return { active: !!data.selected?.length, status, countdown: countdown ? { ...countdown, seconds: Math.max(0, Math.ceil((countdown.until - now()) / 1000)) } : null }; },
    stop() { stopped = true; countdown = null; },
  };
}
