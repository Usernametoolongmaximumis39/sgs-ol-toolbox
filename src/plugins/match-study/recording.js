import { cleanDeal, openingSeat, advanceSeat, publicSeats } from './opening.js';

const reasons = {
  opening: '未识别到完整发牌',
  seat: '开局座位未就绪',
  interrupted: '录制中断或消息不完整',
  roster: '公开座位名单不全',
  hand: '未能确认本人手牌',
  turn: '缺少回合或行动',
  result: '结算信息未核对通过',
};
const names = { 1: '山河图', 26: '排位', 35: '斗地主' };

// Owned by one local recording session. Nothing here goes into storage,
// the reporting envelope, feedback, or a developer log.
export function createRecording() {
  const views = new Set();
  let current;
  const refresh = () => {
    for (const paint of views) {
      try { paint(); } catch { views.delete(paint); } // A detached panel must never affect an upload.
    }
  };

  function begin() {
    const state = { recorded: 0, skipped: 0, reason: '', upload: '' };
    current = state;
    refresh();
    return {
      cleanDeal, openingSeat, advanceSeat, publicSeats,
      result(mode, reason) {
        if (current !== state || !names[mode]) return;
        if (reason) {
          state.skipped++;
          state.reason = names[mode] + ' · ' + reasons[reason];
        } else state.recorded++;
        refresh();
      },
      dispose() {
        if (current !== state) return;
        current = undefined;
        refresh();
      },
    };
  }

  function receipt(first) {
    const state = current;
    return (ok, complete) => {
      if (!state || current !== state) return;
      state.upload = ok ? (complete ? '整局已收齐' : '正在分段上传') :
        (first ? '首段上传未确认' : '后续分段上传未确认');
      refresh();
    };
  }

  function mount(container) {
    const body = container.querySelector('[data-shr-stats] .shr-body');
    if (!body) return () => {};
    const doc = container.ownerDocument;
    const box = doc.createElement('details'), title = doc.createElement('summary'), text = doc.createElement('small');
    box.dataset.studyDiagnostics = '';
    title.textContent = '录制诊断（仅本机）';
    text.className = 'shr-numbers';
    const reason = doc.createElement('span'), hint = doc.createElement('span');
    reason.style.display = hint.style.display = 'inline-block';
    hint.textContent = '收齐局数见上方「训练记录」。';
    box.append(title, text);
    const paint = () => {
      box.hidden = !current;
      if (!current) box.open = false;
      text.replaceChildren();
      reason.textContent = current?.reason || '';
      if (!current) return;
      text.append('本次录制完成 ' + current.recorded + ' 局，跳过 ' + current.skipped + ' 局');
      if (current.reason) text.append('\n最近跳过 ', reason);
      if (current.upload) text.append('\n最近上传 ' + current.upload);
      text.append('\n仅统计本页。', hint);
    };
    body.append(box);
    views.add(paint);
    paint();
    return () => { views.delete(paint); box.remove(); };
  }

  return { begin, mount, receipt };
}
