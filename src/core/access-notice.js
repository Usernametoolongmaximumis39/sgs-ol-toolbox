import { feedbackRandomId, postFeedback } from './feedback.js';
import { CORE_VERSION } from './version.js';
import { BETA, EDITION, MICROCLIENT, STABLE_UPDATE_URL } from './distribution.js';
import { ResourceScope } from './resources.js';
import { createBetaForm, BETA_FEEDBACK_CSS } from '../ui/beta-feedback.js';
import { FEEDBACK_STYLES } from '../ui/feedback.js';

const issues = 'https://github.com/Usernametoolongmaximumis39/sgs-ol-toolbox/issues/';

const explanations = new Map([
  ['manual', '管理员已将此账号列入工具箱黑名单。'],
  ['beans', '此账号被在线刷豆服务封禁，工具箱同步停用。'],
  ['linked', '经人工核实，此账号与被封禁的账号有关联。'],
  ['device', '此安装环境曾使用被封禁的账号。'],
]);

// No internal notes or server-supplied links. A linked account never inherits
// the original player's public explanation.
export function publicNotice(value) {
  const { state, ref, until, issue, basis, publicReason } = value || {};
  const fields = explanations.has(basis) ? { basis } : {};
  if ((basis === 'manual' || basis === 'beans') && typeof publicReason === 'string' &&
      /^[\u3400-\u9fffA-Za-z0-9 ，。！？、：；（）“”《》·,.!?()\-]{1,48}$/.test(publicReason) &&
      !/(?:\d[ .\-]*){5}|[a-z0-9-]+\.[a-z]/i.test(publicReason) && publicReason.trim())
    fields.publicReason = publicReason.trim();
  if (state === 'permanent' || state === 'rejected' || state === 'blocked') return { state, ...fields };
  if (typeof ref !== 'string' || !/^BAN-[0-9A-F]{16}$/.test(ref) ||
      !Number.isSafeInteger(until) || until <= 0 || until > 253402300799) return null;
  if (state === 'open' && issue === null) return { state, ref, until, issue, ...fields };
  if ((state === 'pending' || state === 'more') && Number.isInteger(issue) && issue > 0 && issue < 1e9)
    return { state, ref, until, issue, ...fields };
  return null;
}

function draft(ref) {
  const body = [
    '封禁编号 ' + ref, '',
    '### 申诉类型', '请填写误封、共用设备、共用网络、请求减免或其他情况。', '',
    '### 事情经过与申诉理由', '请说明大致时间、经过和希望复核的内容。', '',
    '### 补充证据（可选）', '请先遮挡截图中的个人信息。', '',
    '欢迎知情者在本帖补充亲历的事实或可核实的线索。请勿公开本人或他人的用户码、QQ、IP、登录信息及未打码截图。敏感线索请通过工具箱反馈私下提交并注明封禁编号。'
  ].join('\n');
  return issues + 'new?' + new URLSearchParams({ title: '[封禁申诉] ' + ref, body });
}

