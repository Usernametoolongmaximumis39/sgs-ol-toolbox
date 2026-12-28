import { controlIcon, helpTip } from './controls.js';
import { BETA, DEVELOPMENT } from '../core/distribution.js';

export const MATERIAL_STYLES = `
.materials{display:grid;gap:7px;font-size:11px;min-width:0;font-variant-numeric:tabular-nums}
.materials .material-stat{display:flex;justify-content:space-between;align-items:center;gap:5px;white-space:nowrap}
.materials .material-stat span:last-child{color:var(--sgs-muted)}
.materials .material-stat b{color:var(--sgs-accent);font-weight:500}
.materials .material-list{display:grid;gap:4px}
.materials .material-track{height:3px;background:var(--sgs-border);border-radius:3px;overflow:hidden}
.materials .material-track div{height:100%;background:var(--sgs-accent)}
.materials .material-actions{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.materials .material-actions button{padding:4px 3px;font-size:11px;min-height:29px}
.materials .material-main{grid-column:1/-1;color:var(--sgs-accent);border-color:var(--sgs-accent);background:var(--sgs-raised)}
.materials summary{cursor:pointer;color:var(--sgs-danger)}
.materials .material-errors{overflow-wrap:anywhere;white-space:pre-wrap;max-height:120px;overflow:auto;user-select:text}
.materials [hidden]{display:none}
`;

const size = bytes => (bytes / 1e6).toFixed(1) + ' MB';
const labels = { card: '高清卡面', golden: '黄金卡牌', audio: '音乐与配音', skin: 'OL 皮肤' };

export function mountMaterialSettings(content, manager, el) {
  const doc = content.ownerDocument;
  const title = el('h3', '素材检查');
  title.append(helpTip(doc, BETA ? '测试版从公测更新服务获取清单并补齐缺失或损坏的素材。黄金卡牌仅使用本机缓存。' : '检查完整性只读取本机。下载会补齐缺失或损坏的文件，更新会先联网获取 GitHub 最新清单再补齐。黄金卡牌含两套卡面、预览和祥云卡背，由 dafeiyu-6668 在 GitHub 独立托管。下载不会自动换装。清除站点数据后需重新下载。' +
    (DEVELOPMENT ? '开发版的 OL 皮肤从本机测试市场读取。' : '')));
  const root = el('div', undefined, 'materials');
  const info = el('div', undefined, 'material-stat');
  const status = el('b'), progress = el('span');
  status.setAttribute('role', 'status');
  info.append(status, progress);
  const track = el('div', undefined, 'material-track'), fill = el('div');
  track.append(fill);
  const list = el('div', undefined, 'material-list');
  const rows = Object.entries(labels).map(([kind, label]) => {
    const row = el('div', undefined, 'material-stat');
    const detail = el('span');
    row.append(el('span', label), detail);
    list.append(row);
    return { kind, row, detail };
  });
  const note = el('div', undefined, 'muted');
  const errors = el('details'), summary = el('summary'), log = el('div', undefined, 'material-errors');
  errors.append(summary, log);
  const actions = el('div', undefined, 'material-actions');
  function action(name, key) {
    const node = el('button', name);
    node.type = 'button';
    node.dataset.material = key;
    node.onclick = () => key === 'cancel' ? manager.cancel() : manager.run(key);
    actions.append(node);
    return node;
  }
  const download = action('一键下载', 'download'), cancel = action('取消任务', 'cancel');
  download.className = cancel.className = 'material-main';
  download.prepend(controlIcon(doc, 'download'));
  const check = action('检查完整性', 'check'), update = action('更新素材', 'update');
  root.append(info, track, list, note, errors, actions);
  content.append(title, root);
  return manager.subscribe(state => {
    const { busy, phase, total, done, ready, saved, missing, damaged } = state;
    const finished = phase === 'complete';
    const message = { idle: '尚未检查', update: '获取清单中', check: '检查中', download: '下载中',
      complete: ready === total ? '素材完整' : '待补齐', cancelled: '已取消', error: '任务失败' }[phase];
    if (status.textContent !== message) status.textContent = message;
    progress.textContent = busy ? done + ' / ' + total : total + ' 份 · ' + size(state.bytes);
    track.hidden = phase === 'idle';
    fill.style.width = (total ? 100 * (busy ? done : ready) / total : 0) + '%';
    for (const { kind, row, detail } of rows) {
      const group = state.groups[kind];
      row.hidden = !group;
      if (group) detail.textContent = (phase === 'idle' ? '' : group.ready + '/') + group.count + ' 份 · ' + size(group.bytes);
    }
    note.textContent = phase === 'idle' ? '只下载缺失或损坏的 GitHub 素材。'
      : phase === 'error' ? '任务未完成，已保存的文件会保留。'
      : phase === 'cancelled' ? '已保留下载进度，可重新开始。'
      : finished && ready !== total ? '缺失 ' + missing + ' 份，损坏 ' + damaged + ' 份。可一键补齐。'
      : finished ? (state.release ? '已核对 GitHub ' + state.release + '。' : '') +
        (saved ? '已保存 ' + saved + ' 份。' : '全部通过校验。')
      : phase === 'update' ? '正在读取 GitHub 最新清单。' : '已通过 ' + ready + ' 份，已下载 ' + saved + ' 份。';
    if (BETA) note.textContent = note.textContent.replace('GitHub', '公测更新服务');
    errors.hidden = !state.errors.length;
    if (state.errors.length) {
      summary.textContent = '查看失败详情（' + state.errors.length + '）';
      log.textContent = state.errors.join('\n');
    } else errors.open = false;
    download.hidden = !!busy;
    cancel.hidden = !busy;
    check.disabled = update.disabled = !!busy;
  });
}
