import { openLab } from './lab.js';
import { defaults } from './controller.js';

// The same form runs in PC's shadow root, the mobile userscript and the Android WebView.
// Start/stop are commands, never saved boolean settings that could resume after login.
const css = [
  '.shr{font:inherit;line-height:1.55;font-family:var(--sgs-font,system-ui);color:var(--sgs-text,inherit);min-width:0;padding:6px 2px;overflow-wrap:anywhere}',
  '.shr *{box-sizing:border-box}.shr p{margin:5px 0}.shr small{display:block;opacity:.86;font-size:12px}',
  '.shr label{display:grid;grid-template-columns: minmax(86px,34%) minmax(0,1fr);align-items:center;gap:6px;margin:7px 0}',
  '.shr input,.shr select,.shr textarea,.shr button{display:block;width:100%;max-width:100%;min-width:0;min-height:34px;font:inherit;line-height:1.4;border:1px solid var(--sgs-border,#897960);border-radius:6px;padding:5px 7px;background:var(--sgs-raised,#322f2b);color:var(--sgs-text,#fff2d4)}',
  '.shr textarea{resize:vertical}.shr summary,.shr button{cursor:pointer}.shr summary{min-height:34px;line-height:1.6;padding:5px 0}.shr button{font-weight:600;margin-top:10px;background:var(--sgs-accent);color:var(--sgs-bg)}',
  '.shr button[data-live=true]{background:var(--sgs-danger);color:var(--sgs-bg)}.shr :focus-visible{outline:2px solid var(--sgs-accent,#deb764);outline-offset:1px}',
  '.shr .progress{border-left:3px solid var(--sgs-accent,#c49b55);padding-left:9px;margin:7px 0 12px}.shr [hidden]{display:none}',
].join('\n');

