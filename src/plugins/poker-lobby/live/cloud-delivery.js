import { read } from '../../../shared/safe-read.js';
import { cloudCall } from './cloud-records.js';

export function deliveryQueue(ctx, token, identity, channel, valid, notify, onQuota) {
  const win = ctx.window, profile = String(identity).padStart(10,'0');
  const key = 'sgs:cloud:end:' + channel + ':' + profile;
  const controller = new AbortController(), signal = controller.signal;
  const current = () => !signal.aborted && valid();
  let busy = false, timer, finishing, dirty = false;
  const online = () => { if (current() && !busy && timer != null) schedule(500); };
  win.addEventListener?.('online',online);
  signal.addEventListener('abort',() => win.removeEventListener?.('online',online),{once:true});
  const call = (route,args) => cloudCall(ctx,token,route,args,signal,true);
  const load = () => read(() => JSON.parse(win.localStorage.getItem(key)));
  const clear = id => { if (id && load()?.id === id) read(() => win.localStorage.removeItem(key)); };
  function schedule(ms) {
    clearTimeout(timer);
    if (current()) timer = setTimeout(() => void sync(),ms);
  }
  async function status() {
    const state = await call('status',[]);
    if (!current() || state.self !== profile || state.channel !== channel) throw Error('请核对云端账号');
    if (Number.isSafeInteger(state.quota)) onQuota?.(state.quota);
    return state;
  }
  async function sync() {
    if (!current()) return;
    if (busy) { dirty = true; return; }
    clearTimeout(timer);
    timer = null;
    busy = true;
    let retry = false;
    try {
      let state = await status();
      const pending = load();
      if (pending && pending.id !== finishing) {
        if (pending.id === state.current?.id && (pending.seq == null || pending.seq === state.current.seq+1)) {
          const seq = state.current.seq+1;
          const ack = await call('append',[pending.id,seq,pending.end]);
          if (ack?.seq !== seq) throw Error('结算序号未确认');
          clear(pending.id);
          state = await status();
        }
        // A stale status or a different open game is not a receipt.
        if (state.records?.some(r => r.id === pending.id && r.game === pending.end?.game)) clear(pending.id);
      }
      const unsent = load();
      retry = !!unsent && (unsent.id === finishing || unsent.id === state.current?.id);
    } catch(e) {
      if (e.message === '请重新配对云端服务') {
        if (current()) notify('云端会话已过期，请重新配对后同步结算');
        controller.abort();
        clearTimeout(timer);
        return;
      }
      retry = true;
    } finally {
      busy = false;
      if (dirty) { dirty = false; schedule(500); }
      else if (retry) schedule(2000);
    }
  }
  return {
    sync,
    save(id,game,result,award,stats,final) {
      if (!current()) return;
      finishing = id;
      const data = final || {end:{kind:'end',reason:'interrupted',game,result,award,stats}};
      read(() => win.localStorage.setItem(key,JSON.stringify({id,...data})));
      schedule(12000);
    },
    settled(id) { finishing = null; clear(id); schedule(500); },
    discard(id) { if (finishing === id) { finishing = null; clear(id); } },
    failed() { finishing = null; schedule(2000); },
    close() { clearTimeout(timer); controller.abort(); },
  };
}
