import { CORE_VERSION } from './version.js';
import { inflateSync } from 'fflate';
import { BETA, EDITION } from './distribution.js';
import { isOlNewsUrl, mobileSkinPartialLength, mobileSkinResponseBytes, toolboxDownloadRequest } from './mobile-skin-download.js';
import { PRIVATE_HTTP_LIMIT, PRIVATE_HTTP_TIMEOUT, privateHttpRequest } from '../shared/private-sync-http.js';
import { CLASSIC_ENTRY, isEmbeddedClassicGamePage, isRemasteredPage, officialEntryPage } from './official-entry-page.js';
import { checkAccess, checkEntryDevice, knownDenial, scriptIdentity, siteIdentity } from './access-check.js';
import { ACCESS_TIMEOUT_MS } from '../shared/access-timeout.js';
import { ACCESS_FAILURE, accessFailure } from '../shared/access-failure.js';
import { requestReentry } from './refresh-reentry.js';
import { switchToClassic } from './classic-version-switch.js';
import { installOlEntry } from './ol-entry.js';
import { preferClassicClient } from './classic-entry-params.js';
import { traceOlEntry } from './ol-entry-trace.js';
import { installChannelLoginPortal, installChannelPayGuard, isChannelCallbackHost, runChannelCallbackPage } from './android-channel-login.js';

function responseHeader(raw, name) {
  if (typeof raw !== 'string') return null;
  const prefix = name + ':';
  const lines = raw.split(/\r?\n/).filter(line => line.toLowerCase().startsWith(prefix));
  return lines.length ? lines.map(line => line.slice(prefix.length).trim()).join(', ') : null;
}

// Mobile skin hosts omit CORS, so catalogue and asset reads go through this
// bridge after access verification. The runtime schedules the next check.
// The bridge revokes access on failure or suspension. Beta follows the ticket.
export function downloadGrantUntil(allowed, now = Date.now()) {
  if (allowed === true) return Number.POSITIVE_INFINITY;
  if (allowed?.beta === 'active' && Number.isSafeInteger(allowed.seconds) && allowed.seconds > 0) {
    return now + allowed.seconds * 1000;
  }
  return 0;
}

