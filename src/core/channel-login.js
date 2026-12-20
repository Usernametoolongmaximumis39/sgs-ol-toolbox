// 安卓渠道服网页登录核心模块（小米 / OPPO / vivo / 华为 / 荣耀）
// 合并自 experimental/sgs-ol-xiaomi-login.user.js，保留全部存储键名（sgs-ol-xiaomi-lab-*）
// 与独立实验脚本共存时通过统一 DOM 标识与防重标记避免重复挂载。

export function isChannelExternalHost(hostname) {
  const host = String(hostname || '').toLowerCase();
  return host === 'game.xiaomi.com'
    || host === 'id.heytap.com'
    || host === 'id-cn.heytap.com'
    || host === 'joint.vivo.com.cn'
    || host.endsWith('.cloud.huawei.com');
}

function makeBridgeToken() {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      return [...crypto.getRandomValues(new Uint32Array(4))].map(n => n.toString(16)).join('-');
    }
  } catch (_) {}
  return 'sgs-cb-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
}

function markDomGuard(key, value = '1') {
  try {
    const el = document.documentElement;
    if (!el) return true;
    if (el.dataset[key] === value) return false;
    el.dataset[key] = value;
  } catch (_) {}
  return true;
}

function resolveGlobalGm() {
  return {
    get: typeof GM_getValue === 'function' ? GM_getValue : null,
    set: typeof GM_setValue === 'function' ? GM_setValue : null,
    del: typeof GM_deleteValue === 'function' ? GM_deleteValue : null,
    req: typeof GM_xmlhttpRequest === 'function' ? GM_xmlhttpRequest
      : typeof GM !== 'undefined' && typeof GM.xmlHttpRequest === 'function' ? GM.xmlHttpRequest.bind(GM) : null,
  };
}

