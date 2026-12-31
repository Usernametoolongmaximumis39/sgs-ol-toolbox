'use strict';

// Serialized by the host into the verified top-frame preload, never into page JS.
// The stock guest can share a JS context with the game. Keep the assistant's
// globals, DOM wrappers and GM functions in a separate Chromium world.
async function runAssistant(electron, ticket, game, source) {
  const ipc = electron.ipcRenderer;
  const invoke = ipc.invoke.bind(ipc);
  const sync = ipc.sendSync.bind(ipc);
  const send = ipc.send.bind(ipc);
  const install = '(' + assistantWorld.toString() + ')(' + source + ')';
  const start = game
    ? await electron.webFrame.executeJavaScriptInIsolatedWorld(731, [{ code: install }])
    : new Function('return ' + install)();
  await start({
    game,
    ready: () => invoke('sgs-toolbox:taoyuan-ready:v1', ticket),
    value: (action, key, value) => sync('sgs-toolbox:taoyuan-store:v1', ticket, action, key, value),
    request: (id, request) => invoke('sgs-toolbox:taoyuan-request:v1', ticket, id, request),
    cancel: id => send('sgs-toolbox:taoyuan-cancel:v1', ticket, id),
    open: () => invoke('sgs-toolbox:taoyuan-open:v1', ticket),
  });
}

// This function is serialized as source. It runs only in the isolated world.
function assistantWorld(helper) {
  return async client => {
    if (window !== window.top) return;
    // Chrome 85 lacks these APIs. The isolated global never patches the game.
    if (!Object.hasOwn) Object.hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
    if (!Array.prototype.at) Object.defineProperty(Array.prototype, 'at', {
      value(i) { return this[i < 0 ? this.length + i : i]; }, configurable: true,
    });
    if (!Element.prototype.replaceChildren) Element.prototype.replaceChildren = function (...children) {
      this.textContent = '';
      this.append(...children);
    };
    if (!crypto.randomUUID) crypto.randomUUID = () => {
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      bytes[6] = bytes[6] & 15 | 64;
      bytes[8] = bytes[8] & 63 | 128;
      return Array.from(bytes, (b, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') + b.toString(16).padStart(2, '0')).join('');
    };
    const origin = location.origin;
    let initial, ready = false;
    if (client.game) {
      let clicked;
      window.addEventListener('click', event => {
        if (!event.isTrusted) return;
        const b = event.composedPath().find(n => n.matches?.('[data-taoyuan] button[data-action=manage]'));
        if (b && !b.disabled && b.getRootNode().host?.matches('[data-sgs-toolbox=core],[data-sgs-toolbox=floating-taoyuan]')) {
          clicked = { button: b, at: Date.now() };
        }
      }, true);
      window.addEventListener('message', async event => {
        if (!event.isTrusted || event.source !== window || event.origin !== origin) return;
        const { type, id, action } = event.data || {};
        if (typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id)) return;
        // A restored panel can send its first status query while DPAPI starts.
        if (!ready && type === 'sgs-taoyuan-request' && action === 'status') initial = id;
        if (type !== 'sgs-taoyuan-open') return;
        const click = clicked;
        clicked = null;
        let ok = false;
        if (click?.button.isConnected && Date.now() - click.at < 125000) {
          try { ok = await client.open() === true; } catch (_) {}
        }
        window.postMessage({ type: 'sgs-taoyuan-open-result', id, ok }, origin);
      });
    }
    if (!await client.ready()) throw Error('桃园存储不可用');
    const value = (...args) => {
      const reply = client.value(...args);
      if (!reply?.ok) throw Error('无法读写桃园存储，请检查微端资料目录。');
      return reply.value;
    };
    const request = options => {
      let done = false;
      const id = crypto.randomUUID();
      (async () => {
        try {
          const { url, method, headers } = options;
          let data = options.data;
          if (data instanceof FormData) {
            const form = new Response(data);
            data = { bytes: await form.arrayBuffer(), contentType: form.headers.get('content-type') };
          }
          if (done) return;
          const reply = await client.request(id, { url, method, headers, data });
          if (done) return;
          done = true;
          if (reply) options.onload(reply);
          else options.onerror();
        } catch (_) { if (!done) { done = true; options.onerror(); } }
      })();
      return { abort() {
        if (done) return;
        done = true;
        client.cancel(id);
        options.onabort();
      } };
    };
    helper((key, fallback) => {
      const current = value('get', key);
      return current === undefined ? fallback : current;
    }, (key, data) => value('set', key, data), key => value('delete', key), request);
    ready = true;
    if (initial) window.postMessage({ type: 'sgs-taoyuan-request', action: 'status', id: initial }, origin);
  };
}

function preloadSource(ticket, game, helper) {
  const source = 'function(GM_getValue,GM_setValue,GM_deleteValue,GM_xmlhttpRequest){' + helper + '\n}';
  return ';(function(){const assistantWorld=' + assistantWorld.toString() + ';\n(' + runAssistant.toString() +
    ')(require("electron"),' + JSON.stringify(ticket) + ',' + game + ',' + JSON.stringify(source) +
    ').catch(()=>console.warn("[桃园助手] 初始化失败，请检查微端底层和本机存储。"));})();\n';
}

module.exports = { preloadSource };