const css = `
  :host{all:initial;position:fixed;z-index:2147483646;top:12px;right:12px;max-width:calc(100vw - 24px);
    color:#f5ead5;font:14px/1.55 "Microsoft YaHei UI","PingFang SC",sans-serif;text-align:left;color-scheme:dark}
  *{box-sizing:border-box;min-width:0}[hidden]{display:none!important}
  section{width:328px;max-width:100%;max-height:calc(100vh - 24px);overflow:auto;overscroll-behavior:contain;
    padding:13px 15px;border:1px solid #856b41;border-radius:12px;background:linear-gradient(145deg,#30291f,#181715 80%);
    box-shadow:0 6px 26px #0005;overflow-wrap:anywhere}
  header,nav,footer{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
  header{justify-content:space-between;flex-wrap:nowrap;position:sticky;top:-13px;margin:-13px -15px 0;
    padding:10px 10px 5px 15px;background:#29241d;z-index:1}
  strong{font-size:1.06em;letter-spacing:.04em;color:#f6d394;line-height:1.35}
  button,a,textarea{font:inherit;color:inherit;background:none;border:none;padding:0}
  a,button{text-decoration:none;cursor:pointer;white-space:nowrap;min-height:28px;display:inline-flex;align-items:center;
    justify-content:center;font-size:.94em;color:#e3c38a;border-radius:6px}
  button:hover,a:hover{color:#ffdfa3;text-decoration:underline}button:disabled{opacity:.55;cursor:default}
  :focus-visible{outline:2px solid #ffdd94;outline-offset:2px}
  p{margin:7px 0 0}small{display:block;color:#c8bdad;font-size:.9em;margin:7px 0 0}
  code,time{display:block;user-select:text;font: min(1em,7.3vw)/1.55 Consolas,monospace;color:#f5ebdb}
  code{word-break:keep-all;white-space:nowrap}time{font-variant-numeric:tabular-nums}
  nav{margin-top:12px;gap:6px 12px;padding-top:10px;border-top:1px solid #dcb97336}
  .main{color:#201b14;background:#e3c087;padding:4px 12px;font-weight:600}
  .main:hover{background:#f4d9a4;color:#201b14;text-decoration:none}
  .dismiss{width:32px;height:32px;flex:none;color:#d7cbb4}
  .dismiss:hover{background:#fff1da14;color:#fff2cf;text-decoration:none}
  .dismiss::before,.dismiss::after{content:"";position:absolute;width:15px;height:1.6px;border-radius:1px;background:currentColor;transform:rotate(45deg)}
  .dismiss::after{transform:rotate(-45deg)}
  .appeal{width:100%;margin-top:12px}
  .appeal[aria-expanded=true]{background:#d8b16f14;color:#f6d394}
  .reason{margin-top:10px;user-select:text}
  textarea{width:100%;resize:vertical;font-size:.95em;border:1px solid #786448;border-radius:6px;
    padding:7px;margin:7px 0;background:#151411;display:block}
  footer{justify-content:space-between}output{display:block;color:#eccb8c;font-size:.92em;margin-top:6px}
  output:empty{display:none}output.error{color:#ffaaa1}
  @media(max-width:360px){nav{justify-content:space-between}.main{width:100%}section{padding-inline:12px}
    header{margin-inline:-12px;padding-left:12px}}
`;

function mount(win, notice, dismiss) {
  const doc = win.document, scope = new ResourceScope();
  const host = doc.createElement('aside');
  host.dataset.sgsAccess = 'notice';
  const root = host.attachShadow({mode:'open'});
  function add(parent, name, text, cls) {
    const node = doc.createElement(name);
    if (text) node.textContent = text;
    if (cls) node.className = cls;
    parent.append(node);
    return node;
  }
  add(root, 'style', css);
  const card = add(root, 'section'), header = add(card, 'header');
  add(header, 'strong', BETA && notice.state === 'beta' ? '工具箱 · 测试版验证' : notice.state === 'permanent' ? '工具箱已永久封禁' : '工具箱已停用');
  const close = add(header, 'button', '', 'dismiss');
  close.type = 'button';
  close.title = '关闭提示，继续玩原版';
  close.setAttribute('aria-label', close.title);
  close.onclick = dismiss;
  scope.listen(root, 'keydown', event => {
    if (event.key === 'Escape' && !event.isComposing) {
      event.preventDefault();
      event.stopPropagation();
      dismiss();
    }
  });
  if (typeof __SGS_TOOLBOX_BETA__ !== 'undefined' && __SGS_TOOLBOX_BETA__ && notice.state === 'beta') {
    renderBeta(win, scope, card, notice, add);
    (doc.body || doc.documentElement).append(host);
    scope.add(() => host.remove());
    return { host, dispose: () => scope.dispose() };
  }
  const reason = notice.publicReason || explanations.get(notice.basis) || '此账号或安装环境命中工具箱黑名单。';
  const message = add(card, 'p', reason, 'reason');
  message.setAttribute('role', 'status');
  if (notice.state === 'rejected') add(card, 'small', '本次申诉已驳回。');
  if (notice.ref) {
    const label = notice.state === 'more' ? '补充申诉材料' : notice.issue ? '查看申诉进度' : '提交申诉';
    const toggle = add(card, 'button', label, 'main appeal');
    const panel = add(card, 'div');
    panel.id = 'appeal';
    panel.hidden = true;
    toggle.setAttribute('aria-controls', panel.id);
    toggle.setAttribute('aria-expanded', 'false');
    toggle.onclick = () => {
      panel.hidden = !panel.hidden;
      toggle.textContent = panel.hidden ? label : '收起申诉详情';
      toggle.setAttribute('aria-expanded', String(!panel.hidden));
    };
    appeal(win, scope, panel, notice, add);
  }
  (doc.body || doc.documentElement).append(host);
  scope.add(() => host.remove());
  return { host, dispose: () => scope.dispose() };
}

