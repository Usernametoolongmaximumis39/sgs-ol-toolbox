import { ResourceScope } from '../core/resources.js';
import { read } from './safe-read.js';
import { replayCooldown, replayRequest, coolingDown, withReplayLock } from './replay-clock.js';
import { MAX_FILE_BYTES } from './replay-file.js';

async function responseBytes(response, limit, active) {
  if (!active() || !response.ok || Number(response.headers.get('content-length')) > limit || !response.body) {
    await response.body?.cancel();
    return null;
  }
  const reader = response.body.getReader(), chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (!active() || size > limit) { await reader.cancel(); return null; }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

const supports = m => typeof m?.RequestRecord === 'function' && !m.destroyed;
export function recordManager(ctx) {
  // The classic client registers the recording manager for both close
  // and error on its own server proxy. Some builds expose only managerList.
  const proxy = read(() => ctx.game.getServerProxy());
  for (const event of ['close','error']) {
    const list = read(() => proxy._events[event]);
    const owner = (Array.isArray(list) ? list : [list]).find(h => supports(h?.caller))?.caller;
    if (owner) return owner;
  }
  const login = read(() => ctx.native.manager('LoginManager','error',m => 'LoginUserName' in m));
  return read(() => login.constructor.managerList.find(supports));
}

// The game's callback only exposes JSON or null. Observe status and timing
// at the native HTTP layer, leaving the game's request and credentials alone.
function observeLookup(scope, win, sent, state) {
  const proto = read(() => win.Laya.HttpRequest.prototype);
  if (typeof proto?.send !== 'function') return;
  scope.patch(proto,'send',original => function (...args) {
    if (typeof args[0] === 'string' && args[0].startsWith('https://ol-video.sanguosha.com/api/video/getRecord?')) {
      const http = read(() => this.http);
      if (sent) read(sent);
      if (http?.addEventListener) {
        const observe = () => {
          if (http.readyState !== 4) return;
          http.removeEventListener('readystatechange',observe,true);
          state.status = http.status;
          if (http.status === 405) read(() => replayCooldown(win,read(() => http.getResponseHeader('Retry-After')) || ''));
        };
        // A 405 still counts if the user disabled the plugin in flight.
        http.addEventListener('readystatechange',observe,true);
      }
    }
    return Reflect.apply(original,this,args);
  });
}

function nativeLookup(ctx, manager, game, signal, current, sent) {
  return new Promise((resolve,reject) => {
    const scope = new ResourceScope(), caller = {destroyed:false}, state = {status:0};
    const finish = (reply,id) => {
      if (caller.destroyed) return;
      caller.destroyed = true;
      scope.dispose();
      if (id !== game || !read(current)) return resolve({status:0});
      // The native listener has already applied any observed 405 cooldown.
      resolve({status:state.status === 405 ? 0 : state.status || (reply ? 200 : 0),reply});
    };
    if (signal) scope.listen(signal,'abort',() => finish(null,game));
    scope.timeout(() => finish(null,game),18000);
    try {
      if (ctx.window.navigator?.locks?.request) observeLookup(scope,ctx.window,sent,state);
      manager.RequestRecord(game,caller,finish);
    } catch {
      caller.destroyed = true;
      scope.dispose();
      reject(failure('未取得录像地址'));
    }
  });
}

const failure = reason => Object.assign(Error('录像暂不可用'), { replayReason: reason });
const canonical = /^https:\/\/olgamevideofile\.sanguosha\.com\/[a-f0-9]{4}\/sgs_replay_([1-9]\d{0,19})_\d{10}\.sip$/;

function replayAddress(reply, game) {
  if (reply.code !== 0 && reply.code !== '0') {
    const code = /^-?\d{1,6}$/.test(String(reply.code)) ? '（' + reply.code + '）' : '';
    throw failure('官方未返回录像' + code);
  }
  const url = reply.data?.record_url;
  const parsed = typeof url === 'string' && url.length <= 65536 && read(() => new URL(url));
  if (!parsed || parsed.protocol !== 'https:' || parsed.origin !== 'https://olgamevideofile.sanguosha.com' || parsed.username || parsed.password)
    throw failure('录像地址无效');
  const pathGame = /\/sgs_replay_([1-9]\d{0,19})_/.exec(parsed.pathname)?.[1];
  if (pathGame && pathGame !== game) throw failure('录像局号不符');
  return url;
}

// Classic owns ticket acquisition, the current server area and the lookup URL.
// Cloud delivery additionally requires its cross-tab reservation. Other callers
// keep their own retry schedules, but all honor the same HTTP 405 cooldown.
export async function requestReplay(ctx, game, signal, current, { locked = false, onLink } = {}) {
  if (typeof game !== 'string' || !/^[1-9]\d{0,19}$/.test(game) || BigInt(game) > 0xffffffffffffffffn)
    throw failure('录像局号无效');
  const win = ctx.window;
  const proxy = read(() => ctx.game.getServerProxy()), connection = proxy?.ConnId;
  const manager = recordManager(ctx);
  if (!manager) throw failure('等待游戏录像服务');
  const active = () => !signal?.aborted && !ctx.scope?.closed && current() &&
    proxy === read(() => ctx.game.getServerProxy()) && proxy?.ConnId === connection &&
    !proxy?.IsOffline && supports(manager);
  if (!active() || coolingDown(win)) return null;
  const lookup = sent => nativeLookup(ctx, manager, game, signal, active, sent);
  const result = await (locked ? replayRequest(win, signal, true, active, lookup)
    : withReplayLock(win, signal, active, lookup));
  if (!active() || !result) return null;
  if (result.status !== 200 || !result.reply) throw failure('未取得录像地址');
  const url = replayAddress(result.reply, game);
  if (coolingDown(win)) return null;
  const options = { signal, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' };
  const download = () => win.fetch(url, options);
  const response = await (locked ? replayRequest(win, signal, false, active, download) : download());
  if (!response) return null;
  if (!locked && response.status === 405) read(() => replayCooldown(win, response.headers.get('retry-after') || ''));
  const bytes = await responseBytes(response, MAX_FILE_BYTES, active);
  if (!active()) return null;
  if (!bytes?.length) throw failure('录像下载未完成');
  if (canonical.test(url)) onLink?.(url);
  return bytes;
}

export async function downloadOfficialReplay(ctx, game, signal, current) {
  try { return await requestReplay(ctx, game, signal, current); }
  catch { return null; }
}