export function mountRunner(container, runner) {
  const doc = container.ownerDocument, fields = {}, initial = { ...defaults, missing: 'first', ...runner.snapshot()?.settings };
  const el = (tag, text) => {
    const n = doc.createElement(tag);
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const root = el('section'), info = el('div'), status = el('p'), counts = el('strong'), last = el('small');
  root.className = 'shr';
  info.className = 'progress';
  status.setAttribute('role', 'status');
  info.append(counts, status, last);
  root.append(el('style', css), el('strong', '单人挂机' + (runner.version ? ' · ' + runner.version : '')), info);
  function field(key, title, list, parent = root) {
    const row = el('label'), control = el(Array.isArray(list) ? 'select' : list === 'multi' ? 'textarea' : 'input');
    control.name = key;
    if (Array.isArray(list)) {
      for (const [value, label] of list) {
        const opt = el('option', label);
        opt.value = value;
        control.append(opt);
      }
    } else if (list === 'multi') {
      control.rows = 2;
      control.placeholder = '每行一个名字或 ID，也可用逗号分隔';
    } else if (list) {
      control.type = 'number'; control.min = list.min; control.max = list.max; control.step = '1';
    }
    control.value = initial[key] ?? '';
    fields[key] = control;
    row.append(el('span', title), control);
    parent.append(row);
    return row;
  }
  field('policy', '实战策略', [['model', '4.1 自动搭配 · V0031'], ['basic', '基础规则 · 首项奖励']]);
  field('unit', '计数方式', [['battle', '节点战斗'], ['run', '整轮山河图']]);
  field('target', '目标局数', { min: 1, max: 100 });
  const boundary = el('small');
  root.append(boundary);
  field('difficulty', '新局难度', [[0, '普通 / 已解锁默认'], [-1, '跟随上次 / 游戏默认'],
    ...Array.from({ length: 100 }, (_, i) => [i + 1, i === 10 ? '困难 1（ID 11）' : '指定难度 ID ' + (i + 1)])]);
  field('route', '路线偏好', [['advance', '默认推进'], ['battle', '优先战斗'], ['events', '优先奖励 / 事件']]);
  field('heroes', '优先武将', 'multi');
  field('missing', '未命中时', [['once', '刷新一次，再按策略选'], ['first', '直接按策略选'], ['limit', '刷新到上限后停止']]);
  const cap = field('swaps', '每轮刷新上限', { min: 1, max: 10 });
  const tip = el('small'), details = el('details');
  details.append(el('summary', '更多设置'));
  field('rebirth', '濒死重生', [['auto','自动发动限次技能'],['manual','暂停，手动选择']], details);
  field('chapters', '优先章节', 'multi', details);
  field('delay', '常规操作间隔（毫秒）', { min: 400, max: 5000 }, details);
  field('idle', '战斗无变化（秒）', { min: 30, max: 600 }, details);
  field('minutes', '单场上限（分）', { min: 1, max: 60 }, details);
  field('errors', '连续读取异常', { min: 1, max: 10 }, details);
  function hint() {
    boundary.textContent = fields.unit.value === 'battle' ?
      (Number(fields.target.value) === 1 ? '打完一场停在奖励前。设为 2 场可继续选择奖励。' : '最后一场停在奖励前。前面各场继续选奖励，失败后可能再开新局。') :
      '胜负均计入整轮，连续开局会消耗挑战次数。';
    cap.hidden = fields.missing.value !== 'limit';
    const hasList = fields.heroes.value.split(/[,，、\n]/).some(x => x.trim());
    const amount = !hasList || fields.missing.value === 'first' ? 0 : cap.hidden ? 1 : fields.swaps.value;
    tip.textContent = '优先五阶。妖 S3 自动搭配按攻略分档，同档按名单选。没有五阶先看名单。' + (Number(amount) > 0
      ? '都未命中时每轮最多使用 ' + amount + ' 张换将卡。' : '当前配置不用换将卡。');
  }
  const button = el('button', '开始挂机');
  button.type = 'button';
  root.append(tip, details, button, el('small', '实战消耗挑战体力。默认自动发动限次「重生」，可能影响评分。可在更多设置中改为手动。不购买复活或使用手气卡。'));
  let closeLab;
  root.append(el('small','技能顺序与奔袭每 0.25 秒核对一次。若提示冲突，处理当前选择后会自动继续。'));
  const lab = el('button', '打开离线推演 4.1 · V0031'), copy = el('button','生成运行摘要');
  lab.type = copy.type = 'button';
  for (const auxiliary of [lab, copy]) {
    auxiliary.style.background = 'var(--sgs-surface)';
    auxiliary.style.color = 'var(--sgs-text)';
  }
  const report = el('textarea'); report.hidden = true; report.readOnly = true; report.rows = 5;
  report.setAttribute('aria-label','运行摘要');
  function launch() {
    if (closeLab || runner.snapshot().running) return;
    button.disabled = true;
    try {
      closeLab = openLab(doc, () => { closeLab = null; button.disabled = false; });
    } catch {
      button.disabled = false;
      status.textContent = '离线窗口未能打开，请检查当前工具箱版本。';
    }
  }
  function makeReport() {
    const v = runner.snapshot(), cfg = v.settings || {};
    report.value = ['山河图挂机 ' + (runner.version || ''), '端侧（请填写）', '核心版本（请填写）',
      '策略 ' + ((cfg.policy ?? fields.policy.value) === 'basic' ? '基础' : '4.1 V0031') + ' · 新局难度设置 ' + (cfg.difficulty ?? fields.difficulty.value),
      '计数 ' + ((cfg.unit ?? fields.unit.value) === 'battle' ? '节点战斗' : '整轮山河图') + ' · 目标 ' + (cfg.target ?? fields.target.value),
      '节点 ' + v.battles + ' · 整轮 ' + v.runs + ' · 操作 ' + v.moves + ' · 换将 ' + v.swaps,
      v.status && '当前状态 · ' + v.status, v.result && '战报 · ' + v.result,
      v.reactions?.length && '近期响应 · ' + v.reactions.join(' / '),
      v.lastConflict && '最近选择等待 · ' + v.lastConflict,
      v.last && '最近操作 · ' + v.last, runner.describe?.()].filter(Boolean).join('\n');
    report.hidden = false; report.focus(); report.select();
  }
  lab.addEventListener('click', launch);
  copy.addEventListener('click', makeReport);
  root.append(lab,el('small','离线推演不操作游戏。实战中请先停止挂机。'),copy,report,
    el('small','摘要只在本机生成。核对后按 Ctrl+C 复制，补上端侧和核心版本。'));
  const diagnostic = el('small');
  if (runner.describe) root.append(diagnostic);
  function render(value) {
    if (!value) return;
    const live = !!value.running;
    counts.textContent = '节点 ' + value.battles + ' 场 · 整轮 ' + value.runs + ' 局 · 换将请求 ' + value.swaps + ' 次';
    status.textContent = (live ? '运行中 · ' : '') + value.status;
    last.textContent = [value.result, value.moves && '局内操作 ' + value.moves + ' 次', value.last && '上次操作 ' + value.last].filter(Boolean).join(' · ');
    for (const field of Object.values(fields)) field.disabled = live;
    button.textContent = live ? '停止挂机' : '开始挂机';
    button.dataset.live = String(live);
    lab.disabled = live;
    if (runner.describe) {
      const text = runner.describe();
      diagnostic.textContent = text ? '界面 · ' + text : '';
    }
  }
  function click() {
    if (closeLab) return;
    if (runner.snapshot()?.running) return runner.stop();
    report.hidden = true;
    const input = {};
    for (const [key, f] of Object.entries(fields)) {
      if (f.type === 'number' && (!f.value || !f.reportValidity())) return f.focus();
      input[key] = f.value;
    }
    runner.start(input);
  }
  root.addEventListener('input', hint);
  root.addEventListener('change', hint);
  button.addEventListener('click', click);
  container.append(root);
  const off = runner.subscribe(render);
  hint(); render(runner.snapshot());
  return () => {
    closeLab?.(); lab.removeEventListener('click', launch); copy.removeEventListener('click', makeReport);
    off(); button.removeEventListener('click', click);
    root.removeEventListener('input', hint); root.removeEventListener('change', hint); root.remove();
  };
}
