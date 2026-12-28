// The database remains authoritative. A message only invalidates an already
// requested local reading; it never carries records, amounts or an account.
export function watchArchive(ctx, database, refresh) {
  const { window: win, document: doc = win.document, scope } = ctx;
  const clock = () => win.performance?.now?.() ?? Date.now();
  let current;
  function live(slot) {
    return !!slot && slot === current && !scope.signal.aborted && slot.owner === ctx.native.account().id;
  }
  function drain(slot) {
    if (!live(slot) || !slot.ready || !slot.pending || slot.busy || (doc?.hidden && !slot.manual)) return;
    // Batch adjacent commits. No periodic polling, and at most one account
    // scan in flight. A deliberate open can advance a pending passive scan.
    const now = clock();
    const due = Math.max(now + (slot.manual ? 0 : 140), slot.last + (slot.manual ? 600 : 1500));
    if (slot.timer && slot.timer.due <= due) return;
    if (slot.timer) scope.cancelTimer?.(slot.timer.id);
    const next = slot.timer = { due };
    next.id = scope.timeout(async () => {
      if (slot.timer !== next) return;
      slot.timer = null;
      if (!live(slot) || (doc?.hidden && !slot.manual)) return;
      slot.pending = slot.manual = false;
      slot.last = clock();
      slot.busy = true;
      try { await refresh(slot.owner, () => live(slot)); }
      finally {
        slot.busy = false;
        drain(slot);
      }
    }, due - now);
    if (next.id == null) slot.timer = null;
  }
  function request(slot, reason) {
    if (!live(slot) || !slot.started) return;
    // If the initial transaction is already in progress, only a commit
    // arriving after it started needs a follow-up read.
    if (!slot.ready && reason !== 'commit') return;
    slot.pending = true;
    if (reason === 'open') slot.manual = true;
    drain(slot);
  }
  const wake = () => { if (!doc?.hidden) request(current, 'foreground'); };
  if (win.addEventListener) {
    scope.listen(win, 'focus', wake);
    scope.listen(win, 'pageshow', e => { if (e.persisted) wake(); });
  }
  if (doc?.addEventListener) scope.listen(doc, 'visibilitychange', wake);
  function reset(owner) {
    const old = current;
    current = null;
    if (old?.timer) scope.cancelTimer?.(old.timer.id);
    old?.unlisten?.();
    try { old?.channel?.close(); } catch {}
    if (!owner || scope.signal.aborted) return;
    const slot = current = { owner, last: -Infinity };
    try {
      if (!win.BroadcastChannel) return;
      const channel = slot.channel = new win.BroadcastChannel(database + ':committed:' + owner);
      slot.unlisten = scope.listen(channel, 'message', e => {
        if (e.data === 'commit') request(slot, 'commit');
      });
    } catch {
      // Older web views and some privacy modes only support a foreground read.
      try { slot.channel?.close(); } catch {}
      slot.channel = null;
    }
  }
  scope.add(() => reset());
  return {
    reset,
    start() { if (current) current.started = true; },
    loaded() {
      if (!current) return;
      current.ready = true;
      drain(current);
    },
    open() { request(current, 'open'); },
    committed(owner) {
      if (!live(current) || owner !== current.owner) return;
      try { current.channel?.postMessage('commit'); } catch {}
    },
  };
}
