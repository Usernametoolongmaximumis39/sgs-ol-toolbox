import { cleanDeal, advanceSeat, publicSeats, seatWatch } from './opening.js';
import { dayAt, random } from '../../shared/stats/store.js';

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

const order = ['opening', 'seat', 'interrupted', 'roster', 'hand', 'turn', 'result'];

// Always local unless the player opts in for the current, verified session.
// Start at zero on each opt-in. Never backfill or persist a diagnostic choice.
export function createRecording(win = globalThis, time = Date.now) {
  const views = new Set();
  let current;
  const refresh = () => {
    for (const paint of views) {
      try { paint(); } catch { views.delete(paint); } // A detached panel must never affect an upload.
    }
  };

  function begin(valid = () => true, clock = time) {
    current?.watch.cancel();
    const watch = seatWatch(valid, clock);
    const state = { opened: 0, recorded: 0, skipped: 0, reason: '', upload: '', watch, valid,
      pending: new Map(), queued: 0, first: 0, complete: 0 };
    current = state;
    refresh();
    return {
      cleanDeal, openingSeat: watch.start, advanceSeat, publicSeats,
      result(mode, reason) {
        if (current !== state || !names[mode] || !state.valid()) return;
        if (reason === 'opening' && state.interrupted) reason = 'interrupted';
        state.interrupted = false;
        if (state.share && (!reason || order.includes(reason))) {
          const day = dayAt(time());
          if (state.share.day !== day) state.share = { day, rows: new Map() };
          const counts = state.share.rows.get(mode) || [mode,0,0,0,0,0,0,0,0];
          if (counts.slice(1).reduce((a, b) => a + b, 0) < (mode === 1 ? 1200 : 180)) {
            counts[reason ? order.indexOf(reason) + 2 : 1]++;
            state.share.rows.set(mode, counts);
          }
        }
        if (reason) {
          state.skipped++;
          state.reason = names[mode] + ' · ' + reasons[reason];
        } else state.recorded++;
        refresh();
      },
      dispose() {
        watch.cancel();
        if (current !== state) return;
        current = undefined;
        refresh();
      },
    };
  }

  function queued() {
    const state = current;
    return ref => {
      if (!state || current !== state || !state.valid() || state.pending.has(ref)) return;
      if (state.pending.size >= 72) state.pending.delete(state.pending.keys().next().value);
      state.pending.set(ref, false);
      state.queued++;
      refresh();
    };
  }

  function receipt(first, ref) {
    const state = current;
    return (ok, complete) => {
      if (!state || current !== state || !state.valid()) return;
      if (ok && state.pending.has(ref)) {
        if (first && !state.pending.get(ref)) {
          state.pending.set(ref, true);
          state.first++;
        }
        if (complete && state.pending.delete(ref)) state.complete++;
      }
      state.upload = ok ? (complete ? '整局已收齐' : '正在分段上传') :
        (first ? '首段上传未确认' : '后续分段上传未确认');
      refresh();
    };
  }

  // One random batch per opt-in/day makes retries idempotent. Bind to the
  // ordinary daily deletion proof, never invent a second upload or identifier.
  function diagnostics(day) {
    const share = current?.share;
    if (!share?.rows?.size || day !== share.day || day !== dayAt(time()) || !current.valid()) return;
    share.batch ??= random(win);
    return { notice: 'recording-1', accept: true, training: true, batch: share.batch,
      counts: [...share.rows.values()].map(row => row.slice()) };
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
    const label = doc.createElement('div'), choice = doc.createElement('input');
    choice.type = 'checkbox';
    choice.autocomplete = 'off';
    choice.dataset.studyShare = '';
    choice.setAttribute('aria-label', '分享本次录制诊断');
    const about = doc.createElement('div');
    about.className = 'shr-numbers';
    about.textContent = '仅本次开启后，随战绩向对局研习台跨境发送各模式录成和跳过原因的次数、随机批次码，用于排查漏录。保存 30 天，可随统计一起撤回。取消勾选即停止分享。';
    label.append(choice, ' 分享本次录制诊断（可选）');
    let bound;
    const change = event => {
      if (!event.isTrusted || !bound || current !== bound || !current.valid() ||
          !choice.isConnected || doc.hidden || !box.open || !box.closest('[data-shr-stats]')?.open ||
          choice.closest('[hidden]')) { event.preventDefault(); return; }
      current.share = choice.checked ? {} : undefined;
      refresh();
    };
    choice.addEventListener('click', change);
    box.append(title, text, label, about);
    const paint = () => {
      box.hidden = !current;
      if (bound !== current) box.open = false;
      bound = current;
      choice.checked = !!current?.share;
      title.textContent = choice.checked ? '录制诊断（本次分享中）' : '录制诊断（仅本机）';
      text.replaceChildren();
      reason.textContent = current?.reason || '';
      if (!current) return;
      text.append('本次录制完成 ' + current.recorded + ' 局，跳过 ' + current.skipped + ' 局');
      if (current.reason) text.append('\n最近跳过 ', reason);
      if (current.upload) text.append('\n最近上传 ' + current.upload);
      text.append('\n开局已确认 ' + current.opened + ' 局，已入队 ' + current.queued + ' 局',
        '\n本次入队中，首段已确认 ' + current.first + ' 局，整局收齐 ' + current.complete + ' 局',
        '\n仅统计本页。', hint);
    };
    body.append(box);
    views.add(paint);
    paint();
    return () => { views.delete(paint); choice.removeEventListener('click', change); bound = null; box.remove(); };
  }

  return {
    begin, mount, queued, receipt, diagnostics, cancelSeat: () => current?.watch.cancel(),
    opened() {
      if (!current?.valid()) return;
      current.interrupted = false;
      current.opened++;
    },
    interrupt() {
      if (!current) return;
      current.watch.cancel();
      current.interrupted = true;
    },
    reset() {
      if (!current) return;
      current.watch.cancel();
      current.interrupted = false;
    },
  };
}