function serveDownloads(port, transport, origin, ready, identity) {
  const requests = new Map();
  const page = window.document.defaultView ?? window;
  const gated = officialEntryPage(page) === 'game' || isEmbeddedClassicGamePage(page);
  let grantedUntil = 0, verifying = null;
  const suspend = (keepNews = false) => {
    grantedUntil = 0;
    for (const [id, cancel] of requests) {
      if (id === verifying || (keepNews && cancel.publicNews)) continue;
      cancel();
      port.postMessage({ id, error: '工具箱已停用' });
    }
  };
  port.onmessage = ({ data }) => {
    if (data?.ready === true) { ready(); return; }
    if (data?.suspend === true && gated) {
      if (verifying && data.keepVerification !== true) requests.get(verifying)?.();
      suspend();
      return;
    }
    if (data?.close === true) {
      for (const cancel of requests.values()) cancel();
      port.close();
      return;
    }
    const { id } = data ?? {};
    if (typeof id === 'string' && /^access:[a-f0-9]{32}$/.test(id)) {
      if (data.cancel === true) { requests.get(id)?.(); return; }
      if (requests.has(id)) return;
      if (verifying || !gated || requests.size > 24 || typeof data.code !== 'string' || !/^[0-9]{10}$/.test(data.code)) {
        port.postMessage({ id, error: '核验请求无效' });
        return;
      }
      const controller = new AbortController();
      verifying = id;
      const timer = setTimeout(() => controller.abort(), ACCESS_TIMEOUT_MS);
      let notice;
      const finish = (allowed, failure) => {
        clearTimeout(timer);
        if (!requests.delete(id)) return;
        verifying = null;
        const until = downloadGrantUntil(allowed);
        if (until) grantedUntil = until;
        // A failed check can leave the toolbox running in temporary mode.
        // Only explicit suspension or disposal should cancel public news reads.
        else suspend(true);
        port.postMessage({ id, allowed, notice, failure });
      };
      requests.set(id, () => { verifying = null; requests.delete(id); clearTimeout(timer); controller.abort(); });
      void checkAccess(window, data.code, controller.signal, identity, value => { notice = value; }, data.poll === true)
        .then(finish, error => finish(undefined, controller.signal.aborted ? ACCESS_FAILURE.timeout : accessFailure(error?.message)));
      return;
    }
    const sync = typeof id === 'string' && /^sync:[1-9]\d{0,15}$/.test(id);
    if (!sync && (!Number.isSafeInteger(id) || id < 1)) return;
    if (data.cancel === true) { requests.get(id)?.(); return; }
    if (requests.has(id)) return;
    const publicNews = !sync && isOlNewsUrl(data.url);
    if (gated && !publicNews && Date.now() >= grantedUntil) {
      port.postMessage({ id, error: '工具箱未通过核验' });
      return;
    }
    if (sync) {
      if (requests.size >= 24) { port.postMessage({ id, error: '同步请求过多' }); return; }
      let request;
      try { request = privateHttpRequest(data, origin); }
      catch (error) { port.postMessage({ id, error: error.message }); return; }
      let handle;
      const finish = result => {
        if (requests.delete(id)) port.postMessage({ id, ...result });
      };
      const cancel = () => { requests.delete(id); handle?.abort?.(); };
      requests.set(id, cancel);
      const onerror = () => finish({ error: '私有 HTTP 同步请求失败' });
      const onload = response => {
        const text = response.responseText;
        if ((response.finalUrl || response.responseURL) !== request.url ||
            typeof text !== 'string' || text.length > PRIVATE_HTTP_LIMIT) return onerror();
        finish({ reply: { status: response.status, text } });
      };
      try {
        handle = transport({ method: 'POST', url: request.url, data: request.body, headers: request.headers,
          anonymous: true, redirect: 'error', timeout: PRIVATE_HTTP_TIMEOUT, onload, onerror, ontimeout: onerror, onabort: onerror,
          onprogress({ loaded, total }) {
            if (loaded > PRIVATE_HTTP_LIMIT || total > PRIVATE_HTTP_LIMIT) { onerror(); cancel(); }
          } });
        if (typeof handle?.then === 'function') void handle.then(onload, onerror);
      } catch { onerror(); }
      return;
    }

    let request;
    try { request = toolboxDownloadRequest(data.url, data.limit, data.range); }
    catch (error) { port.postMessage({ id, error: error.message }); return; }
    const label = request.label || '移动版皮肤资源';
    if (requests.size >= 24) { port.postMessage({ id, error: `${label}下载请求过多，请稍后重试` }); return; }

    let transportRequest, cancelled = false;
    const finish = (error, bytes) => {
      if (!requests.delete(id)) return;
      if (error) port.postMessage({ id, error: error.message });
      else port.postMessage({ id, bytes }, [bytes]);
    };
    const cancel = error => {
      cancelled = true;
      if (error) finish(error);
      else requests.delete(id);
      transportRequest?.abort?.();
    };
    cancel.publicNews = publicNews;
    requests.set(id, cancel);
    const responseLength = result => {
      if (!request.range) {
        if (result.status !== 200) throw new Error(`${label}不可用（HTTP ${result.status}）`);
        return;
      }
      const headers = result.responseHeaders;
      return mobileSkinPartialLength(request, result.status, responseHeader(headers, 'content-range'),
        responseHeader(headers, 'content-length'), responseHeader(headers, 'content-encoding'));
    };
    const onload = result => {
      try {
        const size = responseLength(result);
        const finalUrl = result.finalUrl || result.responseURL;
        if (finalUrl !== request.url) throw new Error(`${label}地址发生跳转`);
        finish(null, mobileSkinResponseBytes(result.response, request.limit, size, label));
      } catch (error) { finish(error); }
    };
    const onerror = () => finish(new Error(`${label}下载失败`));
    try {
      transportRequest = transport({ method: 'GET', url: request.url, responseType: 'arraybuffer',
        anonymous: true, redirect: 'error', timeout: request.timeout, onload, onerror,
        ...(request.headers ? { headers: request.headers } : {}),
        onreadystatechange(result) {
          if (!request.range || result.readyState !== 2 || !result.status ||
              (result.status === 206 && !result.responseHeaders)) return;
          try { responseLength(result); } catch (error) { cancel(error); }
        },
        onprogress({ loaded, total }) {
          if (loaded > request.limit || total > request.limit) cancel(new Error(`${label}超过下载上限`));
        },
        ontimeout: () => finish(new Error(`${label}下载超时`)),
        onabort: () => finish(new Error(`${label}下载已取消`)),
      });
      if (cancelled) transportRequest?.abort?.();
      if (typeof transportRequest?.then === 'function') void transportRequest.then(onload, onerror);
    } catch { onerror(); }
  };
}

