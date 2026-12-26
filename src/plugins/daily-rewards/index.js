import { DAILY_REWARDS_ICON } from '../../ui/plugin-icons.js';
import { isNativeNodeMounted } from '../../shared/native-tree.js';
import { read } from '../../shared/safe-read.js';
import { createNativeAdapter } from './native.js';
import { createRewardsController } from './controller.js';
import { createCodeSources } from './code-sources.js';
import { rewardExclusions } from './exclusions.js';
import { createExchangeController } from './exchange.js';
import { createExchangeAdapter } from './exchange-native.js';
import { createExchangeUI } from './exchange-ui.js';
import { DAILY_FREE_GIFT_KEY } from './daily-free-gift.js';
import { createRewardPermissions } from './permissions.js';

const startupScene = /(?:^|\.)(?:MainNullScene|LoadingScene|LoginScene|CreateUserScene|CreateRoleScene)$/;

function rewardSceneReady(ctx) {
  const { game, window: win } = ctx;
  const demo = win.__SGS_TOOLBOX_DEMO__;
  // Newer cores can distinguish a mounted scene from the pending scene model.
  const rendered = !demo && typeof game.getRenderedScene === 'function';
  const scene = read(() => rendered ? game.getRenderedScene() : game.getScene());
  const name = read(() => scene.SceneName || scene.sceneName);
  return typeof name === 'string' && name.length > 0 && !startupScene.test(name) && !read(() => game.isReplay?.(scene))
    && read(() => scene.initialized) !== false && read(() => scene.visible) !== false && read(() => scene.destroyed) !== true
    && (rendered || !!demo || read(() => isNativeNodeMounted(scene, (win.Laya ?? win.laya)?.stage, 64)) === true);
}

