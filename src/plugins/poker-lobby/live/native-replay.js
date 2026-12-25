import { ResourceScope } from '../../../core/resources.js';
import { read } from '../../../shared/safe-read.js';
import { downloadReplayFile } from '../../../shared/official-replay-download.js';
import { replayCooldown, replayFetch, replayRequest } from './replay-clock.js';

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
      read(sent);
      if (http?.addEventListener) {
        const observe = () => {
          if (http.readyState !== 4) return;
          http.removeEventListener('readystatechange',observe);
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
      if (!current() || signal.aborted || String(id) !== game) return resolve({status:0});
      // The native listener has already applied any observed 405 cooldown.
      resolve({status:state.status === 405 ? 0 : state.status || (reply ? 200 : 0),reply});
    };
    scope.listen(signal,'abort',() => finish(null,game));
    scope.timeout(() => finish(null,game),18000);
    try {
      observeLookup(scope,ctx.window,sent,state);
      manager.RequestRecord(game,caller,finish);
    } catch (error) {
      caller.destroyed = true;
      scope.dispose();
      reject(error);
    }
  });
}

const failure = reason => Object.assign(Error('录像暂不可用'),{replayReason:reason});
export async function fetchFile(ctx, game, signal, current, onLink) {
  const manager = recordManager(ctx);
  if (!manager) throw failure('等待游戏录像服务');
  const proxy = read(() => ctx.game.getServerProxy());
  const connection = proxy?.ConnId;
  const active = () => !signal.aborted && current() && proxy === read(() => ctx.game.getServerProxy()) &&
    proxy?.ConnId === connection && !proxy?.IsOffline && supports(manager);
  const result = await replayRequest(ctx.window,signal,true,active,
    sent => nativeLookup(ctx,manager,game,signal,active,sent));
  if (!active() || !result) return;
  const {status,reply} = result;
  if (status !== 200 || !reply) throw failure('未取得录像地址');
  if (reply.code !== 0 && reply.code !== '0') {
    const code = /^-?\d{1,6}$/.test(String(reply.code)) ? '（' + reply.code + '）' : '';
    throw failure('官方未返回录像' + code);
  }
  const url = reply.data?.record_url;
  if (typeof url !== 'string' || !url.startsWith('https://olgamevideofile.sanguosha.com/'))
    throw failure('录像地址无效');
  const canonical = /^https:\/\/olgamevideofile\.sanguosha\.com\/[a-f0-9]{4}\/sgs_replay_([1-9]\d{0,19})_\d{10}\.sip$/;
  const match = canonical.exec(url);
  const pathGame = /\/sgs_replay_([1-9]\d{0,19})_/.exec(new URL(url).pathname)?.[1];
  if (pathGame && pathGame !== game) throw failure('录像局号不符');
  const transport = {fetch:async (address,options) =>
    await replayFetch(ctx.window,address,options,false,active) || {ok:false}};
  const bytes = await downloadReplayFile(transport,url,signal,active);
  if (!active()) return;
  if (!bytes?.length) throw failure('录像下载未完成');
  if (match) onLink?.(url);
  return bytes;
}
