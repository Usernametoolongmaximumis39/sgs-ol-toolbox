import { SECKILL_ICON } from '../../ui/plugin-icons.js';
import { createNativeAdapter } from './native.js';
import { createController } from './controller.js';
import { GENERAL_RULE_LIMIT, ITEMS, TRIAL_PRICE, generalRule, generalRuleKey, normalize, rowLabel, trialKey, trialName } from './model.js';

export default {
  manifest: { id: 'seckill', name: '自动秒杀', version: '0.1.14', apiVersion: 1, contractVersion: 1, releaseNotes: '下单后一分钟内自动核对已购数量。15 秒仍未确认可在「处理未确认订单」中跳过本场。仅在核实未扣款后再允许重试，开启自动购买时可能立即扣款。旧单不再挡住后续场次。', minCoreVersion: '0.6.37',
    description: '按条件自动抢购武将、武将体验卡和秒杀道具', icon: SECKILL_ICON, priority: 21000, categories: ['automation'] },
  activate(ctx) {
    const reserved = ctx.core?.platform === 'microclient' && ctx.window.__SGS_TOOLBOX_SECKILL_RESERVATION__;
    if (reserved && !reserved.assignment) return;
    const controller = createController({ adapter: createNativeAdapter(ctx), settings: ctx.settings, scope: ctx.scope, permissions: ctx.permissions,
      reportError: e => ctx.reportError?.(e), notify: ctx.notify, reservation: reserved ? reserved.assignment : undefined });
    if (reserved) {
      let last;
      const report = () => {
        const value = controller.reservationResult();
        if (!value) return;
        const next = JSON.stringify(value);
        if (next === last) return;
        last = next;
        ctx.window.postMessage({ type: 'sgs-toolbox-seckill-reservation-result', report: value }, ctx.window.location.origin);
      };
      ctx.scope.add(controller.subscribe(report));
      report();
      return;
    }
    ctx.ui.registerPanel({ id: 'main', category: 'automation', render(container) {
      const doc = ctx.document, cleanups = [];
      const el = (tag, text, cls) => { const node = doc.createElement(tag); if (text !== undefined) node.textContent = text; if (cls) node.className = cls; return node; };
      const root = el('section'); root.dataset.seckill = '';
      const style = el('style'); style.textContent = `
        [data-seckill]{color:var(--sgs-text);font:12px/1.6 var(--sgs-font);min-width:0}
        [data-seckill] *{box-sizing:border-box}[data-seckill] button{font:inherit;cursor:pointer}
        [data-seckill] button:disabled{opacity:.45;cursor:not-allowed}[data-seckill] button:focus-visible{outline:1px solid var(--sgs-accent);outline-offset:2px}
        [data-seckill] .sk-heading{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-bottom:8px;border-bottom:1px solid var(--sgs-border)}
        [data-seckill] h3{font-size:13px;margin:0;display:flex;gap:6px;align-items:center}[data-seckill] .sk-power{display:flex;align-items:center;gap:7px;font-size:11px;color:var(--sgs-muted)}
        [data-seckill] .sk-note{color:var(--sgs-muted);font-size:10px;margin:8px 0;overflow-wrap:anywhere}
        [data-seckill] .sk-icon[hidden]{display:none}
        [data-seckill] .sk-review{overflow-wrap:anywhere}
        [data-seckill] .sk-review summary{color:var(--sgs-accent);padding:5px 0}
        [data-seckill] .sk-orders{max-height:260px;overflow:auto}
        [data-seckill] .sk-order{padding:6px 0;border-top:1px solid var(--sgs-border)}
        [data-seckill] .sk-order button{padding:4px 8px;min-height:30px;margin:4px 5px 0 0}
        [data-seckill] .sk-icon[aria-expanded=true]{color:var(--sgs-accent);background:var(--sgs-surface)}
        [data-seckill] .sk-general,[data-seckill] .sk-trial{margin:8px 0 10px;padding-bottom:8px;border-bottom:1px solid var(--sgs-border)}
        [data-seckill] .sk-trial-head{display:flex;align-items:baseline;justify-content:space-between;gap:4px;flex-wrap:wrap;white-space:nowrap}
        [data-seckill] .sk-trial-head span{color:var(--sgs-accent);font-size:11px;font-variant-numeric:tabular-nums}
        [data-seckill] .sk-trial .sgs-segments>button{padding-inline:1px;white-space:nowrap;min-height:28px}
        [data-seckill] .sk-trial .sk-note{margin:3px 0 6px;font-size:11px}
        [data-seckill] .sk-trial .sk-tags:empty{display:none}
        [data-seckill] .sk-suggest{border:0;border-radius:5px;background:var(--sgs-surface);color:var(--sgs-accent);min-height:28px;padding:3px 6px;max-width:100%;overflow-wrap:anywhere}
        [data-seckill] .sk-general-form{display:grid;grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr) auto;align-items:end;gap:5px}
        [data-seckill] .sk-general-form label{display:grid;gap:2px;min-width:0;color:var(--sgs-muted);font:inherit}
        [data-seckill] .sk-general-form input{width:100%;min-width:0;padding-inline:5px;font:inherit}
        [data-seckill] .sk-general .sk-note{margin:4px 0 5px;font:inherit;color:var(--sgs-muted)}
        [data-seckill] .sk-options{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px}
        [data-seckill] .sk-option{position:relative;text-align:left;min-width:0;padding:5px 8px 5px 10px;line-height:1.45;border:0;border-radius:6px;color:var(--sgs-muted);background:color-mix(in srgb,var(--sgs-surface) 55%,transparent);box-shadow:inset 0 1px color-mix(in srgb,var(--sgs-text) 3%,transparent)}
        [data-seckill] .sk-option:before{content:'';position:absolute;left:0;top:9px;bottom:9px;width:2px;background:var(--sgs-border);border-radius:2px}
        [data-seckill] .sk-option[aria-pressed=true]{color:var(--sgs-text);background:linear-gradient(110deg,color-mix(in srgb,var(--sgs-accent) 13%,transparent),color-mix(in srgb,var(--sgs-surface) 50%,transparent))}
        [data-seckill] .sk-option[aria-pressed=true]:before{background:var(--sgs-accent)}[data-seckill] .sk-option span{display:block;font-size:10px;color:var(--sgs-muted)}[data-seckill] .sk-option[aria-pressed=true] span{color:var(--sgs-accent)}
        [data-seckill] .sk-custom{display:flex;gap:5px;margin-top:9px}[data-seckill] .sk-custom input{flex:1;width:0}[data-seckill] .sk-icon{display:inline-flex;align-items:center;justify-content:center;flex:none;width:30px;min-height:30px;padding:5px;border:0;border-radius:6px;background:transparent;color:var(--sgs-muted)}[data-seckill] .sk-icon:hover{color:var(--sgs-accent);background:var(--sgs-surface)}
        [data-seckill] .sk-tags{display:flex;flex-wrap:wrap;gap:5px;margin:6px 0}[data-seckill] .sk-tag{display:flex;align-items:center;gap:3px;max-width:100%;border-radius:6px;background:var(--sgs-surface);padding-left:7px}[data-seckill] .sk-tag>span{overflow-wrap:anywhere;min-width:0}[data-seckill] .sk-tag button{width:26px;min-height:28px}
        [data-seckill] .sk-status{display:flex;align-items:flex-start;gap:5px;margin-top:8px;padding-left:8px;border-left:2px solid var(--sgs-border);color:var(--sgs-muted);font-size:11px;overflow-wrap:anywhere}[data-seckill] .sk-status p{flex:1;min-width:0;margin:3px 0}[data-seckill] .sk-status.is-error{color:var(--sgs-danger);border-color:var(--sgs-danger)}
        [data-seckill] .sk-goods{max-height:260px;overflow:auto;margin-top:4px}[data-seckill] .sk-row{display:flex;align-items:center;gap:7px;padding:8px 0;border-top:1px solid color-mix(in srgb,var(--sgs-border) 45%,transparent)}[data-seckill] .sk-row>div{flex:1;min-width:0;overflow-wrap:anywhere}[data-seckill] .sk-row small{display:block;color:var(--sgs-muted);font-size:10px;font-variant-numeric:tabular-nums}[data-seckill] .sk-row[data-selected=true]{border-left:2px solid var(--sgs-accent);padding-left:6px}[data-seckill] details{margin-top:7px}[data-seckill] summary{cursor:pointer;color:var(--sgs-muted)}[data-seckill] pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:180px;overflow:auto;color:var(--sgs-danger);font:11px/1.5 var(--sgs-font)}
      `;
      const listen = (target, type, fn) => cleanups.push(ctx.scope.listen(target, type, fn));
      const iconButton = (icon, name, fn) => { const b = el('button', undefined, 'sk-icon'); b.type = 'button'; b.title = name; b.setAttribute('aria-label', name); b.append(ctx.ui.icon(icon)); if (fn) listen(b, 'click', fn); return b; };
      const heading = el('div', undefined, 'sk-heading'), title = el('h3', '自动购买'); title.prepend(ctx.ui.icon(SECKILL_ICON));
      const power = el('label', undefined, 'sk-power'), powerText = el('span'), toggle = ctx.ui.styleSwitch(el('input')); toggle.type = 'checkbox'; toggle.setAttribute('aria-label', '自动购买所选秒杀物品');
      power.append(powerText, toggle); heading.append(title, power);
      listen(toggle, 'change', () => controller.options({ enabled: toggle.checked }));
      const note = el('p', undefined, 'sk-note'), conditions = el('div');
      const generals = el('section', undefined, 'sk-general'); generals.setAttribute('aria-label', '武将秒杀');
      const generalForm = el('form', undefined, 'sk-general-form'), priceLabel = el('label', '元宝标价'), nameLabel = el('label', '武将名（选填）');
      const price = el('input'), name = el('input'); price.className = name.className = 'sgs-input';
      price.inputMode = 'numeric'; price.maxLength = 16; price.placeholder = '如 6666'; name.maxLength = 24;
      priceLabel.append(price); nameLabel.append(name);
      const generalTags = el('div', undefined, 'sk-tags');
      function addGeneral() {
        const amount = price.value.normalize('NFKC').trim();
        const rule = /^\d+$/.test(amount) && generalRule(Number(amount), name.value);
        if (!rule) { ctx.notify('请输入正整数元宝标价'); price.focus(); return; }
        const { generals: rules } = controller.snapshot().config;
        if (rules.some(existing => generalRuleKey(existing) === generalRuleKey(rule))) { ctx.notify('这个武将条件已添加'); return; }
        if (rules.length >= GENERAL_RULE_LIMIT) { ctx.notify(`最多添加 ${GENERAL_RULE_LIMIT} 个武将条件`); return; }
        controller.options({ generals: [...rules, rule] }); name.value = price.value = '';
      }
      const appendGeneral = iconButton('play', '添加武将条件'); appendGeneral.type = 'submit';
      listen(generalForm, 'submit', event => { event.preventDefault(); addGeneral(); });
      listen(generalTags, 'click', event => {
        const key = event.target.closest('button')?.dataset.generalRule;
        if (!key) return;
        controller.options({ generals: controller.snapshot().config.generals.filter(rule => generalRuleKey(rule) !== key) });
        price.focus();
      });
      generalForm.append(priceLabel, nameLabel, appendGeneral);
      generals.append(el('strong', '武将秒杀'), el('p', '留空则抢同价未拥有武将。', 'sk-note'), generalForm, generalTags);
      const trials = el('section', undefined, 'sk-trial'), trialHead = el('div', undefined, 'sk-trial-head');
      trials.setAttribute('aria-label', '武将体验卡');
      trialHead.append(el('strong', '武将体验卡'), el('span', `1 天 · ${TRIAL_PRICE} 银两/张`));
      const modes = el('div', undefined, 'sgs-segments'), named = el('div');
      modes.setAttribute('role', 'group'); modes.setAttribute('aria-label', '体验卡购买范围');
      for (const [mode, label] of [['off', '关闭'], ['named', '指定武将'], ['all', '全部']]) {
        const button = el('button', label); button.type = 'button'; button.dataset.mode = mode;
        listen(button, 'click', () => controller.options({ trialMode: mode }, shownAccount));
        modes.append(button);
      }
      const trialForm = el('form', undefined, 'sk-custom'), trialInput = el('input', undefined, 'sgs-input');
      trialInput.maxLength = 32; trialInput.placeholder = '武将全名，如族诸葛果'; trialInput.setAttribute('aria-label', '体验卡武将名');
      const addTrial = iconButton('play', '添加体验卡武将'); addTrial.type = 'submit';
      const trialTags = el('div', undefined, 'sk-tags');
      function addTrialName(value) {
        const name = trialName(value), { trialNames } = controller.snapshot().config;
        if (!name) { ctx.notify('请输入 24 字以内的武将全名'); trialInput.focus(); return; }
        if (trialNames.some(n => trialKey(n) === trialKey(name))) { ctx.notify('已添加这名武将'); return; }
        if (trialNames.length >= GENERAL_RULE_LIMIT) { ctx.notify(`最多添加 ${GENERAL_RULE_LIMIT} 名体验卡武将`); return; }
        controller.options({ trialNames: [...trialNames, name] }, shownAccount);
        return true;
      }
      listen(trialForm, 'submit', event => { event.preventDefault(); if (addTrialName(trialInput.value)) trialInput.value = ''; });
      listen(trialTags, 'click', event => {
        const button = event.target.closest('button');
        if (button?.dataset.add) addTrialName(button.dataset.add);
        if (button?.dataset.remove) controller.options({ trialNames: controller.snapshot().config.trialNames.filter(n => trialKey(n) !== button.dataset.remove) }, shownAccount);
      });
      trialForm.append(trialInput, addTrial); named.append(trialForm, trialTags);
      trials.append(trialHead, el('p', '仅抢未永久拥有的武将，按张扣费。', 'sk-note'), modes, named);
      const options = el('div', undefined, 'sk-options'), buttons = new Map(); options.setAttribute('role', 'group'); options.setAttribute('aria-label', '自动购买目标');
      for (const [id, name, , tip] of ITEMS) {
        const b = el('button', name, 'sk-option'); b.type = 'button'; b.title = tip; b.setAttribute('aria-label', `${name}：${tip}`); const state = el('span'); b.append(state);
        listen(b, 'click', () => controller.options({ items: { ...controller.snapshot().config.items, [id]: !controller.snapshot().config.items[id] } }));
        buttons.set(id, { b, state }); options.append(b);
      }
      const custom = el('form', undefined, 'sk-custom'), input = el('input'); input.type = 'text'; input.className = 'sgs-input'; input.maxLength = 24; input.placeholder = '添加关键词，如锦鲤龙珠'; input.setAttribute('aria-label', '自定义秒杀关键词');
      const add = iconButton('play', '添加关键词', () => addKeyword()); custom.append(input, add);
      function addKeyword() {
        const value = input.value.trim(), c = controller.snapshot().config;
        if (!value) return;
        if (c.custom.length >= 20) { ctx.notify('最多添加 20 个关键词'); return; }
        if (c.custom.some(s => normalize(s) === normalize(value))) { ctx.notify('此关键词已存在'); return; }
        controller.options({ custom: [...c.custom, value] }); input.value = '';
      }
      listen(custom, 'submit', e => { e.preventDefault(); addKeyword(); });
      const tags = el('div', undefined, 'sk-tags'), statusRow = el('div', undefined, 'sk-status'), status = el('p'), refresh = iconButton('refresh', '刷新秒杀列表', () => controller.refresh());
      let editing = false;
      const edit = iconButton('settings', '设置购买条件', () => { editing = !editing; redraw(); });
      status.setAttribute('role', 'status'); statusRow.append(status, edit, refresh);
      listen(tags, 'click', e => { const kw = e.target.closest('button')?.dataset.keyword; if (kw) controller.options({ custom: controller.snapshot().config.custom.filter(s => s !== kw) }); });
      const goodsDetails = el('details', undefined, 'sgs-fold'), summary = el('summary'), goods = el('div', undefined, 'sk-goods'); goodsDetails.append(summary, goods);
      const review = el('details', undefined, 'sk-review'), reviewTitle = el('summary'), orders = el('div', undefined, 'sk-orders');
      review.append(reviewTitle, el('p', '请先核对游戏里的扣款和到账情况。处理后，其他场次的同款商品可按设置继续购买。', 'sk-note'), orders);
      let reviewSignature = '', displayedOrders = [];
      listen(orders, 'click', event => {
        const button = event.target.closest('button');
        if (!button) return;
        const order = displayedOrders[Number(button.dataset.index)], action = button.dataset.action;
        if (!order) return;
        const prompt = action === 'skip' ? '本场不再购买这件商品，其他场次的同款仍可购买。确认跳过？'
          : '请确认这笔订单没有扣款。解除后，已开启的自动购买可能立即再次扣款。允许重试？';
        if (ctx.window.confirm(order.label + '\n' + prompt)) controller.resolve(order, action);
      });
      const errors = el('details'), errorSummary = el('summary', '查看完整错误'), errorText = el('pre'); errors.append(errorSummary, errorText);
      conditions.append(generals, trials, options, custom, tags);
      root.append(style, heading, note, conditions, statusRow, review, goodsDetails, errors); container.append(root);
      let rowSignature = '', tagSignature = '', generalSignature = '', trialSignature = '', shownAccount, dynamicCleanups = [];
      const redraw = () => {
        const s = controller.snapshot(); toggle.checked = s.config.enabled; toggle.disabled = !s.account; powerText.textContent = s.config.enabled ? '已开启' : '已关闭';
        input.disabled = add.disabled = refresh.disabled = price.disabled = name.disabled = appendGeneral.disabled = !s.account;
        if (shownAccount !== s.account) { shownAccount = s.account; trialInput.value = name.value = price.value = input.value = ''; editing = false; }
        const compact = !s.hasGoods;
        if (!compact) editing = false;
        if (goodsDetails.hidden !== compact) {
          goodsDetails.hidden = compact;
          // Keep the settings button above the form when configuring the next sale.
          root.insertBefore(statusRow, compact ? conditions : review);
        }
        edit.hidden = s.hasGoods || !s.account;
        edit.setAttribute('aria-expanded', String(editing));
        conditions.hidden = compact && !editing;
        note.textContent = conditions.hidden ? '开启后会自动购买并扣除游戏货币。' : '开启后会购买满足任一已选条件的商品，并扣除对应游戏货币。';
        for (const button of modes.children) {
          button.disabled = !s.account; button.setAttribute('aria-pressed', String(button.dataset.mode === s.config.trialMode));
        }
        named.hidden = s.config.trialMode !== 'named';
        trialInput.disabled = addTrial.disabled = !s.account;
        const names = s.config.trialNames, suggestions = s.trialSuggestions;
        const trialRules = JSON.stringify([names, suggestions]);
        if (trialSignature !== trialRules) {
          trialSignature = trialRules; trialTags.replaceChildren();
          for (const name of names) {
            const tag = el('span', undefined, 'sk-tag'), remove = el('button', undefined, 'sk-icon');
            remove.type = 'button'; remove.title = `移除体验卡武将 ${name}`; remove.setAttribute('aria-label', remove.title);
            remove.dataset.remove = trialKey(name); remove.append(ctx.ui.icon('close'));
            tag.append(el('span', name), remove); trialTags.append(tag);
          }
          for (const name of suggestions) {
            const pick = el('button', `＋${name}`, 'sk-suggest'); pick.type = 'button'; pick.dataset.add = name;
            pick.title = `添加体验卡武将 ${name}`; pick.setAttribute('aria-label', pick.title); trialTags.append(pick);
          }
        }
        for (const [id, { b, state }] of buttons) { b.disabled = !s.account; b.setAttribute('aria-pressed', String(s.config.items[id])); state.textContent = s.config.items[id] ? '已选 · 自动购买' : '未选择'; }
        status.textContent = s.status; statusRow.classList.toggle('is-error', Boolean(s.error)); errors.hidden = !s.error; errorText.textContent = s.error;
        const reviewKey = JSON.stringify(s.unresolved);
        if (reviewSignature !== reviewKey) {
          reviewSignature = reviewKey; displayedOrders = s.unresolved; orders.replaceChildren();
          review.hidden = !displayedOrders.length;
          if (review.hidden) review.open = false;
          reviewTitle.textContent = `处理未确认订单（${displayedOrders.length}）`;
          displayedOrders.forEach((order, index) => {
            const item = el('div', undefined, 'sk-order');
            item.append(el('div', order.label), el('small', new Date(order.at).toLocaleString('zh-CN', { hour12: false })));
            const actions = el('div');
            for (const [action, label] of [['skip', '本场跳过'], ['retry', '未扣款，允许重试']]) {
              const button = el('button', label, 'sk-suggest'); button.type = 'button';
              button.dataset.index = String(index); button.dataset.action = action; actions.append(button);
            }
            item.append(actions); orders.append(item);
          });
        }
        const generalRules = JSON.stringify(s.config.generals);
        if (generalRules !== generalSignature) {
          generalSignature = generalRules; generalTags.replaceChildren();
          for (const rule of s.config.generals) {
            const label = `${rule.name || '全部武将'} · ${rule.price} 元宝`;
            const tag = el('span', undefined, 'sk-tag'), remove = el('button', undefined, 'sk-icon');
            remove.type = 'button'; remove.title = `删除武将条件 ${label}`; remove.setAttribute('aria-label', remove.title);
            remove.dataset.generalRule = generalRuleKey(rule); remove.append(ctx.ui.icon('close'));
            tag.append(el('span', label), remove); generalTags.append(tag);
          }
        }
        if (JSON.stringify(s.config.custom) !== tagSignature) {
          tagSignature = JSON.stringify(s.config.custom); tags.replaceChildren();
          for (const kw of s.config.custom) { const tag = el('span', undefined, 'sk-tag'), remove = el('button', undefined, 'sk-icon'); remove.type = 'button'; remove.title = `删除关键词 ${kw}`; remove.setAttribute('aria-label', remove.title); remove.append(ctx.ui.icon('close'));
            // These nodes are replaced as a group; no global subscription is retained.
            remove.dataset.keyword = kw; tag.append(el('span', kw), remove); tags.append(tag); }
        }
        const sig = compact ? '' : JSON.stringify([s.account, s.config.enabled, s.manual, s.rows]);
        if (sig === rowSignature) return;
        rowSignature = sig; dynamicCleanups.splice(0).forEach(f => f()); goods.replaceChildren();
        if (compact) { summary.textContent = ''; return; }
        const selected = s.rows.filter(r => r.selected).length;
        summary.textContent = `秒杀商品 · ${s.rows.length} 项${selected ? ` · 已选 ${selected} 项` : ''}`;
        for (const row of s.rows) {
          const item = el('div', undefined, 'sk-row'); item.dataset.selected = String(row.selected);
          const text = el('div', rowLabel(row)); text.append(el('small', `${row.state}${row.stockTotal === 0 ? ' · 库存不限' : Number.isFinite(row.stock) ? ` · 库存 ${row.stock}` : ' · 库存未知'}${row.limit === 0 ? ' · 限购不限' : Number.isFinite(row.limit) ? ` · 已购 ${row.bought}/${row.limit}` : ' · 限购未知'}`));
          const pick = el('button', s.manual === row.key ? '取消' : '优先', 'sk-icon'); pick.style.width = 'auto'; pick.type = 'button'; pick.title = s.manual === row.key ? '取消本场优先，暂停自动购买 10 分钟' : `优先购买 ${row.name}，仍需开启总开关`; pick.setAttribute('aria-label', pick.title); pick.setAttribute('aria-pressed', String(s.manual === row.key));
          pick.disabled = !row.valid || ['已结束', '限购已满', '本场已抢到', '本场已跳过', '已抢到同一武将', '已拥有武将', '等待同步武将持有状态'].includes(row.state);
          dynamicCleanups.push(ctx.scope.listen(pick, 'click', () => controller.manual(row.key))); item.append(text, pick); goods.append(item);
        }
      };
      cleanups.push(controller.subscribe(redraw)); redraw();
      return ctx.scope.add(() => { dynamicCleanups.splice(0).forEach(f => f()); cleanups.splice(0).forEach(f => f()); root.remove(); });
    } });
  },
};
