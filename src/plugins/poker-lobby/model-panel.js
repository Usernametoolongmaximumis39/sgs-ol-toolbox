import { DEFAULT_MODEL_URL } from './live/model-advisor.js';

const STYLES = `
  .sgs-info .poker-advice{margin-top:12px;padding-top:9px;border-top:1px solid var(--sgs-border);font-size:calc(12px + var(--sgs-font-offset,0px));font-variant-numeric:tabular-nums}
  .poker-advice-head,.poker-advice-line{display:flex;align-items:center;gap:6px;min-width:0}
  .poker-advice-head{white-space:nowrap}
  .poker-advice-head strong{font-weight:600;margin-right:auto}
  .poker-advice-auto{margin-top:8px}
  .poker-advice-auto[data-running] strong,.sgs-info .poker-advice p[data-running]{color:var(--sgs-accent)}
  .sgs-info .poker-advice-head button{border-color:transparent;background:transparent;color:var(--sgs-muted);padding:3px 5px}
  .sgs-info .poker-advice-head button:is(:hover,[aria-expanded=true]){color:var(--sgs-accent)}
  .sgs-info .poker-advice p,.poker-advice-form label{display:block;margin:5px 0 0;color:var(--sgs-muted);text-wrap:pretty}
  .sgs-info .poker-advice p[data-error]{color:var(--sgs-danger)}
  .sgs-info .poker-advice-form input.sgs-input{margin-top:2px;padding:5px 6px;font-size:inherit;min-height:32px}
  .poker-advice-form{padding-bottom:6px}
  .poker-advice-form button{margin-top:7px}
  .poker-advice-line{justify-content:space-between;margin-top:4px}
  .poker-advice-line strong{color:var(--sgs-accent);font-size:1.3em}
  .poker-advice-line small{font-size:.92em;color:var(--sgs-muted);white-space:nowrap}
  .poker-advice-list{list-style:none;margin:4px 0;padding:0}
  .poker-advice-list li{padding:1px 0 3px}
  .poker-advice-list li+li{border-top:1px solid color-mix(in srgb,var(--sgs-border) 60%,transparent)}
  .poker-advice-list li:first-child{padding:1px 7px 5px;border-left:2px solid var(--sgs-accent);background:linear-gradient(90deg,color-mix(in srgb,var(--sgs-accent) 10%,transparent),transparent)}
  .poker-advice-list li:first-child .poker-advice-line{font-weight:600;color:var(--sgs-accent)}
  .poker-advice-cards{display:flex;gap:0 .4em;flex-wrap:wrap;font-size:1.08em}
  .poker-advice-cards span{white-space:nowrap}
`;

