'use strict';

const { loginChannel, ipc, validCredentials, partnerServerEntry } = require('./account-pages.cjs');

function connect() {
  if (window.top !== window) return;
  const channel = loginChannel(location.href);
  if (!channel) return;
  const { ipcRenderer } = require('electron');
  let pending = null;
  let expiry;
  let filling = false;
  let attempt;
  let autoSave = false;
  const accountKey = value => typeof value === 'string' ? value.trim().toLowerCase() : '';
  const clear = () => { clearTimeout(expiry); pending = null; };
  function capture(fields, source) {
    if (filling || !autoSave || loginChannel(location.href) !== channel) return;
    clear();
    if (!visible(fields.password) || !visible(fields.username)) return;
    const credentials = { username: fields.username.value.trim(), password: fields.password.value };
    if (!validCredentials(credentials)) return;
    attempt = null;
    pending = { credentials, source, start: performance.now() };
    expiry = setTimeout(clear, 5 * 60 * 1000);
  }
  function save() {
    if (!pending || !autoSave || loginChannel(location.href) !== channel) return;
    const { credentials } = pending;
    clear();
    // Queue before a synchronous location change in the successful callback.
    // Never break the native login if the host has already gone away.
    try { ipcRenderer.sendSync(ipc.save, credentials); } catch (_) {}
  }
  function fields(doc, ids) {
    const [form, username, password, submit] = ids.map(id => doc.getElementById(id));
    if (!form || !username || password?.type !== 'password' || !submit ||
      username.form !== form || password.form !== form || submit.form !== form) return null;
    return { form, username, password, submit };
  }
  const visible = element => !!element?.getClientRects().length;
  const officialFields = () => fields(document, ['SGS_login-form', 'SGS_login-account', 'SGS_login-password', 'SGS_login-btn']);

  function watchForm(doc, getFields, source) {
    // Some SDKs submit directly from a click or Enter. Others dispatch a real
    // form submit. Observe these only on the identified password form.
    let enterTarget, controlSubmitted = false;
    const listen = event => {
      if (!event.isTrusted || filling || event.isComposing || event.repeat || !autoSave) return;
      if (event.type.startsWith('key') && event.key !== 'Enter') return;
      const form = getFields();
      if (!form) return;
      if (event.type === 'click' ? !form.submit.contains(event.target) :
          event.type === 'submit' ? event.target !== form.form :
          ![form.password, form.username, form.submit].includes(event.target)) return;
      if (source && partnerDocument() !== doc) return;
      if (event.type === 'keyup' && event.target === enterTarget) { enterTarget = null; return; }
      if (event.type === 'keydown') enterTarget = event.target;
      if (event.type === 'submit') {
        if (attempt || pending || controlSubmitted) return;
      } else {
        // A synchronous success can clear pending before the browser emits
        // the corresponding submit. Never recreate an already consumed save.
        controlSubmitted = true;
        setTimeout(() => { controlSubmitted = false; }, 0);
      }
      capture(form, source);
    };
    for (const name of ['click', 'keydown', 'keyup', 'submit']) doc.addEventListener(name, listen, true);
    doc.addEventListener('input', event => {
      if (!event.isTrusted) return;
      const form = getFields();
      if (form && (event.target === form.username || event.target === form.password)) {
        enterTarget = null;
        clear();
        attempt = null;
      }
    }, true);
  }

  function watchOfficial() {
    watchForm(document, officialFields);
    document.addEventListener('click', event => {
      if (!event.isTrusted) return;
      if (event.target.closest?.('#toggleThirdLogin, #sgsRegBtn, #thirdLoginPop, #sgsSmsPop')) {
        clear();
        attempt = null;
      }
    }, true);
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      const result = Reflect.apply(setItem, this, arguments);
      // The official password SDK writes this key in its successful login callback.
      if (key === 'SGS_LASTLOGIN_ACCOUNT1' && this === localStorage) {
        if (pending) {
          if (accountKey(value) === accountKey(pending.credentials.username)) save();
          else clear();
        }
        if (attempt) {
          if (accountKey(value) === accountKey(attempt.username)) {
            try { ipcRenderer.sendSync(ipc.authenticated, attempt.id); } catch (_) {}
          }
          attempt = null;
        }
      }
      return result;
    };
  }

  const partnerOrigin = 'https://ptlogin.4399.com';
  function partnerDocument(requireVisible = true) {
    const iframe = document.getElementById('popup_login_frame');
    if (!iframe || (requireVisible && !visible(iframe))) return null;
    try {
      const doc = iframe.contentDocument;
      const url = new URL(doc.URL);
      if (url.origin === partnerOrigin && url.pathname === '/ptlogin/loginFrame.do' &&
        url.searchParams.get('appId') === 'sgs' && url.searchParams.get('gameId') === 'wd') return doc;
    } catch (_) {}
    return null;
  }
  function partnerFields(doc = partnerDocument()) {
    const form = doc && fields(doc, ['login_form', 'username', 'j-password', 'j-login-submit-btn']);
    if (!form) return null;
    try {
      const action = new URL(form.form.action);
      return action.origin === partnerOrigin && action.pathname === '/ptlogin/login.do' && form.form.method === 'post' ? form : null;
    } catch (_) { return null; }
  }
  const watched = new WeakSet();
  const frames = new WeakSet();
  let sdk;
  function watchPartnerFrame() {
    const iframe = document.getElementById('popup_login_frame');
    if (iframe && !frames.has(iframe)) {
      frames.add(iframe);
      iframe.addEventListener('load', watchPartnerFrame);
    }
    const doc = partnerDocument(false);
    if (doc && !watched.has(doc)) {
      watched.add(doc);
      watchForm(doc, () => partnerFields(doc), doc.defaultView);
    }
    if (sdk === window.UniLogin || typeof window.UniLogin?.loginPostHandle !== 'function' ||
        typeof window.UniLogin?.defaultPostLogin !== 'function') return;
    sdk = window.UniLogin;
    const handle = sdk.loginPostHandle;
    const postLogin = sdk.defaultPostLogin;
    sdk.loginPostHandle = function (params) {
      if (pending && params?.source !== '4399') clear();
      if (pending && fromPasswordResponse(pending.source)) pending.accepted = true;
      const result = Reflect.apply(handle, this, arguments);
      confirmPartner();
      return result;
    };
    sdk.defaultPostLogin = function (isRegistration) {
      if (isRegistration) clear();
      else confirmPartner();
      return Reflect.apply(postLogin, this, arguments);
    };
  }
  function confirmPartner() {
    if (!pending) return;
    try {
      const current = window.UniLogin;
      const uid = current?.getUid?.();
      if (!uid || uid === '0') return;
      const name = accountKey(String(current.getUname?.() ?? ''));
      if (name && name !== accountKey(pending.credentials.username)) { clear(); return; }
      if (pending.accepted || (name && fromPasswordResponse(pending.source) && current.getUserLoginType?.() === '4399')) save();
    } catch (_) {}
  }
  function fromPasswordResponse(source) {
    try {
      const url = new URL(source.location.href);
      return url.origin === partnerOrigin && url.pathname === '/ptlogin/login.do';
    } catch (_) { return false; }
  }
  function watchPartner() {
    new MutationObserver(watchPartnerFrame).observe(document, { childList: true, subtree: true });
    window.addEventListener('load', watchPartnerFrame, true);
    window.addEventListener('message', event => {
      // 4399 also dispatches the callback through its frame messenger.
      const message = event.data;
      if (pending && event.isTrusted && event.origin === partnerOrigin && event.source === pending.source &&
        message?.type === 'UniLogin.loginPostHandle' && message.params?.source === '4399') {
        pending.accepted = true;
        queueMicrotask(confirmPartner);
      }
    }, true);
    document.addEventListener('click', event => {
      if (event.isTrusted && event.target.closest?.('#phoneLoginSelector, #qrLoginSelector, #regSelector, .loginout')) clear();
    }, true);
    watchPartnerFrame();
  }

  // Keep both providers in isolated worlds. Only use their password controls.
  function desktopFields() {
    const kw = channel === 5;
    const form = document.querySelector(kw ? '#wrapper' : '.microend-login #pass-merge-module form.pass-form');
    const username = form?.querySelector(kw ? '#username' : 'input[name="userName"], input.pass-text-input-userName');
    const password = form?.querySelector(kw ? '#password' : 'input[name="password"], input.pass-text-input-password');
    const submit = form?.querySelector(kw ? '#go_play' : '.pass-button-submit');
    if (visible(username) && password?.type === 'password' && visible(password) && visible(submit)) {
      return { form, username, password, submit };
    }
  }
  function desktopSuccess() {
    if (attempt) {
      const { id } = attempt;
      attempt = null;
      try { ipcRenderer.sendSync(ipc.authenticated, id); } catch (_) {}
    } else save();
  }
  function watchDesktop() {
    watchForm(document, desktopFields);
    if (channel === 5) {
      // The native page requests game entry only after accepting the password.
      // Observe only the endpoint and timing, never persist its query.
      const check = entries => {
        const submit = attempt || pending;
        if (submit && entries.some(entry => entry.startTime >= submit.start &&
          entry.initiatorType === 'xmlhttprequest' && entry.name.startsWith('https://www.kuaiwan.com/gameapi/page/start/?'))) desktopSuccess();
      };
      const observer = new PerformanceObserver(list => check(list.getEntries()));
      observer.observe({ entryTypes: ['resource'] });
      window.addEventListener('pagehide', () => { check(observer.takeRecords()); observer.disconnect(); }, { once: true });
    } else {
      document.addEventListener('click', event => {
        if (event.target.closest?.('.pass-sms-btn,.mock-to-smg-link,.tang-pass-footerBarQrcode,.tang-pass-footerBarULogin,.pass-sms-link-back')) { clear(); attempt = null; }
      }, true);
      const observer = new MutationObserver(() => {
        if ((attempt || pending) && !document.querySelector('.microend-login') &&
            visible(document.querySelector('.game-microend-wrap .area-right .server-item'))) desktopSuccess();
      });
      observer.observe(document, { childList: true, subtree: true });
      window.addEventListener('pagehide', () => observer.disconnect(), { once: true });
    }
  }

  function fillField(input, value) {
    input.value = value;
    input.dispatchEvent(new input.ownerDocument.defaultView.Event('input', { bubbles: true }));
  }
  function acceptAgreement(form) {
    const agreement = channel === 1 ? document.getElementById('SGS_userProto')
      : [...form.querySelectorAll('input[type="checkbox"]')].find(input => [...(input.labels || [])].some(label => {
        const text = label.textContent;
        return /同意.*(?:用户协议|服务协议|隐私政策)/s.test(text) && !/推广|营销|订阅|记住密码/.test(text);
      }));
    if (agreement?.type !== 'checkbox' || !visible(agreement.parentElement) || agreement.checked) return true;
    agreement.click();
    return agreement.checked;
  }
  async function enterPartner(id, username) {
    for (let i = 0; i < 120 && loginChannel(location.href) === 3; i++) {
      const nativeUser = window.UniLogin?.getUid?.() && window.UniLogin?.getUname?.();
      if (nativeUser && String(nativeUser).toLowerCase() !== username.toLowerCase()) return;
      if (nativeUser) {
        const entry = partnerServerEntry(window);
        if (entry) {
          if (ipcRenderer.sendSync(ipc.authenticated, id)) entry.click();
          return;
        }
      }
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  }

  async function fill(credentials, id) {
    clear();
    let form;
    if (channel === 5 || channel === 9) {
      let switched = false;
      for (let i = 0; i < 65 && loginChannel(location.href) === channel; i++) {
        form = desktopFields();
        if (form) break;
        if (channel === 9 && !switched) {
          const toggle = document.querySelector('.microend-login .tang-pass-footerBarULogin, .microend-login .pass-sms-link-back');
          if (visible(toggle)) { switched = true; toggle.click(); }
        }
        await new Promise(resolve => setTimeout(resolve, 100));
      }
    } else if (channel === 1) {
      form = officialFields();
      for (let i = 0; i < 45 && !form && loginChannel(location.href) === channel; i++) {
        await new Promise(resolve => setTimeout(resolve, 100));
        form = officialFields();
      }
      if (['thirdLoginPop', 'sgsSmsPop', 'sgsRegPop'].some(id => visible(document.getElementById(id)))) return 'form';
    } else {
      if (window.UniLogin?.getUid?.()) {
        if (String(window.UniLogin.getUname?.()).toLowerCase() !== credentials.username.trim().toLowerCase()) return 'signed-in';
        void enterPartner(id, credentials.username.trim()).catch(() => {});
        return 'submitted';
      }
      form = partnerFields();
      if (!form && typeof window.UniLogin?.showPopupUsernameLogin === 'function') {
        // This SDK accepts a password argument in its iframe URL. Open its form with no credentials.
        window.UniLogin.showPopupUsernameLogin();
        for (let i = 0; i < 50 && !form; i++) {
          await new Promise(resolve => setTimeout(resolve, 120));
          form = partnerFields();
        }
      }
    }
    if (!form || !visible(form.form) || !visible(form.password) || loginChannel(location.href) !== channel) return 'form';
    if (channel === 3 && (partnerDocument() !== form.form.ownerDocument || window.UniLogin?.getUid?.())) return 'form';
    if (!acceptAgreement(form.form)) return 'agreement';
    const account = credentials.username.trim();
    fillField(form.username, account);
    fillField(form.password, credentials.password);
    if (channel !== 3) attempt = { id, username: account, start: performance.now() };
    filling = true;
    try {
      form.submit.click();
    } finally { filling = false; }
    if (channel === 3) void enterPartner(id, account).catch(() => {});
    return 'submitted';
  }

  if (channel === 1) watchOfficial(); else if (channel === 3) watchPartner(); else watchDesktop();
  window.addEventListener('pagehide', () => { clear(); attempt = null; });
  ipcRenderer.on(ipc.autoSave, (_, enabled) => {
    autoSave = enabled === true;
    if (!autoSave) clear();
  });
  ipcRenderer.on(ipc.fill, async (_, id) => {
    if (loginChannel(location.href) !== channel) return;
    let status = 'form';
    try {
      const credentials = await ipcRenderer.invoke(ipc.take, id);
      if (validCredentials(credentials)) status = await fill(credentials, id);
    } catch (_) {}
    ipcRenderer.send(ipc.result, id, status);
  });
  autoSave = ipcRenderer.sendSync(ipc.ready) === true;
}

try { connect(); } catch (_) {}
