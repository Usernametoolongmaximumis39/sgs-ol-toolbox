import { ResourceScope } from '../../../core/resources.js';

const PROTOCOL = 'sgs-poker-v1';
const CLOSED = '本机推理连接已断开，请手动操作。';
const INVALID = '本机推理程序响应无效，已断开连接。';
const PAIRING = '本机推理配对失败，请核对配对码和浏览器本地网络权限。';
const object = x => !!x && typeof x === 'object' && !Array.isArray(x);
const fields = (x, ...names) => object(x) && Object.keys(x).length === names.length &&
  names.every(key => Object.hasOwn(x, key));
const label = s => typeof s === 'string' && /^[A-Za-z0-9._-]{1,80}$/.test(s);
const validHealth = h => fields(h, 'version', 'model', 'modelVersion', 'modelScheme') &&
  label(h.version) && label(h.model) && label(h.modelVersion) && ['A', 'B', 'C'].includes(h.modelScheme);
const fits = (s, max) => typeof s === 'string' && s.length <= max && new TextEncoder().encode(s).length <= max;
const cancelled = () => Object.assign(Error('本次推理已取消。'), { name: 'AbortError' });

// The ticket supplies only the port and two one-use proofs. Neither the URL
// nor an error shown to the player contains a proof or an untrusted message.
export function connectPoker(ctx, ticket, onClose) {
  const parts = typeof ticket === 'string' && ticket.length <= 128 &&
    /^sgspoker1\.([1-9]\d{3,4})\.([a-f0-9]{32})\.([a-f0-9]{32})$/.exec(ticket.trim());
  if (!parts || +parts[1] < 1024 || +parts[1] > 65535) throw Error('请复制本机推理程序显示的完整配对码。');
  if (ctx.scope.closed || ctx.scope.signal.aborted) throw Error(CLOSED);
  let socket;
  try { socket = new ctx.window.WebSocket('ws://127.0.0.1:' + parts[1] + '/sgs/poker/v1', PROTOCOL); }
  catch { throw Error(PAIRING); }
  let server = parts[2], client = parts[3], connected = false, serial = 0;
  const scope = new ResourceScope();
  const pending = new Map();
  let accept, refuse;
  const ready = new Promise((resolve, reject) => { accept = resolve; refuse = reject; });
  const release = ctx.scope.add(() => stop());
  function stop(message = CLOSED, notify = false) {
    if (scope.closed) return;
    scope.dispose();
    release();
    server = client = '';
    socket.onmessage = socket.onerror = socket.onclose = null;
    try { socket.close(); } catch { /* The browser may already have closed it. */ }
    if (!connected) refuse(Error(message));
    for (const job of pending.values()) {
      if (!job) continue;
      job.remove();
      job.reject(Error(message));
    }
    pending.clear();
    if (notify && !ctx.scope.closed) onClose?.(message);
  }
  const fail = () => stop(connected ? CLOSED : PAIRING, true);
  const timer = setTimeout(fail, 12000);
  const clear = scope.add(() => clearTimeout(timer));
  scope.listen(ctx.window, 'pagehide', () => stop(CLOSED, true));
  socket.onerror = socket.onclose = fail;
  socket.onmessage = ({ data }) => {
    if (scope.closed || ctx.scope.signal.aborted) return;
    if (socket.readyState !== 1) return fail();
    if (socket.protocol !== PROTOCOL || !fits(data, connected ? 65536 : 1024)) return stop(INVALID, true);
    let frame;
    try { frame = JSON.parse(data); } catch { return stop(INVALID, true); }
    if (server) {
      if (!fields(frame, 'type', 'proof') || frame.type !== 'hello' || frame.proof !== server) return fail();
      const proof = client;
      server = client = '';
      try { socket.send(JSON.stringify({ type: 'pair', proof })); } catch { fail(); }
      return;
    }
    if (!connected) {
      if (!fields(frame, 'type', 'health') || frame.type !== 'ready' || !validHealth(frame.health)) return fail();
      clear();
      connected = true;
      accept(frame.health);
      return;
    }
    const ok = fields(frame, 'id', 'ok', 'result') && frame.ok === true && object(frame.result);
    const unsupported = fields(frame, 'id', 'ok', 'error') && frame.ok === false && frame.error === 'UNSUPPORTED';
    if ((!ok && !unsupported) || !pending.has(frame.id)) return stop(INVALID, true);
    const job = pending.get(frame.id);
    pending.delete(frame.id);
    if (!job) return;
    job.remove();
    if (ok) job.resolve(frame.result);
    else job.reject(Object.assign(Error('本机模型暂不支持当前局面。'), { code: 'UNSUPPORTED' }));
  };

  async function request(op, q, changed = 0, signal) {
    if (signal?.aborted) throw cancelled();
    if (scope.closed || ctx.scope.signal.aborted || !connected) throw Error(CLOSED);
    if (!['play', 'pick', 'bid', 'opening'].includes(op) || !Number.isSafeInteger(changed) || changed < 0 ||
        (op === 'pick' ? !Array.isArray(q) : !object(q))) throw Error('本机推理参数不正确。');
    const id = serial + 1;
    let data;
    try { data = JSON.stringify({ id, op, q, changed }); } catch { throw Error('本机推理参数不正确。'); }
    if (!fits(data, 131072)) throw Error('本次推理数据过大。');
    if (socket.readyState !== 1 || socket.bufferedAmount > 262144 || pending.size >= 4) {
      fail();
      throw Error(CLOSED);
    }
    return new Promise((resolve, reject) => {
      // Retain just an ID until its late reply arrives. Unknown and duplicate
      // replies still break the connection, even across turn changes.
      const abort = () => { pending.set(id, null); reject(cancelled()); };
      signal?.addEventListener('abort', abort, { once: true });
      pending.set(id, { resolve, reject, remove: () => signal?.removeEventListener('abort', abort) });
      serial = id;
      try { socket.send(data); } catch { fail(); }
    });
  }
  return { ready, request, close: () => stop() };
}
