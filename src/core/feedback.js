const FEEDBACK_URL = 'https://redeem.3gs.xyz/feedback';
const TOKEN = /^[a-f0-9]{64}$/;

export function feedbackAccountId(value) {
  return typeof value === 'string' && /^[1-9][0-9]{0,31}$/.test(value) ? value : '';
}

export function feedbackRandomId(win, size) {
  return Array.from(win.crypto.getRandomValues(new Uint8Array(size)), byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function postFeedback(win, scope, path, data, controller = new win.AbortController()) {
  const timeout = win.setTimeout(() => controller.abort(), 10000);
  const release = scope.add(() => { win.clearTimeout(timeout); controller.abort(); });
  try {
    const response = await win.fetch(FEEDBACK_URL + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
      credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal: controller.signal,
    });
    return { status: response.status, body: response.ok ? await response.json() : null };
  } finally { release(); }
}

export function createFeedbackInbox({ win, settings, scope, getAccount, onChange, onUnread }) {
  const storage = settings.namespace('feedback-inbox');
  const currentAccount = () => feedbackAccountId(getAccount()?.id);
  const readToken = key => {
    const token = storage.get(`token:${key}`);
    return typeof token === 'string' && TOKEN.test(token) ? token : null;
  };
  const receipts = new Map();
  const received = key => {
    const saved = storage.get(`seen:${key}`, 0);
    return Math.max(receipts.get(key) ?? 0, Number.isSafeInteger(saved) ? saved : 0);
  };
  let session;

  async function load(entry) {
    entry.request = new win.AbortController();
    try {
      const { status, body } = await postFeedback(win, scope, '/replies', {
        tokens: entry.mailboxes.map(({ token }) => token),
        received: entry.mailboxes.map(({ key }) => received(key)),
      }, entry.request);
      if (scope.closed || entry !== session || currentAccount() !== entry.account) return;
      if (status !== 200 || !Array.isArray(body?.items)) return;
      const confirmed = entry.mailboxes.map(({ key }) => received(key));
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
      // panel only clears the badge. The next login acknowledges the delivery.
      entry.mailboxes.forEach(({ key }, index) => {
        if (latest[index] === confirmed[index]) return;
        receipts.set(key, latest[index]);
        try { storage.set(`seen:${key}`, latest[index]); } catch { /* This tab still remembers delivery. */ }
      });
      entry.items = items;
      entry.unread = items.length > 0;
      onChange(entry);
      if (entry.unread) onUnread();
    } catch {
      // No acknowledgement was recorded. A later login can try again.
    } finally {
      entry.request = null;
    }
  }

  function check(ready = true) {
    if (scope.closed) return;
    const account = ready ? currentAccount() : '';
    if (session?.account === account) return;
    session?.request?.abort();
    const mailboxes = account ? [account, 'guest'].map(key => ({ key, token: readToken(key) })).filter(({ token }) => token) : [];
    session = { account, items: [], unread: false, mailboxes };
    onChange(session);
    if (mailboxes.length) void load(session);
  }

  return {
    check,
    tokenFor(account) {
      const key = account || 'guest';
      try {
        const token = readToken(key);
        if (token) return token;
        storage.set(`token:${key}`, feedbackRandomId(win, 32));
        return readToken(key);
      } catch { return null; }
    },
    markRead() {
      if (!session?.unread || currentAccount() !== session.account) return;
      session.unread = false;
      onChange(session);
    },
  };
}
