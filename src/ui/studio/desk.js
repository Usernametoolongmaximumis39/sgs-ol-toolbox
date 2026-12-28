import {createIcon} from '../icons.js';
import {styleSwitch} from '../controls.js';
import {HOME, REPOSITORY, FREE_ORIGIN} from './origin-data.js';
import css from './desk.css';

export function deskElements(doc) {
  function el(tag, className, text) {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function button(title, action, className) {
    const node = el('button', className, title);
    node.type = 'button';
    node.onclick = action;
    return node;
  }
  function icon(title, name, action) {
    const node = button('', action, 'qd-icon');
    node.setAttribute('aria-label',title);
    node.title = title;
    node.append(createIcon(doc, name));
    return node;
  }
  function toggle(title, checked, action, read) {
    const row = el('label','qd-line'), field = styleSwitch(el('input'));
    field.type = 'checkbox';
    field.checked = checked;
    field.onchange = () => {
      // A rejected write may already have reloaded another tab's or
      // another player's layout. Never flip the newly rendered switch.
      const requested=field.checked,accepted=action(requested);
      if(read)field.checked=!!read();
      else if(accepted===false)field.checked=!requested;
    };
    row.append(el('span','',title), field);
    return row;
  }
  function segments(label, choices, value, action) {
    const row = el('div','qd-segments');
    row.setAttribute('role','group');
    row.setAttribute('aria-label',label);
    for (const [key, text] of choices) {
      const node = button(text,() => action(key));
      node.setAttribute('aria-pressed',String(value === key));
      row.append(node);
    }
    return row;
  }
  function block(title) {
    const root = el('section','qd-block');
    if (title) root.append(el('h4','',title));
    return root;
  }
  return {el, button, icon, toggle, segments, block};
}

export function mountQuickDesk({win, shell, scope, origin, checkOrigin, guidance, owner, development, microclient}) {
  const {shadow,host} = shell, doc = win.document, ui = deskElements(doc);
  const {el,button,icon,toggle,block} = ui;
  const bar = el('div','qd-bar'), page = el('section','qd-main qd-page');
  bar.setAttribute('role','group');
  bar.setAttribute('aria-label','快捷入口');
  page.id = 'sgs-quick-page';
  page.hidden = true;
  const style = el('style','',css);
  shadow.append(style);
  const nav = shadow.querySelector('.nav');
  nav.after(bar,page);
  const entries = new Map();
  const content = shadow.querySelector('.content');
  let active, cleanup, dismissPrompt, pageOwner, returnPoint, api;
  function close(focus = true) {
    if (!active) return;
    const previous = entries.get(active);
    cleanup?.();
    cleanup = undefined;
    previous.trigger.setAttribute('aria-pressed','false');
    active = undefined;
    page.hidden = true;
    page.replaceChildren();
    host.removeAttribute('data-quick');
    // WebKit can clamp the original page's scroll offset while it is hidden.
    // Restore only a still mounted view owned by the same account.
    const point = returnPoint;
    returnPoint = undefined;
    if (point && pageOwner === owner() && point.view === content.getAttribute('aria-labelledby')) {
      if (point.id != null) shell.viewScroll?.restore(point.id);
      else if (point.anchor === content.firstElementChild) content.scrollTop = point.top;
    }
    if (focus) previous.trigger.focus({preventScroll:true});
  }
  function open(key, args) {
    const entry = entries.get(key);
    if (!entry || scope.closed) return;
    dismissPrompt?.();
    close(false);
    shell.reveal();
    api.beforeOpen?.(key);
    active = key;
    pageOwner = owner();
    returnPoint = {anchor:content.firstElementChild,view:content.getAttribute('aria-labelledby'),top:content.scrollTop,id:shell.viewScroll?.remember()};
    entry.trigger.setAttribute('aria-pressed','true');
    host.dataset.quick = key;
    const title = el('div','qd-title'), heading = el('h3','',entry.title);
    heading.tabIndex = -1;
    title.append(heading,icon('返回原面板','close',() => close()));
    page.setAttribute('aria-label',entry.title);
    page.hidden = false;
    const body = el('div');
    page.replaceChildren(title,body);
    const live = () => !scope.closed && page.contains(body) && pageOwner === owner();
    cleanup = entry.render(body,{...ui,open,close,live,owner:pageOwner,args});
    (body.querySelector('[data-initial-focus]') || heading).focus({preventScroll:true});
    page.scrollTop = 0;
  }
  function register(key, label, title, render) {
    const trigger = button(label, () => active === key ? close() : open(key));
    trigger.dataset.quickEntry = key;
    trigger.setAttribute('aria-controls',page.id);
    trigger.setAttribute('aria-pressed','false');
    trigger.setAttribute('aria-description',title);
    if (key === 'search') trigger.prepend(createIcon(doc,'search'));
    entries.set(key,{trigger,title,render});
    const end = entries.get('origin')?.trigger;
    if (key === 'search') bar.prepend(trigger);
    else if (end && end !== trigger) end.before(trigger);
    else bar.append(trigger);
    return trigger;
  }
  function sourceLine() {
    const link = button('', () => open('origin'), 'qd-source-link');
    link.append(el('strong','',FREE_ORIGIN),el('span','','连接检测 · 数据收集 · 开源说明'),createIcon(doc,'chevron'));
    link.title='查看服务连接、数据收集、项目来源和版本核对记录';
    return link;
  }
  register('origin', '服务说明', '服务与说明', (root,{live}) => {
    const intro = block(FREE_ORIGIN), home = el('a','','项目主页');
    const links=el('div','qd-origin-links');
    home.append(createIcon(doc,'expand'));
    home.title='项目主页 · 功能与下载';
    home.href = HOME;
    home.target = '_blank';
    home.rel = 'noopener noreferrer';
    const url = el('textarea','qd-field');
    url.rows = 3;
    url.hidden = true;
    url.readOnly = true;
    url.value = REPOSITORY;
    url.setAttribute('aria-label','原仓库地址');
    const copy = button('复制仓库', async () => {
      try {
        await win.navigator.clipboard.writeText(REPOSITORY);
        if (live()) shell.notify('已复制原仓库地址');
      } catch {
        if (!live()) return;
        url.hidden = false;
        url.focus();
        url.select();
        shell.notify('地址已选中，可手动复制');
      }
    });
    copy.prepend(createIcon(doc,'clipboard'));
    copy.title='复制原仓库地址';
    copy.setAttribute('aria-label',copy.title);
    links.append(home,copy);
    intro.append(links, url, el('p','','原版采用 MIT 许可。若有人收费，可向对方了解额外提供的功能或服务。'));
    const card = block('核心版本'), status = el('div'), message = el('p','qd-small');
    message.setAttribute('role','status');
    const check = button('联网核对版本', async () => {
      if (check.disabled || !live()) return;
      check.disabled = true;
      message.textContent = '正在核对…';
      try {
        const stamp = origin.snapshot().verified;
        await checkOrigin();
        if (live()) message.textContent = origin.snapshot().verified > stamp
          ? '已核对版本，未安装更新。' : '暂时无法确认最新版本，可能只读到了缓存。';
      } catch {
        if (live()) message.textContent = '暂时无法核对，稍后可以重试。';
      } finally {
        if (live()) check.disabled = false;
      }
    });
    if (development && !microclient) {
      check.hidden = true;
      message.textContent = '开发版使用本机版本，不请求公开市场。';
    }
    function renderStatus() {
      const s = origin.snapshot();
      status.replaceChildren(el('p','qd-accent','运行中  v' + s.current));
      if (s.preserved) status.append(el('p','','无法读取本机核对记录，已保留原数据，暂停主动提醒。'));
      if (s.pending) status.append(el('p','','已下载 v' + s.pending + '，请完成安装并重新打开游戏核对。'));
      status.append(el('p','',s.verified ? '上次联网核对  v' + s.version + ' · ' + new Date(s.verified).toLocaleString() : '暂无有效的联网核对记录。'));
      if (s.stale) status.append(el('p','','已长时间无法确认版本，仅在大厅空闲时偶尔提醒。'));
      const off = toggle('关闭免费来源提醒', s.muted, value => origin.mute(value));
      off.querySelector('input').disabled = !s.healthy;
      status.append(off, el('p','qd-small','联网核对正常时可永久关闭。长期失联后会低频提醒，恢复后沿用你的选择。'));
    }
    renderStatus();
    card.append(status,check,message);
    const tips = block('功能推荐'), enabled = toggle('大厅空闲时给我建议',guidance.enabled(),value => live() && guidance.setEnabled(value));
    enabled.querySelector('input').disabled = !owner();
    tips.append(enabled, el('p','qd-small',owner() ? '只在本机记录是否用过或拒绝过。不会自动安装、启用插件或操作游戏。' : '登录后可为当前账号设置。'));
    const services=block('连接检测'), checks=el('section');
    services.append(checks);
    const privacy=block('数据收集与使用');
    for(const [title,description] of [
      ['本机记录','布局、插件设置和提醒保存在本机。清除站点数据会丢失这些设置。'],
      ['联网校验','登录校验会发送账号和设备相关标识，用于判断使用权限。联网服务可见连接 IP。'],
      ['主动提交','反馈可能包含游戏 ID、昵称、版本及你填写的内容。座舱形态投票发送独立随机标识、所选形态和各形态使用时长，公测账号另附公测凭证。'],
      ['战绩与云服务','参与战绩统计、公开个人战绩、云同步或云推理时会上传相应数据。请在对应功能中查看范围和开关。']
    ])privacy.append(el('strong','',title),el('p','',description));
    root.append(services,privacy,intro,card,tips);
    const stop=shell.servicePanel().render(checks);
    const unsubscribe=origin.subscribe(renderStatus);
    return ()=>{stop();unsubscribe();};
  });
  function showPrompt({source, suggestion, dismiss, valid}) {
    const box = el('aside','qd-main qd-prompt');
    box.setAttribute('role','status');
    const actions = el('div','qd-row');
    if (source) {
      box.append(el('strong','',FREE_ORIGIN),el('p','',source === 'unconfirmed'
        ? '近期无法确认工具箱版本。你可以在项目主页核对原版功能和下载地址。' : '可以在项目主页查看原版功能和下载地址。'));
      actions.append(button('查看来源', () => { if (valid()) open('origin'); dismiss(); },'qd-primary'), button('知道了',dismiss));
      if (source === 'free') actions.append(button('不再提醒', () => { if (valid()) origin.mute(true); dismiss(); }));
    } else {
      const deck = suggestion.kind === 'deck';
      box.append(el('strong','',deck ? '下局要固定牌堆吗？' : '用自己的话找功能'), el('p','',deck
        ? '你刚才多次查看了牌堆。固定后，收起工具栏也能看。' : '试试输入“明牌挡住武将”，直接找到相关设置。'));
      const answer = choice => () => {
        if (valid() && suggestion.answer(choice) && choice === 'accept') open(deck ? 'widgets' : 'search',{guide:true});
        dismiss();
      };
      actions.append(button('带我去',answer('accept'),'qd-primary'),button('不需要',answer('decline')),button('关闭推荐',answer('off')));
    }
    box.append(actions);
    shadow.append(box);
    dismissPrompt = dismiss;
    return () => { box.remove(); dismissPrompt = undefined; };
  }
  const cancel = () => close(false);
  scope.listen(nav,'click',cancel,true);
  scope.listen(shadow.querySelector('.footer'),'click',e => {
    if (!e.target.closest('[data-quick-entry]')) cancel();
  },true);
  scope.listen(shadow.querySelector('.brand'),'click',e => {
    if (e.target.closest('[data-collapse],[data-update-hint]')) cancel();
  },true);
  scope.listen(shadow,'keydown',e => {
    if (!active || e.key !== 'Escape' || e.defaultPrevented || e.isComposing) return;
    e.preventDefault();
    e.stopPropagation();
    close();
  });
  scope.add(() => {
    cancel();
    dismissPrompt?.();
    style.remove();
    bar.remove();
    page.remove();
  });
  api = {register, showPrompt, open, close, sourceLine, active:() => active, checkOwner() {
    if (active && pageOwner !== owner()) close(false);
  }};
  return api;
}
