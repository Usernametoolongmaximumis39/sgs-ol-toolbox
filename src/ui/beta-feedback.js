import { checkFeedbackVersion, UPDATE_FEEDBACK, feedbackAccountId, feedbackRandomId, postFeedback } from '../core/feedback.js';
import { CORE_VERSION } from '../core/version.js';
import { EDITION } from '../core/distribution.js';

const states = {
  none:'尚未提交建议', pending:'等待 GLM 审核', approved:'有效反馈，已续期',
  unrelated:'未通过，请反馈公测工具箱的问题', vague:'未通过，请补充具体场景和改进建议',
  duplicate:'建议重复，未续期', unreadable:'附件无法读取，请检查格式和解压限制后重新提交',
  blocked:'本次反馈不可计入',
};
const limit = 10 * 1024 * 1024;
const size = bytes => bytes < 1024*1024 ? Math.ceil(bytes/1024)+' KB' : (bytes/1024/1024).toFixed(2)+' MB';
const time = seconds => new Date(seconds*1000).toLocaleString('zh-CN',
  { month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false });

export const BETA_FEEDBACK_CSS = '.feedback-form.beta-form{margin:9px 0;min-width:0;grid-template-columns:minmax(0,1fr);overflow-wrap:anywhere;font-size:12px;line-height:1.55;color:var(--sgs-text,#f5ead5)}.beta-form>*{min-width:0}' +
  '.beta-form .muted,.beta-form details{font-size:12px;line-height:1.55;color:var(--sgs-muted,#c8bdad)}' +
  '.beta-form .beta-term{color:var(--sgs-accent,#e3c087);font-weight:600;font-variant-numeric:tabular-nums}' +
  '.beta-form .beta-file{display:flex;align-items:center;gap:6px;min-width:0}.beta-form [data-files]{display:grid;gap:4px;grid-template-columns:minmax(0,1fr)}' +
  '.beta-form .beta-file span{min-width:0;flex:1;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}' +
  '.beta-form .beta-file button,.beta-form [data-progress]{min-height:26px;padding:3px 8px;border:1px solid var(--sgs-border,#786448);border-radius:6px;white-space:nowrap;font-size:12px}' +
  '.beta-form .beta-file button:disabled{opacity:.55;cursor:default}.beta-form .error{color:var(--sgs-danger,#ffaaa1)}' +
  '.beta-form summary{cursor:pointer}.beta-form [hidden]{display:none!important}.beta-form .actions{display:flex;flex-wrap:wrap;gap:6px}';

function encode(win, file) {
  return new Promise((resolve,reject)=>{
    const reader = new win.FileReader();
    reader.onerror = reader.onabort = () => reject(Error('读取附件失败'));
    reader.onload = () => resolve({name:file.name, data:reader.result.slice(reader.result.indexOf(',')+1)});
    reader.readAsDataURL(file);
  });
}