export function installChannelLogin(options = {}) {
  const scope = options.scope;
  const listen = (target, name, handler, config) => {
    if (scope) scope.listen(target, name, handler, config);
    else target.addEventListener(name, handler, config);
  };
  const external = isChannelExternalHost(location.hostname);
  if (window.top !== window) return external ? 'external-handled' : 'ignored';

  const globalGm = resolveGlobalGm();
  const gmGet = typeof options.gmGetValue === 'function' ? options.gmGetValue
    : globalGm.get || ((_k, d) => d);
  const gmSet = typeof options.gmSetValue === 'function' ? options.gmSetValue
    : globalGm.set || (() => {});
  const gmDelete = typeof options.gmDeleteValue === 'function' ? options.gmDeleteValue
    : globalGm.del || (() => {});
  const gmReq = typeof options.gmRequest === 'function' ? options.gmRequest : globalGm.req;
  const injectPage = typeof options.injectScript === 'function' ? options.injectScript : null;

  const GM_getValue = (k, d) => gmGet(k, d);
  const GM_setValue = (k, v) => gmSet(k, v);
  const GM_deleteValue = (k) => gmDelete(k);
  const GM_xmlhttpRequest = (opts) => {
    if (!gmReq) throw new Error('当前环境不支持跨域请求（缺少 GM_xmlhttpRequest）');
    return gmReq(opts);
  };

  const directPageWin = typeof unsafeWindow !== 'undefined' && unsafeWindow !== window ? unsafeWindow : null;
  const usePageBridge = !directPageWin && Boolean(injectPage);

  const CONFIG_KEY = 'sgs-ol-xiaomi-lab-config-v4';
  const ACCOUNTS_KEY = 'sgs-ol-xiaomi-lab-accounts-v1';
  const LEGACY_OAUTH_CACHE_KEY = 'sgs-ol-xiaomi-lab-oauth-v1';
  const CALLBACK_BRIDGE_KEY = 'sgs-ol-xiaomi-lab-cb-v1';
  const PENDING_AUTH_KEY = 'sgs-ol-channel-pending-auth-v1';
  const LAST_SESSION_KEY = 'sgs-ol-channel-last-session-v1';
  const FRESH_REENTRY_KEY = 'sgs-ol-channel-reentry-fresh-v1';
  const CLASSIC_ENTER_URL = 'https://web.sanguosha.com/220/h5_2/index_210000.php';
  const LOGIN_PAGE_URL = 'https://web.sanguosha.com/login/index.html';

  function readPendingAuth(expectedChannel) {
    try {
      const raw = GM_getValue(PENDING_AUTH_KEY, '');
      if (!raw) return null;
      const obj = JSON.parse(raw);
      if (!obj || !obj.channel || (expectedChannel && obj.channel !== expectedChannel) || !obj.state) return null;
      const age = Date.now() - Number(obj.at);
      if (!Number.isFinite(age) || age < 0 || age > 300000) return null;
      return obj;
    } catch (_) {
      return null;
    }
  }

  function clearPendingAuth(owner) {
    if (!owner) return;
    try {
      if (JSON.parse(GM_getValue(PENDING_AUTH_KEY, '') || '{}').state !== owner) return;
    } catch (_) { return; }
    try { GM_deleteValue(PENDING_AUTH_KEY); } catch (_) {
      try { GM_setValue(PENDING_AUTH_KEY, ''); } catch (__) {}
    }
  }

  function renderPopupSuccessOverlay(title, desc) {
    const mount = () => {
      if (!document.body) return;
      let box = document.getElementById('sgs-ol-channel-auth-done');
      if (!box) {
        box = document.createElement('div');
        box.id = 'sgs-ol-channel-auth-done';
        box.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;background:rgba(12,10,8,0.88);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",sans-serif;';
        box.innerHTML = `<div style="max-width:360px;margin:16px;padding:20px 24px;border-radius:12px;background:#191510;color:#efe5cf;border:1.5px solid rgba(226,188,108,0.65);box-shadow:0 16px 40px rgba(0,0,0,0.65);line-height:1.6;">
          <div style="font-size:15px;font-weight:700;color:#f6dc9b;margin-bottom:6px;"></div>
          <div style="font-size:13px;color:#d6c8aa;"></div>
        </div>`;
        document.body.appendChild(box);
      }
      const divs = box.querySelectorAll('div > div');
      if (divs[0]) divs[0].textContent = title;
      if (divs[1]) divs[1].textContent = desc;
    };
    if (document.body) mount();
    else document.addEventListener('DOMContentLoaded', mount, { once: true });
  }

  // ---------- 1A. 小米回调页处理 ----------
  if (location.hostname === 'game.xiaomi.com' && location.pathname === '/oauthcallback/mioauth') {
    if (!markDomGuard('sgsChannelXiaomiCb')) return 'external-handled';
    const sp = new URLSearchParams(location.search);
    const code = sp.get('code') || '';
    const state = sp.get('state') || '';
    const err = sp.get('error') || sp.get('error_description') || '';
    try {
      GM_setValue(CALLBACK_BRIDGE_KEY, JSON.stringify({
        channel: 'xiaomi',
        code,
        state,
        error: err,
        at: Date.now()
      }));
    } catch (_) {}
    const renderCallback = () => {
      document.title = code ? '小米授权成功 - 正在返回三国杀 OL' : '小米授权未完成';
      if (document.body) {
        document.body.innerHTML = `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:420px;margin:64px auto;padding:20px 24px;border-radius:10px;background:#16130f;color:#efe5cf;border:1px solid rgba(212,175,95,0.45);line-height:1.6;">
          <div style="font-size:15px;font-weight:600;color:#f3d792;margin-bottom:8px;">${code ? '小米账号授权成功' : '小米账号授权未完成'}</div>
          <div style="font-size:13px;color:#d6c8aa;">${code ? '已将一次性授权码传回三国杀 OL 登录页，本窗口将自动关闭（如未关闭请手动关闭并切回登录页）。' : ('原因：' + (err || '未返回授权码'))}</div>
        </div>`;
      }
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', renderCallback, { once: true });
    } else {
      renderCallback();
    }
    if (code) setTimeout(() => { try { window.close(); } catch (_) {} }, 500);
    return 'external-handled';
  }

  // ---------- 1B. OPPO / 欢太官方页回调捕获 ----------
  if (location.hostname === 'id.heytap.com' || location.hostname === 'id-cn.heytap.com') {
    const pending = readPendingAuth('oppo');
    if (!pending) return 'external-handled';
    if (!markDomGuard('sgsChannelOppoCb', pending.state)) return 'external-handled';

    let delivered = false;
    const deliverOppoUser = (data) => {
      if (delivered || !data || typeof data !== 'object') return;
      const ssoid = String(data.userId || data.ssoid || data.ssoId || '').trim();
      if (!ssoid) return;
      delivered = true;
      const nickName = String(data.userName || data.accountName || data.nickName || '').trim();
      try {
        GM_setValue(CALLBACK_BRIDGE_KEY, JSON.stringify({
          channel: 'oppo',
          state: pending.state,
          ssoid,
          nickName,
          at: Date.now()
        }));
      } catch (_) {}
      clearPendingAuth(pending.state);
      renderPopupSuccessOverlay('OPPO 账号授权成功', '已获取欢太账号标识并传回三国杀 OL 登录页，本窗口即将自动关闭。');
      setTimeout(() => { try { window.close(); } catch (_) {} }, 550);
    };

    const installOppoHooks = (pageWin, onPayload) => {
      let done = false;
      const inspectOppoObject = (obj) => {
        if (done || !obj || typeof obj !== 'object') return;
        const candidates = [obj.data && typeof obj.data === 'object' ? obj.data : null, obj];
        for (const payload of candidates) {
          if (!payload || typeof payload !== 'object' || Array.isArray(payload)) continue;
          const explicitSso = String(payload.ssoid || payload.ssoId || '').trim();
          const userId = String(payload.userId || '').trim();
          const hasUserFields = (
            'userName' in payload ||
            'accountName' in payload ||
            'nickName' in payload ||
            'avatarUrl' in payload ||
            'country' in payload ||
            'mobile' in payload ||
            'email' in payload ||
            'bindMobile' in payload
          );
          if (explicitSso || (userId && hasUserFields)) {
            done = true;
            onPayload({
              userId: payload.userId || '',
              ssoid: payload.ssoid || payload.ssoId || '',
              userName: payload.userName || '',
              accountName: payload.accountName || '',
              nickName: payload.nickName || ''
            });
            return;
          }
        }
      };
      const inspectOppoJson = (text) => {
        if (done || !text || text.length > 200000) return;
        try { inspectOppoObject(JSON.parse(text)); } catch (_) {}
      };
      try {
        const origJsonParse = pageWin.JSON && pageWin.JSON.parse;
        if (typeof origJsonParse === 'function') {
          pageWin.JSON.parse = function () {
            const parsed = origJsonParse.apply(this, arguments);
            if (!done && parsed && typeof parsed === 'object') {
              try { inspectOppoObject(parsed); } catch (_) {}
            }
            return parsed;
          };
        }
      } catch (_) {}
      const OPPO_INFO_RE = /\/uc\/(?:web\/)?v1\/user-info\/query-(?:basic|detail)/i;
      try {
        const origFetch = pageWin.fetch;
        if (typeof origFetch === 'function') {
          pageWin.fetch = function (input) {
            const url = typeof input === 'string' ? input : (input && input.url) || '';
            const p = origFetch.apply(this, arguments);
            if (OPPO_INFO_RE.test(String(url))) {
              p.then(res => res.clone().text().then(inspectOppoJson).catch(() => {})).catch(() => {});
            }
            return p;
          };
        }
      } catch (_) {}
      try {
        const XHR = pageWin.XMLHttpRequest;
        if (XHR && XHR.prototype) {
          const origOpen = XHR.prototype.open;
          const origSend = XHR.prototype.send;
          XHR.prototype.open = function (method, url) {
            this.__sgsOppoUrl = String(url || '');
            return origOpen.apply(this, arguments);
          };
          XHR.prototype.send = function () {
            if (OPPO_INFO_RE.test(this.__sgsOppoUrl || '')) {
              this.addEventListener('load', () => {
                try { inspectOppoJson(this.responseText); } catch (_) {}
              });
            }
            return origSend.apply(this, arguments);
          };
        }
      } catch (_) {}
    };

    if (usePageBridge) {
      const token = makeBridgeToken();
      const targetWin = document.defaultView || window;
      const onMsg = (ev) => {
        if ((ev.origin && ev.origin !== location.origin) || ev.data?.type !== 'sgs-channel-oppo' || ev.data.token !== token) return;
        targetWin.removeEventListener('message', onMsg);
        deliverOppoUser(ev.data.payload);
      };
      targetWin.addEventListener('message', onMsg);
      injectPage(`(${installOppoHooks})(window, function(payload){ window.postMessage({ type: 'sgs-channel-oppo', token: ${JSON.stringify(token)}, payload: payload }, window.location.origin); });`);
    } else {
      installOppoHooks(directPageWin || window, deliverOppoUser);
    }
    return 'external-handled';
  }

  // ---------- 1C. vivo 小号归属检查。选择由官方页面完成，最近登录不能作为选择依据。 ----------
  function vivoText(value, limit = 48) {
    if (typeof value !== 'string' && typeof value !== 'number') return '';
    return String(value).replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, limit);
  }

  function vivoSubId(value) {
    if (typeof value !== 'string') return '';
    const id = value.trim();
    return id.length <= 1024 && !/[\s\u0000-\u001f\u007f]/.test(id) ? id : '';
  }

  function vivoProfileKey(id) {
    // 仅用于本地账号簿去重，不能用于授权或替代官方身份核验。
    return 'sub:' + md5('sgsol/vivo/sub/' + id);
  }

  function vivoRestricted(value) {
    return ![undefined, null, false, 0, '0', 'false'].includes(value);
  }

  function vivoNeedsNative({ data, extraData }) {
    return vivoRestricted(extraData?.minor) || vivoRestricted(extraData?.forceNative) ||
      (data?.accountRealName !== undefined && data.accountRealName !== true);
  }

  function vivoRoster(result) {
    const { data } = result;
    if (vivoNeedsNative(result)) {
      return { error: '请先在 vivo 官方客户端完成身份验证。' };
    }
    const profiles = new Map();
    const seen = new Set();
    const suffixes = new Set();
    const shared = new Set();
    if (!Array.isArray(data?.subAccounts) || !data.subAccounts.length) {
      return { error: '未找到 vivo 小号，请在官方页面确认。' };
    }
    for (const item of data.subAccounts) {
      const id = vivoSubId(item?.subOpenId);
      if (!id && item && vivoRestricted(item.frozenFlag)) continue;
      if (!id || seen.has(id)) return { error: 'vivo 小号标识缺失或重复，请重新登录。' };
      seen.add(id);
      if (vivoRestricted(item.frozenFlag)) continue;
      const suffix = id.length > 4 ? id.slice(-4) : '';
      if (suffixes.has(suffix)) shared.add(suffix);
      suffixes.add(suffix);
      profiles.set(id, {
        id: vivoProfileKey(id),
        nickName: vivoText(item.nickName) || vivoText(item.subRole),
        role: vivoText(item.subRole),
        level: vivoText(item.subLevel, 16),
        suffix
      });
    }
    // 尾号重复时改用本地编号，避免同名小号的确认信息完全一样。
    for (const profile of profiles.values()) {
      if (shared.has(profile.suffix)) profile.suffix = '';
    }
    return profiles.size ? { profiles } : { error: '当前没有可用的 vivo 小号，请检查账号冻结状态。' };
  }

  function vivoSelection(roster, selection) {
    if (roster?.error) return { error: roster.error };
    const profile = roster?.profiles?.get(vivoSubId(selection));
    if (!profile) return { error: '无法确认所选 vivo 小号，可能已冻结或已切换账号。请重新选择。' };
    return { profile, multiple: roster.profiles.size > 1 };
  }

  function vivoOpenToken(value) {
    if (typeof value !== 'string') return '';
    const token = value.trim();
    return /^[A-Za-z0-9+/=_.~-]{8,4096}$/.test(token) ? token : '';
  }

  function vivoUseBlocked(result) {
    return vivoNeedsNative(result || {}) ||
      Boolean(result?.noticeData?.content) ||
      result?.vipRecall === 1;
  }


  if (location.hostname === 'joint.vivo.com.cn' && location.pathname.startsWith('/game-subaccount-login')) {
    const pending = readPendingAuth('vivo');
    if (!pending) return 'external-handled';
    if (!markDomGuard('sgsChannelVivoCb', pending.state)) return 'external-handled';

    const vivoPkg = typeof pending.gamePackage === 'string' && /^[a-z0-9._-]+$/i.test(pending.gamePackage)
      ? pending.gamePackage : 'com.yoka.sgsol.vivo';
    try {
      document.cookie = 'vvc_pn=; path=/; max-age=0; secure; SameSite=None';
      document.cookie = `vvc_pn=${vivoPkg}; domain=.vivo.com.cn; path=/; secure; SameSite=None`;
    } catch (_) {}

    const decodeCookieVal = value => {
      try { return decodeURIComponent(String(value || '')); } catch (_) { return String(value || ''); }
    };
    const memoryCookies = Object.create(null);
    let cookieWriteAt = 0;
    let delivered = false;
    let capturedOpenToken = '';
    let roster = null;
    let blocked = false;
    let freshUnionUse = false;
    let freshAt = 0;
    const restorers = [];
    const timers = new Set();
    const schedule = (fn, ms) => {
      const id = setTimeout(() => {
        timers.delete(id);
        fn();
      }, ms);
      timers.add(id);
      return id;
    };
    const expire = () => {
      delivered = true;
      roster = null;
      capturedOpenToken = '';
      clearTimeout(limit);
      for (const id of timers) clearTimeout(id);
      timers.clear();
      while (restorers.length) {
        try { restorers.pop()(); } catch (_) {}
      }
    };
    const limit = setTimeout(expire, Math.max(0, Number(pending.at) + 300000 - Date.now()));
    window.addEventListener('pagehide', expire, { once: true });

    const readVivoCookie = (targetName) => {
      let found = '';
      for (const pair of String(document.cookie || '').split(';')) {
        const i = pair.indexOf('=');
        if (i < 1 || pair.slice(0, i).trim() !== targetName) continue;
        let v = pair.slice(i + 1).trim();
        try { v = decodeURIComponent(v); } catch (_) { return ''; }
        if (!v || (found && found !== v)) return '';
        found = v;
      }
      return found || String(memoryCookies[targetName] || '');
    };
    const initialSubOpenId = readVivoCookie('vvf_subopenid');
    const initialOpenToken = readVivoCookie('vvf_opentoken');

    const recordCookieWrite = (name, val) => {
      if (name === 'vvf_subopenid' || name === 'vvf_opentoken' || name === 'vvf_openid') {
        memoryCookies[name] = decodeCookieVal(val);
        cookieWriteAt = Date.now();
      }
    };

    const selectedVivoId = () => readVivoCookie('vvf_subopenid');
    const resolvedOpenToken = () => {
      if (capturedOpenToken) return capturedOpenToken;
      const cookieToken = vivoOpenToken(readVivoCookie('vvf_opentoken'));
      if (!cookieToken) return '';
      if (freshUnionUse || cookieToken !== initialOpenToken || (freshAt && cookieWriteAt >= freshAt - 1000)) {
        return cookieToken;
      }
      return '';
    };

    const deliverVivoLogin = (authoritative = false) => {
      if (delivered) return true;
      if (readPendingAuth('vivo')?.state !== pending.state) {
        expire();
        return true;
      }
      const subId = selectedVivoId();
      const token = resolvedOpenToken();
      if (!authoritative) {
        if (!blocked && (!subId || !token || !roster)) return false;
      }
      const selection = blocked ? { error: '请在 vivo 官方客户端完成身份验证。' }
        : vivoSelection(roster, subId);
      if (!selection.error && !token) selection.error = '本次授权未完成，请在 vivo 官方页面重新确认。';
      delivered = true;
      try {
        GM_setValue(CALLBACK_BRIDGE_KEY, JSON.stringify({
          channel: 'vivo',
          state: pending.state,
          ...selection,
          subOpenId: selection.error ? undefined : subId,
          openToken: selection.error ? undefined : token,
          at: Date.now()
        }));
      } catch (_) {
        renderPopupSuccessOverlay('未能返回 OL 登录页', '请关闭本窗口，检查脚本存储后重试。');
        return true;
      } finally {
        expire();
        clearPendingAuth(pending.state);
      }
      renderPopupSuccessOverlay(selection.error ? 'vivo 授权未完成' : '请返回 OL 登录页', selection.error || '请回到三国杀 OL 核对小号和登录结果。');
      setTimeout(() => { try { window.close(); } catch (_) {} }, 550);
      return true;
    };

    const inspectVivoParsed = (parsed) => {
      if (delivered || !parsed || typeof parsed !== 'object' || Number(parsed.code) !== 0) return;
      if (vivoNeedsNative(parsed)) blocked = true;
      if (typeof parsed.data === 'string') {
        if (vivoUseBlocked(parsed)) blocked = true;
        const tok = vivoOpenToken(parsed.data);
        if (tok) capturedOpenToken = tok;
      } else if (parsed.data && typeof parsed.data === 'object') {
        if ('subAccounts' in parsed.data) {
          capturedOpenToken = '';
          roster = null;
          roster = vivoRoster(parsed);
        }
      }
    };

    const markFreshUnionUse = (parsed, status) => {
      if (delivered || !(status >= 200 && status < 300)) return;
      if (parsed && Number(parsed.code) !== 0) return;
      if (parsed) inspectVivoParsed(parsed);
      freshUnionUse = true;
      freshAt = Date.now();
      for (const delay of [150, 500, 1200, 2500]) {
        schedule(() => {
          if (!delivered && (blocked || (resolvedOpenToken() && selectedVivoId() && (selectedVivoId() !== initialSubOpenId || resolvedOpenToken() !== initialOpenToken || freshUnionUse)))) {
            deliverVivoLogin(false);
          }
        }, delay);
      }
    };

    const handleVivoPageEvent = (ev) => {
      if (delivered || !ev || typeof ev !== 'object') return;
      if (ev.kind === 'cookie') {
        recordCookieWrite(ev.name, ev.value);
      } else if (ev.kind === 'parsed') {
        inspectVivoParsed(ev.parsed);
      } else if (ev.kind === 'unionUse') {
        markFreshUnionUse(ev.parsed, ev.status);
      } else if (ev.kind === 'client') {
        if (ev.action === 'login') deliverVivoLogin(true);
        else if (ev.action === 'antiAddiction') blocked = true;
        else if (ev.action === 'logout') { blocked = true; roster = null; capturedOpenToken = ''; }
      }
    };

    const installVivoHooks = (pageWin, emit) => {
      const cleanup = [];
      let stopped = false;
      const stop = () => {
        if (stopped) return;
        stopped = true;
        while (cleanup.length) {
          try { cleanup.pop()(); } catch (_) {}
        }
      };
      try {
        const doc = pageWin.document;
        let descriptor = Object.getOwnPropertyDescriptor(doc, 'cookie');
        for (let proto = Object.getPrototypeOf(doc); !descriptor && proto; proto = Object.getPrototypeOf(proto)) {
          descriptor = Object.getOwnPropertyDescriptor(proto, 'cookie');
        }
        if (descriptor && descriptor.get && descriptor.set) {
          Object.defineProperty(doc, 'cookie', {
            configurable: true,
            enumerable: !!descriptor.enumerable,
            get() { return descriptor.get.call(this); },
            set(raw) {
              try {
                const first = String(raw || '').split(';')[0];
                const idx = first.indexOf('=');
                if (idx > 0) {
                  const name = first.slice(0, idx).trim();
                  if (name === 'vvf_subopenid' || name === 'vvf_opentoken' || name === 'vvf_openid') {
                    emit({ kind: 'cookie', name, value: first.slice(idx + 1).trim() });
                  }
                }
              } catch (_) {}
              return descriptor.set.call(this, raw);
            }
          });
          cleanup.push(() => { Object.defineProperty(doc, 'cookie', descriptor); });
        }
      } catch (_) {}

      const isVivoUnionUse = (raw) => {
        try {
          const u = new URL(String(raw), pageWin.location.href);
          return u.protocol === 'https:' && u.hostname === 'joint.vivo.com.cn' && u.pathname === '/h5/union/use';
        } catch (_) { return false; }
      };

      const parseUnionRaw = (raw) => {
        let parsed = null;
        if (raw && typeof raw === 'object') parsed = raw;
        else if (typeof raw === 'string' && raw.trim()) {
          try { parsed = JSON.parse(raw); } catch (_) {}
          if (!parsed) {
            try {
              const dec = pageWin.MaodunCipher && pageWin.MaodunCipher.decrypt && pageWin.MaodunCipher.decrypt(raw);
              if (dec && dec.code === 0 && typeof dec.data === 'string') parsed = JSON.parse(dec.data);
            } catch (_) {}
          }
        }
        return parsed;
      };

      try {
        const origJsonParse = pageWin.JSON && pageWin.JSON.parse;
        if (typeof origJsonParse === 'function') {
          const guardedParse = function () {
            const parsed = origJsonParse.apply(this, arguments);
            if (!stopped && parsed && typeof parsed === 'object' && Number(parsed.code) === 0) {
              if (typeof parsed.data === 'string' || (parsed.data && typeof parsed.data === 'object' && 'subAccounts' in parsed.data)) {
                try { emit({ kind: 'parsed', parsed }); } catch (_) {}
              }
            }
            return parsed;
          };
          pageWin.JSON.parse = guardedParse;
          cleanup.push(() => { if (pageWin.JSON.parse === guardedParse) pageWin.JSON.parse = origJsonParse; });
        }
      } catch (_) {}

      try {
        const XHR = pageWin.XMLHttpRequest;
        if (XHR && XHR.prototype) {
          const origOpen = XHR.prototype.open;
          const origSend = XHR.prototype.send;
          XHR.prototype.open = function (method, url) {
            try {
              this.__sgsVivoUnionUse = String(method || '').toLowerCase() === 'post' && isVivoUnionUse(url);
              this.__sgsVivoUnionURL = String(url || '');
            } catch (_) {}
            return origOpen.apply(this, arguments);
          };
          XHR.prototype.send = function () {
            if (this.__sgsVivoUnionUse) {
              this.addEventListener('load', () => {
                try {
                  const finalURL = this.responseURL || this.__sgsVivoUnionURL;
                  if (!isVivoUnionUse(finalURL)) return;
                  const raw = this.responseType === 'json' ? this.response : this.responseText;
                  emit({ kind: 'unionUse', parsed: parseUnionRaw(raw), status: this.status });
                } catch (_) {}
              }, { once: true });
            }
            return origSend.apply(this, arguments);
          };
          cleanup.push(() => { XHR.prototype.open = origOpen; XHR.prototype.send = origSend; });
        }
        if (typeof pageWin.fetch === 'function') {
          const origFetch = pageWin.fetch;
          pageWin.fetch = function (input, init) {
            const url = typeof input === 'string' ? input : (input && input.url);
            const method = String((init && init.method) || (input && typeof input === 'object' ? input.method : '') || 'GET').toLowerCase();
            const req = origFetch.apply(this, arguments);
            if (method === 'post' && isVivoUnionUse(url)) {
              req.then(res => {
                if (!res.ok || typeof res.clone !== 'function') return;
                res.clone().text().then(raw => emit({ kind: 'unionUse', parsed: parseUnionRaw(raw), status: res.status })).catch(() => {});
              }).catch(() => {});
            }
            return req;
          };
          cleanup.push(() => { pageWin.fetch = origFetch; });
        }
      } catch (_) {}

      const vivoClient = {
        onVivoAccountLogin() { emit({ kind: 'client', action: 'login' }); return true; },
        doAntiAddiction() { emit({ kind: 'client', action: 'antiAddiction' }); },
        onVivoAccountLogout() { emit({ kind: 'client', action: 'logout' }); },
        addAccountSecretParam() {},
        clearHistory() {},
        getAscribeParams() { return '{}'; }
      };
      try {
        Object.defineProperty(pageWin, 'AppWebClient', { configurable: true, get: () => vivoClient, set: () => {} });
      } catch (_) {
        try { pageWin.AppWebClient = vivoClient; } catch (__) {}
      }
      return stop;
    };

    if (usePageBridge) {
      const token = makeBridgeToken();
      const targetWin = document.defaultView || window;
      const onMsg = (ev) => {
        if ((ev.origin && ev.origin !== location.origin) || ev.data?.type !== 'sgs-channel-vivo' || ev.data.token !== token) return;
        handleVivoPageEvent(ev.data.payload);
      };
      targetWin.addEventListener('message', onMsg);
      restorers.push(() => {
        targetWin.removeEventListener('message', onMsg);
        try { targetWin.postMessage({ type: 'sgs-channel-vivo-stop', token }, location.origin); } catch (_) {}
      });
      injectPage(`(function(){
        var token = ${JSON.stringify(token)};
        var stop = (${installVivoHooks})(window, function(payload){
          window.postMessage({ type: 'sgs-channel-vivo', token: token, payload: payload }, window.location.origin);
        });
        window.addEventListener('message', function onStop(ev){
          if ((ev.origin && ev.origin !== window.location.origin) || !ev.data || ev.data.type !== 'sgs-channel-vivo-stop' || ev.data.token !== token) return;
          window.removeEventListener('message', onStop);
          stop();
        });
      })();`);
    } else {
      const stop = installVivoHooks(directPageWin || window, handleVivoPageEvent);
      restorers.push(stop);
    }
    return 'external-handled';
  }

  // ---------- 1D. 华为官方 OAuth 回调拦截（com.huawei.apps.100061571:/oauth2redirect） ----------
  if (/^oauth-login\d*\.cloud\.huawei\.com$/i.test(location.hostname)) {
    const pending = readPendingAuth('huawei');
    if (!pending) return 'external-handled';
    if (!markDomGuard('sgsChannelHuaweiCb', pending.state)) return 'external-handled';

    let delivered = false;
    const deliverHuaweiCode = (code, err = '') => {
      if (delivered || (!code && !err)) return;
      delivered = true;
      try {
        GM_setValue(CALLBACK_BRIDGE_KEY, JSON.stringify({
          channel: 'huawei',
          state: pending.state,
          code: String(code || '').trim(),
          error: String(err || '').trim(),
          at: Date.now()
        }));
      } catch (_) {}
      clearPendingAuth(pending.state);
      if (code) {
        renderPopupSuccessOverlay('华为账号授权成功', '已捕获华为一次性授权码并传回三国杀 OL 登录页，本窗口即将自动关闭。');
        setTimeout(() => { try { window.close(); } catch (_) {} }, 550);
      } else {
        renderPopupSuccessOverlay('华为账号授权未完成', `原因：${err || '未返回授权码'}`);
      }
    };

    try {
      const curSp = new URLSearchParams(location.search);
      const curCode = curSp.get('code') || '';
      const curErr = curSp.get('error_description') || curSp.get('error') || '';
      if (curCode || curErr) {
        deliverHuaweiCode(curCode, curErr);
        return 'external-handled';
      }
    } catch (_) {}

    const installHuaweiHooks = (pageWin, onResult) => {
      let done = false;
      const HUAWEI_REDIRECT_RE = /(?:com\.huawei\.apps\.\d+:(?:\\\/|\\u002f|\/)oauth2redirect|hms:(?:\\\/|\\u002f|\/){2}redirect_url)\?[^\s"'<>]+/gi;
      const inspectHuaweiUrl = (rawUrl) => {
        if (done || !rawUrl) return false;
        const normalized = String(rawUrl)
          .replace(/\\\//g, '/')
          .replace(/\\u002f/gi, '/')
          .replace(/\\u0026/gi, '&')
          .replace(/&amp;/gi, '&');
        if (!/^(?:com\.huawei\.apps\.\d+:\/oauth2redirect|hms:\/\/redirect_url)\?/i.test(normalized)) return false;
        const qIdx = normalized.indexOf('?');
        const sp = new URLSearchParams(normalized.slice(qIdx + 1).split('#')[0]);
        const code = sp.get('code') || '';
        const err = sp.get('error_description') || sp.get('error') || '';
        if (code || err) {
          done = true;
          onResult({ code, err });
          return true;
        }
        return false;
      };
      const inspectHuaweiText = (text) => {
        if (done || !text || text.length > 300000) return;
        const s = String(text);
        if (s.includes('oauth2redirect') || s.includes('redirect_url')) {
          const matches = s.match(HUAWEI_REDIRECT_RE);
          if (matches) {
            for (const m of matches) {
              if (inspectHuaweiUrl(m)) return;
            }
          }
        }
      };
      try {
        const origJsonParse = pageWin.JSON && pageWin.JSON.parse;
        if (typeof origJsonParse === 'function') {
          pageWin.JSON.parse = function () {
            const parsed = origJsonParse.apply(this, arguments);
            if (!done && parsed && typeof parsed === 'object') {
              try {
                if (typeof parsed.code === 'string') inspectHuaweiUrl(parsed.code);
                if (!done && typeof parsed.errorRedirect === 'string') inspectHuaweiUrl(parsed.errorRedirect);
              } catch (_) {}
            }
            return parsed;
          };
        }
      } catch (_) {}
      try {
        const origFetch = pageWin.fetch;
        if (typeof origFetch === 'function') {
          pageWin.fetch = function () {
            const p = origFetch.apply(this, arguments);
            p.then(res => {
              if (res && res.url) inspectHuaweiUrl(res.url);
              return res.clone().text().then(inspectHuaweiText).catch(() => {});
            }).catch(() => {});
            return p;
          };
        }
      } catch (_) {}
      try {
        const XHR = pageWin.XMLHttpRequest;
        if (XHR && XHR.prototype) {
          const origSend = XHR.prototype.send;
          XHR.prototype.send = function () {
            this.addEventListener('load', () => {
              try {
                if (this.responseURL) inspectHuaweiUrl(this.responseURL);
                inspectHuaweiText(this.responseText);
              } catch (_) {}
            });
            return origSend.apply(this, arguments);
          };
        }
      } catch (_) {}
      try {
        const origAssign = pageWin.location.assign;
        if (typeof origAssign === 'function') {
          pageWin.location.assign = function (u) {
            if (inspectHuaweiUrl(u)) return;
            return origAssign.apply(this, arguments);
          };
        }
      } catch (_) {}
      try {
        const origReplace = pageWin.location.replace;
        if (typeof origReplace === 'function') {
          pageWin.location.replace = function (u) {
            if (inspectHuaweiUrl(u)) return;
            return origReplace.apply(this, arguments);
          };
        }
      } catch (_) {}
    };

    if (usePageBridge) {
      const token = makeBridgeToken();
      const targetWin = document.defaultView || window;
      const onMsg = (ev) => {
        if ((ev.origin && ev.origin !== location.origin) || ev.data?.type !== 'sgs-channel-huawei' || ev.data.token !== token) return;
        targetWin.removeEventListener('message', onMsg);
        deliverHuaweiCode(ev.data.payload?.code || '', ev.data.payload?.err || '');
      };
      targetWin.addEventListener('message', onMsg);
      injectPage(`(${installHuaweiHooks})(window, function(payload){ window.postMessage({ type: 'sgs-channel-huawei', token: ${JSON.stringify(token)}, payload: payload }, window.location.origin); });`);
    } else {
      installHuaweiHooks(directPageWin || window, ({ code, err }) => deliverHuaweiCode(code, err));
    }
    return 'external-handled';
  }

  // 其他外部渠道域名路径直接结束，不启动工具箱游戏核心
  if (external) return 'external-handled';

  const isGamePage = location.hostname === 'web.sanguosha.com' && location.pathname.startsWith('/220/');
  const isLoginPage = location.hostname === 'web.sanguosha.com' && location.pathname.startsWith('/login/');
  if (!isGamePage && !isLoginPage) return 'ignored';

  const gameSearchParams = isGamePage ? new URLSearchParams(location.search) : null;
  const gameChannelMatch = isGamePage ? String(gameSearchParams.get('account') || '').match(/^(xiaomi|oppo|vivo|huawei|m?honor)_/i) : null;
  if (isGamePage && !gameChannelMatch) return 'ignored';

  function installGamePayGuard(chLabel) {
    if (!markDomGuard('sgsChannelPayGuard')) return;
    const stopEvent = 'sgs-channel-stop-' + makeBridgeToken();
    scope?.add(() => {
      delete document.documentElement.dataset.sgsChannelPayGuard;
      window.dispatchEvent(new Event(stopEvent));
    });
    const installPayGuard = (pageWin, label, stopEvent) => {
      if (pageWin.__SGS_OL_CHANNEL_PAY_GUARD__) return;
      pageWin.__SGS_OL_CHANNEL_PAY_GUARD__ = true;
      const restores = [];
      let stopped = false;
      const replace = (owner, name, wrapper) => {
        const previous = Object.getOwnPropertyDescriptor(owner, name);
        owner[name] = wrapper;
        restores.push(() => {
          if (owner[name] !== wrapper) return;
          if (previous) Object.defineProperty(owner, name, previous);
          else delete owner[name];
        });
      };
      pageWin.addEventListener(stopEvent, () => {
        stopped = true;
        delete pageWin.__SGS_OL_CHANNEL_PAY_GUARD__;
        pageWin.document?.getElementById('sgs-ol-xiaomi-pay-guard-toast')?.remove();
        for (const restore of restores) try { restore(); } catch {}
      }, { once: true });
      const PAY_WARN_MSG = `风险提示：当前为 ${label} 渠道服网页登录，网页端充值可能无法到账或充错通道，建议前往 ${label} 官方客户端充值。`;
      const PAY_URL_RE = /(?:^|\/\/)(?:[a-z0-9-]+\.)?(?:pay|paycenter|paytest|ol-sdk-pay)\.sanguosha\.com\b|\/qr_pay\/|\/pay\/onesdk\/|\/anysdk-pay\b|\/order\/create\b/i;

      let lastToastAt = 0;
      const showPayWarning = () => {
        if (stopped) return;
        const now = Date.now();
        if (now - lastToastAt < 3000) return;
        lastToastAt = now;
        console.warn('[OL-Channel-Guard]', PAY_WARN_MSG);
        const mountToast = () => {
          const doc = pageWin.document;
          if (stopped || !doc || !doc.body) return;
          let box = doc.getElementById('sgs-ol-xiaomi-pay-guard-toast');
          if (!box) {
            box = doc.createElement('div');
            box.id = 'sgs-ol-xiaomi-pay-guard-toast';
            box.style.cssText = 'position:fixed;top:24px;left:50%;transform:translateX(-50%);z-index:2147483647;max-width:460px;display:flex;align-items:center;gap:10px;padding:11px 16px;border-radius:8px;background:rgba(24,18,14,0.96);color:#f5deb0;border:1px solid rgba(212,175,95,0.65);box-shadow:0 8px 28px rgba(0,0,0,0.6);font:13px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",sans-serif;';
            const text = doc.createElement('span');
            text.textContent = PAY_WARN_MSG;
            const close = doc.createElement('button');
            close.type = 'button';
            close.textContent = '知道了';
            close.style.cssText = 'flex:0 0 auto;background:rgba(212,175,95,0.2);color:#f6dc9b;border:1px solid rgba(212,175,95,0.45);border-radius:5px;padding:3px 9px;font-size:12px;cursor:pointer;';
            close.addEventListener('click', () => { box.style.display = 'none'; });
            box.append(text, close);
            doc.body.appendChild(box);
          }
          box.style.display = 'flex';
          clearTimeout(box.__hideTimer);
          box.__hideTimer = setTimeout(() => { box.style.display = 'none'; }, 7000);
        };
        if (pageWin.document && pageWin.document.body) mountToast();
        else pageWin.document && pageWin.document.addEventListener('DOMContentLoaded', mountToast, { once: true });
      };

      try {
        const origOpen = pageWin.open;
        if (typeof origOpen === 'function') {
          replace(pageWin, 'open', function (url) {
            if (PAY_URL_RE.test(String(url || ''))) showPayWarning();
            return origOpen.apply(this, arguments);
          });
        }
      } catch (_) {}

      try {
        const previous = Object.getOwnPropertyDescriptor(pageWin, 'callIFrame');
        let origCallIFrame = pageWin.callIFrame, changed = false;
        Object.defineProperty(pageWin, 'callIFrame', {
          configurable: true,
          get() {
            return function (w, h, url, closeBtn, type) {
              if (String(type || '').toLowerCase() === 'pay' || PAY_URL_RE.test(String(url || ''))) {
                showPayWarning();
              }
              if (typeof origCallIFrame === 'function') return origCallIFrame.apply(this, arguments);
            };
          },
          set(fn) { origCallIFrame = fn; changed = true; }
        });
        const getter = Object.getOwnPropertyDescriptor(pageWin, 'callIFrame').get;
        restores.push(() => {
          if (Object.getOwnPropertyDescriptor(pageWin, 'callIFrame')?.get !== getter) return;
          if (previous) Object.defineProperty(pageWin, 'callIFrame', previous);
          else delete pageWin.callIFrame;
          if (changed) pageWin.callIFrame = origCallIFrame;
        });
      } catch (_) {}

      try {
        const XHR = pageWin.XMLHttpRequest;
        if (XHR && XHR.prototype) {
          const origXhrOpen = XHR.prototype.open;
          replace(XHR.prototype, 'open', function (method, url) {
            if (PAY_URL_RE.test(String(url || ''))) showPayWarning();
            return origXhrOpen.apply(this, arguments);
          });
        }
      } catch (_) {}

      try {
        const origFetch = pageWin.fetch;
        if (typeof origFetch === 'function') {
          replace(pageWin, 'fetch', function (input) {
            const url = typeof input === 'string' ? input : (input && input.url) || '';
            if (PAY_URL_RE.test(String(url))) showPayWarning();
            return origFetch.apply(this, arguments);
          });
        }
      } catch (_) {}

      console.log(`[OL-Channel-Guard] 已启用 ${label} 渠道服网页登录充值风险提醒（仅提醒不阻断）`);
    };

    if (usePageBridge) {
      injectPage(`(${installPayGuard})(window, ${JSON.stringify(chLabel)}, ${JSON.stringify(stopEvent)});`);
    } else {
      installPayGuard(directPageWin || window, chLabel, stopEvent);
    }
  }

  // ---------- 3. 登录页配置、渠道参数与多账号存储 ----------
  const DEFAULTS = Object.freeze({
    xiaomiOAuthApp: '2882303761517516898',
    xiaomiGameApp: '2882303761517404965',
    xiaomiCallback: 'http://game.xiaomi.com/oauthcallback/mioauth',
    vivoGamePackage: 'com.yoka.sgsol.vivo',
    huaweiClientId: '100061571',
    huaweiClientSecret: '24299163BA8AD2FE43DE87177C157723AC56A28E4F0DFDB0685E82194F4AC100',
    huaweiRedirectUri: 'com.huawei.apps.100061571:/oauth2redirect',
    honorAppId: '104412781',
    honorPackageName: 'com.yoka.sgsol.honor',
    honorAppVersion: '4.0.4',
    honorAppVersionCode: '210',
    honorSdkVersion: '2.0.14.301',
    honorSdkVersionCode: 20014301,
    autoRedirect: true
  });

  const OL_CHANNELS = Object.freeze({
    xiaomi: {
      id: 'xiaomi',
      name: '小米',
      loginUrl: 'https://ol-sdk-login.sanguosha.com/xiaomi/app/login',
      appKey: '394b498b8c505db45eeb9a93d31bd7cc',
      secret: 'fb311b7e633d766e0e93256bf0e2e667',
      community: 'xiaomi'
    },
    oppo: {
      id: 'oppo',
      name: 'OPPO',
      loginUrl: 'https://ol-sdk-login.sanguosha.com/oppo/app/login',
      appKey: '6b801aa128136728184544b5fa8358aa',
      secret: '6327ebbdedc7e0cfe2ee1becc881081e',
      community: 'oppo'
    },
    vivo: {
      id: 'vivo',
      name: 'vivo',
      loginUrl: 'https://ol-sdk-login.sanguosha.com/vivo/app/login',
      appKey: '7721b94188a5ca2ed80e20f35a33dad3',
      secret: '91a31ecbefb0b8ef3c00aa9eff6f9872',
      community: 'vivo'
    },
    huawei: {
      id: 'huawei',
      name: '华为',
      loginUrl: 'https://ol-sdk-login.sanguosha.com/huawei/app/login',
      appKey: 'e5b104f210b4ca272a81de31dce26cd2',
      secret: '0b21f9454d5ff6af025766f09a7efa1e',
      community: 'huawei'
    },
    honor: {
      id: 'honor',
      name: '荣耀',
      loginUrl: 'https://ol-sdk-login.sanguosha.com/honor/app/login',
      appKey: 'kgte4naycohvot02qrlm0ew4xo1bcj0d',
      secret: '46ge53rqetb6qv7cirgwg3ct38e5njlh',
      community: 'mhonor'
    }
  });

  function loadConfig() {
    try {
      const saved = JSON.parse(GM_getValue(CONFIG_KEY, '{}') || '{}');
      return {
        ...DEFAULTS,
        autoRedirect: typeof saved.autoRedirect === 'boolean' ? saved.autoRedirect : DEFAULTS.autoRedirect
      };
    } catch (_) {
      return { ...DEFAULTS };
    }
  }

  function saveConfig(cfg) {
    try {
      GM_setValue(CONFIG_KEY, JSON.stringify({ autoRedirect: !!cfg.autoRedirect }));
    } catch (_) {}
  }

  function maskId(id) {
    const s = String(id || '');
    if (s.length <= 8) return s;
    return `${s.slice(0, 4)}***${s.slice(-3)}`;
  }

  function normalizeVivoProfile(raw, label, savedAt, lastUsedAt) {
    // 旧版 id 可能来自父账号或临时票据，不能用它推断小号。未绑定的备注单独保留。
    const sub = vivoSubId(raw.subOpenId);
    const key = typeof raw.id === 'string' ? raw.id : '';
    const known = raw.profileVersion === 1 && /^(sub|legacy):[0-9a-f]{32}$/.test(key);
    if (!known && !sub && !key && !raw.gameAccount && !label) return null;
    const id = known ? key : sub ? vivoProfileKey(sub)
      : 'legacy:' + md5(JSON.stringify(['vivo', key, raw.gameAccount, raw.savedAt]));
    const gameKey = known && /^[0-9a-f]{32}$/.test(raw.gameKey) ? raw.gameKey
      : raw.gameAccount ? md5('sgsol/vivo/game/' + String(raw.gameAccount).trim()) : '';
    return {
      channel: 'vivo', profileVersion: 1, id, gameKey, label, savedAt, lastUsedAt,
      nickName: vivoText(raw.nickName), role: vivoText(raw.role), level: vivoText(raw.level, 16),
      suffix: known ? vivoText(raw.suffix, 4) : sub.length > 4 ? sub.slice(-4) : ''
    };
  }

  function normalizeAccount(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const channel = raw.channel || 'xiaomi';
    const savedAt = Number(raw.savedAt) || Number(raw.at) || Date.now();
    const lastUsedAt = Number(raw.lastUsedAt) || Number(raw.at) || savedAt;
    const label = raw.label ? String(raw.label).trim().slice(0, 24) : '';

    if (channel === 'xiaomi') {
      if (!raw.uuid || !raw.st) return null;
      return {
        channel: 'xiaomi',
        id: String(raw.uuid),
        uuid: String(raw.uuid),
        st: String(raw.st),
        appAccountId: raw.appAccountId ? String(raw.appAccountId) : '',
        label,
        savedAt,
        lastUsedAt
      };
    }
    if (channel === 'oppo') {
      const ssoid = String(raw.ssoid || raw.id || '').trim();
      if (!ssoid) return null;
      return {
        channel: 'oppo',
        id: ssoid,
        ssoid,
        nickName: raw.nickName ? String(raw.nickName).trim() : '',
        label,
        savedAt,
        lastUsedAt
      };
    }
    if (channel === 'vivo') {
      return normalizeVivoProfile(raw, label, savedAt, lastUsedAt);
    }
    if (channel === 'huawei') {
      const userId = String(raw.userId || raw.id || raw.openId || '').trim();
      if (!userId) return null;
      return {
        channel: 'huawei',
        id: userId,
        userId,
        openId: raw.openId ? String(raw.openId).trim() : '',
        unionId: raw.unionId ? String(raw.unionId).trim() : '',
        accessToken: raw.accessToken ? String(raw.accessToken).trim() : '',
        refreshToken: raw.refreshToken ? String(raw.refreshToken).trim() : '',
        nickName: raw.nickName ? String(raw.nickName).trim() : '',
        label,
        savedAt,
        lastUsedAt
      };
    }
    if (channel === 'honor') {
      const userId = String(raw.userId || raw.id || raw.openId || '').trim();
      if (!userId) return null;
      return {
        channel: 'honor',
        id: userId,
        userId,
        session: raw.session ? String(raw.session).trim() : '',
        openId: raw.openId ? String(raw.openId).trim() : '',
        nickName: raw.nickName ? String(raw.nickName).trim() : '',
        label,
        savedAt,
        lastUsedAt
      };
    }
    return null;
  }

  function accountKey(acc) {
    return `${acc.channel}:${acc.id}`;
  }

  function sortAccounts(list) {
    return list.sort((a, b) => (b.lastUsedAt - a.lastUsedAt) || (b.savedAt - a.savedAt));
  }

  function saveAccounts(list) {
    try {
      // 写入时只给副本排序，避免调用方手里的账号下标指向另一条记录。
      GM_setValue(ACCOUNTS_KEY, JSON.stringify(sortAccounts([...list])));
    } catch (_) {}
  }

  function loadAccounts(channelFilter = '') {
    let list = [];
    try {
      const parsed = JSON.parse(GM_getValue(ACCOUNTS_KEY, '[]') || '[]');
      if (Array.isArray(parsed)) {
        const seen = new Set();
        for (const item of parsed) {
          const acc = normalizeAccount(item);
          if (acc && !seen.has(accountKey(acc))) {
            seen.add(accountKey(acc));
            list.push(acc);
          }
        }
      }
    } catch (_) {}

    // 兼容迁移旧版小米单账号缓存
    try {
      const legacyRaw = GM_getValue(LEGACY_OAUTH_CACHE_KEY, '');
      if (legacyRaw) {
        const legacy = normalizeAccount({ channel: 'xiaomi', ...JSON.parse(legacyRaw) });
        if (legacy && !list.some(a => accountKey(a) === accountKey(legacy))) {
          list.push(legacy);
          saveAccounts(list);
        }
        try { GM_deleteValue(LEGACY_OAUTH_CACHE_KEY); } catch (_) {
          try { GM_setValue(LEGACY_OAUTH_CACHE_KEY, ''); } catch (__) {}
        }
      }
    } catch (_) {}

    list = sortAccounts(list);
    return channelFilter ? list.filter(a => a.channel === channelFilter) : list;
  }

  function upsertAccount(patch) {
    if (!patch || !patch.channel) return null;
    const list = loadAccounts();
    const now = Date.now();
    const candidate = normalizeAccount({ ...patch, savedAt: now, lastUsedAt: now });
    if (!candidate) return null;
    const key = accountKey(candidate);
    const idx = list.findIndex(a => accountKey(a) === key);
    if (idx >= 0) {
      const prev = list[idx];
      list[idx] = candidate.channel === 'vivo' ? {
        ...candidate,
        nickName: candidate.nickName || prev.nickName,
        label: prev.label,
        savedAt: prev.savedAt
      } : {
        ...prev,
        ...candidate,
        label: patch.label !== undefined ? String(patch.label).trim().slice(0, 24) : prev.label,
        appAccountId: candidate.appAccountId || prev.appAccountId || '',
        nickName: candidate.nickName || prev.nickName || '',
        openId: candidate.openId || prev.openId || '',
        session: candidate.session || prev.session || '',
        unionId: candidate.unionId || prev.unionId || '',
        accessToken: candidate.accessToken || prev.accessToken || '',
        refreshToken: candidate.refreshToken || prev.refreshToken || '',
        savedAt: prev.savedAt,
        lastUsedAt: now
      };
      saveAccounts(list);
      return list[idx];
    }
    list.unshift(candidate);
    saveAccounts(list);
    return candidate;
  }

  function removeAccount(channel, id) {
    const key = `${channel}:${id}`;
    const list = loadAccounts();
    const next = list.filter(a => accountKey(a) !== key);
    if (next.length === list.length) return false;
    saveAccounts(next);
    return true;
  }

  function renameAccount(channel, id, label) {
    const key = `${channel}:${id}`;
    const list = loadAccounts();
    const item = list.find(a => accountKey(a) === key);
    if (!item) return false;
    item.label = String(label || '').trim().slice(0, 24);
    saveAccounts(list);
    return true;
  }

  function formatAccountDisplay(acc, siblings = []) {
    if (acc.channel === 'xiaomi') {
      const uidText = acc.appAccountId ? `xiaomi_${acc.appAccountId}` : `UUID ${maskId(acc.uuid)}`;
      if (acc.label) return { title: acc.label, sub: uidText };
      if (acc.appAccountId) return { title: `小米服 ${acc.appAccountId}`, sub: `xiaomi_${acc.appAccountId}` };
      return { title: `小米账号 ${maskId(acc.uuid)}`, sub: '待同步角色标识' };
    }
    if (acc.channel === 'oppo') {
      const uidText = `oppo_${acc.ssoid}`;
      if (acc.label) return { title: acc.label, sub: uidText };
      if (acc.nickName) return { title: acc.nickName, sub: uidText };
      return { title: `OPPO服 ${maskId(acc.ssoid)}`, sub: uidText };
    }
    if (acc.channel === 'vivo') {
      if (acc.id.startsWith('legacy:')) {
        return { title: acc.label || '旧版记录', sub: '缺少小号标识，请重新添加' };
      }
      const title = acc.label || acc.nickName || acc.role || 'vivo 小号';
      const detail = acc.role && acc.role !== title ? acc.role : acc.nickName !== title ? acc.nickName : '';
      const sameSuffix = siblings.some(item => item.id !== acc.id && item.suffix === acc.suffix);
      const suffix = acc.suffix && !sameSuffix ? '••••' + acc.suffix : '编号 ' + acc.id.slice(-6);
      const level = /^\d+$/.test(acc.level) ? acc.level + ' 级' : acc.level;
      return { title, sub: [suffix, detail, level].filter(Boolean).join(' · ') };
    }
    if (acc.channel === 'huawei') {
      const uidText = `huawei_${acc.userId}`;
      if (acc.label) return { title: acc.label, sub: uidText };
      if (acc.nickName) return { title: acc.nickName, sub: uidText };
      return { title: `华为服 ${maskId(acc.userId)}`, sub: uidText };
    }
    if (acc.channel === 'honor') {
      const uidText = `honor_${acc.userId}`;
      if (acc.label) return { title: acc.label, sub: uidText };
      if (acc.nickName) return { title: acc.nickName, sub: uidText };
      return { title: `荣耀服 ${maskId(acc.userId)}`, sub: uidText };
    }
    return { title: acc.id, sub: acc.channel };
  }

  // ---------- 基础工具 ----------
  function md5(input) {
    const bytes = new TextEncoder().encode(input);
    const n = bytes.length;
    const len = ((n + 8) >>> 6) + 1;
    const words = new Uint32Array(len << 4);
    for (let i = 0; i < n; i++) words[i >>> 2] |= bytes[i] << ((i & 3) << 3);
    words[n >>> 2] |= 0x80 << ((n & 3) << 3);
    const bits = n * 8;
    words[(len << 4) - 2] = bits >>> 0;
    words[(len << 4) - 1] = Math.floor(bits / 0x100000000);

    const s = [
      7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
      5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
      4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
      6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21
    ];
    const k = new Uint32Array(64);
    for (let i = 0; i < 64; i++) k[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;

    let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    const rotl = (x, c) => (x << c) | (x >>> (32 - c));

    for (let i = 0; i < words.length; i += 16) {
      let a = a0, b = b0, c = c0, d = d0;
      for (let j = 0; j < 64; j++) {
        let f, g;
        if (j < 16) { f = (b & c) | (~b & d); g = j; }
        else if (j < 32) { f = (d & b) | (~d & c); g = (5 * j + 1) & 15; }
        else if (j < 48) { f = b ^ c ^ d; g = (3 * j + 5) & 15; }
        else { f = c ^ (b | ~d); g = (7 * j) & 15; }
        const tmp = d;
        d = c;
        c = b;
        b = (b + rotl((a + f + k[j] + words[i + g]) >>> 0, s[j])) >>> 0;
        a = tmp;
      }
      a0 = (a0 + a) >>> 0;
      b0 = (b0 + b) >>> 0;
      c0 = (c0 + c) >>> 0;
      d0 = (d0 + d) >>> 0;
    }
    const hex = v => {
      let out = '';
      for (let i = 0; i < 4; i++) out += ((v >>> (i * 8)) & 255).toString(16).padStart(2, '0');
      return out;
    };
    return hex(a0) + hex(b0) + hex(c0) + hex(d0);
  }

  function b64encode(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
  }

  function b64decode(str) {
    const bin = atob(str);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function randomHex(bytes = 16) {
    return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), b => b.toString(16).padStart(2, '0')).join('');
  }

  function redact(value) {
    return String(value ?? '')
      .replace(/("(?:st|session|token|openToken|access_token|refresh_token|id_token|client_secret|sign|ticket|serviceToken|service_token|oauthCode|ssecurity|passToken|appKey)"\s*:\s*")([^"]{6})[^"]*(")/gi, '$1$2***$3')
      .replace(/([?&](?:code|ticket|token|access_token|refresh_token|id_token|client_secret|sign|toke|st|k|key)=)([^&\s#]{6})[^&\s#]*/gi, '$1$2***');
  }

  function queryURL(base, params) {
    const u = new URL(base);
    Object.entries(params || {}).forEach(([k, v]) => {
      if (v !== undefined && v !== null) u.searchParams.set(k, String(v));
    });
    return u.href;
  }

  function uniqueParams(search) {
    const out = {};
    for (const [k, v] of new URLSearchParams(search)) {
      if (!(k in out)) out[k] = v;
    }
    return out;
  }

  function responseHeader(headers, name) {
    const re = new RegExp(`^${name}:\\s*(.+)$`, 'im');
    const m = String(headers || '').match(re);
    return m ? m[1].trim() : '';
  }

  function makeCancelledError(message = '已取消当前登录') {
    const err = new Error(message);
    err.cancelled = true;
    return err;
  }

  function makeAuthExpiredError(message) {
    const err = new Error(message);
    err.authExpired = true;
    return err;
  }

  function createCookieJar() {
    const entries = new Map();
    return {
      read(rawHeaders, rawUrl) {
        if (!rawHeaders) return;
        const url = new URL(rawUrl);
        for (const match of String(rawHeaders).matchAll(/^set-cookie:\s*([^\r\n]+)/gim)) {
          for (const line of match[1].split(/,(?=\s*[^;,\s=]+=)/)) {
            const [first, ...attributes] = line.split(';');
            const equal = first.indexOf('=');
            if (equal < 1) continue;
            const name = first.slice(0, equal).trim();
            const value = first.slice(equal + 1).trim();
            if (!/^[\w!#$%&'*+.^`|~-]+$/.test(name) || /[\r\n;]/.test(value)) continue;
            const attr = Object.create(null);
            for (const part of attributes) {
              const i = part.indexOf('=');
              attr[(i < 0 ? part : part.slice(0, i)).trim().toLowerCase()] = i < 0 ? '' : part.slice(i + 1).trim();
            }
            const domain = (attr.domain || url.hostname).replace(/^\./, '').toLowerCase();
            if (url.hostname !== domain && !url.hostname.endsWith('.' + domain)) continue;
            if (!domain.includes('.')) continue;
            const path = attr.path?.startsWith('/') ? attr.path : url.pathname.slice(0, url.pathname.lastIndexOf('/') + 1) || '/';
            const key = domain + '\n' + path + '\n' + name;
            if (attr['max-age'] === '0' || (attr.expires && Date.parse(attr.expires) < Date.now()) || !value) {
              entries.delete(key);
            } else {
              entries.set(key, { domain, path, name, value });
            }
          }
        }
      },
      header(rawUrl) {
        const url = new URL(rawUrl);
        const list = [];
        for (const c of entries.values()) {
          if (url.hostname !== c.domain && !url.hostname.endsWith('.' + c.domain)) continue;
          if (!url.pathname.startsWith(c.path)) continue;
          list.push(c);
        }
        list.sort((a, b) => b.path.length - a.path.length);
        return list.map(c => `${c.name}=${c.value}`).join('; ');
      },
      clear() { entries.clear(); }
    };
  }

  function xiaomiHostOk(raw) {
    const u = new URL(raw);
    return /^(?:(?:[a-z0-9-]+\.)?(?:lp\.)?)?account\.xiaomi\.com$/.test(u.hostname) ||
      u.hostname === 'account.migc.g.mi.com';
  }

  function xiaomiJSON(text) {
    const raw = String(text || '')
      .replace(/^(?:&&&START&&&|@json:)/, '')
      .replace(/(?<!\\)("(?:uuid|appAccountId)"\s*:\s*)(\d+)(?=\s*[,}])/g, '$1"$2"');
    return JSON.parse(raw);
  }

  async function xiaomiCipher(value, decrypt = false) {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('migc_game_sdkkey'),
      'AES-CBC', false, ['encrypt', 'decrypt']);
    const iv = new Uint8Array(16);
    let bytes;
    if (decrypt) {
      bytes = b64decode(String(value).replace(/\s/g, ''));
      if (!bytes.length || bytes.length % 16 !== 0) throw new Error('小米密文长度异常');
    } else {
      const plain = new TextEncoder().encode(value);
      const pad = 16 - (plain.length % 16);
      bytes = new Uint8Array(plain.length + pad);
      bytes.set(plain);
      bytes.fill(pad, plain.length);
    }
    const out = new Uint8Array(bytes.length);
    for (let i = 0; i < bytes.length; i += 16) {
      const block = bytes.slice(i, i + 16);
      if (decrypt) {
        const padBlock = await crypto.subtle.encrypt({ name: 'AES-CBC', iv: block }, key, new Uint8Array(16).fill(16));
        const pair = new Uint8Array(32);
        pair.set(block);
        pair.set(new Uint8Array(padBlock).slice(0, 16), 16);
        out.set(new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-CBC', iv }, key, pair)), i);
      } else {
        out.set(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-CBC', iv }, key, block)).slice(0, 16), i);
      }
    }
    if (!decrypt) return b64encode(out);
    const pad = out[out.length - 1];
    if (pad < 1 || pad > 16) throw new Error('小米解密填充异常');
    return new TextDecoder('utf-8', { fatal: true }).decode(out.slice(0, -pad));
  }

  // ---------- HTTP 请求封装 ----------
  function gmRequest(state, { url, method = 'GET', headers = {}, data, responseType = 'text', timeout = 30000, useJar = false }) {
    return new Promise((resolve, reject) => {
      if (state.cancelled) return reject(makeCancelledError());
      let done = false;
      let handle = null;
      const reqHeaders = { ...headers };
      const cookieStr = useJar ? state.cookies.header(url) : '';
      const cancel = () => {
        if (done) return;
        done = true;
        state.handles.delete(cancel);
        try { handle?.abort(); } catch (_) {}
        reject(makeCancelledError());
      };
      state.handles.add(cancel);
      handle = GM_xmlhttpRequest({
        method,
        url,
        headers: reqHeaders,
        data,
        responseType,
        timeout,
        anonymous: useJar,
        redirect: 'manual',
        nocache: true,
        cookie: cookieStr || undefined,
        onload(r) {
          if (done) return;
          done = true;
          state.handles.delete(cancel);
          if (useJar) state.cookies.read(r.responseHeaders || '', url);
          resolve(r);
        },
        onerror() {
          if (done) return;
          done = true;
          state.handles.delete(cancel);
          reject(new Error(`网络错误: ${url.split('?')[0]}`));
        },
        ontimeout() {
          if (done) return;
          done = true;
          state.handles.delete(cancel);
          reject(new Error(`请求超时: ${url.split('?')[0]}`));
        },
        onabort() {
          if (done) return;
          done = true;
          state.handles.delete(cancel);
          reject(makeCancelledError());
        }
      });
    });
  }

  function createState(ui) {
    const state = {
      cancelled: false,
      handles: new Set(),
      cookies: createCookieJar(),
      stateToken: randomHex(16),
      qrUrl: ''
    };
    const cancelAll = () => {
      state.cancelled = true;
      clearPendingAuth(state.stateToken);
      for (const fn of Array.from(state.handles)) {
        try { fn(); } catch (_) {}
      }
      state.handles.clear();
      if (state.qrUrl) {
        URL.revokeObjectURL(state.qrUrl);
        state.qrUrl = '';
      }
    };
    ui.onCancel(cancelAll);
    return state;
  }

  // ---------- 通用：弹窗等待回调（关闭弹窗立即恢复按钮） ----------
  function waitPopupCallback(state, popup, { channel, closedMessage, timeoutMessage }) {
    const readCallback = () => {
      try {
        const raw = GM_getValue(CALLBACK_BRIDGE_KEY, '');
        if (!raw) return null;
        const msg = JSON.parse(raw);
        if (msg && msg.state === state.stateToken && (!channel || msg.channel === channel || (!msg.channel && channel !== 'vivo'))) {
          try { GM_deleteValue(CALLBACK_BRIDGE_KEY); } catch (_) {
            try { GM_setValue(CALLBACK_BRIDGE_KEY, ''); } catch (__) {}
          }
          return msg;
        }
      } catch (_) {}
      return null;
    };

    return new Promise((resolve, reject) => {
      const deadline = Date.now() + 300000;
      let closedAt = 0;
      let settled = false;
      const finish = (fn, arg) => {
        if (settled) return;
        settled = true;
        clearInterval(timer);
        state.handles.delete(abortWait);
        clearPendingAuth(state.stateToken);
        if (channel === 'vivo' && fn === reject) {
          // 取消可能恰好落在回调写入后、下一次轮询前。只丢弃属于本次操作的消息。
          readCallback();
          try { popup.close(); } catch (_) {}
        }
        fn(arg);
      };
      const timer = setInterval(() => {
        if (state.cancelled) return finish(reject, makeCancelledError());
        const msg = readCallback();
        if (msg) return finish(resolve, msg);

        let isClosed = false;
        try { isClosed = !!popup.closed; } catch (_) {}
        if (isClosed) {
          if (!closedAt) {
            closedAt = Date.now();
          } else if (Date.now() - closedAt >= 600) {
            const lastMsg = readCallback();
            if (lastMsg) return finish(resolve, lastMsg);
            return finish(reject, makeCancelledError(closedMessage || '已关闭授权窗口'));
          }
        }
        if (Date.now() > deadline) {
          return finish(reject, new Error(timeoutMessage || '等待授权超时'));
        }
      }, 300);
      const abortWait = () => {
        try { popup.close(); } catch (_) {}
        finish(reject, makeCancelledError());
      };
      state.handles.add(abortWait);
    });
  }

  // ---------- 通用：调用 OL 原生渠道登录接口（仅跳转 OL 经典版） ----------
  async function exchangeToOLClassic(cfg, ui, state, channelId, userId) {
    const ch = OL_CHANNELS[channelId];
    if (!ch) throw new Error(`不支持的渠道: ${channelId}`);
    const isVivo = channelId === 'vivo';
    if (isVivo && !state.vivoProfile) throw new Error('尚未核对 vivo 小号。');

    ui.setStatus(`正在向 OL 经典版换取 ${ch.name} 服登录凭证…`);
    const olParams = {
      key: ch.appKey,
      user_id: String(userId),
      area_id: '1',
      fcm_flag: '0',
      timestamp: String(Math.floor(Date.now() / 1000)),
      community: ch.community
    };
    const olSignRaw = ch.secret + Object.keys(olParams).sort().map(k => k + olParams[k]).join('');
    olParams.sign = md5(olSignRaw).toUpperCase();
    olParams.isAdult = '1';
    const olBody = Object.entries(olParams).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');

    if (!isVivo) ui.log(`POST ${ch.loginUrl} (community=${ch.community}, user_id=${maskId(userId)})`);
    const olRes = await gmRequest(state, {
      url: ch.loginUrl,
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      data: olBody
    });
    const rawResp = String(olRes.responseText || '').trim();
    if (state.cancelled) throw makeCancelledError();
    ui.log(isVivo ? `vivo 登录响应 HTTP ${olRes.status}` : `ol-sdk-login HTTP ${olRes.status}: ${redact(rawResp).slice(0, 400)}`);
    if (isVivo && !(olRes.status >= 200 && olRes.status < 300)) {
      throw new Error('OL 未接受本次 vivo 登录，请稍后重试。');
    }

    if (rawResp.startsWith('{')) {
      let errObj = null;
      try { errObj = JSON.parse(rawResp); } catch (_) {}
      if (errObj && errObj.code !== 0) {
        if (isVivo) {
          const reason = vivoText(errObj.msg || errObj.message || '', 80);
          ui.log(`vivo 换票被拒 (code=${errObj.code}${reason ? ': ' + reason : ''})`);
          throw new Error('OL 未接受本次 vivo 授权，请重新登录。已保存的小号和备注不变。');
        }
        const msg = String(errObj.msg || errObj.message || rawResp.slice(0, 160));
        if (/票据|token|失效|过期|expired|invalid/i.test(msg)) {
          throw makeAuthExpiredError(`${ch.name} 登录票据失效: ${msg}`);
        }
        throw new Error(`ol-sdk-login 失败: ${msg}`);
      }
    }

    let qStr = rawResp;
    if (qStr.includes('?')) qStr = qStr.slice(qStr.indexOf('?') + 1);
    const sp = new URLSearchParams(qStr);
    const account = sp.get('account') || '';
    const sign = sp.get('sign') || '';
    if (isVivo) {
      if (!sign || sp.getAll('sign').length !== 1 || sp.getAll('account').length !== 1) {
        throw new Error('OL 返回的 vivo 登录信息不完整或有冲突，已停止进入。');
      }
      checkVivoGameAccount(state.vivoProfile, account);
    }
    if (!account || !sign) {
      throw new Error(`ol-sdk-login 返回缺少 account 或 sign: ${redact(rawResp).slice(0, 200)}`);
    }

    const enterUrlObj = new URL(CLASSIC_ENTER_URL);
    sp.forEach((v, k) => enterUrlObj.searchParams.set(k, v));
    const enterUrl = enterUrlObj.href;
    if (!isVivo) {
      ui.log(`成功拿到 ${ch.name} 服经典版入场 URL (account=${account}): ${redact(enterUrl)}`);
      try {
        window.sessionStorage.setItem(LAST_SESSION_KEY, JSON.stringify({
          channel,
          account,
          userId: String(userId || ''),
          at: Date.now()
        }));
      } catch (_) {}
    }
    ui.setResultUrl(enterUrl);

    if (cfg.autoRedirect) {
      ui.setStatus(`获取成功，正在进入三国杀 OL 经典版（${ch.name}服）…`);
      location.href = enterUrl;
    } else {
      ui.setStatus('获取成功（已关闭自动跳转，请点击下方「进入经典版」）');
    }
    return { account, enterUrl };
  }

  // ---------- 小米渠道登录链路 ----------
  async function exchangeCodeToOAuth(cfg, ui, state, code) {
    ui.setStatus('正在换取小米 OAuth 会话…');
    ui.log('3/4 调用 /misdk/v2/oauth 换取 uuid/st…');
    const oauthP = await xiaomiCipher(`accountType=4&code=${code}&isSaveSt=true&appid=2000202`);
    const oauthRes = await gmRequest(state, {
      url: queryURL('https://account.migc.g.mi.com/misdk/v2/oauth', { p: oauthP }),
      useJar: true
    });
    const oauthData = xiaomiJSON(await xiaomiCipher(oauthRes.responseText, true));
    if (oauthData.needBindMid) {
      throw new Error('该小米账号需要绑定小米 ID 后才能登录');
    }
    if ((oauthData.code !== 0 && oauthData.retCode !== 200) || !oauthData.uuid || !oauthData.st) {
      throw new Error(`小米 OAuth 换票失败: code=${oauthData.code} retCode=${oauthData.retCode} ${oauthData.errMsg || oauthData.msg || ''}`);
    }
    ui.log(`小米 OAuth 换票成功: uuid=${maskId(oauthData.uuid)}`);
    state.cookies.clear();
    const oauth = { uuid: String(oauthData.uuid), st: String(oauthData.st) };
    upsertAccount({ channel: 'xiaomi', ...oauth });
    ui.refreshAccounts();
    return oauth;
  }

  async function runExchangeFromXiaomiCredentials(cfg, ui, state, creds) {
    let gameData;
    if (creds.oauth?.uuid && creds.oauth?.st) {
      ui.setStatus('正在换取 OL 小米游戏会话…');
      ui.log(`3/4 使用 OAuth (${maskId(creds.oauth.uuid)}) 调用 getLoginAppAccount_v2…`);
      const gamePlain =
        `fuid=${creds.oauth.uuid}&devAppId=${cfg.xiaomiGameApp}&toke=${creds.oauth.st}` +
        '&imei=&sdkVersion=SDK_MI_SP_3.3.0.6&channel=meng_1439_345_android&ua=Windows' +
        '&currentChannel=meng_1439_345_android&imeiMd5=&firstChannel=meng_1439_345_android' +
        '&oaid=&needRealNameInfo=false&needServiceToken=true&needRiskControl=true';
      const gameP = await xiaomiCipher(gamePlain);
      const gameRes = await gmRequest(state, {
        url: 'https://account.migc.g.mi.com/migc-sdk-account/getLoginAppAccount_v2',
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        data: new URLSearchParams({ p: gameP }).toString(),
        useJar: true
      });
      if (gameRes.status >= 500) {
        throw new Error(`小米服务暂时异常 (HTTP ${gameRes.status})`);
      }
      gameData = xiaomiJSON(await xiaomiCipher(gameRes.responseText, true));
      if (gameData.retCode !== 200 || !gameData.appAccountId || !gameData.session) {
        const retCode = Number(gameData.retCode);
        const detail = `retCode=${gameData.retCode} ${gameData.errMsg || gameData.msg || ''}`.trim();
        if (retCode >= 500 && retCode < 600) {
          throw new Error(`小米服务暂时异常 (${detail})`);
        }
        throw makeAuthExpiredError(`小米会话校验失败 (${detail})`);
      }
      ui.log(`OL 小米游戏会话成功: uid=${gameData.appAccountId}`);
      upsertAccount({
        channel: 'xiaomi',
        uuid: creds.oauth.uuid,
        st: creds.oauth.st,
        appAccountId: String(gameData.appAccountId)
      });
      ui.refreshAccounts();
    } else if (creds.game?.uid && creds.game?.session) {
      ui.log(`3/4 直接使用导入游戏会话 (uid=${maskId(creds.game.uid)})…`);
      gameData = { appAccountId: String(creds.game.uid), session: String(creds.game.session) };
    } else {
      throw new Error('未找到可用的 xiaomiOAuth (uuid/st) 或 xiaomi (uid/session)');
    }

    await exchangeToOLClassic(cfg, ui, state, 'xiaomi', gameData.appAccountId);
  }

  async function startXiaomiOfficialWebLogin(cfg, ui) {
    const state = createState(ui);
    try { GM_deleteValue(CALLBACK_BRIDGE_KEY); } catch (_) {
      try { GM_setValue(CALLBACK_BRIDGE_KEY, ''); } catch (__) {}
    }
    const authUrl = queryURL('https://account.xiaomi.com/oauth2/authorize', {
      client_id: cfg.xiaomiOAuthApp,
      response_type: 'code',
      scope: '1 3',
      redirect_uri: cfg.xiaomiCallback,
      state: state.stateToken,
      skip_confirm: 'false',
      _locale: 'zh_CN'
    });
    ui.setStatus('已打开小米授权窗口，请在弹窗中完成登录并同意授权…');
    ui.log('1/4 打开小米官方 OAuth 网页授权窗口…');
    const popup = window.open(authUrl, 'sgs-ol-xiaomi-oauth', 'width=520,height=680');
    if (!popup) throw new Error('弹窗被浏览器拦截，请允许 web.sanguosha.com 弹出窗口后重试');

    const msg = await waitPopupCallback(state, popup, {
      channel: 'xiaomi',
      closedMessage: '已关闭小米授权窗口',
      timeoutMessage: '等待小米官方网页授权超时'
    });
    if (!msg.code) throw new Error('小米授权未返回 code: ' + (msg.error || '已拒绝'));

    ui.log('2/4 已从小米官方授权回调拿到一次性 code。');
    const oauth = await exchangeCodeToOAuth(cfg, ui, state, msg.code);
    await runExchangeFromXiaomiCredentials(cfg, ui, state, { oauth, game: null });
  }

  async function startXiaomiQRLogin(cfg, ui) {
    const state = createState(ui);
    ui.setStatus('正在获取小米二维码…');
    ui.log('1/4 请求小米 OAuth authorize…');
    let authUrl = queryURL('https://account.xiaomi.com/oauth2/authorize', {
      client_id: cfg.xiaomiOAuthApp,
      response_type: 'code',
      scope: '1 3',
      redirect_uri: cfg.xiaomiCallback,
      state: state.stateToken,
      _locale: 'zh_CN'
    });
    let loginUrlObj = null;
    for (let i = 0; i < 10; i++) {
      const r = await gmRequest(state, { url: authUrl, useJar: true });
      if (r.status < 300) { loginUrlObj = new URL(authUrl); break; }
      const loc = responseHeader(r.responseHeaders, 'location');
      if (!loc) throw new Error(`小米授权跳转缺少 Location (HTTP ${r.status})`);
      authUrl = new URL(loc, authUrl).href;
      if (!xiaomiHostOk(authUrl)) throw new Error('小米跳转域名异常: ' + new URL(authUrl).hostname);
    }
    if (!loginUrlObj) throw new Error('未能到达小米登录页');

    const lpParams = uniqueParams(loginUrlObj.search.slice(1));
    delete lpParams._;
    delete lpParams._json;
    lpParams._dc = String(Date.now());
    const lpRes = await gmRequest(state, {
      url: queryURL('https://account.xiaomi.com/longPolling/loginUrl', lpParams),
      useJar: true
    });
    const lpData = xiaomiJSON(lpRes.responseText);
    if (lpData.code !== 0 || !lpData.qr || !lpData.lp) {
      throw new Error(`获取二维码失败: code=${lpData.code} ${lpData.description || ''}`);
    }

    const imgRes = await gmRequest(state, {
      url: lpData.qr,
      responseType: 'arraybuffer',
      headers: { Accept: 'image/png' },
      useJar: true
    });
    state.qrUrl = URL.createObjectURL(new Blob([imgRes.response], { type: 'image/png' }));
    ui.showQR(state.qrUrl);
    ui.setStatus('请使用小米账号 App 扫码确认…');
    ui.log('二维码已生成，等待扫码确认…');

    const pollRes = await gmRequest(state, {
      url: lpData.lp,
      timeout: 315000,
      useJar: true
    });
    const pollData = xiaomiJSON(pollRes.responseText);
    if (pollData.code !== 0 || !pollData.location) {
      throw new Error(`扫码未完成: code=${pollData.code} ${pollData.description || ''}`);
    }
    ui.hideQR();
    ui.setStatus('扫码成功，正在换取小米授权码…');
    ui.log('2/4 扫码确认完成，跟随 OAuth 回调…');

    let nextUrl = pollData.location;
    let code = '';
    for (let i = 0; i < 12; i++) {
      if (nextUrl.startsWith(cfg.xiaomiCallback + '?')) {
        const qp = uniqueParams(new URL(nextUrl).search.slice(1));
        if (qp.state !== state.stateToken) throw new Error('OAuth state 不匹配');
        if (!qp.code) throw new Error('回调未返回 code');
        code = qp.code;
        break;
      }
      const cur = new URL(nextUrl);
      const r = await gmRequest(state, { url: nextUrl, useJar: true });
      let loc = responseHeader(r.responseHeaders, 'location');
      if (!loc && /^(?:&&&START&&&|@json:|\s*\{)/.test(r.responseText || '')) {
        try {
          const j = xiaomiJSON(r.responseText);
          loc = j.location || j.data?.location || '';
        } catch (_) {}
      }
      if (!loc) {
        if (cur.pathname === '/fe/service/oauth2/authorize') {
          throw new Error('该小米账号尚未在网页端同意过授权，请先点击「网页登录」完成一次授权确认');
        }
        throw new Error(`OAuth 授权链中断 (HTTP ${r.status} @ ${cur.hostname}${cur.pathname})`);
      }
      nextUrl = new URL(loc, nextUrl).href;
    }
    if (!code) throw new Error('未获取到小米 OAuth code');

    const oauth = await exchangeCodeToOAuth(cfg, ui, state, code);
    await runExchangeFromXiaomiCredentials(cfg, ui, state, { oauth, game: null });
  }

  // ---------- OPPO 渠道登录链路（欢太官方页 -> ssoid -> ol-sdk-login/oppo/app/login） ----------
  async function startOppoOfficialWebLogin(cfg, ui) {
    const state = createState(ui);
    try { GM_deleteValue(CALLBACK_BRIDGE_KEY); } catch (_) {
      try { GM_setValue(CALLBACK_BRIDGE_KEY, ''); } catch (__) {}
    }
    try {
      GM_setValue(PENDING_AUTH_KEY, JSON.stringify({
        channel: 'oppo',
        state: state.stateToken,
        at: Date.now()
      }));
    } catch (_) {}

    const authUrl = queryURL('https://id.heytap.com/v3/auth/login', {
      callback: 'https://id.heytap.com/profile.html'
    });
    ui.setStatus('已打开 OPPO 欢太官方登录窗口，支持扫码/短信/密码登录…');
    ui.log('1/2 打开 OPPO 官方登录页 (id.heytap.com)…');
    const popup = window.open(authUrl, 'sgs-ol-oppo-oauth', 'width=520,height=680');
    if (!popup) {
      clearPendingAuth(state.stateToken);
      throw new Error('弹窗被浏览器拦截，请允许 web.sanguosha.com 弹出窗口后重试');
    }

    const msg = await waitPopupCallback(state, popup, {
      channel: 'oppo',
      closedMessage: '已关闭 OPPO 登录窗口',
      timeoutMessage: '等待 OPPO 官方登录超时'
    });
    const ssoid = String(msg.ssoid || '').trim();
    if (!ssoid) throw new Error('未从 OPPO 欢太页面获取到账号 ssoid');

    ui.log(`2/2 已捕获 OPPO ssoid=${maskId(ssoid)}${msg.nickName ? ` (${msg.nickName})` : ''}`);
    upsertAccount({
      channel: 'oppo',
      ssoid,
      nickName: msg.nickName || ''
    });
    ui.refreshAccounts();

    await exchangeToOLClassic(cfg, ui, state, 'oppo', ssoid);
  }

  // ---------- vivo：官方选择、本地记录和 OL 返回的账号必须一致 ----------
  function checkVivoProfile(msg, expected, startedAt) {
    if (msg.channel !== 'vivo' || !Number.isSafeInteger(msg.at) || msg.at < startedAt ||
        msg.at > Date.now() || Date.now() - startedAt > 300000) {
      throw new Error('本次 vivo 登录已失效，请重新登录。');
    }
    if (msg.error) throw new Error(vivoText(msg.error, 100) || 'vivo 授权未完成。');
    const p = msg.profile;
    if (!p || typeof p.id !== 'string' || !/^sub:[0-9a-f]{32}$/.test(p.id) || typeof msg.multiple !== 'boolean') {
      throw new Error('未能核对 vivo 小号，请在官方页面重新选择。');
    }
    if (expected && p.id !== expected.id) {
      throw new Error('选择的小号与原记录不同，已停止登录。要换号，请使用「添加 vivo 小号」。');
    }
    const prev = loadAccounts('vivo').find(item => item.id === p.id);
    if (expected && (!prev || prev.gameKey !== expected.gameKey)) {
      throw new Error('小号记录已变更，请重新选择。');
    }
    return normalizeAccount({
      channel: 'vivo', profileVersion: 1, id: p.id, label: prev?.label, gameKey: prev?.gameKey,
      nickName: p.nickName, role: p.role, level: p.level, suffix: p.suffix
    });
  }

  function checkVivoGameAccount(profile, account) {
    if (!/^vivo_[^\s&?#]+$/i.test(account)) throw new Error('OL 未返回有效的 vivo 渠道账号，已停止进入。');
    const gameKey = md5('sgsol/vivo/game/' + account);
    const current = loadAccounts('vivo').find(item => item.id === profile.id);
    if ((profile.gameKey && profile.gameKey !== gameKey) || (current?.gameKey && current.gameKey !== gameKey)) {
      throw new Error('OL 返回的游戏账号与原小号不一致，已停止进入并保留原记录。');
    }
    if (profile.gameKey && !current) throw new Error('此小号记录已移除，请重新添加。');
    profile.gameKey = gameKey;
  }

  async function startVivoOfficialWebLogin(cfg, ui, expected = null) {
    if (expected && !expected.id.startsWith('sub:')) throw new Error('旧版记录无法核对小号，请使用「添加 vivo 小号」。');
    const state = createState(ui);
    const startedAt = Date.now();
    if (readPendingAuth()) throw new Error('已有渠道登录窗口，请先完成或取消上一次登录。');
    try {
      GM_setValue(PENDING_AUTH_KEY, JSON.stringify({
        channel: 'vivo',
        state: state.stateToken,
        gamePackage: cfg.vivoGamePackage,
        at: startedAt
      }));
    } catch (_) { throw new Error('无法记录本次登录，请检查脚本存储。'); }

    const authUrl = queryURL('https://joint.vivo.com.cn/game-subaccount-login/', {
      from: 'login',
      packageName: cfg.vivoGamePackage
    });
    ui.setStatus(expected ? '请在 vivo 官方页选择原小号，选错将停止登录。' : '请在 vivo 官方页登录并选择本次使用的小号。');
    ui.log('已请求打开 vivo 官方小号选择页。');
    let popup;
    try { popup = window.open(authUrl, 'sgs-ol-vivo-oauth', 'width=520,height=720'); } catch (_) {}
    if (!popup) {
      clearPendingAuth(state.stateToken);
      throw new Error('弹窗被浏览器拦截，请允许 web.sanguosha.com 弹出窗口后重试');
    }

    const msg = await waitPopupCallback(state, popup, {
      channel: 'vivo',
      closedMessage: '已关闭 vivo 登录窗口',
      timeoutMessage: '等待 vivo 官方登录超时'
    });
    const openToken = String(msg.openToken || '').trim();
    const subOpenId = vivoSubId(msg.subOpenId);
    const profile = checkVivoProfile(msg, expected, startedAt);
    if (!openToken || !subOpenId) throw new Error('本次 vivo 授权未完成，请重新登录。');
    if (msg.multiple) await ui.confirmVivoProfile(profile, state, startedAt);
    if (state.cancelled || Date.now() - startedAt > 300000) throw makeCancelledError('本次登录已取消或超时。');
    state.vivoProfile = profile;
    await exchangeVivoViaGssdk(cfg, ui, state, {
      subOpenId,
      openToken,
      nickName: profile.nickName || profile.role || ''
    });
    if (state.cancelled) return;
    upsertAccount(profile);
    ui.refreshAccounts();
  }

  // ---------- vivo -> 游卡 GSSDK (/onesdk/login，参数对齐 vivo.apk sdk_config.data) -> OL 经典版换票 ----------
  async function exchangeVivoViaGssdk(cfg, ui, state, { subOpenId, openToken, nickName }) {
    ui.setStatus('正在向游卡 GSSDK 核验 vivo 授权…');
    ui.log('正在调用 gssdk-api.dobest.cn/onesdk/login (appId=205, channelId=10031)…');
    const gsAppKey = '78MJnaFXPpHVHnhhF3qLzDx3XrWKWQj2';
    const gsExt = JSON.stringify({
      openid: String(subOpenId),
      name: String(nickName || ''),
      token: String(openToken),
      event_id: 'vivo_user_id',
      tracking_id: '',
      realNameStatus: 'true',
      isAdult: 'true',
      channelVersion: '4.8.7.0'
    });
    const gsSdkExt = JSON.stringify({
      deviceId: randomHex(16),
      appVersion: '3.9.9',
      appVersionCode: '399',
      osType: 'android',
      cpsid: '',
      sdkVersion: '2.47.0',
      channelVersion: '4.8.7.0'
    });
    const gsParams = {
      appId: '205',
      channelId: '10031',
      packageId: '',
      timestamp: String(Date.now()),
      extension: gsExt,
      sdkExtension: gsSdkExt
    };
    const gsSignRaw = Object.keys(gsParams).sort().map(k => `${k}=${gsParams[k]}`).join('') + gsAppKey;
    gsParams.sign = md5(gsSignRaw).toLowerCase();

    const gsRes = await gmRequest(state, {
      url: 'https://gssdk-api.dobest.cn/onesdk/login',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      data: JSON.stringify(gsParams)
    });
    if (state.cancelled) throw makeCancelledError();
    let gsLogin = null;
    try { gsLogin = JSON.parse(String(gsRes.responseText || '{}')); } catch (_) {}
    const gsCode = gsLogin && gsLogin.code !== undefined ? Number(gsLogin.code) : NaN;
    ui.log(`gssdk onesdk/login HTTP ${gsRes.status} (code=${Number.isFinite(gsCode) ? gsCode : 'INVALID'})`);
    if (gsRes.status < 200 || gsRes.status >= 300 || gsCode !== 0 || !gsLogin?.data || typeof gsLogin.data !== 'object') {
      const reason = vivoText(gsLogin?.msg || gsLogin?.message || '', 80);
      if (reason) ui.log(`gssdk 拒绝本次 vivo 授权: ${reason}`);
      throw new Error('游卡 GSSDK 未接受本次 vivo 授权，请重新登录。已保存的小号和备注不变。');
    }

    const d = gsLogin.data;
    const top = d.topData && typeof d.topData === 'object' ? d.topData : null;
    const any = d.anyData && typeof d.anyData === 'object' ? d.anyData : null;
    const gs = d.gsData && typeof d.gsData === 'object' ? d.gsData : null;
    const openWrap = d.openData && typeof d.openData === 'object' ? d.openData : null;
    let openInner = null;
    if (openWrap && typeof openWrap.data === 'string') {
      try { openInner = JSON.parse(openWrap.data); } catch (_) {}
    } else if (openWrap && openWrap.data && typeof openWrap.data === 'object') {
      openInner = openWrap.data;
    }
    let extObj = null;
    if (typeof d.extension === 'string' && d.extension.trim().startsWith('{')) {
      try { extObj = JSON.parse(d.extension); } catch (_) {}
    } else if (d.extension && typeof d.extension === 'object') {
      extObj = d.extension;
    }

    const describeKeys = (obj, prefix = '') => {
      if (!obj || typeof obj !== 'object') return [];
      const out = [];
      for (const [k, v] of Object.entries(obj)) {
        if (v === null || v === undefined || v === '') continue;
        const name = prefix ? `${prefix}.${k}` : k;
        if (typeof v === 'string' || typeof v === 'number') {
          out.push(`${name}(len=${String(v).length})`);
        } else if (typeof v === 'boolean') {
          out.push(`${name}(bool)`);
        } else if (typeof v === 'object' && !Array.isArray(v) && !prefix) {
          out.push(...describeKeys(v, name));
        } else {
          out.push(`${name}(${Array.isArray(v) ? 'arr' : typeof v})`);
        }
      }
      return out;
    };
    const shapeSummary = describeKeys(d).concat(extObj ? describeKeys(extObj, 'ext') : []).slice(0, 24).join(', ');
    if (shapeSummary) ui.log(`gssdk data 字段摘要: ${shapeSummary}`);

    const rawCandidates = [
      { kind: 'gsData.token', val: gs?.token },
      { kind: 'gsData.ticket', val: gs?.ticket },
      { kind: 'gsData.session', val: gs?.session },
      { kind: 'gsData.ygt', val: gs?.ygt },
      { kind: 'topData.token', val: top?.token },
      { kind: 'anyData.session', val: any?.session },
      { kind: 'anyData.token', val: any?.token },
      { kind: 'openData.ticket', val: openInner?.ticket },
      { kind: 'openData.token', val: openInner?.token },
      { kind: 'data.gToken', val: d.gToken },
      { kind: 'data.ticket', val: d.ticket },
      { kind: 'data.token', val: d.token },
      { kind: 'data.ygt', val: d.ygt },
      { kind: 'data.session', val: d.session },
      { kind: 'data.sessionId', val: d.sessionId },
      { kind: 'data.accessToken', val: d.accessToken },
      { kind: 'data.authToken', val: d.authToken },
      { kind: 'data.sign', val: d.sign },
      { kind: 'ext.token', val: extObj?.token },
      { kind: 'ext.ticket', val: extObj?.ticket },
      { kind: 'ext.session', val: extObj?.session },
      { kind: 'gsData.sdkUserID', val: gs?.sdkUserID },
      { kind: 'gsData.userId', val: gs?.userId },
      { kind: 'topData.sdkUserID', val: top?.sdkUserID },
      { kind: 'topData.userId', val: top?.userId },
      { kind: 'anyData.aId', val: any?.aId },
      { kind: 'anyData.sndaId', val: any?.sndaId },
      { kind: 'openData.inputUserId', val: openInner?.inputUserId },
      { kind: 'openData.bfid', val: openInner?.bfid },
      { kind: 'data.sdkUserID', val: d.sdkUserID },
      { kind: 'data.sdkUserId', val: d.sdkUserId },
      { kind: 'data.userId', val: d.userId },
      { kind: 'data.uid', val: d.uid }
    ];
    const seen = new Set();
    const candidates = [];
    for (const item of rawCandidates) {
      const val = typeof item.val === 'string' || typeof item.val === 'number' ? String(item.val).trim() : '';
      if (!val || seen.has(val)) continue;
      seen.add(val);
      candidates.push({ kind: item.kind, val });
    }
    if (!candidates.length) {
      const keys = Object.keys(d).slice(0, 12).join(',');
      ui.log(`gssdk 返回缺少可用票据或用户标识 (keys=${keys})`);
      throw new Error('游卡 GSSDK 返回的 vivo 登录信息不完整，请重新登录。');
    }

    ui.log(`gssdk 核验通过，拿到 ${candidates.length} 个候选凭证 (${candidates.map(c => c.kind).join(', ')})`);
    let lastErr = null;
    for (const cand of candidates) {
      if (state.cancelled) throw makeCancelledError();
      ui.log(`尝试使用 ${cand.kind} (len=${cand.val.length}) 向 OL 经典版换票…`);
      try {
        return await exchangeToOLClassic(cfg, ui, state, 'vivo', cand.val);
      } catch (err) {
        lastErr = err;
        if (err && err.cancelled) throw err;
        if (!/未接受本次 vivo 授权/.test(String(err?.message || ''))) throw err;
      }
    }
    throw lastErr || new Error('OL 未接受本次 vivo 授权，请重新登录。已保存的小号和备注不变。');
  }

  // ---------- vivo 扫码直连（参考一将服协议：passport QR -> authorize -> joint MaodunCipher union/get & union/use -> ol-sdk-login） ----------
  const encodeQRMatrix = (() => {
    const ECC_CODEWORDS_PER_BLOCK = {
      L: [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
      M: [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
      Q: [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
      H: [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30]
    };
    const NUM_ERROR_CORRECTION_BLOCKS = {
      L: [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
      M: [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
      Q: [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
      H: [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81]
    };
    const ECC_FORMAT_BITS = { L: 1, M: 0, Q: 3, H: 2 };
    const GF_EXP = new Uint8Array(512);
    const GF_LOG = new Uint8Array(256);
    for (let i = 0, x = 1; i < 255; i += 1) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i += 1) GF_EXP[i] = GF_EXP[i - 255];
    const gfMul = (a, b) => (a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]]);
    function rawDataModules(version) {
      let result = (16 * version + 128) * version + 64;
      if (version >= 2) {
        const numAlign = Math.floor(version / 7) + 2;
        result -= (25 * numAlign - 10) * numAlign - 55;
        if (version >= 7) result -= 36;
      }
      return result;
    }
    function dataCodewords(version, ecc) {
      return Math.floor(rawDataModules(version) / 8) -
        ECC_CODEWORDS_PER_BLOCK[ecc][version] * NUM_ERROR_CORRECTION_BLOCKS[ecc][version];
    }
    function alignmentPositions(version) {
      if (version === 1) return [];
      const numAlign = Math.floor(version / 7) + 2;
      const size = version * 4 + 17;
      const step = version === 32 ? 26 : Math.ceil((version * 4 + 4) / (numAlign * 2 - 2)) * 2;
      const result = [6];
      for (let pos = size - 7; result.length < numAlign; pos -= step) result.splice(1, 0, pos);
      return result;
    }
    function rsRemainder(data, degree) {
      let poly = [1];
      for (let i = 0; i < degree; i += 1) {
        const next = new Array(poly.length + 1).fill(0);
        for (let j = 0; j < poly.length; j += 1) {
          next[j] ^= poly[j];
          next[j + 1] ^= gfMul(poly[j], GF_EXP[i]);
        }
        poly = next;
      }
      const result = new Array(degree).fill(0);
      for (const byte of data) {
        const factor = byte ^ result[0];
        result.shift();
        result.push(0);
        for (let i = 0; i < degree; i += 1) result[i] ^= gfMul(poly[i + 1], factor);
      }
      return result;
    }
    function charCountBits(version) { return version <= 9 ? 8 : 16; }
    function buildCodewords(bytes, version, ecc) {
      const bits = [];
      const push = (value, length) => { for (let i = length - 1; i >= 0; i -= 1) bits.push((value >> i) & 1); };
      push(0b0100, 4);
      push(bytes.length, charCountBits(version));
      for (const byte of bytes) push(byte, 8);
      const capacityBits = dataCodewords(version, ecc) * 8;
      push(0, Math.min(4, capacityBits - bits.length));
      while (bits.length % 8 !== 0) bits.push(0);
      const data = [];
      for (let i = 0; i < bits.length; i += 8) {
        let byte = 0;
        for (let j = 0; j < 8; j += 1) byte = (byte << 1) | bits[i + j];
        data.push(byte);
      }
      for (let pad = 0xec; data.length < dataCodewords(version, ecc); pad ^= 0xec ^ 0x11) data.push(pad);
      const numBlocks = NUM_ERROR_CORRECTION_BLOCKS[ecc][version];
      const eccLen = ECC_CODEWORDS_PER_BLOCK[ecc][version];
      const shortBlockLen = Math.floor(data.length / numBlocks);
      const numShortBlocks = numBlocks - (data.length % numBlocks);
      const blocks = [];
      for (let i = 0, offset = 0; i < numBlocks; i += 1) {
        const length = shortBlockLen + (i < numShortBlocks ? 0 : 1);
        const block = data.slice(offset, offset + length);
        offset += length;
        blocks.push({ data: block, ecc: rsRemainder(block, eccLen) });
      }
      const result = [];
      for (let i = 0; i < shortBlockLen + 1; i += 1) {
        for (let b = 0; b < numBlocks; b += 1) if (i < blocks[b].data.length) result.push(blocks[b].data[i]);
      }
      for (let i = 0; i < eccLen; i += 1) {
        for (let b = 0; b < numBlocks; b += 1) result.push(blocks[b].ecc[i]);
      }
      return result;
    }
    function createMatrix(version) {
      const size = version * 4 + 17;
      const modules = [];
      const reserved = [];
      for (let y = 0; y < size; y += 1) {
        modules.push(new Uint8Array(size));
        reserved.push(new Uint8Array(size));
      }
      return { size, modules, reserved };
    }
    function setFn(m, x, y, dark) {
      if (x < 0 || y < 0 || x >= m.size || y >= m.size) return;
      m.modules[y][x] = dark ? 1 : 0;
      m.reserved[y][x] = 1;
    }
    function drawFinder(m, cx, cy) {
      for (let dy = -4; dy <= 4; dy += 1) {
        for (let dx = -4; dx <= 4; dx += 1) {
          const dist = Math.max(Math.abs(dx), Math.abs(dy));
          setFn(m, cx + dx, cy + dy, dist !== 2 && dist !== 4);
        }
      }
    }
    function drawFunctionPatterns(m, version) {
      const { size } = m;
      for (let i = 0; i < size; i += 1) {
        setFn(m, 6, i, i % 2 === 0);
        setFn(m, i, 6, i % 2 === 0);
      }
      drawFinder(m, 3, 3);
      drawFinder(m, size - 4, 3);
      drawFinder(m, 3, size - 4);
      const positions = alignmentPositions(version);
      for (let i = 0; i < positions.length; i += 1) {
        for (let j = 0; j < positions.length; j += 1) {
          if ((i === 0 && j === 0) || (i === 0 && j === positions.length - 1) || (i === positions.length - 1 && j === 0)) continue;
          for (let dy = -2; dy <= 2; dy += 1) {
            for (let dx = -2; dx <= 2; dx += 1) {
              setFn(m, positions[i] + dx, positions[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
            }
          }
        }
      }
      for (let i = 0; i < 9; i += 1) {
        if (i === 6) continue;
        setFn(m, i, 8, false);
        setFn(m, 8, i, false);
      }
      for (let i = 0; i < 8; i += 1) {
        setFn(m, size - 1 - i, 8, false);
        setFn(m, 8, size - 1 - i, false);
      }
      setFn(m, 8, size - 8, true);
      if (version >= 7) {
        let rem = version;
        for (let i = 0; i < 12; i += 1) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
        const bits = (version << 12) | rem;
        for (let i = 0; i < 18; i += 1) {
          const bit = ((bits >>> i) & 1) === 1;
          setFn(m, (i % 3) + size - 11, Math.floor(i / 3), bit);
          setFn(m, Math.floor(i / 3), (i % 3) + size - 11, bit);
        }
      }
    }
    function drawFormatBits(m, ecc, mask) {
      const data = (ECC_FORMAT_BITS[ecc] << 3) | mask;
      let rem = data;
      for (let i = 0; i < 10; i += 1) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      const bits = ((data << 10) | rem) ^ 0x5412;
      const { size } = m;
      for (let i = 0; i <= 5; i += 1) setFn(m, 8, i, ((bits >>> i) & 1) === 1);
      setFn(m, 8, 7, ((bits >>> 6) & 1) === 1);
      setFn(m, 8, 8, ((bits >>> 7) & 1) === 1);
      setFn(m, 7, 8, ((bits >>> 8) & 1) === 1);
      for (let i = 9; i < 15; i += 1) setFn(m, 14 - i, 8, ((bits >>> i) & 1) === 1);
      for (let i = 0; i < 8; i += 1) setFn(m, size - 1 - i, 8, ((bits >>> i) & 1) === 1);
      for (let i = 8; i < 15; i += 1) setFn(m, 8, size - 15 + i, ((bits >>> i) & 1) === 1);
      setFn(m, 8, size - 8, true);
    }
    function drawCodewords(m, codewords) {
      const { size } = m;
      let index = 0;
      for (let right = size - 1; right >= 1; right -= 2) {
        if (right === 6) right = 5;
        for (let vert = 0; vert < size; vert += 1) {
          for (let j = 0; j < 2; j += 1) {
            const x = right - j;
            const y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert;
            if (m.reserved[y][x]) continue;
            m.modules[y][x] = index < codewords.length * 8
              ? (codewords[index >>> 3] >>> (7 - (index & 7))) & 1 : 0;
            index += 1;
          }
        }
      }
    }
    function maskMatch(mask, x, y) {
      switch (mask) {
        case 0: return (x + y) % 2 === 0;
        case 1: return y % 2 === 0;
        case 2: return x % 3 === 0;
        case 3: return (x + y) % 3 === 0;
        case 4: return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
        case 5: return (x * y) % 2 + (x * y) % 3 === 0;
        case 6: return ((x * y) % 2 + (x * y) % 3) % 2 === 0;
        default: return ((x + y) % 2 + (x * y) % 3) % 2 === 0;
      }
    }
    function penaltyScore(m) {
      const { size, modules } = m;
      let score = 0;
      const runScore = run => (run >= 5 ? 3 + (run - 5) : 0);
      for (let y = 0; y < size; y += 1) {
        let run = 1;
        for (let x = 1; x < size; x += 1) {
          if (modules[y][x] === modules[y][x - 1]) run += 1;
          else { score += runScore(run); run = 1; }
        }
        score += runScore(run);
      }
      for (let x = 0; x < size; x += 1) {
        let run = 1;
        for (let y = 1; y < size; y += 1) {
          if (modules[y][x] === modules[y - 1][x]) run += 1;
          else { score += runScore(run); run = 1; }
        }
        score += runScore(run);
      }
      for (let y = 0; y < size - 1; y += 1) {
        for (let x = 0; x < size - 1; x += 1) {
          const v = modules[y][x];
          if (v === modules[y][x + 1] && v === modules[y + 1][x] && v === modules[y + 1][x + 1]) score += 3;
        }
      }
      let dark = 0;
      for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) dark += modules[y][x];
      score += Math.floor(Math.abs((dark * 100) / (size * size) - 50) / 5) * 10;
      return score;
    }
    return function encodeQr(text, { ecc = 'M' } = {}) {
      const level = ECC_CODEWORDS_PER_BLOCK[ecc] ? ecc : 'M';
      const bytes = Array.from(new TextEncoder().encode(String(text)));
      let version = 0;
      for (let v = 1; v <= 40; v += 1) {
        if (bytes.length * 8 <= dataCodewords(v, level) * 8 - 4 - charCountBits(v)) {
          version = v;
          break;
        }
      }
      if (!version) return null;
      const codewords = buildCodewords(bytes, version, level);
      let best = null;
      for (let mask = 0; mask < 8; mask += 1) {
        const trial = createMatrix(version);
        drawFunctionPatterns(trial, version);
        drawCodewords(trial, codewords);
        for (let y = 0; y < trial.size; y += 1) {
          for (let x = 0; x < trial.size; x += 1) {
            if (!trial.reserved[y][x] && maskMatch(mask, x, y)) trial.modules[y][x] ^= 1;
          }
        }
        drawFormatBits(trial, level, mask);
        const score = penaltyScore(trial);
        if (!best || score < best.score) best = { score, matrix: trial };
      }
      return { size: best.matrix.size, modules: best.matrix.modules };
    };
  })();

  function createQrSvgUrl(matrix) {
    const size = matrix.size + 8;
    const rects = [];
    for (let y = 0; y < matrix.size; y += 1) {
      for (let x = 0; x < matrix.size; x += 1) {
        if (matrix.modules[y][x]) rects.push(`<rect x="${x + 4}" y="${y + 4}" width="1" height="1"/>`);
      }
    }
    return URL.createObjectURL(new Blob(
      [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="240" height="240" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="white"/><g fill="black">${rects.join('')}</g></svg>`],
      { type: 'image/svg+xml' }
    ));
  }

  const vivoCipher = (() => {
    const WEB_MODULUS = '805db57ee970019b3797aaeef0cd9f2cf0cef58e3ed33385d036e5cfb9ce9ab19818322970fc1e80d60bbe942b705ab66237c2cd517e9f5c5dfa4f21898c5dc20829f68881f5408de0c2ebfaa3995ed58ac412434003a7df0fadbb44b01b02ac38d23e0831ad179979c9f8c0ba74d8c0b76e7376aa6633e6a365176c6746aab19bc4f4b9958dff919ca471efa2fadc4eeef61f25ebc763283979a3867e98cdf3febae8beb49aff97a6a776ef673755c6e36d85b96490a58e16671d1f9c3de0329fa3f97a771bd1a7d0868cb3d0b9c046244fe750bd36fe1abc6fd16c6803da8e1ab1b6845c9eb33e00f1444e1edf8124846338e97726989790480e782d2278dd';
    const UNION_MODULUS = '9bb31499728ff7e06b31a2e46cc48d8f2499a36b7aca03c6179f8208135ea0ade4e424b571d4bebbe2a14a9c4fca57e8e1a4b7b498aa990b45e9f4f83ebcdc13e7676629e6c5c861de3de36a2de08a63053c9abace3ece76d92cd38517ba9dba1d8ccb29b896020541ae6f419a6d2bc72516dc583051822db04028770ed704494236a652268e496d55bc274ac9e9acfe901840df9b15804bdfb15b8553d451abe76f8153d53560102cc40a2ab924bb7064af70f13751e3b9b5177b057208b3246cd2e9ee41a4bb408bd77868c9b4d0b13320905d4cc656af0748e725bcaafe6c0d593891f138e929a45cb0feee475eadf7b70a60bdaed7fba6117592d1dbbbb9';
    const utf8 = text => new TextEncoder().encode(text);
    const decodeUtf8 = bytes => new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
    const unhex = value => {
      if (!/^(?:[a-f\d]{2})+$/i.test(value)) throw new Error('vivo 加密响应格式异常');
      return Uint8Array.from(value.match(/../g), byte => parseInt(byte, 16));
    };
    const concat = (...parts) => {
      const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
      let pos = 0;
      for (const p of parts) { out.set(p, pos); pos += p.length; }
      return out;
    };
    const randomKey = () => utf8(hex(crypto.getRandomValues(new Uint8Array(8))));
    function rsa(plain, modulus) {
      const size = modulus.length / 2;
      if (plain.length > size - 11) throw new Error('vivo 加密参数超长');
      const block = new Uint8Array(size);
      block[1] = 2;
      const padding = crypto.getRandomValues(new Uint8Array(size - plain.length - 3));
      for (let i = 0; i < padding.length; i += 1) {
        while (padding[i] === 0) padding[i] = crypto.getRandomValues(new Uint8Array(1))[0];
      }
      block.set(padding, 2);
      block.set(plain, size - plain.length);
      const n = BigInt('0x' + modulus);
      let value = BigInt('0x' + hex(block));
      let exp = 65537n;
      let result = 1n;
      while (exp) {
        if (exp & 1n) result = (result * value) % n;
        value = (value * value) % n;
        exp >>= 1n;
      }
      return unhex(result.toString(16).padStart(size * 2, '0'));
    }
    async function aes(key, iv, plain, decrypt = false) {
      const imported = await crypto.subtle.importKey('raw', key, 'AES-CBC', false, [decrypt ? 'decrypt' : 'encrypt']);
      return new Uint8Array(await crypto.subtle[decrypt ? 'decrypt' : 'encrypt']({ name: 'AES-CBC', iv }, imported, plain));
    }
    async function webEnvelope(fields) {
      const key = randomKey();
      const iv = utf8('16-Bytes--String');
      const plain = Object.entries(fields).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join('&');
      const body = {
        encData: hex(await aes(key, iv, utf8(plain))),
        encKey: btoa(String.fromCharCode(...rsa(key, WEB_MODULUS))),
        encVer: '1_1_2'
      };
      return {
        body,
        decode: async raw => JSON.parse(raw.startsWith('enc:') ? decodeUtf8(await aes(key, iv, unhex(raw.slice(4)), true)) : raw)
      };
    }
    function crc32(bytes) {
      let value = -1;
      for (const byte of bytes) {
        value ^= byte;
        for (let bit = 0; bit < 8; bit += 1) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
      }
      return (value ^ -1) >>> 0;
    }
    const u16 = v => new Uint8Array([v >>> 8, v & 255]);
    const u32 = v => new Uint8Array([v >>> 24, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]);
    function unionCipher() {
      const key = randomKey();
      const iv = randomKey();
      const wrapped = rsa(key, UNION_MODULUS);
      const body = concat(u16(32), u16(203), u16(1), new Uint8Array([65, 18]), utf8('com.vivo.sdkplugin'), iv, u16(wrapped.length), wrapped);
      const header = concat(u16(body.length + 10), new Uint8Array(4), u32(crc32(body)), body);
      return {
        async encrypt(plain) {
          const result = concat(header, await aes(key, iv, utf8(plain)));
          return btoa(String.fromCharCode(...result)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        },
        async decrypt(raw) {
          if (typeof raw !== 'string' || raw.length > 524288 || !/^[A-Za-z\d_+\/-]+={0,2}$/.test(raw)) {
            throw new Error('vivo 联合登录密文异常');
          }
          const data = Uint8Array.from(atob(raw.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
          if (data.length < 54) throw new Error('vivo 联合登录密文过短');
          const view = new DataView(data.buffer);
          const headerLength = view.getUint16(0);
          const lengthOffset = data[17] + 34;
          if (lengthOffset + 2 > data.length) throw new Error('vivo 联合登录密文头异常');
          const payloadOffset = lengthOffset + 2 + view.getUint16(lengthOffset);
          if (view.getUint16(12) !== 203 || headerLength !== payloadOffset || payloadOffset >= data.length || (data.length - payloadOffset) % 16) {
            throw new Error('vivo 联合登录密文校验失败');
          }
          return decodeUtf8(await aes(key, iv, data.slice(payloadOffset), true));
        }
      };
    }
    return { webEnvelope, unionCipher };
  })();

  function sleepWithCancel(state, ms) {
    return new Promise((resolve, reject) => {
      if (state.cancelled) return reject(makeCancelledError());
      const timer = setTimeout(() => {
        state.handles.delete(cancel);
        resolve();
      }, ms);
      const cancel = () => {
        clearTimeout(timer);
        state.handles.delete(cancel);
        reject(makeCancelledError());
      };
      state.handles.add(cancel);
    });
  }

  function vivoDirectURL(raw) {
    const u = new URL(raw);
    if (u.protocol !== 'https:' || u.hash) throw new Error('vivo 接口地址异常');
    const paths = u.hostname === 'passport.vivo.com.cn'
      ? ['/pass/QRCode/login/generateQRCode', '/pass/QRCode/login/checkQRCodeState',
        '/pass/QRCode/login/checkUserConfirm', '/v3/web/login/authorize']
      : u.hostname === 'joint.vivo.com.cn'
        ? ['/game-subaccount-login/', '/h5/union/get', '/h5/union/use', '/h5/account/realName']
        : [];
    if (!paths.includes(u.pathname)) throw new Error('vivo 接口路径未在白名单中');
    return u;
  }

  async function vivoDirectRequest(state, rawUrl, body) {
    const u = vivoDirectURL(rawUrl);
    const isPost = body !== undefined;
    const headers = { Accept: 'application/json, text/plain, */*' };
    if (isPost) headers['Content-Type'] = 'application/x-www-form-urlencoded';
    if (u.hostname === 'joint.vivo.com.cn') {
      headers.Referer = 'https://joint.vivo.com.cn/game-subaccount-login/?from=login';
    }
    return gmRequest(state, {
      url: u.href,
      method: isPost ? 'POST' : 'GET',
      headers,
      data: isPost ? new URLSearchParams(body).toString() : undefined,
      useJar: true
    });
  }

  async function vivoWebQRCall(state, name, values) {
    const timeStamp = Date.now();
    const envelope = await vivoCipher.webEnvelope({
      ...values,
      countryCode: 'CN',
      deviceType: 'pc',
      timeStamp,
      nounce: md5(String(timeStamp) + Math.floor(Math.random() * 1000)),
      locale: 'zh_CN',
      authcookie: 1,
      e: 3,
      msminv: '26060500'
    });
    const r = await vivoDirectRequest(state, 'https://passport.vivo.com.cn/pass/QRCode/login/' + name, envelope.body);
    if (r.status !== 200) throw new Error(`vivo 扫码接口异常 (HTTP ${r.status})`);
    let value;
    try { value = await envelope.decode(String(r.responseText || '').trim()); } catch (_) {
      throw new Error('vivo 扫码响应解密失败');
    }
    if (!value || !Number.isInteger(value.code)) throw new Error('vivo 扫码响应结构异常');
    return value;
  }

  async function vivoUnionCall(state, path, values, post = false, encrypted = true) {
    const cipher = vivoCipher.unionCipher();
    const params = encrypted
      ? { jvq_param: await cipher.encrypt(new URLSearchParams(values).toString()) }
      : values;
    const base = 'https://joint.vivo.com.cn' + path;
    const r = await vivoDirectRequest(state, post ? base : base + '?' + new URLSearchParams(params).toString(), post ? params : undefined);
    if (r.status !== 200) throw new Error(`vivo 小号接口异常 (HTTP ${r.status})`);
    const rawText = String(r.responseText || '').trim();
    let value;
    try { value = JSON.parse(rawText); } catch (_) {
      try { value = JSON.parse(await cipher.decrypt(rawText)); } catch (__) {
        throw new Error('vivo 小号响应解密失败');
      }
    }
    if (!value || typeof value !== 'object' || Number(value.code) !== 0) {
      const code = value && value.code !== undefined ? value.code : 'UNKNOWN';
      if (Number(code) === 601 || Number(code) === 602) {
        throw new Error('请先在 vivo 官方客户端完成实名认证。');
      }
      throw new Error(`vivo 小号服务拒绝请求 (code=${code})`);
    }
    return value;
  }

  async function startVivoQRLogin(cfg, ui, expected = null) {
    if (expected && !expected.id.startsWith('sub:')) {
      throw new Error('旧版记录无法核对小号，请使用「vivo 扫码登录」或「vivo 网页登录」。');
    }
    const state = createState(ui);
    const startedAt = Date.now();
    ui.setStatus('正在获取 vivo 官方登录二维码…');
    ui.log('1/4 请求 vivo 官方扫码登录二维码…');

    const gen = await vivoWebQRCall(state, 'generateQRCode', { QRCodeScene: 'pcLogin' });
    if (gen.code !== 0 || !gen.data?.scanCodeNum) {
      throw new Error(`获取 vivo 二维码失败 (code=${gen.code})`);
    }
    const scanCodeNum = String(gen.data.scanCodeNum).trim();
    if (!/^VIVO_ACCOUNT:[A-Za-z\d+/_-]+={0,2}$/.test(scanCodeNum) || scanCodeNum.length > 2048) {
      throw new Error('vivo 二维码内容异常');
    }
    const matrix = encodeQRMatrix(scanCodeNum, { ecc: 'M' });
    if (!matrix) throw new Error('生成 vivo 二维码图像失败');
    state.qrUrl = createQrSvgUrl(matrix);
    ui.showQR(state.qrUrl, '请用 vivo 手机扫码并确认');
    ui.setStatus('请使用 vivo 手机（系统设置/账号中心/游戏中心）扫码确认…');

    let scannedOpenId = '';
    while (!state.cancelled) {
      if (Date.now() - startedAt > 300000) throw new Error('vivo 扫码登录超时，请重试。');
      const poll = await vivoWebQRCall(
        state,
        scannedOpenId ? 'checkUserConfirm' : 'checkQRCodeState',
        scannedOpenId ? { scanCodeNum, rememberMe: false, clientId: '67' } : { scanCodeNum }
      );
      if (poll.code === 15015 || poll.code === 15021) {
        await sleepWithCancel(state, 2000);
        continue;
      }
      if (poll.code === 15016) throw new Error('vivo 二维码已过期，请重新扫码。');
      if (poll.code === 15022) throw makeCancelledError('已在手机端取消 vivo 扫码登录。');
      if (poll.code !== 0 || !poll.data?.openid) {
        throw new Error(`vivo 扫码状态异常 (code=${poll.code})`);
      }
      const openid = String(poll.data.openid);
      if (!scannedOpenId) {
        scannedOpenId = openid;
        ui.setStatus('已扫码，请在手机端点击确认登录…');
        ui.log('2/4 vivo 二维码已扫描，等待手机端确认…');
      } else {
        if (openid !== scannedOpenId) throw new Error('vivo 扫码账号不一致，已停止登录。');
        break;
      }
    }
    if (state.cancelled) throw makeCancelledError();
    ui.hideQR();

    ui.setStatus('扫码确认成功，正在获取 vivo 小号列表…');
    ui.log('3/4 同步 vivo 联合登录授权并读取 OL 小号列表…');
    const target = 'https://joint.vivo.com.cn/game-subaccount-login/?from=login';
    let authUrl = 'https://passport.vivo.com.cn/v3/web/login/authorize?' +
      new URLSearchParams({ client_id: '67', redirect_uri: target }).toString();
    let authorized = false;
    for (let hop = 0; hop < 6; hop += 1) {
      const u = vivoDirectURL(authUrl);
      const isPassport = u.hostname === 'passport.vivo.com.cn' && u.pathname === '/v3/web/login/authorize';
      if (!isPassport) {
        const oid = u.searchParams.get('openid');
        if (u.hostname !== 'joint.vivo.com.cn' || u.pathname !== '/game-subaccount-login/' || (oid && oid !== scannedOpenId)) {
          throw new Error('vivo 授权跳转地址异常');
        }
      }
      const r = await vivoDirectRequest(state, u.href);
      if (r.status >= 300 && r.status < 400) {
        const loc = responseHeader(r.responseHeaders, 'location');
        if (!loc) throw new Error('vivo 授权跳转缺少 Location');
        authUrl = vivoDirectURL(new URL(loc, u.href).href).href;
      } else if (r.status === 200 && u.hostname === 'joint.vivo.com.cn') {
        authorized = true;
        break;
      } else {
        throw new Error(`vivo 授权未完成 (HTTP ${r.status})`);
      }
    }
    if (!authorized) throw new Error('vivo 授权跳转次数超限');

    const pkgValues = { gamePackage: cfg.vivoGamePackage };
    const accountRes = await vivoUnionCall(state, '/h5/union/get', pkgValues);
    const realNameRes = await vivoUnionCall(state, '/h5/account/realName', pkgValues, false, false);
    if (realNameRes.data?.accountRealName !== true) {
      throw new Error('请先在 vivo 官方客户端完成实名认证。');
    }
    const roster = vivoRoster(accountRes);
    if (roster.error) throw new Error(roster.error);

    let chosenSubId = '';
    if (expected) {
      for (const [subId, prof] of roster.profiles.entries()) {
        if (prof.id === expected.id) {
          chosenSubId = subId;
          break;
        }
      }
      if (!chosenSubId) {
        throw new Error('当前扫码账号下未找到原 vivo 小号，已停止登录。要换号，请使用「添加 vivo 小号」或「扫码登录」。');
      }
    } else if (roster.profiles.size > 1) {
      const entries = Array.from(roster.profiles.entries()).map(([subId, profile]) => ({ subId, profile }));
      chosenSubId = await ui.chooseVivoSubAccount(entries, state, startedAt);
    } else {
      chosenSubId = roster.profiles.keys().next().value || '';
    }

    const selection = vivoSelection(roster, chosenSubId);
    if (selection.error) throw new Error(selection.error);

    ui.setStatus('正在向 vivo 申请 OL 渠道一次性票据…');
    ui.log('4/4 已选定 vivo 小号，正在换取 OL 票据…');
    const used = await vivoUnionCall(state, '/h5/union/use', {
      ...pkgValues,
      subOpenId: chosenSubId,
      ...(accountRes.extraInfo ? { extraInfo: accountRes.extraInfo } : {})
    }, true);
    if (vivoUseBlocked(used)) {
      throw new Error('请先在 vivo 官方客户端完成身份验证。');
    }
    const openToken = vivoOpenToken(used.data);
    if (!openToken) throw new Error('vivo 未返回有效的登录票据，请重新扫码。');

    const profile = checkVivoProfile({
      channel: 'vivo',
      at: Date.now(),
      profile: selection.profile,
      multiple: selection.multiple
    }, expected, startedAt);
    if (state.cancelled || Date.now() - startedAt > 300000) throw makeCancelledError('本次登录已取消或超时。');
    state.vivoProfile = profile;
    await exchangeVivoViaGssdk(cfg, ui, state, {
      subOpenId: chosenSubId,
      openToken,
      nickName: profile.nickName || profile.role || ''
    });
    if (state.cancelled) return;
    upsertAccount(profile);
    ui.refreshAccounts();
  }

  // ---------- 华为渠道登录链路（官方 OAuth -> com.huawei.apps.100061571:/oauth2redirect 拦截 -> token/userinfo -> ol-sdk-login/huawei/app/login） ----------
  function decodeJwtPayload(jwt) {
    try {
      const parts = String(jwt || '').split('.');
      if (parts.length < 2) return null;
      const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
      const bin = b64decode(padded);
      return JSON.parse(new TextDecoder('utf-8').decode(bin));
    } catch (_) {
      return null;
    }
  }

  function toBase64Url(bytes) {
    return b64encode(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  async function createPkcePair() {
    const verifier = toBase64Url(crypto.getRandomValues(new Uint8Array(48)));
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    const challenge = toBase64Url(new Uint8Array(digest));
    return { verifier, challenge };
  }

  async function startHuaweiOfficialWebLogin(cfg, ui) {
    const state = createState(ui);
    const pkce = await createPkcePair();
    try { GM_deleteValue(CALLBACK_BRIDGE_KEY); } catch (_) {
      try { GM_setValue(CALLBACK_BRIDGE_KEY, ''); } catch (__) {}
    }
    try {
      GM_setValue(PENDING_AUTH_KEY, JSON.stringify({
        channel: 'huawei',
        state: state.stateToken,
        at: Date.now()
      }));
    } catch (_) {}

    const authUrl = queryURL('https://oauth-login.cloud.huawei.com/oauth2/v3/authorize', {
      response_type: 'code',
      client_id: cfg.huaweiClientId,
      redirect_uri: cfg.huaweiRedirectUri,
      scope: 'openid profile',
      state: state.stateToken,
      code_challenge: pkce.challenge,
      code_challenge_method: 'S256'
    });
    ui.setStatus('已打开华为官方授权窗口，支持密码/短信/扫码登录…');
    ui.log('1/3 打开华为官方 OAuth 授权页 (oauth-login.cloud.huawei.com, PKCE S256)…');
    const popup = window.open(authUrl, 'sgs-ol-huawei-oauth', 'width=520,height=700');
    if (!popup) {
      clearPendingAuth(state.stateToken);
      throw new Error('弹窗被浏览器拦截，请允许 web.sanguosha.com 弹出窗口后重试');
    }

    const msg = await waitPopupCallback(state, popup, {
      channel: 'huawei',
      closedMessage: '已关闭华为授权窗口',
      timeoutMessage: '等待华为官方授权超时'
    });
    if (!msg.code) throw new Error('华为授权未返回 code: ' + (msg.error || '已拒绝'));

    await finishHuaweiOAuthCode(cfg, ui, state, String(msg.code), pkce.verifier);
  }

  const HUAWEI_QR_AUTH = 'https://oauth-login-drcn.platform.dbankcloud.com';
  const HUAWEI_QR_HOSTS = new Set([
    'oauth-login-drcn.platform.dbankcloud.com',
    'oauth-login.cloud.huawei.com',
    'oauth-login1.cloud.huawei.com',
    'id1.cloud.huawei.com'
  ]);

  function decodeHtmlEntities(value) {
    if (typeof value !== 'string') return value;
    if (value.length > 131072) throw new Error('华为配置内容过长');
    return value.replace(/&(?:#(x[\da-f]+|\d+)|amp|quot|apos|lt|gt);/gi, (whole, n) => {
      if (n) {
        const cp = /^x/i.test(n) ? parseInt(n.slice(1), 16) : Number(n);
        return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : whole;
      }
      return { '&amp;': '&', '&quot;': '"', '&apos;': "'", '&lt;': '<', '&gt;': '>' }[whole.toLowerCase()];
    });
  }

  function huaweiQrURL(raw) {
    let u;
    try { u = new URL(String(raw)); } catch (_) { throw new Error('华为接口地址无效'); }
    if (u.protocol !== 'https:' || !HUAWEI_QR_HOSTS.has(u.hostname) || u.hash) {
      throw new Error('华为接口域名未在白名单中');
    }
    const paths = u.hostname === 'id1.cloud.huawei.com'
      ? ['/DimensionalCode/getqrInfo', '/DimensionalCode/async', '/qrcode/login.jsp',
        '/CAS/remoteLogin', '/CAS/portal/loginAuth.html',
        '/CAS/IDM_W/ajaxHandler/jsRemoteLogin', '/CAS/IDM_W/ajaxHandler/codeRemoteLogin']
      : ['/oauth2/v3/authorize', '/oauth2/v3/loginCallback', '/oauth2/ajax/getLoginWay',
        '/oauth2/ajax/login', '/oauth2/ajax/authorizeConfirm', '/oauth2/v3/token'];
    if (!paths.includes(u.pathname)) throw new Error('华为接口路径未在白名单中');
    return u;
  }

  async function huaweiQrPost(state, rawUrl, bodyObj, fromLoginAuth = false) {
    const u = huaweiQrURL(rawUrl);
    const res = await gmRequest(state, {
      url: u.href,
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        Origin: HUAWEI_QR_AUTH,
        Referer: HUAWEI_QR_AUTH + '/oauth2/v3/authorize',
        interfaceVersion: 'v3',
        fromLoginAuth: String(fromLoginAuth)
      },
      data: new URLSearchParams(bodyObj).toString(),
      timeout: 35000,
      useJar: true
    });
    if (res.status !== 200) throw new Error(`华为扫码接口异常 (HTTP ${res.status})`);
    let parsed;
    try { parsed = JSON.parse(res.responseText || '{}'); } catch (_) {
      throw new Error('华为扫码接口返回非 JSON 数据');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('华为扫码接口返回格式异常');
    }
    return parsed;
  }

  function huaweiCasBody(si, hwCfg, codeLogin = false) {
    const body = { pageToken: si.pageToken, pageTokenKey: si.pageTokenKey };
    const keys = ['loginUrl', 'clientID', 'reqClientType', 'loginChannel', 'lang', 'service', 'localStorageID', 'state', 'terminalType'];
    if (!codeLogin) keys.push('themeName', 'countryCode', 'scope', 'quickAuth');
    for (const k of keys) {
      if (hwCfg[k] !== undefined) body[k] = hwCfg[k];
    }
    if (!codeLogin) {
      body.jsSiteID = hwCfg.currentSiteID;
      body.notAuthTypeRemoteLogin = 'true';
    }
    body.languageCode = hwCfg.lang;
    return body;
  }

  function huaweiCallbackParams(rawUrl, expected) {
    const u = huaweiQrURL(rawUrl);
    if (u.hostname === 'id1.cloud.huawei.com' || u.pathname !== '/oauth2/v3/loginCallback') {
      throw new Error('华为 OAuth 回调地址异常');
    }
    const p = uniqueParams(u.search.slice(1));
    if (p.client_id !== expected.clientId || p.redirect_uri !== expected.redirectUri ||
        p.state !== expected.state || p.nonce !== expected.nonce ||
        p.response_type !== 'code' || p.code_challenge_method !== 'S256' ||
        p.code_challenge !== expected.challenge || p.scope !== 'openid profile') {
      throw new Error('华为 OAuth 回调参数校验不匹配');
    }
    return p;
  }

  async function startHuaweiQRLogin(cfg, ui) {
    const state = createState(ui);
    const pkce = await createPkcePair();
    const nonce = randomHex(16);
    const startedAt = Date.now();
    const expected = {
      clientId: cfg.huaweiClientId,
      redirectUri: cfg.huaweiRedirectUri,
      state: state.stateToken,
      nonce,
      challenge: pkce.challenge
    };

    ui.setStatus('正在获取华为官方登录二维码…');
    ui.log('1/4 请求华为官方 OAuth/CAS 扫码会话…');
    const loginWay = await huaweiQrPost(state, HUAWEI_QR_AUTH + '/oauth2/ajax/getLoginWay', {
      access_type: 'offline',
      response_type: 'code',
      client_id: cfg.huaweiClientId,
      ui_locales: 'zh-CN',
      redirect_uri: cfg.huaweiRedirectUri,
      state: state.stateToken,
      scope: 'openid profile',
      nonce,
      include_granted_scopes: 'true',
      code_challenge_method: 'S256',
      code_challenge: pkce.challenge
    });
    if (loginWay.isSuccess !== 'true' || loginWay.loginInteractInfo?.loginType !== 'CAS_JS_SDK') {
      throw new Error('华为当前未提供扫码登录方式，请改用「华为网页登录」。');
    }

    const si = loginWay.loginInteractInfo.cas?.casJsSdkInfo;
    const cVersion = loginWay.loginInteractInfo.cas?.casJsSdkAdditionInfo?.cVersion || '';
    if (!si?.pageToken || !si?.pageTokenKey || !si?.hwidConfig) {
      throw new Error('华为扫码配置缺失');
    }
    let rawCfg;
    try { rawCfg = JSON.parse(decodeURIComponent(si.hwidConfig)); } catch (_) {
      throw new Error('华为扫码配置解析失败');
    }
    const hwCfg = Object.fromEntries(
      Object.entries(rawCfg).map(([k, v]) => [k, typeof v === 'string' ? decodeHtmlEntities(v) : v])
    );
    if (!hwCfg.localStorageID || !hwCfg.cookieVersion || !hwCfg.service || !hwCfg.getqrContent || !hwCfg.asyncURL) {
      throw new Error('华为扫码参数不完整');
    }
    if (hwCfg.clientID !== cfg.huaweiClientId || hwCfg.localHttpsAjaxPath !== 'https://id1.cloud.huawei.com/CAS/IDM_W') {
      throw new Error('华为应用配置校验未通过');
    }
    huaweiCallbackParams(hwCfg.service, expected);

    const casCall = async (name, body) => {
      const url = queryURL(`${hwCfg.localHttpsAjaxPath}/ajaxHandler/${name}`, {
        cVersion: hwCfg.cookieVersion,
        reflushCode: String(Math.random())
      });
      const res = await huaweiQrPost(state, url, body);
      if (res.localStorageID) hwCfg.localStorageID = decodeHtmlEntities(res.localStorageID);
      return res;
    };

    const initCas = await casCall('jsRemoteLogin', huaweiCasBody(si, hwCfg, false));
    if (String(initCas.errorCode) !== '10006003') {
      throw new Error(`华为扫码会话初始化异常 (code=${initCas.errorCode || 'UNKNOWN'})`);
    }

    const qUrl = huaweiQrURL(hwCfg.getqrContent);
    const pollUrl = huaweiQrURL(hwCfg.asyncURL);
    if (qUrl.hostname !== 'id1.cloud.huawei.com' || qUrl.pathname !== '/DimensionalCode/getqrInfo' ||
        pollUrl.hostname !== 'id1.cloud.huawei.com' || pollUrl.pathname !== '/DimensionalCode/async') {
      throw new Error('华为二维码接口地址异常');
    }
    const qrInfo = await huaweiQrPost(state, qUrl.origin + qUrl.pathname, uniqueParams(qUrl.search.slice(1)));
    if (!qrInfo.content || !qrInfo.qrToken) throw new Error('获取华为二维码失败');
    const qrLink = huaweiQrURL(qrInfo.content);
    const qrParams = uniqueParams(qrLink.search.slice(1));
    if (qrLink.hostname !== 'id1.cloud.huawei.com' || qrLink.pathname !== '/qrcode/login.jsp' ||
        !qrParams.qRCode || qrParams.qRCode.length > 2048) {
      throw new Error('华为二维码内容校验失败');
    }
    const qrCodeRaw = (/[?&]qRCode=([^&]*)/.exec(qrInfo.content) || [])[1] || qrParams.qRCode;

    const matrix = encodeQRMatrix(qrInfo.content, { ecc: 'M' });
    if (!matrix) throw new Error('生成华为二维码图像失败');
    state.qrUrl = createQrSvgUrl(matrix);
    ui.showQR(state.qrUrl, '请用华为手机（设置/华为账号）扫码并确认');
    ui.setStatus('请使用华为手机扫码并确认登录…');
    ui.log('2/4 华为二维码已生成，等待扫码确认…');

    let pollResult = null;
    let scannedNotified = false;
    while (!state.cancelled) {
      if (Date.now() - startedAt > 300000) throw new Error('华为扫码登录超时，请重试。');
      const poll = await huaweiQrPost(state, pollUrl.href, { qrToken: qrInfo.qrToken });
      const code = String(poll.resultCode);
      if (code === '0') {
        pollResult = poll;
        break;
      }
      if (code === '103000201') throw new Error('华为二维码已过期，请重新扫码。');
      if (code === '103000202' && !scannedNotified) {
        scannedNotified = true;
        ui.setStatus('已扫码，请在手机端点击确认登录…');
        ui.log('华为二维码已扫描，等待手机端确认…');
      } else if (code !== '103000200' && code !== '103000202') {
        throw new Error(`华为扫码登录未完成 (code=${code})`);
      }
      await sleepWithCancel(state, 2000);
    }
    if (state.cancelled || !pollResult) throw makeCancelledError();
    ui.hideQR();

    ui.setStatus('扫码确认成功，正在换取华为授权码…');
    ui.log('3/4 扫码已确认，正在完成 CAS 回调与 OAuth 授权…');
    if (!pollResult.userID || !pollResult.code || !pollResult.userAccount) {
      throw new Error('华为扫码确认结果缺少必要字段');
    }
    const codeBody = {
      ...huaweiCasBody(si, hwCfg, true),
      appID: 'com.huawei.hwidweb',
      qrCode: qrCodeRaw
    };
    for (const k of ['userID', 'siteID', 'accountType', 'code', 'userAccount', 'opType']) {
      if (pollResult[k] !== undefined) codeBody[k] = pollResult[k];
    }
    let casRes = await casCall('codeRemoteLogin', codeBody);
    if (String(casRes.isSuccess) !== '1' || !casRes.callbackURL) {
      throw new Error('华为 CAS 登录确认失败');
    }
    let cbUrl = decodeHtmlEntities(casRes.callbackURL);
    const cbParsed = huaweiQrURL(cbUrl);
    if (cbParsed.hostname === 'id1.cloud.huawei.com' && cbParsed.pathname === '/CAS/remoteLogin') {
      casRes = await casCall('jsRemoteLogin', huaweiCasBody(si, hwCfg, false));
      if (String(casRes.isSuccess) !== '1' || !casRes.callbackURL) {
        throw new Error('华为 CAS 二次回调失败');
      }
      cbUrl = decodeHtmlEntities(casRes.callbackURL);
    }

    const cbParams = huaweiCallbackParams(cbUrl, expected);
    let authRes = await huaweiQrPost(state, HUAWEI_QR_AUTH + '/oauth2/ajax/login', cbParams, true);
    if (authRes.isSuccess !== 'true') {
      throw new Error('华为 OAuth 授权未通过，请改用「华为网页登录」。');
    }
    if (!authRes.code) {
      const sig = authRes.signatureInfo;
      const scopes = authRes.scopeInfo;
      if (!sig || !scopes || sig.client_id !== cfg.huaweiClientId || sig.redirect_uri !== cfg.huaweiRedirectUri ||
          sig.state !== state.stateToken || !Object.keys(scopes).length ||
          !Object.keys(scopes).every(k => k === 'openid' || k === 'profile')) {
        throw new Error('华为需要额外的权限确认，请改用「华为网页登录」。');
      }
      authRes = await huaweiQrPost(state, HUAWEI_QR_AUTH + '/oauth2/ajax/authorizeConfirm', {
        ...sig,
        ...(cVersion ? { cVersion } : {}),
        authorize_scope: Object.keys(scopes).join(' '),
        pageToken: si.pageToken
      });
    }
    if (!authRes.code) throw new Error('华为扫码授权未返回授权码');

    let redirectObj;
    try { redirectObj = new URL(String(authRes.code)); } catch (_) {
      throw new Error('华为授权回调地址格式异常');
    }
    if (redirectObj.protocol !== `com.huawei.apps.${cfg.huaweiClientId}:` ||
        redirectObj.pathname !== '/oauth2redirect') {
      throw new Error('华为授权回调协议不匹配');
    }
    const redirectParams = uniqueParams(redirectObj.search.slice(1));
    if (redirectParams.state !== state.stateToken || redirectParams.error || !redirectParams.code) {
      throw new Error('华为授权码校验失败: ' + (redirectParams.error || 'state 不匹配'));
    }

    await finishHuaweiOAuthCode(cfg, ui, state, redirectParams.code, pkce.verifier, HUAWEI_QR_AUTH + '/oauth2/v3/token');
  }

  async function finishHuaweiOAuthCode(cfg, ui, state, code, verifier, tokenUrl = 'https://oauth-login.cloud.huawei.com/oauth2/v3/token') {
    ui.setStatus('正在换取华为账号访问令牌…');
    ui.log('已获取华为授权码，调用 oauth2/v3/token (PKCE) 换票…');
    const tokenBody = new URLSearchParams({
      grant_type: 'authorization_code',
      code: String(code),
      client_id: cfg.huaweiClientId,
      redirect_uri: cfg.huaweiRedirectUri,
      code_verifier: verifier
    }).toString();

    const tokenRes = await gmRequest(state, {
      url: tokenUrl,
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      data: tokenBody
    });
    let tokenData = {};
    try { tokenData = JSON.parse(tokenRes.responseText || '{}'); } catch (_) {}
    ui.log(`huawei token HTTP ${tokenRes.status}: ${redact(tokenRes.responseText || '').slice(0, 260)}`);

    if (!tokenData.access_token) {
      const detail = tokenData.error_description || tokenData.error || `HTTP ${tokenRes.status}`;
      if (/invalid_grant|expired|invalid code/i.test(String(detail))) {
        throw makeAuthExpiredError(`华为授权码已失效: ${detail}`);
      }
      throw new Error(`华为 token 换票失败: ${detail}`);
    }

    const jwtPayload = decodeJwtPayload(tokenData.id_token);
    let openId = jwtPayload?.sub ? String(jwtPayload.sub).trim() : '';
    let unionId = '';
    let playerId = '';
    let hwUserId = '';
    let nickName = jwtPayload?.name || jwtPayload?.display_name || '';

    try {
      ui.setStatus('正在获取华为账号标识…');
      const infoRes = await gmRequest(state, {
        url: 'https://account.cloud.huawei.com/rest.php?nsp_svc=GOpen.User.getInfo',
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        data: new URLSearchParams({ access_token: tokenData.access_token }).toString()
      });
      const infoData = JSON.parse(infoRes.responseText || '{}');
      const idSummary = ['openID', 'unionID', 'userID']
        .filter(k => infoData && infoData[k])
        .map(k => `${k}=${maskId(infoData[k])}(len=${String(infoData[k]).length})`)
        .join(', ');
      ui.log(`huawei getInfo HTTP ${infoRes.status}: keys=[${Object.keys(infoData || {}).join(',')}] ${idSummary || redact(infoRes.responseText || '').slice(0, 180)}`);
      if (infoData && !infoData.error) {
        if (infoData.openID) openId = String(infoData.openID).trim();
        if (infoData.unionID) unionId = String(infoData.unionID).trim();
        if (infoData.userID) hwUserId = String(infoData.userID).trim();
        if (infoData.displayName) nickName = String(infoData.displayName).trim();
      }
    } catch (infoErr) {
      ui.log(`INFO: 读取华为用户信息失败，回退使用 id_token.sub (${infoErr?.message || infoErr})`);
    }

    // 调用游卡 GSSDK 聚合登录中台 (gssdk-api.dobest.cn/onesdk/login，与华为 APK sdk_config.data 一致)
    let gsUserId = '';
    try {
      ui.setStatus('正在向游卡 GSSDK 换取华为服用户标识…');
      const gsAppKey = '78MJnaFXPpHVHnhhF3qLzDx3XrWKWQj2';
      const gsExt = JSON.stringify({
        playerId: '',
        playerLevel: '0',
        playerSSign: '',
        ts: '',
        accessToken: String(tokenData.access_token || ''),
        unionId,
        openId,
        realNameStatus: 'true',
        isAdult: 'true',
        userAge: '18',
        channelVersion: ''
      });
      const gsSdkExt = JSON.stringify({
        deviceId: randomHex(16),
        appVersion: '3.9.9',
        appVersionCode: '399',
        osType: 'android',
        cpsid: '',
        sdkVersion: '2.47.0',
        channelVersion: ''
      });
      const gsParams = {
        appId: '205',
        channelId: '332',
        packageId: '',
        timestamp: String(Date.now()),
        extension: gsExt,
        sdkExtension: gsSdkExt
      };
      const gsSignRaw = Object.keys(gsParams).sort().map(k => `${k}=${gsParams[k]}`).join('') + gsAppKey;
      gsParams.sign = md5(gsSignRaw).toLowerCase();

      const gsLoginRes = await gmRequest(state, {
        url: 'https://gssdk-api.dobest.cn/onesdk/login',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        data: JSON.stringify(gsParams)
      });
      const gsLogin = JSON.parse(gsLoginRes.responseText || '{}');
      ui.log(`gssdk onesdk/login HTTP ${gsLoginRes.status}: ${redact(gsLoginRes.responseText || '').slice(0, 360)}`);
      const d = gsLogin && gsLogin.data && typeof gsLogin.data === 'object' ? gsLogin.data : null;
      if (Number(gsLogin?.code) === 0 && d) {
        const top = d.topData && typeof d.topData === 'object' ? d.topData : null;
        const any = d.anyData && typeof d.anyData === 'object' ? d.anyData : null;
        const openWrap = d.openData && typeof d.openData === 'object' ? d.openData : null;
        let openInner = null;
        if (openWrap && typeof openWrap.data === 'string') {
          try { openInner = JSON.parse(openWrap.data); } catch (_) {}
        } else if (openWrap && openWrap.data && typeof openWrap.data === 'object') {
          openInner = openWrap.data;
        }
        gsUserId = String(
          (top && (top.sdkUserID || top.userId)) ||
          (any && (any.aId || any.sndaId)) ||
          (openInner && (openInner.inputUserId || openInner.bfid)) ||
          d.sdkUserID || d.sdkUserId || d.channelUserId || d.userId || d.uid || ''
        ).trim();
        if (gsUserId) {
          ui.log(`gssdk 返回华为服账号标识: ${maskId(gsUserId)}(len=${gsUserId.length})`);
        }
      }
    } catch (gsLoginErr) {
      ui.log(`INFO: 调用 gssdk-api.dobest.cn/onesdk/login 异常 (${gsLoginErr?.message || gsLoginErr})`);
    }

    const candidates = [
      { kind: 'gssdk', val: gsUserId },
      { kind: 'playerId', val: playerId },
      { kind: 'unionID', val: unionId },
      { kind: 'userID', val: hwUserId },
      { kind: 'openID', val: openId }
    ].filter(c => c.val);
    const chosen = candidates.find(c => c.val.length <= 64) || candidates[0];
    const userId = chosen ? chosen.val : '';

    if (!userId) throw new Error('未能从华为授权结果中获取到账号 user_id / playerId / unionID');

    ui.log(`3/3 已获取华为账号标识 ${chosen.kind}=${maskId(userId)}(len=${userId.length})${nickName ? ` (${nickName})` : ''}，正在换取 OL 经典版凭证…`);
    upsertAccount({
      channel: 'huawei',
      userId,
      openId,
      unionId,
      accessToken: String(tokenData.access_token || ''),
      refreshToken: String(tokenData.refresh_token || ''),
      nickName
    });
    ui.refreshAccounts();

    await exchangeToOLClassic(cfg, ui, state, 'huawei', userId);
  }

  async function startWithHuaweiUserId(cfg, ui, rawUserId) {
    const userId = String(rawUserId || '').trim();
    if (!userId) throw new Error('请先输入华为 user_id / playerId');
    const state = createState(ui);
    await exchangeToOLClassic(cfg, ui, state, 'huawei', userId);
    upsertAccount({ channel: 'huawei', userId });
    ui.refreshAccounts();
  }

  // ---------- 荣耀渠道扫码直连链路（参考一将服协议：QR -> AccountServer XML -> silent_token -> GameCenter aggregate/login -> GSSDK -> ol-sdk-login/honor/app/login） ----------
  const HONOR_QR_ORIGIN = 'https://hnid-drcn.cloud.honor.com';
  const HONOR_QR_COMPAT_ORIGIN = 'https://hnid-drcn.cloud.hihonor.com';
  const HONOR_ACCOUNT_ORIGIN = 'https://hnid-drcn.platform.hihonorcloud.com';
  const HONOR_AUTH_ORIGIN = 'https://hnoauth-login.cloud.hihonor.com';
  const HONOR_AUTH_LOGIN_ORIGIN = 'https://hnoauth-login-drcn.cloud.honor.com';
  const HONOR_AUTHORIZE_ORIGIN = 'https://login.platform.hihonorcloud.com';
  const HONOR_GAME_ORIGIN = 'https://gamecenter-api-drcn.hispace.hihonorcloud.com';
  const HONOR_QR_HOSTS = new Set([HONOR_QR_ORIGIN, HONOR_QR_COMPAT_ORIGIN].map(raw => new URL(raw).hostname));
  const HONOR_HOSTS = new Set([
    ...HONOR_QR_HOSTS,
    new URL(HONOR_ACCOUNT_ORIGIN).hostname,
    new URL(HONOR_AUTH_ORIGIN).hostname,
    new URL(HONOR_AUTH_LOGIN_ORIGIN).hostname,
    new URL(HONOR_AUTHORIZE_ORIGIN).hostname,
    new URL(HONOR_GAME_ORIGIN).hostname
  ]);

  function honorURL(raw) {
    let u;
    try { u = new URL(String(raw)); } catch (_) { throw new Error('荣耀接口地址无效'); }
    if (u.protocol !== 'https:' || !HONOR_HOSTS.has(u.hostname) || u.hash) {
      throw new Error('荣耀接口域名未在白名单中');
    }
    const paths = u.origin === HONOR_AUTH_ORIGIN ? ['/oauth2/v3/silent_token']
      : u.origin === HONOR_AUTH_LOGIN_ORIGIN ? ['/oauth2/v3/login']
        : u.origin === HONOR_AUTHORIZE_ORIGIN ? ['/oauth2/v3/authorize']
          : u.origin === HONOR_ACCOUNT_ORIGIN ? ['/AccountServer/IDM/loginByQrCode']
            : u.origin === HONOR_GAME_ORIGIN ? ['/game/union/sdk/v1/aggregate/login']
              : HONOR_QR_HOSTS.has(u.hostname) ? ['/DimensionalCode/getqrInfo', '/DimensionalCode/async', '/qrcode/login.jsp'] : [];
    if (!paths.includes(u.pathname)) throw new Error('荣耀接口路径未在白名单中');
    return u;
  }

  function honorUniqueParams(search) {
    const out = {};
    for (const [k, v] of new URLSearchParams(search)) {
      if (Object.prototype.hasOwnProperty.call(out, k)) throw new Error('荣耀二维码参数存在重复字段');
      out[k] = v;
    }
    return out;
  }

  function honorDecodeXmlText(value) {
    if (typeof value !== 'string' || value.length > 131072) throw new Error('荣耀账号响应格式异常');
    return value.replace(/&(?:#(x[\da-f]+|\d+)|amp|quot|apos|lt|gt);/gi, (whole, n) => {
      if (n) {
        const cp = /^x/i.test(n) ? parseInt(n.slice(1), 16) : Number(n);
        return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : whole;
      }
      return { '&amp;': '&', '&quot;': '"', '&apos;': "'", '&lt;': '<', '&gt;': '>' }[whole.toLowerCase()];
    });
  }

  function honorBuildXML(values) {
    return Object.entries(values).map(([key, value]) => {
      if (!/^[a-zA-Z][a-zA-Z0-9]*$/.test(key)) throw new Error('荣耀请求 XML 字段名异常');
      if ((typeof value !== 'string' && typeof value !== 'number') || String(value).length > 131072) {
        throw new Error('荣耀请求 XML 字段值异常');
      }
      const text = String(value).replace(/[&<>"']/g, c =>
        ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
      return `<${key}>${text}</${key}>`;
    }).join('');
  }

  function honorParseLoginXML(xml, owner) {
    if (typeof xml !== 'string' || xml.length > 131072 || /<!/.test(xml)) {
      throw new Error('荣耀账号服务返回了无效的 XML 响应');
    }
    const root = /^\s*(?:<\?xml[^?]*\?>\s*)?<result\s+resultCode="(\d+)">([\s\S]*)<\/result>\s*$/.exec(xml);
    if (!root) throw new Error('荣耀账号服务响应结构异常');
    if (root[1] !== '0') throw new Error(`荣耀账号登录被拒 (resultCode=${root[1]})`);
    const body = /^\s*<LoginByQrCodeRsp>([\s\S]*)<\/LoginByQrCodeRsp>\s*$/.exec(root[2]);
    if (!body) throw new Error('荣耀账号响应缺少 LoginByQrCodeRsp');
    const readField = key => {
      const matches = [...body[1].matchAll(new RegExp(`<${key}>([^<]*)</${key}>`, 'g'))];
      if (matches.length !== 1 || !matches[0][1]) throw new Error(`荣耀账号响应缺少唯一 ${key} 字段`);
      return honorDecodeXmlText(matches[0][1]);
    };
    if (readField('userID') !== owner) throw new Error('荣耀扫码账号与响应 userID 不一致，已中止登录');
    return readField('serviceToken');
  }

  async function honorRequest(state, rawUrl, body, { jsonBody = false, rawBody = false, headers = {}, useJar = true } = {}) {
    const u = honorURL(rawUrl);
    const reqHeaders = {
      ...(jsonBody ? { 'Content-Type': 'application/json', apkVer: '20014301', 'Area-Id': 'CN', 'sdk-version': '2.0.14.301' }
        : rawBody ? {} : { 'Content-Type': 'application/x-www-form-urlencoded' }),
      ...headers
    };
    const data = body === undefined ? undefined
      : rawBody ? String(body)
        : jsonBody ? JSON.stringify(body)
          : new URLSearchParams(body).toString();
    return gmRequest(state, {
      url: u.href,
      method: body === undefined ? 'GET' : 'POST',
      headers: reqHeaders,
      data,
      timeout: 35000,
      useJar
    });
  }

  async function honorJSON(state, rawUrl, body, opts = {}) {
    const res = await honorRequest(state, rawUrl, body, opts);
    if (res.status !== 200) throw new Error(`荣耀接口返回 HTTP ${res.status}`);
    let parsed;
    try { parsed = JSON.parse(res.responseText || ''); } catch (_) { throw new Error('荣耀接口返回了无效 JSON'); }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('荣耀接口响应格式异常');
    return parsed;
  }

  async function sha256Hex(text) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text)));
    return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
  }

  function extractHeaderValue(rawHeaders, name) {
    const target = String(name || '').toLowerCase() + ':';
    for (const line of String(rawHeaders || '').split(/\r?\n/)) {
      if (line.toLowerCase().startsWith(target)) return line.slice(target.length).trim();
    }
    return '';
  }

  function parseHtmlHiddenInputs(html) {
    const fields = {};
    const re = /<input\b[^>]*>/gi;
    let m;
    while ((m = re.exec(String(html || '')))) {
      const tag = m[0];
      const nameMatch = /\bname\s*=\s*["']([^"']+)["']/i.exec(tag);
      if (!nameMatch) continue;
      const valMatch = /\bvalue\s*=\s*["']([^"']*)["']/i.exec(tag);
      fields[nameMatch[1]] = valMatch ? honorDecodeXmlText(valMatch[1]) : '';
    }
    return fields;
  }

  function extractHonorRedirectCode(rawUrl, expectedState) {
    const normalized = String(rawUrl || '').trim();
    if (!/^(?:honorid:\/\/redirect_url|com\.hihonor\.apps\.\d+:\/oauth2redirect)\?/i.test(normalized)) return '';
    const q = normalized.slice(normalized.indexOf('?') + 1);
    const sp = new URLSearchParams(q);
    if (expectedState && sp.get('state') && sp.get('state') !== expectedState) {
      throw new Error('荣耀授权回调 state 不匹配');
    }
    return (sp.get('code') || '').trim();
  }

  async function honorAuthorizeWithServiceToken(state, cfg, ui, { derivedService, device, siteId, scope }) {
    const authState = randomHex(12);
    const authUrl = queryURL(HONOR_AUTHORIZE_ORIGIN + '/oauth2/v3/authorize', {
      response_type: 'code',
      client_id: cfg.honorAppId,
      redirect_uri: 'honorid://redirect_url',
      scope,
      access_type: 'offline',
      state: authState
    });
    ui.log(`尝试通过荣耀 OAuth authorize 换取授权码 (scope=${scope})…`);
    const pageRes = await honorRequest(state, authUrl, undefined, { useJar: true });
    if (pageRes.status !== 200) throw new Error(`荣耀 OAuth 授权页返回 HTTP ${pageRes.status}`);
    const fields = parseHtmlHiddenInputs(pageRes.responseText || '');
    if (!fields.flowID || !fields.v) {
      throw new Error('荣耀 OAuth 授权页缺少必要表单字段');
    }
    fields.sso_st = derivedService;
    fields.package_name = cfg.honorPackageName;
    fields.device_type = '9';
    fields.device_id = device;
    if (siteId) fields.siteID = siteId;
    else delete fields.siteID;

    const loginRes = await honorRequest(state, HONOR_AUTH_LOGIN_ORIGIN + '/oauth2/v3/login', fields, {
      useJar: true,
      headers: {
        Origin: HONOR_AUTHORIZE_ORIGIN,
        Referer: authUrl
      }
    });
    const loc = extractHeaderValue(loginRes.responseHeaders, 'location');
    if (loc) {
      const code = extractHonorRedirectCode(loc, authState);
      if (code) return code;
    }
    const text = String(loginRes.responseText || '');
    const inlineMatch = /(?:honorid:\/\/redirect_url|com\.hihonor\.apps\.\d+:\/oauth2redirect)\?[^\s"'<>]+/i.exec(text);
    if (inlineMatch) {
      const code = extractHonorRedirectCode(inlineMatch[0], authState);
      if (code) return code;
    }
    ui.log(`INFO: 荣耀 authorize/login HTTP ${loginRes.status}${loc ? ` Location=${redact(loc).slice(0, 140)}` : ''}`);
    return '';
  }

  async function startHonorQRLogin(cfg, ui) {
    const state = createState(ui);
    const device = randomHex(16);
    const appId = cfg.honorAppId;
    const pkgName = cfg.honorPackageName;

    ui.setStatus('正在向荣耀服务器申请登录二维码…');
    ui.log('1/5 申请荣耀扫码二维码 (hnid-drcn.cloud.honor.com/DimensionalCode/getqrInfo)…');
    const qrInfo = await honorJSON(state, HONOR_QR_ORIGIN + '/DimensionalCode/getqrInfo', {
      version: '60101',
      appID: 'com.hihonor.id',
      loginChannel: '7000700',
      reqClientType: '701',
      confirmFlag: '1',
      lang: 'zh-CN'
    });
    const qrContent = typeof qrInfo.content === 'string' ? qrInfo.content.trim() : '';
    const qrToken = typeof qrInfo.qrToken === 'string' ? qrInfo.qrToken.trim() : '';
    if (!qrContent || !qrToken || qrContent.length > 8192) {
      throw new Error('荣耀服务器未返回有效的二维码内容');
    }
    const qrLink = honorURL(qrContent);
    const qp = honorUniqueParams(qrLink.search.slice(1));
    if (!HONOR_QR_HOSTS.has(qrLink.hostname) || qrLink.pathname !== '/qrcode/login.jsp' ||
        qp.reqClientType !== '701' || qp.qrSiteID !== '1' || qp.loginChannel !== '7000700' ||
        !qp.qRCode || qp.qRCode.length > 4096) {
      throw new Error('荣耀二维码参数校验未通过');
    }

    const matrix = encodeQRMatrix(qrContent, { ecc: 'M' });
    if (!matrix) throw new Error('荣耀登录二维码生成失败');
    if (state.qrUrl) URL.revokeObjectURL(state.qrUrl);
    state.qrUrl = createQrSvgUrl(matrix);
    ui.showQR(state.qrUrl, '请用荣耀手机（设置/荣耀账号）扫码并确认');
    ui.setStatus('请用荣耀手机扫码并在手机上点击确认…');
    ui.log('二维码已生成，开始轮询荣耀扫码状态…');

    let pollRes = null;
    const deadline = Date.now() + 180000;
    while (!state.cancelled && Date.now() < deadline) {
      pollRes = await honorJSON(state, HONOR_QR_ORIGIN + '/DimensionalCode/async', { qrToken });
      const code = String(pollRes.resultCode ?? '');
      if (code === '0') break;
      if (code === '103000201') throw new Error('荣耀登录二维码已过期，请重新点击扫码登录');
      if (code === '103000202') {
        ui.setStatus('已扫码，请在荣耀手机上点击确认登录…');
      } else if (code !== '103000200') {
        throw new Error(`荣耀扫码被拒绝或已取消 (code=${code})`);
      }
      await sleepWithCancel(state, 2000);
    }
    if (state.cancelled) throw makeCancelledError();
    if (!pollRes || String(pollRes.resultCode) !== '0') throw new Error('等待荣耀扫码确认超时');

    ui.hideQR();
    const owner = typeof pollRes.userID === 'string' || typeof pollRes.userID === 'number' ? String(pollRes.userID).trim() : '';
    const scanCode = typeof pollRes.code === 'string' ? pollRes.code.trim() : '';
    const accountType = typeof pollRes.accountType === 'string' || typeof pollRes.accountType === 'number' ? String(pollRes.accountType).trim() : '';
    if (!owner || !scanCode || !accountType) throw new Error('荣耀扫码确认结果缺少必要字段');
    if (String(pollRes.siteID) !== qp.qrSiteID) throw new Error('荣耀扫码站点标识不匹配，已中止登录');
    const userAccount = (typeof pollRes.userAccount === 'string' || typeof pollRes.userAccount === 'number') &&
      String(pollRes.userAccount).length <= 32768 ? String(pollRes.userAccount) : '';

    ui.setStatus('扫码成功，正在换取荣耀账号凭证…');
    ui.log('2/5 调用 AccountServer/IDM/loginByQrCode 换取 serviceToken…');
    const xmlBody = '<?xml version="1.0" encoding="UTF-8"?><LoginByQrCodeReq>' + honorBuildXML({
      version: '60101',
      accountType,
      userAccount,
      userID: owner,
      qrCode: qp.qRCode,
      qrSiteID: qp.qrSiteID,
      code: scanCode,
      appID: 'com.hihonor.id',
      reqClientType: '7',
      loginChannel: '7000700',
      osVersion: '',
      plmn: '',
      uuid: device,
      languageCode: 'zh-CN',
      deviceSecure: '0',
      mainAcctLogin: '1',
      clientID: appId,
      riskToken: '',
      loginType: '1'
    }) + '<deviceInfo>' + honorBuildXML({
      deviceID: device,
      deviceType: '9',
      terminalType: 'Chrome Web',
      deviceAliasName: 'Chrome Web'
    }) + '</deviceInfo></LoginByQrCodeReq>';

    const accRes = await honorRequest(state, HONOR_ACCOUNT_ORIGIN + '/AccountServer/IDM/loginByQrCode', xmlBody, {
      rawBody: true,
      headers: {
        'Content-Type': 'text/html; charset=UTF-8',
        Authorization: String(Date.now()),
        PKG: 'com.hihonor.id',
        UUID: device,
        'x-apk-version': '9.0.2.351'
      }
    });
    if (accRes.status !== 200) throw new Error(`荣耀账号服务返回 HTTP ${accRes.status}`);
    let serviceToken = honorParseLoginXML(accRes.responseText || '', owner);
    if (serviceToken.length < 20 || serviceToken.length > 131072) {
      throw new Error('荣耀 serviceToken 长度异常');
    }

    ui.log(`3/5 调用 oauth2/v3/silent_token (appId=${appId}, pkg=${pkgName})…`);
    const derivedService = serviceToken.slice(0, 20) + await sha256Hex(`${serviceToken}:${pkgName}`);
    serviceToken = '';
    const callSilentToken = async (scope) => honorJSON(state, queryURL(HONOR_AUTH_ORIGIN + '/oauth2/v3/silent_token', {
      Version: '60101',
      cVersion: '9.0.2.351',
      client_id: appId
    }), {
      grant_type: 'service_token',
      service_token: derivedService,
      scope,
      device_type: '9',
      package_name: pkgName,
      siteId: qp.qrSiteID,
      device_id: device,
      client_id: appId,
      need_code: 'true',
      app_version: cfg.honorAppVersion
    }, {
      headers: {
        PKG: pkgName,
        APPID: appId,
        UUID: device,
        'x-apk-version': '9.0.2.351'
      }
    });

    let tokenRes = await callSilentToken('openid');
    if (String(tokenRes.error) === '1301') {
      ui.log('INFO: silent_token (openid) 返回 1301，改试 scope=openid profile…');
      tokenRes = await callSilentToken('openid profile');
    }
    let oauthOpenId = typeof tokenRes.open_id === 'string' ? tokenRes.open_id.trim() : '';
    let oauthCode = typeof tokenRes.code === 'string' ? tokenRes.code.trim() : '';
    if ((!oauthOpenId || !oauthCode) && String(tokenRes.error) === '1301') {
      oauthCode = await honorAuthorizeWithServiceToken(state, cfg, ui, {
        derivedService,
        device,
        siteId: qp.qrSiteID,
        scope: 'openid'
      });
      if (!oauthCode) {
        throw new Error('该荣耀账号尚未在手机端授权过《三国杀 OL》（error=1301），请先在荣耀版客户端登录授权一次后再扫码。');
      }
    }
    if (!oauthCode) {
      throw new Error(`荣耀静默授权失败: ${redact(JSON.stringify(tokenRes)).slice(0, 180)}`);
    }

    ui.setStatus('正在向荣耀游戏中心换取聚合登录凭证…');
    ui.log('4/5 调用 game/union/sdk/v1/aggregate/login…');
    const gameRes = await honorJSON(state, HONOR_GAME_ORIGIN + '/game/union/sdk/v1/aggregate/login', {
      amsPackageName: 'com.hihonor.gameassistant.gameservice',
      appId,
      oauthCode,
      realNameAuthMode: 0,
      scene: 0,
      trackingStr: '',
      tInfo: {
        pName: pkgName,
        apkVer: cfg.honorSdkVersionCode,
        apkVerName: cfg.honorSdkVersion,
        language: 'zh-CN'
      }
    }, {
      jsonBody: true,
      headers: {
        apkVer: String(cfg.honorSdkVersionCode),
        'Area-Id': 'CN',
        'sdk-version': cfg.honorSdkVersion
      }
    });
    ui.log(`honor aggregate/login 响应: ${redact(JSON.stringify(gameRes)).slice(0, 320)}`);
    const loginData = (gameRes.loginData && typeof gameRes.loginData === 'object') ? gameRes.loginData : gameRes;
    const data = loginData && typeof loginData.data === 'object' ? loginData.data : null;
    const union = data && typeof data.unionToken === 'object' ? data.unionToken : null;
    if (!loginData || loginData.errorCode !== 0 || !data || !union) {
      const errCode = loginData?.errorCode ?? gameRes.errorCode ?? gameRes.code ?? 'unknown';
      const errMsg = loginData?.errorMsg ?? loginData?.message ?? gameRes.errorMsg ?? gameRes.msg ?? '';
      throw new Error(`荣耀游戏中心登录被拒 (errorCode=${errCode}${errMsg ? `, ${errMsg}` : ''})`);
    }
    if (String(data.appId) !== appId || (oauthOpenId && String(union.openId) !== oauthOpenId)) {
      throw new Error('荣耀游戏中心返回账号与应用标识不匹配，已中止登录');
    }
    if (data.realInfo?.hasRealName !== true || data.realInfo?.isAdult !== true || data.isChildAccount) {
      throw new Error('该荣耀账号未完成成年实名认证，请在荣耀官方客户端完成确认后再登录');
    }
    const honorOpenId = String(union.openId || '').trim();
    const unionToken = String(union.token || '').trim();
    if (!honorOpenId || !unionToken) throw new Error('荣耀游戏中心未返回有效的 unionToken');
    state.cookies.clear();

    // 调用游卡 GSSDK 聚合登录中台 (gssdk-api.dobest.cn/onesdk/login，与荣耀 APK sdk_config.data 一致)
    let gsUserId = '';
    let gsSession = '';
    try {
      ui.setStatus('正在向游卡 GSSDK 换取荣耀服登录票据…');
      ui.log('5/5 调用 gssdk-api.dobest.cn/onesdk/login (appId=205, channelId=50027)…');
      const gsAppKey = '78MJnaFXPpHVHnhhF3qLzDx3XrWKWQj2';
      const gsExt = JSON.stringify({
        token: unionToken,
        realNameStatus: 'true',
        isAdult: 'true',
        userAge: '18'
      });
      const gsSdkExt = JSON.stringify({
        deviceId: device,
        appVersion: cfg.honorAppVersion,
        appVersionCode: cfg.honorAppVersionCode,
        osType: 'android',
        cpsid: '',
        sdkVersion: '2.47.0',
        channelVersion: cfg.honorSdkVersion
      });
      const gsParams = {
        appId: '205',
        channelId: '50027',
        packageId: '',
        timestamp: String(Date.now()),
        extension: gsExt,
        sdkExtension: gsSdkExt
      };
      const gsSignRaw = Object.keys(gsParams).sort().map(k => `${k}=${gsParams[k]}`).join('') + gsAppKey;
      gsParams.sign = md5(gsSignRaw).toLowerCase();

      const gsLoginRes = await gmRequest(state, {
        url: 'https://gssdk-api.dobest.cn/onesdk/login',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        data: JSON.stringify(gsParams)
      });
      const gsLogin = JSON.parse(gsLoginRes.responseText || '{}');
      ui.log(`gssdk onesdk/login HTTP ${gsLoginRes.status}: ${redact(gsLoginRes.responseText || '').slice(0, 360)}`);
      const d = gsLogin && gsLogin.data && typeof gsLogin.data === 'object' ? gsLogin.data : null;
      if (Number(gsLogin?.code) === 0 && d) {
        const top = d.topData && typeof d.topData === 'object' ? d.topData : null;
        const any = d.anyData && typeof d.anyData === 'object' ? d.anyData : null;
        const openWrap = d.openData && typeof d.openData === 'object' ? d.openData : null;
        let openInner = null;
        if (openWrap && typeof openWrap.data === 'string') {
          try { openInner = JSON.parse(openWrap.data); } catch (_) {}
        } else if (openWrap && openWrap.data && typeof openWrap.data === 'object') {
          openInner = openWrap.data;
        }
        gsUserId = String(
          (top && (top.sdkUserID || top.userId)) ||
          (any && (any.aId || any.sndaId)) ||
          (openInner && (openInner.inputUserId || openInner.bfid)) ||
          d.sdkUserID || d.sdkUserId || d.channelUserId || d.userId || d.sndaId || d.uid || ''
        ).trim();
        gsSession = String(d.session || (any && any.session) || '').trim();
        if (gsUserId || gsSession) {
          ui.log(`gssdk 返回荣耀服凭证: userId=${maskId(gsUserId)}, session=${maskId(gsSession)}(len=${gsSession.length})`);
        }
      }
    } catch (gsLoginErr) {
      ui.log(`INFO: 调用 gssdk-api.dobest.cn/onesdk/login 异常 (${gsLoginErr?.message || gsLoginErr})`);
    }

    const userId = gsUserId || honorOpenId;
    const loginTicket = gsSession || userId;
    if (!loginTicket) throw new Error('未能从荣耀授权结果中获取到登录票据');

    const nickName = typeof data.displayName === 'string' ? data.displayName.trim() : '';
    ui.log(`已获取荣耀登录凭证 (${gsSession ? 'gssdk.session' : 'userId'})，正在换取 OL 经典版凭证…`);
    await exchangeToOLClassic(cfg, ui, state, 'honor', loginTicket);
    upsertAccount({
      channel: 'honor',
      userId,
      session: gsSession,
      openId: honorOpenId,
      nickName
    });
    ui.refreshAccounts();
  }

  async function startWithHonorUserId(cfg, ui, rawUserId) {
    const userId = String(rawUserId || '').trim();
    if (!userId) throw new Error('请先输入荣耀 user_id / openId');
    const state = createState(ui);
    await exchangeToOLClassic(cfg, ui, state, 'honor', userId);
    upsertAccount({ channel: 'honor', userId });
    ui.refreshAccounts();
  }

  // ---------- 已保存账号一键进入（授权失效自动删除） ----------
  async function startWithSavedAccount(cfg, ui, channel, id) {
    const acc = loadAccounts(channel).find(a => a.id === String(id));
    if (!acc) throw new Error('未找到该已保存账号，请重新登录');
    if (channel === 'vivo') return startVivoOfficialWebLogin(cfg, ui, acc);
    const state = createState(ui);
    try {
      if (channel === 'xiaomi') {
        await runExchangeFromXiaomiCredentials(cfg, ui, state, {
          oauth: { uuid: acc.uuid, st: acc.st },
          game: null
        });
      } else if (channel === 'oppo') {
        upsertAccount({ channel: 'oppo', ssoid: acc.ssoid, nickName: acc.nickName });
        ui.refreshAccounts();
        await exchangeToOLClassic(cfg, ui, state, 'oppo', acc.ssoid);
      } else if (channel === 'huawei') {
        upsertAccount({
          channel: 'huawei',
          userId: acc.userId,
          openId: acc.openId,
          unionId: acc.unionId,
          accessToken: acc.accessToken,
          refreshToken: acc.refreshToken,
          nickName: acc.nickName
        });
        ui.refreshAccounts();
        await exchangeToOLClassic(cfg, ui, state, 'huawei', acc.userId);
      } else if (channel === 'honor') {
        await exchangeToOLClassic(cfg, ui, state, 'honor', acc.session || acc.userId);
        upsertAccount({
          channel: 'honor',
          userId: acc.userId,
          session: acc.session,
          openId: acc.openId,
          nickName: acc.nickName
        });
        ui.refreshAccounts();
      }
    } catch (err) {
      if (err && err.authExpired) {
        removeAccount(acc.channel, acc.id);
        ui.refreshAccounts();
        const disp = formatAccountDisplay(acc);
        ui.log(`授权已失效，已自动删除本地保存账号: ${disp.title} (${maskId(acc.id)})`);
        throw new Error(`账号「${disp.title}」授权已失效，已自动删除，请重新登录授权`);
      }
      throw err;
    }
  }

  function parseSavedXiaomiJSON(raw) {
    const text = String(raw || '').trim();
    if (!text) throw new Error('请先粘贴小米会话 JSON（包含 uuid/st 或 uid/session）');
    let obj;
    try { obj = JSON.parse(text); }
    catch (_) { throw new Error('粘贴内容不是有效 JSON'); }
    const oauth = obj.xiaomiOAuth || (obj.uuid && obj.st ? obj : null);
    const game = obj.xiaomi || (obj.uid && obj.session ? obj : null);
    if (!oauth?.uuid && !game?.uid) {
      throw new Error('JSON 中未找到 xiaomiOAuth (uuid/st) 或 xiaomi (uid/session)');
    }
    return {
      oauth: oauth?.uuid && oauth?.st ? { uuid: String(oauth.uuid), st: String(oauth.st) } : null,
      game: game?.uid && game?.session ? { uid: String(game.uid), session: String(game.session) } : null
    };
  }

  async function startWithSavedJSON(cfg, ui, rawJson) {
    const creds = parseSavedXiaomiJSON(rawJson);
    if (creds.oauth) {
      upsertAccount({ channel: 'xiaomi', ...creds.oauth });
      ui.refreshAccounts();
    }
    const state = createState(ui);
    try {
      await runExchangeFromXiaomiCredentials(cfg, ui, state, creds);
    } catch (err) {
      if (err && err.authExpired && creds.oauth?.uuid) {
        removeAccount('xiaomi', creds.oauth.uuid);
        ui.refreshAccounts();
        throw new Error('导入的会话授权已失效，已自动移除');
      }
      throw err;
    }
  }

  // ---------- 渠道定义与 SVG 图标 ----------
  const CHANNELS = [
    {
      id: 'xiaomi',
      name: '小米',
      btnLabel: '小米',
      accent: 'rgba(255, 118, 24, 0.28)',
      accentBorder: 'rgba(244, 198, 108, 0.85)',
      title: '小米渠道服登录（经典版）',
      hint: '就绪。可点「网页登录」或「扫码登录」进入小米渠道服。',
      accountNoun: '账号',
      accountHint: '授权失效自动移除',
      enterLabel: '进入',
      webLoginLabel: '网页登录',
      webAddLabel: '添加账号',
      qrTip: '请用小米账号 App 扫码并确认',
      debugRow: 'xiaomiJsonRow',
      startWeb: (cfg, ui) => startXiaomiOfficialWebLogin(cfg, ui),
      startQR: (cfg, ui) => startXiaomiQRLogin(cfg, ui),
      svg: `<svg viewBox="0 0 36 36" width="26" height="26" aria-hidden="true">
        <rect x="2" y="2" width="32" height="32" rx="9" fill="#FF6900"/>
        <path d="M9.5 24.5V12.5h9.2c2.2 0 3.6 1.3 3.6 3.5v8.5h-2.9v-7.9c0-1-.5-1.5-1.5-1.5h-5.5v9.4H9.5zm4.5 0v-6.6h2.8v6.6H14zm10.1 0V12.5h2.9v12h-2.9z" fill="#fff"/>
      </svg>`
    },
    {
      id: 'oppo',
      name: 'OPPO',
      btnLabel: 'OPPO',
      accent: 'rgba(30, 168, 88, 0.24)',
      accentBorder: 'rgba(130, 214, 162, 0.72)',
      title: 'OPPO 渠道服登录（经典版）',
      hint: '就绪。点「网页登录（含扫码）」在欢太官方页扫码或账号登录后自动进入经典版。',
      accountNoun: '账号',
      accountHint: '授权失效自动移除',
      enterLabel: '进入',
      webLoginLabel: '网页登录（含扫码）',
      webAddLabel: '添加账号（含扫码）',
      qrTip: '',
      debugRow: '',
      startWeb: (cfg, ui) => startOppoOfficialWebLogin(cfg, ui),
      startQR: null,
      svg: `<svg viewBox="0 0 36 36" width="26" height="26" aria-hidden="true">
        <rect x="2" y="2" width="32" height="32" rx="9" fill="#1EA858"/>
        <ellipse cx="18" cy="18" rx="8.6" ry="5.6" fill="none" stroke="#fff" stroke-width="2.9"/>
      </svg>`
    },
    {
      id: 'vivo',
      name: 'vivo',
      btnLabel: 'vivo',
      accent: 'rgba(65, 95, 255, 0.26)',
      accentBorder: 'rgba(138, 166, 255, 0.75)',
      title: 'vivo 渠道服登录（经典版）',
      hint: '支持网页或扫码登录并选择小号。\n本机只保存小号资料和备注，每次登录需重新确认。',
      accountNoun: '小号',
      accountHint: '每次需官方确认',
      enterLabel: '登录',
      webLoginLabel: '网页登录',
      webAddLabel: '添加小号',
      qrTip: '请用 vivo 手机扫码并确认',
      debugRow: '',
      startWeb: (cfg, ui) => startVivoOfficialWebLogin(cfg, ui),
      startQR: (cfg, ui) => startVivoQRLogin(cfg, ui),
      svg: `<svg viewBox="0 0 36 36" width="26" height="26" aria-hidden="true">
        <rect x="2" y="2" width="32" height="32" rx="9" fill="#415FFF"/>
        <path d="M10.5 12.2l6.2 12.6c.5 1 2.1 1 2.6 0l6.2-12.6" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`
    },
    {
      id: 'huawei',
      name: '华为',
      btnLabel: '华为',
      accent: 'rgba(207, 10, 44, 0.24)',
      accentBorder: 'rgba(235, 118, 134, 0.72)',
      title: '华为渠道服登录（经典版）',
      hint: '就绪。可点「网页登录」或「扫码登录」进入华为渠道服；若角色未对齐，可在下方设置填入 playerId 直登。',
      accountNoun: '账号',
      accountHint: '授权失效自动移除',
      enterLabel: '进入',
      webLoginLabel: '网页登录',
      webAddLabel: '添加账号',
      qrTip: '请用华为手机（设置/华为账号）扫码并确认',
      debugRow: 'huaweiUidRow',
      startWeb: (cfg, ui) => startHuaweiOfficialWebLogin(cfg, ui),
      startQR: (cfg, ui) => startHuaweiQRLogin(cfg, ui),
      svg: `<svg viewBox="0 0 36 36" width="26" height="26" aria-hidden="true">
        <rect x="2" y="2" width="32" height="32" rx="9" fill="#CF0A2C"/>
        <g fill="#fff" transform="translate(18 22.8)">
          <ellipse cx="0" cy="-8.2" rx="1.7" ry="5.2" transform="rotate(-56)"/>
          <ellipse cx="0" cy="-8.8" rx="1.8" ry="5.6" transform="rotate(-34)"/>
          <ellipse cx="0" cy="-9.2" rx="1.85" ry="5.9" transform="rotate(-11)"/>
          <ellipse cx="0" cy="-9.2" rx="1.85" ry="5.9" transform="rotate(11)"/>
          <ellipse cx="0" cy="-8.8" rx="1.8" ry="5.6" transform="rotate(34)"/>
          <ellipse cx="0" cy="-8.2" rx="1.7" ry="5.2" transform="rotate(56)"/>
        </g>
      </svg>`
    },
    {
      id: 'honor',
      name: '荣耀',
      btnLabel: '荣耀',
      accent: 'rgba(14, 134, 212, 0.25)',
      accentBorder: 'rgba(98, 198, 255, 0.78)',
      title: '荣耀渠道服登录（经典版）',
      hint: '就绪。点「扫码登录」用荣耀手机扫码确认进入荣耀渠道服；若角色未对齐，可在下方设置填入 user_id 直登。',
      accountNoun: '账号',
      accountHint: '授权失效自动移除',
      enterLabel: '进入',
      webLoginLabel: '',
      webAddLabel: '',
      qrLoginLabel: '扫码登录',
      qrAddLabel: '扫码添加账号',
      qrTip: '请用荣耀手机（设置/荣耀账号）扫码并确认',
      debugRow: 'honorUidRow',
      startWeb: null,
      startQR: (cfg, ui) => startHonorQRLogin(cfg, ui),
      svg: `<svg viewBox="0 0 36 36" width="26" height="26" aria-hidden="true">
        <defs>
          <linearGradient id="honorBg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#0EA5E9"/>
            <stop offset="100%" stop-color="#2563EB"/>
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="32" height="32" rx="9" fill="url(#honorBg)"/>
        <path d="M11.2 10.5v15h3.1v-6.2h7.4v6.2h3.1v-15h-3.1v5.9h-7.4v-5.9h-3.1z" fill="#fff"/>
      </svg>`
    }
  ];

  // ---------- 3B. 游戏页：充值风险提醒 + 刷新后自动恢复上次渠道登录 ----------
  if (isGamePage) {
    const rawPrefix = gameChannelMatch[1].toLowerCase();
    const channelId = rawPrefix === 'mhonor' ? 'honor' : rawPrefix;
    const channelNames = { xiaomi: '小米', oppo: 'OPPO', vivo: 'vivo', huawei: '华为', honor: '荣耀' };
    const chLabel = channelNames[channelId] || '渠道';
    const currentAccount = String(gameSearchParams.get('account') || '');
    const currentSign = String(gameSearchParams.get('sign') || '');
    const supportsAutoReentry = ['xiaomi', 'oppo', 'huawei', 'honor'].includes(channelId);
    const navigateTo = typeof options.navigate === 'function' ? options.navigate : url => location.replace(url);

    const isRefreshReentryEnabled = () => {
      try { return window.localStorage.getItem('sgstoolbox:refreshReentryEnabled') !== 'false'; }
      catch (_) { return true; }
    };

    const consumeFreshReentry = () => {
      try {
        const raw = window.sessionStorage.getItem(FRESH_REENTRY_KEY);
        if (!raw) return false;
        window.sessionStorage.removeItem(FRESH_REENTRY_KEY);
        const obj = JSON.parse(raw);
        if (!obj || obj.account !== currentAccount) return false;
        if (obj.sign && currentSign && obj.sign !== currentSign) return false;
        const age = Date.now() - Number(obj.at);
        return Number.isFinite(age) && age >= 0 && age < 15000;
      } catch (_) {
        return false;
      }
    };

    const resolveSavedChannelAccount = () => {
      if (!supportsAutoReentry) return null;
      const list = loadAccounts(channelId);
      if (!list.length) return null;
      try {
        const last = JSON.parse(window.sessionStorage.getItem(LAST_SESSION_KEY) || 'null');
        if (last && last.channel === channelId && last.account === currentAccount) {
          const hit = list.find(a =>
            (last.id && a.id === String(last.id))
            || (last.userId && [a.id, a.appAccountId, a.ssoid, a.userId, a.session].some(v => String(v || '') === String(last.userId)))
          );
          if (hit) return hit;
        }
      } catch (_) {}
      const suffix = currentAccount.slice(gameChannelMatch[0].length);
      if (suffix) {
        const bySuffix = list.find(a =>
          [a.appAccountId, a.ssoid, a.userId, a.id].some(v => String(v || '') === suffix)
        );
        if (bySuffix) return bySuffix;
      }
      return list.length === 1 ? list[0] : null;
    };

    const mountReentryBanner = () => {
      let box = null;
      let msgEl = null;
      let actWrap = null;
      const ensure = () => {
        if (!document.body) return false;
        box = document.getElementById('sgs-ol-channel-reentry-bar');
        if (!box) {
          box = document.createElement('div');
          box.id = 'sgs-ol-channel-reentry-bar';
          box.style.cssText = 'position:fixed;top:20px;left:50%;transform:translateX(-50%);z-index:2147483647;max-width:min(460px,calc(100vw - 24px));display:flex;align-items:center;gap:10px;padding:10px 14px;border-radius:6px;background:linear-gradient(180deg,rgba(35,27,18,0.96),rgba(19,15,10,0.98));color:#efe2c4;border:1px solid rgba(208,170,94,0.62);box-shadow:0 10px 28px rgba(0,0,0,0.64),inset 0 1px 0 rgba(255,238,196,0.14);font:13px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",sans-serif;';
          msgEl = document.createElement('span');
          msgEl.style.cssText = 'flex:1;min-width:0;';
          actWrap = document.createElement('span');
          actWrap.style.cssText = 'display:inline-flex;align-items:center;gap:6px;flex:0 0 auto;';
          box.append(msgEl, actWrap);
          document.body.appendChild(box);
        } else {
          msgEl = box.children[0];
          actWrap = box.children[1];
        }
        return true;
      };
      const mkBtn = (label, primary, onClick) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = label;
        btn.style.cssText = primary
          ? 'background:linear-gradient(180deg,#d8b160,#a97d2f);color:#1a1308;border:1px solid rgba(244,209,132,0.85);border-radius:5px;padding:3px 10px;font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap;'
          : 'background:rgba(212,175,95,0.14);color:#edd6a2;border:1px solid rgba(212,175,95,0.42);border-radius:5px;padding:3px 9px;font-size:12px;cursor:pointer;white-space:nowrap;';
        btn.addEventListener('click', onClick);
        return btn;
      };
      let pendingState = null;
      const render = (text, isErr, buttons) => {
        pendingState = { text, isErr, buttons };
        if (!ensure()) {
          document.addEventListener('DOMContentLoaded', () => {
            if (pendingState) render(pendingState.text, pendingState.isErr, pendingState.buttons);
          }, { once: true });
          return;
        }
        msgEl.textContent = text;
        msgEl.style.color = isErr ? '#ffb8ae' : '#f3dfa8';
        actWrap.textContent = '';
        for (const spec of buttons || []) actWrap.appendChild(mkBtn(spec.label, spec.primary, spec.onClick));
      };
      return {
        render,
        hide() { if (box) box.style.display = 'none'; }
      };
    };

    let reentryRunning = false;
    const triggerChannelReentry = (acc) => {
      if (reentryRunning || !acc) return false;
      reentryRunning = true;
      const banner = mountReentryBanner();
      const disp = formatAccountDisplay(acc);
      let cancelFn = null;
      let latestUrl = '';
      const recoveryUi = {
        log() {},
        setStatus(text, isErr) {
          if (isErr) banner.render(text, true, []);
        },
        setResultUrl(url) { latestUrl = String(url || ''); },
        clearResult() { latestUrl = ''; },
        refreshAccounts() {},
        showQR() {},
        hideQR() {},
        onCancel(fn) { cancelFn = fn; }
      };
      banner.render(`正在恢复 ${chLabel} 渠道服登录（${disp.title}）…`, false, [
        {
          label: '取消',
          primary: false,
          onClick() {
            if (cancelFn) cancelFn();
            reentryRunning = false;
            banner.render('已取消自动恢复登录。', false, [
              { label: '重试', primary: true, onClick: () => triggerChannelReentry(acc) },
              { label: '前往登录页', primary: false, onClick: () => navigateTo(LOGIN_PAGE_URL) }
            ]);
          }
        }
      ]);

      startWithSavedAccount({ autoRedirect: false }, recoveryUi, channelId, acc.id).then(() => {
        if (!latestUrl) throw new Error('未能获取新的入场地址');
        let nextAccount = currentAccount;
        let nextSign = '';
        try {
          const u = new URL(latestUrl);
          nextAccount = u.searchParams.get('account') || currentAccount;
          nextSign = u.searchParams.get('sign') || '';
        } catch (_) {}
        try {
          window.sessionStorage.setItem(FRESH_REENTRY_KEY, JSON.stringify({
            account: nextAccount,
            sign: nextSign,
            at: Date.now()
          }));
          window.sessionStorage.setItem(LAST_SESSION_KEY, JSON.stringify({
            channel: channelId,
            id: acc.id,
            account: nextAccount,
            at: Date.now()
          }));
        } catch (_) {}
        banner.render(`已恢复 ${chLabel} 渠道服登录，正在重新进入…`, false, []);
        navigateTo(latestUrl);
      }).catch(err => {
        reentryRunning = false;
        if (err && err.cancelled) return;
        const msg = err?.message || String(err);
        const expired = /已失效|过期|未找到该已保存账号/.test(msg);
        banner.render(
          expired ? `${chLabel} 上次登录授权已失效，请重新登录。` : `恢复 ${chLabel} 登录失败：${msg}`,
          true,
          expired
            ? [{ label: '前往登录页', primary: true, onClick: () => navigateTo(LOGIN_PAGE_URL) }]
            : [
                { label: '重试', primary: true, onClick: () => triggerChannelReentry(acc) },
                { label: '前往登录页', primary: false, onClick: () => navigateTo(LOGIN_PAGE_URL) }
              ]
        );
      });
      return true;
    };

    const wasFresh = consumeFreshReentry();
    const navType = typeof options.navigationType === 'string'
      ? options.navigationType
      : (window.performance?.getEntriesByType?.('navigation')?.[0]?.type || '');

    if (!wasFresh && navType === 'reload' && isRefreshReentryEnabled()) {
      const savedAcc = resolveSavedChannelAccount();
      if (savedAcc && markDomGuard('sgsChannelReentryActive')) {
        triggerChannelReentry(savedAcc);
        return 'reentering';
      }
    }

    if (options.reentryOnly) return 'ignored';
    installGamePayGuard(chLabel);

    if (supportsAutoReentry && markDomGuard('sgsChannelReloadShortcut')) {
      scope?.add(() => { delete document.documentElement.dataset.sgsChannelReloadShortcut; });
      listen(window, 'keydown', event => {
        if (!event.isTrusted || !event.cancelable || event.defaultPrevented || event.isComposing || event.repeat) return;
        const isF5 = event.code === 'F5' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey;
        const isModR = event.code === 'KeyR' && ((event.ctrlKey && !event.metaKey) || (event.metaKey && !event.ctrlKey)) && !event.altKey && !event.shiftKey;
        if (!isF5 && !isModR) return;
        const target = event.target;
        const tag = target && target.tagName ? String(target.tagName).toUpperCase() : '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
        if (!isRefreshReentryEnabled()) return;
        const savedAcc = resolveSavedChannelAccount();
        if (!savedAcc) return;
        event.preventDefault();
        triggerChannelReentry(savedAcc);
      });
    }
    return 'game-guard';
  }

  // ---------- 4. 玄金风渠道登录底座栏 + 统一多渠道浮层（锚定于官方登录框下方） ----------
  function mountUI() {
    if (!document.body) return;
    if (document.getElementById('sgs-ol-channel-dock-host')) return;

    const loginBox = document.querySelector('.login-box');
    const host = document.createElement('div');
    host.id = 'sgs-ol-channel-dock-host';
    scope?.add(() => host.remove());
    if (loginBox) {
      host.style.cssText = 'position:absolute;top:calc(100% + 14px);left:50%;transform:translateX(-50%);z-index:2147483000;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",sans-serif;';
      loginBox.appendChild(host);
    } else {
      host.style.cssText = 'position:fixed;bottom:28px;left:50%;transform:translateX(-50%);z-index:2147483000;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",sans-serif;';
      document.body.appendChild(host);
    }

    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = `
      * { box-sizing: border-box; }
      :host { display: block; color: #efe5cf; font-size: 12px; }
      .root { position: relative; display: inline-flex; flex-direction: column; align-items: center; }

      /* 渠道服图标停靠栏（与官方登录框呼应的玄金底座） */
      .dock {
        display: inline-flex;
        align-items: center;
        gap: 14px;
        width: max-content;
        max-width: calc(100vw - 24px);
        padding: 8px 14px;
        border-radius: 6px;
        background: linear-gradient(180deg, rgba(35, 27, 18, 0.94), rgba(19, 15, 10, 0.96));
        border: 1px solid rgba(196, 156, 86, 0.52);
        box-shadow:
          0 10px 28px rgba(0, 0, 0, 0.58),
          inset 0 1px 0 rgba(255, 236, 190, 0.14),
          inset 0 0 0 1px rgba(214, 177, 102, 0.12);
        user-select: none;
        white-space: nowrap;
      }
      .dock-head {
        display: flex;
        flex-direction: column;
        gap: 2px;
        flex: 0 0 auto;
        padding-right: 2px;
      }
      .dock-label {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        color: #edd090;
        font-size: 13px;
        font-weight: 600;
        letter-spacing: 0.5px;
        line-height: 1.25;
      }
      .dock-sub {
        font-size: 10.5px;
        color: rgba(210, 188, 144, 0.78);
        letter-spacing: 0.2px;
        line-height: 1.2;
      }
      .dock-divider {
        width: 1px;
        height: 26px;
        flex: 0 0 auto;
        background: linear-gradient(180deg, transparent, rgba(212, 175, 95, 0.42), transparent);
      }
      .channel-list {
        display: flex;
        align-items: center;
        gap: 8px;
        flex: 0 1 auto;
      }
      .ch-btn {
        position: relative;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        height: 36px;
        padding: 0 11px 0 8px;
        border-radius: 5px;
        border: 1px solid rgba(208, 171, 98, 0.24);
        background: linear-gradient(180deg, rgba(56, 44, 29, 0.72), rgba(29, 22, 14, 0.86));
        color: #ede0c4;
        font-size: 12.5px;
        font-weight: 600;
        cursor: pointer;
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3), inset 0 1px 0 rgba(255, 236, 194, 0.09);
        transition: transform .15s ease, border-color .15s ease, background .15s ease, color .15s ease, box-shadow .15s ease;
      }
      .ch-btn svg {
        width: 18px;
        height: 18px;
        flex: 0 0 auto;
        border-radius: 4px;
      }
      .ch-btn:hover {
        transform: translateY(-1px);
        border-color: rgba(232, 194, 114, 0.62);
        background: linear-gradient(180deg, rgba(76, 59, 37, 0.86), rgba(38, 29, 18, 0.92));
        color: #fff4d8;
        box-shadow: 0 5px 14px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(255, 240, 204, 0.18);
      }
      .ch-btn.active {
        border-color: rgba(244, 209, 132, 0.85);
        background: linear-gradient(180deg, rgba(96, 73, 42, 0.88), rgba(46, 35, 21, 0.94));
        color: #fff7e2;
        box-shadow: 0 4px 14px rgba(0, 0, 0, 0.44), inset 0 1px 0 rgba(255, 240, 200, 0.22);
      }
      .ch-btn.active::after {
        content: "";
        position: absolute;
        left: 10px;
        right: 10px;
        bottom: -1px;
        height: 2px;
        border-radius: 2px;
        background: linear-gradient(90deg, transparent, #f5d88e, transparent);
      }
      .ch-btn:focus-visible {
        outline: 2px solid #f3d792;
        outline-offset: 2px;
      }
      .ch-name { line-height: 1; }
      .ch-count {
        min-width: 16px;
        height: 16px;
        padding: 0 4px;
        border-radius: 999px;
        background: linear-gradient(180deg, #ecd086, #bd8f36);
        color: #1c1409;
        font-size: 10.5px;
        font-weight: 700;
        line-height: 16px;
        text-align: center;
        box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
        display: none;
      }
      .ch-count.show { display: inline-block; }

      /* 统一渠道登录浮层卡片（向上展开，空间不足时自动翻至下方） */
      .popover {
        position: absolute;
        bottom: calc(100% + 10px);
        left: 50%;
        transform: translateX(-50%);
        width: 356px;
        max-width: calc(100vw - 24px);
        max-height: min(var(--panel-room, 100dvh), calc(100dvh - 120px));
        background: linear-gradient(180deg, rgba(26, 21, 15, 0.98), rgba(15, 12, 9, 0.98));
        border: 1px solid rgba(208, 170, 94, 0.52);
        border-radius: 8px;
        box-shadow: 0 16px 40px rgba(0, 0, 0, 0.68), inset 0 1px 0 rgba(255, 238, 196, 0.1);
        overflow: hidden;
        display: none;
      }
      .popover.open { display: block; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; }
      .popover.below { top: calc(100% + 12px); bottom: auto; }
      .popover :focus-visible { outline: 2px solid #f3d792; outline-offset: 1px; }

      /* vivo 小号二次核对 / 多小号选择子态 */
      .vivo-confirm, .vivo-picker, [data-act="confirmVivo"] { display: none; }
      .confirming .vivo-confirm {
        display: flex;
        flex-direction: column;
        gap: 4px;
        padding: 6px 10px;
        border-left: 2px solid #d7b56e;
        background: linear-gradient(90deg, rgba(217, 177, 95, 0.12), transparent);
        overflow-wrap: anywhere;
        color: #d1bc94;
      }
      .vivo-confirm strong { font-size: 15px; color: #ffebbb; }
      .confirming [data-act="confirmVivo"] { display: block; }
      .picking .vivo-picker { display: flex; flex-direction: column; gap: 6px; }
      .confirming [data-act="startWeb"], .confirming [data-act="startQR"], .confirming .acc-section.show, .confirming details,
      .picking [data-act="startWeb"], .picking [data-act="startQR"], .picking .acc-section.show, .picking details { display: none; }

      .hd {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 10px 12px;
        background: rgba(212, 175, 95, 0.09);
        border-bottom: 1px solid rgba(212, 175, 95, 0.22);
      }
      .hd-left {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
      }
      .hd-title {
        font-weight: 600;
        font-size: 13px;
        color: #f4da98;
        white-space: nowrap;
      }
      .hd-sub {
        font-size: 10.5px;
        color: #c5b186;
        padding: 1px 6px;
        border-radius: 999px;
        background: rgba(212, 175, 95, 0.12);
        border: 1px solid rgba(212, 175, 95, 0.24);
        white-space: nowrap;
      }
      .icon-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        background: transparent;
        border: 1px solid rgba(212, 175, 95, 0.26);
        color: #e6cfa0;
        border-radius: 6px;
        padding: 3px 8px;
        font-size: 11px;
        cursor: pointer;
        white-space: nowrap;
        transition: background .15s, border-color .15s, color .15s;
      }
      .icon-btn:hover:not(:disabled) { background: rgba(212, 175, 95, 0.14); border-color: rgba(212, 175, 95, 0.45); }
      .icon-btn:disabled { opacity: 0.45; cursor: not-allowed; }
      .icon-btn.sq { width: 26px; height: 26px; padding: 0; }
      .icon-btn.danger:hover:not(:disabled) {
        background: rgba(220, 88, 72, 0.18);
        border-color: rgba(220, 88, 72, 0.55);
        color: #ffb8ae;
      }

      .body {
        padding: 11px 12px;
        display: flex;
        flex-direction: column;
        gap: 9px;
      }

      /* 已保存多账号列表（所有渠道统一风格与自适应高度） */
      .sec-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-size: 11px;
        color: #bfa97e;
      }
      .acc-section {
        display: none;
        flex-direction: column;
        gap: 6px;
      }
      .acc-section.show { display: flex; }
      .acc-list {
        display: flex;
        flex-direction: column;
        gap: 5px;
        max-height: clamp(52px, calc(min(var(--panel-room, 100dvh), 100dvh - 120px) - 218px), 162px);
        overflow-y: auto;
        padding-right: 2px;
      }
      .acc-list::-webkit-scrollbar { width: 4px; }
      .acc-list::-webkit-scrollbar-thumb { background: rgba(212, 175, 95, 0.28); border-radius: 4px; }
      .acc-row {
        display: flex;
        align-items: center;
        gap: 7px;
        padding: 6px 8px;
        border-radius: 8px;
        background: rgba(255, 255, 255, 0.035);
        border: 1px solid rgba(212, 175, 95, 0.2);
        transition: border-color .15s, background .15s;
      }
      .acc-row:hover {
        background: rgba(212, 175, 95, 0.08);
        border-color: rgba(212, 175, 95, 0.38);
      }
      .acc-meta {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 1px;
      }
      .acc-title {
        font-size: 12px;
        font-weight: 600;
        color: #f3e4c3;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .acc-sub {
        font-size: 10.5px;
        color: #b4a17d;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .acc-actions {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        flex: 0 0 auto;
      }
      .acc-actions .btn {
        background: rgba(212, 175, 95, 0.14);
        border-color: rgba(212, 175, 95, 0.42);
        color: #f4da98;
      }
      .acc-actions .btn:hover:not(:disabled) {
        background: rgba(212, 175, 95, 0.24);
        filter: none;
      }
      .acc-actions .btn:disabled {
        color: #c8bcac;
        opacity: .72;
        background: transparent;
      }

      /* 按钮层级 */
      .btn-row { display: flex; gap: 6px; }
      .btn {
        flex: 1;
        padding: 7px 10px;
        border-radius: 7px;
        font-size: 12px;
        cursor: pointer;
        border: 1px solid rgba(212, 175, 95, 0.56);
        background: linear-gradient(180deg, #b88e3d, #8a6421);
        color: #fff8e7;
        font-weight: 600;
        white-space: nowrap;
        transition: filter .15s, opacity .15s, background .15s;
      }
      .btn:hover:not(:disabled) { filter: brightness(1.08); }
      .btn:disabled { opacity: 0.48; cursor: not-allowed; }
      .btn-sm { flex: 0 0 auto; padding: 4px 10px; font-size: 11px; border-radius: 6px; }
      .btn-sec {
        background: rgba(255, 255, 255, 0.05);
        border-color: rgba(212, 175, 95, 0.28);
        color: #e2d3b2;
        font-weight: 500;
      }
      .btn-sec:hover:not(:disabled) { background: rgba(212, 175, 95, 0.12); filter: none; }
      .btn-cancel {
        display: none;
        flex: 0 0 64px;
        background: rgba(220, 88, 72, 0.14);
        border-color: rgba(220, 88, 72, 0.42);
        color: #ffb8ae;
        font-weight: 500;
      }
      .btn-cancel.show { display: inline-flex; align-items: center; justify-content: center; }

      /* 状态与二维码 */
      .status {
        padding: 7px 9px;
        border-radius: 7px;
        background: rgba(255, 255, 255, 0.04);
        border: 1px solid rgba(212, 175, 95, 0.16);
        line-height: 1.45;
        color: #e8dcc2;
        font-size: 11.5px;
        white-space: pre-line;
        text-wrap: pretty;
        word-break: break-word;
      }
      .status.err {
        border-color: rgba(220, 88, 72, 0.55);
        color: #ffb3a8;
        background: rgba(220, 88, 72, 0.11);
      }
      .qr-box {
        display: none;
        flex-direction: column;
        align-items: center;
        gap: 6px;
        padding: 9px;
        border-radius: 8px;
        background: #fff;
      }
      .qr-box.show { display: flex; }
      .qr-box img { width: 176px; height: 176px; display: block; }
      .qr-tip { color: #333; font-size: 11px; text-align: center; }
      .enter-link {
        display: none;
        text-align: center;
        text-decoration: none;
        padding: 7px 10px;
        border-radius: 7px;
        background: rgba(212, 175, 95, 0.22);
        color: #f6dc9b;
        border: 1px solid rgba(212, 175, 95, 0.48);
        font-size: 12px;
        font-weight: 600;
      }
      .enter-link.show { display: block; }

      /* 调试与设置折叠区 */
      details {
        border-top: 1px solid rgba(212, 175, 95, 0.14);
        padding-top: 7px;
      }
      details summary {
        cursor: pointer;
        color: #c9b180;
        font-size: 11px;
        user-select: none;
        list-style: none;
        display: flex;
        align-items: center;
        justify-content: space-between;
      }
      details summary::-webkit-details-marker { display: none; }
      details summary::after { content: '展开'; font-size: 10.5px; color: #9c8a66; }
      details[open] summary::after { content: '收起'; }
      .debug-body {
        display: flex;
        flex-direction: column;
        gap: 7px;
        margin-top: 8px;
      }
      .switch-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      .switch-label { color: #cbbba0; font-size: 11.5px; }
      .sw { position: relative; display: inline-block; width: 34px; height: 18px; flex: 0 0 auto; }
      .sw input { opacity: 0; width: 0; height: 0; position: absolute; }
      .slider {
        position: absolute; inset: 0; border-radius: 18px; cursor: pointer;
        background: rgba(255, 255, 255, 0.16); transition: .18s;
        border: 1px solid rgba(212, 175, 95, 0.28);
      }
      .slider:before {
        content: ""; position: absolute; width: 12px; height: 12px; left: 2px; top: 2px;
        border-radius: 50%; background: #d8cbb0; transition: .18s;
      }
      .sw input:checked + .slider { background: rgba(212, 175, 95, 0.56); border-color: rgba(243, 215, 146, 0.65); }
      .sw input:checked + .slider:before { transform: translateX(16px); background: #fff6df; }
      .sw input:focus-visible + .slider { outline: 2px solid #f3d792; outline-offset: 1px; }
      .json-row { display: flex; gap: 5px; }
      .json-input {
        flex: 1;
        min-width: 0;
        background: rgba(0, 0, 0, 0.35);
        color: #f2e8d2;
        border: 1px solid rgba(212, 175, 95, 0.25);
        border-radius: 6px;
        padding: 5px 7px;
        font-size: 11px;
      }
      .log {
        max-height: 120px;
        overflow: auto;
        background: rgba(0, 0, 0, 0.38);
        border: 1px solid rgba(212, 175, 95, 0.16);
        border-radius: 6px;
        padding: 6px 7px;
        font-family: Consolas, Menlo, monospace;
        font-size: 10.5px;
        line-height: 1.4;
        color: #cabfa5;
        white-space: pre-wrap;
        word-break: break-all;
      }
      @media (max-width: 640px) {
        .dock-head, .dock-divider { display: none; }
        .dock { padding: 8px 10px; }
        .channel-list { gap: 6px; justify-content: center; }
      }
      @media (max-width: 480px) {
        .dock { width: calc(100vw - 24px); padding: 7px 8px; }
        .channel-list { width: 100%; gap: 5px; }
        .ch-btn { flex: 1; padding: 3px 0; flex-direction: column; gap: 3px; font-size: 11px; height: 46px; }
        .ch-count { position: absolute; right: -3px; top: -5px; }
      }
      @media (max-width: 340px) {
        .acc-row { flex-wrap: wrap; }
        .acc-meta { flex-basis: 100%; }
        .acc-actions { margin-left: auto; }
        .sec-head { flex-wrap: wrap; gap: 4px; }
        .hd-sub { display: none; }
      }
      @media (prefers-reduced-motion: reduce) {
        .ch-btn, .slider, .slider:before, .icon-btn, .btn, .acc-row { transition: none; }
      }
    `;
    shadow.appendChild(style);

    const cfg = loadConfig();
    const root = document.createElement('div');
    root.className = 'root';

    const channelButtonsHtml = CHANNELS.map(ch => {
      const iconSvg = ch.svg.replace(/width="26" height="26"/, 'width="24" height="24"');
      return `
      <button
        type="button"
        class="ch-btn"
        data-channel="${ch.id}"
        style="--ch-accent:${ch.accent};--ch-border:${ch.accentBorder};"
        title="${ch.title}"
        aria-label="${ch.title}"
        aria-expanded="false"
      >
        ${iconSvg}
        <span class="ch-name">${ch.btnLabel}</span>
        <span class="ch-count" data-count="${ch.id}"></span>
      </button>
    `;
    }).join('');

    root.innerHTML = `
      <div class="popover" data-el="popover" role="dialog" aria-label="渠道服登录">
        <div class="hd">
          <div class="hd-left">
            <span data-el="popIcon" style="display:inline-flex;align-items:center;"></span>
            <span class="hd-title" data-el="popTitle">渠道服登录</span>
            <span class="hd-sub">经典版</span>
          </div>
          <button class="icon-btn sq" data-act="closePopover" type="button" title="收起面板" aria-label="收起面板">
            <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8"/></svg>
          </button>
        </div>

        <div class="body">
          <div class="acc-section" data-el="accSection">
            <div class="sec-head">
              <span data-el="accCountText">已保存账号</span>
              <span data-el="accHint">授权失效自动移除</span>
            </div>
            <div class="acc-list" data-el="accList"></div>
          </div>

          <div class="vivo-confirm" data-el="vivoConfirm" role="group" aria-label="核对本次选择的 vivo 小号">
            <span>本次选择的小号</span>
            <strong data-el="vivoName"></strong>
            <span data-el="vivoDetail"></span>
          </div>
          <div class="vivo-picker" data-el="vivoPicker" role="group" aria-label="选择本次进入的 vivo 小号">
            <div class="sec-head"><span>检测到多个可用小号，请选择本次进入的小号</span></div>
            <div class="acc-list" data-el="vivoPickerList"></div>
          </div>
          <div class="btn-row">
            <button class="btn" data-act="confirmVivo" type="button" disabled>确认登录</button>
            <button class="btn" data-act="startWeb" data-flow-btn type="button">网页登录</button>
            <button class="btn btn-sec" data-act="startQR" data-flow-btn type="button">扫码登录</button>
            <button class="btn btn-cancel" data-act="cancel" type="button">取消</button>
          </div>

          <div class="status" data-el="status" role="status" aria-live="polite">就绪。</div>

          <div class="qr-box" data-el="qrBox">
            <img data-el="qrImg" alt="登录二维码">
            <div class="qr-tip" data-el="qrTip"></div>
          </div>

          <a class="enter-link" data-el="enterLink" href="javascript:;">进入三国杀 OL 经典版</a>

          <details>
            <summary>设置与调试日志</summary>
            <div class="debug-body">
              <div class="switch-row">
                <span class="switch-label">换票成功后自动跳转经典版</span>
                <label class="sw">
                  <input type="checkbox" data-cfg="autoRedirect">
                  <span class="slider"></span>
                </label>
              </div>
              <div class="json-row" data-el="xiaomiJsonRow">
                <input class="json-input" data-el="savedJson" type="text" style="-webkit-text-security:disc;" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-1p-ignore="true" readonly placeholder="调试：粘贴小米 {uuid,st} 会话 JSON">
                <button class="btn btn-sec btn-sm" data-act="startSaved" data-flow-btn type="button">导入直登</button>
              </div>
              <div class="json-row" data-el="huaweiUidRow" style="display:none;">
                <input class="json-input" data-el="huaweiUserId" type="text" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-1p-ignore="true" readonly placeholder="备用：填入华为 playerId / user_id">
                <button class="btn btn-sec btn-sm" data-act="startHuaweiUid" data-flow-btn type="button">ID 直登</button>
              </div>
              <div class="json-row" data-el="honorUidRow" style="display:none;">
                <input class="json-input" data-el="honorUserId" type="text" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-1p-ignore="true" readonly placeholder="备用：填入荣耀 user_id / openId">
                <button class="btn btn-sec btn-sm" data-act="startHonorUid" data-flow-btn type="button">ID 直登</button>
              </div>
              <div class="log" data-el="log"></div>
              <div class="btn-row">
                <button class="btn btn-sec btn-sm" style="flex:1;" data-act="copy" type="button">复制脱敏日志</button>
                <button class="btn btn-sec btn-sm" style="flex:1;" data-act="clear" type="button">清空日志</button>
              </div>
            </div>
          </details>
        </div>
      </div>

      <div class="dock" role="toolbar" aria-label="安卓渠道服登录入口">
        <div class="dock-head">
          <span class="dock-label">安卓渠道服登录</span>
          <span class="dock-sub">直连 OL 经典版</span>
        </div>
        <span class="dock-divider" aria-hidden="true"></span>
        <div class="channel-list">${channelButtonsHtml}</div>
      </div>
    `;
    shadow.appendChild(root);

    const el = name => shadow.querySelector(`[data-el="${name}"]`);
    const btnStartWeb = shadow.querySelector('[data-act="startWeb"]');
    const btnStartQR = shadow.querySelector('[data-act="startQR"]');
    const btnConfirmVivo = shadow.querySelector('[data-act="confirmVivo"]');
    const btnCancel = shadow.querySelector('[data-act="cancel"]');
    const popover = el('popover');
    const logLines = [];
    let activeChannel = CHANNELS[0].id;
    let cancelFn = null;
    let isBusy = false;

    const getChannel = (id = activeChannel) => CHANNELS.find(c => c.id === id) || CHANNELS[0];

    function fitDock() {
      const rect = host.getBoundingClientRect();
      const width = document.documentElement.clientWidth;
      root.style.left = Math.min(Math.max(12 - rect.left, 0), width - 12 - rect.right) + 'px';
      const above = rect.top - 22;
      const below = window.innerHeight - rect.bottom - 22;
      const flip = above < 260 && below > above;
      popover.classList.toggle('below', flip);
      popover.style.setProperty('--panel-room', Math.floor(Math.max(0, flip ? below : above)) + 'px');
    }
    fitDock();
    scope?.add(() => { cancelFn?.(); ui.clearResult(); });
    listen(window, 'resize', fitDock, { passive: true });
    if (loginBox) {
      listen(window, 'scroll', fitDock, { passive: true });
      if (typeof ResizeObserver === 'function') {
        const observer = new ResizeObserver(fitDock);
        observer.observe(loginBox);
        scope?.add(() => observer.disconnect());
      }
    }

    function setBusy(busy) {
      isBusy = !!busy;
      shadow.querySelectorAll('[data-flow-btn]').forEach(btn => {
        btn.disabled = isBusy || btn.hasAttribute('data-unbound');
      });
      btnCancel.classList.toggle('show', isBusy);
      btnCancel.disabled = !isBusy;
    }

    function syncDockActiveState(open) {
      shadow.querySelectorAll('[data-channel]').forEach(b => {
        const isCur = open && b.getAttribute('data-channel') === activeChannel;
        b.classList.toggle('active', isCur);
        b.setAttribute('aria-expanded', String(isCur));
      });
    }

    function setPopoverOpen(open, channelId) {
      const next = !!open;
      const switching = Boolean(channelId && channelId !== activeChannel);
      if ((!next || switching) && cancelFn) cancelFn();
      if (switching) {
        activeChannel = channelId;
        ui.hideQR();
        ui.clearResult();
        renderChannelHeader();
        ui.refreshAccounts();
        ui.setStatus(getChannel().hint, false);
      }
      if (next) {
        fitDock();
        popover.scrollTop = 0;
      }
      popover.classList.toggle('open', next);
      syncDockActiveState(next);
    }

    function renderChannelHeader() {
      const ch = getChannel();
      el('popIcon').innerHTML = ch.svg.replace(/width="26" height="26"/, 'width="20" height="20"');
      el('popTitle').textContent = `${ch.name}渠道服登录`;
      btnStartWeb.style.display = ch.startWeb ? '' : 'none';
      btnStartQR.style.display = ch.startQR ? '' : 'none';
      btnStartQR.classList.toggle('btn-sec', Boolean(ch.startWeb));
      for (const rowName of ['xiaomiJsonRow', 'huaweiUidRow', 'honorUidRow']) {
        el(rowName).style.display = ch.debugRow === rowName ? 'flex' : 'none';
      }
    }

    const autoRedirectInput = shadow.querySelector('[data-cfg="autoRedirect"]');
    autoRedirectInput.checked = !!cfg.autoRedirect;
    autoRedirectInput.addEventListener('change', () => {
      cfg.autoRedirect = !!autoRedirectInput.checked;
      saveConfig(cfg);
    });

    const ui = {
      confirmVivoProfile(profile, state, startedAt) {
        if (state.cancelled || activeChannel !== 'vivo' || !popover.classList.contains('open')) {
          return Promise.reject(makeCancelledError());
        }
        const disp = formatAccountDisplay(profile, loadAccounts('vivo'));
        el('vivoName').textContent = disp.title;
        el('vivoDetail').textContent = disp.sub;
        ui.setStatus('请核对小号，选错可取消后重选。');
        popover.classList.add('confirming');
        popover.scrollTop = 0;
        btnConfirmVivo.disabled = false;
        btnCancel.focus();
        return new Promise((resolve, reject) => {
          const finish = error => {
            clearTimeout(timer);
            state.handles.delete(cancel);
            btnConfirmVivo.removeEventListener('click', confirm);
            btnConfirmVivo.disabled = true;
            popover.classList.remove('confirming');
            el('vivoName').textContent = '';
            el('vivoDetail').textContent = '';
            if (error) reject(error);
            else resolve();
          };
          const confirm = () => finish();
          const cancel = () => finish(makeCancelledError());
          const timer = setTimeout(() => finish(makeCancelledError('小号确认已超时，请重新登录。')),
            Math.max(0, startedAt + 300000 - Date.now()));
          state.handles.add(cancel);
          btnConfirmVivo.addEventListener('click', confirm);
        });
      },
      chooseVivoSubAccount(entries, state, startedAt) {
        if (state.cancelled || activeChannel !== 'vivo' || !popover.classList.contains('open')) {
          return Promise.reject(makeCancelledError());
        }
        const listEl = el('vivoPickerList');
        const existing = loadAccounts('vivo');
        const allProfiles = entries.map(e => ({ ...e.profile, channel: 'vivo' }));
        listEl.innerHTML = '';
        ui.setStatus('检测到多个可用 vivo 小号，请选择本次要进入的小号。');
        popover.classList.add('picking');
        popover.scrollTop = 0;
        return new Promise((resolve, reject) => {
          const finish = (err, subId = '') => {
            clearTimeout(timer);
            state.handles.delete(cancel);
            popover.classList.remove('picking');
            listEl.innerHTML = '';
            if (err) reject(err);
            else resolve(subId);
          };
          const cancel = () => finish(makeCancelledError());
          const timer = setTimeout(() => finish(makeCancelledError('小号选择已超时，请重新登录。')),
            Math.max(0, startedAt + 300000 - Date.now()));
          state.handles.add(cancel);
          for (const entry of entries) {
            const prev = existing.find(item => item.id === entry.profile.id);
            const merged = { ...entry.profile, channel: 'vivo', label: prev?.label || '' };
            const disp = formatAccountDisplay(merged, allProfiles);
            const row = document.createElement('div');
            row.className = 'acc-row';
            const meta = document.createElement('div');
            meta.className = 'acc-meta';
            const title = document.createElement('div');
            title.className = 'acc-title';
            title.textContent = disp.title;
            const sub = document.createElement('div');
            sub.className = 'acc-sub';
            sub.textContent = disp.sub;
            meta.append(title, sub);
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'btn btn-sm';
            btn.textContent = '选择';
            btn.addEventListener('click', () => finish(null, entry.subId));
            row.append(meta, btn);
            listEl.appendChild(row);
          }
          btnCancel.focus();
        });
      },
      clearResult() {
        const a = el('enterLink');
        a.classList.remove('show');
        a.removeAttribute('href');
      },
      setStatus(text, isErr = false) {
        const s = el('status');
        s.textContent = text;
        s.classList.toggle('err', !!isErr);
      },
      log(text) {
        const line = `[${new Date().toLocaleTimeString()}] ${text}`;
        logLines.push(line);
        const box = el('log');
        box.textContent = logLines.join('\n');
        box.scrollTop = box.scrollHeight;
      },
      showQR(src, tip) {
        el('qrImg').src = src;
        if (el('qrTip')) el('qrTip').textContent = tip || getChannel().qrTip || '请使用官方 App 扫码并确认';
        el('qrBox').classList.add('show');
      },
      hideQR() {
        el('qrBox').classList.remove('show');
        el('qrImg').removeAttribute('src');
      },
      setResultUrl(url) {
        const a = el('enterLink');
        a.href = url;
        a.classList.add('show');
      },
      refreshAccounts() {
        for (const ch of CHANNELS) {
          const cnt = loadAccounts(ch.id).length;
          const badge = shadow.querySelector(`[data-count="${ch.id}"]`);
          const btn = shadow.querySelector(`[data-channel="${ch.id}"]`);
          if (badge) {
            badge.textContent = cnt > 9 ? '9+' : String(cnt);
            badge.classList.toggle('show', cnt > 0);
          }
          if (btn) {
            btn.title = cnt > 0 ? `${ch.name}渠道服登录（经典版 · 已存 ${cnt} 个${ch.accountNoun}）` : ch.title;
          }
        }

        const ch = getChannel();
        const accounts = loadAccounts(activeChannel);
        const sec = el('accSection');
        const listEl = el('accList');
        sec.classList.toggle('show', accounts.length > 0);
        el('accCountText').textContent = `已保存 ${ch.name} ${ch.accountNoun}（${accounts.length}）`;
        el('accHint').textContent = ch.accountHint;
        if (ch.startWeb) {
          btnStartWeb.textContent = accounts.length > 0 ? ch.webAddLabel : ch.webLoginLabel;
          btnStartQR.textContent = ch.qrLoginLabel || '扫码登录';
        } else {
          btnStartQR.textContent = accounts.length > 0 ? (ch.qrAddLabel || '扫码添加账号') : (ch.qrLoginLabel || '扫码登录');
        }

        listEl.innerHTML = '';
        for (const acc of accounts) {
          const disp = formatAccountDisplay(acc, accounts);
          const row = document.createElement('div');
          row.className = 'acc-row';

          const meta = document.createElement('div');
          meta.className = 'acc-meta';
          const title = document.createElement('div');
          title.className = 'acc-title';
          title.textContent = disp.title;
          title.title = disp.title;
          const sub = document.createElement('div');
          sub.className = 'acc-sub';
          sub.textContent = disp.sub;
          sub.title = disp.sub;
          meta.append(title, sub);

          const actions = document.createElement('div');
          actions.className = 'acc-actions';

          const btnEnter = document.createElement('button');
          btnEnter.type = 'button';
          btnEnter.className = 'btn btn-sm';
          const unbound = ch.id === 'vivo' && acc.id.startsWith('legacy:');
          btnEnter.textContent = unbound ? '待核对' : ch.enterLabel;
          if (unbound) btnEnter.setAttribute('data-unbound', '');
          btnEnter.title = unbound
            ? '旧记录没有小号标识，请重新添加'
            : ch.id === 'vivo'
              ? '在 vivo 官方页重新确认此小号'
              : `使用此 ${ch.name} 账号进入经典版`;
          btnEnter.setAttribute('aria-label', `${btnEnter.textContent} · ${disp.title} · ${disp.sub}`);
          btnEnter.setAttribute('data-flow-btn', '');
          btnEnter.disabled = isBusy || unbound;
          btnEnter.addEventListener('click', () => {
            runFlow(() => startWithSavedAccount({ ...cfg }, ui, acc.channel, acc.id));
          });

          const btnEdit = document.createElement('button');
          btnEdit.type = 'button';
          btnEdit.className = 'icon-btn sq';
          btnEdit.title = '修改备注';
          btnEdit.setAttribute('aria-label', `修改 ${disp.title} 备注`);
          btnEdit.setAttribute('data-flow-btn', '');
          btnEdit.disabled = isBusy;
          btnEdit.innerHTML = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M11.4 2.6l2 2-7.6 7.6-2.6.6.6-2.6 7.6-7.6z"/></svg>';
          btnEdit.addEventListener('click', () => {
            const next = window.prompt(`输入该 ${ch.name} ${ch.accountNoun}的备注名称（留空恢复默认）：`, acc.label || '');
            if (next === null) return;
            renameAccount(acc.channel, acc.id, next);
            ui.refreshAccounts();
          });

          const btnDel = document.createElement('button');
          btnDel.type = 'button';
          btnDel.className = 'icon-btn sq danger';
          btnDel.title = `移除该${ch.accountNoun}`;
          btnDel.setAttribute('aria-label', `移除 ${disp.title}`);
          btnDel.setAttribute('data-flow-btn', '');
          btnDel.disabled = isBusy;
          btnDel.innerHTML = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8"/></svg>';
          btnDel.addEventListener('click', () => {
            removeAccount(acc.channel, acc.id);
            ui.refreshAccounts();
            ui.setStatus(`已移除${ch.accountNoun}「${disp.title}」。`);
          });

          actions.append(btnEnter, btnEdit, btnDel);
          row.append(meta, actions);
          listEl.appendChild(row);
        }
      },
      onCancel(fn) { cancelFn = fn; }
    };

    async function runFlow(fn) {
      if (isBusy) return;
      const channel = activeChannel;
      setBusy(true);
      ui.clearResult();
      try {
        await fn();
      } catch (err) {
        if (channel !== activeChannel) return;
        ui.hideQR();
        const msg = err?.message || String(err);
        if (err && err.cancelled) {
          ui.setStatus(msg, false);
          ui.log('INFO: ' + msg);
        } else {
          ui.setStatus('失败：' + msg, true);
          ui.log('ERROR: ' + msg);
        }
      } finally {
        cancelFn = null;
        setBusy(false);
        if (activeChannel === channel && popover.classList.contains('open')) {
          const primary = getChannel().startWeb ? btnStartWeb : btnStartQR;
          primary.focus({ preventScroll: true });
        }
      }
    }

    // 统一渠道栏点击逻辑
    shadow.querySelectorAll('[data-channel]').forEach(btn => {
      const id = btn.getAttribute('data-channel');
      btn.addEventListener('click', () => {
        const isOpen = popover.classList.contains('open');
        if (isOpen && activeChannel === id) {
          setPopoverOpen(false);
        } else {
          setPopoverOpen(true, id);
        }
      });
    });

    shadow.querySelector('[data-act="closePopover"]').addEventListener('click', () => {
      setPopoverOpen(false);
    });

    // 统一键盘 Escape、页面离开与外部点击逻辑
    shadow.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || !popover.classList.contains('open')) return;
      event.preventDefault();
      if (cancelFn) {
        cancelFn();
      } else {
        setPopoverOpen(false);
        shadow.querySelector(`[data-channel="${activeChannel}"]`)?.focus();
      }
    });
    listen(window, 'pagehide', () => {
      if (cancelFn) cancelFn();
      ui.clearResult();
    });
    listen(document, 'mousedown', ev => {
      if (!popover.classList.contains('open') || isBusy) return;
      const path = ev.composedPath ? ev.composedPath() : [];
      if (!path.includes(host)) setPopoverOpen(false);
    });

    // 统一主操作入口（网页登录 / 扫码登录）
    btnStartWeb.addEventListener('click', () => {
      const ch = getChannel();
      if (ch.startWeb) return runFlow(() => ch.startWeb({ ...cfg }, ui));
    });
    btnStartQR.addEventListener('click', () => {
      const ch = getChannel();
      if (ch.startQR) return runFlow(() => ch.startQR({ ...cfg }, ui));
    });

    // 防止浏览器密码管理器把 web.sanguosha.com 官服账号自动填充进调试输入框
    shadow.querySelectorAll('.json-input').forEach(inp => {
      const unlock = () => inp.removeAttribute('readonly');
      inp.addEventListener('pointerdown', unlock);
      inp.addEventListener('focus', unlock);
      inp.addEventListener('blur', () => {
        if (!inp.value) inp.setAttribute('readonly', '');
      });
    });

    shadow.querySelector('[data-act="startSaved"]').addEventListener('click', () =>
      runFlow(() => startWithSavedJSON({ ...cfg }, ui, el('savedJson').value)));
    shadow.querySelector('[data-act="startHuaweiUid"]').addEventListener('click', () =>
      runFlow(() => startWithHuaweiUserId({ ...cfg }, ui, el('huaweiUserId').value)));
    shadow.querySelector('[data-act="startHonorUid"]').addEventListener('click', () =>
      runFlow(() => startWithHonorUserId({ ...cfg }, ui, el('honorUserId').value)));

    btnCancel.addEventListener('click', () => {
      if (cancelFn) {
        cancelFn();
        ui.hideQR();
        ui.setStatus('已取消当前登录。');
        ui.log('用户取消登录。');
      }
    });

    shadow.querySelector('[data-act="copy"]').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(logLines.join('\n'));
        ui.setStatus('已复制脱敏日志到剪贴板。');
      } catch (_) {
        ui.setStatus('复制失败，请手动选中日志复制。', true);
      }
    });
    shadow.querySelector('[data-act="clear"]').addEventListener('click', () => {
      logLines.length = 0;
      el('log').textContent = '';
    });

    renderChannelHeader();
    ui.refreshAccounts();
    ui.setStatus(CHANNELS[0].hint, false);
  }

  if (document.readyState === 'loading') {
    listen(document, 'DOMContentLoaded', mountUI, { once: true });
  } else {
    mountUI();
  }
  return 'login';
}