// Serialized along with the main bundle. It runs in the game page, where the
// native Laya objects and pinned page plugins share one realm.
function enterPage(token, startPage, requiresBridge) {
  const origin = window.location.origin;
  const receive = event => {
    if (event.source !== window || event.origin !== origin || event.data?.type !== 'sgs-toolbox-skins-port' ||
        event.data.token !== token || event.ports.length !== 1) return;
    cleanup();
    const port = event.ports[0];
    port.postMessage({ ready: true });
    startPage(port);
  };
  const timeout = window.setTimeout(() => {
    cleanup();
    if (!requiresBridge) startPage();
    else window.console.warn('[三国杀OL工具箱] 脚本核验通道未连接，请刷新重试。');
  }, 5000);
  function cleanup() {
    window.clearTimeout(timeout);
    window.removeEventListener('message', receive);
  }
  window.addEventListener('message', receive);
}

function injectScript(document, source) {
  const script = document.createElement('script');
  const nonce = document.querySelector('script[nonce]')?.nonce;
  if (nonce) script.nonce = nonce;
  script.textContent = source;
  document.documentElement.append(script);
  script.remove();
}

function whenDocumentRoot(document, run) {
  if (document.documentElement) { run(); return; }
  const observer = new MutationObserver(() => {
    if (!document.documentElement) return;
    observer.disconnect();
    run();
  });
  observer.observe(document, { childList: true });
}

