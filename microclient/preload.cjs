// Appended to the original official game preload. No remote script loader.
;(async function () {
  try {
    if (window.top !== window.self || window.__SGS_TOOLBOX_MICRO_PRELOAD__) return;
    if (!/^https?:\/\/web\.sanguosha\.com\/220\/h5_2\/index(?:_\d+)?\.php(?:[?#]|$)/.test(window.location.href)) return;
    window.__SGS_TOOLBOX_MICRO_PRELOAD__ = true;
    const electron = require('electron');
    const reservation = electron.ipcRenderer.sendSync('sgs-toolbox:seckill-reservation:v1');
    if (reservation?.assignment) {
      window.addEventListener('message', event => {
        if (event.source === window && event.origin === location.origin && event.data?.type === 'sgs-toolbox-seckill-reservation-result' &&
          event.data.report?.id === reservation.assignment.id) {
          electron.ipcRenderer.send('sgs-toolbox:seckill-reservation-result:v1', event.data.report);
        }
      });
    }
    try {
      if (typeof MicroclientRoomPlayPreload !== 'undefined') MicroclientRoomPlayPreload.connect(window, electron);
    } catch (error) { console.warn('[工具箱微端] 同房间协作初始化失败', error); }
    if (window.addEventListener) window.addEventListener('message', async event => {
      const message = event.data;
      if (event.source !== window || !message || message.type !== 'sgs-toolbox-update-request' || typeof message.id !== 'string' || message.id.length > 100 || !['check', 'install', 'rollback'].includes(message.action)) return;
      try { window.postMessage({ type: 'sgs-toolbox-update-result', id: message.id, result: await electron.ipcRenderer.invoke('sgs-toolbox:update:v1', message.action) }, window.location.origin); }
      catch (error) {
        const detail = error.message.replace(/^Error invoking remote method 'sgs-toolbox:update:v1': (?:Error: )?/, '');
        window.postMessage({ type: 'sgs-toolbox-update-result', id: message.id, error: detail }, window.location.origin);
      }
    });
    if (window.addEventListener) window.addEventListener('message', async event => {
      const m = event.data;
      if (event.source !== window || event.origin !== window.location.origin || m?.type !== 'sgs-toolbox-alipay-request' || typeof m.id !== 'string' || m.id.length > 100 || typeof m.url !== 'string' || m.url.length > 65536) return;
      try { window.postMessage({type:'sgs-toolbox-alipay-result', id:m.id, result:await electron.ipcRenderer.invoke('sgs-toolbox:alipay:v1', m.url)}, window.location.origin); }
      catch (e) { window.postMessage({type:'sgs-toolbox-alipay-result', id:m.id, error:e.message}, window.location.origin); }
    });
    if (window.addEventListener) window.addEventListener('message', async event => {
      const message = event.data;
      if (event.source !== window || event.origin !== window.location.origin || message?.type !== 'sgs-toolbox-mobile-skin-request' ||
          typeof message.id !== 'string' || !/^[a-f0-9]{32}$/.test(message.id)) return;
      if (message.cancel === true) { electron.ipcRenderer.send('sgs-toolbox:mobile-skin-cancel:v1', message.id); return; }
      if (typeof message.url !== 'string' || message.url.length > 512 || !Number.isSafeInteger(message.limit)) return;
      const range = message.range;
      if (range !== undefined && (!range || typeof range !== 'object' || Object.keys(range).length > 2 ||
          Object.values(range).some(value => !Number.isSafeInteger(value)))) return;
      try {
        const bytes = await electron.ipcRenderer.invoke('sgs-toolbox:mobile-skin:v1', { id: message.id, url: message.url, limit: message.limit, range, sha256: message.sha256 });
        window.postMessage({ type: 'sgs-toolbox-mobile-skin-result', id: message.id, bytes }, window.location.origin, [bytes]);
      } catch (error) {
        const detail = error.message.replace(/^Error invoking remote method 'sgs-toolbox:mobile-skin:v1': (?:Error: )?/, '');
        window.postMessage({ type: 'sgs-toolbox-mobile-skin-result', id: message.id, error: detail }, window.location.origin);
      }
    });
    if (window.addEventListener) window.addEventListener('message', async event => {
      const message = event.data;
      if (event.source !== window || event.origin !== window.location.origin ||
          !['sgs-toolbox-local-sync-enroll', 'sgs-toolbox-local-sync-cache'].includes(message?.type) ||
          !/^[a-f0-9]{32}$/.test(message.id ?? '')) return;
      const operation = message.type.endsWith('-enroll') ? 'enroll' : 'cache';
      const reply = { type: message.type + '-result', id: message.id };
      try { reply.result = await electron.ipcRenderer.invoke('sgs-toolbox:local-sync-' + operation + ':v1', message.payload); }
      catch (_) {}
      window.postMessage(reply, window.location.origin);
    });
    if (window.addEventListener) window.addEventListener('message', async event => {
      const message = event.data;
      if (event.source !== window || event.origin !== window.location.origin || message?.type !== 'sgs-toolbox-private-sync-http' ||
          typeof message.id !== 'string' || !/^[a-f0-9]{32}$/.test(message.id)) return;
      const { id, url, body, device } = message;
      if (message.cancel === true) { electron.ipcRenderer.send('sgs-toolbox:private-sync-http-cancel:v1', id); return; }
      if (typeof url !== 'string' || url.length > 512 || typeof body !== 'string' || body.length > 24 * 1024 * 1024) return;
      const send = data => window.postMessage({ type: 'sgs-toolbox-private-sync-http-result', id, ...data }, window.location.origin);
      try { send({ reply: await electron.ipcRenderer.invoke('sgs-toolbox:private-sync-http:v1', { id, url, body, device }) }); }
      catch (error) { send({ error: error.message }); }
    });
    window.addEventListener?.('message', async event => {
      const message = event.data;
      const profile = message?.type === 'sgs-toolbox-user-settings-request';
      if (event.source !== window || event.origin !== window.location.origin || (!profile && message?.type !== 'sgs-toolbox-shared-plugins-request') ||
          typeof message.id !== 'string' || !/^[a-f0-9]{32}$/.test(message.id)) return;
      const reply = { type: profile ? 'sgs-toolbox-user-settings-result' : 'sgs-toolbox-shared-plugins-result', id: message.id };
      try { reply.result = await electron.ipcRenderer.invoke(profile ? 'sgs-toolbox:user-settings:v1' : 'sgs-toolbox:shared-plugins:v1', message.request); }
      catch (error) { reply.error = error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, ''); }
      window.postMessage(reply, window.location.origin);
    });
    electron.ipcRenderer.on?.('sgs-toolbox:user-settings-changed:v1', (_, change) => {
      window.postMessage({ type: 'sgs-toolbox-user-settings-changed', change }, window.location.origin);
    });
    electron.ipcRenderer.on?.('sgs-toolbox:shared-plugins-changed:v1', (_, reloadId) => {
      window.postMessage({ type: 'sgs-toolbox-shared-plugins-changed', reloadId }, window.location.origin);
    });
    let source = electron.ipcRenderer.sendSync('sgs-toolbox:source:v1');
    if (source === false) {
      source = await electron.ipcRenderer.invoke('sgs-toolbox:source-after-account:v1');
      if (!source) return;
    }
    if (!source) throw new Error('工具箱微端脚本不可用，请重新运行安装包');
    window.addEventListener?.('message', async event => {
      const message = event.data;
      if (event.source !== window || event.origin !== window.location.origin ||
          message?.type !== 'sgs-toolbox-watermark-status' || !/^[a-f0-9]{32}$/.test(message.id ?? '')) return;
      let result;
      try { result = await electron.ipcRenderer.invoke('sgs-toolbox:watermark-status:v1'); } catch (_) {}
      window.postMessage({ type: 'sgs-toolbox-watermark-status-result', id: message.id, result }, window.location.origin);
    });
    window.addEventListener?.('message', async event => {
      const message = event.data;
      if (event.source !== window || event.origin !== window.location.origin || message?.type !== 'sgs-toolbox-content-cache' ||
          typeof message.id !== 'string' || !/^[a-f0-9]{32}$/.test(message.id) ||
          typeof message.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(message.sha256) ||
          !Number.isSafeInteger(message.limit)) return;
      const { id, sha256, limit } = message;
      let bytes;
      try { bytes = await electron.ipcRenderer.invoke('sgs-toolbox:content-cache:v1', { sha256, limit }); }
      catch (_) {}
      window.postMessage({ type: message.type + '-result', id, bytes }, window.location.origin, bytes ? [bytes] : []);
    });
    const { ACCESS_TIMEOUT_MS } = require('../src/shared/access-timeout.js');
    const bridge = '(' + function (accessTimeout) {
      window.__SGS_TOOLBOX_CONTENT_CACHE__ = (sha256, limit, signal) => new Promise(resolve => {
        if (signal.aborted) { resolve(null); return; }
        const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
        const finish = bytes => {
          clearTimeout(timer);
          window.removeEventListener('message', receive);
          signal.removeEventListener('abort', cancel);
          resolve(bytes ?? null);
        };
        const cancel = () => finish(null);
        const receive = event => {
          if (event.source === window && event.origin === location.origin &&
              event.data?.type === 'sgs-toolbox-content-cache-result' && event.data.id === id) finish(event.data.bytes);
        };
        const timer = setTimeout(cancel, 1500);
        window.addEventListener('message', receive);
        signal.addEventListener('abort', cancel, { once: true });
        window.postMessage({ type: 'sgs-toolbox-content-cache', id, sha256, limit }, location.origin);
      });
      const localRequest = (type, timeout, error) => request => new Promise((resolve, reject) => {
        const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
        const finish = () => { clearTimeout(timer); window.removeEventListener('message', receive); };
        const receive = event => {
          if (event.source !== window || event.origin !== location.origin ||
            event.data?.type !== type + '-result' || event.data.id !== id) return;
          finish();
          if (event.data.error) reject(new Error(event.data.error));
          else resolve(event.data.result);
        };
        const timer = setTimeout(() => { finish(); reject(new Error(error)); },
          type === 'sgs-toolbox-shared-plugins' && request?.action === 'permission-request' ? 125000 : timeout);
        window.addEventListener('message', receive);
        window.postMessage({ type: type + '-request', id, request }, location.origin);
      });
      window.__SGS_TOOLBOX_SHARED_PLUGINS__ = localRequest('sgs-toolbox-shared-plugins', 30000, '共享插件库响应超时');
      const settings = localRequest('sgs-toolbox-user-settings', 5000, '账号设置响应超时');
      const verify = localRequest('sgs-toolbox-user-settings', accessTimeout, '微端核验响应超时');
      window.__SGS_TOOLBOX_USER_SETTINGS__ = request => request?.action === 'verify-access' ? verify(request) : settings(request);
      window.__SGS_TOOLBOX_MOBILE_SKIN_REQUEST__ = ({ url, limit, range, sha256 }, signal) => new Promise((resolve, reject) => {
        const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), value => value.toString(16).padStart(2, '0')).join('');
        const finish = () => {
          window.removeEventListener('message', receive);
          signal?.removeEventListener('abort', cancel);
        };
        const cancel = () => {
          finish();
          window.postMessage({ type: 'sgs-toolbox-mobile-skin-request', id, cancel: true }, location.origin);
          reject(new Error('移动版皮肤资源下载已取消'));
        };
        const receive = event => {
          if (event.source !== window || event.origin !== location.origin || event.data?.type !== 'sgs-toolbox-mobile-skin-result' || event.data.id !== id) return;
          finish();
          if (event.data.error) reject(new Error(event.data.error)); else resolve(event.data.bytes);
        };
        if (signal?.aborted) { reject(new Error('移动版皮肤资源下载已取消')); return; }
        window.addEventListener('message', receive);
        signal?.addEventListener('abort', cancel, { once: true });
        window.postMessage({ type: 'sgs-toolbox-mobile-skin-request', id, url, limit, range, sha256 }, location.origin);
      });
      window.__SGS_TOOLBOX_GITHUB_ASSET__ = window.__SGS_TOOLBOX_MOBILE_SKIN_REQUEST__;
      window.__SGS_TOOLBOX_ALIPAY_REQUEST__ = options => {
        const id = Date.now() + ':' + Math.random(); let done = false;
        const finish = () => { done = true; clearTimeout(timer); window.removeEventListener('message', receive); };
        const receive = event => {
          if (done || event.source !== window || event.origin !== location.origin || event.data?.type !== 'sgs-toolbox-alipay-result' || event.data.id !== id) return;
          finish(); if (event.data.error) options.onerror({ message: String(event.data.error).replace(/^Error invoking remote method [^:]+: (?:Error: )?/, '') }); else options.onload(event.data.result);
        };
        const timer = setTimeout(() => { finish(); options.ontimeout(); }, 15000);
        window.addEventListener('message', receive);
        window.postMessage({type:'sgs-toolbox-alipay-request', id, url:options.url}, location.origin);
        return {abort() { if (!done) { finish(); options.onabort(); } }};
      };
      window.__SGS_TOOLBOX_SCRIPT_UPDATE__ = action => new Promise((resolve, reject) => {
        const id = Date.now() + ':' + Math.random();
        const finish = event => {
          if (event.source !== window || event.data?.type !== 'sgs-toolbox-update-result' || event.data.id !== id) return;
          clearTimeout(timer); window.removeEventListener('message', finish);
          if (event.data.error) reject(new Error(event.data.error)); else resolve(event.data.result);
        };
        const timer = setTimeout(() => { window.removeEventListener('message', finish); reject(new Error('脚本更新响应超时，请重试检查更新状态')); }, 100000);
        window.addEventListener('message', finish);
        window.postMessage({ type: 'sgs-toolbox-update-request', id, action }, window.location.origin);
      });
    }.toString() + ')(' + JSON.stringify(ACCESS_TIMEOUT_MS) + ');\n';
    const reserved = reservation ? 'window.__SGS_TOOLBOX_SECKILL_RESERVATION__ = ' + JSON.stringify(reservation) + ';\n' : '';
    electron.webFrame.executeJavaScript(reserved + bridge + source + '\nvoid 0;').catch(error => console.error('[工具箱微端]', error));
  } catch (error) { console.error('[工具箱微端]', error); }
})();
