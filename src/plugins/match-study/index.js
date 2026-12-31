import { attachMatchStats } from '../../shared/stats/index.js';
import { betaOrigin } from '../../shared/stats/config.js';
import { mountStats } from '../../shared/stats/panel.js';
import { offerResults } from '../../shared/stats/offer.js';
import { createRecording } from './recording.js';
import { ResourceScope } from '../../core/resources.js';

export const manifest = {
  id: 'match-study', name: '对局研习台', version: '0.1.3', apiVersion: 1, contractVersion: 1,
  minCoreVersion: '0.7.133', priority: 32100, categories: ['info'], journalEvents: [],
  icon: { paths: ['M3 4h5q4 0 4 4v13q0-3-4-3H3zM21 4h-5q-4 0-4 4v13q0-3 4-3h5z', 'M6 9h3M6 13h3M15 13l3-4'] },
  releaseNotes: '修复部分开局和山河图座位加载较慢时漏录的问题，新增仅本机可见的录制诊断。AI 训练仍需单独同意，上传范围和撤回方式不变。',
  description: '独立服务。经同意跨境同步山河图、排位和斗地主战绩，可另选 AI 训练。旧授权已失效。',
};

const settingsPath = '信息 → 对局研习台 → 云端统计';

// Only the offline rehearsal page exercises the actual controls without opening the player journal,
// observing games, storing a decision or creating a network session.
function preview(ctx, container) {
  const scope = new ResourceScope();
  const close = ctx.scope.add(() => scope.dispose());
  const listeners = new Set();
  const state = { host: true, account: true, ready: true, manualOffer: true, preview: true,
    epoch: 0, decision: 0, offer: false, info: '' };
  const refresh = () => { for (const fn of listeners) fn(); };
  const client = {
    view: () => state,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    requestOffer() { state.offer = true; refresh(); },
    apply(option) {
      state.offer = false;
      const label = { local: '仅本机使用', training: '战绩与 AI 训练', results: '仅上报战绩' }[option.action] || '自定义范围';
      state.info = '本地预览 · ' + label + '。未保存授权，未采集或上传。';
      refresh();
    },
  };
  const address = betaOrigin;
  offerResults({ window: ctx.window, document: ctx.document, scope, study: true }, client, settingsPath, address);
  scope.add(mountStats(container, client, address, true));
  return close;
}

export function activate(ctx) {
  const rehearsal = ctx.core?.distribution === 'dev' &&
    ['127.0.0.1', 'localhost', '[::1]', ''].includes(ctx.window.location.hostname);
  const recording = createRecording();
  const study = !rehearsal && attachMatchStats(ctx, { settingsPath, recording });
  ctx.ui.registerPanel({ id: 'study', category: 'info', render(container) {
    if (study) {
      const unmount = study.mount(container);
      const detach = recording.mount(container);
      return ctx.scope.add(() => { detach(); unmount(); });
    }
    if (rehearsal) return preview(ctx, container);
    const note = ctx.document.createElement('p');
    note.textContent = '对局研习台未启动。请使用 0.7.133 或更新的核心，在经典版游戏页检查插件权限。当前不采集、不上报。';
    container.append(note);
    return () => note.remove();
  } });
}

export default { manifest, activate };
