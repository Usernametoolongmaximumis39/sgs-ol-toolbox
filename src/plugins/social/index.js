import { SOCIAL_ICON } from '../../ui/plugin-icons.js';
import { createFriendManagement } from './friends.js';
import { userId } from './model.js';
import { DROP_NOTICE_FILTER, chatFilterEnabled, createChatEnhancements } from './chat.js';
import { ResourceScope } from '../../core/resources.js';
import { downloadJSON } from '../../shared/info-runtime.js';
import { requestNative } from '../../shared/request-native.js';
import { createLampTracking, createLampBanner } from './lamps.js';
import { installRoomFilter } from './room-filter.js';
import { PREFERENCES_RESTORED } from '../../shared/sync-paths.js';
import { createChatBubbles, renderBubblePanel } from './bubbles.js';
import { renderChatPhrases } from './chat-phrases.js';

export const manifest = {
  id: 'social', name: '好友与聊天', version: '0.1.51', apiVersion: 1, contractVersion: 1,
  releaseNotes: '原版截图会暂时恢复好友排序、聊天气泡和房间列表，隐藏置顶按钮、快捷聊天和表情入口。', minCoreVersion: '0.6.185',
  description: '好友置顶进房、聊天过滤、快捷台词、黄豆表情与本地气泡',
  journalEvents: ['ClientLoginRep'],
  icon: SOCIAL_ICON,
  priority: 30300, categories: ['tools'],
};

export function activate(ctx) {
  const banner = createLampBanner(ctx);
  const friends = createFriendManagement(ctx, banner);
  const lamps = createLampTracking(ctx, friends, banner);
  ctx.scope.listen(ctx.window, PREFERENCES_RESTORED, event => {
    if (!Array.isArray(event.detail)) return;
    if (event.detail.includes('friends')) friends.reload();
    if (event.detail.includes('friendLamps')) lamps.reload();
  });
  const chat = createChatEnhancements(ctx);
  const bubbles = createChatBubbles(ctx);
  installRoomFilter(ctx);
  ctx.ui.registerPanel({ id: 'bubbles', category: 'tools', render(container) {
    return renderBubblePanel(ctx, container, bubbles);
  } });
  ctx.ui.registerPanel({ id: 'chat-phrases', category: 'tools', render(container) {
    return renderChatPhrases(ctx, container);
  } });
  ctx.ui.registerPanel({ id: 'history', category: 'tools', render(container) {
    return renderHistory(ctx, container, friends, lamps, chat);
  } });
}

