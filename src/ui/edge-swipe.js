export function installEdgeSwipe({ win, host, scope, mobile, reveal, hide }) {
  let gesture, suppressClickUntil = 0;
  scope.listen(host, 'click', event => {
    if (event.detail === 0 || Date.now() >= suppressClickUntil) return;
    event.preventDefault(); event.stopImmediatePropagation();
  }, true);
  scope.listen(host, 'pointerdown', event => {
    suppressClickUntil = 0;
    if (event.pointerType !== 'touch') return;
    if (!event.isPrimary || !mobile() || !host.hasAttribute('data-edge-docked')) { gesture = null; return; }
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, hidden: host.hasAttribute('data-edge-hidden') };
  });
  const track = event => {
    if (!gesture || event.pointerId !== gesture.id) return;
    if (!host.hasAttribute('data-edge-docked') || host.hasAttribute('data-edge-hidden') !== gesture.hidden) { gesture = null; return; }
    const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
    if (Math.abs(dy) > 18 && Math.abs(dy) > Math.abs(dx)) { gesture = null; return; }
    if (Math.abs(dx) < 28 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    if (gesture.hidden && dx < 0) { reveal(); suppressClickUntil = Date.now() + 600; }
    else if (!gesture.hidden && dx > 0) { hide(); suppressClickUntil = Date.now() + 600; }
    gesture = null;
  };
  scope.listen(win, 'pointermove', track);
  const cancel = event => { if (event.pointerId === undefined || gesture?.id === event.pointerId) gesture = null; };
  scope.listen(win, 'pointerup', event => {
    // The last movement may be coalesced into pointerup. A tap stopping
    // kinetic scrolling may never emit click, so handle it here too.
    track(event);
    if (gesture?.id === event.pointerId && gesture.hidden && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) <= 12) {
      suppressClickUntil = Date.now() + 600;
      reveal();
    }
    cancel(event);
  });
  scope.listen(win, 'pointercancel', cancel); scope.listen(win, 'blur', cancel);
}
