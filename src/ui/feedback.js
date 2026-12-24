import { EDITION } from '../core/distribution.js';
import { CORE_VERSION } from '../core/version.js';
import { checkFeedbackVersion, UPDATE_FEEDBACK, feedbackAccountId, feedbackRandomId, postFeedback } from '../core/feedback.js';

export const FEEDBACK_STYLES = `
.feedback-form{display:grid;gap:7px;min-width:0}
.feedback-form textarea{box-sizing:border-box;width:100%;min-height:76px;resize:vertical;padding:8px 9px;border:1px solid var(--sgs-border);border-radius:7px;background:var(--sgs-surface);color:var(--sgs-text);font:13px/1.5 var(--sgs-font,sans-serif)}
.feedback-form textarea::placeholder{color:var(--sgs-muted)}
.feedback-form textarea:focus{outline:1px solid var(--sgs-accent);outline-offset:1px;border-color:var(--sgs-accent)}
.feedback-form .actions{align-items:center;margin-top:0}
.feedback-form .actions button{padding-left:10px;padding-right:10px;white-space:nowrap}
.feedback-form .actions button:enabled{color:var(--sgs-accent);border-color:var(--sgs-accent)}
.feedback-form .actions button:disabled{opacity:.55}
.feedback-status:empty{display:none}
.feedback-form .feedback-status.error{color:var(--sgs-danger)}
.feedback-replies{min-width:0;margin:9px 0 12px;border-left:2px solid var(--sgs-border);padding-left:8px}
.feedback-replies[hidden]{display:none}
.feedback-replies summary{cursor:pointer;padding:5px 0;color:var(--sgs-accent);font-size:12px;line-height:1.5}
.feedback-replies summary:focus-visible{outline:1px solid var(--sgs-accent);outline-offset:2px}
.feedback-replies article{padding:7px 2px;border-bottom:1px solid var(--sgs-border);min-width:0}
.feedback-replies article p{margin:4px 0;font-size:12px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere}
.feedback-replies article p.muted{font-size:11px}
`;

export function createFeedbackForm(win, doc, scope, getAccount, getReplyToken, {
  version = () => `${CORE_VERSION}-${EDITION}`, post = (path, data) => postFeedback(win, scope, path, data),
} = {}) {
  const form = doc.createElement('form');
  form.className = 'feedback-form';
  form.innerHTML = `
    <textarea name="message" aria-label="反馈内容" aria-describedby="feedback-disclosure" maxlength="2000" rows="3" placeholder="描述遇到的问题或想要的功能" required></textarea>
    <span id="feedback-disclosure" class="muted">提交时发送反馈内容、工具箱版本、回复凭据及可读取的游戏 ID 和昵称，服务器会记录连接 IP。回复仅在原设备首次收到时的在线期间显示。请勿填写密码。</span>
    <div class="actions"><button type="submit" disabled>提交反馈</button></div>
    <span class="feedback-status muted" role="status"></span>`;
  const input = form.elements.message;
  const submit = form.querySelector('button');
  const status = form.querySelector('[role=status]');
  let attempt, outdated = false;

  const showStatus = (message, error = false) => {
    status.classList.toggle('error', error);
    status.textContent = message;
  };
  input.addEventListener('input', () => {
    if (input.readOnly) return;
    if (outdated) return;
    submit.disabled = !input.value.trim();
    showStatus('');
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const message = input.value.trim();
    if (!message || outdated || input.readOnly || scope.closed) return;

    const account = getAccount();
    const userId = feedbackAccountId(account.id) || null;
    const nickname = userId ? Array.from(account.nickname?.trim() || '').slice(0, 128).join('') || null : null;
    input.readOnly = true;
    submit.disabled = true;
    showStatus('正在核对版本…');
    try {
      const problem = await checkFeedbackVersion(post, version());
      if (scope.closed) return;
      if (problem) {
        outdated = problem === UPDATE_FEEDBACK;
        return showStatus(problem, true);
      }
      if (feedbackAccountId(getAccount().id) !== (userId || '')) return showStatus('当前游戏账号已切换，请重试。', true);
      showStatus('正在提交…');
      if (attempt?.message !== message || attempt.userId !== userId || attempt.nickname !== nickname) {
        const id = feedbackRandomId(win, 16);
        const replyToken = await getReplyToken(userId);
        if (scope.closed) return;
        if (feedbackAccountId(getAccount().id) !== (userId || '')) {
          showStatus('当前游戏账号已切换，请重试。', true); return;
        }
        attempt = { id, message, version: version(), userId, nickname, ...(replyToken && { replyToken }) };
      }
      const { status, body } = await post('', attempt);
      if (status === 412) {
        outdated = true;
        showStatus(UPDATE_FEEDBACK, true);
      } else if (status === 429) {
        showStatus('提交过于频繁，请稍后重试。', true);
      } else if (body?.ok === true) {
        showStatus(attempt.replyToken ? '反馈已收到，感谢提供意见。' : '反馈已收到。当前设备无法保存回复凭据。');
        input.value = '';
        attempt = undefined;
      } else {
        showStatus('提交失败，内容已保留。请稍后重试。', true);
      }
    } catch {
      if (!scope.closed) showStatus('暂时无法确认送达，内容已保留。请稍后重试。', true);
    } finally {
      input.readOnly = false;
      submit.disabled = outdated || !input.value.trim();
    }
  });
  return form;
}

export function createFeedbackReplies(doc, scope, { markRead }) {
  const root = doc.createElement('details');
  root.className = 'feedback-replies';
  root.hidden = true;
  const summary = doc.createElement('summary');
  const items = doc.createElement('div');
  root.append(summary, items);
  scope.listen(root, 'toggle', () => { if (root.open) markRead(); });
  let owner, renderedItems;

  return {
    root,
    reveal() {
      root.open = true;
      markRead();
      summary.focus({ preventScroll: true });
      root.scrollIntoView?.({ block: 'nearest' });
    },
    update(entry) {
      if (owner !== entry) {
        owner = entry;
        root.open = false;
      }
      root.hidden = !entry.items.length;
      summary.textContent = entry.unread ? '反馈回复 · 有新回复' : '反馈回复';
      if (renderedItems === entry.items) return;
      renderedItems = entry.items;
      items.textContent = '';
      items.append(...entry.items.slice().reverse().map(item => {
        const article = doc.createElement('article');
        const date = doc.createElement('time');
        const timestamp = new Date(item.repliedAt * 1000);
        date.className = 'muted';
        date.dateTime = timestamp.toISOString();
        const guest = entry.mailboxes[item.mailbox]?.key === 'guest';
        date.textContent = `${guest ? '未登录时提交 · ' : ''}${timestamp.toLocaleDateString('zh-CN')}`;
        const reply = doc.createElement('p');
        reply.textContent = item.reply;
        const message = doc.createElement('p');
        message.className = 'muted';
        message.textContent = `原反馈：${item.message}`;
        article.append(date, reply, message);
        return article;
      }));
    },
  };
}
