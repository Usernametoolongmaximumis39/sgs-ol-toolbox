import { read } from '../../../shared/safe-read.js';
import { downloadOfficialReplay } from '../../../shared/official-replay-download.js';
import { recordingId } from '../recording-id.js';
import { readReplay } from '../replay/reader.js';
import { cloudCall } from './cloud-records.js';
import { nextReplayDelay, replayFetch } from './replay-clock.js';

// Only the final event and an unacknowledged file are retained. Never persist a
// session, login name, replay URL or other seats' game identifiers as metadata.
async function cache(win, key, bytes) {
  if (!win.indexedDB) return;
  return new Promise((resolve,reject) => {
    const open = win.indexedDB.open('sgs-poker-sip-v1',1);
    open.onupgradeneeded = () => open.result.createObjectStore('outbox');
    open.onerror = open.onblocked = reject;
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('outbox',bytes === undefined ? 'readonly':'readwrite');
      const store = tx.objectStore('outbox');
      const op = bytes === undefined ? store.get(key) : bytes === null ? store.delete(key) : store.put(bytes,key);
      tx.oncomplete = () => { db.close(); resolve(op.result); };
      tx.onabort = () => { db.close(); reject(Error('本地录像缓存不可用')); };
    };
  });
}

async function fetchFile(ctx, game, signal, current, onLink) {
  const account = read(() => ctx.native.manager('LoginManager','error',m => 'LoginUserName' in m).LoginUserName);
  const area = Number(read(() => ctx.game.getClass('GameContext').ServerID) ??
    read(() => ctx.native.manager('MailManager','decodeClientGetMailNtf',m => 'AreaID' in m).AreaID));
  if (!account || !Number.isSafeInteger(area) || area < 1) return;
  const transport = {fetch: async (url,options) => {
    const lookup = new URL(url).hostname === 'ol-video.sanguosha.com';
    const response = await replayFetch(ctx.window,url,options,lookup,current);
    if (!lookup && response?.ok && current() && typeof url === 'string' &&
        /^https:\/\/olgamevideofile\.sanguosha\.com\/[a-f0-9]{4}\/sgs_replay_([1-9]\d{0,19})_\d{10}\.sip$/.exec(url)?.[1] === game)
      onLink?.(url);
    return response || {ok:false};
  }};
  return downloadOfficialReplay(transport,{account,area},game,signal,current);
}

export function deliveryQueue(ctx, token, identity, channel, valid, notify, fetchReplay = fetchFile, onMissing, onQuota) {
  const win = ctx.window, profile = String(identity).padStart(10,'0');
  const key = 'sgs:cloud:end:' + channel + ':' + profile;
  const controller = new AbortController(), signal = controller.signal;
  const current = () => !signal.aborted && valid();
  let busy = false, timer, finishing, rotation = 0, dirty = false;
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
  async function sync(manual) {
    if (!current()) return;
    if (busy) { dirty = true; if (manual) notify('正在补交录像，请稍后再试'); return; }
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
        if (state.records.some(r => r.id === pending.id && r.game === pending.end?.game)) clear(pending.id);
      }
      const missing = state.records.filter(r => !['received','review','verified'].includes(r.state));
      const cached = read(() => JSON.parse(win.localStorage.getItem(key + ':cache'))) || [];
      if (Array.isArray(cached)) for (const id of cached) {
        if (typeof id === 'string' && !missing.some(item => item.id === id))
          await cache(win,key + ':' + id,null).catch(() => {});
      }
      read(() => win.localStorage.setItem(key + ':cache',JSON.stringify(missing.map(r => r.id))));
      const unsent = load();
      retry = missing.length > 0 || !!unsent && (unsent.id === finishing || unsent.id === state.current?.id);
      onMissing?.(missing.length > 0);
      if (!missing.length) { if (manual) notify('没有待交的录像'); return; }
      let item = missing[rotation++ % missing.length], bytes;
      if (manual) {
        if (!/\.sip$/i.test(manual.name) || !manual.size || manual.size > 12582912) throw Error('请选择不超过 12 MiB 的 .sip 文件');
        bytes = new Uint8Array(await manual.arrayBuffer());
        const parsed = await readReplay(bytes,signal);
        const id = recordingId(parsed.events.findLast(e => e.kind === 108023)?.body.get(14)?.at(-1));
        item = missing.find(r => r.game === id);
        if (!item) throw Error('录像不属于本账号的待交对局');
      }
      const cacheKey = key + ':' + item.id;
      bytes ??= await cache(win,cacheKey).catch(() => null);
      if (!bytes && current()) {
        const download = new AbortController(), stop = () => download.abort();
        const deadline = setTimeout(stop,25000);
        signal.addEventListener('abort',stop,{once:true});
        // Reuse the URL already obtained for this download. Never send
        // the lookup query, login name, manual file path or session.
        try { bytes = await fetchReplay(ctx,item.game,download.signal,current,url => {
          if (current()) void call('link',[item.id,url]).catch(() => {});
        }); }
        finally { clearTimeout(deadline); signal.removeEventListener('abort',stop); }
      }
      if (!bytes || !current()) return;
      await cache(win,cacheKey,bytes).catch(() => {});
      if (!current()) return;
      try {
        const result = await call('upload',[item.id,bytes]);
        if (!['received','review','verified'].includes(result)) throw Error('暂未确认收件');
        await cache(win,cacheKey,null).catch(() => {});
        retry = missing.length > 1 || !!load();
        if (current()) onMissing?.(missing.length > 1);
        if (current()) notify('第 ' + item.number + ' 局录像已收，' + (result === 'review' ? '等待复核' : '无需重复提交'));
      } catch(e) {
        if (/录像与本局不符|格式暂不支持/.test(e.message)) await cache(win,cacheKey,null).catch(() => {});
        throw e;
      }
    } catch(e) {
      if (e.message === '请重新配对云端服务') {
        if (current()) notify('云端会话已过期，重新配对并启用后继续补交录像');
        controller.abort();
        clearTimeout(timer);
        return;
      }
      retry = true;
      if (current() && manual) notify(/^(请|录像|没有)/.test(e.message) ? e.message : '补交失败，请确认录像后重试');
    } finally {
      busy = false;
      if (dirty) { dirty = false; schedule(500); }
      else if (retry) schedule(load() ? 2000 : nextReplayDelay(win));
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