function renderBeta(win, scope, card, { code, challenge, retry }, add) {
  const { token, seconds, beta } = challenge;
  add(card, 'small', '当前用户码 ' + code);
  const action = add(card, 'div');
  const status = add(card, 'output');
  status.setAttribute('role', 'status');
  if (token) {
    const guide = add(action, 'p', '在工具箱 QQ 群里 ');
    add(guide, 'span', '@大肥龙').style.whiteSpace = 'nowrap';
    guide.append('，发送下方指令。');
    const command = add(action, 'code', '测试码 ' + token);
    command.style.cssText = 'font-size:1.25em;letter-spacing:.06em;text-align:center;padding:10px 0;margin:10px 0;background:#151411;border-radius:7px;color:#ffda96;user-select:all';
    const copy = add(action, 'button', '复制指令', 'main');
    copy.style.width = '100%';
    copy.onclick = async () => {
      try {
        await win.navigator.clipboard.writeText(command.textContent);
        status.textContent = '已复制，请回群粘贴发送。';
      } catch {
        const range = win.document.createRange();
        range.selectNodeContents(command);
        const selection = win.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        status.textContent = '请手动复制上方指令。';
      }
    };
    const end = Date.now() + seconds * 1000;
    const remaining = add(action, 'small');
    const tick = () => {
      const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      remaining.textContent = '等待验证 · ' + Math.floor(left / 60) + ' 分 ' + String(left % 60).padStart(2,'0') + ' 秒后失效';
      copy.disabled = !left;
    };
    tick();
    scope.interval(tick, 1000);
    add(card, 'p', '首次领取可用 48 小时。请在群里 @大肥龙 发送「公测建议」和具体内容，或用游戏内反馈。每次通过智谱 GLM 审核后，所有绑定账号重新计时 48 小时，逾期暂停公测。');
    add(card, 'small', '每个 QQ 最多绑定 3 个账号，共享期限。请只发本人的指令，换设备免填。');
    add(card, 'small', '核验服务保存用户码和群成员标识摘要，异常申请会送后台人工复核。');
  } else if (beta === 'lapsed') {
    add(card, 'style', FEEDBACK_STYLES + BETA_FEEDBACK_CSS + '.beta-form{--sgs-surface:#151411;--sgs-border:#786448;--sgs-text:#f5ead5;--sgs-muted:#c8bdad;--sgs-accent:#e3c087;--sgs-danger:#ffaaa1}');
    card.append(createBetaForm(win,win.document,scope,()=>({id:String(Number(code))}),async()=>null,challenge,retry));
  } else {
    add(action, 'p', beta === 'expired' ? '测试码已过期，请重新获取。' : beta === 'limited'
      ? '申请过于频繁，请在 15 分钟后重试。' : '暂时无法连接测试服，工具箱已暂停。');
  }
  const links = add(card, 'nav');
  const check = add(links, 'button', token ? '我已发送' : beta === 'expired' ? '重新获取' : beta === 'lapsed' ? '重新核验' : '重试');
  check.onclick = retry;
  if (MICROCLIENT) {
    add(card, 'p', '如需回退，请退出微端，用 BETA 安装器恢复原版后再运行正式版安装器。');
    return;
  }
  const back = add(links, 'a', '回退稳定版 ↗');
  Object.assign(back, {href:STABLE_UPDATE_URL + '/full/toolbox.user.js',target:'_blank',rel:'noopener noreferrer'});
}