// Only expand the local page bundle when injecting the game. Login redirects,
// callback pages and the feedback site do not need to parse the core.
export function packedPage([encoded, ...assets]) {
  return { toString() {
    const binary = atob(encoded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
    const parts = new TextDecoder('utf-8', { fatal: true }).decode(inflateSync(bytes)).split('\0');
    if (parts.length !== assets.length + 1) throw Error('工具箱核心资源不完整。');
    return parts.reduce((text, part, i) => text + assets[i - 1] + part);
  } };
}

export function runUserscript(startPage, startPokerNotice) {
  const page = window.document.defaultView ?? window;
  if (page.location?.origin === 'https://tools.3gs.xyz') {
    if (page.top === page.self && ['/check.html', '/feedback.html'].includes(page.location.pathname)) {
      whenDocumentRoot(page.document, () => {
        const data = page.document.documentElement.dataset;
        if (data.sgsEdition === 'dev') return;
        data.sgsEdition = BETA ? 'beta-' + EDITION : EDITION;
        data.sgsScriptVersion = CORE_VERSION;
        data.sgsScriptCheck = 'ready';
      });
    }
    return;
  }
  if (isChannelCallbackHost(page.location?.hostname)) {
    runChannelCallbackPage(page, source => whenDocumentRoot(window.document, () => injectScript(window.document, source)));
    return;
  }
  const entry = officialEntryPage(page);
  let identity = null;
  if (entry || isEmbeddedClassicGamePage(page) || isRemasteredPage(page)) {
    const gm = typeof GM !== 'undefined' ? GM : null;
    identity = scriptIdentity(window,
      typeof GM_getValue === 'function' ? GM_getValue : gm?.getValue?.bind(gm),
      typeof GM_setValue === 'function' ? GM_setValue : gm?.setValue?.bind(gm));
    // Prepare both identifiers before login. No request until the entry or
    // account check. The actual check retries storage failures and fails closed.
    void siteIdentity(window).catch(() => {});
    if (identity) void identity().catch(() => {});
  }
  const reload = entry === 'game' && page.performance?.getEntriesByType?.('navigation')?.[0]?.type === 'reload';
  if (entry === 'portal' || entry === 'classicPortal' || isRemasteredPage(page) || reload) {
    const early = page.document.readyState === 'loading';
    const enter = () => {
      if (reload && requestReentry(page)) return;
      enterUserscript(startPage, startPokerNotice, early, identity);
    };
    if (knownDenial(page)) checkEntryDevice(page, enter, identity);
    else enter();
    return;
  }
  enterUserscript(startPage, startPokerNotice, undefined, identity);
}

function enterUserscript(startPage, startPokerNotice, early, identity) {
  const gm = typeof GM_xmlhttpRequest === 'function' ? GM_xmlhttpRequest
    : typeof GM !== 'undefined' && typeof GM.xmlHttpRequest === 'function' ? GM.xmlHttpRequest.bind(GM) : null;
  const { document } = window;
  const page = document.defaultView ?? window;
  const trace = typeof __SGS_TOOLBOX_DEVELOPMENT__ !== 'undefined' && __SGS_TOOLBOX_DEVELOPMENT__ ? traceOlEntry : undefined;
  const entry = installOlEntry(page, trace, early);
  if (entry === 'leaving') return;
  installChannelLoginPortal(page);
  if (isRemasteredPage(page)) {
    if (page.top !== page.self) return;
    if (!gm) {
      if (entry !== 'manual') switchToClassic(page, CLASSIC_ENTRY, undefined, trace);
      startPokerNotice?.();
    } else {
      const notice = startPokerNotice ? `(${startPokerNotice})();` : '';
      const automatic = entry === 'manual' ? '' : `(${switchToClassic})(window,${JSON.stringify(CLASSIC_ENTRY)},undefined,${trace});`;
      whenDocumentRoot(document, () => injectScript(document, automatic + notice));
    }
    return;
  }
  if (!gm && typeof startPage === 'function') {
    if (entry === 'prefer-classic') preferClassicClient(page, trace);
    installChannelPayGuard(page);
    if (!identity) return startPage();
    const { port1, port2 } = new MessageChannel();
    serveDownloads(port1, null, page.location.origin, () => {}, identity);
    startPage(port2);
    return;
  }
  const { origin } = page.location;
  const token = [...crypto.getRandomValues(new Uint32Array(4))].join('-');
  whenDocumentRoot(document, () => {
    installChannelPayGuard(page, source => injectScript(document, source));
    const preference = entry === 'prefer-classic' ? `(${preferClassicClient})(window,${trace});` : '';
    if (!gm && !identity) return injectScript(document, preference + `(${startPage})();`);
    const { port1, port2 } = new MessageChannel();
    const close = () => { port1.close(); port2.close(); };
    const timeout = page.setTimeout(close, 5500);
    serveDownloads(port1, gm, origin, () => page.clearTimeout(timeout), identity);
    // The inline script registers its receiver synchronously. Send from the
    // DOM's WindowProxy so a userscript manager's window facade cannot break
    // the handshake by changing the identity of the reply's event.source.
    injectScript(document, preference + `(${enterPage})(${JSON.stringify(token)}, ${startPage}, ${!!identity});`);
    try { page.postMessage({ type: 'sgs-toolbox-skins-port', token }, origin, [port2]); }
    catch { page.clearTimeout(timeout); close(); }
  });
}