export function mountModelPanel(ctx, scope, { root, el, button, input }, advisor) {
  const section = el('section', 'poker-advice');
  section.setAttribute('aria-label', '出牌建议');
  const head = el('div', 'poker-advice-head');
  const form = el('div', 'poker-advice-form');
  form.hidden = true;
  const settings = button('设置', null, () => {
    form.hidden = !form.hidden;
    settings.setAttribute('aria-expanded', String(!form.hidden));
  });
  settings.setAttribute('aria-expanded', 'false');
  settings.setAttribute('aria-label', '模型服务设置');
  const toggle = el('input');
  toggle.type = 'checkbox';
  toggle.setAttribute('aria-label', '启用出牌建议');
  head.append(el('strong', '', '出牌建议'), settings, ctx.ui.styleSwitch(toggle));

  const address = input('模型服务地址', 'url');
  address.placeholder = DEFAULT_MODEL_URL;
  address.maxLength = 300;
  const secret = input('配对码（可选）', 'password');
  secret.placeholder = '本机默认留空';
  secret.maxLength = 160;
  const saved = advisor.settings();
  address.value = saved.url;
  secret.value = saved.token;
  for (const [title, field] of [['模型服务地址', address], ['配对码（可选）', secret]]) {
    const label = el('label', '', title);
    field.autocomplete = 'off';
    field.spellcheck = false;
    label.append(field);
    form.append(label);
  }
  const configure = () => advisor.configure(address.value.trim(), secret.value.trim());
  scope.listen(address, 'input', () => { secret.value = ''; configure(); });
  scope.listen(secret, 'input', configure);
  scope.listen(toggle, 'change', () => {
    const on = toggle.checked;
    if (configure() !== false) advisor.enable(on);
  });
  const test = button('测试连接', null, () => { if (configure() !== false) advisor.check(); });
  form.append(el('p', '', '设置仅本次有效。修改后请重新开启。'), test);
  const privacy = el('p');
  const autoHead = el('label', 'poker-advice-head poker-advice-auto');
  const auto = el('input');
  auto.type = 'checkbox';
  auto.setAttribute('aria-label', '模型接管一局');
  const autoTitle = el('strong');
  autoHead.append(autoTitle, ctx.ui.styleSwitch(auto));
  const autoState = el('p');
  autoState.setAttribute('aria-live', 'polite');
  const openingRow = el('label', 'poker-advice-head poker-advice-auto');
  const opening = el('input');
  opening.type = 'checkbox';
  opening.setAttribute('aria-label', '自弈开局');
  openingRow.append(el('strong', '', '自弈开局'), ctx.ui.styleSwitch(opening));
  const risk = el('p', '', '仅本局接管时生效。模型会选将和叫抢，抢地主可能增加倍数和损失。');
  risk.hidden = true;
  let wasTaking = false;
  scope.listen(opening, 'change', () => { risk.hidden = !opening.checked; });
  scope.listen(auto, 'change', () => advisor.takeover(auto.checked, opening.checked));
  const status = el('p');
  status.setAttribute('role', 'status');
  const result = el('div');
  result.setAttribute('aria-live', 'polite');
  section.append(el('style', '', STYLES), head, form, privacy, openingRow, risk, autoHead, autoState, status, result);
  root.append(section);
  scope.add(advisor.subscribe(() => {
    const v = advisor.view();
    if (v.reset) { address.value = DEFAULT_MODEL_URL; secret.value = ''; }
    toggle.checked = v.enabled;
    openingRow.hidden = autoHead.hidden = autoState.hidden = !v.enabled;
    openingRow.style.display = v.enabled ? '' : 'none';
    if (!v.enabled || (wasTaking && !v.taking) || v.reset) opening.checked = false;
    if (v.taking) opening.checked = Boolean(v.learned);
    opening.disabled = v.taking || !v.canTake;
    risk.hidden = !v.enabled || !opening.checked;
    wasTaking = v.taking;
    autoHead.style.display = v.enabled ? '' : 'none';
    auto.checked = v.taking;
    auto.disabled = !v.taking && !v.canTake;
    autoTitle.textContent = v.taking ? '接管中 · 点击停止' : '模型接管一局';
    autoHead.toggleAttribute('data-running', v.taking);
    autoState.toggleAttribute('data-running', v.taking);
    const record = v.total ? ' · 已提交 ' + v.plays + ' 手，最近操作为' + v.last : '';
    autoState.textContent = v.takeoverStatus ? v.takeoverStatus + record
      : '自动选将、叫地主、出牌和处理部分技能。仅一局，正常消耗欢乐豆。需手动匹配。';
    test.disabled = Boolean(v.busy);
    test.textContent = v.enabled ? '重新连接' : '测试连接';
    privacy.hidden = v.enabled && !v.plainLan;
    privacy.textContent = v.plainLan ? '局域网明文发送配对码、本人手牌和公开局面，仅连接可信设备。'
      : '开启后将本人手牌和公开局面发给' + (v.remote ? '所选服务' : '本机模型') + '。默认只显示建议。';
    status.hidden = !v.status;
    status.textContent = v.status || '';
    status.toggleAttribute('data-error', Boolean(v.error));
    result.replaceChildren();
    if (!v.choices) return;
    const top = el('div', 'poker-advice-line');
    top.append(el('span', '', '我方预计胜率'), el('strong', '', v.value));
    const list = el('ol', 'poker-advice-list');
    for (const option of v.choices) {
      const item = el('li');
      const row = el('div', 'poker-advice-line');
      row.append(el('span', '', option.title), el('small', '', '偏好 ' + option.chance));
      item.append(row);
      if (option.cards) {
        const cards = el('div', 'poker-advice-cards');
        for (const name of option.cards.split(' ')) cards.append(el('span', '', name));
        item.append(cards);
      }
      list.append(item);
    }
    result.append(top, list);
  }));
}