export function betaNotice(win) {
  let current, key;
  return (code, challenge, retry, close) => {
    const next = challenge && [code,challenge.beta,challenge.token].join('/');
    if (current?.host.isConnected && key === next) return;
    current?.dispose();
    current = null;
    key = next;
    if (!challenge) return;
    current = mount(win, {state:'beta', code, challenge, retry}, close);
    current.host.dataset.sgsAccess = 'beta';
  };
}

function appeal(win, scope, panel, { ref, until, issue, state }, add) {
  const term = new Intl.DateTimeFormat('zh-CN', { year:'numeric', month:'2-digit', day:'2-digit',
    hour:'2-digit', minute:'2-digit', hour12:false, timeZone:'Asia/Shanghai' }).format(until * 1000);
  add(panel, 'small', '解封时间（北京时间）');
  add(panel, 'time', term);
  add(panel, 'small', '公开封禁编号');
  add(panel, 'code', ref);
  add(panel, 'small', issue ? (state === 'more' ? '请在原帖补充证据。' : '申诉待审核，请勿重复发帖。') :
    'GitHub 帖子和评论公开可见。请隐去用户码、QQ、IP 等隐私信息。');
  const actions = add(panel, 'nav');
  const link = add(actions, 'a', issue ? '查看原帖 #' + issue : '公开申诉 ↗', 'main');
  Object.assign(link, { href:issue ? issues + issue : draft(ref), target:'_blank', rel:'noopener noreferrer' });
  const copy = add(actions, 'button', '复制编号');
  const more = add(actions, 'button', '私下补证');
  const box = add(panel, 'form');
  box.hidden = true;
  more.setAttribute('aria-expanded', 'false');
  add(box, 'small', '仅向工具箱维护者发送编号、文字和版本。请勿填写密码或验证码。');
  const input = add(box, 'textarea');
  Object.assign(input, { rows:3, maxLength:1500, required:true, placeholder:'补充不便公开的线索' });
  input.setAttribute('aria-label', '私下补充证据');
  const footer = add(box, 'footer');
  const cancel = add(footer, 'button', '取消');
  cancel.type = 'button';
  const send = add(footer, 'button', '发送给维护者', 'main');
  send.type = 'submit';
  const status = add(panel, 'output');
  function tell(text, error = false) {
    status.classList.toggle('error', error);
    status.textContent = text;
  }
  copy.onclick = async () => {
    try { await win.navigator.clipboard.writeText(ref); tell('已复制封禁编号'); }
    catch { tell('无法自动复制，请选中上方编号复制。', true); }
  };
  more.onclick = cancel.onclick = () => {
    tell('');
    box.hidden = !box.hidden;
    more.setAttribute('aria-expanded', String(!box.hidden));
    (box.hidden ? more : input).focus();
  };
  let previous;
  box.onsubmit = async event => {
    event.preventDefault();
    if (send.disabled) return;
    if (!input.value.trim()) return tell('请填写补充内容。', true);
    const message = '【申诉补证】' + ref + '\n' + input.value.trim();
    send.disabled = more.disabled = cancel.disabled = input.disabled = true;
    tell('正在发送…');
    try {
      if (previous?.message !== message) previous = { id:feedbackRandomId(win,16), message, version:CORE_VERSION + '-' + EDITION };
      const result = await postFeedback(win, scope, '', previous);
      if (!result.body?.ok) throw Error();
      input.value = '';
      box.hidden = true;
      more.setAttribute('aria-expanded','false');
      tell('已私下发送。补证不会创建公开申诉帖。');
    } catch { tell('发送失败，请稍后重试。', true); }
    finally { send.disabled = more.disabled = cancel.disabled = input.disabled = false; }
  };
}

// Owned by the access guard, never by a suspended plugin session.
export function accessNotice(win) {
  let current, key;
  const dismissed = new Set();
  return (value, code = '') => {
    const notice = publicNotice(value), next = JSON.stringify([code, notice]);
    if (current?.host.isConnected && key === next) return;
    current?.dispose();
    current = null;
    key = next;
    if (!notice || !win.document.documentElement) return;
    const identity = code + '/' + (notice.ref || notice.state);
    if (dismissed.has(identity)) return;
    const shown = mount(win, notice, () => {
      if (current !== shown) return;
      dismissed.add(identity);
      shown.dispose();
      current = null;
    });
    current = shown;
  };
}
