import { read } from '../../../shared/safe-read.js';

// A fallback belongs to this exact table, never to the user or to future
// matches. Server state, not a successful send or a local timeout, grants
// control. The existing native buttons always revoke our ownership first.
export function createCloudFallback(scope, controls, { same, authorized, check, status, restored, failed }) {
  let current;
  function close() {
    const a = current;
    current = null;
    if (!a) return;
    clearTimeout(a.timer);
    a.controller.abort();
  }
  scope.add(close);
  function valid(a) {
    return current === a && !scope.closed && same() && (a.releasing || authorized());
  }
  function later(a, fn, delay) {
    clearTimeout(a.timer);
    a.timer = setTimeout(() => { if (valid(a)) fn(a); },delay);
  }
  function finish(a) {
    if (!valid(a)) return;
    close();
    if (!a.releasing) restored();
  }
  function request(a) {
    if (!valid(a) || a.releasing && a.desired) return;
    const s = read(controls.read);
    if (!s || s.ended || s.leaving) return;
    if (s.trusteePending || s.pending) return later(a,request,300);
    if (s.trustee === a.desired || a.desired && a.confirmed) return;
    if (a.attempts >= 3) {
      status('托管切换尚未确认，等待游戏回报');
      return;
    }
    // Mark ownership before dispatch. The native callback can be synchronous.
    ++a.attempts;
    a.sent = true;
    const desired = a.desired;
    if (read(() => controls.setTrustee(desired)) === true || !valid(a) || a.desired !== desired) return;
    a.sent = false;
    if (a.attempts < 3) later(a,request,400);
    else if (desired) finish(a);
    else status('取消托管未发出，等待游戏回报');
  }
  function release(a) {
    if (!valid(a) || !a.confirmed || !a.desired) return;
    a.desired = false;
    a.sent = false;
    a.attempts = 0;
    if (!a.releasing) status('云端已恢复，正在取消托管');
    request(a);
  }
  async function probe(a) {
    if (!valid(a) || a.releasing || a.checking || !a.desired || !a.confirmed) return;
    a.checking = true;
    try {
      const ok = await check(a.controller.signal);
      if (!valid(a) || a.releasing) return;
      if (ok && !a.ownPrompt) return release(a);
    } catch (e) {
      if (!valid(a) || a.releasing) return;
      if (!e?.transient) return failed(e);
    } finally { a.checking = false; }
    if (valid(a)) later(a,probe,1000);
  }
  function start(key) {
    if (current || !authorized() || !same()) return false;
    const s = read(controls.read);
    if (!controls.setTrustee || !s || s.ended || s.leaving || s.pending || s.trustee || s.trusteePending) return false;
    const a = current = { desired:true, attempts:0, ownPrompt:key, controller:new AbortController() };
    status('云端未响应，正在请求游戏托管');
    request(a);
    return true;
  }
  function trustee(data) {
    const a = current;
    if (!a || !valid(a)) return false;
    if (a.foreign) {
      if (!data.pending && data.changed != null && !data.enabled) finish(a);
      return true;
    }
    if (data.pending) return !!a.sent;
    if (data.changed == null) {
      if (!a.releasing) status('托管切换尚未确认，等待游戏回报');
      return true;
    }
    if (data.enabled !== a.desired) {
      // Only an actual self state can resolve a lost request. Never infer it
      // from the local timeout. An unsolicited release is not ours to undo.
      if (a.desired) finish(a);
      else if (a.sent) later(a,request,300);
      return true;
    }
    if (!a.sent) return false;
    if (!data.enabled) finish(a);
    else if (!a.confirmed && data.changed) {
      a.confirmed = true;
      if (a.releasing) release(a);
      else {
        status('游戏托管中，云端恢复后自动接回');
        void probe(a);
      }
    }
    return true;
  }
  function event(type,data,seat) {
    const a = current;
    if (!a || !valid(a)) return false;
    if (type === 'trustee' && data.seat === seat) return trustee(data);
    if (a.releasing) return false;
    if (type === 'turn' && data.seat === seat) a.ownPrompt = data.optionKey;
    else if (type === 'turn' || type === 'played' && data.seat === seat ||
        type === 'prompt-expired' && data.optionKey === a.ownPrompt || type === 'action-closed') {
      a.ownPrompt = null;
      if (!a.checking && a.confirmed && a.desired) later(a,probe,0);
    }
    return false;
  }
  // A stop can race the on acknowledgement. Allow only our own cleanup
  // request, never a new action, a new admission or a foreign trustee change.
  function stop() {
    const a = current;
    if (!a || !same() || !a.sent) return close();
    a.releasing = true;
    a.controller.abort();
    clearTimeout(a.timer);
    if (a.confirmed) release(a);
  }
  function observe() {
    if (current || !authorized() || !same()) return false;
    // Preserve a live series through a native timeout. An unsolicited trustee
    // is never ours to cancel. A manual action has already revoked the run.
    current = {foreign:true,controller:new AbortController()};
    status('游戏已托管，等待解除托管或本局结算');
    return true;
  }
  function rejoin() {
    if (current || !authorized() || !same()) return;
    // The caller has checked that our trustee was confirmed before this
    // exact game disconnected and is still on in the fresh native snapshot.
    const a = current = { desired:true, attempts:1, sent:true, confirmed:true, controller:new AbortController() };
    void probe(a);
  }
  return { start, event, stop, close, rejoin, observe, busy:() => !!current, owns:() => !!current?.confirmed };
}