export function createBetaForm(win, doc, scope, account, getToken, grant, resume, transport) {
  const form = doc.createElement('form');
  form.className = 'feedback-form beta-form';
  form.innerHTML = [
    '<div><div class="beta-term"></div><div class="muted" data-result role="status"></div></div>',
    '<span class="muted">同一 QQ 最多 3 个账号共享 48 小时。建议通过后一起重新计时，过期暂停。也可在群里 <span style="white-space:nowrap">@大肥龙</span> 发送「公测建议」和具体内容。</span>',
    '<textarea aria-label="公测建议" name="message" maxlength="2000" rows="3" placeholder="哪个功能？如何复现？希望怎样改进？" required></textarea>',
    '<input type="file" multiple hidden accept=".jpg,.jpeg,.png,.webp,.zip">',
    '<div class="beta-file"><button type="button" data-add>＋ 添加附件</button><span class="muted" data-total></span></div>',
    '<div data-files hidden></div>',
    '<details><summary>图片和 ZIP · 合计 10 MB 以内</summary>支持 JPG、PNG、静态 WebP，单张最多 1600 万像素，合计 8000 万像素。ZIP 可含这些图片及 UTF-8 的 TXT、LOG、JSON、CSV、MD。请勿加密或嵌套，解压后合计不超过 20 MB、32 份文件，文本共 6 万字以内。</details>',
    '<span class="muted" id="feedback-disclosure">提交即同意智谱 GLM 审核正文、图片和压缩包内的材料。后台保留原附件、用户码、版本及可用的回复凭据。请先遮挡隐私。无关、空泛或重复建议不续期。</span>',
    '<div class="actions"><button type="submit" class="main" disabled>提交建议</button><button type="button" data-progress>查进度</button></div>',
    '<span class="feedback-status muted" role="status"></span>',
  ].join('');
  const get = sel => form.querySelector(sel);
  const input = form.elements.message, status = get('.feedback-status'), submit = get('[type=submit]');
  const picker = get('input'), add = get('[data-add]'), list = get('[data-files]'), check = get('[data-progress]');
  const post = transport?.post || ((url, data) => postFeedback(win,scope,'/beta'+url,data));
  const owner = feedbackAccountId(account()?.id);
  const auth = {ticket:null,userId:owner};
  const current = () => auth.ticket && !scope.closed && owner && owner === feedbackAccountId(account()?.id);
  let files = [], attempt, timer, epoch = 0, outdated = false;
  const show = (message, error = false) => { status.classList.toggle('error',outdated || error); status.textContent = outdated ? UPDATE_FEEDBACK : message; };
  const controls = () => {
    submit.disabled = outdated || !auth.ticket || input.readOnly || !input.value.trim();
    add.disabled = input.readOnly;
    for (const button of list.querySelectorAll('button')) button.disabled = input.readOnly;
  };
  const draw = () => {
    attempt = null;
    list.textContent = '';
    list.hidden = !files.length;
    get('[data-total]').textContent = size(files.reduce((sum,f)=>sum+f.size,0))+' / 10 MB';
    files.forEach((f,i)=>{
      const row = doc.createElement('div'), label = doc.createElement('span'), remove = doc.createElement('button');
      row.className = 'beta-file';
      label.textContent = label.title = f.name+' · '+size(f.size);
      remove.type = 'button';
      remove.textContent = '移除';
      remove.setAttribute('aria-label','移除 '+f.name);
      remove.onclick = () => { files.splice(i,1); draw(); show(''); };
      row.append(label,remove);
      list.append(row);
    });
  };
  function render(term) {
    get('.beta-term').textContent = term.seconds ? '公测有效至 '+time(term.until) : '公测资格已到期';
    get('[data-result]').textContent = '最近建议 · '+(Object.prototype.hasOwnProperty.call(states, term.last) ? states[term.last] : '状态未知');
    if (term.seconds && resume) resume();
  }
  async function progress(remaining=0) {
    if (!current()) return;
    const turn = ++epoch;
    win.clearTimeout(timer);
    check.disabled = true;
    try {
      const {body} = await post('/status',auth);
      if (!current() || turn !== epoch) return;
      if (!Number.isSafeInteger(body?.until) || !Number.isInteger(body.seconds)) throw Error();
      render(body);
      if (body.last === 'pending' && remaining > 0) timer = win.setTimeout(()=>progress(remaining-1),5000);
    } catch {
      if (current() && turn === epoch) get('[data-result]').textContent = '暂时无法查询，请稍后重试。';
    } finally { if (turn === epoch) check.disabled = false; }
  }
  scope.add(()=>win.clearTimeout(timer));
  form.setBetaGrant = value => {
    ++epoch;
    win.clearTimeout(timer);
    auth.ticket = value?.ticket;
    check.disabled = !auth.ticket;
    controls();
    if (!auth.ticket) {
      get('.beta-term').textContent = '正在联网核验公测期限…';
      return;
    }
    render(value);
    if (value.last === 'pending') timer = win.setTimeout(()=>progress(12),5000);
  };
  form.setBetaGrant(grant);
  draw();
  check.onclick = () => progress(12);
  form.refreshBeta = () => progress(12);
  add.onclick = () => picker.click();
  input.oninput = () => { controls(); show(''); };
  picker.onchange = () => {
    const fresh = Array.from(picker.files);
    picker.value = '';
    if (input.readOnly || !fresh.length) return;
    const next = files.concat(fresh);
    if (next.length>32 || next.reduce((s,f)=>s+f.size,0)>limit) return show('未添加。最多 32 个附件，合计不能超过 10 MB。',true);
    if (fresh.some(f=>!f.size || !/\.(jpe?g|png|webp|zip)$/i.test(f.name))) return show('未添加。请选择非空的图片或 ZIP。',true);
    files = next;
    draw();
    show('');
  };
  form.onsubmit = async event => {
    event.preventDefault();
    if (outdated || input.readOnly || !input.value.trim() || !current()) return;
    input.readOnly = true;
    controls();
    show('正在核对版本…');
    try {
      const version = transport?.version || CORE_VERSION+'-beta-'+EDITION;
      const problem = await checkFeedbackVersion(post, version);
      if (!current()) return;
      if (problem) {
        outdated = problem === UPDATE_FEEDBACK;
        return show(problem,true);
      }
      show('正在提交…');
      const message = input.value.trim();
      if (attempt?.message !== message) attempt = {id:feedbackRandomId(win,16),message,replyToken:await getToken(owner)};
      const data = await Promise.all(files.map(f=>encode(win,f)));
      if (!current()) return;
      const {body,status} = await post('',{...auth,id:attempt.id,message,version,
        files:data,...(attempt.replyToken && {replyToken:attempt.replyToken})});
      if (!current()) return;
      if (status === 412) {
        outdated = true;
        show(UPDATE_FEEDBACK,true);
      } else if (body?.ok) {
        files = [];
        input.value = '';
        draw();
        show('已提交。审核通过后，同一 QQ 的所有公测账号重新计时 48 小时。');
        void progress(24);
      } else {
        show(({400:'请检查附件格式或文件名。',403:'身份已失效，请重新登录。',409:'建议重复，未续期。请补充新的问题或证据。',
          413:'附件合计不能超过 10 MB。',429:'提交过于频繁，请稍后重试。'})[status] || '提交失败，内容已保留。',true);
      }
    } catch { if (current()) show('未能确认送达，内容已保留。请重试。',true); }
    finally { input.readOnly = false; controls(); }
  };
  return form;
}