export function renderHistory(ctx, container, friends, lamps, chat) {
  const local = new ResourceScope(), doc = ctx.document;
  const root = doc.createElement('section'); root.className = 'sgs-social';
  const style = doc.createElement('style');
  style.textContent = `.sgs-social{color:var(--sgs-text);font:calc(12px + var(--sgs-font-offset, 0px))/1.65 var(--sgs-font,sans-serif);min-width:0}.sgs-social p{margin:0 0 10px;overflow-wrap:anywhere}.sgs-social .social-muted{color:var(--sgs-muted)}.sgs-social .social-actions{display:flex;align-items:center;gap:6px;margin:0 0 10px}.sgs-social button{display:inline-flex;align-items:center;gap:6px;min-height:32px;padding:5px 10px;border:1px solid var(--sgs-border);border-radius:7px;background:var(--sgs-raised);color:var(--sgs-text);font:inherit;cursor:pointer}.sgs-social button:hover{color:var(--sgs-accent);border-color:var(--sgs-accent)}.sgs-social button:focus-visible{outline:2px solid var(--sgs-accent);outline-offset:2px}.sgs-social button:disabled{opacity:.45;cursor:not-allowed}.sgs-social button svg{width:15px;height:15px}.sgs-social ol{list-style:none;padding:0;margin:12px 0;max-height:260px;overflow:auto}.sgs-social ol:empty{display:none}.sgs-social li{padding:8px 0;border-top:1px solid var(--sgs-border);overflow-wrap:anywhere}.sgs-social li small{display:block;color:var(--sgs-muted)}.sgs-social li strong{color:var(--sgs-accent);font-weight:500}
    .sgs-social .social-filter{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:32px;cursor:pointer}
    .sgs-social .social-filters{margin-bottom:10px;padding-bottom:5px;border-bottom:1px solid var(--sgs-border)}`;
  const filters = doc.createElement('div'); filters.className = 'social-filters';
  { const key = DROP_NOTICE_FILTER, title = '过滤出货通知';
    const label = doc.createElement('label'); label.className = 'social-filter';
    const toggle = ctx.ui.styleSwitch(doc.createElement('input'));
    toggle.type = 'checkbox'; toggle.checked = chatFilterEnabled(ctx, key);
    label.append(title, toggle); filters.append(label);
    local.listen(toggle, 'change', () => {
      try { ctx.settings.set(key, toggle.checked); }
      catch (error) { toggle.checked = chatFilterEnabled(ctx, key); ctx.reportError?.(error); return; }
      chat?.tick();
    });
  }
  const intro = ctx.ui.helpTip('在游戏好友菜单中置顶或取消置顶。登录后依次查询置顶好友的将灯，同一次登录中每位好友间隔至少 1 小时，首次建立基准。每分钟保存好友昵称。新增永久拥有的武将在游戏上部提醒，点击叉关闭。将灯不能判断是否付费。好友名单、置顶、改名和将灯随云端备份同步。');
  const status = doc.createElement('p'); status.dataset.socialStatus = ''; status.setAttribute('role', 'status');
  const button = doc.createElement('button'); button.type = 'button'; button.dataset.socialExport = ''; button.textContent = '导出好友记录';
  button.title = '下载当前账号的好友、改名、本机主动删除与武将记录';
  const history = doc.createElement('ol'); history.dataset.socialHistory = ''; history.setAttribute('aria-label', '好友变化记录');
  const empty = doc.createElement('p'); empty.className = 'social-muted';
  const error = doc.createElement('p'); error.style.color = 'var(--sgs-danger)'; error.setAttribute('role', 'alert');
  const actions = doc.createElement('div'); actions.className = 'social-actions'; actions.append(button, intro);
  root.append(style, filters, status, error, actions, history, empty); container.append(root);
  let stamp, lastError;
  function render() {
    const next = friends.current?.(), statusError = friends.status?.();
    if (next && stamp === next && lastError === statusError) return;
    stamp = next; lastError = statusError;
    const data = friends.getRecord();
    button.disabled = !data.accountId;
    error.hidden = !data.error; error.textContent = data.error || '';
    status.hidden = !!data.accountId; status.textContent = data.accountId ? '' : '等待登录与好友资料';
    empty.textContent = data.changes.length ? '昵称变化仅表示可能改名，用户 ID 保持不变。导出包含已保存的好友和全部改名记录。' : '尚未发现好友昵称变化。首次记录作为比较基准。';
    if (Object.values(data.friends).some(f => f.missingAt)) empty.textContent += ' 好友消失无法判断由哪一方删除。';
    history.replaceChildren();
    for (const [id, friend] of Object.entries(data.friends).filter(([, f]) => f.missingAt).sort((a,b) => b[1].missingAt-a[1].missingAt)) {
      const row = doc.createElement('li'), name = doc.createElement('strong'), detail = doc.createElement('small');
      name.textContent = `${friend.name} · 好友消失`;
      detail.textContent = `ID：${id} · 可能你将其删除了或者被删除。`;
      row.append(name, detail); history.append(row);
    }
    for (const change of [...data.changes].sort((a, b) => b.at - a.at)) {
      const row = doc.createElement('li'), names = doc.createElement('strong'), detail = doc.createElement('small');
      names.textContent = `${change.from} → ${change.to}`;
      detail.textContent = `${change.id} · ${new Date(change.at).toLocaleString()}`;
      row.append(names, detail); history.append(row);
    }
  }
  let exporting = false;
  local.listen(button, 'click', async () => {
    const id = friends.getRecord().accountId;
    if (!id || exporting) return;
    exporting = true;
    try {
      await requestNative(ctx, 'files', '将当前账号的好友名单、改名记录和武将记录导出到本机。', () => {
        if (local.closed || (ctx.native && userId(ctx.native.account().id) !== userId(id))) return;
        const data = friends.getRecord();
        if (data.accountId === id) downloadJSON(ctx, `好友-${id}.json`, { ...data, ownedGenerals: lamps?.getRecords() ?? {} });
      });
    } catch (error) { if (!local.closed) ctx.reportError?.(error); }
    finally { exporting = false; }
  });
  local.interval(render, 1000); render();
  return ctx.scope.add(() => { local.dispose(); root.remove(); });
}

export default { manifest, activate };
