const site = 'https://tools.3gs.xyz';
const games = new Set(['https://web.sanguosha.com', 'http://web.sanguosha.com',
  'https://web.sanguosha.cn', 'http://web.sanguosha.cn']);
const hello = 'sgs-feedback:hello:v1';
const ready = 'sgs-feedback:ready:v1';

// Keep a WindowProxy for delivery, without giving the destination an opener
// or sending the game's URL as a referrer. Only probes go through the window.
export function openFeedbackPage(win, scope, snapshot) {
  const tab = win.open('about:blank', '_blank');
  if (!tab) return false;
  try {
    tab.opener = null;
    const link = tab.document.createElement('a');
    link.href = site + '/feedback.html';
    link.rel = 'noreferrer';
    link.referrerPolicy = 'no-referrer';
    link.click();
  } catch (error) {
    tab.close();
    throw error;
  }
  function receive(event) {
    if (event.origin !== site || event.source !== tab || event.data !== ready || event.ports.length !== 1) return;
    const port = event.ports[0];
    stop();
    try { port.postMessage(snapshot); } finally { port.close(); }
  }
  const deadline = Date.now() + 30000;
  const timer = win.setInterval(() => {
    if (tab.closed || Date.now() >= deadline) return stop();
    tab.postMessage(hello, site);
  }, 250);
  win.addEventListener('message', receive);
  const stop = scope.add(() => {
    win.clearInterval(timer);
    win.removeEventListener('message', receive);
  });
  return true;
}

// Each new tab creates its own return port. Other windows cannot intercept
// the inventory by listening for message events or sharing a copied link.
export function receiveFeedbackSnapshot(win, accept) {
  if (win.top !== win.self || win.location.origin !== site || win.location.pathname !== '/feedback.html') return;
  function listen(event) {
    if (!games.has(event.origin) || !event.source || event.data !== hello) return;
    const { port1, port2 } = new win.MessageChannel();
    const timeout = win.setTimeout(() => port1.close(), 5000);
    port1.onmessage = ({ data }) => {
      win.clearTimeout(timeout);
      port1.close();
      if (!data || typeof data.version !== 'string' || !Array.isArray(data.plugins)) return;
      win.removeEventListener('message', listen);
      accept(data);
    };
    event.source.postMessage(ready, event.origin, [port2]);
  }
  win.addEventListener('message', listen);
  win.setTimeout(() => win.removeEventListener('message', listen), 30000);
}