export default {
  manifest: { id: 'daily-rewards', name: '日常领奖', version: '0.7.68', apiVersion: 1, contractVersion: 1,
    releaseNotes: '修复在线奖励、邮件和部分活动漏领，增加主线章节基础奖励和累计祈福达标奖励。根据设置申请剪贴板、上传或消费权限。发财树代购开启后缺少道具时每次最多消耗 200 元宝。', minCoreVersion: '0.6.38', categories: ['automation'], icon: DAILY_REWARDS_ICON, priority: 20000,
    description: '签到、任务、邮件与活动自动领奖' },
  activate(ctx) {
    const native = createNativeAdapter(ctx, () => rewardSceneReady(ctx));
    const grants = createRewardPermissions(ctx);
    const controller = createRewardsController({ adapter: native, settings: ctx.settings, scope: ctx.scope, grants, sources: createCodeSources(ctx.window, { core: ctx.core }) });
    const exchangeAdapter = createExchangeAdapter(ctx, native);
    const exchange = createExchangeController({ adapter: exchangeAdapter, settings: ctx.settings, grants, enabled: controller.automaticEnabled });
    const exchangeUI = createExchangeUI(ctx, exchange, exchangeAdapter);
    const exchangeLabels = new Set();
    function onExchangeUpdate(reply) {
      if (reply) exchange.reply(reply.id, reply.result);
      else exchange.tick();
    }
    const exchangeTick = () => {
      exchangeAdapter.bind(onExchangeUpdate);
      exchange.tick();
      // Request only after the account/day transition has invalidated the snapshot.
      const account = exchangeAdapter.account();
      if (account && ctx.settings.get(`account:${account}:shop-exchange`, {}).selected?.length) exchangeAdapter.refresh();
      exchangeUI.refresh();
      if (exchangeLabels.size) {
        const { status } = exchange.view();
        for (const label of exchangeLabels) if (label.textContent !== status) label.textContent = status;
      }
    };
    ctx.scope.interval(exchangeTick, 250); ctx.scope.add(() => exchange.stop());
    ctx.ui.registerPanel({ id: 'main', title: '日常领奖', category: 'automation', priority: 32768, render(container) {
      const doc = ctx.document;
      const el = (tag, text, className) => { const node = doc.createElement(tag); if (text !== undefined) node.textContent = text; if (className) node.className = className; return node; };
      const root = el('section'); root.dataset.dailyRewards = 'main';
      const style = el('style');
      style.textContent = `
        [data-daily-rewards] .reward-heading{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-bottom:3px;border-bottom:1px solid color-mix(in srgb,var(--sgs-border) 45%,transparent)}
        [data-daily-rewards] .reward-heading h3{display:flex;align-items:center;gap:7px;margin:0;font-size:13px;color:var(--sgs-accent)}
        [data-daily-rewards] button{touch-action:manipulation}
        [data-daily-rewards] button:disabled{cursor:not-allowed;opacity:.78;box-shadow:none}
        [data-daily-rewards] .reward-card:disabled:before{opacity:.45}
        [data-daily-rewards] button:focus-visible{outline:1px solid var(--sgs-accent);outline-offset:1px}
        [data-daily-rewards] .reward-toggle{display:inline-flex;align-items:center;justify-content:center;gap:3px;padding:4px 1px;border:0;border-radius:5px;font-size:11px;line-height:16px;white-space:nowrap;color:var(--sgs-muted);background:transparent;box-shadow:none}
        [data-daily-rewards] .reward-toggle[aria-checked=true],[data-daily-rewards] .reward-toggle:hover:not(:disabled){color:var(--sgs-accent)}
        [data-daily-rewards] .reward-switch{gap:5px;min-height:28px;padding-inline:0}
        [data-daily-rewards] .reward-rail{position:relative;flex:none;width:30px;height:18px;border:1px solid var(--sgs-border);border-radius:9px;background:var(--sgs-bg);background-image:linear-gradient(transparent,var(--sgs-surface));box-shadow:inset 0 1px 3px #0004}
        [data-daily-rewards] .reward-rail:after{content:'';position:absolute;top:3px;left:3px;width:10px;height:10px;border-radius:50%;background:var(--sgs-muted);box-shadow:0 1px 2px #0005;transition:transform .15s,background .15s}
        [data-daily-rewards] [aria-checked=true] .reward-rail{background:var(--sgs-accent);border-color:var(--sgs-accent)}
        [data-daily-rewards] [aria-checked=true] .reward-rail:after{transform:translateX(12px);background:var(--sgs-bg)}
        [data-daily-rewards] [data-reward-exclusions]{display:grid;grid-template-columns:minmax(max-content,1fr) minmax(0,1fr);gap:4px;margin:6px 0}
        [data-daily-rewards] .reward-card{position:relative;display:flex;align-items:center;justify-content:space-between;gap:3px;min-width:0;min-height:32px;padding:5px 5px 5px 7px;border:1px solid var(--sgs-border);border-color:color-mix(in srgb,var(--sgs-border) 40%,transparent);border-radius:7px;font-size:11px;line-height:18px;white-space:nowrap;color:var(--sgs-text);background:var(--sgs-surface);background:linear-gradient(140deg,color-mix(in srgb,var(--sgs-accent) 7%,transparent),color-mix(in srgb,var(--sgs-surface) 20%,transparent));transition:border-color .15s,color .15s}
        [data-daily-rewards] .reward-card:before{content:'';position:absolute;left:0;top:8px;bottom:8px;width:2px;border-radius:2px;background:var(--sgs-accent)}
        [data-daily-rewards] .reward-mark{flex:none;font-size:10px;color:var(--sgs-accent)}
        [data-daily-rewards] .reward-card.is-excluded{color:var(--sgs-muted);background:#0001;background:color-mix(in srgb,var(--sgs-border) 10%,var(--sgs-surface));border-color:color-mix(in srgb,var(--sgs-border) 25%,transparent)}
        [data-daily-rewards] .reward-card.is-excluded:before{display:none}
        [data-daily-rewards] .is-excluded .reward-name{text-decoration:line-through;text-decoration-thickness:1px}
        [data-daily-rewards] .is-excluded .reward-mark{color:inherit}
        [data-daily-rewards] .reward-card:hover:not(:disabled){border-color:var(--sgs-accent)}
        [data-daily-rewards] .reward-tree{margin:8px 0 10px}
        [data-daily-rewards] .reward-tree-title{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:2px 5px;margin:0 0 5px;font-size:11px;line-height:1.5;white-space:nowrap;color:var(--sgs-text)}
        [data-daily-rewards] .reward-tree-title span:last-child{color:var(--sgs-accent)}
        [data-daily-rewards] .reward-tree-options{display:grid;grid-template-columns:1fr 1fr;gap:3px;background:var(--sgs-surface);padding:3px;border-radius:8px}
        [data-daily-rewards] .reward-tree-options button{font-size:11px;min-width:0;min-height:29px;border:0;border-radius:6px;white-space:nowrap;background:transparent;box-shadow:none;color:var(--sgs-muted);padding:4px}
        [data-daily-rewards] .reward-tree-options button:hover:enabled{color:var(--sgs-text)}
        [data-daily-rewards] .reward-tree-options button[aria-pressed=true]{color:var(--sgs-accent);font-weight:600;background:var(--sgs-raised);box-shadow:inset 0 -2px var(--sgs-accent)}
        [data-daily-rewards] [data-reward-code-options]{display:grid;gap:5px;margin:6px 0}
        [data-daily-rewards] [data-reward-code-options]>.muted{font-size:10px;margin:0;white-space:nowrap}
        [data-daily-rewards] .reward-code-toggles{display:grid;grid-template-columns:1fr minmax(max-content,1.25fr) 1fr;flex:1;gap:2px;padding:2px;border-radius:7px;background:#0002;background:color-mix(in srgb,var(--sgs-border) 16%,var(--sgs-surface));box-shadow:inset 0 1px 3px #0002}
        [data-daily-rewards] .reward-code-toggles button{min-height:28px}
        [data-daily-rewards] .reward-code-toggles [aria-checked=true]{background:#ffffff0d;background:linear-gradient(color-mix(in srgb,var(--sgs-accent) 18%,transparent),color-mix(in srgb,var(--sgs-accent) 7%,transparent));box-shadow:inset 0 -2px var(--sgs-accent)}
        [data-daily-rewards] .reward-code-toggles .sgs-line-icon{width:13px;height:13px}
        [data-daily-rewards] .reward-status{font-size:11px;line-height:1.4;margin:4px 0 0;padding:1px 0 1px 7px;border-left:2px solid var(--sgs-border);overflow-wrap:anywhere}
        [data-daily-rewards] .reward-status.is-error{color:var(--sgs-danger);border-color:var(--sgs-danger)}
        @media(prefers-reduced-motion:reduce){[data-daily-rewards] .reward-card,[data-daily-rewards] .reward-rail:after{transition:none}}
      `;
      const inputs = {};
      let displayedAccount;
      function setOption(key, value) {
        const state = controller.snapshot();
        if (state.account !== displayedAccount || !state.accountReady || value === state.config[key]) return render(state);
        controller.options({ [key]: value ?? !state.config[key] });
      }
      const option = (key, label, { exclusion = false, inverted = false, switchRail = false, accessibleLabel = label } = {}) => {
        const button = el('button', undefined, exclusion ? 'reward-card' : `reward-toggle${switchRail ? ' reward-switch' : ''}`);
        button.type = 'button'; button.dataset.rewardOption = key;
        if (inverted) button.dataset.rewardInverted = '';
        button.setAttribute('aria-label', accessibleLabel);
        if (!exclusion) button.setAttribute('role', 'switch');
        if (switchRail) { const rail = el('span', undefined, 'reward-rail'); rail.setAttribute('aria-hidden', 'true'); button.append(rail); }
        if (['codes', 'clipboardCodes', 'shareCodes'].includes(key)) button.append(ctx.ui.icon(({ codes: 'gift', clipboardCodes: 'clipboard', shareCodes: 'share' })[key]));
        const name = el('span', label, 'reward-name'); button.append(name);
        if (exclusion) { const mark = el('span', '领取', 'reward-mark'); mark.setAttribute('aria-hidden', 'true'); button.append(mark); }
        button.addEventListener('click', () => setOption(key)); inputs[key] = button;
        return button;
      };
      const heading = el('div', undefined, 'reward-heading'); heading.append(el('h3', '自动领取'), option('automatic', '已关闭', { switchRail: true, accessibleLabel: '自动领取' }));
      heading.querySelector('h3').prepend(ctx.ui.icon(DAILY_REWARDS_ICON));
      const excluded = el('div'); excluded.dataset.rewardExclusions = ''; excluded.setAttribute('role', 'group'); excluded.setAttribute('aria-label', '点按排除不领取的奖励');
      excluded.append(...rewardExclusions.map(([key, name]) => option(key, name, { exclusion: true, accessibleLabel: `不领取${name}` })));
      excluded.append(option('mail', '邮件', { exclusion: true, inverted: true, accessibleLabel: '不领取邮件' }), option('autoFlip', '免费翻翻', { exclusion: true, inverted: true, accessibleLabel: '不自动免费翻翻' }));
      excluded.title = '可先选好领取范围，再开启自动领取。划掉的奖励会跳过。';
      const tree = el('div', undefined, 'reward-tree');
      const treeTitle = el('div', undefined, 'reward-tree-title');
      treeTitle.append(el('span', '发财树缺道具时'), el('span', '每次最多 200 元宝'));
      const treeOptions = el('div', undefined, 'reward-tree-options');
      treeOptions.setAttribute('role', 'group');
      treeOptions.setAttribute('aria-label', '发财树缺少砍树道具时，每次购买最多消耗 200 元宝');
      for (const paid of [false, true]) {
        const button = el('button', paid ? '允许元宝购买' : '仅免费');
        button.type = 'button'; button.dataset.treePaid = String(paid);
        button.title = paid ? '缺少砍树道具时可自动购买，每次最多消耗 200 元宝。仅对本机当前账号生效。' : '优先使用已有砍树道具，缺少时仅兑换免费道具。';
        button.addEventListener('click', () => setOption('treePaid', paid));
        treeOptions.append(button);
      }
      tree.append(treeTitle, treeOptions);
      const codes = el('div'); codes.dataset.rewardCodeOptions = '';
      codes.setAttribute('role', 'group'); codes.setAttribute('aria-label', '兑换码');
      const codeToggles = el('div', undefined, 'reward-code-toggles');
      codeToggles.append(option('codes', '领取', { accessibleLabel: '领取兑换码' }), option('clipboardCodes', '剪贴板', { accessibleLabel: '读取剪贴板' }), option('shareCodes', '共享', { accessibleLabel: '共享兑换码' }));
      codes.append(el('span', '兑换码 · 独立开关', 'muted'), codeToggles);
      codes.title = '自动检查完整序列号及4–8字中文短口令，可夹带少量英文数字；中文口令每行一个，无法识别的行会跳过并继续处理其他行。特殊口令可标注“兑换码：口令”。只兑换未尝试的新码；共享默认关闭，开启后仅上报游戏确认成功的单个码。';
      const status = el('p', undefined, 'muted reward-status'); status.setAttribute('role', 'status'); status.dataset.rewardsStatus = '';
      const pending = el('div', undefined, 'reward-pending'); pending.dataset.rewardsUnconfirmed = ''; pending.hidden = true;
      pending.setAttribute('aria-label', '领取状态待核对的项目');
      const pendingStyle = el('style'); pendingStyle.textContent = '.reward-pending{margin:4px 0 10px;padding-left:9px;border-left:2px solid var(--sgs-border);font-size:11px;line-height:1.7;color:var(--sgs-muted)}.reward-pending p{margin:3px 0;white-space:pre-wrap;overflow-wrap:anywhere}.reward-pending[hidden]{display:none}';
      root.append(style, pendingStyle, heading, excluded, tree, codes, status, pending);
      container.append(root);
      const render = state => {
        displayedAccount = state.account;
        for (const button of treeOptions.children) {
          button.disabled = !state.accountReady;
          button.setAttribute('aria-pressed', String(button.dataset.treePaid === String(state.config.treePaid)));
        }
        for (const [key, input] of Object.entries(inputs)) {
          const checked = !!state.config[key], exclusion = input.classList.contains('reward-card');
          const excluded = input.hasAttribute('data-reward-inverted') ? !checked : checked;
          input.setAttribute(exclusion ? 'aria-pressed' : 'aria-checked', String(exclusion ? excluded : checked));
          input.disabled = !state.accountReady;
          if (exclusion) {
            input.classList.toggle('is-excluded', excluded);
            input.querySelector('.reward-mark').textContent = excluded ? '跳过' : '领取';
            input.title = !state.accountReady ? '登录后可调整' : key === 'autoFlip' ? `${checked ? '已选择' : '已跳过'}：只续翻用户已开始轮次中的免费一张，五张全未翻时不操作` : `${state.config.automatic ? '' : '开启自动领取后生效。'}${excluded ? '已排除，点击恢复领取' : '已选择，点击排除'}${input.querySelector('.reward-name').textContent}`;
          }
        }
        inputs.automatic.querySelector('.reward-name').textContent = state.config.automatic ? '已开启' : '已关闭';
        status.classList.toggle('is-error', !!state.sourceError);
        status.textContent = state.sourceError ? `${state.status}；${state.sourceError}` : state.status; status.title = state.sourceError || state.sourceStatus;
        const uncertainTasks = state.issues.filter(item => item.key === DAILY_FREE_GIFT_KEY || ['pending','unconfirmed','interrupted'].includes(item.status));
        pending.hidden = !uncertainTasks.length;
        pending.replaceChildren(...uncertainTasks.map(item => {
          const id = /^(?:task|quest):(\d+)/.exec(item.key)?.[1];
          const label = item.label === item.key ? '未命名领奖项目' : item.label;
          const row = el('p', `${item.status === 'rejected' ? '领取失败' : '待核对'} · ${label}${id && !label.includes(`任务 ${id}`) ? `（任务 ${id}）` : ''}`);
          if (item.key === DAILY_FREE_GIFT_KEY) row.title = item.text;
          return row;
        }));
      };
      controller.refresh(); render(controller.snapshot());
      const off = controller.subscribe(render);
      const exchangeStatus = el('p', exchange.view().status, 'muted reward-status');
      root.append(exchangeStatus); exchangeLabels.add(exchangeStatus);
      return () => { exchangeLabels.delete(exchangeStatus); off(); root.remove(); };
    } });
  },
};
