import { ACCESS_URL } from '../core/access-check.js';
import { TEST_SYNC_ORIGIN } from '../core/sync-test-access.js';
import { BATTLE_LOOKUP_URL } from '../shared/battle-contributions.js';
import { PUBLIC_CHANGES_PATH } from '../shared/sync-paths.js';
import { DEVELOPMENT, MICROCLIENT, GITHUB_MARKET_URL, PUBLIC_UPDATE_URL } from '../core/distribution.js';
import { PublicMarketClient } from '../core/market-connection.js';
import { MarketClient } from '../market/client.js';

// Explicit OPTIONS itself needs CORS permission. Let the browser preflight
// an empty JSON POST and match the handler's rejection before any data operation.
function serviceList(settings, marketUrl) {
  const nodes = settings?.get('githubDirectNodes', true) !== false;
  const list = [
    { name: '兑换码与反馈', url: new URL('/health', ACCESS_URL).href },
    { name: '战绩上报', url: BATTLE_LOOKUP_URL + 'api/contribute', emptyError: 'invalid_request' },
    { name: '玩家举报', url: 'https://report.3gs.xyz/api/reports/warnings', emptyError: 'empty_body' },
    { name: '测试云同步', url: TEST_SYNC_ORIGIN + PUBLIC_CHANGES_PATH, emptyError: 'invalid_request' },
  ];
  // Electron updates run in the host with a separate network preference.
  if (!MICROCLIENT) list.push(
    { name: '核心更新', url: PUBLIC_UPDATE_URL + '/version.txt', version: true, disabled: !nodes },
    // Separate clients keep diagnostics out of the updater's state and cache.
    { name: '公开插件市场', market: fetchImpl => new PublicMarketClient(fetchImpl, {
      publicNodes: () => nodes, fallback: nodes,
    }).health() },
  );
  if (DEVELOPMENT && marketUrl && marketUrl !== GITHUB_MARKET_URL) {
    list.push({ name: '当前测试市场', market: fetchImpl => new MarketClient({ baseUrl: marketUrl, fetchImpl }).health() });
  }
  return list;
}

export const CONNECTION_STYLES = `
.connection-check{font-size:12px;line-height:1.55}
.connection-check>div{display:flex;align-items:center;justify-content:space-between;gap:4px;padding:6px 0;flex-wrap:wrap}
.connection-check>div+div{border-top:1px solid var(--sgs-border)}
.connection-check span{white-space:nowrap}
.connection-check button{color:var(--sgs-accent);min-height:30px}
.connection-check button:focus-visible{outline:2px solid var(--sgs-accent);outline-offset:1px}
.connection-check [data-state]{font-variant-numeric:tabular-nums;color:var(--sgs-muted);margin-left:auto}
.connection-check [data-state=ok]{color:var(--sgs-success,var(--sgs-accent))}
.connection-check [data-state=error]{color:var(--sgs-error,#e78276)}
.connection-check p{margin:4px 0;color:var(--sgs-muted);text-wrap:pretty}
`;

async function check(win, { url, emptyError, version, market }, controller) {
  const start = win.performance.now();
  const timer = win.setTimeout(() => controller.abort(), 8000);
  try {
    if (market) {
      await market((address, options) => win.fetch(address, {
        ...options, referrerPolicy: 'no-referrer',
        signal: win.AbortSignal.any?.([controller.signal, options.signal || controller.signal]) ?? controller.signal,
      }));
    } else {
      const response = await win.fetch(url, {
        method: emptyError ? 'POST' : 'GET',
        headers: emptyError ? { 'Content-Type': 'application/json' } : {},
        credentials: 'omit', cache: 'no-store', redirect: 'error',
        referrerPolicy: 'no-referrer', signal: controller.signal,
      });
      if (response.status !== (emptyError ? 400 : 200)) {
        return ['error', response.ok ? '响应异常' : 'HTTP ' + response.status];
      }
      if (version) {
        const raw = await response.text();
        if (raw.length > 64 || !/^\d{1,8}\.\d{1,8}\.\d{1,8}$/.test(raw.trim())) return ['error', '版本异常'];
      } else {
        const data = await response.json();
        const valid = emptyError ? data?.error === emptyError && data.ok !== true
          : data?.ok === true && data.protocol === 'redeem-https-json/1';
        if (!valid) return ['error', '响应异常'];
      }
    }
    return ['ok', '已连接 · ' + Math.round(win.performance.now() - start) + ' ms'];
  } catch (error) {
    return ['error', controller.signal.aborted ? '连接超时' : error?.name === 'SyntaxError' ? '响应异常' : '未连通或被拦截'];
  } finally {
    win.clearTimeout(timer);
  }
}

export function connectionPanel(el, win, settings, observeVerification, marketUrl) {
  return {
    id: 'core:connections', title: '连接检测', pluginIcon: 'info',
    render(root) {
      root.className = 'connection-check';
      const services = serviceList(settings, marketUrl);
      const bar = el('div'), summary = el('span', '服务连接'), button = el('button', '开始检测');
      summary.setAttribute('role', 'status');
      button.type = 'button';
      bar.append(summary, button);
      root.append(bar);
      const rows = services.map(({ name, disabled }) => {
        const row = el('div'), status = el('span', disabled ? '公共节点已关' : '未检测');
        status.dataset.state = 'idle';
        row.append(el('span', name), status);
        root.append(row);
        return status;
      });
      const access = el('div'), outcome = el('span', '未执行'), reminder = el('p');
      outcome.dataset.state = 'idle';
      access.append(el('span', '联网校验'), outcome);
      reminder.hidden = true;
      root.append(access, reminder, el('p', '检测会向各服务发送空请求或读取公开信息，不提交账号或战绩。联网校验显示本次登录结果。'));
      const unsubscribe = observeVerification?.(({state, until}) => {
        const temporary = state === 'temporary';
        outcome.dataset.state = temporary ? 'error' : state === 'verified' ? 'ok' : 'pending';
        outcome.textContent = temporary ? '暂未完成' : state === 'verified' ? '已通过' : '校验中…';
        reminder.hidden = !temporary;
        reminder.textContent = temporary ? '临时可用至 ' + new Date(until).toLocaleString('zh-CN') + '。请检查网络后重新登录。' : '';
      });
      let controllers = [], disposed = false;
      button.onclick = async () => {
        if (button.disabled || disposed) return;
        button.disabled = true;
        button.textContent = '检测中…';
        summary.textContent = '正在连接';
        controllers = services.map(() => new win.AbortController());
        await Promise.all(services.map(async (service, i) => {
          if (service.disabled) return;
          const status = rows[i];
          status.dataset.state = 'pending';
          status.textContent = '等待响应';
          const [state, label] = await check(win, service, controllers[i]);
          if (disposed) return;
          status.dataset.state = state;
          status.textContent = label;
        }));
        if (disposed) return;
        const count = rows.filter(row => row.dataset.state === 'ok').length;
        summary.textContent = count + ' / ' + services.filter(service => !service.disabled).length + ' 已连接';
        button.textContent = '重新检测';
        button.disabled = false;
        controllers = [];
      };
      return () => {
        disposed = true;
        unsubscribe?.();
        controllers.forEach(controller => controller.abort());
        button.onclick = null;
      };
    },
  };
}
