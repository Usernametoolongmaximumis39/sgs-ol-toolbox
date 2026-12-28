import { BETA } from './distribution.js';

const FEEDBACK_URL = 'https://redeem.3gs.xyz/feedback';
const TOKEN = /^[a-f0-9]{64}$/;

export function feedbackAccountId(value) {
  return typeof value === 'string' && /^[1-9][0-9]{0,31}$/.test(value) ? value : '';
}

export function feedbackRandomId(win, size) {
  return Array.from(win.crypto.getRandomValues(new Uint8Array(size)), byte => byte.toString(16).padStart(2, '0')).join('');
}

export const UPDATE_FEEDBACK = '请先复制反馈内容，更新工具箱至最新版并重新打开游戏后再提交。';

export async function checkFeedbackVersion(post, version) {
  try {
    const { body, status } = await post('');
    if (status === 200 && /^\d+\.\d+\.\d+$/.test(body?.latest)) {
      return version.split('-')[0] === body.latest ? '' : UPDATE_FEEDBACK;
    }
  } catch {}
  return '暂时无法核对工具箱版本，未提交。请稍后重试。';
}

export async function postFeedback(win, scope, path, data, controller = new win.AbortController()) {
  const timeout = win.setTimeout(() => controller.abort(), BETA && data?.files?.length ? 120000 : 10000);
  const release = scope.add(() => { win.clearTimeout(timeout); controller.abort(); });
  try {
    const response = await win.fetch(FEEDBACK_URL + path, {
      ...(data === undefined ? { method: 'GET', cache: 'no-store' }
        : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }),
      credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal: controller.signal,
    });
    return { status: response.status, body: response.ok ? await response.json() : null };
  } finally { release(); }
}

// Beta renewal keeps its own mailbox and delivery cursor. Web tickets use the
// regular reply service even if the player is running the beta client.
export function createFeedbackInbox(options) {
  const { win, scope, getAccount, onChange, onUnread, settings } = options;
  const webPost = options.webPost || ((path, data, controller) => postFeedback(win, scope, path, data, controller));
  const entries = [];
  let combined;
  const changed = index => entry => {
    entries[index] = entry;
    if (combined?.account !== entry.account) combined = { account: entry.account };
    combined.mailboxes = [];
    combined.items = [];
    combined.unread = false;
    for (const part of entries) {
      if (!part || part.account !== entry.account) continue;
      const offset = combined.mailboxes.length;
      combined.mailboxes.push(...part.mailboxes);
      combined.items.push(...part.items.map(item => ({ ...item, mailbox: item.mailbox + offset })));
      combined.unread ||= part.unread;
    }
    combined.items.sort((a,b) => a.repliedAt - b.repliedAt);
    onChange(combined);
  };
  const primary = createMailbox({ ...options, onChange: changed(0) });
  const storage = options.storage || settings.namespace('feedback-inbox-beta');
  const web = BETA ? createMailbox({ win, scope, getAccount, onChange: changed(1), onUnread, post: webPost,
    storage: {
      get: (key,...args) => storage.get('web-' + key,...args),
      set: (key,...args) => storage.set('web-' + key,...args),
    } }) : primary;
  const all = BETA ? [primary,web] : [primary];
  scope.interval(() => { for (const box of all) box.refresh(); }, 60000);
  return {
    tokenFor: primary.tokenFor, webToken: web.tokenFor,
    check(ready) { for (const box of all) box.check(ready); },
    refresh() { web.refresh(); },
    markRead() { for (const box of all) box.markRead(); },
  };
}

