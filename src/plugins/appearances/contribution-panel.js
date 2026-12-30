import { BATTLE_LOOKUP_URL, BATTLE_RANKINGS_PAUSED, BATTLE_RANKINGS_URL } from '../../shared/battle-contributions.js';
import { requestNative } from '../../shared/request-native.js';

export function showContributionPanel(ctx, controller, invitation, viewOwn, study) {
  const { contribution } = controller;
  const account = ctx.native.account().id;
  if (!contribution || !account) return null;
  const doc = ctx.document, host = doc.createElement('div');
  host.dataset.sgsToolbox = 'battle-contribution';
  const shadow = host.attachShadow({ mode: 'open' });
  const unmount = ctx.ui.mountStyles(shadow);
  const style = doc.createElement('style');
  style.textContent = `
:host{position:fixed;z-index:2147483646;right:12px;bottom:12px;width:min(420px,calc(100vw - 24px))}
section[role=dialog]{box-sizing:border-box;max-height:calc(100vh - 24px);overflow:auto;overscroll-behavior:contain;padding:14px;border-radius:12px;
  border:1px solid var(--sgs-border);box-shadow:0 12px 32px #0007;background:var(--sgs-bg);color:var(--sgs-text)}
.sgs-info{font-size:calc(12px + var(--sgs-font-offset,0px))}
h2{font-size:1.34em;line-height:1.35;margin:0 0 6px}
.dialog-heading{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:start;gap:6px}
.sgs-info .dialog-close{display:grid;place-items:center;width:36px;min-height:36px;padding:0;margin:-4px -4px 0 0;
  border:0;border-radius:7px;background:transparent;color:var(--sgs-muted)}
.sgs-info .dialog-close:hover{background:var(--sgs-raised);color:var(--sgs-text)}
.sgs-info .benefit{margin:0;color:var(--sgs-muted);line-height:1.55;text-wrap:pretty}
.choices{display:grid;gap:8px;margin:12px 0 0}
.sgs-info .choice{display:block;width:100%;min-height:44px;text-align:left;padding:9px 11px;border-radius:9px;
  background:var(--sgs-surface);border:1px solid var(--sgs-border);color:var(--sgs-text);line-height:1.45}
.sgs-info .choice.recommended{border-color:var(--sgs-accent);background:color-mix(in srgb,var(--sgs-accent) 7%,var(--sgs-surface))}
.sgs-info .choice:not(:disabled):hover{border-color:var(--sgs-accent);background:var(--sgs-raised);color:var(--sgs-text)}
.sgs-info .choice:disabled{opacity:.75}
.choice-heading{display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;column-gap:6px;row-gap:2px}
.choice-title{font-size:1.04em;font-weight:680;overflow-wrap:anywhere}
.choice-tag{color:var(--sgs-accent);font-size:.76em;white-space:nowrap;line-height:1.4;padding:1px 4px;border-radius:4px;
  background:color-mix(in srgb,var(--sgs-accent) 12%,transparent)}
.choice-copy,.choice-note{display:block;margin-top:4px;color:var(--sgs-muted);text-wrap:pretty;overflow-wrap:anywhere}
.choice-note{font-size:.87em;line-height:1.45}
.sgs-info .settings-error{margin:6px 0 0;color:var(--sgs-danger)}
.panel-footer{display:grid;justify-items:center;margin-top:8px;gap:1px}
.query-actions{display:flex;justify-content:center;align-items:center;flex-wrap:wrap;column-gap:12px}
.panel-footer .link{color:var(--sgs-accent);display:inline-flex;align-items:center;gap:4px;min-height:30px;text-decoration:none}
.sgs-info .query-notice{margin:3px 0 1px;color:var(--sgs-muted);font-size:.92em;line-height:1.5;text-align:center;text-wrap:pretty}
.sgs-info .text-action{min-height:28px;width:auto;padding:2px 7px;border:0;background:transparent;color:var(--sgs-muted);text-align:center}
.sgs-info .text-action.view-own{color:var(--sgs-accent)}
.sgs-info .text-action.never{font-size:.86em;color:color-mix(in srgb,var(--sgs-muted) 90%,var(--sgs-bg))}
.sgs-info .text-action:hover,.panel-footer .link:hover{color:var(--sgs-text);text-decoration:underline}
.study-section{border-top:1px solid var(--sgs-border);margin-top:10px;padding-top:12px;font-size:calc(12px + var(--sgs-font-offset,0px))}
.study-section h3{margin:0 0 4px;font-size:1.13em;color:var(--sgs-accent)}
.study-section p.study-note{margin:0 0 8px;color:var(--sgs-muted);line-height:1.55}
.panel-footer .link:focus-visible{outline:2px solid var(--sgs-accent);outline-offset:2px;border-radius:4px}
`;
  const mount = doc.createElement('section');
  mount.tabIndex = -1;
  mount.setAttribute('role', 'dialog');
  mount.setAttribute('aria-labelledby', 'battle-contribution-title');
  const ui = ctx.ui.panel(mount);
  const { root, el, button } = ui;
  const status = contribution.settings();
  const error = el('p', 'settings-error', '设置未能保存，请重试。');
  error.hidden = true;
  error.setAttribute('role', 'alert');
  const cards = el('div', 'choices');
  const choose = mode => {
    if (ctx.native.account().id !== account) close();
    else if (contribution.choose(mode)) close();
    else error.hidden = false;
  };
  function addCard({ mode, label, copy, note, tag, recommended, disabled }) {
    const select = button('', null, () => choose(mode));
    select.classList.add('choice');
    if (recommended) select.classList.add('recommended');
    select.disabled = disabled;
    const title = el('span', 'choice-title', label);
    title.id = `battle-choice-${mode}`;
    select.setAttribute('aria-labelledby', title.id);
    const header = el('span', 'choice-heading');
    header.append(title);
    if (tag) header.append(el('span', 'choice-tag', tag));
    const description = el('span', 'choice-copy', copy);
    description.id = `${title.id}-copy`;
    select.append(header, description);
    const descriptions = [description.id];
    if (note) {
      const detail = el('span', 'choice-note', note);
      detail.id = `${title.id}-note`;
      descriptions.push(detail.id);
      select.append(detail);
    }
    select.setAttribute('aria-describedby', descriptions.join(' '));
    cards.append(select);
  }
  addCard({ mode: 'stats', label: status.choice === 'public' ? '停止公开个人战绩，继续统计' : '仅参与匿名统计',
    copy: '近 30 天及今后的有效对局用于计算总体胜率。此选项仅上传对局数据，游戏 ID 留在本机。',
    tag: status.choice === 'stats' ? '当前' : '推荐', recommended: true, disabled: status.choice === 'stats' });
  addCard({ mode: 'public', label: status.renewal ? '继续授权公开个人战绩' : '参与统计并授权公开个人战绩',
    copy: '同样统计近 30 天及今后的有效对局，并用游戏 ID 生成个人汇总。',
    note: status.canPublish ? '知道你游戏 ID 的人可以查询。你可随时关闭公开，已被他人保存的结果仍可能流传。' : '此功能需要 10 位游戏 ID。',
    tag: status.choice === 'public' && !status.renewal ? '当前' : '',
    disabled: !status.canPublish || status.choice === 'public' && !status.renewal });
  const dismiss = permanent => {
    if (ctx.native.account().id !== account || contribution.dismissInvite(permanent)) close();
    else error.hidden = false;
  };
  const footer = el('footer', 'panel-footer');
  let opening = false;
  function webLink(label, url) {
    const link = el('a', 'link', label);
    const arrow = el('span', '', '↗');
    arrow.setAttribute('aria-hidden', 'true');
    link.append(arrow);
    const granted = () => ctx.permissions == null || ctx.permissions.has?.('navigation') === true;
    const current = () => host.isConnected && !ctx.scope.closed && ctx.native.account().id === account;
    link.target = '_blank'; link.rel = 'noopener noreferrer';
    // Without a grant even the browser's context menu and middle click must
    // not have an external URL to follow.
    if (granted()) link.href = url;
    else { link.setAttribute('role', 'link'); link.tabIndex = 0; }
    const navigate = async event => {
      if (event.type === 'keydown' && (event.key !== 'Enter' || link.hasAttribute('href'))) return;
      if (event.type === 'auxclick' && event.button !== 1) return;
      if (link.hasAttribute('href') && current() && granted()) return;
      event.preventDefault();
      if (opening || !current()) return;
      opening = true;
      try {
        await requestNative(ctx, 'navigation', '在新页面打开「' + label + '」，不会自动上传战绩。', () => {
          if (current()) ctx.window.open(url, '_blank', 'noopener,noreferrer');
        });
      } catch (problem) { if (current()) ctx.reportError?.(problem); }
      finally { opening = false; }
    };
    for (const event of ['click', 'auxclick', 'keydown']) ui.listen(link, event, navigate);
    return link;
  }
  if (BATTLE_RANKINGS_PAUSED) {
    footer.append(el('p', 'query-notice', '全服武将胜率榜将在有效对局积累到足够数量后开放。'));
  } else footer.append(webLink('先看看全服武将胜率榜', BATTLE_RANKINGS_URL));
  const own = button('查看本机战绩', null, () => {
    close();
    if (ctx.native.account().id === account) viewOwn();
  });
  own.classList.add('text-action', 'view-own');
  const actions = el('div', 'query-actions');
  actions.append(own, webLink('查询个人战绩', BATTLE_LOOKUP_URL));
  footer.append(actions);
  if (status.choice === 'off') {
    const cancel = button('暂不加入', null, () => dismiss(false));
    cancel.classList.add('text-action');
    footer.append(cancel);
    if (!status.neverInvite) {
      const never = button('不再提示', null, () => dismiss(true));
      never.classList.add('text-action', 'never');
      footer.append(never);
    }
  } else {
    const stop = button('停止参与', null, () => choose('off'));
    stop.classList.add('text-action');
    footer.append(stop);
  }
  const heading = el('h2', '', status.choice === 'off' ? '加入武将胜率统计' : '武将胜率统计');
  heading.id = 'battle-contribution-title';
  const header = el('header', 'dialog-heading');
  header.append(heading);
  if (status.choice !== 'off' || (study && !invitation)) {
    const closeButton = button('', null, () => close());
    closeButton.classList.add('dialog-close');
    closeButton.title = '关闭';
    closeButton.setAttribute('aria-label', '关闭');
    closeButton.append(ctx.ui.icon('close'));
    header.append(closeButton);
  }
  root.append(header, el('p', 'benefit', '一起汇总对局，让武将和各位置的胜率更有参考价值，选将时心里更有数。'), cards, error, footer);
  // This view has no access to the original contribution settings or upload queue.
  let releaseStudy;
  if (study && !invitation) {
    const area = el('div', 'study-section');
    const slot = el('div');
    area.append(el('h3', '', '对局研习台 · 战绩与 AI'),
      el('p', 'study-note', '独立服务，与上方武将胜率统计分别开启和撤回。可选山河图、排位、斗地主战绩和 AI 训练。'), slot);
    mount.append(area);
    try { releaseStudy = study.mount(slot); }
    catch { slot.textContent = '云端统计暂时不可用，请重新打开设置。'; }
  }
  shadow.append(style, mount);
  const theme = current => { for (const [key, value] of Object.entries(current?.tokens || {})) host.style.setProperty('--sgs-' + key, value); };
  theme(ctx.themes?.current);
  const untheme = ctx.themes?.subscribe(theme) || (() => {});
  const shell = doc.querySelector('[data-sgs-toolbox="core"]');
  const applyFont = () => host.style.setProperty('--sgs-font-offset', shell.style.getPropertyValue('--sgs-font-offset'));
  const font = shell ? new ctx.window.MutationObserver(applyFont) : null;
  if (font) { applyFont(); font.observe(shell, { attributes: true, attributeFilter: ['style'] }); }
  const previous = doc.activeElement;
  doc.body.append(host);
  const unwatch = controller.subscribe(() => { if (ctx.native.account().id !== account) close(); });
  const unkey = ctx.scope.listen(mount, 'keydown', event => { if (event.key === 'Escape') close(); });
  const close = ctx.scope.add(() => {
    const focused = doc.activeElement === host;
    releaseStudy?.();
    unwatch(); unkey(); untheme(); font?.disconnect(); unmount(); ui.dispose(); host.remove();
    if (focused && previous?.isConnected) previous.focus?.();
  });
  if (!invitation) mount.focus();
  return { close, host, invitation };
}
