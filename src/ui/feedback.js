import { feedbackAccountId, postFeedback } from '../core/feedback.js';

export const FEEDBACK_STYLES = `
.feedback-form{display:grid;gap:7px;min-width:0}
.feedback-ticket textarea{min-height:0!important;height:54px;resize:none!important;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.feedback-ticket button{white-space:nowrap;min-height:32px}
.feedback-ticket .muted{line-height:1.55;overflow-wrap:anywhere}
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

export function createFeedbackForm(win, doc, scope, getAccount, inbox, {
  launch, label, hint, launchError,
  post = (path, data) => postFeedback(win, scope, path, data),
}) {
  const form = doc.createElement('form');
  form.className = 'feedback-form feedback-ticket';
  form.innerHTML = [
    '<button type="button" class="main"></button><span class="muted"></span>',
    '<textarea name="message" rows="2" maxlength="64" aria-label="工单编号" placeholder="粘贴工单编号" spellcheck="false" autocomplete="off" required></textarea>',
    '<button type="submit" disabled>绑定工单</button>',
    '<span class="feedback-status muted" role="status"></span>',
    '<span class="muted">绑定会发送游戏 ID 和回复凭据。请在本机收到提醒的这次登录中查看回复。</span>',
  ].join('');
  const input = form.elements.message;
  const submit = form.querySelector('[type=submit]');
  const status = form.querySelector('[role=status]');
  const ticket = () => input.value.toUpperCase().replace(/[\s-]/g,'');
  const show = (message, error = true) => {
    status.textContent = message;
    status.classList.toggle('error', error);
  };
  const open = form.querySelector('[type=button]');
  open.textContent = label;
  open.nextElementSibling.textContent = hint;
  open.onclick = () => {
    try { if (launch() === false) show(launchError); }
    catch { show(launchError); }
  };
  input.oninput = () => {
    submit.disabled = !ticket() || input.readOnly;
    show('',false);
  };
  form.onsubmit = async event => {
    event.preventDefault();
    if (input.readOnly || scope.closed) return;
    const code = ticket();
    if (!/^[A-F0-9]{24}$/.test(code)) return show('请粘贴完整的 24 位工单编号。');
    const account = () => feedbackAccountId(getAccount()?.id);
    const userId = account();
    if (!userId) return show('请先登录要接收回复的游戏账号。');
    input.readOnly = submit.disabled = true;
    show('正在绑定…',false);
    try {
      const replyToken = await inbox.webToken(userId);
      if (scope.closed) return;
      if (account() !== userId) return show('游戏账号已切换，请重试。');
      if (!replyToken) return show('无法保存回复凭据，请检查本机存储。');
      const {status,body} = await post('/bind', {ticket:code,userId,replyToken});
      if (scope.closed) return;
      if (body?.ok === true) {
        input.value = '';
        show(account() === userId ? '绑定成功，有回复时会在游戏内提醒。' : '已绑定到切换前的游戏账号。',false);
        inbox.refresh();
      } else if (status === 409) show('该工单已绑定其他账号或设备。');
      else if (status === 404) show('找不到该工单，请核对编号。');
      else if (status === 429) show('操作太频繁，请稍后重试。');
      else show('绑定失败，编号已保留。请稍后重试。');
    } catch { if (!scope.closed) show('暂时无法确认绑定，请稍后重试。'); }
    finally { input.readOnly = false; submit.disabled = !ticket(); }
  };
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