function createMailbox({ win, settings, scope, getAccount, onChange, onUnread,
  storage = settings.namespace(BETA ? 'feedback-inbox-beta' : 'feedback-inbox'),
  post = (path, data, controller) => postFeedback(win, scope, BETA ? '/beta'+path : path, data, controller) }) {
  const currentAccount = () => feedbackAccountId(getAccount()?.id);
  const readToken = async (key, account) => {
    const token = await storage.get(`token:${key}`, null, account);
    return typeof token === 'string' && TOKEN.test(token) ? token : null;
  };
  const receipts = new Map();
  const received = async (key, account) => {
    const saved = await storage.get(`seen:${key}`, 0, account);
    return Math.max(receipts.get(key) ?? 0, Number.isSafeInteger(saved) ? saved : 0);
  };
  let session;

  async function load(entry) {
    entry.request = new win.AbortController();
    try {
      const mailboxes = await Promise.all([entry.account, 'guest'].map(async key => ({ key, token: await readToken(key, entry.account) })));
      if (scope.closed || entry !== session || currentAccount() !== entry.account) return;
      const active = mailboxes.filter(({ token }) => token);
      if (!active.length) return;
      // A new binding can insert an account mailbox before the guest mailbox.
      const prior = entry.mailboxes;
      entry.items = entry.items.map(item => ({ ...item, mailbox: active.findIndex(box => box.key === prior[item.mailbox]?.key) }));
      entry.mailboxes = active;
      const confirmed = await Promise.all(entry.mailboxes.map(({ key }) => received(key, entry.account)));
      if (scope.closed || entry !== session || currentAccount() !== entry.account) return;
      const { status, body } = await post('/replies', { tokens: entry.mailboxes.map(({ token }) => token), received: confirmed }, entry.request);
      if (scope.closed || entry !== session || currentAccount() !== entry.account) return;
      if (status !== 200 || !Array.isArray(body?.items)) return;
      const latest = confirmed.slice();
      const items = body.items.filter(item => {
        const slot = item?.mailbox;
        if (!Number.isInteger(slot) || !entry.mailboxes[slot] || !Number.isSafeInteger(item.sequence)
            || item.sequence <= confirmed[slot] || !Number.isSafeInteger(item.repliedAt) || item.repliedAt <= 0
            || item.repliedAt > 8640000000000 || typeof item.reply !== 'string' || !item.reply.length
            || typeof item.message !== 'string') return false;
        latest[slot] = Math.max(latest[slot], item.sequence);
        return true;
      });
      // Remember delivery as soon as the session can show the replies. Opening the
      // panel only clears the badge. The next poll acknowledges the delivery.
      entry.mailboxes.forEach(({ key }, index) => {
        if (latest[index] === confirmed[index]) return;
        receipts.set(key, latest[index]);
        try { void Promise.resolve(storage.set(`seen:${key}`, latest[index], entry.account)).catch(() => {}); }
        catch { /* This tab still remembers delivery. */ }
      });
      if (!items.length) return;
      entry.items = [...entry.items,...items];
      entry.unread = true;
      onChange(entry);
      if (entry.unread) onUnread();
    } catch {
      // No acknowledgement was recorded. A later login can try again.
    } finally {
      entry.request = null;
      if (entry.again && entry === session && !scope.closed) {
        entry.again = false;
        void load(entry);
      }
    }
  }

  function check(ready = true) {
    if (scope.closed) return;
    const account = ready ? currentAccount() : '';
    if (session?.account === account) return;
    session?.request?.abort();
    session = { account, items: [], unread: false, mailboxes: [] };
    onChange(session);
    if (account) void load(session);
  }

  return {
    check,
    refresh() {
      if (!session?.account || scope.closed || session.account !== currentAccount()) return;
      if (session.request) session.again = true;
      else void load(session);
    },
    async tokenFor(account) {
      const key = account || 'guest';
      try {
        const token = await readToken(key, account || '');
        if (token) return token;
        await storage.set(`token:${key}`, feedbackRandomId(win, 32), account || '');
        return await readToken(key, account || '');
      } catch { return null; }
    },
    markRead() {
      if (!session?.unread || currentAccount() !== session.account) return;
      session.unread = false;
      onChange(session);
    },
  };
}
