'use strict';
// Microclient runtime 1.0.35
var MobileSkinSecurity = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // <stdin>
  var stdin_exports = {};
  __export(stdin_exports, {
    PRIVATE_HTTP_LIMIT: () => PRIVATE_HTTP_LIMIT,
    PRIVATE_HTTP_TIMEOUT: () => PRIVATE_HTTP_TIMEOUT,
    mobileSkinPartialLength: () => mobileSkinPartialLength,
    privateHttpRequest: () => privateHttpRequest,
    toolboxDownloadRequest: () => toolboxDownloadRequest
  });

  // src/core/distribution.js
  var GITHUB_UPDATE_URL = "https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/main";
  var DOWNLOAD_UPDATE_URL = "https://dl.3gs.xyz";
  var GITHUB_MARKET_URL = GITHUB_UPDATE_URL + "/plugins";
  var DOWNLOAD_MARKET_URL = DOWNLOAD_UPDATE_URL + "/plugins";

  // src/shared/stargazing-source.js
  var STARGAZING_SITE = "https://gx.95chong.cn/";
  var STARGAZING_REPORT = STARGAZING_SITE + "api/report";
  var STARGAZING_SYNC_PATH = "/v1/stargazing/report";
  var STARGAZING_REPORT_LIMIT = 1024 * 1024;

  // src/core/mobile-skin-download.js
  var MiB = 1024 * 1024;
  var cloudRoot = "https://mres.sanguosha.cn";
  var cloudPrefix = "/update_cloud/public/";
  var pictures = /^ui\/(?:face|sface|bface|icon)\/(?:skin|char)(?:\/(?:horSkin|horChar))?\/[a-f0-9]{32}\.(?:png|jpe?g)$/i;
  var sounds = /^audio\/(?:skill|dead|effect|victory)\/[a-f0-9]{32}\.mp3$/i;
  var motion = /^ui\/face\/skin\/dynamicSkin\/[a-f0-9]{32}\.zip$/i;
  var configZips = /^\/\/config\/clients_[1-9]\d?\.\d{1,2}\.\d{1,2}_formal_\d{12}_[a-z0-9]{4,16}\/config(_list|[1-9]\d{0,2})\.zip$/;
  var pcDownload = /^\/pcgame\/81002\/[1-9]\d?\.\d{1,2}\.\d{1,2}\/(gameInfo\.json|game_\d{8,16}_\d{6,12}\.zip)$/;
  var configParams = {
    subv: "0",
    l: "0",
    ct: "windows",
    dm: "PC",
    sv: "Windows",
    vc: "1",
    pkg: "com.bf.sgs.hdexp",
    area: "0",
    is_gzip: "0",
    HWthirdAc: "0",
    astc: "0",
    config_list_inc: "1",
    is_xxtea: "1"
  };
  var installerArchiveLimit = 4294967295;
  var installerRangeLimit = 24 * MiB;
  var installerSuffixLimit = 65557;
  function validConfigQuery(params) {
    var _a, _b, _c;
    const keys = Array.from(params.keys());
    const selectors = ["c", "v", "key_v"];
    if (new Set(keys).size !== keys.length || keys.length !== Object.keys(configParams).length + selectors.length || Object.entries(configParams).some(([name, value]) => params.get(name) !== value)) return false;
    return /^(?:[A-Za-z0-9+/]{16}|[A-Za-z0-9+/]{22}==)$/.test((_a = params.get("c")) != null ? _a : "") && /^(?:[A-Za-z0-9+/]{22}==|[A-Za-z0-9+/]{27}=|[A-Za-z0-9+/]{32})$/.test((_b = params.get("v")) != null ? _b : "") && /^\d{11}$/.test((_c = params.get("key_v")) != null ? _c : "");
  }
  function installerRange(range, limit) {
    if (range && typeof range === "object") {
      const { suffix, start, end } = range, fields = Object.keys(range);
      if (fields.length === 1 && fields[0] === "suffix" && Number.isSafeInteger(suffix) && suffix >= 1 && suffix <= Math.min(limit, installerSuffixLimit)) {
        return { range: { suffix }, headers: { Range: `bytes=-${suffix}` }, limit: suffix };
      }
      if (fields.length === 2 && fields.includes("start") && fields.includes("end") && Number.isSafeInteger(start) && Number.isSafeInteger(end) && start >= 0 && end >= start && end < installerArchiveLimit && end - start + 1 <= limit) {
        return { range: { start, end }, headers: { Range: `bytes=${start}-${end}` }, limit: end - start + 1 };
      }
    }
    throw new Error("\u79FB\u52A8\u7248\u5B89\u88C5\u5305\u4EC5\u5141\u8BB8\u8BFB\u53D6\u6307\u5B9A\u7684\u6709\u9650\u533A\u95F4");
  }
  function mobileSkinRequest(value, requestedLimit, range) {
    var _a;
    let url;
    try {
      if (typeof value === "string" && value.length <= 512) url = new URL(value);
    } catch {
    }
    if (!url || url.username || url.password || value.includes("#")) throw new Error("\u79FB\u52A8\u7248\u76AE\u80A4\u8D44\u6E90\u5730\u5740\u65E0\u6548");
    const versionHost = url.origin === "https://waym.sanguosha.cn";
    const configMetadata = versionHost && url.pathname === "/config/";
    if (configMetadata ? !validConfigQuery(url.searchParams) : url.search) throw new Error("\u79FB\u52A8\u7248\u76AE\u80A4\u8D44\u6E90\u5730\u5740\u65E0\u6548");
    let max, installer = false;
    if (configMetadata) max = 128 * 1024;
    else if (versionHost && url.pathname === "/update/cloud.php") max = 16 * 1024;
    if (url.origin === cloudRoot && url.pathname.startsWith(cloudPrefix)) {
      const asset = url.pathname.slice(cloudPrefix.length);
      if (/^cloud_[1-9]\d{4,11}\.zip$/.test(asset)) max = 16 * MiB;
      else if (motion.test(asset)) max = 64 * MiB;
      else if (pictures.test(asset)) max = 12 * MiB;
      else if (sounds.test(asset)) max = 4 * MiB;
    } else if (url.origin === cloudRoot) {
      const config = configZips.exec(url.pathname);
      if (config) max = config[1] === "_list" ? 256 * 1024 : 4 * MiB;
    } else if (url.origin === "https://download.sanguosha.cn") {
      const file = (_a = pcDownload.exec(url.pathname)) == null ? void 0 : _a[1];
      if (file) {
        installer = file !== "gameInfo.json";
        max = installer ? installerRangeLimit : 16 * 1024;
      }
    }
    if (!max) throw new Error("\u79FB\u52A8\u7248\u76AE\u80A4\u8D44\u6E90\u5730\u5740\u4E0D\u5728\u6E38\u5361\u5141\u8BB8\u8303\u56F4\u5185");
    if (requestedLimit !== void 0 && (!Number.isSafeInteger(requestedLimit) || requestedLimit < 1)) {
      throw new Error("\u79FB\u52A8\u7248\u76AE\u80A4\u8D44\u6E90\u4E0B\u8F7D\u4E0A\u9650\u65E0\u6548");
    }
    if (!installer && range !== void 0) throw new Error("\u79FB\u52A8\u7248\u76AE\u80A4\u8D44\u6E90\u7C7B\u578B\u4E0D\u652F\u6301\u5206\u6BB5\u8BFB\u53D6");
    const limit = Math.min(requestedLimit != null ? requestedLimit : max, max);
    return {
      url: url.href,
      limit,
      timeout: max >= 16 * MiB ? 9e4 : 25e3,
      ...installer ? installerRange(range, limit) : {}
    };
  }
  var stargazingRequest = Object.freeze({ url: STARGAZING_REPORT, limit: MiB, timeout: 25e3, label: "\u89C2\u661F\u6570\u636E" });
  function toolboxDownloadRequest(url, limit, range) {
    if (url === STARGAZING_REPORT) {
      if (range !== void 0 || limit !== void 0 && limit !== stargazingRequest.limit) {
        throw new Error("\u89C2\u661F\u6570\u636E\u53EA\u652F\u6301\u8BFB\u53D6\u5B8C\u6574\u62A5\u544A");
      }
      return stargazingRequest;
    }
    return mobileSkinRequest(url, limit, range);
  }
  function mobileSkinPartialLength(request, status, contentRange, contentLength, contentEncoding) {
    var _a;
    if (status !== 206) throw new Error(`\u79FB\u52A8\u7248\u5B89\u88C5\u5305\u672A\u8FD4\u56DE\u6307\u5B9A\u5206\u6BB5\uFF08HTTP ${status}\uFF09`);
    const fields = /^bytes (0|[1-9]\d{0,9})-(0|[1-9]\d{0,9})\/([1-9]\d{0,9})$/i.exec(contentRange != null ? contentRange : "");
    const [start, end, total] = ((_a = fields == null ? void 0 : fields.slice(1)) != null ? _a : []).map(Number);
    const { range, limit } = request;
    const length = end - start + 1;
    if (!fields || end >= total || total > installerArchiveLimit || length < 1 || length > limit || (range.suffix === void 0 ? start !== range.start || end !== range.end : end !== total - 1 || length !== Math.min(total, range.suffix)) || contentLength != null && (!/^\d+$/.test(contentLength) || Number(contentLength) !== length) || contentEncoding != null && !/^identity$/i.test(contentEncoding)) {
      throw new Error("\u79FB\u52A8\u7248\u5B89\u88C5\u5305\u5206\u6BB5\u54CD\u5E94\u8303\u56F4\u6216\u957F\u5EA6\u65E0\u6548");
    }
    return length;
  }

  // src/shared/sync-paths.js
  var MATCH_SYNC_PATH = "/appearances/sync";
  var LEDGER_SYNC_PATH = "/ledger/sync";
  var PREFERENCES_SYNC_PATH = "/v1/preferences/sync";
  var BACKUP_READ_PATH = "/v1/backup/read";
  var BACKUP_COOLDOWN = 60 * 6e4;
  var PRIVATE_QR_PAIRING_PATH = "/v1/private/scan";

  // src/shared/private-sync-http.js
  var SYNC_SOURCE_HEADER = "X-SGS-Toolbox-Origin";
  var PRIVATE_HTTP_TIMEOUT = 3e4;
  var PRIVATE_HTTP_LIMIT = 24 * 1024 * 1024;
  var privatePaths = /* @__PURE__ */ new Set([
    "/v1/proof",
    "/v1/confirm",
    "/v1/bind",
    "/v1/recover",
    "/v1/unbind",
    "/v1/private/request",
    "/v1/private/join",
    "/v1/private/release",
    "/v1/private/view",
    "/v1/private/bind-credential",
    PRIVATE_QR_PAIRING_PATH,
    PREFERENCES_SYNC_PATH,
    LEDGER_SYNC_PATH,
    MATCH_SYNC_PATH,
    BACKUP_READ_PATH,
    STARGAZING_SYNC_PATH
  ]);
  function privateHttpRequest({ url, body, device }, source) {
    if (typeof url !== "string" || url.length > 512 || typeof body !== "string" || body.length > PRIVATE_HTTP_LIMIT || !/^https?:\/\/(?:web\.sanguosha\.com|127\.0\.0\.1:17321)$/.test(source) || device !== void 0 && (typeof device !== "string" || !/^[a-zA-Z0-9_-]{43}$/.test(device))) throw new Error("\u79C1\u6709\u540C\u6B65\u8BF7\u6C42\u683C\u5F0F\u65E0\u6548");
    const address = new URL(url);
    if (address.protocol !== "http:" || !privatePaths.has(address.pathname) || url !== address.origin + address.pathname)
      throw new Error("\u79C1\u6709\u540C\u6B65\u5730\u5740\u65E0\u6548");
    return { url, body, headers: {
      "Content-Type": "application/json",
      [SYNC_SOURCE_HEADER]: source,
      ...device && { Authorization: "Bearer " + device }
    } };
  }
  return __toCommonJS(stdin_exports);
})();

"use strict";
var MicroclientAccounts = (() => {
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
    get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
  }) : x)(function(x) {
    if (typeof require !== "undefined") return require.apply(this, arguments);
    throw Error('Dynamic require of "' + x + '" is not supported');
  });
  var __commonJS = (cb, mod) => function __require2() {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  };

  // microclient/account-pages.cjs
  var require_account_pages = __commonJS({
    "microclient/account-pages.cjs"(exports, module) {
      "use strict";
      var pages = {
        1: "https://web.sanguosha.com/login/air/client/h5/index",
        3: "https://my.4399.com/yxsgs/wd-home"
      };
      var ipc = {
        save: "sgs-toolbox:accounts-save:v1",
        fill: "sgs-toolbox:accounts-fill:v1",
        take: "sgs-toolbox:accounts-take:v1",
        result: "sgs-toolbox:accounts-result:v1"
      };
      function loginChannel(value) {
        try {
          const url = new URL(value);
          return Object.keys(pages).map(Number).find((id) => pages[id] === url.origin + url.pathname) || 0;
        } catch (_) {
          return 0;
        }
      }
      function validCredentials(value) {
        return value && typeof value.username === "string" && value.username.length <= 128 && !!value.username.trim() && !/[\u0000-\u001f\u007f]/.test(value.username) && typeof value.password === "string" && value.password.length > 0 && value.password.length <= 256;
      }
      module.exports = { ipc, loginChannel, validCredentials };
    }
  });

  // microclient/accounts-store.cjs
  var require_accounts_store = __commonJS({
    "microclient/accounts-store.cjs"(exports, module) {
      "use strict";
      var fs = __require("fs").promises;
      var path = __require("path");
      var { spawn } = __require("child_process");
      var { randomBytes } = __require("crypto");
      var { validCredentials } = require_account_pages();
      function validAccountName(value) {
        return typeof value === "string" && [...value].length <= 32 && !/[\p{Cc}\p{Cf}]/u.test(value);
      }
      function protect(channel, operation, input) {
        const exe = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
        const script = [
          "$ErrorActionPreference = 'Stop'",
          "Add-Type -AssemblyName System.Security",
          "$bytes = [Convert]::FromBase64String([Console]::In.ReadToEnd())",
          `$entropy = [Text.Encoding]::ASCII.GetBytes('SGS Toolbox Microclient Accounts v1/${channel}')`,
          `$output = [Security.Cryptography.ProtectedData]::${operation}($bytes, $entropy, 'CurrentUser')`,
          "[Console]::Out.Write([Convert]::ToBase64String($output))"
        ].join("; ");
        return new Promise((resolve, reject) => {
          const error = () => new Error("Windows \u8D26\u53F7\u52A0\u5BC6\u5B58\u50A8\u4E0D\u53EF\u7528");
          const child = spawn(exe, ["-NoProfile", "-NonInteractive", "-Command", script], {
            windowsHide: true,
            stdio: ["pipe", "pipe", "ignore"]
          });
          let output = "";
          const timer = setTimeout(() => {
            child.kill();
            reject(error());
          }, 1e4);
          child.stdout.setEncoding("ascii");
          child.stdout.on("data", (chunk) => {
            output += chunk;
          });
          child.stdin.on("error", () => {
          });
          child.on("error", () => {
            clearTimeout(timer);
            reject(error());
          });
          child.on("close", (code) => {
            clearTimeout(timer);
            if (code === 0 && /^[\w+/]+={0,2}$/.test(output)) resolve(Buffer.from(output, "base64"));
            else reject(error());
          });
          child.stdin.end(input.toString("base64"), "ascii");
        });
      }
      function createStore(getDirectory) {
        const queues = /* @__PURE__ */ new Map();
        const cache = /* @__PURE__ */ new Map();
        const location = (channel) => path.join(getDirectory(), `sgs-toolbox-accounts-${channel}.dpapi`);
        async function read(channel) {
          if (cache.has(channel)) return cache.get(channel);
          const encrypted = await fs.readFile(location(channel)).catch((error) => {
            if (error.code !== "ENOENT") throw error;
            return null;
          });
          let entries = [];
          if (encrypted) {
            if (encrypted.length > 1024 * 1024) throw new Error("\u8D26\u53F7\u5B58\u50A8\u6587\u4EF6\u5F02\u5E38");
            const plain = await protect(channel, "Unprotect", encrypted);
            try {
              const value = JSON.parse(plain.toString("utf8"));
              if (value.version !== 1 || !Array.isArray(value.entries) || !value.entries.every((entry) => validCredentials(entry) && typeof entry.id === "string" && /^[a-f0-9]{24}$/.test(entry.id) && (entry.name === void 0 || validAccountName(entry.name)))) {
                throw new Error("\u8D26\u53F7\u5B58\u50A8\u6587\u4EF6\u5F02\u5E38");
              }
              entries = value.entries;
            } finally {
              plain.fill(0);
            }
          }
          cache.set(channel, entries);
          return entries;
        }
        async function write(channel, entries) {
          const file = location(channel);
          const temp = file + "." + randomBytes(8).toString("hex") + ".tmp";
          const plain = Buffer.from(JSON.stringify({ version: 1, entries }));
          try {
            const encrypted = await protect(channel, "Protect", plain);
            await fs.mkdir(path.dirname(file), { recursive: true });
            await fs.writeFile(temp, encrypted, { mode: 384, flag: "wx" });
            await fs.rename(temp, file);
            cache.set(channel, entries);
          } finally {
            plain.fill(0);
            await fs.unlink(temp).catch(() => {
            });
          }
        }
        function enqueue(channel, action) {
          if (channel !== 1 && channel !== 3) throw new Error("\u5F53\u524D\u6E20\u9053\u4E0D\u652F\u6301\u8D26\u53F7\u7BA1\u7406");
          const work = (queues.get(channel) || Promise.resolve()).then(async () => action(await read(channel)));
          queues.set(channel, work.catch(() => {
          }));
          return work;
        }
        return {
          list: (channel) => enqueue(channel, (entries) => entries.map(({ id, username, name }) => ({ id, username, name: name || "" }))),
          get: (channel, id) => enqueue(channel, (entries) => entries.find((entry) => entry.id === id)),
          remove: (channel, id) => enqueue(channel, async (entries) => {
            const remaining = entries.filter((entry) => entry.id !== id);
            if (remaining.length !== entries.length) await write(channel, remaining);
          }),
          rename: (channel, id, value) => enqueue(channel, async (entries) => {
            if (!validAccountName(value)) throw new Error("\u8D26\u53F7\u540D\u79F0\u6700\u591A\u4E3A 32 \u5B57\uFF0C\u8BF7\u53BB\u6389\u63A7\u5236\u5B57\u7B26\u3002");
            const entry = entries.find((item) => item.id === id);
            if (!entry) throw new Error("\u6B64\u8D26\u53F7\u5DF2\u5220\u9664\u3002");
            const name = value.trim();
            if (name !== (entry.name || "")) await write(channel, entries.map((item) => item === entry ? { ...entry, name } : item));
          }),
          save: (channel, credentials) => enqueue(channel, async (entries) => {
            const { username, password } = credentials;
            const previous = entries.find((entry) => entry.username.toLowerCase() === username.toLowerCase());
            if (previous && previous.password === password) return { id: previous.id, changed: false };
            const id = previous ? previous.id : randomBytes(12).toString("hex");
            await write(channel, [{ id, username, password, ...(previous == null ? void 0 : previous.name) ? { name: previous.name } : {} }, ...entries.filter((entry) => entry.id !== id)]);
            return { id, changed: true, updated: !!previous };
          })
        };
      }
      module.exports = { createStore };
    }
  });

  // microclient/accounts-shell.cjs
  var require_accounts_shell = __commonJS({
    "microclient/accounts-shell.cjs"(exports, module) {
      "use strict";
      function mountAccounts(mountLocalSyncPanel, mountGithubQuality) {
        var _a;
        const request = window.__SGS_TOOLBOX_CHANNEL__;
        const primary = document.getElementById("wb");
        if (typeof request !== "function" || !primary || document.getElementById("sgs-game-tabs")) return;
        primary.dataset.sgsGameTab = "primary";
        for (const suffix of ["", "-menu", "-toast", "-style", "-script"]) {
          (_a = document.getElementById("sgs-toolbox-channel" + suffix)) == null ? void 0 : _a.remove();
        }
        const style = document.createElement("style");
        style.textContent = `
    #sgs-game-tabs {
      position:fixed; top:0; left:106px; right:71px; height:30px; z-index:100008; box-sizing:border-box;
      display:flex; align-items:center; gap:5px; padding:0 4px;
    }
    #sgs-window-tools {
      position:fixed; right:12px; bottom:0; height:50px; z-index:100009;
      display:flex; align-items:center; gap:6px; -webkit-app-region:no-drag;
    }
    .sgs-microclient-controls {
      color:#e7d7b7; font:12px/1.4 "Microsoft YaHei","PingFang SC",sans-serif;
    }
    .sgs-microclient-controls *, .sgs-microclient-controls *::before { box-sizing:border-box }
    .sgs-microclient-controls [hidden], html[data-sgs-game-fullscreen] .sgs-microclient-controls { display:none !important }
    webview[data-sgs-game-tab] { top:30px !important; background:#171410; z-index:0 }
    webview[data-sgs-game-tab][aria-hidden=true] { pointer-events:none }
    webview[data-sgs-game-tab][aria-hidden=true][data-sgs-transition-source] { z-index:1 }
    webview[data-sgs-game-tab][aria-hidden=false] { z-index:2 }
    html[data-sgs-game-fullscreen] webview[data-sgs-game-tab] { top:0 !important; bottom:0 !important }
    html[data-sgs-game-tabs] #eBottomDiv {
      max-width:max(0px, calc(100% - var(--sgs-footer-reserved, 0px))); box-sizing:border-box;
      padding-right:10px; white-space:nowrap; overflow-x:auto; overflow-y:hidden;
    }
    html[data-sgs-game-tabs] #eBottomDiv::-webkit-scrollbar { height:4px }
    html[data-sgs-game-tabs] #eBottomDiv::-webkit-scrollbar-thumb { background:#6b5333; border-radius:4px }
    html[data-sgs-footer-collapse~=native] #eBottomDiv > [data-sgs-stock-footer-control],
    html[data-sgs-footer-collapse~=guide] #sgs-room-shortcuts,
    html[data-sgs-footer-collapse~=github] #sgs-microclient-github { display:none }
    #sgs-room-roster { display:inline-flex; align-items:center; gap:7px; height:44px; margin-left:24px; vertical-align:top; white-space:nowrap }
    html[data-sgs-footer-collapse~=native] #sgs-room-roster { margin-left:10px }
    #sgs-room-roster[hidden] { display:none }
    #sgs-room-roster:focus-visible { outline:1px solid #e6bf7a; outline-offset:-1px; border-radius:6px }
    .sgs-room-member { display:inline-flex; align-items:center; gap:6px; flex:none; padding:3px 8px; border:1px solid #483c2b;
      border-radius:6px; background:#26211b; color:#c9bfae; line-height:1.4 }
    .sgs-room-member[data-active] { border-color:#856b43; background:#33291d }
    .sgs-room-member strong, .sgs-room-member span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
    .sgs-room-member strong { max-width:14em; color:#ecd5a6; font-weight:600 }
    .sgs-room-member .sgs-room-name { max-width:10em }
    .sgs-room-member .sgs-room-role { color:#d1ad71; font-size:10px }
    .sgs-microclient-controls button, .sgs-microclient-controls input {
      color:inherit; font:inherit; -webkit-app-region:no-drag;
    }
    .sgs-microclient-controls button {
      display:inline-flex; align-items:center; justify-content:center; gap:5px;
      height:26px; min-width:26px; padding:0 7px; white-space:nowrap; border:1px solid transparent;
      background:transparent; border-radius:6px; cursor:pointer;
    }
    .sgs-microclient-controls button:hover:not(:disabled), .sgs-microclient-controls button[aria-expanded=true] { background:#3c3021; color:#ffebbe }
    .sgs-microclient-controls button:focus-visible, .sgs-microclient-controls input:focus-visible { outline:2px solid #e0b96f; outline-offset:-2px }
    .sgs-microclient-controls button:disabled { cursor:default; opacity:.55 }
    #sgs-game-tabs svg { width:15px; height:15px; flex:none }
    #sgs-window-tools > button[data-control] {
      width:26px; height:24px; padding:0; border:1px solid #554831; border-radius:12px;
      background:linear-gradient(#352b1e,#1a1712);
    }
    #sgs-window-tools > button[data-control]:hover, #sgs-window-tools > button[data-control][aria-expanded=true] {
      background:#3c3021; border-color:#947241; color:#ffebbe;
    }
    #sgs-window-tools > button[data-control] svg { width:16px; height:16px; flex:none }
    #sgs-room-shortcuts { flex:none; display:grid; grid-template-columns:max-content max-content; gap:2px 12px;
      color:#cfc0a4; font-size:11px; padding:0 4px }
    #sgs-room-shortcuts > span { display:inline-flex; align-items:baseline; gap:5px; white-space:nowrap }
    #sgs-room-shortcuts kbd { font:600 11px/1.25 "Microsoft YaHei",sans-serif; color:#f3d79d }
    #sgs-window-tools [data-sync-icon] { display:none }
    #sgs-window-tools [data-sync-state=off] [data-sync-icon=off] { display:inline; color:#b9a789 }
    #sgs-window-tools [data-sync-state=unbound] [data-sync-icon=unbound] { display:inline; color:#f0c67e }
    #sgs-window-tools [data-sync-state=active] [data-sync-icon=active] { display:inline; color:#b2d4b1 }
    #sgs-game-tabs [role=tablist] { display:flex; flex:0 1 auto; gap:4px; min-width:0; align-items:center; overflow-x:auto; scrollbar-width:none; -webkit-app-region:no-drag }
    #sgs-game-tabs [role=tablist]::-webkit-scrollbar { display:none }
    #sgs-game-tabs .sgs-game-tab {
      flex:0 0 auto; display:flex; min-width:58px; align-items:center; overflow:hidden;
      border:1px solid #4b3c2b; border-radius:7px; background:#211d17;
    }
    #sgs-game-tabs .sgs-game-tab[data-active=true] { border-color:#937246; background:#3b2e1d; box-shadow:inset 0 1px #f8cb7723 }
    #sgs-game-tabs [role=tab] { min-width:0; justify-content:flex-start; max-width:clamp(65px,24vw,188px); gap:6px }
    #sgs-game-tabs .sgs-game-tab[data-active=true] [role=tab] { color:#ffe3a5 }
    #sgs-game-tabs .sgs-tab-label { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
    #sgs-game-tabs .sgs-tab-channel { flex:none; color:#cbb58d; font-size:10px }
    #sgs-game-tabs .sgs-tab-close { padding:0 3px; min-width:22px; color:#c7b69b }
    #sgs-game-tabs .sgs-tab-close svg { width:12px }
    #sgs-game-tabs > button { flex:none }
    #sgs-game-tabs [data-control=accounts] { margin-left:auto }
    #sgs-window-core { display:flex; align-items:center; gap:4px }
    #sgs-window-tools #sgs-window-core:empty { display:none }
    #sgs-window-tools[data-settings-open] #sgs-toolbox-core-toast { visibility:hidden }
    .sgs-microclient-controls .sgs-tab-panel {
      position:absolute; max-height:calc(100vh - 48px); overflow:auto;
      width:min(320px, calc(100vw - 18px)); padding:8px; border:1px solid #6b5333;
      border-radius:9px; background:linear-gradient(#2c251c,#1c1915); box-shadow:0 9px 26px #000a;
      -webkit-app-region:no-drag;
    }
    #sgs-game-tabs .sgs-tab-panel { top:30px }
    #sgs-window-tools .sgs-tab-panel { right:0; bottom:50px; max-height:calc(100vh - 82px) }
    #sgs-game-tabs [data-panel=create] { left:9px; width:min(275px, calc(100vw - 18px)) }
    #sgs-game-tabs [data-panel=accounts] { right:0 }
    .sgs-microclient-controls .sgs-tab-heading { display:block; padding:3px 4px 7px; color:#f3e0b4; font-weight:600 }
    #sgs-game-tabs .sgs-tab-choices { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:5px }
    #sgs-game-tabs .sgs-tab-choices button { background:#3a2d1d; border-color:#6a5234; height:30px }
    #sgs-game-tabs .sgs-tab-closed { display:grid; gap:3px; margin-top:8px; padding-top:6px; border-top:1px solid #483a28 }
    #sgs-game-tabs .sgs-tab-closed button { justify-content:flex-start }
    #sgs-game-tabs .sgs-account-groups { display:grid; gap:8px }
    #sgs-game-tabs .sgs-account-group + .sgs-account-group { border-top:1px solid #483a28; padding-top:7px }
    #sgs-game-tabs .sgs-account-rows { display:grid; gap:3px }
    #sgs-game-tabs .sgs-account-row { display:grid; grid-template-columns:minmax(0,1fr) 29px 29px; align-items:center; gap:3px }
    #sgs-game-tabs .sgs-account-row button:first-child { justify-content:flex-start }
    #sgs-game-tabs .sgs-account-display { padding:0 8px; line-height:26px }
    #sgs-game-tabs .sgs-account-row button { min-width:0 }
    #sgs-game-tabs .sgs-account-row button[aria-label^="\u5220\u9664"] { color:#e1a79a }
    #sgs-game-tabs .sgs-account-editor { display:flex; gap:4px; grid-column:1 / -1; padding:4px 0 }
    #sgs-game-tabs .sgs-account-editor input {
      flex:1 1 auto; min-width:0; border:1px solid #8e7248; border-radius:6px; background:#17130e; padding:3px 6px;
    }
    #sgs-game-tabs .sgs-account-editor button[type=submit] { color:#ffe5aa; background:#503c23 }
    #sgs-game-tabs .sgs-tab-message { display:block; color:#d2bea0; padding:4px; overflow-wrap:anywhere }
    #sgs-game-tabs .sgs-tab-status {
      position:absolute; top:30px; right:0; max-width:calc(100vw - 18px); width:max-content;
      padding:5px 9px; border:1px solid #6b5333; border-radius:7px; background:#2b2319;
      color:#f1ddb1; box-shadow:0 6px 16px #0008; overflow-wrap:anywhere;
    }
    #sgs-game-tabs .sgs-tab-status button { margin-left:4px; color:#ffe0a3 }
    #sgs-window-tools .sgs-startup-options {
      display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:4px;
    }
    #sgs-window-tools [data-startup-presets] {
      margin-top:7px; padding-top:7px; border-top:1px solid #483a28; max-height:min(50vh, 240px);
      overflow:auto; padding-right:3px;
    }
    #sgs-window-tools [data-startup-presets]::-webkit-scrollbar { width:6px }
    #sgs-window-tools [data-startup-presets]::-webkit-scrollbar-thumb { border-radius:4px; background:#6b5333 }
    #sgs-window-tools [data-startup-presets]::-webkit-scrollbar-thumb:hover { background:#947241 }
    #sgs-window-tools .sgs-startup-options button {
      height:29px; border-color:#51432d; font-variant-numeric:tabular-nums;
    }
    #sgs-window-tools .sgs-startup-options button[aria-pressed=true] {
      color:#ffe4a6; border-color:#947241; background:#4a3620;
    }
    #sgs-window-tools [data-startup-status] { display:block; margin-top:6px; padding:2px 4px; color:#cbb797; overflow-wrap:anywhere }
    #sgs-window-tools [data-startup-status][data-error] { color:#f2ab9e }
    #sgs-window-tools [data-panel=sound] { width:min(224px, calc(100vw - 18px)) }
    #sgs-window-tools [data-panel=sound]::-webkit-scrollbar { width:6px }
    #sgs-window-tools [data-panel=sound]::-webkit-scrollbar-thumb { border-radius:4px; background:#6b5333 }
    #sgs-window-tools [data-panel=sound]::-webkit-scrollbar-thumb:hover { background:#947241 }
    #sgs-window-tools .sgs-sound-options {
      display:grid; padding:2px; background:#1b1712; border:1px solid #493c2a; border-radius:7px;
    }
    #sgs-window-tools .sgs-sound-options button {
      position:relative; justify-content:flex-start; height:auto; min-height:29px; padding:4px 9px;
      text-align:left; white-space:normal;
    }
    #sgs-window-tools .sgs-sound-options button[aria-pressed=true] {
      color:#ffe4a6; background:linear-gradient(90deg,#46341f,#2d2419); font-weight:600;
    }
    #sgs-window-tools .sgs-sound-options button[aria-pressed=true]::before {
      content:""; position:absolute; left:2px; top:6px; bottom:6px; width:2px; border-radius:2px; background:#d9b86c;
    }
    #sgs-window-tools [data-sound-status] { display:block; padding:6px 4px 0; overflow-wrap:anywhere }
    #sgs-window-tools [data-sound-status][data-error] { color:#f2ab9e }
    @media(max-width:560px) {
      html[data-sgs-game-tabs] #topDiv #WDVerSion { display:none }
      #sgs-game-tabs { left:33px; gap:3px }
      #sgs-game-tabs [data-control=accounts] span { display:none }
      #sgs-game-tabs [data-panel=accounts], #sgs-game-tabs .sgs-tab-status { position:fixed; right:8px }
      #sgs-window-tools { right:8px }
    }
    @media(max-width:320px) {
      html[data-sgs-game-tabs] #topDiv img[src$="smallicon.png"] { display:none }
      #sgs-game-tabs { left:0; right:68px }
      #sgs-game-tabs [data-panel=create] { left:8px }
      #sgs-game-tabs > [data-control] { width:26px; padding:0 }
      #sgs-window-tools { gap:4px }
    }
  `;
        document.head.append(style);
        document.documentElement.setAttribute("data-sgs-game-tabs", "");
        const bar = document.createElement("section");
        bar.id = "sgs-game-tabs";
        bar.className = "sgs-microclient-controls";
        bar.setAttribute("aria-label", "\u5FAE\u7AEF\u8D26\u53F7\u6807\u7B7E");
        bar.innerHTML = `
    <div role="tablist" aria-label="\u5DF2\u6253\u5F00\u7684\u6E38\u620F\u6807\u7B7E"></div>
    <button type="button" data-control="create" aria-controls="sgs-game-tab-create" aria-expanded="false" aria-label="\u65B0\u5EFA\u6E38\u620F\u6807\u7B7E" title="\u65B0\u5EFA\u6E38\u620F\u6807\u7B7E"></button>
    <button type="button" data-control="accounts" aria-controls="sgs-game-tab-accounts" aria-expanded="false" aria-label="\u7BA1\u7406\u5DF2\u4FDD\u5B58\u7684\u8D26\u53F7" title="\u7BA1\u7406\u5DF2\u4FDD\u5B58\u7684\u8D26\u53F7"></button>
    <section id="sgs-game-tab-create" class="sgs-tab-panel" data-panel="create" aria-label="\u65B0\u5EFA\u6216\u91CD\u65B0\u6253\u5F00\u6E38\u620F\u6807\u7B7E" hidden>
      <strong class="sgs-tab-heading">\u65B0\u5EFA\u6E38\u620F\u6807\u7B7E</strong><div class="sgs-tab-choices"></div><div class="sgs-tab-closed" hidden></div>
    </section>
    <section id="sgs-game-tab-accounts" class="sgs-tab-panel" data-panel="accounts" aria-label="\u5DF2\u4FDD\u5B58\u7684\u8D26\u53F7" hidden>
      <div class="sgs-account-groups"><span class="sgs-tab-message">\u6B63\u5728\u8BFB\u53D6\u8D26\u53F7\u2026</span></div>
    </section>
    <div class="sgs-tab-status" hidden><span role="status"></span><button type="button" hidden>\u547D\u540D</button></div>
  `;
        const windowTools = document.createElement("section");
        windowTools.id = "sgs-window-tools";
        windowTools.className = "sgs-microclient-controls";
        windowTools.setAttribute("aria-label", "\u5FAE\u7AEF\u5DE5\u5177\u680F");
        windowTools.innerHTML = `
    <button type="button" data-control="sound" aria-controls="sgs-game-window-sound" aria-expanded="false" aria-label="\u58F0\u97F3\u8BBE\u7F6E" title="\u58F0\u97F3\u8BBE\u7F6E"></button>
    <button type="button" data-control="resolution" aria-controls="sgs-game-window-resolution" aria-expanded="false" aria-label="\u542F\u52A8\u5206\u8FA8\u7387" title="\u542F\u52A8\u5206\u8FA8\u7387"></button>
    <button type="button" data-control="sync" data-sync-state="off" aria-controls="sgs-microclient-sync" aria-expanded="false" aria-label="\u79C1\u6709\u540C\u6B65\u670D\u52A1\u5668\uFF0C\u672A\u542F\u7528" title="\u79C1\u6709\u540C\u6B65\u670D\u52A1\u5668 \xB7 \u672A\u542F\u7528" hidden></button>
    <div id="sgs-window-core"></div>
    <section id="sgs-game-window-sound" class="sgs-tab-panel" data-panel="sound" aria-labelledby="sgs-sound-heading" hidden>
      <strong id="sgs-sound-heading" class="sgs-tab-heading">\u58F0\u97F3\u8BBE\u7F6E</strong>
      <div class="sgs-sound-options" role="group" aria-label="\u64AD\u653E\u7B56\u7565"></div>
      <span data-sound-status role="status" hidden></span>
    </section>
    <section id="sgs-game-window-resolution" class="sgs-tab-panel" data-panel="resolution" aria-labelledby="sgs-startup-heading" hidden>
      <strong id="sgs-startup-heading" class="sgs-tab-heading">\u542F\u52A8\u5206\u8FA8\u7387</strong>
      <div class="sgs-startup-options" data-startup-special role="group" aria-label="\u542F\u52A8\u5927\u5C0F\u6A21\u5F0F"></div>
      <div class="sgs-startup-options" data-startup-presets role="group" aria-label="\u5206\u8FA8\u7387\u9884\u8BBE" hidden></div>
      <span data-startup-status role="status"></span>
    </section>
    <section id="sgs-microclient-sync" class="sgs-tab-panel" data-panel="sync" aria-label="\u79C1\u6709\u540C\u6B65\u670D\u52A1\u5668" hidden></section>
  `;
        document.body.append(bar, windowTools);
        const [tablist, create, accounts, createPanel, accountsPanel, status] = bar.children;
        const [sound, resolution, syncControl, coreMount, soundPanel, resolutionPanel, syncPanel] = windowTools.children;
        const coreBar = document.getElementById("sgs-toolbox-core-bar");
        if (coreBar) coreMount.append(coreBar);
        const [message, nameSaved] = status.children;
        const choices = createPanel.querySelector(".sgs-tab-choices");
        const closed = createPanel.querySelector(".sgs-tab-closed");
        const accountGroups = accountsPanel.querySelector(".sgs-account-groups");
        const soundStatus = soundPanel.querySelector("[data-sound-status]");
        const startupSpecial = resolutionPanel.querySelector("[data-startup-special]");
        const startupPresets = resolutionPanel.querySelector("[data-startup-presets]");
        const startupStatus = resolutionPanel.querySelector("[data-startup-status]");
        const sync = mountLocalSyncPanel == null ? void 0 : mountLocalSyncPanel(syncPanel, request, syncControl);
        syncControl.hidden = !sync;
        mountGithubQuality == null ? void 0 : mountGithubQuality(windowTools, request);
        const svg = (path) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + path + "</svg>";
        const guide = document.createElement("div");
        guide.id = "sgs-room-shortcuts";
        guide.setAttribute("role", "group");
        guide.setAttribute("aria-label", "\u540C\u623F\u64CD\u4F5C\u5FEB\u6377\u952E");
        guide.innerHTML = "<span><kbd>C</kbd>\u540C\u623F\u5207\u53F7</span><span><kbd>K</kbd>\u53E6\u4E00\u53F7\u5237\u624B\u6C14\u5361\uFF08\u4EC5\u53CC\u5F00\uFF09</span><span><kbd>Q</kbd>\u53D6\u6D88\u5168\u90E8\u65E0\u61C8</span><span><kbd>W + \u7F16\u53F7</kbd>\u4F7F\u7528\u65E0\u61C8</span>";
        windowTools.prepend(guide);
        const closeIcon = svg('<path d="m6 6 12 12M18 6 6 18"/>');
        const editIcon = svg('<path d="m4 16-1 5 5-1L20 8l-4-4ZM14 6l4 4"/>');
        const deleteIcon = svg('<path d="M5 7h14m-9-3h4m-7 3 1 13h8l1-13m-7 3v7m4-7v7"/>');
        create.innerHTML = svg('<path d="M12 5v14M5 12h14"/>');
        accounts.innerHTML = svg('<circle cx="12" cy="8" r="3.25"/><path d="M5.5 19v-.8c0-2.6 2.5-4.7 6.5-4.7s6.5 2.1 6.5 4.7v.8"/>') + "<span>\u8D26\u53F7</span>";
        resolution.innerHTML = svg('<rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M12 16.5V20m-4 0h8"/>');
        const speaker = '<path d="M11 4 6 8H3v8h3l5 4z"/>';
        const soundOn = svg(speaker + '<path d="M15 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/>');
        const soundOff = svg(speaker + '<path d="m15 10 5 5m0-5-5 5"/>');
        sound.innerHTML = soundOn;
        const soundLabels = /* @__PURE__ */ new Map([
          ["first", "\u53EA\u6709\u7B2C\u4E00\u4E2A\u6807\u7B7E\u9875\u64AD\u653E\u58F0\u97F3"],
          ["active", "\u53EA\u6709\u6D3B\u8DC3\u7A97\u53E3\u64AD\u653E\u58F0\u97F3"],
          ["all", "\u5168\u90E8\u64AD\u653E\u58F0\u97F3"],
          ["muted", "\u5168\u90E8\u9759\u97F3"]
        ]);
        const soundButtons = /* @__PURE__ */ new Map();
        const soundOptions = soundPanel.querySelector(".sgs-sound-options");
        let soundMode, soundBusy;
        for (const [mode, label] of soundLabels) {
          const node = button(label, () => void updateSound(mode));
          node.dataset.soundMode = mode;
          node.disabled = true;
          node.setAttribute("aria-pressed", "false");
          soundButtons.set(mode, node);
          soundOptions.append(node);
        }
        const cloud = '<path d="M12.5 18H7a4 4 0 1 1 .9-7.9 5 5 0 0 1 9.6.5"/>';
        syncControl.innerHTML = svg(
          '<g data-sync-icon="off"><path d="M4 4l16 16M7 18h8m4.7-2.8a4 4 0 0 0-2.2-4.6 5 5 0 0 0-7.3-3.5M6.7 10.2A4 4 0 0 0 7 18"/></g><g data-sync-icon="unbound">' + cloud + '<path d="M18.5 12.5v4m0 3v.1"/></g><g data-sync-icon="active">' + cloud + '<path d="m15 16.5 2.3 2.3 4-4.8"/></g>'
        );
        const views = /* @__PURE__ */ new Map([["primary", primary]]);
        const items = /* @__PURE__ */ new Map();
        const tabs = { active: "primary", tabs: [], channels: [] };
        let generation = 0, roomSwitchGeneration = 0;
        let shownView = primary, switchAnimation, outgoingView;
        let accountGeneration = 0;
        let resolutionGeneration = 0;
        let toastTimer;
        let editTarget;
        let saved;
        const top = document.getElementById("topDiv");
        if (top) {
          const syncFullscreen = () => document.documentElement.toggleAttribute("data-sgs-game-fullscreen", top.style.visibility === "hidden");
          new MutationObserver(syncFullscreen).observe(top, { attributes: true, attributeFilter: ["style"] });
          syncFullscreen();
        }
        const nativeFooter = document.getElementById("eBottomDiv");
        const roomRoster = document.createElement("div");
        roomRoster.id = "sgs-room-roster";
        roomRoster.className = "sgs-microclient-controls";
        roomRoster.setAttribute("role", "list");
        roomRoster.setAttribute("aria-label", "\u540C\u623F\u95F4\u8D26\u53F7\u548C\u672C\u5C40\u6B66\u5C06");
        roomRoster.tabIndex = 0;
        roomRoster.hidden = true;
        nativeFooter == null ? void 0 : nativeFooter.append(roomRoster);
        const nativeControls = Array.from((nativeFooter == null ? void 0 : nativeFooter.querySelectorAll("#eChagre, #eOffice, #eFeed, #eInput, #eBtn")) || []);
        for (const control of nativeControls) control.setAttribute("data-sgs-stock-footer-control", "");
        const footerContent = [...nativeControls, roomRoster];
        const root = document.documentElement;
        const fitFooter = () => {
          if (root.hasAttribute("data-sgs-game-fullscreen")) {
            nativeFooter == null ? void 0 : nativeFooter.style.removeProperty("--sgs-footer-reserved");
            return;
          }
          root.removeAttribute("data-sgs-footer-collapse");
          const fits = () => {
            const scroll = (nativeFooter == null ? void 0 : nativeFooter.scrollLeft) || 0;
            const stockRight = Math.max(0, ...footerContent.map((node) => {
              const box = node.getBoundingClientRect();
              return box.width ? box.right + scroll : 0;
            }));
            return stockRight + 8 <= windowTools.getBoundingClientRect().left;
          };
          const collapsed = [];
          for (const part of ["native", "guide", "github", "labels"]) {
            if (fits()) break;
            collapsed.push(part);
            root.dataset.sgsFooterCollapse = collapsed.join(" ");
          }
          nativeFooter == null ? void 0 : nativeFooter.style.setProperty("--sgs-footer-reserved", innerWidth - windowTools.getBoundingClientRect().left + 8 + "px");
        };
        let footerFrame = 0;
        const scheduleFooter = () => {
          if (footerFrame) return;
          footerFrame = requestAnimationFrame(() => {
            footerFrame = 0;
            fitFooter();
          });
        };
        const footerSizes = new ResizeObserver(scheduleFooter);
        for (const node of [windowTools, ...footerContent]) footerSizes.observe(node);
        new MutationObserver((changes) => {
          if (changes.some(({ target }) => {
            var _a2;
            return target === coreMount || ((_a2 = target.matches) == null ? void 0 : _a2.call(target, ".sgs-core-version"));
          })) scheduleFooter();
        }).observe(coreMount, { childList: true, subtree: true });
        window.addEventListener("resize", scheduleFooter);
        fitFooter();
        window.addEventListener("resize", () => {
          var _a2;
          return (_a2 = items.get(tabs.active)) == null ? void 0 : _a2.node.scrollIntoView({ block: "nearest", inline: "nearest" });
        });
        function channelName(id) {
          var _a2;
          return ((_a2 = tabs.channels.find((channel) => channel.id === id)) == null ? void 0 : _a2.name) || "";
        }
        function tabTitle(tab) {
          return tab.label ? channelName(tab.channelId) + " \xB7 " + tab.label : channelName(tab.channelId) + "\u767B\u5F55";
        }
        function renderRoomRoster(rows = []) {
          var _a2;
          roomRoster.hidden = !rows.length;
          roomRoster.textContent = "";
          for (const row of rows) {
            const item = document.createElement("div");
            item.className = "sgs-room-member";
            item.setAttribute("role", "listitem");
            item.toggleAttribute("data-active", row.active === true);
            if (row.active) item.setAttribute("aria-current", "true");
            const name = document.createElement("span");
            name.className = "sgs-room-name";
            name.textContent = row.nickname || ((_a2 = tabs.tabs.find((tab) => tab.id === row.tab)) == null ? void 0 : _a2.label) || "\u5F53\u524D\u5DF2\u767B\u5F55\u8D26\u53F7";
            const general = document.createElement("strong");
            general.textContent = row.general || "\u5F85\u9009\u5C06";
            item.append(name, general);
            const role = [row.active ? "\u5F53\u524D" : "", row.master ? "\u623F\u4E3B" : ""].filter(Boolean).join(" \xB7 ");
            if (role) {
              const status2 = document.createElement("span");
              status2.className = "sgs-room-role";
              status2.textContent = role;
              item.append(status2);
            }
            item.title = [name.textContent, general.textContent, role].filter(Boolean).join(" \xB7 ");
            roomRoster.append(item);
          }
        }
        function button(label, run, icon) {
          const node = document.createElement("button");
          node.type = "button";
          if (icon) node.innerHTML = icon;
          else node.textContent = label;
          node.title = label;
          node.setAttribute("aria-label", label);
          node.addEventListener("click", run);
          return node;
        }
        function notice(text, account) {
          clearTimeout(toastTimer);
          saved = account;
          message.textContent = text;
          status.hidden = !text;
          nameSaved.hidden = !account;
          if (text) toastTimer = setTimeout(() => {
            if (!status.contains(document.activeElement)) status.hidden = true;
          }, account ? 1e4 : 5e3);
        }
        function panelOpen(panel, control, open) {
          panel.hidden = !open;
          control.setAttribute("aria-expanded", String(open));
          if (windowTools.contains(control)) windowTools.toggleAttribute("data-settings-open", open);
        }
        function closePanels() {
          panelOpen(createPanel, create, false);
          panelOpen(accountsPanel, accounts, false);
          panelOpen(soundPanel, sound, false);
          panelOpen(resolutionPanel, resolution, false);
          if (!syncPanel.hidden) {
            panelOpen(syncPanel, syncControl, false);
            sync.close();
          }
          editTarget = null;
          accountGeneration++;
          resolutionGeneration++;
        }
        function renderTabs(scroll) {
          var _a2, _b;
          for (const entry of tabs.tabs) {
            const { id, open, label, channelId } = entry;
            if (!open) {
              (_a2 = items.get(id)) == null ? void 0 : _a2.node.remove();
              items.delete(id);
              (_b = views.get(id)) == null ? void 0 : _b.remove();
              views.delete(id);
              continue;
            }
            if (tabs.primaryReady && !views.has(id)) {
              const view = primary.cloneNode(false);
              view.removeAttribute("id");
              view.removeAttribute("src");
              view.dataset.sgsGameTab = id;
              view.setAttribute("aria-hidden", "true");
              view.setAttribute("partition", "persist:sgs-toolbox-game-" + id);
              const login = new URL(tabs.channels.find((channel) => channel.id === channelId).url);
              login.searchParams.set("t", Date.now());
              view.setAttribute("src", login.href);
              const version = window.WDVerSion;
              if (typeof version === "string") view.addEventListener("dom-ready", () => {
                view.executeJavaScript("window.WDVerSion = " + JSON.stringify(version)).catch(() => {
                });
              });
              views.set(id, view);
              primary.before(view);
            }
            let item = items.get(id);
            if (!item) {
              const node = document.createElement("div");
              node.className = "sgs-game-tab";
              node.setAttribute("role", "presentation");
              const select = button("", () => switchTab(id));
              select.setAttribute("role", "tab");
              const channel = document.createElement("span");
              channel.className = "sgs-tab-channel";
              const title = document.createElement("span");
              title.className = "sgs-tab-label";
              select.append(channel, title);
              node.append(select);
              const remove = id === "primary" ? null : button("", () => {
                void changeTabs("tabs:close", { tabId: id }, true).then(() => {
                  var _a3;
                  return (_a3 = items.get(tabs.active)) == null ? void 0 : _a3.select.focus();
                });
              }, closeIcon);
              if (remove) {
                remove.className = "sgs-tab-close";
                node.append(remove);
              }
              item = { node, select, channel, title, remove };
              items.set(id, item);
              const next = tabs.tabs.slice(tabs.tabs.indexOf(entry) + 1).find((tab) => items.has(tab.id));
              tablist.insertBefore(node, next ? items.get(next.id).node : null);
            }
            item.select.setAttribute("aria-label", tabTitle(entry));
            item.select.title = tabTitle(entry);
            item.channel.hidden = !label;
            item.channel.textContent = channelName(channelId);
            item.title.textContent = label || channelName(channelId) + "\u767B\u5F55";
            if (item.remove) {
              item.remove.title = "\u5173\u95ED " + tabTitle(entry);
              item.remove.setAttribute("aria-label", item.remove.title);
            }
          }
          showActiveTab(scroll);
        }
        function showActiveTab(scroll) {
          var _a2;
          for (const [id, item] of items) {
            const active = id === tabs.active;
            item.node.dataset.active = String(active);
            item.select.tabIndex = active ? 0 : -1;
            item.select.setAttribute("aria-selected", String(active));
          }
          const visible = views.has(tabs.active) ? tabs.active : "primary";
          const nextView = views.get(visible);
          const previousView = shownView;
          for (const [id, view] of views) {
            const active = id === visible;
            view.tabIndex = active ? 0 : -1;
            view.setAttribute("aria-hidden", String(!active));
            if (!active && view.id === "wb") view.removeAttribute("id");
          }
          nextView.id = "wb";
          shownView = nextView;
          if (previousView !== nextView) {
            void request({ action: "tabs:shown", tabId: visible }).catch(() => {
            });
            animateSwitch(previousView, nextView);
          }
          if (scroll) (_a2 = items.get(tabs.active)) == null ? void 0 : _a2.node.scrollIntoView({ block: "nearest", inline: "nearest" });
        }
        function animateSwitch(previous, next) {
          switchAnimation == null ? void 0 : switchAnimation.cancel();
          outgoingView == null ? void 0 : outgoingView.removeAttribute("data-sgs-transition-source");
          outgoingView = switchAnimation = null;
          if (!(previous == null ? void 0 : previous.isConnected) || window.matchMedia("(prefers-reduced-motion: reduce)").matches || typeof next.animate !== "function") return;
          previous.setAttribute("data-sgs-transition-source", "");
          outgoingView = previous;
          const animation = next.animate([{ opacity: 0.48 }, { opacity: 1 }], { duration: 110, easing: "ease-out" });
          switchAnimation = animation;
          animation.onfinish = animation.oncancel = () => {
            if (switchAnimation !== animation) return;
            previous.removeAttribute("data-sgs-transition-source");
            outgoingView = switchAnimation = null;
          };
        }
        async function changeTabs(action = "tabs:list", fields = {}, scroll = false) {
          const current = ++generation;
          const roomSwitch = roomSwitchGeneration;
          try {
            const value = await request({ action, ...fields });
            if (current !== generation) return false;
            const keepActive = roomSwitch !== roomSwitchGeneration && value.tabs.some((tab) => tab.id === tabs.active && tab.open);
            const active = keepActive ? tabs.active : value.active;
            Object.assign(tabs, value, { active });
            renderTabs(scroll);
            if (value.roomRoster && roomSwitch === roomSwitchGeneration) renderRoomRoster(value.roomRoster);
            return true;
          } catch (error) {
            if (current === generation) notice(error.message || "\u8D26\u53F7\u6807\u7B7E\u6682\u65F6\u4E0D\u53EF\u7528");
            return false;
          }
        }
        function switchTab(id) {
          closePanels();
          notice("");
          void changeTabs("tabs:select", { tabId: id }, true).then((ok) => {
            var _a2;
            if (ok) (_a2 = items.get(id)) == null ? void 0 : _a2.select.focus();
          });
        }
        function renderCreate() {
          choices.textContent = "";
          choices.append(...tabs.channels.map(({ id, name }) => button(name, () => {
            closePanels();
            void changeTabs("tabs:create", { channelId: id }, true).then((ok) => {
              var _a2;
              if (ok) (_a2 = items.get(tabs.active)) == null ? void 0 : _a2.select.focus();
            });
          })));
          const entries = tabs.tabs.filter((tab) => !tab.open);
          closed.hidden = !entries.length;
          const label = document.createElement("strong");
          label.className = "sgs-tab-heading";
          label.textContent = "\u91CD\u65B0\u6253\u5F00\u6807\u7B7E";
          closed.textContent = "";
          closed.append(label, ...entries.map((tab) => {
            const open = button(tabTitle(tab), () => switchTab(tab.id));
            const text = document.createElement("span");
            text.className = "sgs-tab-label";
            text.textContent = open.textContent;
            open.textContent = "";
            open.append(text);
            return open;
          }));
        }
        function accountMessage(container, text) {
          const label = document.createElement("span");
          label.className = "sgs-tab-message";
          label.textContent = text;
          container.textContent = "";
          container.append(label);
        }
        async function accountAction(action, channelId, id, fields = {}) {
          try {
            const result = await request({ action: "accounts:" + action, channelId, id, ...fields });
            if (action === "login") {
              const messages = {
                agreement: "\u8BF7\u5728\u539F\u767B\u5F55\u9875\u786E\u8BA4\u534F\u8BAE\u540E\u7EE7\u7EED",
                "signed-in": "\u8BF7\u5148\u9000\u51FA\u5F53\u524D\u8D26\u53F7\uFF0C\u6216\u65B0\u5EFA\u540C\u6E20\u9053\u6807\u7B7E",
                "different-account": "\u5F53\u524D\u6807\u7B7E\u5DF2\u6709\u8D26\u53F7\uFF0C\u8BF7\u5207\u5230\u53E6\u4E00\u4E2A\u6807\u7B7E\u6216\u65B0\u5EFA\u6807\u7B7E\u3002",
                form: "\u8BF7\u5728\u8D26\u53F7\u5BC6\u7801\u767B\u5F55\u9875\u91CD\u8BD5"
              };
              notice(messages[result] || "");
            } else {
              editTarget = null;
              void changeTabs();
              if (!accountsPanel.hidden) void showAccounts();
              else notice(action === "rename" ? "\u8D26\u53F7\u540D\u79F0\u5DF2\u4FDD\u5B58" : "\u5DF2\u5220\u9664\u4FDD\u5B58\u7684\u8D26\u53F7");
            }
            return true;
          } catch (error) {
            notice(error.message || "\u8D26\u53F7\u64CD\u4F5C\u5931\u8D25\uFF0C\u8BF7\u91CD\u8BD5");
            return false;
          }
        }
        function renderAccountGroup(group, state, focusEditor) {
          const channelId = group.id;
          const section = document.createElement("section");
          section.className = "sgs-account-group";
          section.dataset.channelId = channelId;
          const heading = document.createElement("strong");
          heading.id = "sgs-game-accounts-heading-" + channelId;
          heading.className = "sgs-tab-heading";
          heading.textContent = group.name + "\u8D26\u53F7";
          section.setAttribute("aria-labelledby", heading.id);
          const rows = document.createElement("div");
          rows.className = "sgs-account-rows";
          section.append(heading, rows);
          if (!group.accounts.length) {
            accountMessage(rows, group.unavailable ? "\u6682\u65F6\u65E0\u6CD5\u8BFB\u53D6\u6B64\u6E20\u9053\u7684\u8D26\u53F7\u3002" : "\u5C1A\u672A\u4FDD\u5B58\u8D26\u53F7");
          }
          const canLogin = state.login && state.channelId === channelId;
          for (const entry of group.accounts) {
            const { id, name, username } = entry;
            const label = name || username;
            const row = document.createElement("div");
            row.className = "sgs-account-row";
            const display = canLogin ? button("\u767B\u5F55 " + label, () => {
              closePanels();
              void accountAction("login", channelId, id, { tabId: state.active });
            }) : document.createElement("span");
            if (!canLogin) display.className = "sgs-account-display sgs-tab-label";
            display.title = name ? label + " \xB7 " + username : label;
            if (!canLogin) display.title += "\uFF08\u53EF\u5728\u540C\u6E20\u9053\u7684\u767B\u5F55\u9875\u4F7F\u7528\uFF09";
            const nameLabel = document.createElement("span");
            nameLabel.className = "sgs-tab-label";
            nameLabel.textContent = label;
            display.textContent = "";
            display.append(nameLabel);
            const rename = button("\u547D\u540D " + label, () => {
              editTarget = { channelId, id };
              void showAccounts(true);
            }, editIcon);
            const remove = button("\u5220\u9664 " + label, () => {
              void accountAction("delete", channelId, id);
            }, deleteIcon);
            row.append(display, rename, remove);
            if ((editTarget == null ? void 0 : editTarget.channelId) === channelId && editTarget.id === id) {
              const form = document.createElement("form");
              form.className = "sgs-account-editor";
              const input = document.createElement("input");
              input.value = name;
              input.maxLength = 64;
              input.placeholder = "\u8F93\u5165\u8D26\u53F7\u540D\u79F0";
              input.setAttribute("aria-label", "\u8D26\u53F7\u540D\u79F0");
              const submit = button("\u4FDD\u5B58", () => {
              });
              submit.type = "submit";
              const cancel = button("\u53D6\u6D88\u547D\u540D", () => {
                editTarget = null;
                void showAccounts();
              }, closeIcon);
              form.append(input, submit, cancel);
              form.addEventListener("submit", async (event) => {
                event.preventDefault();
                if (submit.disabled) return;
                submit.disabled = true;
                if (!await accountAction("rename", channelId, id, { name: input.value })) submit.disabled = false;
              });
              row.append(form);
              if (focusEditor) queueMicrotask(() => {
                input.focus();
                input.select();
              });
            }
            rows.append(row);
          }
          return section;
        }
        async function showAccounts(focusEditor = false) {
          const current = ++accountGeneration;
          try {
            const state = await request({ action: "accounts:list" });
            if (current !== accountGeneration || accountsPanel.hidden) return;
            accountGroups.textContent = "";
            accountGroups.append(...state.groups.map((group) => renderAccountGroup(group, state, focusEditor)));
          } catch (_) {
            if (current === accountGeneration) accountMessage(accountGroups, "\u6682\u65F6\u65E0\u6CD5\u8BFB\u53D6\u4FDD\u5B58\u7684\u8D26\u53F7\u3002");
          }
        }
        function renderStartupSizes(state, focusMode) {
          var _a2;
          const format = ({ width, height }) => width + " \xD7 " + height;
          const screen = format(state.screen);
          const scroll = startupPresets.scrollTop;
          function option(mode, label, description) {
            const node = button(label, () => void showStartupSizes(mode));
            if (description) {
              node.title = description;
              node.setAttribute("aria-label", description);
            }
            node.dataset.startupMode = mode;
            node.setAttribute("aria-pressed", String(state.selected === mode));
            return node;
          }
          startupSpecial.textContent = "";
          startupSpecial.append(option("auto", "\u81EA\u52A8"), option("screen", "\u672C\u673A\u5206\u8FA8\u7387", "\u672C\u673A\u5206\u8FA8\u7387 " + screen));
          startupPresets.textContent = "";
          startupPresets.append(...state.presets.map((preset) => option(preset.id, format(preset))));
          startupPresets.hidden = !state.presets.length;
          startupPresets.scrollTop = scroll;
          startupStatus.toggleAttribute("data-error", !state.available);
          startupStatus.textContent = state.available ? "\u672C\u673A " + screen + " \xB7 \u4E0B\u6B21\u542F\u52A8\u751F\u6548" : "\u5DF2\u4FDD\u5B58\u7684\u5206\u8FA8\u7387\u8D85\u51FA\u5F53\u524D\u5C4F\u5E55\uFF0C\u4E0B\u6B21\u542F\u52A8\u6682\u7528\u81EA\u52A8\u5927\u5C0F\u3002";
          if (focusMode) (_a2 = resolutionPanel.querySelector('[data-startup-mode="' + focusMode + '"]')) == null ? void 0 : _a2.focus();
        }
        async function showStartupSizes(mode) {
          const current = ++resolutionGeneration;
          if (!mode) {
            startupSpecial.textContent = "";
            startupPresets.textContent = "";
            startupPresets.hidden = true;
            startupStatus.removeAttribute("data-error");
            startupStatus.textContent = "\u6B63\u5728\u8BFB\u53D6\u5206\u8FA8\u7387\u2026";
          }
          for (const node of resolutionPanel.querySelectorAll("button")) node.disabled = true;
          try {
            const state = await request(mode ? { action: "window:set-startup-size", mode } : { action: "window:settings" });
            if (current === resolutionGeneration && !resolutionPanel.hidden) renderStartupSizes(state, mode);
          } catch (error) {
            if (current === resolutionGeneration) {
              startupStatus.setAttribute("data-error", "");
              startupStatus.textContent = error.message || "\u65E0\u6CD5\u8BFB\u53D6\u6216\u4FDD\u5B58\u542F\u52A8\u5206\u8FA8\u7387";
            }
          } finally {
            if (current === resolutionGeneration) for (const node of resolutionPanel.querySelectorAll("button")) node.disabled = false;
          }
        }
        async function updateSound(mode) {
          if (soundBusy || mode && mode === soundMode) return;
          soundBusy = true;
          const focus = document.activeElement;
          soundStatus.hidden = Boolean(mode);
          soundStatus.removeAttribute("data-error");
          soundStatus.textContent = mode ? "" : "\u6B63\u5728\u8BFB\u53D6\u58F0\u97F3\u8BBE\u7F6E\u2026";
          for (const node of soundButtons.values()) node.disabled = true;
          try {
            const selected = await request(mode ? { action: "tabs:set-audio", mode } : { action: "tabs:audio" });
            if (!soundLabels.has(selected)) throw new Error("\u58F0\u97F3\u7B56\u7565\u65E0\u6548");
            soundMode = selected;
            for (const [key, node] of soundButtons) node.setAttribute("aria-pressed", String(key === selected));
            const label = "\u58F0\u97F3\u8BBE\u7F6E \xB7 " + soundLabels.get(selected);
            sound.title = label;
            sound.setAttribute("aria-label", label);
            sound.innerHTML = selected === "muted" ? soundOff : soundOn;
            soundStatus.hidden = true;
          } catch (_) {
            soundStatus.setAttribute("data-error", "");
            soundStatus.textContent = mode ? "\u4FDD\u5B58\u5931\u8D25\uFF0C\u8BF7\u91CD\u8BD5\u3002" : "\u8BFB\u53D6\u5931\u8D25\uFF0C\u8BF7\u91CD\u65B0\u6253\u5F00\u58F0\u97F3\u8BBE\u7F6E\u3002";
            soundStatus.hidden = false;
          } finally {
            soundBusy = false;
            for (const node of soundButtons.values()) node.disabled = !soundMode;
            if (!soundPanel.hidden && soundPanel.contains(focus) && document.activeElement === document.body) focus.focus();
          }
        }
        create.addEventListener("click", () => {
          const open = createPanel.hidden;
          closePanels();
          notice("");
          if (open) {
            renderCreate();
            panelOpen(createPanel, create, true);
          }
        });
        accounts.addEventListener("click", () => {
          const open = accountsPanel.hidden;
          closePanels();
          notice("");
          if (open) {
            panelOpen(accountsPanel, accounts, true);
            void showAccounts();
          }
        });
        resolution.addEventListener("click", () => {
          const open = resolutionPanel.hidden;
          closePanels();
          notice("");
          if (open) {
            panelOpen(resolutionPanel, resolution, true);
            void showStartupSizes();
          }
        });
        sound.addEventListener("click", () => {
          const open = soundPanel.hidden;
          closePanels();
          notice("");
          if (open) {
            panelOpen(soundPanel, sound, true);
            if (!soundMode) void updateSound();
          }
        });
        if (sync) {
          const closeSync = syncPanel.querySelector("[data-close-sync]");
          syncControl.addEventListener("click", () => {
            const open = syncPanel.hidden;
            closePanels();
            notice("");
            if (open) {
              panelOpen(syncPanel, syncControl, true);
              sync.open();
              closeSync.focus();
            }
          });
          closeSync.addEventListener("click", () => {
            closePanels();
            syncControl.focus();
          });
        }
        nameSaved.addEventListener("click", () => {
          if ((saved == null ? void 0 : saved.tabId) !== tabs.active) return;
          editTarget = { channelId: saved.channelId, id: saved.id };
          notice("");
          panelOpen(accountsPanel, accounts, true);
          void showAccounts(true);
        });
        document.addEventListener("click", (event) => {
          if (!bar.contains(event.target) && !windowTools.contains(event.target) || coreMount.contains(event.target)) closePanels();
        }, true);
        document.addEventListener("keydown", (event) => {
          if (["KeyC", "KeyK"].includes(event.code) && event.isTrusted && !event.isComposing && !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey && !event.composedPath().some((node) => {
            var _a2;
            return (_a2 = node == null ? void 0 : node.matches) == null ? void 0 : _a2.call(node, 'input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"]');
          })) {
            if (!event.repeat) void request({ action: event.code === "KeyC" ? "tabs:room-switch" : "tabs:room-mulligan" }).catch(() => {
            });
            return;
          }
          if (event.key !== "Escape") return;
          if (!syncPanel.hidden) {
            closePanels();
            syncControl.focus();
          } else if (!resolutionPanel.hidden) {
            closePanels();
            resolution.focus();
          } else if (!soundPanel.hidden) {
            closePanels();
            sound.focus();
          } else if (!accountsPanel.hidden) {
            closePanels();
            accounts.focus();
          } else if (!createPanel.hidden) {
            closePanels();
            create.focus();
          }
        });
        tablist.addEventListener("keydown", (event) => {
          const keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
          if (!keys.includes(event.key) || event.target.getAttribute("role") !== "tab") return;
          const ids = tabs.tabs.filter((tab) => tab.open).map((tab) => tab.id);
          const index = ids.indexOf(tabs.active);
          const next = { ArrowLeft: (index + ids.length - 1) % ids.length, ArrowRight: (index + 1) % ids.length, Home: 0, End: ids.length - 1 };
          event.preventDefault();
          switchTab(ids[next[event.key]]);
        });
        for (const region of [tablist, nativeFooter]) region == null ? void 0 : region.addEventListener("wheel", (event) => {
          if (event.deltaX || !event.deltaY || region.scrollWidth <= region.clientWidth) return;
          const before = region.scrollLeft;
          region.scrollLeft += event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? region.clientWidth : 1);
          if (before !== region.scrollLeft) event.preventDefault();
        }, { passive: false });
        window.addEventListener("sgs-toolbox-accounts-state", (event) => {
          const detail = event.detail;
          if ((detail == null ? void 0 : detail.type) === "room-roster") {
            renderRoomRoster(detail.rows);
            return;
          }
          if ((detail == null ? void 0 : detail.type) === "room-switch") {
            closePanels();
            notice("");
            if (views.has(detail.tabId)) {
              roomSwitchGeneration++;
              tabs.active = detail.tabId;
              showActiveTab(true);
              views.get(detail.tabId).focus();
              return;
            }
          }
          void changeTabs();
          if (!accountsPanel.hidden && !editTarget) void showAccounts();
          if ((detail == null ? void 0 : detail.tabId) !== tabs.active) return;
          if (detail.type === "saved" && accountsPanel.hidden) notice(detail.updated ? "\u5BC6\u7801\u5DF2\u66F4\u65B0" : "\u5BC6\u7801\u5DF2\u4FDD\u5B58", detail);
          if (detail.type === "error") notice("\u4FDD\u5B58\u8D26\u53F7\u5931\u8D25\uFF0C\u8BF7\u91CD\u8BD5");
        });
        void changeTabs("tabs:list", {}, true);
        void updateSound();
      }
      module.exports = { mountAccounts };
    }
  });

  // microclient/local-sync-shell.cjs
  var require_local_sync_shell = __commonJS({
    "microclient/local-sync-shell.cjs"(exports, module) {
      "use strict";
      function mountLocalSyncPanel(panel, request, trigger) {
        const style = document.createElement("style");
        style.textContent = `
    #sgs-microclient-sync { right:0; width:min(342px,calc(100vw - 18px)); max-height:calc(100vh - 104px);
      overflow:auto; overscroll-behavior:contain; scrollbar-color:#6b5333 transparent }
    #sgs-microclient-sync::-webkit-scrollbar { width:6px }
    #sgs-microclient-sync::-webkit-scrollbar-thumb { background:#6b5333; border-radius:6px }
    #sgs-microclient-sync h2 { margin:0; font-size:13px }
    #sgs-microclient-sync section { display:grid; gap:7px; padding:9px 4px; border-top:1px solid #483a28 }
    #sgs-microclient-sync .sgs-sync-heading { display:flex; justify-content:space-between; gap:8px; align-items:center; padding:0 4px 8px }
    #sgs-microclient-sync .sgs-sync-state { color:#dbc392; overflow-wrap:anywhere }
    #sgs-microclient-sync .sgs-sync-row { display:flex; align-items:center; gap:8px; justify-content:space-between; min-width:0 }
    #sgs-microclient-sync .sgs-sync-actions { display:flex; flex-wrap:wrap; gap:5px }
    #sgs-microclient-sync button { white-space:nowrap; flex:none }
    #sgs-microclient-sync button[data-main] { background:#4a3620; color:#ffe4a6; border-color:#8c6d39 }
    #sgs-microclient-sync button[data-danger] { color:#e4a79a }
    #sgs-microclient-sync [role=switch] { position:relative; padding:0; width:34px; height:19px; min-height:19px;
      border-radius:14px; background:#2d251b; border-color:#695235 }
    #sgs-microclient-sync [role=switch]::before { content:''; position:absolute; left:3px; width:11px; height:11px; border-radius:50%; background:#a6987e }
    #sgs-microclient-sync [role=switch][aria-checked=true] { background:#5c4525; border-color:#9e7b44 }
    #sgs-microclient-sync [role=switch][aria-checked=true]::before { left:18px; background:#f0ca7e }
    #sgs-microclient-sync input, #sgs-microclient-sync textarea, #sgs-microclient-sync select {
      width:100%; min-width:0; color:#f2e1bc; background:#19150f;
      border:1px solid #695235; border-radius:6px; padding:5px 7px; font:inherit; box-sizing:border-box }
    #sgs-microclient-sync input:focus-visible, #sgs-microclient-sync textarea:focus-visible,
    #sgs-microclient-sync select:focus-visible, #sgs-microclient-sync summary:focus-visible { outline:2px solid #e1bb6e; outline-offset:1px }
    #sgs-microclient-sync textarea { resize:vertical; overflow-wrap:anywhere }
    #sgs-microclient-sync form { display:grid; gap:6px; margin:0 }
    #sgs-microclient-sync form button { justify-self:start }
    #sgs-microclient-sync summary { color:#e8cea0; cursor:pointer }
    #sgs-microclient-sync details form { margin-top:8px }
    #sgs-microclient-sync p, #sgs-microclient-sync ul { position:static; margin:0; color:#cebc9e; overflow-wrap:anywhere }
    #sgs-microclient-sync [data-address-row] { flex-wrap:wrap; gap:2px 7px }
    #sgs-microclient-sync [data-address-value] { font-size:11px; color:#f0d39b }
    #sgs-microclient-sync p[data-network-warning] { color:#ead2a0; border-left:2px solid #9d7440; padding-left:7px; line-height:1.42 }
    #sgs-microclient-sync .sgs-sync-scan { display:grid; grid-template-columns:minmax(0,1fr); gap:7px }
    #sgs-microclient-sync [data-scan-hint] { word-break:keep-all }
    #sgs-microclient-sync [data-scan-code]:not([hidden]) {
      display:grid; grid-template-columns:minmax(0,1fr); justify-items:center; gap:8px; padding:10px 4px;
      border:1px solid #483a28; border-radius:8px; background:#19150f; text-align:center }
    #sgs-microclient-sync [data-scan-image]:not([hidden]) {
      position:static; display:block; width:232px; max-width:100%; height:auto; background:white }
    #sgs-microclient-sync ul { list-style:none; padding:0 }
    #sgs-microclient-sync [data-accounts] li { flex-wrap:wrap; gap:4px 6px }
    #sgs-microclient-sync [data-accounts] button { padding:0 4px }
    #sgs-microclient-sync .sgs-sync-account-actions { display:inline-flex; align-items:center; flex:none; gap:4px }
    #sgs-microclient-sync [data-row-action=open-view] { color:#edca8a }
    #sgs-microclient-sync [data-row-action=copy-view] { width:24px; min-width:24px; padding:0 }
    #sgs-microclient-sync [data-row-action=copy-view] svg { width:13px; height:13px }
    #sgs-microclient-sync li + li { margin-top:5px }
    #sgs-microclient-sync .sgs-sync-notice[data-error] { color:#f2ab9e }
    #sgs-microclient-sync .sgs-sync-transfer { display:grid; gap:4px; min-width:0; padding:3px 0 }
    #sgs-microclient-sync .sgs-sync-transfer progress { appearance:none; -webkit-appearance:none; display:block; width:100%; height:4px }
    #sgs-microclient-sync .sgs-sync-transfer progress::-webkit-progress-bar { background:#493c29; border-radius:4px }
    #sgs-microclient-sync .sgs-sync-transfer progress::-webkit-progress-value { background:#d3a85f; border-radius:4px }
    #sgs-microclient-sync .sgs-sync-transfer progress:indeterminate::-webkit-progress-bar {
      background:#493c29 linear-gradient(90deg,#493c29 0%,#bd985d 50%,#493c29 100%) center / 36% 100% no-repeat }
    #sgs-microclient-sync [data-transfer-size] { color:#cebc9e; font-size:11px; font-variant-numeric:tabular-nums }
  `;
        panel.append(style);
        const content = document.createElement("div");
        content.innerHTML = `
    <div class="sgs-sync-heading"><h2>\u79C1\u6709\u540C\u6B65\u670D\u52A1\u5668</h2><button type="button" data-close-sync aria-label="\u5173\u95ED\u79C1\u6709\u540C\u6B65\u9762\u677F">\u5173\u95ED</button></div>
    <section>
      <span class="sgs-sync-state" data-state role="status">\u6B63\u5728\u8BFB\u53D6\u2026</span>
      <p data-intro>\u540C\u6B65\u7EC4\u4EF6\u5DF2\u5185\u7F6E\uFF0C\u6309\u9700\u4E0B\u8F7D Node.js\u3002\u542F\u52A8\u540E\uFF0C\u8BF7\u5728\u5DE5\u5177\u7BB1\u300C\u4E91\u540C\u6B65\u300D\u8BA4\u9886\u4E3B\u8D26\u53F7\u3002</p>
      <div class="sgs-sync-actions"><button type="button" data-action="start" data-main>\u542F\u7528\u5E76\u542F\u52A8</button>
      <button type="button" data-action="stop" hidden>\u505C\u6B62</button><button type="button" data-action="update" hidden>\u66F4\u65B0\u670D\u52A1\u7EC4\u4EF6</button></div>
      <div class="sgs-sync-transfer" data-transfer hidden>
        <div id="sgs-sync-transfer-label" data-transfer-label role="status"></div>
        <progress aria-labelledby="sgs-sync-transfer-label" aria-describedby="sgs-sync-transfer-size"></progress>
        <div id="sgs-sync-transfer-size" data-transfer-size hidden></div>
      </div>
      <div class="sgs-sync-row" data-installed hidden><span id="sgs-sync-startup">Windows \u767B\u5F55\u540E\u81EA\u542F</span>
      <button type="button" role="switch" aria-checked="false" aria-labelledby="sgs-sync-startup" data-action="startup"></button></div>
      <p data-firewall-warning data-network-warning role="status" hidden></p>
      <p class="sgs-sync-notice" data-defaults-warning data-error role="status" hidden></p>
      <p class="sgs-sync-notice" data-notice role="status" hidden></p>
    </section>
    <section data-binding-hint hidden>
      <h2 data-binding-heading></h2>
      <p data-claim-hint></p>
    </section>
    <section data-running data-phone hidden>
      <h2>\u8FDE\u63A5\u624B\u673A</h2>
      <label for="sgs-sync-address">\u624B\u673A\u540C\u6B65\u5730\u5740</label>
      <select id="sgs-sync-address" data-address></select>
      <p data-address-empty hidden></p>
      <div class="sgs-sync-row" data-address-row><code data-address-value></code>
      <button type="button" data-action="copy-address" aria-label="\u590D\u5236\u540C\u6B65\u5730\u5740" title="\u590D\u5236\u540C\u6B65\u5730\u5740">\u590D\u5236</button></div>
      <p data-address-origin role="status" hidden></p>
      <details data-custom-address><summary>\u81EA\u5B9A\u4E49\u6620\u5C04\u5730\u5740</summary>
        <form data-custom-form>
          <label>IPv4 \u6216 IPv4:\u7AEF\u53E3<input name="endpoint" type="text" placeholder="192.168.1.10:17439" maxlength="40" spellcheck="false" required></label>
          <button type="submit">\u4F7F\u7528\u6B64\u5730\u5740</button>
        </form>
      </details>
      <div class="sgs-sync-scan">
        <div class="sgs-sync-actions"><button type="button" data-action="scan" data-main>\u751F\u6210\u7ED1\u5B9A\u4E8C\u7EF4\u7801</button></div>
        <p data-scan-hint>\u91CD\u5236\u7248\u5185\u300C\u4E91\u540C\u6B65 \u2192 \u626B\u7801\u7ED1\u5B9A\u300D</p>
        <div data-scan-code hidden>
          <img data-scan-image alt="\u91CD\u5236\u7248\u4E91\u540C\u6B65\u7ED1\u5B9A\u4E8C\u7EF4\u7801" width="232" height="232">
          <p data-scan-time role="status"></p>
        </div>
      </div>
      <p data-pair-hint>\u56DB\u4F4D\u7801\u4ECE\u5DE5\u5177\u7BB1\u7684\u300C\u4E91\u540C\u6B65 \u2192 \u79C1\u6709\u670D\u52A1\u5668\u300D\u751F\u6210\u3002</p>
      <form data-pair><label>\u624B\u673A\u56DB\u4F4D\u7801<input name="pin" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" autocomplete="off" required></label>
      <button type="submit">\u751F\u6210\u914D\u5BF9\u51ED\u636E</button></form>
      <button type="button" data-action="credential">\u751F\u6210\u4E3B\u8D26\u53F7\u51ED\u636E</button>
      <div data-code hidden><textarea rows="3" aria-label="\u540C\u6B65\u51ED\u636E" readonly></textarea>
      <button type="button" data-action="copy-code">\u590D\u5236\u51ED\u636E</button></div>
      <details data-https><summary>\u516C\u7F51 HTTPS</summary>
      <p data-https-state></p>
      <p>\u516C\u7F51 IPv4 \u6216\u57DF\u540D\u9700\u6709\u53D7\u624B\u673A\u4FE1\u4EFB\u7684\u8BC1\u4E66\u3002\u7535\u8111\u5728\u8DEF\u7531\u5668\u540E\u65F6\uFF0C\u9700\u8981\u5C06\u5BF9\u5E94\u7AEF\u53E3\u8F6C\u53D1\u5230\u672C\u673A\u3002</p>
      <p data-public-ip hidden></p>
      <form data-https-form><label>\u57DF\u540D\u6216\u516C\u7F51 IPv4<input name="domain" placeholder="sync.example.com" maxlength="253" required></label>
      <label>HTTPS \u7AEF\u53E3<input name="port" type="number" value="17440" min="1" max="65535" required></label>
      <label>\u8BC1\u4E66\u94FE PEM<textarea name="cert" rows="2" maxlength="65536" spellcheck="false"></textarea></label>
      <label>\u79C1\u94A5 PEM<textarea name="key" rows="2" maxlength="16384" spellcheck="false" autocomplete="off"></textarea></label>
      <div class="sgs-sync-actions"><button type="submit">\u4FDD\u5B58\u5E76\u542F\u7528 HTTPS</button>
      <button type="button" data-action="disable-https" hidden>\u5173\u95ED HTTPS</button>
      <button type="button" data-action="wan" title="\u901A\u8FC7 ipify \u67E5\u8BE2\u5F53\u524D\u516C\u7F51\u51FA\u53E3">\u67E5\u8BE2\u516C\u7F51\u51FA\u53E3 IP</button></div></form></details>
    </section>
    <section data-running hidden>
      <h2 data-count>\u540C\u6B65\u8D26\u53F7</h2>
      <p data-account-notice role="status" hidden></p>
      <ul data-accounts></ul>
    </section>
    <section data-running hidden>
      <div class="sgs-sync-row"><h2 id="sgs-sync-mirror">\u7F13\u5B58\u6838\u5FC3\u548C\u63D2\u4EF6\u66F4\u65B0</h2>
      <button type="button" role="switch" aria-checked="false" aria-labelledby="sgs-sync-mirror" data-action="mirror"></button></div>
      <p data-cache></p><div class="sgs-sync-actions"><button type="button" data-action="refresh">\u5237\u65B0\u7F13\u5B58</button></div>
    </section>`;
        panel.append(content);
        const find = (selector) => content.querySelector(selector);
        const action = (name) => find('[data-action="' + name + '"]');
        const address = find("[data-address]");
        const customForm = find("[data-custom-form]");
        const accounts = find("[data-accounts]");
        const accountNotice = find("[data-account-notice]");
        const code = find("[data-code] textarea");
        const scanCode = find("[data-scan-code]"), scanImage = find("[data-scan-image]"), scanTime = find("[data-scan-time]");
        const https = find("[data-https-form]");
        const transfer = find("[data-transfer]");
        const progressBar = transfer.querySelector("progress");
        const transferLabel = find("[data-transfer-label]");
        const transferSize = find("[data-transfer-size]");
        let state, pending, timer, transferTimer, transferPending, indicatorPending, refreshPending, fingerprint, detectedIp, selectedOrigin, lastCustom, scanTimer, operationGeneration = 0;
        function clearScan() {
          clearTimeout(scanTimer);
          scanImage.removeAttribute("src");
          scanCode.hidden = true;
        }
        const phases = {
          release: "\u6B63\u5728\u8BFB\u53D6 GitHub \u53D1\u884C\u4FE1\u606F\u2026",
          component: "\u6B63\u5728\u4E0B\u8F7D\u540C\u6B65\u7EC4\u4EF6\u2026",
          extract: "\u6B63\u5728\u6821\u9A8C\u5E76\u89E3\u538B\u540C\u6B65\u7EC4\u4EF6\u2026",
          "install-bundled": "\u6B63\u5728\u51C6\u5907\u5185\u7F6E\u540C\u6B65\u7EC4\u4EF6\u2026",
          node: "\u6B63\u5728\u4E0B\u8F7D Node.js \u8FD0\u884C\u73AF\u5883\u2026",
          "verify-node": "\u6B63\u5728\u6821\u9A8C Node.js \u8FD0\u884C\u73AF\u5883\u2026",
          startup: "\u6B63\u5728\u542F\u52A8\u540C\u6B65\u670D\u52A1\u5668\u2026"
        };
        const labels = {
          private_request_expired: "\u56DB\u4F4D\u7801\u5DF2\u5931\u6548\uFF0C\u8BF7\u5728\u624B\u673A\u91CD\u65B0\u751F\u6210\u3002",
          primary_required: "\u8BF7\u5148\u5728\u5FAE\u7AEF\u767B\u5F55\u4E3B\u8D26\u53F7\u3002",
          invalid_certificate: "\u8BC1\u4E66\u6216\u79C1\u94A5\u65E0\u6548\uFF0C\u6216\u8BC1\u4E66\u4E0E\u586B\u5199\u7684\u57DF\u540D\u3001IP \u4E0D\u5339\u914D\u3002",
          invalid_port: "\u8BF7\u8F93\u5165\u6709\u6548\u7AEF\u53E3\u3002",
          invalid_embedded_https: "\u8BF7\u9009\u62E9\u72EC\u7ACB\u7AEF\u53E3\uFF0C\u5E76\u586B\u5199\u53EF\u8FBE\u7684\u516C\u7F51\u57DF\u540D\u6216 IPv4\u3002",
          invalid_mapped_endpoint: "\u8BF7\u8F93\u5165\u6709\u6548\u7684 IPv4 \u6216 IPv4:\u7AEF\u53E3\u3002",
          invalid_endpoint: "\u6240\u9009\u540C\u6B65\u5730\u5740\u5F53\u524D\u4E0D\u53EF\u7528\uFF0C\u8BF7\u5237\u65B0\u540E\u91CD\u65B0\u9009\u62E9\u3002",
          EADDRINUSE: "\u7AEF\u53E3\u5DF2\u88AB\u5360\u7528\u3002",
          account_limit: "\u540C\u6B65\u8D26\u53F7\u5DF2\u8FBE\u4E94\u4E2A\u3002",
          child_required: "\u5F53\u524D\u8D26\u53F7\u72B6\u6001\u5DF2\u53D8\u5316\uFF0C\u8BF7\u5237\u65B0\u3002",
          primary_unclaimed: "\u8BF7\u5148\u5728\u5DE5\u5177\u7BB1\u300C\u4E91\u540C\u6B65\u300D\u8BA4\u9886\u4E3B\u8D26\u53F7\u3002",
          primary_disconnected: "\u8BF7\u5148\u5728\u5DE5\u5177\u7BB1\u300C\u4E91\u540C\u6B65\u300D\u91CD\u65B0\u7ED1\u5B9A\u4E3B\u8D26\u53F7\u3002",
          not_found: "\u8BE5\u8D26\u53F7\u6682\u65F6\u65E0\u6CD5\u67E5\u770B\uFF0C\u8BF7\u5237\u65B0\u8D26\u53F7\u5217\u8868\u3002"
        };
        const isBound = ({ primaryReady, connectedCount }) => primaryReady && connectedCount !== 0;
        function renderIndicator({ running, primaryReady, version, connectedCount }) {
          const bound = isBound({ primaryReady, connectedCount });
          const icon = running ? bound ? "active" : "unbound" : "off";
          const label = running ? bound ? "\u5DF2\u542F\u7528" : primaryReady ? "\u5F85\u91CD\u65B0\u7ED1\u5B9A\u4E3B\u8D26\u53F7" : "\u672A\u7ED1\u5B9A\u4E3B\u8D26\u53F7" : version ? "\u5DF2\u505C\u6B62" : "\u672A\u542F\u7528";
          trigger.dataset.syncState = icon;
          trigger.title = "\u79C1\u6709\u540C\u6B65\u670D\u52A1\u5668 \xB7 " + label;
          trigger.setAttribute("aria-label", "\u79C1\u6709\u540C\u6B65\u670D\u52A1\u5668\uFF0C" + label);
        }
        async function refreshIndicator() {
          if (!panel.hidden || pending || indicatorPending) return;
          indicatorPending = true;
          try {
            const value = await request({ action: "sync:summary" });
            if (value && panel.hidden && !pending) renderIndicator(value);
          } catch (_) {
          } finally {
            indicatorPending = false;
          }
        }
        function notice(text, error = false) {
          const element = find("[data-notice]");
          element.textContent = text;
          element.hidden = !text;
          element.toggleAttribute("data-error", error);
        }
        function toggle(name, enabled) {
          action(name).setAttribute("aria-checked", String(Boolean(enabled)));
        }
        const downloading = (name) => name === "start" || name === "update";
        function formatSize(bytes) {
          if (bytes < 1024) return bytes + " B";
          if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KiB";
          return (bytes / (1024 * 1024)).toFixed(1) + " MiB";
        }
        function renderTransfer(progress) {
          transfer.hidden = !progress;
          if (!progress) return;
          const { phase, received, total } = progress;
          const label = phases[phase];
          if (transferLabel.textContent !== label) transferLabel.textContent = label;
          progressBar.hidden = received === void 0;
          if (total) {
            progressBar.max = total;
            progressBar.value = Math.min(received, total);
          } else {
            progressBar.removeAttribute("value");
          }
          transferSize.hidden = received === void 0;
          transferSize.textContent = total ? Math.floor(progressBar.value * 100 / total) + "% \xB7 " + formatSize(received) + " / " + formatSize(total) : received > 0 ? "\u5DF2\u4E0B\u8F7D " + formatSize(received) : "\u6B63\u5728\u8FDE\u63A5\u4E0B\u8F7D\u7AD9\u70B9\u2026";
        }
        async function refreshTransfer() {
          const operation = pending || (state == null ? void 0 : state.busy);
          if (panel.hidden || !downloading(operation) || transferPending) return;
          transferPending = true;
          try {
            const value = await request({ action: "sync:transfer" });
            if (!panel.hidden && operation === (pending || (state == null ? void 0 : state.busy))) renderTransfer(value == null ? void 0 : value.progress);
          } catch (_) {
          } finally {
            transferPending = false;
          }
        }
        function render(value) {
          var _a, _b;
          state = value;
          const { running, version, service, busy, startup, defaultsError } = state;
          const bound = Boolean(service && isBound(service));
          if (!bound) clearScan();
          renderIndicator({ running, primaryReady: service == null ? void 0 : service.primaryReady, connectedCount: service == null ? void 0 : service.connectedCount, version });
          const working = Boolean(pending || busy);
          const current = (service == null ? void 0 : service.version) || version;
          find("[data-state]").textContent = working ? {
            start: "\u6B63\u5728\u51C6\u5907\u6216\u542F\u52A8\u540C\u6B65\u670D\u52A1\u5668\u2026",
            update: "\u6B63\u5728\u68C0\u67E5\u5E76\u66F4\u65B0\u540C\u6B65\u7EC4\u4EF6\u2026",
            stop: "\u6B63\u5728\u505C\u6B62\u2026"
          }[pending || busy] || "\u6B63\u5728\u5904\u7406\u2026" : running ? "\u8FD0\u884C\u4E2D \xB7 v" + current : version ? "\u5DF2\u505C\u6B62 \xB7 v" + version : "\u672A\u542F\u7528";
          find("[data-intro]").hidden = Boolean(version);
          action("start").hidden = running;
          action("start").textContent = version ? "\u542F\u52A8" : "\u542F\u7528\u5E76\u542F\u52A8";
          action("stop").hidden = !running;
          action("update").hidden = !version;
          find("[data-installed]").hidden = !version;
          toggle("startup", startup);
          const defaultsWarning = find("[data-defaults-warning]");
          defaultsWarning.textContent = defaultsError || "";
          defaultsWarning.hidden = !defaultsError;
          const firewallWarning = find("[data-firewall-warning]");
          let firewallText = "";
          if (service && service.firewall !== "disabled") {
            const http = (_a = service.endpoints[0]) == null ? void 0 : _a.url;
            const httpPort = http ? new URL(http).port || "80" : "17439";
            const ports = "TCP " + httpPort + "\uFF08HTTP\uFF09" + (service.https ? " \u548C TCP " + (new URL(service.https).port || "443") + "\uFF08HTTPS\uFF09" : "");
            firewallText = service.firewall === "enabled" ? "Windows \u9632\u706B\u5899\u5DF2\u5F00\u542F\u3002\u624B\u673A\u8FDE\u4E0D\u4E0A\u65F6\uFF0C\u8BF7\u653E\u901A\u5165\u7AD9 " + ports + "\uFF0C\u6216\u5728\u53D7\u4FE1\u7F51\u7EDC\u4E34\u65F6\u5173\u95ED\u9632\u706B\u5899\u6392\u67E5\uFF0C\u6392\u67E5\u540E\u8BF7\u91CD\u65B0\u5F00\u542F\u3002" : "\u65E0\u6CD5\u8BFB\u53D6 Windows \u9632\u706B\u5899\u72B6\u6001\u3002\u624B\u673A\u8FDE\u4E0D\u4E0A\u65F6\uFF0C\u8BF7\u68C0\u67E5\u662F\u5426\u5DF2\u653E\u901A\u5165\u7AD9 " + ports + "\u3002";
          }
          if (firewallWarning.textContent !== firewallText) firewallWarning.textContent = firewallText;
          firewallWarning.hidden = !firewallText;
          for (const section of content.querySelectorAll("[data-running]")) section.hidden = !running;
          find("[data-phone]").hidden = !running || !bound;
          find("[data-binding-hint]").hidden = !running || bound;
          if (service) {
            if (!bound) {
              const verb = service.primaryReady ? "\u91CD\u65B0\u7ED1\u5B9A" : "\u8BA4\u9886";
              find("[data-binding-heading]").textContent = verb + "\u4E3B\u8D26\u53F7";
              find("[data-claim-hint]").textContent = service.primaryReady ? "\u6240\u6709\u8D26\u53F7\u5747\u5DF2\u65AD\u5F00\u3002\u8BF7\u7528\u539F\u4E3B\u8D26\u53F7\u5728\u300C\u4E91\u540C\u6B65\u300D\u91CD\u65B0\u7ED1\u5B9A\u3002" : "\u8BF7\u7528\u4E3B\u8D26\u53F7\u767B\u5F55\u6E38\u620F\uFF0C\u5728\u5DE5\u5177\u7BB1\u7684\u300C\u4E91\u540C\u6B65\u300D\u8BA4\u9886\u3002";
              code.value = "";
              find("[data-code]").hidden = true;
            }
            const endpoints = [...service.endpoints, ...service.https ? [{
              url: service.https,
              name: "\u516C\u7F51 HTTPS",
              addressOrigin: service.httpsAddressOrigin
            }] : []];
            const custom = service.customEndpoint && {
              url: service.customEndpoint,
              name: "\u81EA\u5B9A\u4E49\u6620\u5C04\u5730\u5740",
              addressOrigin: service.customAddressOrigin,
              custom: true
            };
            if (lastCustom !== service.customEndpoint) {
              lastCustom = service.customEndpoint;
              customForm.elements.endpoint.value = custom ? new URL(custom.url).host : "";
            }
            const preferredEndpoint = custom || state.preferredEndpoint;
            const sameAdapter = preferredEndpoint ? endpoints.filter((item) => item.name === preferredEndpoint.name) : [];
            const preferred = custom || sameAdapter.find((item) => item.url === (preferredEndpoint == null ? void 0 : preferredEndpoint.url)) || (sameAdapter.length === 1 ? sameAdapter[0] : void 0);
            const choices = custom ? [...endpoints, custom] : endpoints;
            const optionsKey = JSON.stringify([choices, preferredEndpoint]);
            if (optionsKey !== fingerprint) {
              fingerprint = optionsKey;
              address.textContent = "";
              address.append(new Option("\u81EA\u52A8\u9009\u62E9\uFF08\u4EC5\u4E00\u4E2A\u53EF\u7528\u5730\u5740\u65F6\uFF09", ""));
              for (const { name, url, custom: custom2 } of choices) {
                const option = new Option(name + " \xB7 " + new URL(url).host.replace(/:17439$/, ""), url);
                option.dataset.name = name;
                if (custom2) option.dataset.custom = "";
                address.append(option);
              }
              if (preferredEndpoint && !preferred) {
                const missing = new Option(preferredEndpoint.name + " \xB7 \u5F53\u524D\u4E0D\u53EF\u7528", "unavailable");
                missing.disabled = true;
                address.append(missing);
              }
            }
            address.selectedIndex = preferred ? choices.indexOf(preferred) + 1 : preferredEndpoint ? address.options.length - 1 : 0;
            const selected = preferredEndpoint ? preferred : endpoints.length === 1 ? endpoints[0] : void 0;
            if (selectedOrigin !== (selected == null ? void 0 : selected.url)) clearScan();
            selectedOrigin = selected == null ? void 0 : selected.url;
            find("[data-address-value]").textContent = selectedOrigin || "";
            find("[data-address-row]").hidden = !selectedOrigin;
            const origin = find("[data-address-origin]");
            origin.hidden = !selected || !selected.addressOrigin && !selected.custom;
            origin.toggleAttribute("data-network-warning", (selected == null ? void 0 : selected.addressOrigin) === "dhcp");
            const originText = {
              dhcp: "DHCP \u52A8\u6001\u5730\u5740\u3002\u5EFA\u8BAE\u8BBE\u7F6E\u9759\u6001 IP\uFF0C\u6216\u5728\u8DEF\u7531\u5668\u4E0A\u4E3A\u6B64\u8BBE\u5907\u4FDD\u7559\u56FA\u5B9A\u5730\u5740\uFF0C\u907F\u514D\u5730\u5740\u53D8\u5316\u540E\u624B\u673A\u8FDE\u4E0D\u4E0A\u3002",
              manual: "\u624B\u52A8\u914D\u7F6E\u7684\u9759\u6001\u5730\u5740"
            }[selected == null ? void 0 : selected.addressOrigin] || ((selected == null ? void 0 : selected.custom) ? "DHCP \u72B6\u6001\u672A\u77E5\uFF0C\u8BF7\u5728\u6620\u5C04\u8BBE\u5907\u4E0A\u786E\u8BA4\u3002" : "DHCP \u72B6\u6001\u672A\u77E5");
            if (origin.textContent !== originText) origin.textContent = originText;
            const unavailable = find("[data-address-empty]");
            unavailable.hidden = Boolean(selectedOrigin);
            unavailable.textContent = preferredEndpoint ? "\u5DF2\u9009\u7F51\u5361\u5730\u5740\u5F53\u524D\u4E0D\u53EF\u7528\uFF0C\u53EF\u5728\u4E0A\u65B9\u91CD\u65B0\u9009\u62E9\u3002" : endpoints.length ? "\u8BF7\u9009\u62E9\u624B\u673A\u80FD\u8BBF\u95EE\u7684\u7F51\u5361\uFF0C\u6216\u586B\u5199\u6620\u5C04\u5730\u5740\u3002" : "\u5F53\u524D\u6CA1\u6709\u53EF\u7528\u7684 IPv4 \u7F51\u5361\u5730\u5740\u3002";
            find("[data-https-state]").textContent = service.httpsError ? "HTTPS \u542F\u52A8\u5931\u8D25 \xB7 " + (labels[service.httpsError] || service.httpsError) : service.https || "";
            action("disable-https").hidden = !service.https && !service.httpsError;
            const publicIp = find("[data-public-ip]");
            const localIps = (_b = service.publicIps) == null ? void 0 : _b.map((item) => item.address).join("\u3001");
            publicIp.textContent = detectedIp ? "\u516C\u7F51\u51FA\u53E3 \xB7 " + detectedIp : localIps ? "\u7F51\u5361\u516C\u7F51 IPv4 \xB7 " + localIps : "";
            publicIp.hidden = !publicIp.textContent;
            find("[data-count]").textContent = "\u540C\u6B65\u8D26\u53F7 " + service.count + " / 5";
            const rows = JSON.stringify(service.accounts);
            if (accounts.dataset.fingerprint !== rows) {
              accounts.dataset.fingerprint = rows;
              accounts.textContent = "";
              accounts.append(...service.accounts.map((row) => {
                const item = document.createElement("li");
                item.className = "sgs-sync-row";
                const text = document.createElement("span");
                text.textContent = (row.userCode || "\u6E38\u620F\u8D26\u53F7") + (row.role === "main" ? " \xB7 \u4E3B\u8D26\u53F7" : "") + (row.recoverUntil ? " \xB7 \u5DF2\u79FB\u9664" : row.deviceCount === 0 ? " \xB7 \u5DF2\u65AD\u5F00" : "");
                const controls = document.createElement("span");
                controls.className = "sgs-sync-actions";
                const viewActions = document.createElement("span"), managementActions = document.createElement("span");
                viewActions.className = managementActions.className = "sgs-sync-account-actions";
                const choices2 = row.recoverUntil ? [["restore", "\u6062\u590D"]] : [["open-view", "\u6D4F\u89C8\u5668\u67E5\u770B"], ["copy-view", "\u590D\u5236\u94FE\u63A5"]];
                if (!row.recoverUntil && row.role === "child") choices2.push(["promote", "\u8BBE\u4E3A\u4E3B\u8D26\u53F7"], ["remove", "\u79FB\u9664"]);
                for (const [name, label] of choices2) {
                  const button = document.createElement("button");
                  button.type = "button";
                  button.textContent = label;
                  button.dataset.rowAction = name;
                  button.dataset.account = row.id;
                  if (name === "open-view") {
                    button.title = "\u5728\u9ED8\u8BA4\u6D4F\u89C8\u5668\u67E5\u770B\u6B64\u8D26\u53F7\u7684\u8D26\u672C\u4E0E\u6218\u7EE9";
                    if (row.userCode) button.setAttribute("aria-label", "\u6D4F\u89C8\u5668\u67E5\u770B\u8D26\u53F7 " + row.userCode + " \u7684\u8D26\u672C\u4E0E\u6218\u7EE9");
                  }
                  if (name === "copy-view") {
                    button.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="6" y="5" width="7" height="8" rx="1.4"/><path d="M9.5 3.8V3a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v6.5a1 1 0 0 0 1 1h.8"/></svg>';
                    button.title = "\u590D\u5236\u8D26\u672C\u4E0E\u6218\u7EE9\u94FE\u63A5";
                    button.setAttribute("aria-label", row.userCode ? "\u590D\u5236\u8D26\u53F7 " + row.userCode + " \u7684\u67E5\u770B\u94FE\u63A5" : "\u590D\u5236\u67E5\u770B\u94FE\u63A5");
                  }
                  if (name === "remove") button.dataset.danger = "";
                  const group = name === "open-view" || name === "copy-view" ? viewActions : managementActions;
                  group.append(button);
                }
                if (viewActions.childElementCount) controls.append(viewActions);
                if (managementActions.childElementCount) controls.append(managementActions);
                item.append(text, controls);
                return item;
              }));
            }
            const { enabled, version: mirrored, checking, error } = service.updates;
            toggle("mirror", enabled);
            find("[data-cache]").textContent = !enabled ? "\u7F13\u5B58\u5173\u95ED" : checking ? "\u6B63\u5728\u68C0\u67E5 GitHub\u2026" : error ? (mirrored ? "\u7EE7\u7EED\u4F7F\u7528\u7F13\u5B58 v" + mirrored + " \xB7 " : "") + error : mirrored ? "\u5DF2\u7F13\u5B58\u6838\u5FC3 v" + mirrored + " \u548C\u63D2\u4EF6" : "\u5C1A\u65E0\u53EF\u7528\u7F13\u5B58";
          }
          for (const button of content.querySelectorAll("button:not([data-close-sync])")) button.disabled = working;
          action("refresh").disabled = working || !(service == null ? void 0 : service.updates.enabled) || service.updates.checking;
          address.disabled = working;
          action("copy-address").disabled = working || !bound || !selectedOrigin;
          action("credential").disabled = working || !bound || !selectedOrigin;
          const scanFull = service && service.count >= (service.limit || 5);
          action("scan").disabled = working || !bound || !selectedOrigin || !(service == null ? void 0 : service.scanPairing) || scanFull;
          const scanHint = scanFull ? "\u540C\u6B65\u8D26\u53F7\u540D\u989D\u5DF2\u6EE1\u3002" : !(service == null ? void 0 : service.scanPairing) ? "\u66F4\u65B0\u670D\u52A1\u7EC4\u4EF6\u540E\u53EF\u751F\u6210\u7ED1\u5B9A\u4E8C\u7EF4\u7801\u3002" : "\u91CD\u5236\u7248\u5185\u300C\u4E91\u540C\u6B65 \u2192 \u626B\u7801\u7ED1\u5B9A\u300D";
          if (find("[data-scan-hint]").textContent !== scanHint) find("[data-scan-hint]").textContent = scanHint;
        }
        async function run(name, body) {
          if (pending) return;
          pending = name;
          operationGeneration++;
          notice("");
          accountNotice.hidden = true;
          if (state) render(state);
          try {
            const response = request({ action: "sync:" + name, ...body });
            if (downloading(name)) void refreshTransfer();
            const value = await response;
            if (name === "pair" || name === "credential") {
              if (panel.hidden) return;
              code.value = value.code;
              find("[data-code]").hidden = false;
              code.focus();
            } else if (name === "scan") {
              if (panel.hidden) return;
              clearScan();
              scanImage.hidden = false;
              scanImage.src = value.image;
              scanTime.textContent = "5 \u5206\u949F\u5185\u6709\u6548\uFF0C\u7ED1\u5B9A\u6210\u529F\u540E\u5931\u6548\u3002";
              scanCode.hidden = false;
              const scanArea = scanCode.parentElement;
              (scanArea.offsetHeight <= panel.clientHeight ? scanArea : scanCode).scrollIntoView({ block: "nearest" });
              scanTimer = setTimeout(() => {
                scanImage.removeAttribute("src");
                scanImage.hidden = true;
                scanTime.textContent = "\u4E8C\u7EF4\u7801\u5DF2\u8FC7\u671F\uFF0C\u8BF7\u91CD\u65B0\u751F\u6210\u3002";
              }, value.remaining);
            } else if (name === "copy") notice("\u5DF2\u590D\u5236\u3002");
            else if (name === "open-view") notice("\u5DF2\u5728\u9ED8\u8BA4\u6D4F\u89C8\u5668\u6253\u5F00\u3002");
            else if (name === "copy-view") {
              accountNotice.textContent = "\u5DF2\u590D\u5236\u67E5\u770B\u94FE\u63A5\u3002";
              accountNotice.hidden = false;
            } else if (name === "wan") detectedIp = value.ip;
            else if (value) state = value;
          } catch (error) {
            const detail = String(error.message || error).replace(/^Error invoking remote method '[^']+': (?:Error: )?/, "");
            const timeout = downloading(name) && (/ETIMEDOUT|ESOCKETTIMEDOUT/.test(detail) || detail === "\u7F51\u7EDC\u8BF7\u6C42\u8D85\u65F6");
            notice(timeout ? "\u8FDE\u63A5\u8D85\u65F6\uFF0C\u8BF7\u91CD\u8BD5\u3002" : labels[detail] || detail, true);
            find("[data-notice]").scrollIntoView({ block: "nearest" });
          } finally {
            pending = null;
            if (state) render(state);
            if (downloading(name)) renderTransfer(null);
          }
        }
        async function refresh() {
          if (pending || panel.hidden || refreshPending) return;
          const generation = operationGeneration;
          refreshPending = true;
          try {
            const value = await request({ action: "sync:status" });
            if (!pending && !panel.hidden && generation === operationGeneration && value) {
              render(value);
              renderTransfer(value.progress);
            }
          } catch (error) {
            if (!panel.hidden && generation === operationGeneration) notice(error.message || "\u65E0\u6CD5\u8BFB\u53D6\u540C\u6B65\u670D\u52A1\u5668\u72B6\u6001", true);
          } finally {
            refreshPending = false;
          }
        }
        content.addEventListener("click", (event) => {
          const button = event.target.closest("button");
          if (!button || button.disabled) return;
          const { action: name, rowAction, account } = button.dataset;
          if (rowAction) {
            if (rowAction === "remove" && !window.confirm("\u79FB\u9664\u6B64\u8D26\u53F7\u540E\uFF0C\u6240\u6709\u8BBE\u5907\u4F1A\u505C\u6B62\u540C\u6B65\u8BE5\u8D26\u53F7\u300230 \u5929\u5185\u53EF\u6062\u590D\u3002")) return;
            if (rowAction === "promote" && !window.confirm("\u5C06\u6B64\u8D26\u53F7\u8BBE\u4E3A\u4E3B\u8D26\u53F7\uFF1F\u539F\u4E3B\u8D26\u53F7\u4F1A\u4FDD\u7559\u4E3A\u9644\u5C5E\u8D26\u53F7\u3002")) return;
            void run(rowAction, { id: account });
          } else if (name === "copy-address" || name === "copy-code") void run("copy", { text: name === "copy-address" ? selectedOrigin : code.value });
          else if (name === "startup" || name === "mirror") void run(name, { enabled: button.getAttribute("aria-checked") !== "true" });
          else if (name === "credential" || name === "scan") void run(name, { origin: selectedOrigin });
          else if (name === "disable-https") void run("https", { enabled: false });
          else if (name) void run(name);
        });
        find("[data-pair]").addEventListener("submit", (event) => {
          event.preventDefault();
          void run("pair", { pin: event.currentTarget.elements.pin.value });
        });
        address.addEventListener("change", () => {
          const { value, dataset } = address.selectedOptions[0];
          if (dataset.custom !== void 0) return;
          void run("endpoint", { url: value || null, name: dataset.name });
        });
        customForm.addEventListener("submit", (event) => {
          event.preventDefault();
          const { endpoint } = customForm.elements;
          void run("endpoint", { custom: endpoint.value.trim() });
        });
        https.addEventListener("submit", async (event) => {
          event.preventDefault();
          const { domain, port, cert, key } = https.elements;
          await run("https", { enabled: true, domain: domain.value, port: Number(port.value), cert: cert.value, key: key.value });
          key.value = "";
        });
        void refreshIndicator();
        window.addEventListener("focus", () => {
          void (panel.hidden ? refreshIndicator() : refresh());
        });
        setInterval(refreshIndicator, 1500);
        return {
          open() {
            void refresh();
            void refreshTransfer();
            timer = setInterval(refresh, 1e3);
            transferTimer = setInterval(refreshTransfer, 250);
          },
          close() {
            operationGeneration++;
            clearInterval(timer);
            clearInterval(transferTimer);
            notice("");
            accountNotice.hidden = true;
            code.value = "";
            find("[data-code]").hidden = true;
            clearScan();
            https.elements.key.value = "";
          }
        };
      }
      function mountGithubQuality(toolbar, request) {
        const style = document.createElement("style");
        style.textContent = `
    #sgs-microclient-github {
      flex:none; display:grid; grid-template-areas:"name routes check"; grid-template-columns:auto minmax(0,1fr) 24px;
      align-items:center; gap:6px; width:188px; height:36px; padding:0 3px 0 8px;
      border-left:1px solid #51422e; color:#d8c6a5; white-space:nowrap;
    }
    #sgs-microclient-github strong { grid-area:name; font-size:11px; font-weight:600; color:#efdaa9 }
    #sgs-microclient-github dl { grid-area:routes; display:grid; gap:2px; min-width:0; margin:0; font-size:11px; line-height:1.1 }
    #sgs-microclient-github dl > div { display:flex; justify-content:space-between; gap:4px }
    #sgs-microclient-github dd { margin:0; font-variant-numeric:tabular-nums }
    #sgs-microclient-github dd[data-status=reachable] { color:#b2d4b1 }
    #sgs-microclient-github dd[data-status=issue] { color:#f2ab9e }
    #sgs-microclient-github button { grid-area:check; width:24px; min-width:24px; height:24px; padding:0 }
    #sgs-microclient-github button[aria-disabled=true] { cursor:default; opacity:.55 }
    #sgs-microclient-github svg { width:13px; height:13px }
  `;
        document.head.append(style);
        const status = document.createElement("div");
        status.id = "sgs-microclient-github";
        status.setAttribute("role", "group");
        status.setAttribute("aria-label", "GitHub \u8FDE\u63A5\u8D28\u91CF");
        status.innerHTML = `
    <strong title="GitHub \u8FDE\u63A5\u8D28\u91CF">GitHub</strong>
    <dl aria-live="polite" aria-atomic="true">
      <div><dt>\u53D1\u5E03\u63A5\u53E3</dt><dd data-github-api>\u68C0\u6D4B\u4E2D</dd></div>
      <div><dt>\u4E0B\u8F7D\u7EBF\u8DEF</dt><dd data-github-download>\u68C0\u6D4B\u4E2D</dd></div>
    </dl>
    <button type="button" data-action="github-check" title="\u91CD\u65B0\u68C0\u6D4B GitHub" aria-label="\u91CD\u65B0\u68C0\u6D4B GitHub \u8FDE\u63A5\u8D28\u91CF">
      <svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
        <path d="M13.8 6A6 6 0 1 0 14 9M14 2.6V6h-3.4"/>
      </svg>
    </button>
  `;
        toolbar.prepend(status);
        const routes = status.querySelector("dl");
        const button = status.querySelector("button");
        const shortIssues = { "\u57DF\u540D\u89E3\u6790\u5931\u8D25": "\u89E3\u6790\u5931\u8D25", "\u672A\u627E\u5230\u517C\u5BB9\u7EC4\u4EF6": "\u7EC4\u4EF6\u4E0D\u53EF\u7528" };
        function render(result) {
          for (const name of ["api", "download"]) {
            const row = status.querySelector("[data-github-" + name + "]");
            const value = result == null ? void 0 : result[name];
            const reachable = Number.isFinite(value == null ? void 0 : value.elapsed);
            row.dataset.status = (value == null ? void 0 : value.issue) ? "issue" : reachable ? "reachable" : "";
            const text = (value == null ? void 0 : value.issue) ? shortIssues[value.issue] || value.issue : (value == null ? void 0 : value.skipped) ? "\u672A\u68C0\u6D4B" : reachable ? value.elapsed + " ms" : "\u68C0\u6D4B\u4E2D";
            const detail = (value == null ? void 0 : value.issue) || (reachable ? "\u53EF\u8FBE \xB7 " + text : text);
            row.title = detail;
            if (row.textContent !== text) row.textContent = text;
          }
        }
        async function check(force = false) {
          if (button.hasAttribute("aria-disabled")) return;
          button.setAttribute("aria-disabled", "true");
          routes.setAttribute("aria-busy", "true");
          if (force) render();
          try {
            render(await request({ action: "sync:github-check", force }));
          } catch (_) {
            render({ api: { issue: "\u68C0\u6D4B\u5931\u8D25" }, download: { skipped: true } });
          } finally {
            button.removeAttribute("aria-disabled");
            routes.removeAttribute("aria-busy");
          }
        }
        button.addEventListener("click", () => {
          void check(true);
        });
        window.addEventListener("focus", () => {
          void check();
        });
        void check();
      }
      module.exports = { mountLocalSyncPanel, mountGithubQuality };
    }
  });

  // microclient/runtime-cache.cjs
  var require_runtime_cache = __commonJS({
    "microclient/runtime-cache.cjs"(exports, module) {
      "use strict";
      var fs = __require("fs");
      var path = __require("path");
      var crypto = __require("crypto");
      var FORMAT = "sgs-toolbox-runtime-v1";
      var BOOTSTRAP_API = 1;
      var VERSION = /^\d+\.\d+\.\d+$/;
      var SHA256 = /^[a-f0-9]{64}$/;
      var files = {
        host: { file: "runtime-host.cjs", limit: 4 * 1024 * 1024 },
        preload: { file: "runtime-preload.cjs", limit: 2 * 1024 * 1024 }
      };
      var cacheLimit = 12 * (files.host.limit + files.preload.limit) + 16384;
      var hash = (value) => crypto.createHash("sha256").update(value).digest("hex");
      function compareVersions(left, right) {
        const a = left.split(".").map((value) => BigInt(value));
        const b = right.split(".").map((value) => BigInt(value));
        for (let i = 0; i < 3; i++) {
          if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1;
        }
        return 0;
      }
      function validVersion(value) {
        return typeof value === "string" && value.length <= 64 && VERSION.test(value);
      }
      function validEntry(entry, baseline) {
        return !!entry && entry.format === FORMAT && entry.bootstrapApi === BOOTSTRAP_API && validVersion(entry.version) && compareVersions(entry.version, baseline) > 0 && Object.entries(files).every(([name, { limit }]) => {
          const source = entry[name + "Source"], digest = entry[name + "Sha256"];
          return typeof source === "string" && source.length > 0 && Buffer.byteLength(source) <= limit && typeof digest === "string" && SHA256.test(digest) && hash(source) === digest;
        });
      }
      function readJSON(file, limit) {
        try {
          if (fs.statSync(file).size > limit) return null;
          const bytes = fs.readFileSync(file);
          return bytes.length <= limit ? JSON.parse(bytes.toString("utf8")) : null;
        } catch (_) {
          return null;
        }
      }
      function readCache(file) {
        return readJSON(file, cacheLimit);
      }
      function writeJSON(file, value) {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const temp = file + "." + crypto.randomBytes(8).toString("hex") + ".tmp";
        try {
          fs.writeFileSync(temp, JSON.stringify(value), { mode: 384, flag: "wx" });
          fs.renameSync(temp, file);
        } finally {
          try {
            fs.unlinkSync(temp);
          } catch (_) {
          }
        }
      }
      function writeCache(file, current, previous) {
        if (current) writeJSON(file, { current, previous: previous || null });
        else {
          try {
            fs.unlinkSync(file);
          } catch (error) {
            if (error.code !== "ENOENT") throw error;
          }
        }
      }
      module.exports = { FORMAT, BOOTSTRAP_API, files, hash, SHA256, validVersion, compareVersions, validEntry, readJSON, readCache, writeJSON, writeCache };
    }
  });

  // microclient/tabs-state.cjs
  var require_tabs_state = __commonJS({
    "microclient/tabs-state.cjs"(exports, module) {
      "use strict";
      var path = __require("path");
      var { randomBytes } = __require("crypto");
      var { readJSON, writeJSON } = require_runtime_cache();
      var MAIN_TAB = "primary";
      var accountId = /^[a-f0-9]{24}$/;
      var tabId = /^[a-f0-9]{32}$/;
      var partitionPrefix = "persist:sgs-toolbox-game-";
      var maxProfiles = 60;
      var audioModes = /* @__PURE__ */ new Set(["first", "active", "all", "muted"]);
      var file = (directory) => path.join(directory, "sgs-toolbox-game-tabs.json");
      var partitionFor = (id) => id === MAIN_TAB ? "" : partitionPrefix + id;
      function readTabs(directory, channels) {
        const value = readJSON(file(directory), 32768);
        if ((value == null ? void 0 : value.version) !== 1 || !Array.isArray(value.tabs)) return null;
        const containsChannel = (id) => channels.some((channel) => channel.id === id);
        const primary = value.tabs[0];
        if ((primary == null ? void 0 : primary.id) !== MAIN_TAB || !containsChannel(primary.channelId)) return null;
        const tabs = [];
        for (const entry of value.tabs.slice(0, maxProfiles)) {
          if (!entry || !containsChannel(entry.channelId) || typeof entry.id !== "string" || entry.id !== MAIN_TAB && !tabId.test(entry.id) || tabs.some((tab) => tab.id === entry.id)) continue;
          tabs.push({
            id: entry.id,
            channelId: entry.channelId,
            open: entry.id === MAIN_TAB || entry.open === true,
            accountId: typeof entry.accountId === "string" && accountId.test(entry.accountId) ? entry.accountId : null
          });
        }
        return {
          tabs,
          active: tabs.some((tab) => tab.id === value.active && tab.open) ? value.active : MAIN_TAB,
          audioMode: audioModes.has(value.audioMode) ? value.audioMode : "first"
        };
      }
      function createTabs(directory, channels, primaryChannel) {
        let value = readTabs(directory, channels) || {
          tabs: [{ id: MAIN_TAB, channelId: primaryChannel, open: true, accountId: null }],
          active: MAIN_TAB,
          audioMode: "first"
        };
        function save(tabs, active, audioMode = value.audioMode) {
          writeJSON(file(directory), { version: 1, tabs, active, audioMode });
          return value = { tabs, active, audioMode };
        }
        function change(id, changes, active = value.active) {
          const tabs = value.tabs.map((tab) => tab.id === id ? { ...tab, ...changes } : tab);
          return save(tabs, active);
        }
        return {
          current: () => value,
          setAudioMode(mode) {
            if (!audioModes.has(mode)) throw new Error("\u58F0\u97F3\u7B56\u7565\u65E0\u6548");
            if (mode !== value.audioMode) save(value.tabs, value.active, mode);
          },
          create(channelId) {
            if (!channels.some((channel) => channel.id === channelId)) throw new Error("\u5F53\u524D\u5FAE\u7AEF\u4E0D\u652F\u6301\u6B64\u6E20\u9053");
            if (value.tabs.length >= maxProfiles) throw new Error("\u5DF2\u8FBE\u5230\u4F1A\u8BDD\u6570\u91CF\u4E0A\u9650\uFF0C\u53EF\u4ECE\u65B0\u5EFA\u83DC\u5355\u91CD\u65B0\u6253\u5F00\u5DF2\u6709\u4F1A\u8BDD\u3002");
            const id = randomBytes(16).toString("hex");
            return save([...value.tabs, { id, channelId, open: true, accountId: null }], id);
          },
          select(id) {
            const tab = value.tabs.find((entry) => entry.id === id);
            if (!tab) throw new Error("\u6807\u7B7E\u4E0D\u5B58\u5728");
            return id === value.active ? value : change(id, { open: true }, id);
          },
          close(id) {
            const index = value.tabs.findIndex((tab) => tab.id === id && tab.open);
            if (index <= 0) throw new Error("\u6B64\u6807\u7B7E\u4E0D\u80FD\u5173\u95ED");
            const next = value.tabs.slice(0, index).reverse().find((tab) => tab.open);
            return change(id, { open: false }, value.active === id ? next.id : value.active);
          },
          link(id, savedId) {
            const current = value.tabs.find((tab) => tab.id === id);
            if (current && current.accountId !== savedId) change(id, { accountId: savedId });
          },
          unlink(channelId, savedId) {
            if (!value.tabs.some((tab) => tab.channelId === channelId && tab.accountId === savedId)) return;
            save(value.tabs.map((tab) => tab.channelId === channelId && tab.accountId === savedId ? { ...tab, accountId: null } : tab), value.active);
          }
        };
      }
      module.exports = { MAIN_TAB, accountId, partitionFor, readTabs, createTabs };
    }
  });

  // microclient/room-play-ipc.cjs
  var require_room_play_ipc = __commonJS({
    "microclient/room-play-ipc.cjs"(exports, module) {
      "use strict";
      var channels = {
        state: "sgs-toolbox:room-play-state:v1",
        command: "sgs-toolbox:room-play-command:v1",
        view: "sgs-toolbox:room-play-view:v1",
        action: "sgs-toolbox:room-play-action:v1",
        result: "sgs-toolbox:room-play-result:v1"
      };
      module.exports = channels;
    }
  });

  // microclient/room-play-host.cjs
  var require_room_play_host = __commonJS({
    "microclient/room-play-host.cjs"(exports, module) {
      "use strict";
      var roomPlay = require_room_play_ipc();
      var FRESH_MS = 2400;
      var RESCAN_MS = 1200;
      var CHOICE_ARRIVAL_MS = 250;
      var MAX_CARDS = 128;
      var suitOrder = [4, 1, 3, 2];
      var integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
      var accountId = (value) => typeof value === "string" && /^[1-9]\d{0,19}$/.test(value);
      var tableId = (value) => typeof value === "string" && /^[1-9]\d{0,14}$/.test(value);
      var gameId = (value) => typeof value === "string" && /^[\w-]{1,80}$/.test(value) ? value : "";
      var nickname = (value) => typeof value === "string" ? value.slice(0, 48).trim() : "";
      function readBattle(value) {
        if (!value || typeof value.room !== "string" || !tableId(value.room) && !/^team:[1-9]\d{0,19}$/.test(value.room) || !integer(value.epoch, 1, Number.MAX_SAFE_INTEGER) || !integer(value.seat, 0, 31) || !Array.isArray(value.roster) || value.roster.length > 32 || !accountId(value.roster[value.seat])) return null;
        const { room, epoch, seat, busy } = value;
        const roster = value.roster.map((id) => accountId(id) ? id : "");
        const account = roster[seat];
        const phase = ["table", "team", "settled"].includes(value.phase) ? value.phase : "battle";
        const team = accountId(value.team) && Array.isArray(value.teamMembers) && value.teamMembers.length === 2 && value.teamMembers.every(accountId) && value.teamMembers.includes(account) && new Set(value.teamMembers).size === 2 ? value.team : "";
        if (phase === "team" && (!team || room !== "team:" + team)) return null;
        const prompt = value.prompt;
        const key = integer(prompt == null ? void 0 : prompt.id, 1, Number.MAX_SAFE_INTEGER) ? `${epoch}:${prompt.id}` : "";
        const kind = ["play", "wuxie"].includes(prompt == null ? void 0 : prompt.kind) && key ? prompt.kind : "";
        const cards = [];
        if (kind === "wuxie" && Array.isArray(prompt.cards) && prompt.cards.length <= MAX_CARDS) {
          const seen = /* @__PURE__ */ new Set();
          for (const card of prompt.cards) {
            if (!integer(card == null ? void 0 : card.id, 1, 65534) || seen.has(card.id) || !suitOrder.includes(card.suit) || !integer(card.rank, 1, 13)) continue;
            seen.add(card.id);
            cards.push({ id: card.id, suit: card.suit, rank: card.rank });
          }
          cards.sort((a, b) => suitOrder.indexOf(a.suit) - suitOrder.indexOf(b.suit) || a.rank - b.rank || a.id - b.id);
        }
        return {
          room,
          game: gameId(value.game),
          epoch,
          seat,
          roster,
          account,
          phase,
          nickname: nickname(value.nickname),
          general: nickname(value.general),
          team,
          teamMembers: team ? value.teamMembers : [],
          rank: value.rank === true,
          master: accountId(value.master) ? value.master : "",
          leader: accountId(value.leader) && team && value.teamMembers.includes(value.leader) ? value.leader : "",
          playedRoom: tableId(value.playedRoom) ? value.playedRoom : "",
          playedGame: gameId(value.playedGame),
          round: integer(value.round, 1, Number.MAX_SAFE_INTEGER) ? value.round : 0,
          ended: value.ended === true,
          canReady: value.canReady === true,
          ready: value.ready === true,
          manualReady: integer(value.manualReady, 1, Number.MAX_SAFE_INTEGER) ? value.manualReady : 0,
          nextResult: ["GameResultWindow", "GameMvpWindow", "TTResultWindow"].includes(value.nextResult) ? value.nextResult : "",
          busy: busy === true,
          key: kind ? key : "",
          kind,
          cards,
          coordinated: kind === "play" && prompt.coordinated === true,
          pass: kind === "wuxie" && prompt.pass === true,
          skill: kind === "wuxie" && prompt.skill === true
        };
      }
      function sameBattle(a, b) {
        return a.room === b.room && (!a.game || !b.game || a.game === b.game) && a.seat !== b.seat && a.roster[a.seat] !== b.roster[b.seat] && a.roster[b.seat] === b.roster[b.seat] && b.roster[a.seat] === a.roster[a.seat];
      }
      function sameDuo(a, b) {
        return !!a.team && a.team === b.team && a.account !== b.account && a.teamMembers.includes(b.account) && b.teamMembers.includes(a.account);
      }
      function afterSameGame(a, b) {
        return a.ended && b.ended && !!a.playedRoom && a.playedRoom === b.playedRoom && (!a.playedGame || !b.playedGame || a.playedGame === b.playedGame);
      }
      function sameRoom(a, b) {
        if (sameBattle(a, b) || sameDuo(a, b) && afterSameGame(a, b)) return true;
        return tableId(a.room) && a.room === b.room && (a.phase === "table" || b.phase === "table") && a.account !== b.account && a.roster.includes(b.account) && b.roster.includes(a.account);
      }
      function createRoomPlay({ state, current, select, ready, notify, roster: publishRoster }) {
        let revision = 0, lastView, timer, choice, pendingCycle, lastRoster, currentRoster = [];
        function live(guest) {
          return guest && ready(guest) && Date.now() - guest.battleAt < FRESH_MS ? guest.battle : null;
        }
        function context() {
          const { active, tabs } = current();
          const source = state.guests.get(active);
          const own = live(source);
          if (!own) return { source, peers: [] };
          const peers = [];
          for (const tab of tabs) {
            if (!tab.open || tab.id === active) continue;
            const guest = state.guests.get(tab.id);
            const battle = live(guest);
            if (battle && sameRoom(own, battle)) peers.push({ guest, battle });
          }
          return { source, own, peers };
        }
        function send(guest, channel, value) {
          if (!(guest == null ? void 0 : guest.document) || !ready(guest)) return false;
          try {
            guest.contents.send(channel, guest.document, value);
            return true;
          } catch (_) {
            return false;
          }
        }
        function focused() {
          var _a;
          return ((_a = state.window) == null ? void 0 : _a.isFocused()) && state.window.isVisible() && !state.window.isMinimized();
        }
        function syncLiveMedia() {
          var _a, _b;
          const { active, tabs } = current();
          const multiTab = tabs.filter((tab) => tab.open).length > 1;
          const keepRunning = multiTab && focused();
          for (const guest of state.guests.values()) {
            const enabled = !!keepRunning && ((_a = live(guest)) == null ? void 0 : _a.phase) === "battle";
            const background = enabled && guest.tabId !== active;
            const media = enabled ? background ? "background" : "foreground" : "";
            if (media === ((_b = guest.liveMedia) != null ? _b : "")) continue;
            if (send(guest, roomPlay.action, { type: "live-media", enabled, background })) guest.liveMedia = media;
          }
        }
        function activate({ guest, battle }) {
          if (!focused() || !live(guest)) return false;
          try {
            select(guest.tabId);
          } catch (_) {
            return false;
          }
          guest.seenPrompt = battle.key;
          choice = null;
          pendingCycle = null;
          notify(guest.tabId);
          refresh();
          return true;
        }
        function coordinateReady(source, own, peers) {
          const duoPair = (peer) => sameDuo(own, peer.battle) && afterSameGame(own, peer.battle);
          const roomPair = (peer) => tableId(own.room) && peer.battle.room === own.room && own.master && own.master === peer.battle.master && !sameDuo(own, peer.battle);
          for (const peer of peers) {
            const { guest, battle } = peer;
            const duo = duoPair(peer);
            const table = roomPair(peer) && battle.master !== battle.account;
            const type = battle.phase === "settled" && battle.ended && battle.nextResult ? "settle" : battle.canReady && (battle.phase === "table" || battle.phase === "team" && duo) ? "ready" : "";
            if (!type || !duo && !table || type === "settle" && !afterSameGame(own, battle)) continue;
            const key = `${battle.epoch}:${battle.round}:${type}:${type === "settle" ? battle.nextResult : ""}`;
            if (guest.sentReady === key) continue;
            if (send(guest, roomPlay.action, { type, room: battle.room, epoch: battle.epoch, round: battle.round, result: battle.nextResult })) {
              guest.sentReady = key;
            }
          }
          if (!["table", "team"].includes(own.phase) || !own.manualReady || own.manualReady === source.seenReady || !focused()) return false;
          const next = own.phase === "team" ? peers.find(duoPair) : peers.find((peer) => roomPair(peer) && peer.battle.account === own.master);
          if (!next || next.battle.phase !== own.phase && (next.battle.phase !== "settled" || !afterSameGame(own, next.battle))) return false;
          if (own.phase === "team" && !next.battle.ready && next.battle.leader !== next.battle.account) return false;
          source.seenReady = own.manualReady;
          if (activate(next)) return true;
          source.seenReady = 0;
          return false;
        }
        function refresh() {
          var _a, _b, _c;
          clearTimeout(timer);
          syncLiveMedia();
          const { source, own, peers } = context();
          const roster = own ? [{ guest: source, battle: own }, ...peers].map(({ guest, battle }) => ({
            tab: guest.tabId,
            active: guest === source,
            nickname: battle.nickname,
            general: battle.general,
            master: !battle.rank && tableId(battle.room) && battle.master === battle.account
          })) : [];
          const rosterKey = JSON.stringify(roster);
          if (rosterKey !== lastRoster) {
            lastRoster = rosterKey;
            currentRoster = roster;
            publishRoster == null ? void 0 : publishRoster(roster);
          }
          const groups = [];
          const numbered = [];
          for (const pair of peers) {
            const { guest, battle } = pair;
            if (own.phase !== "battle" || battle.phase !== "battle" || battle.kind !== "wuxie" || !battle.cards.length && !battle.skill && !battle.pass) continue;
            const cards = battle.cards.map((card) => {
              numbered.push({ pair, id: card.id });
              return { ...card, number: numbered.length };
            });
            groups.push({
              tab: guest.tabId,
              nickname: battle.nickname || `${battle.seat + 1} \u53F7\u4F4D`,
              general: battle.general,
              key: battle.key,
              skill: battle.skill,
              pass: battle.pass,
              cards
            });
          }
          const ownPass = (own == null ? void 0 : own.pass) ? own.key : "";
          const signature = JSON.stringify([source == null ? void 0 : source.document, own == null ? void 0 : own.room, own == null ? void 0 : own.epoch, ownPass, peers.length > 0, groups]);
          if ((lastView == null ? void 0 : lastView.signature) !== signature || (lastView == null ? void 0 : lastView.source) !== source) {
            if ((lastView == null ? void 0 : lastView.source) && lastView.source !== source) send(lastView.source, roomPlay.view, null);
            lastView = { source, signature, revision: ++revision, numbered, groups };
            send(source, roomPlay.view, {
              revision,
              room: own == null ? void 0 : own.room,
              epoch: own == null ? void 0 : own.epoch,
              canSwitch: peers.length > 0,
              canPass: !!ownPass || groups.some((group) => group.pass),
              groups
            });
          }
          if (own == null ? void 0 : own.key) source.seenPrompt = own.key;
          if (pendingCycle) {
            if (source !== pendingCycle.source || !focused() || Date.now() >= pendingCycle.until || ((_a = source.battle) == null ? void 0 : _a.room) !== pendingCycle.room || ((_b = source.battle) == null ? void 0 : _b.epoch) !== pendingCycle.epoch) pendingCycle = null;
            else if (cycleTarget(source, peers)) return;
          }
          if (own && coordinateReady(source, own, peers)) return;
          let choiceDue = Infinity;
          if ((own == null ? void 0 : own.phase) === "battle" && focused()) {
            for (const next of peers) {
              const { guest, battle } = next;
              if (battle.phase !== "battle" || battle.kind !== "play" || battle.key === guest.seenPrompt) continue;
              const hold = guest.promptArrival;
              if (own.key || own.busy) {
                if (battle.coordinated && own.key) hold.waitedFor = source;
                continue;
              }
              if (battle.coordinated && hold.waitedFor !== source && Date.now() < hold.until) {
                choiceDue = Math.min(choiceDue, hold.until);
                if (hold.rescanned !== source) {
                  hold.rescanned = source;
                  send(source, roomPlay.action, { type: "rescan" });
                }
                continue;
              }
              if (activate(next)) return;
            }
          }
          const expiry = [...state.guests.values()].filter(live).map((guest) => guest.battleAt + FRESH_MS);
          const due = Math.min((_c = pendingCycle == null ? void 0 : pendingCycle.until) != null ? _c : Infinity, choiceDue, ...expiry);
          if (Number.isFinite(due)) timer = setTimeout(refresh, Math.max(1, due - Date.now()));
        }
        function update(guest, value, document2) {
          var _a;
          if (guest.document !== document2) {
            guest.document = document2;
            guest.promptArrival = null;
            guest.seenPrompt = "";
            guest.seenReady = 0;
            guest.sentReady = "";
            guest.liveMedia = "";
          }
          const battle = readBattle(value);
          const now = Date.now();
          if ((battle == null ? void 0 : battle.key) && (!guest.promptArrival || ((_a = guest.battle) == null ? void 0 : _a.key) !== battle.key)) {
            guest.promptArrival = { until: now + CHOICE_ARRIVAL_MS };
          }
          guest.battle = battle;
          guest.battleAt = now;
          refresh();
        }
        function clear(guest) {
          guest.battle = guest.document = null;
          guest.promptArrival = null;
          guest.seenPrompt = "";
          guest.seenReady = 0;
          guest.sentReady = "";
          guest.liveMedia = "";
          if ((choice == null ? void 0 : choice.guest) === guest || (choice == null ? void 0 : choice.source) === guest) choice = null;
          if ((pendingCycle == null ? void 0 : pendingCycle.source) === guest) pendingCycle = null;
          refresh();
        }
        function cycleTarget(source, peers) {
          var _a;
          if (!peers.length) return false;
          const order = current().tabs.map((tab) => tab.id);
          const next = (_a = peers.find(({ guest: peer }) => order.indexOf(peer.tabId) > order.indexOf(source.tabId))) != null ? _a : peers[0];
          return activate(next);
        }
        function cycle(guest) {
          if (!focused()) return false;
          const { source, peers } = context();
          if (!(source == null ? void 0 : source.battle) || guest && guest !== source) return false;
          if (cycleTarget(source, peers)) return true;
          const candidates = current().tabs.filter((tab) => tab.open && tab.id !== source.tabId).map((tab) => state.guests.get(tab.id)).filter((target) => (target == null ? void 0 : target.battle) && ready(target) && sameRoom(source.battle, target.battle));
          if (!candidates.length) return false;
          pendingCycle = { source, room: source.battle.room, epoch: source.battle.epoch, until: Date.now() + RESCAN_MS };
          for (const target of [source, ...candidates]) send(target, roomPlay.action, { type: "rescan" });
          refresh();
          return true;
        }
        function refreshOtherHand(guest) {
          if (!focused() || current().tabs.filter((tab) => tab.open).length !== 2) return false;
          const { source, own, peers } = context();
          const target = peers[0];
          if (guest && guest !== source || (own == null ? void 0 : own.phase) !== "battle" || (target == null ? void 0 : target.battle.phase) !== "battle" || !target.battle.round || !sameBattle(own, target.battle)) return false;
          const { battle } = target;
          return send(target.guest, roomPlay.action, { type: "mulligan", room: battle.room, round: battle.round });
        }
        function command(guest, request) {
          if ((request == null ? void 0 : request.type) === "switch") return cycle(guest);
          if ((request == null ? void 0 : request.type) === "mulligan") return refreshOtherHand(guest);
          if (!focused()) return;
          const { source, own, peers } = context();
          if (guest !== source || !own || (request == null ? void 0 : request.room) !== own.room || request.epoch !== own.epoch) return;
          if (request.type === "pass") {
            if (own.phase !== "battle") return;
            for (const { guest: target, battle } of [{ guest, battle: own }, ...peers]) {
              if (battle.phase === "battle" && battle.pass) send(target, roomPlay.action, { type: "pass", key: battle.key, room: battle.room });
            }
            return;
          }
          if ((lastView == null ? void 0 : lastView.source) !== guest || request.revision !== lastView.revision) return;
          if (request.type === "account") {
            if (!lastView.groups.some((group) => group.tab === request.tab)) return;
            const peer = peers.find(({ guest: target }) => target.tabId === request.tab);
            if (peer) activate(peer);
            return;
          }
          if (request.type === "use" && integer(request.number, 1, lastView.numbered.length)) {
            const { pair, id } = lastView.numbered[request.number - 1];
            const livePair = peers.find(({ guest: target2, battle: battle2 }) => target2 === pair.guest && battle2.key === pair.battle.key && battle2.cards.some((card) => card.id === id));
            if (!livePair) return;
            const { guest: target, battle } = livePair;
            choice = { source, guest: target, revision: lastView.revision, at: Date.now() };
            send(target, roomPlay.action, { type: "use", key: battle.key, room: battle.room, id, revision: lastView.revision });
            return;
          }
        }
        function result(guest, value) {
          if ((choice == null ? void 0 : choice.guest) !== guest || choice.revision !== value || Date.now() - choice.at > FRESH_MS) return;
          const { source, peers } = context();
          const peer = peers.find((pair) => pair.guest === guest);
          if (source === choice.source && peer) activate(peer);
          choice = null;
        }
        return { update, clear, command, cycle, refreshOtherHand, result, refresh, roster: () => currentRoster };
      }
      module.exports = { roomPlay, createRoomPlay };
    }
  });

  // microclient/accounts-host.cjs
  var require_accounts_host = __commonJS({
    "microclient/accounts-host.cjs"(exports, module) {
      var path = __require("path");
      var { fileURLToPath } = __require("url");
      var { randomBytes } = __require("crypto");
      var { createStore } = require_accounts_store();
      var { loginChannel, ipc, validCredentials } = require_account_pages();
      var { mountAccounts } = require_accounts_shell();
      var { mountLocalSyncPanel, mountGithubQuality } = require_local_sync_shell();
      var { MAIN_TAB, accountId, partitionFor, readTabs, createTabs } = require_tabs_state();
      var { roomPlay, createRoomPlay } = require_room_play_host();
      function register({ app, BrowserWindow, ipcMain, session, channelState, shellFile, isGameURL }) {
        const shells = /* @__PURE__ */ new WeakMap();
        const guests = /* @__PURE__ */ new WeakMap();
        const store = createStore(() => app.getPath("userData"));
        let profiles;
        const tabs = () => {
          if (!profiles) {
            const { channels, running } = channelState();
            profiles = createTabs(app.getPath("userData"), channels, running);
          }
          return profiles;
        };
        function isShell(value) {
          try {
            return path.resolve(fileURLToPath(value)).toLowerCase() === shellFile.toLowerCase();
          } catch (_) {
            return false;
          }
        }
        function fromTop(event, frame) {
          if (event.senderFrame) return !event.senderFrame.parent;
          return frame && event.frameId === frame.id && event.sender.getProcessId() === frame.process;
        }
        function fromLogin(event, guest) {
          const url = event.senderFrame ? event.senderFrame.url : event.sender.getURL();
          return guest && !guest.closed && fromTop(event, guest.frame) && loginChannel(url) === guest.channelId && tabs().current().tabs.some((tab) => tab.id === guest.tabId && tab.open);
        }
        function notify(shell, detail = null) {
          if (!shell.isDestroyed() && isShell(shell.getURL())) {
            const script = `window.dispatchEvent(new CustomEvent('sgs-toolbox-accounts-state', {detail:${JSON.stringify(detail)}}))`;
            return shell.executeJavaScript(script).catch(() => {
            });
          }
        }
        function applyAudio(state) {
          var _a;
          const { audioMode, tabs: entries } = tabs().current();
          const activeId = audioMode === "active" && ((_a = state.window) == null ? void 0 : _a.isFocused()) && state.window.isVisible() && !state.window.isMinimized() ? state.shownTab : null;
          const open = new Set(entries.filter((tab) => tab.open).map((tab) => tab.id));
          for (const { tabId, contents } of state.guests.values()) {
            const audible = open.has(tabId) && (audioMode === "all" || audioMode === "first" && tabId === MAIN_TAB || tabId === activeId);
            const muted = !audible;
            if (!contents.isDestroyed() && contents.isAudioMuted() !== muted) contents.setAudioMuted(muted);
          }
        }
        function attach(shell, state, contents) {
          var _a;
          if (!isShell(shell.getURL())) return;
          const tab = tabs().current().tabs.find((entry) => entry.open && contents.session === session.fromPartition(partitionFor(entry.id)));
          if (!tab || state.guests.has(tab.id)) return;
          const guest = { contents, shell, tabId: tab.id, channelId: tab.channelId, frame: null, login: null, closed: false };
          state.guests.set(tab.id, guest);
          guests.set(contents, guest);
          (_a = contents.setBackgroundThrottling) == null ? void 0 : _a.call(contents, false);
          applyAudio(state);
          contents.prependListener("new-window", (_event, _url, _name, _disposition, options) => {
            if (!options) return;
            options.webPreferences = { ...options.webPreferences, partition: partitionFor(tab.id) };
            delete options.webPreferences.session;
          });
          contents.on("did-start-navigation", (_, _url, inPlace, main, process2, id) => {
            if (!main || inPlace) return;
            guest.frame = { process: process2, id };
            state.roomPlay.clear(guest);
          });
          contents.on("did-frame-navigate", (_, _url, _code, _text, main, process2, id) => {
            if (!main) return;
            guest.frame = { process: process2, id };
            notify(shell);
          });
          contents.once("destroyed", () => {
            guest.closed = true;
            if (guest.login) guest.login.finish("form");
            if (state.guests.get(tab.id) === guest) state.guests.delete(tab.id);
            state.roomPlay.clear(guest);
            notify(shell);
          });
          notify(shell);
        }
        app.on("web-contents-created", (_, contents) => {
          if (contents.getType() !== "window") return;
          const state = { guests: /* @__PURE__ */ new Map(), frame: null, preload: null, window: null, shownTab: null };
          state.roomPlay = createRoomPlay({
            state,
            current: () => tabs().current(),
            select: (id) => {
              tabs().select(id);
              applyAudio(state);
            },
            ready: (guest) => !guest.closed && !guest.contents.isDestroyed() && isGameURL(guest.contents.getURL()),
            roster: (rows) => notify(contents, { type: "room-roster", rows }),
            notify: (tabId) => {
              var _a;
              void ((_a = notify(contents, { type: "room-switch", tabId })) == null ? void 0 : _a.then(() => {
                var _a2, _b, _c;
                const guest = state.guests.get(tabId);
                if (tabs().current().active === tabId && ((_a2 = state.window) == null ? void 0 : _a2.isFocused()) && guest && !guest.closed && !guest.contents.isDestroyed()) {
                  (_c = (_b = guest.contents).focus) == null ? void 0 : _c.call(_b);
                }
              }).catch(() => {
              }));
            }
          });
          shells.set(contents, state);
          contents.on("did-frame-navigate", (_2, _url, _code, _text, main, process2, id) => {
            if (main) state.frame = { process: process2, id };
          });
          contents.on("did-finish-load", () => {
            if (isShell(contents.getURL())) {
              contents.executeJavaScript(`(${mountAccounts.toString()})(${mountLocalSyncPanel.toString()}, ${mountGithubQuality.toString()});`).catch(() => {
              });
            }
          });
          contents.on("will-attach-webview", (event, preferences, params) => {
            var _a, _b;
            if (!isShell(contents.getURL())) return;
            const partition = params.partition || "";
            const tab = tabs().current().tabs.find((entry) => entry.open && partitionFor(entry.id) === partition);
            if (!tab || state.guests.has(tab.id) || tab.id !== MAIN_TAB && (!state.preload || preferences.preloadURL !== state.preload || loginChannel(params.src) !== tab.channelId)) {
              event.preventDefault();
              return;
            }
            if (tab.id === MAIN_TAB) state.preload = preferences.preloadURL;
            if (!state.window) {
              state.window = BrowserWindow.fromWebContents(contents);
              (_a = contents.setBackgroundThrottling) == null ? void 0 : _a.call(contents, false);
              for (const name of ["focus", "blur", "show", "hide", "minimize", "restore"]) {
                (_b = state.window) == null ? void 0 : _b.on(name, () => {
                  applyAudio(state);
                  state.roomPlay.refresh();
                });
              }
            }
            preferences.backgroundThrottling = false;
          });
          contents.on("did-attach-webview", (_2, guest) => attach(contents, state, guest));
        });
        ipcMain.on(ipc.save, (event, value) => {
          const guest = guests.get(event.sender);
          if (!fromLogin(event, guest) || !validCredentials(value)) return;
          const id = guest.channelId;
          const credentials = { username: id === 3 ? value.username.trim() : value.username, password: value.password };
          store.save(id, credentials).then((saved) => {
            tabs().link(guest.tabId, saved.id);
            notify(guest.shell, saved.changed ? { type: "saved", tabId: guest.tabId, channelId: id, id: saved.id, updated: saved.updated } : null);
          }).catch(() => notify(guest.shell, { type: "error", tabId: guest.tabId }));
        });
        ipcMain.handle(ipc.take, (event, id) => {
          const guest = guests.get(event.sender);
          if (!fromLogin(event, guest) || !guest.login || guest.login.id !== id) return null;
          const credentials = guest.login.credentials;
          guest.login.credentials = null;
          return credentials;
        });
        ipcMain.on(ipc.result, (event, id, status) => {
          var _a;
          const guest = guests.get(event.sender);
          if (fromLogin(event, guest) && ((_a = guest.login) == null ? void 0 : _a.id) === id && ["form", "signed-in", "agreement", "submitted"].includes(status)) guest.login.finish(status);
        });
        for (const [channel, method] of [[roomPlay.state, "update"], [roomPlay.command, "command"], [roomPlay.result, "result"]]) {
          ipcMain.on(channel, (event, documentId, value) => {
            var _a;
            const guest = guests.get(event.sender);
            const url = event.senderFrame ? event.senderFrame.url : event.sender.getURL();
            if (!guest || guest.closed || !fromTop(event, guest.frame) || !isGameURL(url) || !isGameURL(event.sender.getURL()) || !tabs().current().tabs.some((tab) => tab.id === guest.tabId && tab.open) || typeof documentId !== "string" || !/^[0-9a-f]{32}$/.test(documentId) || method !== "update" && guest.document !== documentId) return;
            (_a = shells.get(guest.shell)) == null ? void 0 : _a.roomPlay[method](guest, value, documentId);
          });
        }
        async function handle(event, request) {
          const state = shells.get(event.sender);
          if (!state || !fromTop(event, state.frame) || !isShell(event.sender.getURL()) || event.senderFrame && !isShell(event.senderFrame.url)) throw new Error("\u4EC5\u5141\u8BB8\u5FAE\u7AEF\u5916\u58F3\u7BA1\u7406\u6E38\u620F\u6807\u7B7E\u548C\u8D26\u53F7");
          if (request.action === "tabs:room-switch") return state.roomPlay.cycle();
          if (request.action === "tabs:room-mulligan") return state.roomPlay.refreshOtherHand();
          const layout = tabs();
          if (request.action === "tabs:shown") {
            if (request.tabId !== layout.current().active) return false;
            state.shownTab = request.tabId;
            applyAudio(state);
            return true;
          }
          if (request.action === "tabs:audio") return layout.current().audioMode;
          if (request.action === "tabs:set-audio") {
            layout.setAudioMode(request.mode);
            applyAudio(state);
            return layout.current().audioMode;
          }
          if (request.action === "tabs:create") layout.create(request.channelId);
          if (request.action === "tabs:select") layout.select(request.tabId);
          if (request.action === "tabs:close") layout.close(request.tabId);
          const { active, tabs: entries } = layout.current();
          if (["tabs:list", "tabs:create", "tabs:select", "tabs:close"].includes(request.action)) {
            if (request.action !== "tabs:list") {
              applyAudio(state);
              state.roomPlay.refresh();
            }
            const { channels: channels2 } = channelState();
            const rows = new Map(await Promise.all(channels2.map(async ({ id }) => [id, await store.list(id).catch(() => [])])));
            return { active, channels: channels2, primaryReady: state.guests.has(MAIN_TAB), roomRoster: state.roomPlay.roster(), tabs: entries.map(({ id, channelId: channelId2, open, accountId: savedId2 }) => {
              var _a;
              const account = (_a = rows.get(channelId2)) == null ? void 0 : _a.find((entry) => entry.id === savedId2);
              return { id, channelId: channelId2, open, label: (account == null ? void 0 : account.name) || (account == null ? void 0 : account.username) || "" };
            }) };
          }
          const tab = entries.find((entry) => entry.id === active && entry.open);
          const guest = state.guests.get(active);
          const login = () => tab && guest && !guest.closed && layout.current().active === active && loginChannel(guest.contents.getURL()) === tab.channelId;
          const { channels } = channelState();
          if (request.action === "accounts:list") {
            const groups = await Promise.all(channels.map(async ({ id, name }) => {
              try {
                return { id, name, accounts: await store.list(id) };
              } catch (_) {
                return { id, name, accounts: [], unavailable: true };
              }
            }));
            return { active, channelId: tab == null ? void 0 : tab.channelId, login: !!login(), groups };
          }
          const { channelId, id: savedId } = request;
          if (!channels.some((channel) => channel.id === channelId)) throw new Error("\u8D26\u53F7\u6E20\u9053\u65E0\u6548");
          if (typeof savedId !== "string" || !accountId.test(savedId)) throw new Error("\u8D26\u53F7\u6807\u8BC6\u65E0\u6548");
          if (request.action === "accounts:delete") {
            await store.remove(channelId, savedId);
            layout.unlink(channelId, savedId);
            return;
          }
          if (request.action === "accounts:rename") return store.rename(channelId, savedId, request.name);
          if (request.action !== "accounts:login") throw new Error("\u672A\u77E5\u7684\u8D26\u53F7\u64CD\u4F5C");
          if (request.tabId !== active || (tab == null ? void 0 : tab.channelId) !== channelId) throw new Error("\u8BF7\u5148\u5207\u6362\u5230\u540C\u6E20\u9053\u7684\u8D26\u53F7\u6807\u7B7E");
          if (!login() || guest.login) return "form";
          if (tab.accountId && tab.accountId !== savedId) return "different-account";
          const credentials = await store.get(channelId, savedId);
          if (!credentials || !login() || guest.login) return "form";
          return new Promise((resolve) => {
            const id = randomBytes(16).toString("hex");
            const { username, password } = credentials;
            const finish = (status) => {
              clearTimeout(timer);
              guest.login = null;
              if (status === "submitted") {
                try {
                  layout.link(tab.id, savedId);
                } catch (_) {
                  status = "form";
                }
                notify(guest.shell);
              }
              resolve(status);
            };
            const timer = setTimeout(() => finish("form"), 8e3);
            guest.login = { id, finish, credentials: { username, password } };
            try {
              guest.contents.send(ipc.fill, id);
            } catch (_) {
              finish("form");
            }
          });
        }
        return { handle, toolsGuest(shell, tabId) {
          var _a;
          const layout = tabs().current();
          const id = tabId != null ? tabId : layout.active;
          const guest = (_a = shells.get(shell)) == null ? void 0 : _a.guests.get(id);
          const contents = guest == null ? void 0 : guest.contents;
          return { id, contents: contents && !guest.closed && !contents.isDestroyed() && layout.tabs.some((tab) => tab.id === id && tab.open) && isGameURL(contents.getURL()) ? contents : null };
        }, tabId: (contents) => {
          const guest = guests.get(contents);
          if (!guest || guest.closed || !tabs().current().tabs.some((tab) => tab.id === guest.tabId && tab.open)) return null;
          return guest.tabId;
        } };
      }
      module.exports = { register, loginChannel, readTabs };
    }
  });
  return require_accounts_host();
})();

"use strict";
var MicroclientPluginStore = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
    get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
  }) : x)(function(x) {
    if (typeof require !== "undefined") return require.apply(this, arguments);
    throw Error('Dynamic require of "' + x + '" is not supported');
  });
  var __esm = (fn, res) => function __init() {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  };
  var __commonJS = (cb, mod) => function __require2() {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  };
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/core/version.js
  var CORE_VERSION, REPLACED_APPEARANCE_PACKAGES, REPLACED_BAISHENG_PACKAGES, REPLACED_EFFECT_PACKAGES, REPLACED_REWARD_PACKAGES, REPLACED_CARD_PACKAGES, REPLACED_SKIN_PACKAGES, REPLACED_SHANHETU_PACKAGES, REPLACED_THEME_PACKAGES, REPLACED_BACKGROUND_PACKAGES, MERGED_SHANHETU_PACKAGES, REPLACED_SHANHETU_BETA_PACKAGES;
  var init_version = __esm({
    "src/core/version.js"() {
      CORE_VERSION = "0.6.390";
      REPLACED_APPEARANCE_PACKAGES = Object.freeze(["e2c8e04c364afd9ffaa53e56156c0590377d55151ff0b2e86248ab2032be824b", "7ef5c15f358262e51a2329f759097dfb987c5334b8a7fd3051d4a92db25f9815", "4ca6f3e6c66a2ab1395cc5112f61a3d6f034ad3efc9b3c86f00de3b739f86b58", "7bec5a6b883a24f2c1a2d0a13ed72acec8d6eb8e833ceb63f1c7658ea3f2e030", "53f94a22c97502e972edffd5b5124537e7ac1db802a7894199429eef2cf29335", "87df68acc195b8129a2491c70a8e267072588afe4abeeea2f9c6b95770b5faea"]);
      REPLACED_BAISHENG_PACKAGES = Object.freeze(["0a16a51e7d259d0eeabf566a3dd249a0c59e9258dde6691079fcfc8248a3b3f9", "1921ab510f12f1733711b40eaa7dacc0fa0aff8f28155e0b41dcc2415d0d628a"]);
      REPLACED_EFFECT_PACKAGES = Object.freeze(["03eb9e28e9ec775d3ceacfeb22d0ab8a3e19a0a8f707a7c07c1ca216e5c3afc5", "fce15684f99e3323fa3eefaa60df9b4c90bd85650248a3bac28875d32f8b93d7", "88d3c1037f3a54138f0cfa1134a3f125617ed18bf09a89b40b8824cee5561890", "539f036598d1e330a7131c912dc61ea09467153dfa2afc151494316eb700e717", "083214a3c8649667d30580a128b11e0992b6d7cd17debd125b30789f70271523", "a37337cd1ffac142bdda9a32a4836eb201fc6df8fdf9e684e713ab7681f7ada6"]);
      REPLACED_REWARD_PACKAGES = Object.freeze(["527539a0735f246222503c007436ced375c41b4d947baec94e9ed37b44ee8716", "1eaac52669cd397aa4c99807367bc313b4a79d17c0f97b773a297e6ebd13c3bb", "b5f2d99e5ba0f0a2560de36763deea20e4566c69057a6ed7de1a10452fb3fecc", "4263c63d08130fab8e1503600732eef86dc271ef31487471f25cf922aa2d3288", "9fd45a179f960d091e7eb2809c1f5d07083ece95de712ab555a63648134a7a45", "7e3632ff06f32fdffc4dcb8361df8d588b9bcd1ffd72517bd32f8a69cbc165c3", "e620754ebe4ccdf7548347f690fdb308050251ded636b9a69a729e0e367294ae", "0ac4bf9d6684cf1acdfc532bc0dbd3c98b89740fbd0e2139da217648ca3f4cf0", "60bdd051a1bf5768561ba2b8c5d8b812fb13c58785d4116d2fdaf68bc5b83b9d", "62c6b1d542d010db621f56903a1337ef26bfc786f765bb0109e52c08be42fb0e", "583f57d57f1bbb511c7a65e7d84c2a2aa8473d423397787d38c9c89f670046ad", "72ff62b4ba885edffb9feddb000944de79bdbda2a324faa858ab0fe2b5dfa2f3", "388c6ac86b1cb7e8c39fdb74df849628f7f009d3bf7b50eec0dda19f0b66544c", "73ef27a716f2b73718be28ab30d9651dcb10fb3cabe02e15415aecd31c40e6bd"]);
      REPLACED_CARD_PACKAGES = Object.freeze([
        "89ade7342aac0ba92a8b0b6b4b22254a4dca7e7d531c8ebbc7a5ea07597ea68a",
        "18f813ddbdae1cb83949a59bf52379a64a5ebfed680d605936d849f3405f3987",
        "43a4cbff657c319e8b7b1bf2ec7689e0a557fc9bb17a9090d24a2163d1857dda",
        "8c052bb3d022cd8beb67a86f2ff6b85c26b5ee7b45fcb4ab50fbe84b051ba644",
        "47c5f793cac5c527b8860b27497c02f0d7ca29823e53d1b844394241071a1ac3",
        "02a6d1aa8523a53578c81d716ff9cd75eda8187dbf77f0dde4e9d1c7e636b9b3",
        "f1ca73fe184072ccdea6a1fad47b316d83d5fe30e7461dee9387fd3034602af0",
        "e75a3aa637a9c7239aa7c5fc12cb45e2bc0469b3a25348752ae6d0f65bfb03fb",
        "fdf2c2bc8d9404d141f0901916ac0189a2e460c9296a56ff417b785172f6ee99",
        "e75a3aa637a9c7239aa7c5fc12cb45e2bc0469b3a25348752ae6d0f65bfb03fb",
        "d530cd62055fb20f6a3852b5342e3a119b66a393e58a4ae398bd64c3232e6af2",
        "9c53240f6fc7a0b8dc03886afa82d3181a538166e03bf10c1943b44895b86f0d",
        "1b9bf242ff04a2c30ebf8afa28492b545ce55d55017c30fc3b723f5c928b0742",
        "e0432b0a76f468495f74bdd08568d572e6fef2f4a690c8e52f3dbd7e6c548966",
        "69c3992fd9cef098a86994b1219a1a29e6360351f914203880f047b0dc8b4bb7",
        "8e29b9d92b95afcb40de029a10094e53475ea344ab033476d280bafdc2ca6e8e",
        "689d46e4810d06ee11682b421941c6659975b0ca7d05a4d8f906bbb39a4c3342",
        "059c1666e1f78aeccbb70bcbb842f5f2839ecfd44cb77880234fbf56d885a866",
        "5be68adedbc3a52d15eb57101d79609326b59fff95e1cc6c27f97313f8beba40",
        "4c7c86b675d23ed11becc5e2cb63598998d4d2ee47e7fe531b84b5bffa646a96",
        "5757c95dd24034806c458e6dfd9bc144e92dbc07d5fc10a2ead7a99a255fa9c8",
        "425473f2d8f9cb03c85f6093a647220baa592782c0a14955358ff687cda11b76",
        "277255160c4a4b5d4c660253ff1bb003d77bf5122d18bd097c9033db88f067d5",
        "7f412fd8b63b4b9dcb82f55ed03784273cbc49f36aa357bd9ce9a186955b9211",
        "feb8918a064533ba20fc8b004cca96481c6f08565a78aab6c92771949593d093",
        "013a7ec958d5f6609b76c1f3a851596e6b74aae2fc5d1ca2e0a9a54deb2cf0ea",
        "db2e0a5ad64ee0f212ab599a0b9be2ead96304ec2187830655fe03ea1568ce51",
        "896f84ded4c05f4b013e3217e865c054c9b822a791f20d41646cc9b91f182745",
        "b5f0f666d566638be16af2504fa6e5a33ddacb920fe72f439a96f0c510afc64b",
        "697abdec4b38d9dbc06332a7f9d8a46a184571b9a8ff8aa7dec9408d23c6e664",
        "8e18bb3474bbb73fabfc25c27930f7180d8b81a1f391e7eef4959cec06fa902d",
        "08caaefd4de827e272f1dd9df87131ff4dafc786afc2ef7a84469b105adc1af6",
        "9860e464d81df6ab8bc67198cead733cd3346315cd0d4d5388ed8d2df896eeb1",
        "2790317aa949295ce8618811b6b77149c596fef9767023520c7477bd603f60c4",
        "9476d8fb29d96e315dee5a1ceb3fc42b514a2b69540fceec067f29feca91f344",
        "537491d745a66f755c2d5d5c7375624c7fcfe174d729c5377514dc95f582b722",
        "8f34f9202e4120b01b95cd73a6eeb1f89b32f6a516cf361cedef1570c0798282",
        "e343267dafd0917d308e96727fdc8e3702e6f1d0ebbaad8ff3b6b0ee923a08a4",
        "09c5f973dd099e2be5c3cb3ee9a3874715a893830d16b7d6485d46ae68981c95",
        "ac4c46a7cf68ae9d6a9cfb634f9f059f5c22702a62c72049aad37fbd68c09178",
        "f892b62274a0ca0dbddc3ef6d9885ff1b64f6c76797c36cfb9cd8d7010c246fc",
        "4e73956196fc879f748184647a50af1ca89494f317a1c489cd33a51a0ededab8",
        "cfc34def90feed36d866aef543f2ac65efc1500e565a458609022155c0755728",
        "4d47fe229965b9034e41d9d574f97a9966d378dc59e76195adaa675526a7c238",
        "a3c472dc4bd7c04dbcef7d8a42b79a76cf1a1da65b5491c3a6f82c69bb31685b",
        "3eb74ccbeec5b88e4b77c0ff22432954c40ed1041a1f7eb60821ba004af05d77",
        "ec35bb1d90f924d46779eeffaa66d280ff86dad4730e72e7cf889e9b80c412f2",
        "3213d63b1cb2227293278743dafd47ad76014122cde1bc2d01db6352a0e78ced",
        "b3c428277050a1365d93af4cacfd521e3b4008c1d44b2f5d7bf558aa311ee3a9",
        "ac6fc676e2d1d319dba12c6364ba85740d33e37e0c34d0f8e7ade180d8e0d029"
      ]);
      REPLACED_SKIN_PACKAGES = Object.freeze([
        "b990b29b6a9eafbe50ea3f820c2dd9753187de6a95aed91191786532cafd1b27",
        "d8065ccacfd2da8c39e1cf1eded8f743a85de717d6589833f679153ada9d89fa",
        "36a6458a5cc9c58ece0cedad1df6315e82aafb21ebe4a057e10db17c703a5827",
        "a9890597c627c6c703bcef0a79339fc6b8472d71f37e05b522117dcf6ac2481d",
        "d268def49f6f9fbd4b989545594e336886d1a86053d63b1bbdf3f638d1acf002",
        "5edda81bdbd06ad5ab60b8e564f554e10b1f9d13fa13d983f60ae734867d343c",
        "a257743d4091e677520f307b6df5a7f2938af7261183b2d57609dc4df41cdd8a",
        "bfcff0007de23af7439cfc60adbc0cf660bc84a094df360c6bf6f0a5fc812672",
        "b1b4516b854575ccb02219bd8cdf89332845263e8cced8f9c8738b6e7259eb1b",
        "9a5c003190086fa55d0b99d9f36d8831377c1f1b174f4dfe4b487ee5648c9410",
        "5f99dc882131e076134e4890fc536dfba0825e09dda844b76fe33e26c84266dd",
        "26604ac76a2ca04bbac4ffd27ebfc674f94bcb9d5e1d0af7ecf9faac9927f194",
        "994ca7d5088cc57d17e9a54114ec459a1cd2c8188a4460a678c121d0ffe49b17"
      ]);
      REPLACED_SHANHETU_PACKAGES = Object.freeze(["4f23523f68fb5e27f319a4312a728ffdf648b0049955dfeffead1651ec07e984", "e8f263b989b6cc8361d35240ac6f23dda39ab4d05ee209bdd1f41aff877e82c2", "6975e211a97b612ff61f8456eabe869547921f79c6c83e8885e398cd6be4460c", "03d3564fde594df3feb199cd5d7e323c3730dc1494546ad26cd375427a8accc2", "95c06e8921132548973e9c55b20c16ba06043218bbb090eaedd840191cbb08ff", "27d9af46ff339493cbb5bcc0b9e49e648661d9ed7becaf5704a75d0a3b83beae", "437a1ffb64a930e87264e69bcf91a856a1e82c066d732408c884182b4ce6e450", "523473559db6aa12043bb0bd0b22e0a232045d9defede4a2a6a9f3d562ad2133", "5577c02f3922100a434db7c45af19dc3db115866a1a841fc7218083f396b0acf", "ea751303a3e7ecd030d2c5a12a13dd125612f6b64ab41c641116fb763579b421", "55340baa7b51c8d97bdfbedc17209be719c2f05105501390b4028c47554cceeb", "980c908196ff62ac529ab2bfbdade42bef76930f43f534b1b075ead306c10fe2", "9017d32206a5b0e4e2eeede12e390767620579836ed7037e1e223f7ab0c52483", "dfc56a7a02dc4ab17e2f34e3e76862f615f5bf344c534921e8424498fd27b11b", "4d8aaf1df389a0420dfc65c4d5762757c2fe454cc0fbb127fe269b88c5a19af5", "e9f7b5ee0383a29799057f19f16e68e34d57fb7310066dc5d3af45456c7f0445", "997bcf58c5567e0e99829798b855c411d5e51ccad7b5f80e81c9ae84add2656d", "f304bd28030950096503a45d96013c3d7a9e2297ca6143b639b83dcb2d3e197a", "f2739ea490ecf8bee75b1dd6ae0050cc0ad0bc558515c30dbb3c6260e80eaa2f", "332272cc92d11796d8dd7d304560129277acd353726feed7cd1e5a5b6578937a", "bf4207ca6d84501c75f6ec24d094aca952224ce60367196482d6bd6815ca3423", "23d6e6f7bae844ee58a9239bb739fb0ab8d2e64b7766629bca492421bd07f400", "f226d8a8d247ce48c0664ba057ad9f961e7c953291ab7f805714979b7ea35825", "56d82efb93d6eaa0b24c0d5deb8693030f49a0b2fb5af0da49ef6f008943ee65", "674efd3ed6e5719ef9cdabea702b4d6d4394560b18aa5f1ad189486f7467910e", "8de4a53accd1548f58266d9854642462b4fdb089a9a0afcc0561ca725930966d", "95c5bf19558e19c3ef192f2f2022aff19908350e882885cf7855cfe9051801c0", "71fc7d79a3b8014d5f80edda50ea7f7dbba80589ec9c7a8f77bd080056d45175", "151c6e9a3651f5a2c6b7b52321a09c294220400a40385e248d47cb6bb46976c2", "6907320aa5d5e23403c5324926cabf8f48ad23df23afd9925ff5b63e96e87cc6", "4f23cce4d4372a13895716d47d9141acd4c9f13c2be199afff5599148e8349ae", "67362c2dee033a700472210cafc14cc1df351e9a5413273d04e3ff2ce566ce66", "fa6474a1c5170c9ba285f9487031e4b205245d527c97b5ba5f26d68f9bf889ff", "a1f400ad8c8d60f2e4c0b0f981acc8c2be2ab61d1fd6a45ef10b7a3621b05918", "a7595aeaee8cd16ad03b5871310fd7375ea73be7b3d6a1466e8770f9d052fc24", "b6be2108829186604d4a11fb00d63d08e081a1f13f950a715441146c07d26a47", "23077a7742fabceb968d15a85b20c292c37e7a4d6099cf5b9f40a43e59c5fb8a", "2f7654ffde27bed353412a69eb9c5f449270a5e94ff492531e61189825ec560d", "e58c1543240d60a88d2fa92a58ff06ffd30bb4f0d2e75a4a18ba5efad4316d20", "742b76de181ca851dfd0df036a282a3bdee634c61012e687574b7e50216e62e6", "16d2e6a72fbb2258cb1dd69359c34b6753eca73c061b1610d7764ec00068c571", "a78a544feab74eb6d9ddbe6af6662d012a43cd85b698698f4cbadec9dada824d", "d5ad4b8005751bfdfe8301c060e8ab460a2ebd3eb2196112c534e8c44647ba6f", "31ad175296a119402b4a4e90bec5a16cad8a85e9eca2f79e3ee3edf745f27fba", "15366eddcf79bd76dd0f11fa2fb1f393faec512502f0ca01bb9ab13d54238490", "438b0292399649be12f2c42723242d73915a381f8a9c42713b25815c29e57e8b", "44ba81e10e40db62f039946b7e0e18ae162d98e95a350b6ed7eedc2cf8df37ba", "2ff778bd021f4d83971551126ea532ea215ad30e9b0b3dfc0450a88a0de9781c", "6ebf9ca6499f5fbf9b46f4e918990924369359c1191fb62b9026519724ac88cc", "20dac8ad2d3873f7779e2add9d89eb19927b5db6c553563edb69a72afe593624", "cbff0d7705f6f847b39473baeae6c126a34850685d95956ca07bf09e0ea6ce40"]);
      REPLACED_THEME_PACKAGES = Object.freeze(["fabfb9cfc1c6f4c9eeeb69fcc4c9bc319f17d5c964624a616bd15b863c18c5aa", "db376fc6d5b9b878a2dd9bb6642f5d7a24dd5b226c658801aeead6249bc98094", "3589cd781d192c53790071a1775924d4a8ccab648272961a991e6e3bf6034abd"]);
      REPLACED_BACKGROUND_PACKAGES = Object.freeze(["488b63b7fb2c1d88ddee7bc4a858a09f1a5a7f1271be6f012d612936431cbebc", "7aa96fde03bf1a9d1f5d287c63d86f1c11365bf5fb980bfd9d812b76f9543dd5", "1ebfbcaa2a4e5a2b3112f37aa0d48ce66b355d4a0934b1ff5310916427555b60", "f52fec744b48f472e3db4aa9cbf9e03864d996ba299aed70925d721477fdb2aa"]);
      MERGED_SHANHETU_PACKAGES = Object.freeze([
        "39d706d0992ceb1094b2919d4aed0e45d8de6f399ddae918a70d51347fa48bfd"
      ]);
      REPLACED_SHANHETU_BETA_PACKAGES = Object.freeze([
        "d386dd79b9e8035c78ad5485594dec1c1cba8bef0cc64187e377c2993198ab47",
        "7773e829307fb13763ff32f8c492d7f9c85a8dea8ac150faef994f375f5ff6b0",
        "b89e0c4f7155749e1ec287815e7a7c7ce4d743fef76ed5fedfff3dffc2f30429",
        "e829b3fab31272efa82321480df08da52cea24e0982465f23ef8131381b05a05",
        "afe9638d54d21777163b139b060abe9f2b9016596a162c591c2d9bb446f26575",
        "3e9e6d941c7dce854ddf56c7e4fb1491cf7cc504c2eeff68085ff11ab3c88ce0",
        "79ef88fb2c89bef189de46fd2f2bad461a01d1a210371a2d73b1ccd2afc06be6",
        "b478b3de512a37bf06243461777833a1377eff25e22cb8f78fcb055a84893835",
        "d2b7402dedf7a6f7689b62cd6dca325a99027603a1e51fb01f2d588775461529",
        "6a97b76dcc50c01a4497fd7c5d8c7ea154a76aabc391db78197b3212f232d4e6",
        "1995c1abe7cebb66fc9d1d3b889eddf41f418bd54725d7f9cd38e34859662008",
        "e993311d150680de8cabcb2d2e294612fbe030475138a47aedf36a55ac4ad790"
      ]);
    }
  });

  // src/ui/plugin-icons.js
  var icon, CARDS_ICON, SHANHETU_ICON, DAILY_REWARDS_ICON, EFFECTS_ICON, SKINS_ICON, THEMES_ICON, TOOLBOX_ICON;
  var init_plugin_icons = __esm({
    "src/ui/plugin-icons.js"() {
      icon = (...paths) => Object.freeze({ paths: Object.freeze(paths) });
      CARDS_ICON = /* @__PURE__ */ icon(
        "M9 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z",
        "M4 5 2 6l2 14M14 7l3 5-3 5-3-5Z"
      );
      SHANHETU_ICON = /* @__PURE__ */ icon(
        "M3 5 9 3l6 2 6-2v16l-6 2-6-2-6 2Z",
        "M6 12 10 7l4 5 3-3 2 3",
        "M6 16c3-3 7 3 12-1"
      );
      DAILY_REWARDS_ICON = /* @__PURE__ */ icon(
        "M3 8h18v4H3ZM5 12v9h14v-9M12 8v13",
        "M12 8H8a3 3 0 1 1 3-3ZM12 8h4a3 3 0 1 0-3-3Z"
      );
      EFFECTS_ICON = /* @__PURE__ */ icon(
        "M9 5 11 2l2.5 7.5L21 12l-4 1.5M14.5 16 12 22l-2.5-7.5L2 12l5-2",
        "M3 3 21 21M19 3v4M17 5h4"
      );
      SKINS_ICON = /* @__PURE__ */ icon(
        "M8 3 12 5l4-2 6 5-4 4-2-2v11H8V10l-2 2-4-4Z",
        "M8 3l8 9M16 3l-6 7M8 16h8"
      );
      THEMES_ICON = /* @__PURE__ */ icon(
        "M12 21 2 8a16 16 0 0 1 20 0Z",
        "M12 21 7 5.3M12 21V4.5M12 21 17 5.3",
        "M10 19a3 3 0 0 1 4 0"
      );
      TOOLBOX_ICON = /* @__PURE__ */ icon(
        "M3 7h18v13H3ZM8 7V4h8v3M3 12h6M15 12h6",
        "M12 9l3 3-3 3-3-3Z"
      );
    }
  });

  // src/ui/icons.js
  function isIconSpec(value) {
    if (typeof value === "string") return Object.prototype.hasOwnProperty.call(markup, value) || Object.prototype.hasOwnProperty.call(aliases, value);
    return value !== null && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length === 1 && Array.isArray(value.paths) && value.paths.length >= 1 && value.paths.length <= 8 && value.paths.every((path) => typeof path === "string" && path.length <= 1024 && /^[Mm][\s\d.,+\-eEMmLlHhVvCcSsQqTtAaZz]+$/.test(path) && /\d/.test(path));
  }
  var markup, aliases, ICON_NAMES;
  var init_icons = __esm({
    "src/ui/icons.js"() {
      init_plugin_icons();
      markup = Object.freeze({
        cards: CARDS_ICON,
        gift: DAILY_REWARDS_ICON,
        effects: EFFECTS_ICON,
        skins: SKINS_ICON,
        palette: THEMES_ICON,
        typography: '<path d="M3 19 9 5l6 14M5 14h8M16 9h6M19 9v10M16 19h6"/>',
        toolbox: TOOLBOX_ICON,
        map: SHANHETU_ICON,
        tools: '<rect x="3" y="7" width="18" height="14" rx="3"/><path d="M8 7V4h8v3M3 12h18M10 11v3h4v-3"/>',
        settings: '<path d="M12 3l2 3 4-1 1 4 3 3-3 3-1 4-4-1-2 3-2-3-4 1-1-4-3-3 3-3 1-4 4 1z"/><circle cx="12" cy="12" r="3"/>',
        info: '<circle cx="12" cy="12" r="9"/><path d="M12 10v7M12 6v1"/>',
        search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4.5 4.5"/>',
        package: '<path d="m12 3 9 5v9l-9 5-9-5V8zM3 8l9 5 9-5M12 13v9M7 5l10 5v4"/>',
        automation: '<path d="M13 2L4 14h7l-1 8 10-13h-7z"/>',
        refresh: '<path d="M20 8a8 8 0 1 0 0 8M20 3v5h-5"/>',
        reset: '<path d="M8 4 3 9l5 5M3 9h10a6 6 0 0 1 0 12"/>',
        close: '<path d="m6 6 12 12M6 18 18 6"/>',
        camera: '<path d="M8 6.5 9.5 4h5L16 6.5h3.5a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2v-10a2 2 0 0 1 2-2Z"/><circle cx="12" cy="13" r="3.5"/><path d="M18 10h.01"/>',
        expand: '<path d="M14 4h6v6m0-6-6.5 6.5M10 20H4v-6m0 6 6.5-6.5"/>',
        collapse: '<path d="M5 12h14"/>',
        chevron: '<path d="m6 9 6 6 6-6"/>',
        save: '<path d="M5 3h12l4 4v14H3V3zM7 3v6h10V3M7 21v-8h10v8"/>',
        download: '<path d="M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5"/>',
        arrowUp: '<path d="M12 20V4m-6 6 6-6 6 6"/>',
        arrowDown: '<path d="M12 4v16m-6-6 6 6 6-6"/>',
        pointer: '<path d="m5 3 14 9-7 1-3 7z"/>',
        clipboard: '<path d="M9 5H5v16h14V5h-4M9 3h6v4H9zM8 12h8M8 16h6"/>',
        share: '<circle cx="6" cy="12" r="3"/><circle cx="18" cy="5" r="3"/><circle cx="18" cy="19" r="3"/><path d="m9 10 6-4M9 14l6 4"/>',
        play: '<path d="m8 5 11 7-11 7z"/>',
        pause: '<path d="M8 5v14M16 5v14"/>',
        trash: '<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7"/>',
        update: '<path d="M12 16V3m-5 5 5-5 5 5M4 16v5h16v-5"/>',
        check: '<path d="m5 12 4 4L19 6"/>',
        alert: '<path d="m12 3 10 18H2zM12 9v5M12 17v1"/>'
      });
      aliases = Object.freeze({ game: "cards", manage: "settings", reload: "refresh", rollback: "reset" });
      ICON_NAMES = Object.freeze([...Object.keys(markup), ...Object.keys(aliases)]);
    }
  });

  // src/shared/plugin-release-notes.js
  var validReleaseNotes;
  var init_plugin_release_notes = __esm({
    "src/shared/plugin-release-notes.js"() {
      validReleaseNotes = (value) => value === void 0 || typeof value === "string" && value.trim().length > 0 && value.length <= 2e3 && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value);
    }
  });

  // src/core/plugin-contract.js
  function requirePriority(value) {
    if (!validPriority(value)) throw new Error("\u6392\u5E8F\u4F18\u5148\u7EA7\u5FC5\u987B\u662F 0\u201365535 \u7684\u6574\u6570\u3002");
  }
  function compareVersions(left, right) {
    const a = left.split(".").map(BigInt), b = right.split(".").map(BigInt);
    for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1;
    return 0;
  }
  function validatePluginPresentation(manifest, { requireContract = false, checkCompatibility = true } = {}) {
    var _a;
    const m = manifest;
    if (!m || typeof m !== "object" || Array.isArray(m)) throw new Error("\u63D2\u4EF6\u6E05\u5355\u65E0\u6548\u3002");
    if (requireContract && m.contractVersion !== 1) throw new Error("\u65B0\u63D2\u4EF6\u5FC5\u987B\u58F0\u660E contractVersion: 1 \u5E76\u9075\u5B88\u63D2\u4EF6\u5F00\u53D1\u89C4\u8303\u3002");
    if (m.contractVersion !== void 0 && m.contractVersion !== 1) throw new Error("\u4E0D\u652F\u6301\u6B64\u63D2\u4EF6\u5F00\u53D1\u7EA6\u5B9A\u7248\u672C\u3002");
    if (!Array.isArray(m.categories) || m.categories.some((c) => !PANEL_CATEGORIES.includes(c)) || new Set(m.categories).size !== m.categories.length) throw new Error("\u63D2\u4EF6\u5206\u7C7B\u65E0\u6548\u6216\u91CD\u590D\u3002");
    if (m.journalEvents !== void 0 && (!Array.isArray(m.journalEvents) || m.journalEvents.length > 128 || [...m.journalEvents].some((type) => typeof type !== "string" || !/^[a-z][a-z0-9_:-]{0,63}$/i.test(type)) || new Set(m.journalEvents).size !== m.journalEvents.length)) throw new Error("\u724C\u5C40\u4E8B\u4EF6\u8BA2\u9605\u5FC5\u987B\u662F\u4E0D\u91CD\u590D\u7684\u4E8B\u4EF6\u540D\u79F0\u6570\u7EC4\u3002");
    if (m.dependencies !== void 0 && (!Array.isArray(m.dependencies) || m.dependencies.length > 64 || m.dependencies.some((id) => typeof id !== "string" || !localId.test(id) || id === m.id) || new Set(m.dependencies).size !== m.dependencies.length)) throw new Error("\u524D\u7F6E\u63D2\u4EF6\u5FC5\u987B\u662F\u4E0D\u91CD\u590D\u7684\u63D2\u4EF6 ID \u6570\u7EC4\uFF0C\u4E14\u4E0D\u80FD\u4F9D\u8D56\u81EA\u8EAB\u3002");
    if (((_a = m.dependencies) == null ? void 0 : _a.length) && (!stableVersion.test(m.minCoreVersion || "") || compareVersions(m.minCoreVersion, "0.5.62") < 0)) throw new Error("\u524D\u7F6E\u63D2\u4EF6\u529F\u80FD\u8981\u6C42 minCoreVersion \u81F3\u5C11\u4E3A 0.5.62\u3002");
    const strict = m.contractVersion === 1;
    if (strict && !text(m.name, 48)) throw new Error("\u63D2\u4EF6\u540D\u79F0\u5FC5\u987B\u662F 1\u201348 \u5B57\u7684\u5355\u884C\u6587\u5B57\u3002");
    if ((strict || m.description !== void 0) && !text(m.description, 160)) throw new Error("\u63D2\u4EF6\u7B80\u4ECB\u5FC5\u987B\u662F 1\u2013160 \u5B57\u7684\u5355\u884C\u6587\u5B57\u3002");
    if (!validReleaseNotes(m.releaseNotes)) throw new Error("\u63D2\u4EF6\u66F4\u65B0\u5185\u5BB9\u987B\u4E3A 1\u20132000 \u5B57\u7684\u975E\u7A7A\u7EAF\u6587\u672C\uFF0C\u53EF\u5206\u884C\u3002");
    if ((strict || m.icon !== void 0) && !isIconSpec(m.icon)) throw new Error("\u63D2\u4EF6\u56FE\u6807\u5FC5\u987B\u662F\u516C\u5171\u56FE\u6807\u540D\u6216\u5408\u6CD5\u7684 24\xD724 \u5355\u8272\u8DEF\u5F84\u3002");
    if (strict || m.priority !== void 0) requirePriority(m.priority);
    if (strict || m.minCoreVersion !== void 0) {
      if (typeof m.minCoreVersion !== "string" || m.minCoreVersion.length > 48 || !stableVersion.test(m.minCoreVersion)) throw new Error("minCoreVersion \u5FC5\u987B\u662F x.y.z \u683C\u5F0F\u7684\u7A33\u5B9A\u6838\u5FC3\u7248\u672C\u3002");
      if (strict && compareVersions(m.minCoreVersion, "0.5.0") < 0) throw new Error("\u63D2\u4EF6\u5F00\u53D1\u7EA6\u5B9A v1 \u8981\u6C42 minCoreVersion \u81F3\u5C11\u4E3A 0.5.0\u3002");
      if (checkCompatibility && compareVersions(m.minCoreVersion, CORE_VERSION) > 0) throw new Error(`\u63D2\u4EF6\u9700\u8981\u6838\u5FC3 ${m.minCoreVersion} \u6216\u66F4\u65B0\u7248\u672C\uFF0C\u5F53\u524D\u4E3A ${CORE_VERSION}\u3002`);
    }
    return m;
  }
  var PANEL_CATEGORIES, localId, stableVersion, validPriority, text;
  var init_plugin_contract = __esm({
    "src/core/plugin-contract.js"() {
      init_version();
      init_icons();
      init_plugin_release_notes();
      PANEL_CATEGORIES = Object.freeze(["game", "automation", "tools", "manage", "info", "appearance"]);
      localId = /^[a-z][a-z0-9.-]{0,63}$/;
      stableVersion = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
      validPriority = (value) => Number.isInteger(value) && value >= 0 && value <= 65535;
      text = (value, max) => typeof value === "string" && value.trim().length > 0 && value.length <= max && !/[\r\n\u0000-\u001f]/.test(value);
    }
  });

  // src/core/packages.js
  var packages_exports = {};
  __export(packages_exports, {
    PACKAGE_FORMAT: () => PACKAGE_FORMAT,
    canonical: () => canonical,
    compilePackage: () => compilePackage,
    packageDigest: () => packageDigest,
    validateManifest: () => validateManifest,
    verifyPackage: () => verifyPackage
  });
  function canonical(value) {
    if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
    if (value && typeof value === "object") return "{" + Object.keys(value).sort().map((k) => JSON.stringify(k) + ":" + canonical(value[k])).join(",") + "}";
    return JSON.stringify(value);
  }
  async function packageDigest(manifest, code, cryptoImpl = globalThis.crypto) {
    const bytes = new TextEncoder().encode(canonical(manifest) + "\n" + code);
    return Array.from(new Uint8Array(await cryptoImpl.subtle.digest("SHA-256", bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
  }
  function validateManifest(m, options) {
    if (!m || !/^[a-z][a-z0-9.-]{0,63}$/.test(m.id) || typeof m.name !== "string" || !m.name.trim() || !/^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/.test(m.version)) throw new Error("\u63D2\u4EF6\u540D\u79F0\u3001ID \u6216\u7248\u672C\u65E0\u6548\u3002");
    if (m.apiVersion !== 1) throw new Error("\u63D2\u4EF6\u9700\u8981\u4E0D\u517C\u5BB9\u7684\u6838\u5FC3 API\u3002");
    validatePluginPresentation(m, options);
  }
  async function verifyPackage(pkg, options) {
    if ((pkg == null ? void 0 : pkg.format) !== PACKAGE_FORMAT || typeof pkg.code !== "string" || pkg.code.length > 10 * 1024 * 1024) throw new Error("\u63D2\u4EF6\u5305\u683C\u5F0F\u4E0D\u6B63\u786E\u6216\u8D85\u8FC7 10 MB\u3002");
    validateManifest(pkg.manifest, options);
    if (await packageDigest(pkg.manifest, pkg.code) !== String(pkg.sha256).toLowerCase()) throw new Error("\u63D2\u4EF6\u5305\u6821\u9A8C\u5931\u8D25\uFF0C\u6587\u4EF6\u53EF\u80FD\u635F\u574F\u3002");
    return pkg;
  }
  function compilePackage(pkg) {
    let module;
    try {
      module = new Function('"use strict";\n' + pkg.code)();
    } catch (e) {
      throw new Error("\u63D2\u4EF6\u4EE3\u7801\u52A0\u8F7D\u5931\u8D25\uFF08\u53EF\u80FD\u53D7\u9875\u9762 CSP \u9650\u5236\uFF09\uFF1A" + e.message);
    }
    if (!module || canonical(module.manifest) !== canonical(pkg.manifest) || typeof module.activate !== "function") throw new Error("\u63D2\u4EF6\u4EE3\u7801\u4E0E\u6E05\u5355\u4E0D\u5339\u914D\u3002");
    return module;
  }
  var PACKAGE_FORMAT;
  var init_packages = __esm({
    "src/core/packages.js"() {
      init_plugin_contract();
      PACKAGE_FORMAT = "sgs-toolbox-plugin-v1";
    }
  });

  // microclient/plugin-store.cjs
  var require_plugin_store = __commonJS({
    "microclient/plugin-store.cjs"(exports, module) {
      var fs = __require("fs").promises;
      var path = __require("path");
      var { createHash, randomBytes } = __require("crypto");
      var { PACKAGE_FORMAT: PACKAGE_FORMAT2, canonical: canonical2, validateManifest: validateManifest2 } = (init_packages(), __toCommonJS(packages_exports));
      var validId = (id) => typeof id === "string" && /^[a-z][a-z0-9.-]{0,63}$/.test(id);
      var validHash = (hash) => typeof hash === "string" && /^[a-f0-9]{64}$/i.test(hash);
      var fileLimit = 128 * 1024 * 1024;
      function checkedPackage(pkg, id) {
        var _a;
        if (pkg == null) return null;
        if (pkg.format !== PACKAGE_FORMAT2 || ((_a = pkg.manifest) == null ? void 0 : _a.id) !== id || typeof pkg.code !== "string" || pkg.code.length > 10 * 1024 * 1024 || !validHash(pkg.sha256)) throw new Error("\u63D2\u4EF6\u5305\u683C\u5F0F\u65E0\u6548");
        validateManifest2(pkg.manifest, { checkCompatibility: false });
        const hash = createHash("sha256").update(canonical2(pkg.manifest) + "\n" + pkg.code).digest("hex");
        if (hash !== pkg.sha256.toLowerCase()) throw new Error("\u63D2\u4EF6\u5305\u6458\u8981\u6821\u9A8C\u5931\u8D25");
        return { format: PACKAGE_FORMAT2, manifest: pkg.manifest, code: pkg.code, sha256: pkg.sha256 };
      }
      function checkedRecord(value) {
        var _a;
        if (!value || !validId(value.id) || typeof value.enabled !== "boolean" || value.uninstalled !== void 0 && typeof value.uninstalled !== "boolean" || value.mergedInto !== void 0 && !validId(value.mergedInto) || value.appliedBuiltinMigrations !== void 0 && (!Array.isArray(value.appliedBuiltinMigrations) || !value.appliedBuiltinMigrations.every(validHash))) {
          throw new Error("\u63D2\u4EF6\u5B89\u88C5\u8BB0\u5F55\u65E0\u6548");
        }
        const { id } = value;
        return {
          id,
          enabled: value.enabled,
          uninstalled: value.uninstalled === true,
          active: checkedPackage(value.active, id),
          previous: ((_a = value.previous) == null ? void 0 : _a.builtin) === true ? { builtin: true } : checkedPackage(value.previous, id),
          ...value.mergedInto && { mergedInto: value.mergedInto },
          appliedBuiltinMigrations: value.appliedBuiltinMigrations || []
        };
      }
      function createPluginStore(getDirectory) {
        const filename = () => path.join(getDirectory(), "sgs-toolbox-plugins.json");
        let records, tail = Promise.resolve();
        async function read() {
          if (records) return records;
          const file = filename();
          const info = await fs.stat(file).catch((error) => {
            if (error.code !== "ENOENT") throw error;
            return null;
          });
          if (!info) return records = /* @__PURE__ */ new Map();
          if (info.size > fileLimit) throw new Error("\u5171\u4EAB\u63D2\u4EF6\u5E93\u6587\u4EF6\u8FC7\u5927");
          const value = JSON.parse(await fs.readFile(file, "utf8"));
          if ((value == null ? void 0 : value.version) !== 1 || !Array.isArray(value.entries)) throw new Error("\u5171\u4EAB\u63D2\u4EF6\u5E93\u683C\u5F0F\u65E0\u6548");
          const next = /* @__PURE__ */ new Map();
          for (const entry of value.entries) {
            if (!["primary", "other", "write"].includes(entry == null ? void 0 : entry.source) || !Number.isSafeInteger(entry.revision) || entry.revision < 1) {
              throw new Error("\u5171\u4EAB\u63D2\u4EF6\u5E93\u8BB0\u5F55\u65E0\u6548");
            }
            const record = checkedRecord(entry.record);
            if (next.has(record.id)) throw new Error("\u5171\u4EAB\u63D2\u4EF6\u5E93\u5B58\u5728\u91CD\u590D\u8BB0\u5F55");
            next.set(record.id, { revision: entry.revision, source: entry.source, record });
          }
          return records = next;
        }
        async function save(next) {
          const file = filename();
          const data = JSON.stringify({ version: 1, entries: [...next.values()] });
          if (Buffer.byteLength(data) > fileLimit) throw new Error("\u5171\u4EAB\u63D2\u4EF6\u5E93\u8D85\u8FC7\u5BB9\u91CF\u4E0A\u9650");
          const temp = file + "." + randomBytes(8).toString("hex") + ".tmp";
          await fs.mkdir(path.dirname(file), { recursive: true });
          try {
            await fs.writeFile(temp, data, { flag: "wx", mode: 384 });
            await fs.rename(temp, file);
            records = next;
          } finally {
            await fs.unlink(temp).catch(() => {
            });
          }
        }
        const snapshot = (entries) => [...entries.values()].map(({ record, revision }) => ({ record, revision }));
        function request(message, primary) {
          const work = tail.then(async () => {
            const current = await read();
            if ((message == null ? void 0 : message.action) === "list") return { entries: snapshot(current) };
            if (!["import", "put"].includes(message == null ? void 0 : message.action) || !Array.isArray(message.entries) || message.entries.length > 256) throw new Error("\u5171\u4EAB\u63D2\u4EF6\u5E93\u64CD\u4F5C\u65E0\u6548");
            const next = new Map(current);
            const changed = [];
            let skipped = 0;
            for (const item of message.entries) {
              let record;
              try {
                record = checkedRecord(item == null ? void 0 : item.record);
              } catch (error) {
                if (message.action === "put") throw error;
                skipped++;
                continue;
              }
              const { id } = record;
              const existing = next.get(id);
              const revision = (existing == null ? void 0 : existing.revision) || 0;
              if (message.action === "import") {
                if (existing && !(primary && existing.source === "other")) continue;
                if (!primary && record.uninstalled && !record.mergedInto) continue;
              } else if (item.revision !== revision) {
                throw new Error("\u53E6\u4E00\u4E2A\u6807\u7B7E\u5DF2\u4FEE\u6539\u6B64\u63D2\u4EF6\uFF0C\u8BF7\u91CD\u8BD5");
              }
              const initial = message.action === "import" || message.seed === true && !existing;
              next.set(id, { record, revision: revision + 1, source: initial ? primary ? "primary" : "other" : "write" });
              changed.push(id);
            }
            if (changed.length) await save(next);
            const entries = message.action === "import" ? snapshot(next) : changed.map((id) => {
              const { record, revision } = next.get(id);
              return { record, revision };
            });
            return { entries, changed, skipped };
          });
          tail = work.catch(() => {
          });
          return work;
        }
        return { request };
      }
      module.exports = { createPluginStore };
    }
  });
  return require_plugin_store();
})();

"use strict";
var MicroclientTopbar = (() => {
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __commonJS = (cb, mod) => function __require() {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  };

  // microclient/topbar-shell.cjs
  var require_topbar_shell = __commonJS({
    "microclient/topbar-shell.cjs"(exports, module) {
      function mountTopbar() {
        const request = window.__SGS_TOOLBOX_CHANNEL__;
        if (typeof request !== "function" || document.getElementById("sgs-toolbox-core-bar")) return;
        const style = document.createElement("style");
        style.textContent = `
    #sgs-toolbox-core-bar {
      position:fixed; bottom:13px; right:12px; height:24px; z-index:100010; -webkit-app-region:no-drag;
      display:flex; align-items:center; gap:6px;
      color:#e9dabc; font:12px/1.5 "Microsoft YaHei","PingFang SC",sans-serif;
    }
    #sgs-window-core #sgs-toolbox-core-bar { position:relative; bottom:auto; right:auto }
    #sgs-toolbox-core-bar *, #sgs-toolbox-core-bar { box-sizing:border-box }
    #sgs-toolbox-core-bar [hidden] { display:none !important }
    #sgs-toolbox-core-bar button {
      display:inline-flex; align-items:center; justify-content:center; gap:5px; min-height:26px;
      border:1px solid #554831; border-radius:6px; padding:0 9px; color:#decda7; font:inherit;
      background:#2a241a; cursor:pointer; -webkit-app-region:no-drag;
    }
    #sgs-toolbox-core-bar button:hover:not(:disabled) { border-color:#bf9d56; color:#fff1c9 }
    #sgs-toolbox-core-bar button:focus-visible { outline:2px solid #e1bb6e; outline-offset:2px }
    #sgs-toolbox-core-bar button:disabled { opacity:.52; cursor:default }
    #sgs-toolbox-core-bar #sgs-toolbox-core-trigger,
    #sgs-toolbox-core-bar #sgs-toolbox-core-restart {
      height:24px; min-height:24px; border-radius:12px; padding:0 9px; gap:5px;
      background:linear-gradient(#352b1e,#1a1712); box-shadow:inset 0 1px #fff1,0 1px 5px #0008;
      white-space:nowrap; user-select:none; vertical-align:top;
    }
    #sgs-toolbox-core-bar #sgs-toolbox-core-restart, #sgs-toolbox-core-toast button[data-main] {
      background:linear-gradient(#665027,#493719); color:#ffe5a8; border-color:#8d6e38;
    }
    #sgs-toolbox-core-trigger svg, #sgs-toolbox-core-restart svg, .sgs-core-refresh svg { flex:none; display:block }
    #sgs-toolbox-core-trigger .sgs-core-dot { width:5px; height:5px; border-radius:50%; flex:none; display:none }
    #sgs-toolbox-core-trigger[data-state=available] { border-color:#9e7b3e }
    #sgs-toolbox-core-trigger[data-state=available] .sgs-core-dot,
    #sgs-toolbox-core-trigger[data-state=pending] .sgs-core-dot { display:block; background:#e5b85d }
    #sgs-toolbox-core-trigger[data-state=error] .sgs-core-dot { display:block; background:#f18271 }
    html[data-sgs-footer-collapse~=labels] #sgs-window-core #sgs-toolbox-core-trigger,
    html[data-sgs-footer-collapse~=labels] #sgs-window-core #sgs-toolbox-core-restart {
      width:26px; padding:0; position:relative;
    }
    html[data-sgs-footer-collapse~=labels] #sgs-window-core .sgs-core-label,
    html[data-sgs-footer-collapse~=labels] #sgs-window-core .sgs-core-restart-label { display:none }
    html[data-sgs-footer-collapse~=labels] #sgs-window-core .sgs-core-dot {
      position:absolute; top:3px; right:3px; width:4px; height:4px;
    }
    #sgs-toolbox-core-bar .sgs-core-shade { position:fixed; top:30px; right:0; bottom:50px; left:0; z-index:-1 }
    html[data-sgs-game-fullscreen] #sgs-toolbox-core-bar { display:none }
    #sgs-toolbox-core-panel {
      position:fixed; bottom:50px; right:12px; width:min(312px,calc(100vw - 24px)); max-height:calc(100vh - 82px);
      overflow:auto; padding:11px; border:1px solid #63502e; border-radius:10px;
      background:linear-gradient(#272117,#17140f); box-shadow:0 10px 28px #000b;
      overflow-wrap:anywhere; overscroll-behavior:contain;
    }
    #sgs-toolbox-core-panel::-webkit-scrollbar { width:6px }
    #sgs-toolbox-core-panel::-webkit-scrollbar-track { background:transparent }
    #sgs-toolbox-core-panel::-webkit-scrollbar-thumb { background:#6a583a; border-radius:4px }
    #sgs-toolbox-core-panel::-webkit-scrollbar-thumb:hover { background:#85704a }
    #sgs-toolbox-core-panel header, #sgs-toolbox-core-panel .sgs-core-actions {
      display:flex; align-items:center; flex-wrap:wrap; gap:6px;
    }
    #sgs-toolbox-core-panel header strong { font-size:14px }
    #sgs-toolbox-core-panel .sgs-core-refresh { width:28px; padding:0; margin-left:auto }
    #sgs-toolbox-core-panel .sgs-core-edition {
      padding:0 5px; border:1px solid #6a5630; border-radius:4px; color:#dfbe77; font-size:10px;
    }
    #sgs-toolbox-core-panel .sgs-core-card {
      margin-top:9px; padding:8px; border-radius:7px; background:#15120d8c; border:1px solid #3f3423;
    }
    #sgs-toolbox-core-panel h3 { margin:0 0 4px; color:#f1dfb4; font:600 12px/1.5 "Microsoft YaHei",sans-serif }
    #sgs-toolbox-core-panel .sgs-core-origin { margin-left:6px; color:#b7a88b; font-size:11px }
    #sgs-toolbox-core-panel .sgs-core-status, #sgs-toolbox-core-panel .sgs-core-staged {
      margin-top:4px; color:#c8b99e; white-space:pre-wrap;
    }
    #sgs-toolbox-core-panel .sgs-core-staged, #sgs-toolbox-core-panel [data-newer=true] { color:#e6bd71 }
    #sgs-toolbox-core-panel [role=alert] { color:#ff9b8a; white-space:pre-wrap }
    #sgs-toolbox-core-panel .sgs-core-recovery { margin-top:8px; padding:6px 8px; border-left:2px solid #a67e3d; color:#e3c990; background:#35291b }
    #sgs-toolbox-core-panel .sgs-core-actions { margin-top:7px }
    #sgs-toolbox-core-panel button[data-main] { background:linear-gradient(#665027,#493719); color:#ffe5a8; border-color:#8d6e38 }
    #sgs-toolbox-core-panel button[data-rollback] { background:transparent; color:#c8b799 }
    #sgs-toolbox-core-panel .sgs-core-preference {
      display:flex; align-items:center; justify-content:space-between; gap:8px; min-height:31px;
      padding:5px 2px 0; color:#dacaab; cursor:pointer; user-select:none; -webkit-app-region:no-drag;
    }
    #sgs-toolbox-core-panel .sgs-core-preference small { display:block; margin-top:2px; color:#b9a988; font-size:11px }
    #sgs-toolbox-core-panel .sgs-core-switch { position:relative; flex:none; width:34px; height:20px }
    #sgs-toolbox-core-panel .sgs-core-switch input {
      position:absolute; top:0; left:0; width:100%; height:100%; margin:0; opacity:0; cursor:inherit;
    }
    #sgs-toolbox-core-panel .sgs-core-track {
      display:block; width:100%; height:100%; border:1px solid #564b36; border-radius:999px; background:#1c1813;
    }
    #sgs-toolbox-core-panel .sgs-core-track::after {
      content:""; display:block; width:12px; height:12px; margin:3px; border-radius:50%;
      background:#95846a; box-shadow:0 1px 3px #0008;
    }
    #sgs-toolbox-core-panel input:checked + .sgs-core-track { background:#4a371d; border-color:#a38448 }
    #sgs-toolbox-core-panel input:checked + .sgs-core-track::after { background:#e8bf70; transform:translateX(14px) }
    #sgs-toolbox-core-panel input:focus-visible + .sgs-core-track { outline:2px solid #e1bb6e; outline-offset:2px }
    #sgs-toolbox-core-panel input:disabled + .sgs-core-track { opacity:.52 }
    #sgs-toolbox-core-toast {
      position:fixed; bottom:50px; right:12px; width:min(312px,calc(100vw - 24px)); max-height:calc(100vh - 68px);
      display:grid; grid-template-columns:minmax(0,1fr) auto; align-items:start; gap:5px 8px; overflow:auto;
      padding:8px 9px; border:1px solid #69532f; border-radius:9px;
      background:linear-gradient(#302719,#211b13); box-shadow:0 8px 22px #000a; overflow-wrap:anywhere;
      -webkit-app-region:no-drag;
    }
    #sgs-toolbox-core-toast .sgs-core-toast-message { padding:3px 0; color:#ead7a9 }
    #sgs-toolbox-core-toast button[data-main] { justify-self:start }
    #sgs-toolbox-core-toast .sgs-core-toast-close {
      min-height:22px; width:22px; padding:0; border-color:transparent; background:transparent; color:#b7a88b; font-size:16px;
    }
    #sgs-toolbox-core-panel footer { border-top:1px solid #423625; margin-top:9px; padding-top:2px }
    #sgs-toolbox-core-panel .sgs-core-restart-note { margin-top:6px; color:#d0bc93; font-size:11px }
    @media (max-width:560px) {
      body > #sgs-toolbox-core-bar .sgs-core-version { display:none }
      #sgs-toolbox-core-panel, #sgs-toolbox-core-toast { right:8px; width:min(312px,calc(100vw - 16px)) }
    }
    @media (max-width:480px) {
      body > #sgs-toolbox-core-bar #sgs-toolbox-core-restart { padding:0 7px }
    }
    @media (max-width:360px) {
      body > #sgs-toolbox-core-bar #sgs-toolbox-core-restart { display:none }
      body > #sgs-toolbox-core-bar #sgs-toolbox-core-trigger { width:26px; padding:0; position:relative }
      body > #sgs-toolbox-core-bar .sgs-core-label { display:none }
      body > #sgs-toolbox-core-bar .sgs-core-dot { position:absolute; top:3px; right:3px; width:4px; height:4px }
    }
    @media (prefers-reduced-motion:no-preference) {
      #sgs-toolbox-core-bar button { transition:border-color .15s,color .15s }
      #sgs-toolbox-core-panel .sgs-core-track::after { transition:transform .15s,background .15s }
    }
  `;
        document.head.appendChild(style);
        const bar = document.createElement("div");
        bar.id = "sgs-toolbox-core-bar";
        bar.innerHTML = `
    <button type="button" id="sgs-toolbox-core-restart" data-action="relaunch" aria-label="\u91CD\u542F\u5FAE\u7AEF\u4EE5\u5E94\u7528\u66F4\u65B0" title="\u66F4\u65B0\u5DF2\u5C31\u7EEA\uFF0C\u70B9\u51FB\u91CD\u542F\u5FAE\u7AEF\u751F\u6548\uFF08\u724C\u5C40\u4E2D\u5EFA\u8BAE\u5BF9\u5C40\u7ED3\u675F\u540E\u518D\u91CD\u542F\uFF09" hidden>
      <svg aria-hidden="true" width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M13.1 6a5.5 5.5 0 1 0 .1 4M13.1 2.8V6h-3.2"/></svg>
      <span class="sgs-core-restart-label">\u91CD\u542F\u751F\u6548</span>
    </button>
    <button type="button" id="sgs-toolbox-core-trigger" aria-expanded="false" aria-controls="sgs-toolbox-core-panel" aria-label="\u5DE5\u5177\u7BB1\u6838\u5FC3" title="\u5DE5\u5177\u7BB1\u6838\u5FC3">
      <svg aria-hidden="true" width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-linejoin="round"><path d="M8 1.5 14 5v6L8 14.5 2 11V5z"/><path d="m2 5 6 3.5L14 5M8 8.5v6"/></svg>
      <span class="sgs-core-label">\u6838\u5FC3<span class="sgs-core-version"></span></span><span class="sgs-core-dot" aria-hidden="true"></span>
    </button>
    <div class="sgs-core-shade" hidden></div>
    <section id="sgs-toolbox-core-panel" aria-labelledby="sgs-toolbox-core-heading" hidden>
      <header>
        <strong id="sgs-toolbox-core-heading">\u5DE5\u5177\u7BB1\u6838\u5FC3</strong><span class="sgs-core-edition" hidden></span>
        <button type="button" class="sgs-core-refresh" data-action="check" title="\u68C0\u67E5\u66F4\u65B0" aria-label="\u68C0\u67E5\u66F4\u65B0">
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M13.1 6a5.5 5.5 0 1 0 .1 4M13.1 2.8V6h-3.2"/></svg>
        </button>
      </header>
      <div class="sgs-core-recovery" role="status" hidden></div>
      <div class="sgs-core-card" data-section="script">
        <h3>\u6838\u5FC3\u811A\u672C</h3><div><span data-version></span><span class="sgs-core-origin"></span></div>
        <div class="sgs-core-staged" hidden></div><div class="sgs-core-status" role="status"></div>
        <div class="sgs-core-actions" hidden>
          <button type="button" data-action="update-script" data-main hidden>\u66F4\u65B0\u811A\u672C</button>
          <button type="button" data-action="rollback-script" data-rollback hidden>\u56DE\u9000\u811A\u672C</button>
        </div>
      </div>
      <div class="sgs-core-card" data-section="runtime">
        <h3>\u5FAE\u7AEF\u5E95\u5C42\u67B6\u6784</h3><div><span data-version></span><span class="sgs-core-origin"></span></div>
        <div class="sgs-core-staged" hidden></div><div class="sgs-core-status" role="status"></div>
        <div class="sgs-core-actions" hidden>
          <button type="button" data-action="update-runtime" data-main hidden>\u66F4\u65B0\u5E95\u5C42</button>
          <button type="button" data-action="rollback-runtime" data-rollback hidden>\u56DE\u9000\u5E95\u5C42</button>
        </div>
      </div>
      <label class="sgs-core-preference" title="\u542F\u52A8\u540E\u81EA\u52A8\u4E0B\u8F7D\u66F4\u65B0\uFF0C\u91CD\u542F\u751F\u6548\uFF0C\u4E0D\u6253\u65AD\u724C\u5C40">
        <span>\u542F\u52A8\u65F6\u81EA\u52A8\u66F4\u65B0</span>
        <span class="sgs-core-switch">
          <input id="sgs-toolbox-core-auto-update" type="checkbox" role="switch" disabled>
          <span class="sgs-core-track" aria-hidden="true"></span>
        </span>
      </label>
      <label class="sgs-core-preference" id="sgs-toolbox-core-content-setting" hidden>
        <span>\u7F13\u5B58\u7D20\u6750<small id="sgs-toolbox-core-content-description">\u540E\u53F0\u4E0B\u8F7D\u5361\u9762\u3001\u5361\u80CC\u548C\u914D\u97F3</small></span>
        <span class="sgs-core-switch">
          <input id="sgs-toolbox-core-content-cache" type="checkbox" role="switch" aria-label="\u7F13\u5B58\u7D20\u6750"
            aria-describedby="sgs-toolbox-core-content-description" disabled>
          <span class="sgs-core-track" aria-hidden="true"></span>
        </span>
      </label>
      <footer>
        <div class="sgs-core-error" role="alert" hidden></div>
        <div class="sgs-core-actions">
          <button type="button" data-action="check">\u68C0\u67E5\u66F4\u65B0</button>
          <button type="button" data-action="update-all" data-main hidden>\u5168\u90E8\u66F4\u65B0</button>
          <button type="button" data-action="relaunch" data-main title="\u724C\u5C40\u4E2D\u5EFA\u8BAE\u5BF9\u5C40\u7ED3\u675F\u540E\u518D\u91CD\u542F" hidden>\u91CD\u542F\u5FAE\u7AEF\u751F\u6548</button>
        </div>
        <div class="sgs-core-restart-note" hidden>\u5DF2\u4FDD\u5B58\u53D8\u66F4\uFF0C\u724C\u5C40\u4E2D\u5EFA\u8BAE\u5BF9\u5C40\u7ED3\u675F\u540E\u518D\u91CD\u542F\u3002</div>
      </footer>
    </section>
    <div id="sgs-toolbox-core-toast" role="status" hidden>
      <span class="sgs-core-toast-message"></span>
      <button type="button" class="sgs-core-toast-close" aria-label="\u7A0D\u540E\u91CD\u542F\uFF0C\u5173\u95ED\u63D0\u793A">\xD7</button>
      <button type="button" data-action="relaunch" data-main title="\u724C\u5C40\u4E2D\u5EFA\u8BAE\u5BF9\u5C40\u7ED3\u675F\u540E\u518D\u91CD\u542F">\u7ACB\u5373\u91CD\u542F</button>
    </div>
  `;
        (document.getElementById("sgs-window-core") || document.body).appendChild(bar);
        const [restart, trigger, shade, panel, toast] = bar.children;
        const find = (selector) => bar.querySelector(selector);
        const buttons = Array.from(bar.querySelectorAll("button[data-action]"));
        const show = (node, value) => {
          node.hidden = !value;
        };
        const action = (name) => panel.querySelector('[data-action="' + name + '"]');
        const autoUpdate = find("#sgs-toolbox-core-auto-update");
        const contentCache = find("#sgs-toolbox-core-content-cache");
        const toastMessage = toast.querySelector(".sgs-core-toast-message");
        const announcementsKey = "sgs-toolbox-core-announcements";
        let announced = [];
        try {
          const stored = JSON.parse(sessionStorage.getItem(announcementsKey));
          if (Array.isArray(stored)) announced = stored.slice(-16);
        } catch (_) {
        }
        let state = null, requesting = false, savingPreference = false, uiError = "";
        let toastUpdate = null, lastAnnouncement = -1;
        let toastTimer = null, toastRemaining = 0, toastStarted = 0;
        function pauseToastTimer() {
          if (toastTimer === null) return;
          clearTimeout(toastTimer);
          toastTimer = null;
          toastRemaining = Math.max(0, toastRemaining - (Date.now() - toastStarted));
        }
        function syncToastTimer() {
          if (toast.hidden || toast.matches(":hover") || toast.contains(document.activeElement)) {
            pauseToastTimer();
          } else if (toastTimer === null) {
            toastStarted = Date.now();
            toastTimer = setTimeout(hideToast, toastRemaining);
          }
        }
        function hideToast() {
          pauseToastTimer();
          toastUpdate = null;
          const restoreFocus = toast.contains(document.activeElement);
          toast.hidden = true;
          if (restoreFocus) trigger.focus();
        }
        function pendingVersions(update) {
          return [
            update.scriptVersion === state.script.pending ? update.scriptVersion : null,
            update.runtimeVersion === state.runtime.pending ? update.runtimeVersion : null
          ];
        }
        function renderToast() {
          const update = state == null ? void 0 : state.lastUpdate;
          if (update && update.revision > lastAnnouncement) {
            lastAnnouncement = update.revision;
            const versions = pendingVersions(update);
            const key = JSON.stringify([update.scriptVersion, update.runtimeVersion]);
            if (versions.some(Boolean) && !announced.includes(key)) {
              announced = [...announced.slice(-15), key];
              try {
                sessionStorage.setItem(announcementsKey, JSON.stringify(announced));
              } catch (_) {
              }
              if (panel.hidden) {
                pauseToastTimer();
                toastUpdate = update;
                toastRemaining = 12e3;
                toast.hidden = false;
                syncToastTimer();
              }
            }
          }
          if (!toastUpdate) return;
          const [script, runtime] = pendingVersions(toastUpdate);
          if (!panel.hidden || !script && !runtime) {
            hideToast();
            return;
          }
          const verb = toastUpdate.auto ? "\u5DF2\u81EA\u52A8\u66F4\u65B0" : "\u5DF2\u66F4\u65B0";
          const target = script && runtime ? "\u6838\u5FC3\u4E0E\u5E95\u5C42" : script ? "\u6838\u5FC3\u81F3 v" + script : "\u5E95\u5C42\u81F3 v" + runtime;
          const message = verb + target + "\uFF0C\u91CD\u542F\u5FAE\u7AEF\u751F\u6548";
          if (toastMessage.textContent !== message) toastMessage.textContent = message;
        }
        function close(restoreFocus) {
          if (panel.hidden) return;
          panel.hidden = shade.hidden = true;
          trigger.setAttribute("aria-expanded", "false");
          if (restoreFocus) trigger.focus();
        }
        function renderCard(name, item) {
          var _a, _b;
          const card = find('[data-section="' + name + '"]');
          const status = card.querySelector(".sgs-core-status");
          const staged = card.querySelector(".sgs-core-staged");
          const isRuntime = name === "runtime";
          card.querySelector("[data-version]").textContent = item.version ? "\u5F53\u524D v" + item.version : "\u7248\u672C\u672A\u77E5";
          card.querySelector(".sgs-core-origin").textContent = item.source === "bundled" ? "\u5185\u7F6E" : isRuntime ? "\u5DF2\u81EA\u66F4\u65B0" : "\u5DF2\u70ED\u66F4\u65B0";
          staged.textContent = item.pending ? "\u5DF2\u4FDD\u5B58 v" + item.pending + (isRuntime ? "\uFF08\u91CD\u542F\u5FAE\u7AEF\u751F\u6548\uFF09" : "\uFF08\u4E0B\u6B21\u6253\u5F00\u6E38\u620F\u6216\u91CD\u542F\u751F\u6548\uFF09") : "";
          show(staged, item.pending);
          let detail = "\u5C1A\u672A\u68C0\u67E5\u66F4\u65B0";
          if (item.error) detail = item.error;
          else if ((_a = item.check) == null ? void 0 : _a.unsupportedBootstrap) detail = "\u9700\u8981\u91CD\u65B0\u8FD0\u884C\u65B0\u7248\u5FAE\u7AEF\u5B89\u88C5\u5305\u5347\u7EA7\u5F15\u5BFC\u5C42\u3002";
          else if ((_b = item.check) == null ? void 0 : _b.unavailable) detail = "\u6682\u672A\u53D1\u5E03\u8FDC\u7AEF\u5E95\u5C42\u66F4\u65B0\u3002";
          else if (item.newer) detail = "\u53D1\u73B0\u65B0\u7248 v" + item.check.version;
          else if (item.check) detail = item.pending ? "\u5DF2\u4FDD\u5B58\u6700\u65B0\u7248\u672C\u3002" : "\u5DF2\u662F\u5F53\u524D\u7248\u672C\u3002";
          status.textContent = detail;
          status.setAttribute("role", item.error ? "alert" : "status");
          status.dataset.newer = String(item.newer && !item.error);
          show(action("update-" + name), item.newer && !item.pending);
          show(action("rollback-" + name), item.rollback);
          show(card.querySelector(".sgs-core-actions"), item.newer && !item.pending || item.rollback);
        }
        function render() {
          const pending = !!((state == null ? void 0 : state.script.pending) || (state == null ? void 0 : state.runtime.pending));
          const available = !!((state == null ? void 0 : state.script.newer) || (state == null ? void 0 : state.runtime.newer));
          const error = uiError || !(state == null ? void 0 : state.script.errorAuto) && (state == null ? void 0 : state.script.error) || !(state == null ? void 0 : state.runtime.errorAuto) && (state == null ? void 0 : state.runtime.error);
          const busyText = { check: "\u68C0\u67E5\u4E2D\u2026", install: "\u66F4\u65B0\u4E2D\u2026", rollback: "\u56DE\u9000\u4E2D\u2026" }[state == null ? void 0 : state.busy];
          const indicator = busyText || (pending ? "\u5F85\u91CD\u542F" : available ? "\u6709\u66F4\u65B0" : error ? "\u66F4\u65B0\u5F02\u5E38" : "");
          const version = state == null ? void 0 : state.script.version;
          trigger.dataset.state = error ? "error" : pending ? "pending" : available ? "available" : "";
          const versionLabel = find(".sgs-core-version");
          const label = indicator ? " \xB7 " + indicator : version ? " v" + version : "";
          if (versionLabel.textContent !== label) versionLabel.textContent = label;
          trigger.title = "\u5DE5\u5177\u7BB1\u6838\u5FC3" + (indicator ? " \xB7 " + indicator : version ? " v" + version : "");
          trigger.setAttribute("aria-label", trigger.title);
          const notice = find(".sgs-core-error");
          notice.textContent = uiError;
          show(notice, uiError);
          for (const button of buttons) button.disabled = requesting || !!(state == null ? void 0 : state.busy) || !state && button.dataset.action !== "check";
          autoUpdate.disabled = !state || savingPreference;
          contentCache.disabled = !state || savingPreference;
          show(find("#sgs-toolbox-core-content-setting"), typeof (state == null ? void 0 : state.contentCache) === "boolean");
          if (!savingPreference) {
            autoUpdate.checked = (state == null ? void 0 : state.autoUpdate) ?? true;
            contentCache.checked = (state == null ? void 0 : state.contentCache) ?? true;
          }
          show(restart, pending);
          panel.querySelector('footer [data-action="check"]').textContent = busyText || "\u68C0\u67E5\u66F4\u65B0";
          if (!state) return;
          renderCard("script", state.script);
          renderCard("runtime", state.runtime);
          const edition = find(".sgs-core-edition");
          edition.textContent = state.script.edition.toUpperCase();
          show(edition, state.script.edition);
          const recovery = find(".sgs-core-recovery");
          const recovered = state.runtime.recoveredFrom;
          recovery.textContent = recovered ? "\u5E95\u5C42 v" + recovered.version + " \u542F\u52A8\u5F02\u5E38\uFF0C\u5DF2\u81EA\u52A8\u56DE\u9000\u3002" + recovered.reason : "";
          show(recovery, recovered);
          show(action("update-all"), state.script.newer && !state.script.pending && state.runtime.newer && !state.runtime.pending);
          show(action("relaunch"), pending);
          show(find(".sgs-core-restart-note"), pending);
          renderToast();
        }
        function accept(value) {
          if (value && (!state || value.revision >= state.revision)) state = value;
          render();
        }
        async function run(name, silent = false) {
          if (requesting || (state == null ? void 0 : state.busy) && name !== "status") return;
          requesting = true;
          uiError = "";
          render();
          try {
            accept(await request({ action: "core:" + name }));
          } catch (error) {
            if (!silent) uiError = String(error.message || error).replace(/^Error invoking remote method 'sgs-toolbox:channel-shell:v1': (?:Error: )?/, "");
          } finally {
            requesting = false;
            render();
          }
        }
        async function savePreference(action2, enabled, label) {
          savingPreference = true;
          uiError = "";
          render();
          try {
            accept(await request({ action: action2, enabled }));
          } catch (error) {
            uiError = label + "\u8BBE\u7F6E\u4FDD\u5B58\u5931\u8D25\uFF1A" + String(error.message || error);
          } finally {
            savingPreference = false;
            render();
          }
        }
        autoUpdate.addEventListener("change", () => savePreference("core:set-auto-update", autoUpdate.checked, "\u542F\u52A8"));
        contentCache.addEventListener("change", () => savePreference("core:set-content-cache", contentCache.checked, "\u7F13\u5B58\u7D20\u6750"));
        toast.querySelector(".sgs-core-toast-close").addEventListener("click", hideToast);
        toast.addEventListener("mouseenter", pauseToastTimer);
        toast.addEventListener("mouseleave", syncToastTimer);
        toast.addEventListener("focusin", pauseToastTimer);
        toast.addEventListener("focusout", () => queueMicrotask(syncToastTimer));
        trigger.addEventListener("click", () => {
          if (!panel.hidden) {
            close(false);
            return;
          }
          hideToast();
          panel.hidden = shade.hidden = false;
          trigger.setAttribute("aria-expanded", "true");
          void run("status");
        });
        bar.addEventListener("click", (event) => {
          const button = event.target.closest("[data-action]");
          if (button && !button.disabled) void run(button.dataset.action);
        });
        document.addEventListener("click", (event) => {
          if (!bar.contains(event.target) || event.target === shade) close(shade === event.target);
        }, true);
        document.addEventListener("keydown", (event) => {
          if (event.key === "Escape" && !panel.hidden) {
            event.preventDefault();
            close(true);
          }
        });
        window.addEventListener("sgs-toolbox-core-state", (event) => accept(event.detail));
        void run("status", true);
        setTimeout(async () => {
          try {
            accept(await request({ action: "core:startup-sync" }));
          } catch (_) {
          }
        }, 2500);
      }
      module.exports = { mountTopbar };
    }
  });
  return require_topbar_shell();
})();

"use strict";
var MicroclientRuntimeUpdate = (() => {
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
    get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
  }) : x)(function(x) {
    if (typeof require !== "undefined") return require.apply(this, arguments);
    throw Error('Dynamic require of "' + x + '" is not supported');
  });
  var __commonJS = (cb, mod) => function __require2() {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  };

  // microclient/runtime-cache.cjs
  var require_runtime_cache = __commonJS({
    "microclient/runtime-cache.cjs"(exports, module) {
      "use strict";
      var fs = __require("fs");
      var path = __require("path");
      var crypto = __require("crypto");
      var FORMAT = "sgs-toolbox-runtime-v1";
      var BOOTSTRAP_API = 1;
      var VERSION = /^\d+\.\d+\.\d+$/;
      var SHA256 = /^[a-f0-9]{64}$/;
      var files = {
        host: { file: "runtime-host.cjs", limit: 4 * 1024 * 1024 },
        preload: { file: "runtime-preload.cjs", limit: 2 * 1024 * 1024 }
      };
      var cacheLimit = 12 * (files.host.limit + files.preload.limit) + 16384;
      var hash = (value) => crypto.createHash("sha256").update(value).digest("hex");
      function compareVersions(left, right) {
        const a = left.split(".").map((value) => BigInt(value));
        const b = right.split(".").map((value) => BigInt(value));
        for (let i = 0; i < 3; i++) {
          if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1;
        }
        return 0;
      }
      function validVersion(value) {
        return typeof value === "string" && value.length <= 64 && VERSION.test(value);
      }
      function validEntry(entry, baseline) {
        return !!entry && entry.format === FORMAT && entry.bootstrapApi === BOOTSTRAP_API && validVersion(entry.version) && compareVersions(entry.version, baseline) > 0 && Object.entries(files).every(([name, { limit }]) => {
          const source = entry[name + "Source"], digest = entry[name + "Sha256"];
          return typeof source === "string" && source.length > 0 && Buffer.byteLength(source) <= limit && typeof digest === "string" && SHA256.test(digest) && hash(source) === digest;
        });
      }
      function readJSON(file, limit) {
        try {
          if (fs.statSync(file).size > limit) return null;
          const bytes = fs.readFileSync(file);
          return bytes.length <= limit ? JSON.parse(bytes.toString("utf8")) : null;
        } catch (_) {
          return null;
        }
      }
      function readCache(file) {
        return readJSON(file, cacheLimit);
      }
      function writeJSON(file, value) {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const temp = file + "." + crypto.randomBytes(8).toString("hex") + ".tmp";
        try {
          fs.writeFileSync(temp, JSON.stringify(value), { mode: 384, flag: "wx" });
          fs.renameSync(temp, file);
        } finally {
          try {
            fs.unlinkSync(temp);
          } catch (_) {
          }
        }
      }
      function writeCache(file, current, previous) {
        if (current) writeJSON(file, { current, previous: previous || null });
        else {
          try {
            fs.unlinkSync(file);
          } catch (error) {
            if (error.code !== "ENOENT") throw error;
          }
        }
      }
      module.exports = { FORMAT, BOOTSTRAP_API, files, hash, SHA256, validVersion, compareVersions, validEntry, readJSON, readCache, writeJSON, writeCache };
    }
  });

  // microclient/runtime-update.cjs
  var require_runtime_update = __commonJS({
    "microclient/runtime-update.cjs"(exports, module) {
      var vm = __require("vm");
      var { FORMAT, files, hash, SHA256, validVersion, compareVersions, validEntry, readCache, writeCache, readJSON, writeJSON } = require_runtime_cache();
      function createRuntimeUpdater({ bootstrap, sources, download }) {
        const { activeRuntimeVersion: version, bundledRuntimeVersion: baseline, bootstrapApi, activeRuntimeEntry, runtimeUpdateFile } = bootstrap;
        const file = runtimeUpdateFile();
        const active = activeRuntimeEntry;
        const saved = () => {
          const cache = readCache(file);
          return validEntry(cache == null ? void 0 : cache.current, baseline) ? cache : null;
        };
        const previousOf = (cache) => validEntry(cache == null ? void 0 : cache.previous, baseline) && cache.previous.hostSha256 !== cache.current.hostSha256 ? cache.previous : null;
        let check = null, error = null;
        function status() {
          const cache = saved(), current = cache == null ? void 0 : cache.current;
          const pending = (current == null ? void 0 : current.version) !== (active == null ? void 0 : active.version) || (current == null ? void 0 : current.hostSha256) !== (active == null ? void 0 : active.hostSha256) || (current == null ? void 0 : current.preloadSha256) !== (active == null ? void 0 : active.preloadSha256);
          const target = (current == null ? void 0 : current.version) || baseline;
          return {
            version,
            source: bootstrap.activeRuntimeSource,
            bootstrapApi,
            pending: pending ? target : null,
            rollback: !!current,
            recoveredFrom: bootstrap.recoveredFrom,
            check,
            error,
            newer: !!(check == null ? void 0 : check.version) && !check.unsupportedBootstrap && compareVersions(check.version, target) > 0
          };
        }
        function readManifest(value) {
          if ((value == null ? void 0 : value.format) !== FORMAT || !validVersion(value.version) || !Number.isSafeInteger(value.bootstrapApi) || value.bootstrapApi < bootstrapApi || !Object.entries(files).every(([name, { file: file2, limit }]) => {
            const item = value[name];
            return (item == null ? void 0 : item.file) === file2 && Number.isInteger(item.bytes) && item.bytes > 0 && item.bytes <= limit && typeof item.sha256 === "string" && SHA256.test(item.sha256);
          })) throw new Error("\u5E95\u5C42\u66F4\u65B0\u6E05\u5355\u65E0\u6548");
          return value;
        }
        async function getSource(base, item) {
          const bytes = await download(base + item.file, item.bytes, 2e4);
          const source = bytes.toString("utf8");
          if (bytes.length !== item.bytes || hash(bytes) !== item.sha256 || !bytes.equals(Buffer.from(source))) {
            throw new Error(item.file + " \u957F\u5EA6\u3001\u6458\u8981\u6216\u7F16\u7801\u6821\u9A8C\u5931\u8D25");
          }
          new vm.Script(source, { filename: item.file });
          return source;
        }
        async function run(action) {
          error = null;
          try {
            const cache = saved();
            if (action === "rollback") {
              if (!cache) throw new Error("\u6CA1\u6709\u53EF\u56DE\u9000\u7684\u5E95\u5C42\u7248\u672C");
              writeCache(file, previousOf(cache));
              return;
            }
            const target = (cache == null ? void 0 : cache.current.version) || baseline;
            const errors = [];
            let missing = false, found = false;
            for (const base of sources) {
              try {
                let data;
                try {
                  data = await download(base + "runtime-update.json", 16384, 1e4);
                } catch (failure) {
                  if (failure.statusCode !== 404) throw failure;
                  missing = true;
                  continue;
                }
                found = true;
                const manifest = readManifest(JSON.parse(data.toString("utf8")));
                const result = { version: manifest.version, unsupportedBootstrap: manifest.bootstrapApi > bootstrapApi };
                if (action === "check" || result.unsupportedBootstrap || compareVersions(manifest.version, target) <= 0) {
                  check = result;
                  return;
                }
                const hostSource = await getSource(base, manifest.host);
                const preloadSource = await getSource(base, manifest.preload);
                const entry = {
                  format: FORMAT,
                  bootstrapApi,
                  version: manifest.version,
                  hostSource,
                  hostSha256: manifest.host.sha256,
                  preloadSource,
                  preloadSha256: manifest.preload.sha256
                };
                const previous = active && active.hostSha256 !== entry.hostSha256 ? active : previousOf(cache);
                writeCache(file, entry, previous);
                check = result;
                return entry.version;
              } catch (failure) {
                const detail = failure.code === "ETIMEDOUT" ? "\u8FDE\u63A5\u8D85\u65F6" : failure.message;
                errors.push(new URL(base).hostname + "\uFF08" + detail + "\uFF09");
              }
            }
            if (errors.length && (found || !missing)) throw new Error("\u5E95\u5C42\u66F4\u65B0\u5931\u8D25\uFF1A" + errors.join("\uFF1B"));
            check = { unavailable: true };
          } catch (failure) {
            if (action === "check") check = null;
            error = String(failure.message || failure);
          }
        }
        return { run, status };
      }
      module.exports = { createRuntimeUpdater, readJSON, writeJSON };
    }
  });
  return require_runtime_update();
})();

"use strict";
var MicroclientWindowPreferences = (() => {
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
    get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
  }) : x)(function(x) {
    if (typeof require !== "undefined") return require.apply(this, arguments);
    throw Error('Dynamic require of "' + x + '" is not supported');
  });
  var __commonJS = (cb, mod) => function __require2() {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  };

  // microclient/runtime-cache.cjs
  var require_runtime_cache = __commonJS({
    "microclient/runtime-cache.cjs"(exports, module) {
      "use strict";
      var fs = __require("fs");
      var path = __require("path");
      var crypto = __require("crypto");
      var FORMAT = "sgs-toolbox-runtime-v1";
      var BOOTSTRAP_API = 1;
      var VERSION = /^\d+\.\d+\.\d+$/;
      var SHA256 = /^[a-f0-9]{64}$/;
      var files = {
        host: { file: "runtime-host.cjs", limit: 4 * 1024 * 1024 },
        preload: { file: "runtime-preload.cjs", limit: 2 * 1024 * 1024 }
      };
      var cacheLimit = 12 * (files.host.limit + files.preload.limit) + 16384;
      var hash = (value) => crypto.createHash("sha256").update(value).digest("hex");
      function compareVersions(left, right) {
        const a = left.split(".").map((value) => BigInt(value));
        const b = right.split(".").map((value) => BigInt(value));
        for (let i = 0; i < 3; i++) {
          if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1;
        }
        return 0;
      }
      function validVersion(value) {
        return typeof value === "string" && value.length <= 64 && VERSION.test(value);
      }
      function validEntry(entry, baseline) {
        return !!entry && entry.format === FORMAT && entry.bootstrapApi === BOOTSTRAP_API && validVersion(entry.version) && compareVersions(entry.version, baseline) > 0 && Object.entries(files).every(([name, { limit }]) => {
          const source = entry[name + "Source"], digest = entry[name + "Sha256"];
          return typeof source === "string" && source.length > 0 && Buffer.byteLength(source) <= limit && typeof digest === "string" && SHA256.test(digest) && hash(source) === digest;
        });
      }
      function readJSON(file, limit) {
        try {
          if (fs.statSync(file).size > limit) return null;
          const bytes = fs.readFileSync(file);
          return bytes.length <= limit ? JSON.parse(bytes.toString("utf8")) : null;
        } catch (_) {
          return null;
        }
      }
      function readCache(file) {
        return readJSON(file, cacheLimit);
      }
      function writeJSON(file, value) {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const temp = file + "." + crypto.randomBytes(8).toString("hex") + ".tmp";
        try {
          fs.writeFileSync(temp, JSON.stringify(value), { mode: 384, flag: "wx" });
          fs.renameSync(temp, file);
        } finally {
          try {
            fs.unlinkSync(temp);
          } catch (_) {
          }
        }
      }
      function writeCache(file, current, previous) {
        if (current) writeJSON(file, { current, previous: previous || null });
        else {
          try {
            fs.unlinkSync(file);
          } catch (error) {
            if (error.code !== "ENOENT") throw error;
          }
        }
      }
      module.exports = { FORMAT, BOOTSTRAP_API, files, hash, SHA256, validVersion, compareVersions, validEntry, readJSON, readCache, writeJSON, writeCache };
    }
  });

  // microclient/window-preferences.cjs
  var require_window_preferences = __commonJS({
    "microclient/window-preferences.cjs"(exports, module) {
      var path = __require("path");
      var { readJSON, writeJSON } = require_runtime_cache();
      var presets = [
        [640, 480],
        [800, 600],
        [1024, 768],
        [1280, 720],
        [1366, 768],
        [1600, 900],
        [1920, 1080],
        [1920, 1200],
        [2560, 1440],
        [2560, 1600],
        [3440, 1440],
        [3840, 2160]
      ].map(([width, height]) => ({ id: width + "x" + height, width, height }));
      var byId = new Map(presets.map((preset) => [preset.id, preset]));
      function savedSize(id) {
        const match = typeof id === "string" && /^(\d{3,4})x(\d{3,4})$/.exec(id);
        if (!match) return null;
        const width = Number(match[1]), height = Number(match[2]);
        return width >= 640 && width <= 7680 && height >= 480 && height <= 4320 ? { id, width, height } : null;
      }
      function createWindowPreferences({ app, screen }) {
        const file = () => path.join(app.getPath("userData"), "sgs-toolbox-window-prefs.json");
        let window;
        function selected() {
          var _a;
          const mode = (_a = readJSON(file(), 4096)) == null ? void 0 : _a.startupSize;
          const fixed = savedSize(mode);
          return { mode: mode === "screen" || fixed ? mode : "auto", fixed };
        }
        function dimensions() {
          const display = screen.getDisplayMatching(window.getBounds());
          const scale = display.scaleFactor || 1;
          const size = { width: Math.round(display.size.width * scale), height: Math.round(display.size.height * scale) };
          return { display, scale, size };
        }
        const fits = (preset, size) => !!preset && preset.width <= size.width && preset.height <= size.height;
        function state() {
          const { size } = dimensions();
          const { mode, fixed } = selected();
          const screenId = size.width + "x" + size.height;
          const visible = presets.filter((preset) => fits(preset, size) && (preset.id !== screenId || preset.id === mode));
          if (fits(fixed, size) && !byId.has(mode)) {
            visible.push(fixed);
            visible.sort((a, b) => a.width * a.height - b.width * b.height || a.width - b.width);
          }
          return { selected: mode, screen: size, available: !fixed || fits(fixed, size), presets: visible };
        }
        function apply(mainWindow) {
          window = mainWindow;
          const { display, scale, size } = dimensions();
          const { mode, fixed } = selected();
          const preset = mode === "screen" ? size : fixed;
          if (fits(preset, size)) {
            const { x, y } = display.bounds;
            const width2 = Math.round(preset.width / scale);
            const height2 = Math.round(preset.height / scale);
            window.setBounds({
              x: x + Math.floor((display.size.width - width2) / 2),
              y: y + Math.floor((display.size.height - height2) / 2),
              width: width2,
              height: height2
            });
            return;
          }
          const width = Math.round(Math.max(1400, size.width / 2) / scale);
          const height = Math.round(Math.max(820, size.height / 2) / scale);
          window.setSize(Math.min(width, display.size.width), Math.min(height, display.size.height));
          window.center();
        }
        function handle(request) {
          if (request.action === "window:settings") return state();
          if (request.action !== "window:set-startup-size") throw new Error("\u672A\u77E5\u7684\u7A97\u53E3\u8BBE\u7F6E");
          const { mode } = request;
          if (mode === selected().mode) return state();
          if (mode !== "auto" && mode !== "screen" && !fits(byId.get(mode), dimensions().size)) {
            throw new Error("\u6B64\u5206\u8FA8\u7387\u4E0D\u9002\u7528\u4E8E\u5F53\u524D\u5C4F\u5E55");
          }
          writeJSON(file(), { startupSize: mode });
          return state();
        }
        return { apply, handle, owns: (sender) => Boolean(window && window.webContents === sender) };
      }
      module.exports = { createWindowPreferences };
    }
  });
  return require_window_preferences();
})();

"use strict";
var MicroclientLocalSync = (() => {
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
    get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
  }) : x)(function(x) {
    if (typeof require !== "undefined") return require.apply(this, arguments);
    throw Error('Dynamic require of "' + x + '" is not supported');
  });
  var __esm = (fn, res) => function __init() {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  };
  var __commonJS = (cb, mod) => function __require2() {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  };

  // <define:MICROCLIENT_BUNDLED_SYNC>
  var define_MICROCLIENT_BUNDLED_SYNC_default;
  var init_define_MICROCLIENT_BUNDLED_SYNC = __esm({
    "<define:MICROCLIENT_BUNDLED_SYNC>"() {
      define_MICROCLIENT_BUNDLED_SYNC_default = { version: "0.1.19", files: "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" };
    }
  });

  // microclient/runtime-cache.cjs
  var require_runtime_cache = __commonJS({
    "microclient/runtime-cache.cjs"(exports, module) {
      "use strict";
      init_define_MICROCLIENT_BUNDLED_SYNC();
      var fs = __require("fs");
      var path = __require("path");
      var crypto = __require("crypto");
      var FORMAT = "sgs-toolbox-runtime-v1";
      var BOOTSTRAP_API = 1;
      var VERSION = /^\d+\.\d+\.\d+$/;
      var SHA256 = /^[a-f0-9]{64}$/;
      var files = {
        host: { file: "runtime-host.cjs", limit: 4 * 1024 * 1024 },
        preload: { file: "runtime-preload.cjs", limit: 2 * 1024 * 1024 }
      };
      var cacheLimit = 12 * (files.host.limit + files.preload.limit) + 16384;
      var hash = (value) => crypto.createHash("sha256").update(value).digest("hex");
      function compareVersions(left, right) {
        const a = left.split(".").map((value) => BigInt(value));
        const b = right.split(".").map((value) => BigInt(value));
        for (let i = 0; i < 3; i++) {
          if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1;
        }
        return 0;
      }
      function validVersion(value) {
        return typeof value === "string" && value.length <= 64 && VERSION.test(value);
      }
      function validEntry(entry, baseline) {
        return !!entry && entry.format === FORMAT && entry.bootstrapApi === BOOTSTRAP_API && validVersion(entry.version) && compareVersions(entry.version, baseline) > 0 && Object.entries(files).every(([name, { limit }]) => {
          const source = entry[name + "Source"], digest = entry[name + "Sha256"];
          return typeof source === "string" && source.length > 0 && Buffer.byteLength(source) <= limit && typeof digest === "string" && SHA256.test(digest) && hash(source) === digest;
        });
      }
      function readJSON(file, limit) {
        try {
          if (fs.statSync(file).size > limit) return null;
          const bytes = fs.readFileSync(file);
          return bytes.length <= limit ? JSON.parse(bytes.toString("utf8")) : null;
        } catch (_) {
          return null;
        }
      }
      function readCache(file) {
        return readJSON(file, cacheLimit);
      }
      function writeJSON(file, value) {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const temp = file + "." + crypto.randomBytes(8).toString("hex") + ".tmp";
        try {
          fs.writeFileSync(temp, JSON.stringify(value), { mode: 384, flag: "wx" });
          fs.renameSync(temp, file);
        } finally {
          try {
            fs.unlinkSync(temp);
          } catch (_) {
          }
        }
      }
      function writeCache(file, current, previous) {
        if (current) writeJSON(file, { current, previous: previous || null });
        else {
          try {
            fs.unlinkSync(file);
          } catch (error) {
            if (error.code !== "ENOENT") throw error;
          }
        }
      }
      module.exports = { FORMAT, BOOTSTRAP_API, files, hash, SHA256, validVersion, compareVersions, validEntry, readJSON, readCache, writeJSON, writeCache };
    }
  });

  // microclient/local-sync.cjs
  var require_local_sync = __commonJS({
    "microclient/local-sync.cjs"(exports, module) {
      init_define_MICROCLIENT_BUNDLED_SYNC();
      var { execFile, spawn } = __require("child_process");
      var { createHash, createHmac, randomBytes } = __require("crypto");
      var fs = __require("fs");
      var http = __require("http");
      var https = __require("https");
      var path = __require("path");
      var { gunzipSync } = __require("zlib");
      var { compareVersions } = require_runtime_cache();
      var repository = "Usernametoolongmaximumis39/sgs-ol-toolbox-sync-server";
      var archiveName = "sgs-ol-toolbox-sync-server.tar.gz";
      var releaseApi = "https://api.github.com/repos/" + repository + "/releases/latest";
      var manifestLimit = 256 * 1024;
      var archiveLimit = 16 * 1024 * 1024;
      var githubCheckTimeout = 7e3;
      var githubCheckTtl = 6e4;
      var minimum = "0.1.14";
      var worker = "tools/sync-admin/microclient-worker.mjs";
      var nodeVersion = "24.22.3";
      var nodeHashes = {
        x64: "86fc4785327db5f5c7558dc6156c543b433c313e813a222e088086222ab4afa6",
        arm64: "172e320db179ce416fc012b96b9917dacfb442beb081de57c4deaed7b5a24644"
      };
      var validVersion = (value) => typeof value === "string" && /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(value);
      var hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
      var json = (filename) => JSON.parse(fs.readFileSync(filename, "utf8"));
      var delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      var bundledSync = typeof define_MICROCLIENT_BUNDLED_SYNC_default === "undefined" ? null : define_MICROCLIENT_BUNDLED_SYNC_default;
      function save(filename, bytes) {
        const temp = filename + "." + randomBytes(8).toString("hex") + ".tmp";
        try {
          fs.writeFileSync(temp, bytes, { mode: 384, flag: "wx" });
          fs.renameSync(temp, filename);
        } finally {
          try {
            fs.unlinkSync(temp);
          } catch (_) {
          }
        }
      }
      function fetchBytes(url, limit, {
        redirects = 3,
        timeoutMs = 18e4,
        onProgress,
        probe = false,
        deadline = probe ? Date.now() + timeoutMs : null
      } = {}) {
        const parsed = new URL(url);
        if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port || !["api.github.com", "github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com", "nodejs.org", "api.ipify.org"].includes(parsed.hostname)) {
          throw new Error("\u540C\u6B65\u7EC4\u4EF6\u4E0B\u8F7D\u5730\u5740\u65E0\u6548");
        }
        return new Promise((resolve, reject) => {
          const headers = { "User-Agent": "SGS-Toolbox-Microclient", "Accept-Encoding": "identity" };
          if (probe) headers.Range = "bytes=0-0";
          const request = https.get(parsed, { headers }, (response) => {
            if ([301, 302, 303, 307, 308].includes(response.statusCode) && redirects && response.headers.location) {
              response.destroy();
              try {
                resolve(fetchBytes(
                  new URL(response.headers.location, parsed),
                  limit,
                  { redirects: redirects - 1, timeoutMs, onProgress, probe, deadline }
                ));
              } catch (error) {
                reject(error);
              }
              return;
            }
            const expected = Number(response.headers["content-length"]);
            const total = Number.isSafeInteger(expected) && expected > 0 ? expected : null;
            if (response.statusCode !== 200 && !(probe && response.statusCode === 206)) {
              response.destroy();
              reject(Object.assign(new Error("\u540C\u6B65\u7EC4\u4EF6\u4E0B\u8F7D\u5931\u8D25\uFF08HTTP " + response.statusCode + "\uFF09"), { statusCode: response.statusCode }));
              return;
            }
            if (probe || total > limit) {
              response.destroy();
              if (probe) resolve();
              else reject(new Error("\u540C\u6B65\u7EC4\u4EF6\u8D85\u8FC7\u4E0B\u8F7D\u9650\u5236"));
              return;
            }
            const chunks = [];
            let length = 0;
            onProgress == null ? void 0 : onProgress(length, total);
            response.on("data", (chunk) => {
              length += chunk.length;
              if (length > limit) {
                request.destroy(new Error("\u540C\u6B65\u7EC4\u4EF6\u8D85\u8FC7\u4E0B\u8F7D\u9650\u5236"));
                return;
              }
              chunks.push(chunk);
              onProgress == null ? void 0 : onProgress(length, total);
            });
            response.once("error", reject);
            response.once("end", () => resolve(Buffer.concat(chunks, length)));
          });
          const timeout = setTimeout(
            () => request.destroy(Object.assign(new Error("\u7F51\u7EDC\u8BF7\u6C42\u8D85\u65F6"), { code: "ETIMEDOUT" })),
            deadline === null ? timeoutMs : Math.max(1, deadline - Date.now())
          );
          request.once("close", () => clearTimeout(timeout));
          request.once("error", reject);
        });
      }
      function connectionIssue(error) {
        if (error.statusCode) return "HTTP " + error.statusCode;
        if (["ETIMEDOUT", "ESOCKETTIMEDOUT"].includes(error.code)) return "\u8FDE\u63A5\u8D85\u65F6";
        if (["ENOTFOUND", "EAI_AGAIN"].includes(error.code)) return "\u57DF\u540D\u89E3\u6790\u5931\u8D25";
        return "\u8FDE\u63A5\u5931\u8D25";
      }
      function releaseInfo(bytes) {
        var _a, _b;
        const manifest = JSON.parse(bytes.toString("utf8"));
        const version = (_a = manifest.tag_name) == null ? void 0 : _a.slice(1);
        if (!validVersion(version) || manifest.tag_name !== "v" + version || compareVersions(version, minimum) < 0) {
          throw new Error("GitHub \u5C1A\u672A\u63D0\u4F9B\u517C\u5BB9\u7684\u5FAE\u7AEF\u540C\u6B65\u7EC4\u4EF6");
        }
        const asset = (_b = manifest.assets) == null ? void 0 : _b.find((item) => item.name === archiveName);
        const url = "https://github.com/" + repository + "/releases/download/v" + version + "/" + archiveName;
        if (!asset || asset.browser_download_url !== url || !Number.isSafeInteger(asset.size) || asset.size < 1 || asset.size > archiveLimit || !/^sha256:[a-f0-9]{64}$/.test(asset.digest)) throw new Error("GitHub \u540C\u6B65\u7EC4\u4EF6\u6E05\u5355\u65E0\u6548");
        return { version, asset, url };
      }
      function run(program, args) {
        return new Promise((resolve, reject) => {
          const child = spawn(program, args, { windowsHide: true, stdio: "ignore" });
          child.once("error", reject);
          child.once("exit", (code) => code === 0 ? resolve() : reject(new Error(path.basename(program) + " \u6267\u884C\u5931\u8D25\uFF08" + code + "\uFF09")));
        });
      }
      function readWindowsPowerShell(command) {
        const powershell = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
        return new Promise((resolve) => {
          execFile(powershell, ["-NoProfile", "-NonInteractive", "-Command", command], { windowsHide: true, timeout: 3500 }, (error, output) => {
            resolve(error ? "" : output);
          });
        });
      }
      async function windowsAddressOrigins() {
        if (process.platform !== "win32") return {};
        const output = await readWindowsPowerShell('Get-NetIPAddress -AddressFamily IPv4 -ErrorAction Stop | ForEach-Object { "$($_.IPAddress) $($_.PrefixOrigin) $($_.SuffixOrigin)" }');
        const matches = [...output.matchAll(/^([0-9.]+)\s+([a-z]+)\s+([a-z]+)[ \t]*\r?$/gim)];
        return Object.fromEntries(matches.map(([, ip, prefix, suffix]) => [
          ip,
          [prefix, suffix].some((value) => value.toLowerCase() === "dhcp") ? "dhcp" : prefix.toLowerCase() === "manual" ? "manual" : "unknown"
        ]));
      }
      async function windowsFirewallStatus() {
        if (process.platform !== "win32") return "unknown";
        const output = await readWindowsPowerShell(`
    $ErrorActionPreference = 'Stop'
    $active = [int](New-Object -ComObject HNetCfg.FwPolicy2).CurrentProfileTypes
    $profileBits = @{ Domain = 1; Private = 2; Public = 4 }
    $disabled = 0
    foreach ($profile in (Get-NetFirewallProfile -PolicyStore ActiveStore)) {
      $bit = $profileBits[$profile.Name]
      if ($active -band $bit) {
        if ($profile.Enabled -eq 'True') { 'enabled'; exit }
        if ($profile.Enabled -eq 'False') { $disabled = $disabled -bor $bit }
      }
    }
    if ($active -ne 0 -and $active -eq $disabled) { 'disabled' }
  `);
        const state = output.trim();
        return state === "enabled" || state === "disabled" ? state : "unknown";
      }
      var launcherSource = String.raw`
'use strict';
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const failure = error => {
  fs.writeFileSync(path.join(__dirname, 'startup-error.txt'), String(error.code || error.message));
  process.exitCode = 1;
};
try {
  const state = JSON.parse(fs.readFileSync(path.join(__dirname, 'settings.json'), 'utf8'));
  if (state.enabled && /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(state.version)) {
    process.argv[2] = __dirname;
    void import(pathToFileURL(path.join(__dirname, 'releases', state.version, 'tools/sync-admin/microclient-worker.mjs')).href).catch(failure);
  }
} catch (error) { failure(error); }
`;
      function control({ controlPort, secret }, operation, body) {
        const bytes = body === void 0 ? null : Buffer.from(JSON.stringify(body));
        const challenge = Date.now() + ":" + randomBytes(16).toString("hex");
        const proof = (direction) => createHmac("sha256", secret).update(direction + ":" + operation + ":" + challenge).digest("hex");
        return new Promise((resolve, reject) => {
          const request = http.request({
            hostname: "127.0.0.1",
            port: controlPort,
            path: "/embedded/" + operation,
            method: bytes ? "POST" : "GET",
            headers: {
              "X-SGS-Sync-Challenge": challenge,
              "X-SGS-Sync-Auth": proof("request"),
              ...bytes && { "Content-Type": "application/json", "Content-Length": bytes.length }
            },
            agent: false
          }, (response) => {
            if (response.headers["x-sgs-sync-proof"] !== proof("response")) {
              response.destroy();
              reject(new Error("\u540C\u6B65\u670D\u52A1\u5668\u8EAB\u4EFD\u6821\u9A8C\u5931\u8D25"));
              return;
            }
            const chunks = [];
            let length = 0;
            response.on("data", (chunk) => {
              length += chunk.length;
              if (length > 128 * 1024) request.destroy(new Error("\u540C\u6B65\u670D\u52A1\u5668\u7BA1\u7406\u54CD\u5E94\u8FC7\u5927"));
              else chunks.push(chunk);
            });
            response.once("error", reject);
            response.once("end", () => {
              try {
                const result = JSON.parse(Buffer.concat(chunks).toString("utf8"));
                if (response.statusCode !== 200) throw Object.assign(new Error(result.error || "\u540C\u6B65\u670D\u52A1\u5668\u54CD\u5E94\u5F02\u5E38"), { code: result.error });
                resolve(result);
              } catch (error) {
                reject(error);
              }
            });
          });
          request.setTimeout(4e3, () => request.destroy(new Error("\u540C\u6B65\u670D\u52A1\u5668\u7BA1\u7406\u8BF7\u6C42\u8D85\u65F6")));
          request.once("error", reject);
          request.end(bytes);
        });
      }
      function createLocalSync({
        app,
        fetch = fetchBytes,
        runtimePath,
        launch,
        startup,
        extract,
        bundled = bundledSync,
        addressOrigins = windowsAddressOrigins,
        firewallStatus = windowsFirewallStatus
      } = {}) {
        const root = () => path.join(app.getPath("userData"), "sgs-toolbox-private-sync");
        const filename = (name) => path.join(root(), name);
        const launcher = () => filename("launch.cjs");
        const runtime = () => runtimePath || filename("node-v" + nodeVersion + ".exe");
        const release = (version) => filename(path.join("releases", version));
        let busy = null, progress = null, githubResult, githubPending, defaultsError = "", enrollQueue = Promise.resolve();
        let networkPending, networkExpire = 0, networkInputs;
        function networkStatus(endpoints) {
          const inputs = endpoints.map((item) => item.url).sort().join("\n");
          if (inputs !== networkInputs || Date.now() >= networkExpire) {
            networkInputs = inputs;
            networkExpire = Date.now() + 3e4;
            networkPending = Promise.all([
              Promise.resolve().then(addressOrigins).catch(() => ({})),
              Promise.resolve().then(firewallStatus).catch(() => "unknown")
            ]);
          }
          return networkPending;
        }
        function settings() {
          try {
            return json(filename("settings.json"));
          } catch (error) {
            if (error.code === "ENOENT") return {};
            throw error;
          }
        }
        function saveSettings(state) {
          save(filename("settings.json"), JSON.stringify(state));
        }
        function identity(create = false) {
          const file = filename("control.json");
          try {
            const value = json(file);
            if (!Number.isInteger(value.controlPort) || value.controlPort < 1024 || value.controlPort > 65535 || !/^[A-Za-z0-9_-]{43}$/.test(value.secret)) throw new Error("\u540C\u6B65\u7BA1\u7406\u914D\u7F6E\u5DF2\u635F\u574F");
            return value;
          } catch (error) {
            if (error.code !== "ENOENT" || !create) throw error;
            const value = {
              controlPort: 49152 + (randomBytes(2).readUInt16BE() & 16383),
              secret: randomBytes(32).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
            };
            try {
              fs.writeFileSync(file, JSON.stringify(value), { mode: 384, flag: "wx" });
            } catch (failure) {
              if (failure.code === "EEXIST") return identity();
              throw failure;
            }
            return value;
          }
        }
        async function online() {
          try {
            const state = await control(identity(), "status");
            return state.api === 1 && validVersion(state.version) ? state : null;
          } catch (_) {
            return null;
          }
        }
        async function status() {
          const state = settings();
          const service = state.version && await online();
          if (service) {
            const [origins, firewall] = await networkStatus(service.endpoints);
            const from = (url) => origins[new URL(url).hostname] || "unknown";
            service.firewall = firewall;
            service.endpoints = service.endpoints.map((item) => ({ ...item, addressOrigin: from(item.url) }));
            if (service.customEndpoint) service.customAddressOrigin = from(service.customEndpoint);
            if (service.https && __require("net").isIPv4(new URL(service.https).hostname)) service.httpsAddressOrigin = from(service.https);
          }
          return {
            busy,
            progress,
            defaultsError,
            preferredEndpoint: state.preferredEndpoint,
            running: Boolean(service),
            startup: state.startup === true,
            version: state.version,
            ...service && { service }
          };
        }
        function cached(version) {
          try {
            return validVersion(version) && compareVersions(version, minimum) >= 0 && json(path.join(release(version), "server-version.json")).version === version && fs.statSync(path.join(release(version), worker)).isFile();
          } catch (_) {
            return false;
          }
        }
        async function checkGithub(force) {
          if (githubPending) return githubPending;
          if (!force && githubResult && Date.now() - githubResult.checkedAt < githubCheckTtl) return githubResult;
          githubPending = (async () => {
            const started = Date.now();
            let api, download, bytes;
            try {
              bytes = await fetch(releaseApi, manifestLimit, { timeoutMs: githubCheckTimeout });
              api = { elapsed: Date.now() - started };
            } catch (error) {
              api = { issue: connectionIssue(error) };
            }
            if (bytes) {
              let url;
              try {
                ({ url } = releaseInfo(bytes));
              } catch (_) {
                download = { issue: "\u672A\u627E\u5230\u517C\u5BB9\u7EC4\u4EF6" };
              }
              if (url) {
                const downloadStarted = Date.now();
                try {
                  await fetch(url, archiveLimit, { timeoutMs: githubCheckTimeout, probe: true });
                  download = { elapsed: Date.now() - downloadStarted };
                } catch (error) {
                  download = { issue: connectionIssue(error) };
                }
              }
            }
            return { api, download: download || { skipped: true }, checkedAt: Date.now() };
          })();
          try {
            return githubResult = await githubPending;
          } finally {
            githubPending = null;
          }
        }
        function transfer(phase, url, limit, expected = null) {
          progress = { phase, received: 0, total: expected };
          return fetch(url, limit, { onProgress(received, total) {
            progress = { phase, received, total: expected || total };
          } });
        }
        async function prepareRuntime() {
          if (runtimePath) return;
          const digest = nodeHashes[process.arch];
          if (!digest) throw new Error("\u6B64\u5FAE\u7AEF\u67B6\u6784\u6682\u65E0\u540C\u6B65\u7EC4\u4EF6");
          if (fs.existsSync(runtime()) && hash(fs.readFileSync(runtime())) === digest) return;
          const bytes = await transfer("node", `https://nodejs.org/dist/v${nodeVersion}/win-${process.arch}/node.exe`, 100 * 1024 * 1024);
          progress = { phase: "verify-node" };
          if (hash(bytes) !== digest) throw new Error("Node.js \u8FD0\u884C\u7EC4\u4EF6\u6458\u8981\u6821\u9A8C\u5931\u8D25");
          save(runtime(), bytes);
        }
        async function installRelease(version, populate) {
          fs.mkdirSync(filename("releases"), { recursive: true });
          const staging = fs.mkdtempSync(filename(".stage-"));
          try {
            const output = path.join(staging, "release");
            fs.mkdirSync(output);
            await populate(staging, output);
            if (json(path.join(output, "server-version.json")).version !== version || !fs.statSync(path.join(output, worker)).isFile()) throw new Error("\u540C\u6B65\u7EC4\u4EF6\u4E0E\u53D1\u884C\u7248\u672C\u4E0D\u7B26");
            if (!cached(version)) {
              const target = release(version);
              if (fs.existsSync(target)) fs.renameSync(target, path.join(staging, "damaged"));
              try {
                fs.renameSync(output, target);
              } catch (error) {
                if (!cached(version)) throw error;
              }
            }
          } finally {
            const resolved = path.resolve(staging);
            if (path.dirname(resolved) === path.resolve(root()) && path.basename(resolved).startsWith(".stage-")) {
              if (fs.rmSync) fs.rmSync(resolved, { recursive: true });
              else fs.rmdirSync(resolved, { recursive: true });
            }
          }
          return version;
        }
        async function latest(floor) {
          progress = { phase: "release" };
          const { version, asset, url } = releaseInfo(await fetch(releaseApi, manifestLimit));
          if (validVersion(floor) && compareVersions(version, floor) < 0) throw new Error("\u5FAE\u7AEF\u5185\u7684\u540C\u6B65\u7EC4\u4EF6\u5DF2\u662F\u8F83\u65B0\u7248\u672C");
          if (cached(version)) return version;
          const bytes = await transfer("component", url, archiveLimit, asset.size);
          progress = { phase: "extract" };
          if (bytes.length !== asset.size || "sha256:" + hash(bytes) !== asset.digest) throw new Error("\u540C\u6B65\u7EC4\u4EF6\u6458\u8981\u6821\u9A8C\u5931\u8D25");
          return installRelease(version, async (staging, output) => {
            const archive = path.join(staging, archiveName);
            fs.writeFileSync(archive, bytes);
            await (extract ? extract(archive, output) : run(path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe"), ["-xzf", archive, "-C", output]));
          });
        }
        function installBundled(version) {
          if (cached(version)) return version;
          progress = { phase: "install-bundled" };
          return installRelease(version, (_staging, output) => {
            const files = JSON.parse(gunzipSync(Buffer.from(bundled.files, "base64")).toString("utf8"));
            for (const [relative, source] of Object.entries(files)) {
              if (!/^[a-z0-9@_-][a-z0-9@._/-]*$/i.test(relative) || relative.split("/").some((part) => !part || part === "." || part === "..") || typeof source !== "string") throw new Error("\u5185\u7F6E\u540C\u6B65\u7EC4\u4EF6\u6587\u4EF6\u65E0\u6548");
              const file = path.join(output, relative);
              fs.mkdirSync(path.dirname(file), { recursive: true });
              fs.writeFileSync(file, source, { flag: "wx" });
            }
          });
        }
        function initialRelease(previous) {
          const version = bundled == null ? void 0 : bundled.version;
          if (cached(previous) && (!validVersion(version) || compareVersions(previous, version) >= 0)) return previous;
          if (validVersion(version) && compareVersions(version, minimum) >= 0 && (!validVersion(previous) || compareVersions(version, previous) >= 0)) return installBundled(version);
          return latest(previous);
        }
        async function begin(version) {
          const present = await online();
          if (present) {
            if (present.version !== version) throw new Error("\u5DF2\u6709\u5176\u4ED6\u7248\u672C\u7684\u540C\u6B65\u670D\u52A1\u5728\u8FD0\u884C");
            return;
          }
          if (!cached(version)) throw new Error("\u540C\u6B65\u7EC4\u4EF6\u7F13\u5B58\u4E0D\u53EF\u7528");
          try {
            fs.unlinkSync(filename("startup-error.txt"));
          } catch (_) {
          }
          save(launcher(), launcherSource);
          const child = (launch || spawn)(runtime(), [launcher()], {
            windowsHide: true,
            detached: true,
            stdio: "ignore",
            env: Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(?:NODE_OPTIONS|NODE_PATH|ELECTRON_RUN_AS_NODE)$/i.test(key)))
          });
          let failure;
          child.once("error", (error) => {
            failure = error.message;
          });
          child.unref();
          for (let attempt = 0; attempt < 35; attempt++) {
            const active = await online();
            if ((active == null ? void 0 : active.version) === version) return;
            if (failure) break;
            await delay(200);
          }
          try {
            failure = fs.readFileSync(filename("startup-error.txt"), "utf8").slice(0, 200);
          } catch (_) {
          }
          throw new Error("\u540C\u6B65\u670D\u52A1\u5668\u542F\u52A8\u5931\u8D25" + (failure ? "\uFF08" + failure + "\uFF09" : ""));
        }
        async function stop() {
          if (!await online()) return;
          await control(identity(), "stop", {});
          for (let attempt = 0; attempt < 35; attempt++) {
            if (!await online()) return;
            await delay(200);
          }
          throw new Error("\u540C\u6B65\u670D\u52A1\u5668\u505C\u6B62\u8D85\u65F6");
        }
        async function registerStartup(enabled) {
          if (startup) return startup(enabled);
          const system = path.join(process.env.SystemRoot || "C:\\Windows", "System32");
          const vbs = filename("startup.vbs");
          const name = "SGS-Toolbox-PrivateSync-" + hash(root().toLowerCase()).slice(0, 12);
          const key = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";
          if (enabled) {
            const quote = (value) => '"' + value + '"';
            const command = (quote(runtime()) + " " + quote(launcher())).replace(/"/g, '""');
            const script = 'Set shell = CreateObject("WScript.Shell")\r\nSet env = shell.Environment("PROCESS")\r\n' + ["NODE_OPTIONS", "NODE_PATH", "ELECTRON_RUN_AS_NODE"].map((name2) => 'If Len(env("' + name2 + '")) > 0 Then env.Remove "' + name2 + '"\r\n').join("") + 'shell.Run "' + command + '", 0, False\r\n';
            save(vbs, Buffer.from("\uFEFF" + script, "utf16le"));
            await run(path.join(system, "reg.exe"), [
              "add",
              key,
              "/v",
              name,
              "/t",
              "REG_SZ",
              "/d",
              quote(path.join(system, "wscript.exe")) + " " + quote(vbs),
              "/f"
            ]);
          } else {
            try {
              fs.unlinkSync(vbs);
            } catch (error) {
              if (error.code !== "ENOENT") throw error;
            }
            await run(path.join(system, "reg.exe"), ["delete", key, "/v", name, "/f"]).catch(() => {
            });
          }
        }
        async function setStartup(enabled) {
          await registerStartup(enabled);
          saveSettings({ ...settings(), startup: enabled });
        }
        async function setMirror(enabled) {
          await control(identity(), "mirror", { enabled });
          saveSettings({ ...settings(), mirror: enabled });
        }
        async function applyDefaults() {
          const state = settings();
          const failures = [];
          if (typeof state.startup !== "boolean") {
            try {
              await setStartup(true);
            } catch (_) {
              failures.push("Windows \u767B\u5F55\u540E\u81EA\u542F");
            }
          }
          if (typeof state.mirror !== "boolean") {
            try {
              await setMirror(true);
            } catch (_) {
              failures.push("\u6838\u5FC3\u548C\u63D2\u4EF6\u7F13\u5B58");
            }
          }
          defaultsError = failures.length ? "\u672A\u80FD\u9ED8\u8BA4\u5F00\u542F" + failures.join("\u3001") + "\uFF0C\u53EF\u5728\u9762\u677F\u4E2D\u91CD\u8BD5\u3002" : "";
        }
        async function enrollAccount({ claim, check, ...body }) {
          var _a;
          if (!settings().enabled) return null;
          const service = await online();
          if (!service) return null;
          const isPrimary = (value) => {
            var _a2;
            return (_a2 = value.accounts) == null ? void 0 : _a2.some((row) => row.role === "main" && String(Number(row.userCode)) === String(Number(body.userCode)));
          };
          const needsBinding = !service.primaryReady ? "primary_unclaimed" : service.connectedCount === 0 ? isPrimary(service) ? "primary_disconnected" : "primary_reconnect_required" : null;
          if (check) return { error: needsBinding };
          if (!claim && needsBinding) return { error: needsBinding };
          if (claim && service.primaryReady && !isPrimary(service)) return { error: "primary_already_claimed" };
          try {
            const result = await control(identity(), "enroll", { ...body, claim: claim === true });
            if (claim) {
              const current = await online();
              if (!current) return null;
              if (!isPrimary(current)) return { error: "primary_already_claimed" };
            }
            return result;
          } catch (error) {
            if (error.code === "ECONNREFUSED" || error.code === "listener_unavailable") return null;
            if (error.code === "primary_disconnected" && !isPrimary(service)) return { error: "primary_reconnect_required" };
            return { error: /^[a-z_]+$/.test((_a = error.code) != null ? _a : "") ? error.code : "connection_error" };
          }
        }
        async function operate(action, work) {
          if (busy) throw new Error("\u540C\u6B65\u670D\u52A1\u5668\u6B63\u5728\u5904\u7406\u53E6\u4E00\u9879\u64CD\u4F5C");
          busy = action;
          try {
            return await work();
          } finally {
            busy = null;
            progress = null;
          }
        }
        async function start(update = false) {
          fs.mkdirSync(root(), { recursive: true });
          identity(true);
          const previous = settings();
          const floor = [previous.version, bundled == null ? void 0 : bundled.version].filter(validVersion).sort(compareVersions).pop();
          const version = await (update ? latest(floor) : initialRelease(previous.version));
          if (validVersion(previous.version) && compareVersions(version, previous.version) < 0) throw new Error("\u540C\u6B65\u7EC4\u4EF6\u5DF2\u662F\u8F83\u65B0\u7248\u672C");
          await prepareRuntime();
          if (update && !previous.enabled) {
            saveSettings({ ...previous, version });
            return;
          }
          progress = { phase: "startup" };
          if (version !== previous.version) await stop();
          saveSettings({ ...previous, enabled: true, version });
          try {
            await begin(version);
          } catch (error) {
            const canResume = !validVersion(bundled == null ? void 0 : bundled.version) || validVersion(previous.version) && compareVersions(previous.version, bundled.version) >= 0;
            saveSettings(canResume ? previous : { ...previous, enabled: false });
            if (canResume && previous.enabled && cached(previous.version) && previous.version !== version) {
              await stop().then(() => begin(previous.version)).catch(() => {
              });
            }
            throw error;
          }
          await applyDefaults();
        }
        return {
          async resume() {
            const state = settings();
            if (state.enabled && fs.existsSync(runtime())) await operate("start", () => start());
          },
          enroll(body) {
            const result = enrollQueue.then(() => enrollAccount(body));
            enrollQueue = result.catch(() => {
            });
            return result;
          },
          async cache(resource, limit) {
            var _a;
            if (!["microclient/update.json", "microclient/toolbox.js", "plugins/catalog.json"].includes(resource) && !/^plugins\/packages\/[a-z][a-z0-9._-]{0,95}\/\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?\.json$/.test(resource)) return null;
            try {
              const state = settings();
              if (!state.enabled || !state.mirror) return null;
              const directory = filename(path.join("data", "updates"));
              const index = JSON.parse(await fs.promises.readFile(path.join(directory, "current.json"), "utf8"));
              const digest = (_a = index.files) == null ? void 0 : _a[resource];
              if (!/^[a-f0-9]{64}$/.test(digest != null ? digest : "")) return null;
              const file = path.join(directory, "objects", digest);
              if ((await fs.promises.stat(file)).size > limit) return null;
              const bytes = await fs.promises.readFile(file);
              return bytes.length <= limit && hash(bytes) === digest ? bytes : null;
            } catch (_) {
              return null;
            }
          },
          async handle({ action, ...body }) {
            const operation = action.slice("sync:".length);
            if (operation === "status") return status();
            if (operation === "summary") {
              const state = settings();
              const service = state.enabled && await online();
              return {
                version: state.version,
                running: Boolean(service),
                primaryReady: Boolean(service == null ? void 0 : service.primaryReady),
                connectedCount: service == null ? void 0 : service.connectedCount
              };
            }
            if (operation === "view") {
              const { view, origin } = await control(identity(), "view", { id: body.id });
              if (typeof view !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(view) || typeof origin !== "string" || !/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(origin)) {
                throw new Error("\u540C\u6B65\u670D\u52A1\u5668\u8FD4\u56DE\u7684\u67E5\u770B\u94FE\u63A5\u65E0\u6548");
              }
              return new URL("/ledger/?view=" + view, origin).href;
            }
            if (operation === "transfer") return { busy, progress };
            if (operation === "github-check") return checkGithub(body.force === true);
            if (operation === "wan") {
              const { ip } = JSON.parse((await fetch("https://api.ipify.org?format=json", 256, { redirects: 0, timeoutMs: 1e4 })).toString("utf8"));
              if (!__require("net").isIPv4(ip)) throw new Error("\u65E0\u6CD5\u83B7\u53D6\u516C\u7F51 IPv4");
              return { ip };
            }
            const result = await operate(operation, async () => {
              if (operation === "start" || operation === "update") await start(operation === "update");
              else if (operation === "stop") {
                const previous = settings();
                if (previous.version) {
                  saveSettings({ ...previous, enabled: false });
                  try {
                    await stop();
                  } catch (error) {
                    saveSettings(previous);
                    throw error;
                  }
                }
              } else if (operation === "startup") {
                if (!cached(settings().version) || typeof body.enabled !== "boolean") throw new Error("\u8BF7\u5148\u542F\u7528\u540C\u6B65\u670D\u52A1\u5668");
                await setStartup(body.enabled);
                defaultsError = "";
              } else if (operation === "mirror") {
                await setMirror(body.enabled);
                defaultsError = "";
              } else if (operation === "endpoint") {
                const service = await online();
                if (!service) throw new Error("\u8BF7\u5148\u542F\u52A8\u540C\u6B65\u670D\u52A1\u5668");
                if (typeof body.custom === "string") {
                  if (!body.custom.trim()) throw new Error("\u8BF7\u8F93\u5165 IPv4 \u6216 IPv4:\u7AEF\u53E3");
                  return control(identity(), "endpoint", { address: body.custom });
                }
                const endpoints = [...service.endpoints, ...service.https ? [{ url: service.https, name: "\u516C\u7F51 HTTPS" }] : []];
                const endpoint = body.url === null ? null : endpoints.find((item) => item.name === body.name && item.url === body.url);
                if (endpoint === void 0) throw new Error("\u6240\u9009\u7F51\u5361\u5730\u5740\u5F53\u524D\u4E0D\u53EF\u7528");
                saveSettings({ ...settings(), preferredEndpoint: endpoint });
                if (service.customEndpoint) await control(identity(), "endpoint", { address: "" });
              } else if (["pair", "credential", "scan", "refresh", "remove", "restore", "promote", "https"].includes(operation)) {
                return control(identity(), operation, body);
              } else throw new Error("\u672A\u77E5\u7684\u540C\u6B65\u670D\u52A1\u5668\u64CD\u4F5C");
            });
            return ["pair", "credential", "scan"].includes(operation) ? result : status();
          }
        };
      }
      module.exports = { createLocalSync };
    }
  });
  return require_local_sync();
})();

"use strict";
var MicroclientContentCache = (() => {
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
    get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
  }) : x)(function(x) {
    if (typeof require !== "undefined") return require.apply(this, arguments);
    throw Error('Dynamic require of "' + x + '" is not supported');
  });
  var __commonJS = (cb, mod) => function __require2() {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  };

  // microclient/runtime-cache.cjs
  var require_runtime_cache = __commonJS({
    "microclient/runtime-cache.cjs"(exports, module) {
      "use strict";
      var fs = __require("fs");
      var path = __require("path");
      var crypto = __require("crypto");
      var FORMAT = "sgs-toolbox-runtime-v1";
      var BOOTSTRAP_API = 1;
      var VERSION = /^\d+\.\d+\.\d+$/;
      var SHA256 = /^[a-f0-9]{64}$/;
      var files = {
        host: { file: "runtime-host.cjs", limit: 4 * 1024 * 1024 },
        preload: { file: "runtime-preload.cjs", limit: 2 * 1024 * 1024 }
      };
      var cacheLimit = 12 * (files.host.limit + files.preload.limit) + 16384;
      var hash = (value) => crypto.createHash("sha256").update(value).digest("hex");
      function compareVersions(left, right) {
        const a = left.split(".").map((value) => BigInt(value));
        const b = right.split(".").map((value) => BigInt(value));
        for (let i = 0; i < 3; i++) {
          if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1;
        }
        return 0;
      }
      function validVersion(value) {
        return typeof value === "string" && value.length <= 64 && VERSION.test(value);
      }
      function validEntry(entry, baseline) {
        return !!entry && entry.format === FORMAT && entry.bootstrapApi === BOOTSTRAP_API && validVersion(entry.version) && compareVersions(entry.version, baseline) > 0 && Object.entries(files).every(([name, { limit }]) => {
          const source = entry[name + "Source"], digest = entry[name + "Sha256"];
          return typeof source === "string" && source.length > 0 && Buffer.byteLength(source) <= limit && typeof digest === "string" && SHA256.test(digest) && hash(source) === digest;
        });
      }
      function readJSON(file, limit) {
        try {
          if (fs.statSync(file).size > limit) return null;
          const bytes = fs.readFileSync(file);
          return bytes.length <= limit ? JSON.parse(bytes.toString("utf8")) : null;
        } catch (_) {
          return null;
        }
      }
      function readCache(file) {
        return readJSON(file, cacheLimit);
      }
      function writeJSON(file, value) {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const temp = file + "." + crypto.randomBytes(8).toString("hex") + ".tmp";
        try {
          fs.writeFileSync(temp, JSON.stringify(value), { mode: 384, flag: "wx" });
          fs.renameSync(temp, file);
        } finally {
          try {
            fs.unlinkSync(temp);
          } catch (_) {
          }
        }
      }
      function writeCache(file, current, previous) {
        if (current) writeJSON(file, { current, previous: previous || null });
        else {
          try {
            fs.unlinkSync(file);
          } catch (error) {
            if (error.code !== "ENOENT") throw error;
          }
        }
      }
      module.exports = { FORMAT, BOOTSTRAP_API, files, hash, SHA256, validVersion, compareVersions, validEntry, readJSON, readCache, writeJSON, writeCache };
    }
  });

  // microclient/content-cache.cjs
  var require_content_cache = __commonJS({
    "microclient/content-cache.cjs"(exports, module) {
      var fs = __require("fs").promises;
      var path = __require("path");
      var { hash, SHA256, readJSON, writeJSON } = require_runtime_cache();
      var REPOSITORY = "https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/";
      var GITHUB = REPOSITORY + "main/";
      var MIRROR = "https://dl.3gs.xyz/";
      var CARD = /^card-art\/[a-z][a-z0-9._-]*\/[\w.+-]+\/[a-zA-Z0-9][\w.-]*\.(?:atlas|png|webp)$/;
      var AUDIO = /^audio\/audio-schemes\/\d+\.\d+\.\d+\/[a-z0-9-]+\.mp3$/;
      var PINNED_AUDIO = /^[a-f0-9]{40}\/standalone\/audio-schemes\//;
      var PACK_FORMAT = "sgs-toolbox-content-pack-v1";
      var MAX_ENTRIES = 2048;
      var MAX_FILE = 8 * 1024 * 1024;
      var MAX_BATCH = 256 * 1024 * 1024;
      function releaseAssets(release) {
        const { assets = [], audioAssets = [] } = release != null ? release : {};
        if (!Array.isArray(assets) || !Array.isArray(audioAssets) || assets.length + audioAssets.length > MAX_ENTRIES) {
          throw new Error("Invalid content manifest");
        }
        let total = 0;
        for (const entry of [...assets, ...audioAssets]) {
          if (!Number.isSafeInteger(entry == null ? void 0 : entry.bytes) || entry.bytes < 1 || entry.bytes > MAX_FILE || typeof entry.sha256 !== "string" || !SHA256.test(entry.sha256)) throw new Error("Invalid content entry");
          total += entry.bytes;
        }
        if (total > MAX_BATCH) throw new Error("Content manifest exceeds size limit");
        return [
          ...assets.map(({ url, bytes, sha256 }) => {
            const relative = typeof url === "string" && url.startsWith(GITHUB) && url.slice(GITHUB.length);
            if (!relative || !CARD.test(relative)) throw new Error("Invalid card art path");
            return { path: relative, bytes, sha256 };
          }),
          ...audioAssets.map((entry) => {
            if (typeof entry.path !== "string" || !AUDIO.test(entry.path)) throw new Error("Invalid audio path");
            return { path: entry.path, bytes: entry.bytes, sha256: entry.sha256 };
          })
        ];
      }
      function readPackIndex(directory) {
        const index = readJSON(path.join(directory, "content-pack.json"), 1024 * 1024);
        if ((index == null ? void 0 : index.format) !== PACK_FORMAT || !Array.isArray(index.entries) || index.entries.length > MAX_ENTRIES) return null;
        const entries = /* @__PURE__ */ new Map();
        let offset = 0;
        for (const entry of index.entries) {
          if (typeof (entry == null ? void 0 : entry.sha256) !== "string" || !SHA256.test(entry.sha256) || entries.has(entry.sha256) || entry.offset !== offset || !Number.isSafeInteger(entry.bytes) || entry.bytes < 1 || entry.bytes > MAX_FILE) return null;
          entries.set(entry.sha256, entry);
          offset += entry.bytes;
        }
        return offset && offset <= MAX_BATCH ? entries : null;
      }
      function createContentCache({ directory, startDownload, builtInAudio = [], bundledDirectory }) {
        const prefs = () => path.join(directory(), "sgs-toolbox-content-prefs.json");
        const cacheDir = () => path.join(directory(), "sgs-toolbox-content-cache");
        const enabled = () => {
          var _a;
          return ((_a = readJSON(prefs(), 4096)) == null ? void 0 : _a.enabled) !== false;
        };
        const bundled = bundledDirectory && readPackIndex(bundledDirectory);
        const requests = /* @__PURE__ */ new Set();
        let timer, running, runningRevision, active = false, generation = 0;
        async function readVerified(filename, sha256, limit, entry) {
          var _a, _b;
          let file;
          try {
            file = await fs.open(filename, "r");
            const stat = await file.stat();
            const size = (_a = entry == null ? void 0 : entry.bytes) != null ? _a : stat.size, offset = (_b = entry == null ? void 0 : entry.offset) != null ? _b : 0;
            if (!stat.isFile() || !size || size > limit || offset + size > stat.size) return null;
            const bytes = Buffer.allocUnsafe(size);
            const { bytesRead } = await file.read(bytes, 0, size, offset);
            return bytesRead === bytes.length && hash(bytes) === sha256 ? bytes : null;
          } catch (_) {
            return null;
          } finally {
            if (file) await file.close().catch(() => {
            });
          }
        }
        async function read(sha256, limit) {
          if (typeof sha256 !== "string" || !SHA256.test(sha256) || !Number.isSafeInteger(limit) || limit < 1 || limit > MAX_FILE) return null;
          const entry = bundled == null ? void 0 : bundled.get(sha256);
          if (entry) {
            const bytes = await readVerified(path.join(bundledDirectory, "content-pack.bin"), sha256, limit, entry);
            if (bytes) return bytes;
          }
          return readVerified(path.join(cacheDir(), sha256), sha256, limit);
        }
        async function trim(current) {
          const dir = cacheDir();
          const files = await fs.readdir(dir, { withFileTypes: true });
          const old = [];
          for (const file of files) {
            if (!file.isFile() || current.has(file.name)) continue;
            const name = path.join(dir, file.name);
            if (/^[a-f0-9]{64}\.tmp$/.test(file.name)) {
              await fs.unlink(name);
              continue;
            }
            if (SHA256.test(file.name)) old.push({ name, stat: await fs.stat(name) });
          }
          let size = 0;
          for (const { name, stat } of old.sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs)) {
            size += stat.size;
            if (size > MAX_BATCH) await fs.unlink(name);
          }
        }
        async function refresh() {
          if (!active || !enabled()) return false;
          if (running) {
            if (runningRevision === generation) return running;
            await running;
            return refresh();
          }
          const revision = generation;
          const stillRunning = () => active && generation === revision;
          async function download(url, limit, timeout) {
            if (!stillRunning()) throw new Error("Content refresh cancelled");
            const request = startDownload(url, limit, timeout, "\u7D20\u6750");
            requests.add(request);
            try {
              return await request.promise;
            } finally {
              requests.delete(request);
            }
          }
          async function sync() {
            const published = /* @__PURE__ */ new Map();
            let checked = false;
            for (const source of [GITHUB, MIRROR]) {
              if (!stillRunning()) return false;
              try {
                const assets = releaseAssets(JSON.parse((await download(source + "release.json", 1024 * 1024, 8e3)).toString("utf8")));
                for (const entry of assets) if (!published.has(entry.path)) published.set(entry.path, entry);
                checked = true;
                if (assets.some((entry) => AUDIO.test(entry.path))) break;
              } catch (_) {
              }
            }
            const entries = new Map([...published.values()].map((entry) => [entry.sha256, entry]));
            for (const entry of builtInAudio) {
              if (typeof entry.url !== "string" || !entry.url.startsWith(REPOSITORY)) continue;
              const relative = entry.url.slice(REPOSITORY.length);
              const audioPath = relative.replace(PINNED_AUDIO, "");
              if (relative === audioPath || !AUDIO.test(audioPath) || typeof entry.sha256 !== "string" || !SHA256.test(entry.sha256) || !Number.isSafeInteger(entry.bytes) || entry.bytes < 1 || entry.bytes > MAX_FILE) continue;
              const item = entries.get(entry.sha256) || { path: audioPath, bytes: entry.bytes, sha256: entry.sha256 };
              item.pinned = entry.url;
              entries.set(item.sha256, item);
            }
            if (!stillRunning()) return false;
            const batchSize = [...entries.values()].reduce((size, entry) => size + entry.bytes, 0);
            if (batchSize > MAX_BATCH) return false;
            await fs.mkdir(cacheDir(), { recursive: true });
            await trim(entries);
            const queue = entries.values();
            async function cacheEntries() {
              var _a;
              while (stillRunning()) {
                const next = queue.next();
                if (next.done) break;
                const { path: relative, bytes, sha256, pinned } = next.value;
                if (((_a = await read(sha256, bytes)) == null ? void 0 : _a.length) === bytes) continue;
                let saved = false;
                for (const url of [pinned || GITHUB + relative, MIRROR + relative, ...pinned ? [GITHUB + relative] : []]) {
                  if (!stillRunning()) return;
                  const file = path.join(cacheDir(), sha256), temp = file + ".tmp";
                  try {
                    const data = await download(url, bytes, 15e3);
                    if (!stillRunning()) return;
                    if (data.length !== bytes || hash(data) !== sha256) continue;
                    await fs.writeFile(temp, data, { mode: 384 });
                    if (!stillRunning()) return;
                    await fs.rename(temp, file);
                    saved = true;
                    break;
                  } catch (_) {
                  } finally {
                    await fs.unlink(temp).catch(() => {
                    });
                  }
                }
                if (!saved) checked = false;
              }
            }
            await Promise.all([cacheEntries(), cacheEntries()]);
            return checked && stillRunning();
          }
          runningRevision = revision;
          running = sync().catch(() => false);
          try {
            return await running;
          } finally {
            running = null;
          }
        }
        function schedule(delay) {
          clearTimeout(timer);
          if (!active || !enabled()) return;
          const revision = generation;
          timer = setTimeout(async () => {
            const success = await refresh();
            if (revision === generation) schedule(success ? 6 * 60 * 60 * 1e3 : 15 * 60 * 1e3);
          }, delay);
          timer.unref();
        }
        function stop() {
          active = false;
          generation++;
          clearTimeout(timer);
          for (const request of requests) request.cancel();
        }
        return {
          enabled,
          read,
          refresh,
          stop,
          start(delay = 1e4) {
            active = true;
            schedule(delay);
          },
          setEnabled(value) {
            if (typeof value !== "boolean") throw new Error("\u7F13\u5B58\u7D20\u6750\u5F00\u5173\u5FC5\u987B\u4E3A\u5E03\u5C14\u503C");
            if (value === enabled()) return;
            writeJSON(prefs(), { enabled: value });
            if (value) {
              active = true;
              schedule(0);
            } else stop();
          }
        };
      }
      module.exports = { createContentCache, PACK_FORMAT, MAX_ENTRIES, MAX_FILE, MAX_BATCH };
    }
  });
  return require_content_cache();
})();

const MICROCLIENT_TOOLS_SOURCE = "(() => {\n  // src/core/version.js\n  var CORE_VERSION = \"0.6.390\";\n  var REPLACED_APPEARANCE_PACKAGES = Object.freeze([\"e2c8e04c364afd9ffaa53e56156c0590377d55151ff0b2e86248ab2032be824b\", \"7ef5c15f358262e51a2329f759097dfb987c5334b8a7fd3051d4a92db25f9815\", \"4ca6f3e6c66a2ab1395cc5112f61a3d6f034ad3efc9b3c86f00de3b739f86b58\", \"7bec5a6b883a24f2c1a2d0a13ed72acec8d6eb8e833ceb63f1c7658ea3f2e030\", \"53f94a22c97502e972edffd5b5124537e7ac1db802a7894199429eef2cf29335\", \"87df68acc195b8129a2491c70a8e267072588afe4abeeea2f9c6b95770b5faea\"]);\n  var REPLACED_BAISHENG_PACKAGES = Object.freeze([\"0a16a51e7d259d0eeabf566a3dd249a0c59e9258dde6691079fcfc8248a3b3f9\", \"1921ab510f12f1733711b40eaa7dacc0fa0aff8f28155e0b41dcc2415d0d628a\"]);\n  var REPLACED_EFFECT_PACKAGES = Object.freeze([\"03eb9e28e9ec775d3ceacfeb22d0ab8a3e19a0a8f707a7c07c1ca216e5c3afc5\", \"fce15684f99e3323fa3eefaa60df9b4c90bd85650248a3bac28875d32f8b93d7\", \"88d3c1037f3a54138f0cfa1134a3f125617ed18bf09a89b40b8824cee5561890\", \"539f036598d1e330a7131c912dc61ea09467153dfa2afc151494316eb700e717\", \"083214a3c8649667d30580a128b11e0992b6d7cd17debd125b30789f70271523\", \"a37337cd1ffac142bdda9a32a4836eb201fc6df8fdf9e684e713ab7681f7ada6\"]);\n  var REPLACED_REWARD_PACKAGES = Object.freeze([\"527539a0735f246222503c007436ced375c41b4d947baec94e9ed37b44ee8716\", \"1eaac52669cd397aa4c99807367bc313b4a79d17c0f97b773a297e6ebd13c3bb\", \"b5f2d99e5ba0f0a2560de36763deea20e4566c69057a6ed7de1a10452fb3fecc\", \"4263c63d08130fab8e1503600732eef86dc271ef31487471f25cf922aa2d3288\", \"9fd45a179f960d091e7eb2809c1f5d07083ece95de712ab555a63648134a7a45\", \"7e3632ff06f32fdffc4dcb8361df8d588b9bcd1ffd72517bd32f8a69cbc165c3\", \"e620754ebe4ccdf7548347f690fdb308050251ded636b9a69a729e0e367294ae\", \"0ac4bf9d6684cf1acdfc532bc0dbd3c98b89740fbd0e2139da217648ca3f4cf0\", \"60bdd051a1bf5768561ba2b8c5d8b812fb13c58785d4116d2fdaf68bc5b83b9d\", \"62c6b1d542d010db621f56903a1337ef26bfc786f765bb0109e52c08be42fb0e\", \"583f57d57f1bbb511c7a65e7d84c2a2aa8473d423397787d38c9c89f670046ad\", \"72ff62b4ba885edffb9feddb000944de79bdbda2a324faa858ab0fe2b5dfa2f3\", \"388c6ac86b1cb7e8c39fdb74df849628f7f009d3bf7b50eec0dda19f0b66544c\", \"73ef27a716f2b73718be28ab30d9651dcb10fb3cabe02e15415aecd31c40e6bd\"]);\n  var REPLACED_CARD_PACKAGES = Object.freeze([\n    \"89ade7342aac0ba92a8b0b6b4b22254a4dca7e7d531c8ebbc7a5ea07597ea68a\",\n    \"18f813ddbdae1cb83949a59bf52379a64a5ebfed680d605936d849f3405f3987\",\n    \"43a4cbff657c319e8b7b1bf2ec7689e0a557fc9bb17a9090d24a2163d1857dda\",\n    \"8c052bb3d022cd8beb67a86f2ff6b85c26b5ee7b45fcb4ab50fbe84b051ba644\",\n    \"47c5f793cac5c527b8860b27497c02f0d7ca29823e53d1b844394241071a1ac3\",\n    \"02a6d1aa8523a53578c81d716ff9cd75eda8187dbf77f0dde4e9d1c7e636b9b3\",\n    \"f1ca73fe184072ccdea6a1fad47b316d83d5fe30e7461dee9387fd3034602af0\",\n    \"e75a3aa637a9c7239aa7c5fc12cb45e2bc0469b3a25348752ae6d0f65bfb03fb\",\n    \"fdf2c2bc8d9404d141f0901916ac0189a2e460c9296a56ff417b785172f6ee99\",\n    \"e75a3aa637a9c7239aa7c5fc12cb45e2bc0469b3a25348752ae6d0f65bfb03fb\",\n    \"d530cd62055fb20f6a3852b5342e3a119b66a393e58a4ae398bd64c3232e6af2\",\n    \"9c53240f6fc7a0b8dc03886afa82d3181a538166e03bf10c1943b44895b86f0d\",\n    \"1b9bf242ff04a2c30ebf8afa28492b545ce55d55017c30fc3b723f5c928b0742\",\n    \"e0432b0a76f468495f74bdd08568d572e6fef2f4a690c8e52f3dbd7e6c548966\",\n    \"69c3992fd9cef098a86994b1219a1a29e6360351f914203880f047b0dc8b4bb7\",\n    \"8e29b9d92b95afcb40de029a10094e53475ea344ab033476d280bafdc2ca6e8e\",\n    \"689d46e4810d06ee11682b421941c6659975b0ca7d05a4d8f906bbb39a4c3342\",\n    \"059c1666e1f78aeccbb70bcbb842f5f2839ecfd44cb77880234fbf56d885a866\",\n    \"5be68adedbc3a52d15eb57101d79609326b59fff95e1cc6c27f97313f8beba40\",\n    \"4c7c86b675d23ed11becc5e2cb63598998d4d2ee47e7fe531b84b5bffa646a96\",\n    \"5757c95dd24034806c458e6dfd9bc144e92dbc07d5fc10a2ead7a99a255fa9c8\",\n    \"425473f2d8f9cb03c85f6093a647220baa592782c0a14955358ff687cda11b76\",\n    \"277255160c4a4b5d4c660253ff1bb003d77bf5122d18bd097c9033db88f067d5\",\n    \"7f412fd8b63b4b9dcb82f55ed03784273cbc49f36aa357bd9ce9a186955b9211\",\n    \"feb8918a064533ba20fc8b004cca96481c6f08565a78aab6c92771949593d093\",\n    \"013a7ec958d5f6609b76c1f3a851596e6b74aae2fc5d1ca2e0a9a54deb2cf0ea\",\n    \"db2e0a5ad64ee0f212ab599a0b9be2ead96304ec2187830655fe03ea1568ce51\",\n    \"896f84ded4c05f4b013e3217e865c054c9b822a791f20d41646cc9b91f182745\",\n    \"b5f0f666d566638be16af2504fa6e5a33ddacb920fe72f439a96f0c510afc64b\",\n    \"697abdec4b38d9dbc06332a7f9d8a46a184571b9a8ff8aa7dec9408d23c6e664\",\n    \"8e18bb3474bbb73fabfc25c27930f7180d8b81a1f391e7eef4959cec06fa902d\",\n    \"08caaefd4de827e272f1dd9df87131ff4dafc786afc2ef7a84469b105adc1af6\",\n    \"9860e464d81df6ab8bc67198cead733cd3346315cd0d4d5388ed8d2df896eeb1\",\n    \"2790317aa949295ce8618811b6b77149c596fef9767023520c7477bd603f60c4\",\n    \"9476d8fb29d96e315dee5a1ceb3fc42b514a2b69540fceec067f29feca91f344\",\n    \"537491d745a66f755c2d5d5c7375624c7fcfe174d729c5377514dc95f582b722\",\n    \"8f34f9202e4120b01b95cd73a6eeb1f89b32f6a516cf361cedef1570c0798282\",\n    \"e343267dafd0917d308e96727fdc8e3702e6f1d0ebbaad8ff3b6b0ee923a08a4\",\n    \"09c5f973dd099e2be5c3cb3ee9a3874715a893830d16b7d6485d46ae68981c95\",\n    \"ac4c46a7cf68ae9d6a9cfb634f9f059f5c22702a62c72049aad37fbd68c09178\",\n    \"f892b62274a0ca0dbddc3ef6d9885ff1b64f6c76797c36cfb9cd8d7010c246fc\",\n    \"4e73956196fc879f748184647a50af1ca89494f317a1c489cd33a51a0ededab8\",\n    \"cfc34def90feed36d866aef543f2ac65efc1500e565a458609022155c0755728\",\n    \"4d47fe229965b9034e41d9d574f97a9966d378dc59e76195adaa675526a7c238\",\n    \"a3c472dc4bd7c04dbcef7d8a42b79a76cf1a1da65b5491c3a6f82c69bb31685b\",\n    \"3eb74ccbeec5b88e4b77c0ff22432954c40ed1041a1f7eb60821ba004af05d77\",\n    \"ec35bb1d90f924d46779eeffaa66d280ff86dad4730e72e7cf889e9b80c412f2\",\n    \"3213d63b1cb2227293278743dafd47ad76014122cde1bc2d01db6352a0e78ced\",\n    \"b3c428277050a1365d93af4cacfd521e3b4008c1d44b2f5d7bf558aa311ee3a9\",\n    \"ac6fc676e2d1d319dba12c6364ba85740d33e37e0c34d0f8e7ade180d8e0d029\"\n  ]);\n  var REPLACED_SKIN_PACKAGES = Object.freeze([\n    \"b990b29b6a9eafbe50ea3f820c2dd9753187de6a95aed91191786532cafd1b27\",\n    \"d8065ccacfd2da8c39e1cf1eded8f743a85de717d6589833f679153ada9d89fa\",\n    \"36a6458a5cc9c58ece0cedad1df6315e82aafb21ebe4a057e10db17c703a5827\",\n    \"a9890597c627c6c703bcef0a79339fc6b8472d71f37e05b522117dcf6ac2481d\",\n    \"d268def49f6f9fbd4b989545594e336886d1a86053d63b1bbdf3f638d1acf002\",\n    \"5edda81bdbd06ad5ab60b8e564f554e10b1f9d13fa13d983f60ae734867d343c\",\n    \"a257743d4091e677520f307b6df5a7f2938af7261183b2d57609dc4df41cdd8a\",\n    \"bfcff0007de23af7439cfc60adbc0cf660bc84a094df360c6bf6f0a5fc812672\",\n    \"b1b4516b854575ccb02219bd8cdf89332845263e8cced8f9c8738b6e7259eb1b\",\n    \"9a5c003190086fa55d0b99d9f36d8831377c1f1b174f4dfe4b487ee5648c9410\",\n    \"5f99dc882131e076134e4890fc536dfba0825e09dda844b76fe33e26c84266dd\",\n    \"26604ac76a2ca04bbac4ffd27ebfc674f94bcb9d5e1d0af7ecf9faac9927f194\",\n    \"994ca7d5088cc57d17e9a54114ec459a1cd2c8188a4460a678c121d0ffe49b17\"\n  ]);\n  var REPLACED_SHANHETU_PACKAGES = Object.freeze([\"4f23523f68fb5e27f319a4312a728ffdf648b0049955dfeffead1651ec07e984\", \"e8f263b989b6cc8361d35240ac6f23dda39ab4d05ee209bdd1f41aff877e82c2\", \"6975e211a97b612ff61f8456eabe869547921f79c6c83e8885e398cd6be4460c\", \"03d3564fde594df3feb199cd5d7e323c3730dc1494546ad26cd375427a8accc2\", \"95c06e8921132548973e9c55b20c16ba06043218bbb090eaedd840191cbb08ff\", \"27d9af46ff339493cbb5bcc0b9e49e648661d9ed7becaf5704a75d0a3b83beae\", \"437a1ffb64a930e87264e69bcf91a856a1e82c066d732408c884182b4ce6e450\", \"523473559db6aa12043bb0bd0b22e0a232045d9defede4a2a6a9f3d562ad2133\", \"5577c02f3922100a434db7c45af19dc3db115866a1a841fc7218083f396b0acf\", \"ea751303a3e7ecd030d2c5a12a13dd125612f6b64ab41c641116fb763579b421\", \"55340baa7b51c8d97bdfbedc17209be719c2f05105501390b4028c47554cceeb\", \"980c908196ff62ac529ab2bfbdade42bef76930f43f534b1b075ead306c10fe2\", \"9017d32206a5b0e4e2eeede12e390767620579836ed7037e1e223f7ab0c52483\", \"dfc56a7a02dc4ab17e2f34e3e76862f615f5bf344c534921e8424498fd27b11b\", \"4d8aaf1df389a0420dfc65c4d5762757c2fe454cc0fbb127fe269b88c5a19af5\", \"e9f7b5ee0383a29799057f19f16e68e34d57fb7310066dc5d3af45456c7f0445\", \"997bcf58c5567e0e99829798b855c411d5e51ccad7b5f80e81c9ae84add2656d\", \"f304bd28030950096503a45d96013c3d7a9e2297ca6143b639b83dcb2d3e197a\", \"f2739ea490ecf8bee75b1dd6ae0050cc0ad0bc558515c30dbb3c6260e80eaa2f\", \"332272cc92d11796d8dd7d304560129277acd353726feed7cd1e5a5b6578937a\", \"bf4207ca6d84501c75f6ec24d094aca952224ce60367196482d6bd6815ca3423\", \"23d6e6f7bae844ee58a9239bb739fb0ab8d2e64b7766629bca492421bd07f400\", \"f226d8a8d247ce48c0664ba057ad9f961e7c953291ab7f805714979b7ea35825\", \"56d82efb93d6eaa0b24c0d5deb8693030f49a0b2fb5af0da49ef6f008943ee65\", \"674efd3ed6e5719ef9cdabea702b4d6d4394560b18aa5f1ad189486f7467910e\", \"8de4a53accd1548f58266d9854642462b4fdb089a9a0afcc0561ca725930966d\", \"95c5bf19558e19c3ef192f2f2022aff19908350e882885cf7855cfe9051801c0\", \"71fc7d79a3b8014d5f80edda50ea7f7dbba80589ec9c7a8f77bd080056d45175\", \"151c6e9a3651f5a2c6b7b52321a09c294220400a40385e248d47cb6bb46976c2\", \"6907320aa5d5e23403c5324926cabf8f48ad23df23afd9925ff5b63e96e87cc6\", \"4f23cce4d4372a13895716d47d9141acd4c9f13c2be199afff5599148e8349ae\", \"67362c2dee033a700472210cafc14cc1df351e9a5413273d04e3ff2ce566ce66\", \"fa6474a1c5170c9ba285f9487031e4b205245d527c97b5ba5f26d68f9bf889ff\", \"a1f400ad8c8d60f2e4c0b0f981acc8c2be2ab61d1fd6a45ef10b7a3621b05918\", \"a7595aeaee8cd16ad03b5871310fd7375ea73be7b3d6a1466e8770f9d052fc24\", \"b6be2108829186604d4a11fb00d63d08e081a1f13f950a715441146c07d26a47\", \"23077a7742fabceb968d15a85b20c292c37e7a4d6099cf5b9f40a43e59c5fb8a\", \"2f7654ffde27bed353412a69eb9c5f449270a5e94ff492531e61189825ec560d\", \"e58c1543240d60a88d2fa92a58ff06ffd30bb4f0d2e75a4a18ba5efad4316d20\", \"742b76de181ca851dfd0df036a282a3bdee634c61012e687574b7e50216e62e6\", \"16d2e6a72fbb2258cb1dd69359c34b6753eca73c061b1610d7764ec00068c571\", \"a78a544feab74eb6d9ddbe6af6662d012a43cd85b698698f4cbadec9dada824d\", \"d5ad4b8005751bfdfe8301c060e8ab460a2ebd3eb2196112c534e8c44647ba6f\", \"31ad175296a119402b4a4e90bec5a16cad8a85e9eca2f79e3ee3edf745f27fba\", \"15366eddcf79bd76dd0f11fa2fb1f393faec512502f0ca01bb9ab13d54238490\", \"438b0292399649be12f2c42723242d73915a381f8a9c42713b25815c29e57e8b\", \"44ba81e10e40db62f039946b7e0e18ae162d98e95a350b6ed7eedc2cf8df37ba\", \"2ff778bd021f4d83971551126ea532ea215ad30e9b0b3dfc0450a88a0de9781c\", \"6ebf9ca6499f5fbf9b46f4e918990924369359c1191fb62b9026519724ac88cc\", \"20dac8ad2d3873f7779e2add9d89eb19927b5db6c553563edb69a72afe593624\", \"cbff0d7705f6f847b39473baeae6c126a34850685d95956ca07bf09e0ea6ce40\"]);\n  var REPLACED_THEME_PACKAGES = Object.freeze([\"fabfb9cfc1c6f4c9eeeb69fcc4c9bc319f17d5c964624a616bd15b863c18c5aa\", \"db376fc6d5b9b878a2dd9bb6642f5d7a24dd5b226c658801aeead6249bc98094\", \"3589cd781d192c53790071a1775924d4a8ccab648272961a991e6e3bf6034abd\"]);\n  var REPLACED_BACKGROUND_PACKAGES = Object.freeze([\"488b63b7fb2c1d88ddee7bc4a858a09f1a5a7f1271be6f012d612936431cbebc\", \"7aa96fde03bf1a9d1f5d287c63d86f1c11365bf5fb980bfd9d812b76f9543dd5\", \"1ebfbcaa2a4e5a2b3112f37aa0d48ce66b355d4a0934b1ff5310916427555b60\", \"f52fec744b48f472e3db4aa9cbf9e03864d996ba299aed70925d721477fdb2aa\"]);\n  var MERGED_SHANHETU_PACKAGES = Object.freeze([\n    \"39d706d0992ceb1094b2919d4aed0e45d8de6f399ddae918a70d51347fa48bfd\"\n  ]);\n  var REPLACED_SHANHETU_BETA_PACKAGES = Object.freeze([\n    \"d386dd79b9e8035c78ad5485594dec1c1cba8bef0cc64187e377c2993198ab47\",\n    \"7773e829307fb13763ff32f8c492d7f9c85a8dea8ac150faef994f375f5ff6b0\",\n    \"b89e0c4f7155749e1ec287815e7a7c7ce4d743fef76ed5fedfff3dffc2f30429\",\n    \"e829b3fab31272efa82321480df08da52cea24e0982465f23ef8131381b05a05\",\n    \"afe9638d54d21777163b139b060abe9f2b9016596a162c591c2d9bb446f26575\",\n    \"3e9e6d941c7dce854ddf56c7e4fb1491cf7cc504c2eeff68085ff11ab3c88ce0\",\n    \"79ef88fb2c89bef189de46fd2f2bad461a01d1a210371a2d73b1ccd2afc06be6\",\n    \"b478b3de512a37bf06243461777833a1377eff25e22cb8f78fcb055a84893835\",\n    \"d2b7402dedf7a6f7689b62cd6dca325a99027603a1e51fb01f2d588775461529\",\n    \"6a97b76dcc50c01a4497fd7c5d8c7ea154a76aabc391db78197b3212f232d4e6\",\n    \"1995c1abe7cebb66fc9d1d3b889eddf41f418bd54725d7f9cd38e34859662008\",\n    \"e993311d150680de8cabcb2d2e294612fbe030475138a47aedf36a55ac4ad790\"\n  ]);\n\n  // src/core/distribution.js\n  var DEVELOPMENT = typeof __SGS_TOOLBOX_DEVELOPMENT__ !== \"undefined\" && __SGS_TOOLBOX_DEVELOPMENT__;\n  var EDITION = typeof __SGS_TOOLBOX_EDITION__ !== \"undefined\" ? __SGS_TOOLBOX_EDITION__ : DEVELOPMENT ? \"dev\" : \"full\";\n  var UPDATE_MIRROR = true ? \"\" : \"\";\n  var GITHUB_UPDATE_URL = \"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/main\";\n  var DOWNLOAD_UPDATE_URL = \"https://dl.3gs.xyz\";\n  var GITHUB_MARKET_URL = GITHUB_UPDATE_URL + \"/plugins\";\n  var DOWNLOAD_MARKET_URL = DOWNLOAD_UPDATE_URL + \"/plugins\";\n  var OSS_MARKET_URL = \"https://tools.3gs.xyz/sgs-toolbox/market\";\n  var HANGZHOU_MARKET_URL = \"https://chk-sgstools-hangzhou.oss-cn-hangzhou.aliyuncs.com/sgs-toolbox/market\";\n\n  // src/core/market-display.js\n  var servers = [GITHUB_MARKET_URL, HANGZHOU_MARKET_URL, OSS_MARKET_URL];\n  var download = new URL(DOWNLOAD_MARKET_URL).hostname;\n  function marketServerLabel(baseUrl) {\n    if (String(baseUrl).replace(/\\/+$/, \"\") === DOWNLOAD_MARKET_URL) return \"\\u4E0B\\u8F7D\\u670D\\u52A1\\u5668\";\n    if (UPDATE_MIRROR && baseUrl === UPDATE_MIRROR + \"/plugins\") return \"\\u66F4\\u65B0\\u955C\\u50CF\";\n    const index = servers.indexOf(String(baseUrl).replace(/\\/+$/, \"\"));\n    return index < 0 ? \"\\u81EA\\u5B9A\\u4E49\\u670D\\u52A1\\u5668\" : `\\u670D\\u52A1\\u5668 ${index + 1}`;\n  }\n  function userErrorMessage(error) {\n    let message = String((error == null ? void 0 : error.message) ?? error ?? \"\\u64CD\\u4F5C\\u5931\\u8D25\\uFF0C\\u8BF7\\u91CD\\u8BD5\\u3002\");\n    message = message.replace(/(?:https?|wss?):\\/\\/[^\\s<>\"'，。；）)]+/gi, (value) => {\n      try {\n        const host = new URL(value).hostname;\n        if (host === download) return \"\\u4E0B\\u8F7D\\u670D\\u52A1\\u5668\";\n        const index = servers.findIndex((url) => new URL(url).hostname === host);\n        return index < 0 ? \"\\u7F51\\u7EDC\\u5730\\u5740\" : `\\u670D\\u52A1\\u5668 ${index + 1}`;\n      } catch {\n        return \"\\u7F51\\u7EDC\\u5730\\u5740\";\n      }\n    });\n    for (const [index, url] of servers.entries()) {\n      const host = new URL(url).hostname;\n      message = message.split(url).join(`\\u670D\\u52A1\\u5668 ${index + 1}`).split(host).join(`\\u670D\\u52A1\\u5668 ${index + 1}`);\n    }\n    return message.split(download).join(\"\\u4E0B\\u8F7D\\u670D\\u52A1\\u5668\").replace(/(?:https?|wss?):\\/\\/[^\\s<>\"'，。；）)]+/gi, \"\\u7F51\\u7EDC\\u5730\\u5740\").replace(/\\b(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.)+[a-z][a-z0-9-]*(?::\\d+)?\\b/gi, \"\\u7F51\\u7EDC\\u5730\\u5740\").replace(/\\b(?:\\d{1,3}\\.){3}\\d{1,3}(?::\\d+)?\\b/g, \"\\u7F51\\u7EDC\\u5730\\u5740\").replace(/\\[?[a-f0-9]*:(?:[a-f0-9]*:)+[a-f0-9:.]+\\]?(?::\\d+)?/gi, \"\\u7F51\\u7EDC\\u5730\\u5740\");\n  }\n\n  // src/shared/plugin-release-notes.js\n  var validReleaseNotes = (value) => value === void 0 || typeof value === \"string\" && value.trim().length > 0 && value.length <= 2e3 && !/[\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f\\u007f]/.test(value);\n\n  // src/market/client.js\n  var PACKAGE_FORMAT = \"sgs-toolbox-plugin-v1\";\n  var ID = /^[a-z][a-z0-9._-]{0,95}$/;\n  var VERSION = /^\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?(?:\\+[0-9A-Za-z.-]+)?$/;\n  var DIGEST = /^[0-9a-f]{64}$/i;\n  var DEFAULT_MAX_BYTES = 8 * 1024 * 1024;\n  var MarketError = class extends Error {\n    constructor(code, message, details = {}) {\n      super(message, details.cause ? { cause: details.cause } : void 0);\n      this.name = \"MarketError\";\n      this.code = code;\n      if (details.status !== void 0) this.status = details.status;\n    }\n  };\n  function isObject(value) {\n    return value !== null && typeof value === \"object\" && !Array.isArray(value);\n  }\n  function validIdentity(value) {\n    return isObject(value) && typeof value.id === \"string\" && ID.test(value.id) && typeof value.version === \"string\" && value.version.length <= 80 && VERSION.test(value.version);\n  }\n  function validEntry(entry) {\n    return validIdentity(entry) && typeof entry.name === \"string\" && entry.name.trim().length > 0 && typeof entry.description === \"string\" && typeof entry.packageUrl === \"string\" && validReleaseNotes(entry.releaseNotes) && typeof entry.sha256 === \"string\" && DIGEST.test(entry.sha256);\n  }\n  var MarketClient = class {\n    constructor({\n      baseUrl = \"http://127.0.0.1:17321\",\n      fetchImpl = globalThis.fetch,\n      timeoutMs = 1e4,\n      maxBytes = DEFAULT_MAX_BYTES\n    } = {}) {\n      let parsed;\n      try {\n        parsed = new URL(baseUrl);\n      } catch {\n        throw new MarketError(\"INVALID_URL\", \"\\u63D2\\u4EF6\\u5E02\\u573A\\u5730\\u5740\\u65E0\\u6548\\u3002\");\n      }\n      if (!(parsed.protocol === \"https:\" || parsed.protocol === \"http:\" && parsed.hostname === \"127.0.0.1\") || parsed.username || parsed.password || parsed.search || parsed.hash || /%|\\\\/.test(parsed.pathname)) {\n        throw new MarketError(\"INVALID_URL\", \"\\u5E02\\u573A\\u5730\\u5740\\u987B\\u4E3A HTTPS \\u9759\\u6001\\u76EE\\u5F55\\uFF0C\\u6216 HTTP \\u672C\\u673A\\u56DE\\u73AF\\u76EE\\u5F55\\u3002\");\n      }\n      if (typeof fetchImpl !== \"function\") throw new MarketError(\"FETCH_UNAVAILABLE\", \"\\u5F53\\u524D\\u73AF\\u5883\\u6CA1\\u6709\\u53EF\\u7528\\u7684\\u7F51\\u7EDC\\u8BF7\\u6C42\\u63A5\\u53E3\\u3002\");\n      if (!Number.isFinite(timeoutMs) || timeoutMs <= 0 || !Number.isFinite(maxBytes) || maxBytes <= 0) {\n        throw new MarketError(\"INVALID_OPTIONS\", \"\\u5E02\\u573A\\u8D85\\u65F6\\u548C\\u54CD\\u5E94\\u5927\\u5C0F\\u9650\\u5236\\u5FC5\\u987B\\u4E3A\\u6B63\\u6570\\u3002\");\n      }\n      this.baseUrl = parsed.href.replace(/\\/+$/, \"\");\n      this.origin = parsed.origin;\n      this.packagePath = new URL(`${this.baseUrl}/packages/`).pathname;\n      this.fetchImpl = fetchImpl;\n      this.timeoutMs = timeoutMs;\n      this.maxBytes = maxBytes;\n    }\n    resolvePackageUrl(value) {\n      let url;\n      try {\n        url = new URL(value, `${this.baseUrl}/`);\n      } catch {\n        throw new MarketError(\"INVALID_URL\", \"\\u63D2\\u4EF6\\u5305\\u4E0B\\u8F7D\\u5730\\u5740\\u65E0\\u6548\\u3002\");\n      }\n      if (url.origin !== this.origin || url.username || url.password || url.hash || url.search || !url.pathname.startsWith(this.packagePath) || !/^[a-z][a-z0-9._-]{0,95}\\/\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?(?:\\+[0-9A-Za-z.-]+)?\\.json$/.test(url.pathname.slice(this.packagePath.length))) {\n        throw new MarketError(\"ORIGIN_MISMATCH\", \"\\u63D2\\u4EF6\\u5305\\u5FC5\\u987B\\u6765\\u81EA\\u5F53\\u524D\\u9759\\u6001\\u5E02\\u573A\\u7684 packages \\u76EE\\u5F55\\u3002\");\n      }\n      return url.href;\n    }\n    async requestJson(url) {\n      const controller = new AbortController();\n      let timeout;\n      const timedOut = new Promise((_, reject) => {\n        timeout = setTimeout(() => {\n          const error = new MarketError(\"TIMEOUT\", \"\\u8BFB\\u53D6\\u63D2\\u4EF6\\u5E02\\u573A\\u8D85\\u65F6\\uFF0C\\u8BF7\\u68C0\\u67E5\\u7F51\\u7EDC\\u548C\\u6258\\u7BA1\\u5730\\u5740\\u3002\");\n          reject(error);\n          controller.abort(error);\n        }, this.timeoutMs);\n      });\n      const request2 = (async () => {\n        var _a;\n        let response;\n        try {\n          response = await this.fetchImpl(url, {\n            method: \"GET\",\n            credentials: \"omit\",\n            cache: \"no-store\",\n            redirect: \"error\",\n            mode: \"cors\",\n            ...new URL(this.baseUrl).protocol === \"http:\" ? { targetAddressSpace: \"loopback\" } : {},\n            signal: controller.signal\n          });\n        } catch (error) {\n          if (controller.signal.aborted) throw controller.signal.reason;\n          throw new MarketError(\"NETWORK_ERROR\", \"\\u65E0\\u6CD5\\u8BFB\\u53D6\\u63D2\\u4EF6\\u5E02\\u573A\\uFF0C\\u8BF7\\u68C0\\u67E5\\u76EE\\u5F55\\u5730\\u5740\\u3001\\u7F51\\u7EDC\\u53CA\\u6258\\u7BA1\\u7684\\u8DE8\\u57DF\\u914D\\u7F6E\\u3002\", { cause: error });\n        }\n        if (!response || typeof response.text !== \"function\") {\n          throw new MarketError(\"INVALID_RESPONSE\", \"\\u63D2\\u4EF6\\u5E02\\u573A\\u8FD4\\u56DE\\u4E86\\u65E0\\u6548\\u54CD\\u5E94\\u3002\");\n        }\n        if (!response.ok) throw new MarketError(\"HTTP_ERROR\", `\\u63D2\\u4EF6\\u5E02\\u573A\\u8BF7\\u6C42\\u5931\\u8D25\\uFF08HTTP ${response.status}\\uFF09\\u3002`, { status: response.status });\n        if (response.url && response.url !== url) {\n          throw new MarketError(\"ORIGIN_MISMATCH\", \"\\u63D2\\u4EF6\\u5E02\\u573A\\u54CD\\u5E94\\u6765\\u81EA\\u5176\\u4ED6\\u5730\\u5740\\uFF0C\\u5DF2\\u505C\\u6B62\\u8BFB\\u53D6\\u3002\");\n        }\n        const advertisedLength = Number((_a = response.headers) == null ? void 0 : _a.get(\"content-length\"));\n        if (advertisedLength > this.maxBytes) throw new MarketError(\"RESPONSE_TOO_LARGE\", \"\\u63D2\\u4EF6\\u5E02\\u573A\\u54CD\\u5E94\\u8D85\\u8FC7\\u5927\\u5C0F\\u9650\\u5236\\u3002\");\n        let raw;\n        try {\n          raw = await response.text();\n        } catch (error) {\n          if (controller.signal.aborted) throw controller.signal.reason;\n          throw new MarketError(\"NETWORK_ERROR\", \"\\u8BFB\\u53D6\\u63D2\\u4EF6\\u5E02\\u573A\\u54CD\\u5E94\\u5931\\u8D25\\u3002\", { cause: error });\n        }\n        if (new TextEncoder().encode(raw).byteLength > this.maxBytes) {\n          throw new MarketError(\"RESPONSE_TOO_LARGE\", \"\\u63D2\\u4EF6\\u5E02\\u573A\\u54CD\\u5E94\\u8D85\\u8FC7\\u5927\\u5C0F\\u9650\\u5236\\u3002\");\n        }\n        try {\n          return JSON.parse(raw);\n        } catch (error) {\n          throw new MarketError(\"BAD_JSON\", \"\\u63D2\\u4EF6\\u5E02\\u573A\\u54CD\\u5E94\\u4E0D\\u662F\\u6709\\u6548\\u7684 JSON\\u3002\", { cause: error });\n        }\n      })();\n      try {\n        return await Promise.race([request2, timedOut]);\n      } finally {\n        clearTimeout(timeout);\n      }\n    }\n    async health() {\n      await this.getCatalog();\n      return { ok: true, service: \"sgs-toolbox-market\", schemaVersion: 1 };\n    }\n    async getCatalog() {\n      const catalog = await this.requestJson(`${this.baseUrl}/catalog.json`);\n      if (!isObject(catalog) || catalog.schemaVersion !== 1 || !Array.isArray(catalog.plugins)) {\n        throw new MarketError(\"BAD_SCHEMA\", \"\\u63D2\\u4EF6\\u76EE\\u5F55\\u683C\\u5F0F\\u4E0D\\u517C\\u5BB9\\u3002\");\n      }\n      const seen = /* @__PURE__ */ new Set();\n      for (const entry of catalog.plugins) {\n        if (!validEntry(entry)) throw new MarketError(\"BAD_SCHEMA\", \"\\u63D2\\u4EF6\\u76EE\\u5F55\\u5305\\u542B\\u65E0\\u6548\\u6761\\u76EE\\u3002\");\n        const identity = `${entry.id}@${entry.version}`;\n        if (seen.has(identity)) throw new MarketError(\"BAD_SCHEMA\", \"\\u63D2\\u4EF6\\u76EE\\u5F55\\u5305\\u542B\\u91CD\\u590D\\u7248\\u672C\\u3002\");\n        seen.add(identity);\n        this.resolvePackageUrl(entry.packageUrl);\n      }\n      return catalog;\n    }\n    async getPackage(entry) {\n      if (!validEntry(entry)) throw new MarketError(\"BAD_SCHEMA\", \"\\u63D2\\u4EF6\\u76EE\\u5F55\\u6761\\u76EE\\u65E0\\u6548\\u3002\");\n      const pkg = await this.requestJson(this.resolvePackageUrl(entry.packageUrl));\n      if (!isObject(pkg) || pkg.format !== PACKAGE_FORMAT || !validIdentity(pkg.manifest) || typeof pkg.manifest.name !== \"string\" || !pkg.manifest.name.trim() || !validReleaseNotes(pkg.manifest.releaseNotes) || !Number.isInteger(pkg.manifest.apiVersion) || pkg.manifest.apiVersion < 1 || !Array.isArray(pkg.manifest.categories) || pkg.manifest.categories.some((v) => typeof v !== \"string\") || typeof pkg.code !== \"string\" || !pkg.code.trim() || typeof pkg.sha256 !== \"string\" || !DIGEST.test(pkg.sha256)) {\n        throw new MarketError(\"BAD_SCHEMA\", \"\\u63D2\\u4EF6\\u5305\\u683C\\u5F0F\\u65E0\\u6548\\u3002\");\n      }\n      if (pkg.manifest.id !== entry.id || pkg.manifest.version !== entry.version) {\n        throw new MarketError(\"PACKAGE_ID_MISMATCH\", \"\\u63D2\\u4EF6\\u5305\\u8EAB\\u4EFD\\u6216\\u7248\\u672C\\u4E0E\\u76EE\\u5F55\\u4E0D\\u4E00\\u81F4\\u3002\");\n      }\n      if (pkg.sha256.toLowerCase() !== entry.sha256.toLowerCase()) {\n        throw new MarketError(\"CATALOG_DIGEST_MISMATCH\", \"\\u63D2\\u4EF6\\u5305\\u6458\\u8981\\u4E0E\\u76EE\\u5F55\\u4E0D\\u4E00\\u81F4\\uFF0C\\u8BF7\\u5237\\u65B0\\u5E02\\u573A\\u76EE\\u5F55\\u540E\\u91CD\\u8BD5\\u3002\");\n      }\n      if (entry.releaseNotes !== void 0 && entry.releaseNotes !== pkg.manifest.releaseNotes) {\n        throw new MarketError(\"RELEASE_NOTES_MISMATCH\", \"\\u63D2\\u4EF6\\u66F4\\u65B0\\u5185\\u5BB9\\u4E0E\\u76EE\\u5F55\\u4E0D\\u4E00\\u81F4\\uFF0C\\u8BF7\\u5237\\u65B0\\u5E02\\u573A\\u76EE\\u5F55\\u540E\\u91CD\\u8BD5\\u3002\");\n      }\n      return pkg;\n    }\n  };\n\n  // src/ui/plugin-icons.js\n  var icon = (...paths) => Object.freeze({ paths: Object.freeze(paths) });\n  var CARDS_ICON = /* @__PURE__ */ icon(\n    \"M9 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z\",\n    \"M4 5 2 6l2 14M14 7l3 5-3 5-3-5Z\"\n  );\n  var SHANHETU_ICON = /* @__PURE__ */ icon(\n    \"M3 5 9 3l6 2 6-2v16l-6 2-6-2-6 2Z\",\n    \"M6 12 10 7l4 5 3-3 2 3\",\n    \"M6 16c3-3 7 3 12-1\"\n  );\n  var DAILY_REWARDS_ICON = /* @__PURE__ */ icon(\n    \"M3 8h18v4H3ZM5 12v9h14v-9M12 8v13\",\n    \"M12 8H8a3 3 0 1 1 3-3ZM12 8h4a3 3 0 1 0-3-3Z\"\n  );\n  var EFFECTS_ICON = /* @__PURE__ */ icon(\n    \"M9 5 11 2l2.5 7.5L21 12l-4 1.5M14.5 16 12 22l-2.5-7.5L2 12l5-2\",\n    \"M3 3 21 21M19 3v4M17 5h4\"\n  );\n  var SKINS_ICON = /* @__PURE__ */ icon(\n    \"M8 3 12 5l4-2 6 5-4 4-2-2v11H8V10l-2 2-4-4Z\",\n    \"M8 3l8 9M16 3l-6 7M8 16h8\"\n  );\n  var THEMES_ICON = /* @__PURE__ */ icon(\n    \"M12 21 2 8a16 16 0 0 1 20 0Z\",\n    \"M12 21 7 5.3M12 21V4.5M12 21 17 5.3\",\n    \"M10 19a3 3 0 0 1 4 0\"\n  );\n  var TOOLBOX_ICON = /* @__PURE__ */ icon(\n    \"M3 7h18v13H3ZM8 7V4h8v3M3 12h6M15 12h6\",\n    \"M12 9l3 3-3 3-3-3Z\"\n  );\n\n  // src/ui/icons.js\n  var markup = Object.freeze({\n    cards: CARDS_ICON,\n    gift: DAILY_REWARDS_ICON,\n    effects: EFFECTS_ICON,\n    skins: SKINS_ICON,\n    palette: THEMES_ICON,\n    typography: '<path d=\"M3 19 9 5l6 14M5 14h8M16 9h6M19 9v10M16 19h6\"/>',\n    toolbox: TOOLBOX_ICON,\n    map: SHANHETU_ICON,\n    tools: '<rect x=\"3\" y=\"7\" width=\"18\" height=\"14\" rx=\"3\"/><path d=\"M8 7V4h8v3M3 12h18M10 11v3h4v-3\"/>',\n    settings: '<path d=\"M12 3l2 3 4-1 1 4 3 3-3 3-1 4-4-1-2 3-2-3-4 1-1-4-3-3 3-3 1-4 4 1z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>',\n    info: '<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 10v7M12 6v1\"/>',\n    search: '<circle cx=\"10.5\" cy=\"10.5\" r=\"5.5\"/><path d=\"m15 15 4.5 4.5\"/>',\n    package: '<path d=\"m12 3 9 5v9l-9 5-9-5V8zM3 8l9 5 9-5M12 13v9M7 5l10 5v4\"/>',\n    automation: '<path d=\"M13 2L4 14h7l-1 8 10-13h-7z\"/>',\n    refresh: '<path d=\"M20 8a8 8 0 1 0 0 8M20 3v5h-5\"/>',\n    reset: '<path d=\"M8 4 3 9l5 5M3 9h10a6 6 0 0 1 0 12\"/>',\n    close: '<path d=\"m6 6 12 12M6 18 18 6\"/>',\n    camera: '<path d=\"M8 6.5 9.5 4h5L16 6.5h3.5a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2v-10a2 2 0 0 1 2-2Z\"/><circle cx=\"12\" cy=\"13\" r=\"3.5\"/><path d=\"M18 10h.01\"/>',\n    expand: '<path d=\"M14 4h6v6m0-6-6.5 6.5M10 20H4v-6m0 6 6.5-6.5\"/>',\n    collapse: '<path d=\"M5 12h14\"/>',\n    chevron: '<path d=\"m6 9 6 6 6-6\"/>',\n    save: '<path d=\"M5 3h12l4 4v14H3V3zM7 3v6h10V3M7 21v-8h10v8\"/>',\n    download: '<path d=\"M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5\"/>',\n    arrowUp: '<path d=\"M12 20V4m-6 6 6-6 6 6\"/>',\n    arrowDown: '<path d=\"M12 4v16m-6-6 6 6 6-6\"/>',\n    pointer: '<path d=\"m5 3 14 9-7 1-3 7z\"/>',\n    clipboard: '<path d=\"M9 5H5v16h14V5h-4M9 3h6v4H9zM8 12h8M8 16h6\"/>',\n    share: '<circle cx=\"6\" cy=\"12\" r=\"3\"/><circle cx=\"18\" cy=\"5\" r=\"3\"/><circle cx=\"18\" cy=\"19\" r=\"3\"/><path d=\"m9 10 6-4M9 14l6 4\"/>',\n    play: '<path d=\"m8 5 11 7-11 7z\"/>',\n    pause: '<path d=\"M8 5v14M16 5v14\"/>',\n    trash: '<path d=\"M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7\"/>',\n    update: '<path d=\"M12 16V3m-5 5 5-5 5 5M4 16v5h16v-5\"/>',\n    check: '<path d=\"m5 12 4 4L19 6\"/>',\n    alert: '<path d=\"m12 3 10 18H2zM12 9v5M12 17v1\"/>'\n  });\n  var aliases = Object.freeze({ game: \"cards\", manage: \"settings\", reload: \"refresh\", rollback: \"reset\" });\n  var ICON_NAMES = Object.freeze([...Object.keys(markup), ...Object.keys(aliases)]);\n  function isIconSpec(value) {\n    if (typeof value === \"string\") return Object.prototype.hasOwnProperty.call(markup, value) || Object.prototype.hasOwnProperty.call(aliases, value);\n    return value !== null && typeof value === \"object\" && !Array.isArray(value) && Object.keys(value).length === 1 && Array.isArray(value.paths) && value.paths.length >= 1 && value.paths.length <= 8 && value.paths.every((path) => typeof path === \"string\" && path.length <= 1024 && /^[Mm][\\s\\d.,+\\-eEMmLlHhVvCcSsQqTtAaZz]+$/.test(path) && /\\d/.test(path));\n  }\n  function createIcon(doc, value = \"package\", className = \"sgs-line-icon\") {\n    const spec = isIconSpec(value) ? value : \"package\", icon2 = doc.createElementNS(\"http://www.w3.org/2000/svg\", \"svg\");\n    icon2.setAttribute(\"viewBox\", \"0 0 24 24\");\n    icon2.setAttribute(\"class\", className);\n    icon2.setAttribute(\"aria-hidden\", \"true\");\n    icon2.setAttribute(\"focusable\", \"false\");\n    icon2.setAttribute(\"fill\", \"none\");\n    icon2.setAttribute(\"stroke\", \"currentColor\");\n    icon2.setAttribute(\"stroke-width\", \"1.5\");\n    icon2.setAttribute(\"stroke-linecap\", \"round\");\n    icon2.setAttribute(\"stroke-linejoin\", \"round\");\n    icon2.dataset.icon = typeof spec === \"string\" ? spec : \"custom\";\n    const shape = typeof spec === \"string\" ? markup[aliases[spec] || spec] : spec;\n    if (typeof shape === \"string\") icon2.innerHTML = shape;\n    else for (const d of shape.paths) {\n      const path = doc.createElementNS(\"http://www.w3.org/2000/svg\", \"path\");\n      path.setAttribute(\"d\", d);\n      icon2.append(path);\n    }\n    return icon2;\n  }\n\n  // src/core/plugin-contract.js\n  var DEFAULT_PLUGIN_PRIORITY = 32768;\n  var PANEL_CATEGORIES = Object.freeze([\"game\", \"automation\", \"tools\", \"manage\", \"info\", \"appearance\"]);\n  var localId = /^[a-z][a-z0-9.-]{0,63}$/;\n  var stableVersion = /^(0|[1-9]\\d*)\\.(0|[1-9]\\d*)\\.(0|[1-9]\\d*)$/;\n  var validPriority = (value) => Number.isInteger(value) && value >= 0 && value <= 65535;\n  function requirePriority(value) {\n    if (!validPriority(value)) throw new Error(\"\\u6392\\u5E8F\\u4F18\\u5148\\u7EA7\\u5FC5\\u987B\\u662F 0\\u201365535 \\u7684\\u6574\\u6570\\u3002\");\n  }\n  var text = (value, max) => typeof value === \"string\" && value.trim().length > 0 && value.length <= max && !/[\\r\\n\\u0000-\\u001f]/.test(value);\n  function compareVersions(left, right) {\n    const a = left.split(\".\").map(BigInt), b = right.split(\".\").map(BigInt);\n    for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1;\n    return 0;\n  }\n  function validatePluginPresentation(manifest, { requireContract = false, checkCompatibility = true } = {}) {\n    var _a;\n    const m = manifest;\n    if (!m || typeof m !== \"object\" || Array.isArray(m)) throw new Error(\"\\u63D2\\u4EF6\\u6E05\\u5355\\u65E0\\u6548\\u3002\");\n    if (requireContract && m.contractVersion !== 1) throw new Error(\"\\u65B0\\u63D2\\u4EF6\\u5FC5\\u987B\\u58F0\\u660E contractVersion: 1 \\u5E76\\u9075\\u5B88\\u63D2\\u4EF6\\u5F00\\u53D1\\u89C4\\u8303\\u3002\");\n    if (m.contractVersion !== void 0 && m.contractVersion !== 1) throw new Error(\"\\u4E0D\\u652F\\u6301\\u6B64\\u63D2\\u4EF6\\u5F00\\u53D1\\u7EA6\\u5B9A\\u7248\\u672C\\u3002\");\n    if (!Array.isArray(m.categories) || m.categories.some((c) => !PANEL_CATEGORIES.includes(c)) || new Set(m.categories).size !== m.categories.length) throw new Error(\"\\u63D2\\u4EF6\\u5206\\u7C7B\\u65E0\\u6548\\u6216\\u91CD\\u590D\\u3002\");\n    if (m.journalEvents !== void 0 && (!Array.isArray(m.journalEvents) || m.journalEvents.length > 128 || [...m.journalEvents].some((type) => typeof type !== \"string\" || !/^[a-z][a-z0-9_:-]{0,63}$/i.test(type)) || new Set(m.journalEvents).size !== m.journalEvents.length)) throw new Error(\"\\u724C\\u5C40\\u4E8B\\u4EF6\\u8BA2\\u9605\\u5FC5\\u987B\\u662F\\u4E0D\\u91CD\\u590D\\u7684\\u4E8B\\u4EF6\\u540D\\u79F0\\u6570\\u7EC4\\u3002\");\n    if (m.dependencies !== void 0 && (!Array.isArray(m.dependencies) || m.dependencies.length > 64 || m.dependencies.some((id) => typeof id !== \"string\" || !localId.test(id) || id === m.id) || new Set(m.dependencies).size !== m.dependencies.length)) throw new Error(\"\\u524D\\u7F6E\\u63D2\\u4EF6\\u5FC5\\u987B\\u662F\\u4E0D\\u91CD\\u590D\\u7684\\u63D2\\u4EF6 ID \\u6570\\u7EC4\\uFF0C\\u4E14\\u4E0D\\u80FD\\u4F9D\\u8D56\\u81EA\\u8EAB\\u3002\");\n    if (((_a = m.dependencies) == null ? void 0 : _a.length) && (!stableVersion.test(m.minCoreVersion || \"\") || compareVersions(m.minCoreVersion, \"0.5.62\") < 0)) throw new Error(\"\\u524D\\u7F6E\\u63D2\\u4EF6\\u529F\\u80FD\\u8981\\u6C42 minCoreVersion \\u81F3\\u5C11\\u4E3A 0.5.62\\u3002\");\n    const strict = m.contractVersion === 1;\n    if (strict && !text(m.name, 48)) throw new Error(\"\\u63D2\\u4EF6\\u540D\\u79F0\\u5FC5\\u987B\\u662F 1\\u201348 \\u5B57\\u7684\\u5355\\u884C\\u6587\\u5B57\\u3002\");\n    if ((strict || m.description !== void 0) && !text(m.description, 160)) throw new Error(\"\\u63D2\\u4EF6\\u7B80\\u4ECB\\u5FC5\\u987B\\u662F 1\\u2013160 \\u5B57\\u7684\\u5355\\u884C\\u6587\\u5B57\\u3002\");\n    if (!validReleaseNotes(m.releaseNotes)) throw new Error(\"\\u63D2\\u4EF6\\u66F4\\u65B0\\u5185\\u5BB9\\u987B\\u4E3A 1\\u20132000 \\u5B57\\u7684\\u975E\\u7A7A\\u7EAF\\u6587\\u672C\\uFF0C\\u53EF\\u5206\\u884C\\u3002\");\n    if ((strict || m.icon !== void 0) && !isIconSpec(m.icon)) throw new Error(\"\\u63D2\\u4EF6\\u56FE\\u6807\\u5FC5\\u987B\\u662F\\u516C\\u5171\\u56FE\\u6807\\u540D\\u6216\\u5408\\u6CD5\\u7684 24\\xD724 \\u5355\\u8272\\u8DEF\\u5F84\\u3002\");\n    if (strict || m.priority !== void 0) requirePriority(m.priority);\n    if (strict || m.minCoreVersion !== void 0) {\n      if (typeof m.minCoreVersion !== \"string\" || m.minCoreVersion.length > 48 || !stableVersion.test(m.minCoreVersion)) throw new Error(\"minCoreVersion \\u5FC5\\u987B\\u662F x.y.z \\u683C\\u5F0F\\u7684\\u7A33\\u5B9A\\u6838\\u5FC3\\u7248\\u672C\\u3002\");\n      if (strict && compareVersions(m.minCoreVersion, \"0.5.0\") < 0) throw new Error(\"\\u63D2\\u4EF6\\u5F00\\u53D1\\u7EA6\\u5B9A v1 \\u8981\\u6C42 minCoreVersion \\u81F3\\u5C11\\u4E3A 0.5.0\\u3002\");\n      if (checkCompatibility && compareVersions(m.minCoreVersion, CORE_VERSION) > 0) throw new Error(`\\u63D2\\u4EF6\\u9700\\u8981\\u6838\\u5FC3 ${m.minCoreVersion} \\u6216\\u66F4\\u65B0\\u7248\\u672C\\uFF0C\\u5F53\\u524D\\u4E3A ${CORE_VERSION}\\u3002`);\n    }\n    return m;\n  }\n  var ascii = (a, b) => a < b ? -1 : a > b ? 1 : 0;\n  var priority = (value) => validPriority(value) ? value : DEFAULT_PLUGIN_PRIORITY;\n  function comparePluginOrder(a, b) {\n    return priority(a.priority) - priority(b.priority) || ascii(String(a.id), String(b.id)) || ascii(String(a.version || \"\"), String(b.version || \"\"));\n  }\n\n  // src/core/packages.js\n  var PACKAGE_FORMAT2 = \"sgs-toolbox-plugin-v1\";\n  function canonical(value) {\n    if (Array.isArray(value)) return \"[\" + value.map(canonical).join(\",\") + \"]\";\n    if (value && typeof value === \"object\") return \"{\" + Object.keys(value).sort().map((k) => JSON.stringify(k) + \":\" + canonical(value[k])).join(\",\") + \"}\";\n    return JSON.stringify(value);\n  }\n  async function packageDigest(manifest, code, cryptoImpl = globalThis.crypto) {\n    const bytes = new TextEncoder().encode(canonical(manifest) + \"\\n\" + code);\n    return Array.from(new Uint8Array(await cryptoImpl.subtle.digest(\"SHA-256\", bytes)), (b) => b.toString(16).padStart(2, \"0\")).join(\"\");\n  }\n  function validateManifest(m, options) {\n    if (!m || !/^[a-z][a-z0-9.-]{0,63}$/.test(m.id) || typeof m.name !== \"string\" || !m.name.trim() || !/^\\d+\\.\\d+\\.\\d+(?:-[a-zA-Z0-9.-]+)?$/.test(m.version)) throw new Error(\"\\u63D2\\u4EF6\\u540D\\u79F0\\u3001ID \\u6216\\u7248\\u672C\\u65E0\\u6548\\u3002\");\n    if (m.apiVersion !== 1) throw new Error(\"\\u63D2\\u4EF6\\u9700\\u8981\\u4E0D\\u517C\\u5BB9\\u7684\\u6838\\u5FC3 API\\u3002\");\n    validatePluginPresentation(m, options);\n  }\n  async function verifyPackage(pkg, options) {\n    if ((pkg == null ? void 0 : pkg.format) !== PACKAGE_FORMAT2 || typeof pkg.code !== \"string\" || pkg.code.length > 10 * 1024 * 1024) throw new Error(\"\\u63D2\\u4EF6\\u5305\\u683C\\u5F0F\\u4E0D\\u6B63\\u786E\\u6216\\u8D85\\u8FC7 10 MB\\u3002\");\n    validateManifest(pkg.manifest, options);\n    if (await packageDigest(pkg.manifest, pkg.code) !== String(pkg.sha256).toLowerCase()) throw new Error(\"\\u63D2\\u4EF6\\u5305\\u6821\\u9A8C\\u5931\\u8D25\\uFF0C\\u6587\\u4EF6\\u53EF\\u80FD\\u635F\\u574F\\u3002\");\n    return pkg;\n  }\n\n  // src/core/market-connection.js\n  var PublicMarketClient = class {\n    constructor(fetchImpl, { sources = [GITHUB_MARKET_URL, DOWNLOAD_MARKET_URL], mirror = \"\", session = {}, probeTimeoutMs = 2500, ...options } = {}) {\n      if (mirror) sources = [mirror, ...sources];\n      this.clients = sources.map((baseUrl) => new MarketClient({ ...options, baseUrl, fetchImpl }));\n      this.active = this.clients[0];\n      this.session = session;\n      this.mirror = mirror;\n      this.probeTimeoutMs = probeTimeoutMs;\n      this.fetchImpl = fetchImpl;\n      this.options = options;\n    }\n    get baseUrl() {\n      return this.active.baseUrl;\n    }\n    start() {\n      return this.session.probe ||= (async () => {\n        for (const client of this.clients.filter((client2) => [this.mirror, GITHUB_MARKET_URL].includes(client2.baseUrl))) {\n          try {\n            await new MarketClient({\n              ...this.options,\n              baseUrl: client.baseUrl,\n              fetchImpl: this.fetchImpl,\n              timeoutMs: Math.min(this.probeTimeoutMs, this.options.timeoutMs || this.probeTimeoutMs)\n            }).getCatalog();\n            return;\n          } catch {\n            this.markUnavailable(client);\n          }\n        }\n      })();\n    }\n    markUnavailable(client) {\n      if (client.baseUrl === GITHUB_MARKET_URL) this.session.githubPoor = true;\n      if (client.baseUrl === this.mirror) this.session.mirrorPoor = true;\n    }\n    eligible() {\n      return this.clients.filter((client) => !(this.session.githubPoor && client.baseUrl === GITHUB_MARKET_URL) && !(this.session.mirrorPoor && client.baseUrl === this.mirror));\n    }\n    async attempt(clients, action) {\n      const failures = [];\n      for (const client of clients) {\n        try {\n          const result = await action(client);\n          this.active = client;\n          return result;\n        } catch (error) {\n          this.markUnavailable(client);\n          failures.push(`${marketServerLabel(client.baseUrl)}\\uFF1A${userErrorMessage(error)}`);\n        }\n      }\n      throw new Error(\"\\u63D2\\u4EF6\\u5E02\\u573A\\u6682\\u65F6\\u65E0\\u6CD5\\u8FDE\\u63A5\\uFF0C\\u8BF7\\u7A0D\\u540E\\u91CD\\u8BD5\\u3002\\n\" + failures.join(\"\\n\"));\n    }\n    async getCatalog() {\n      await this.session.probe;\n      return this.attempt(this.eligible(), (client) => client.getCatalog());\n    }\n    async health() {\n      await this.getCatalog();\n      return { ok: true, service: \"sgs-toolbox-market\", schemaVersion: 1 };\n    }\n    async getPackage(entry) {\n      await this.session.probe;\n      const source = this.clients.find((client) => {\n        try {\n          client.resolvePackageUrl(entry.packageUrl);\n          return true;\n        } catch {\n          return false;\n        }\n      });\n      if (!source) return Promise.reject(new Error(\"\\u63D2\\u4EF6\\u5305\\u5FC5\\u987B\\u6765\\u81EA\\u53D1\\u5E03\\u76EE\\u5F55\\u7684 packages \\u76EE\\u5F55\\u3002\"));\n      const path = source.resolvePackageUrl(entry.packageUrl).slice(source.baseUrl.length + 1);\n      const order = this.eligible();\n      return this.attempt(order, async (client) => verifyPackage(await client.getPackage({ ...entry, packageUrl: path })));\n    }\n  };\n\n  // src/core/feedback.js\n  var FEEDBACK_URL = \"https://redeem.3gs.xyz/feedback\";\n  var TOKEN = /^[a-f0-9]{64}$/;\n  function feedbackAccountId(value) {\n    return typeof value === \"string\" && /^[1-9][0-9]{0,31}$/.test(value) ? value : \"\";\n  }\n  function feedbackRandomId(win, size) {\n    return Array.from(win.crypto.getRandomValues(new Uint8Array(size)), (byte) => byte.toString(16).padStart(2, \"0\")).join(\"\");\n  }\n  async function postFeedback(win, scope, path, data, controller = new win.AbortController()) {\n    const timeout = win.setTimeout(() => controller.abort(), 1e4);\n    const release = scope.add(() => {\n      win.clearTimeout(timeout);\n      controller.abort();\n    });\n    try {\n      const response = await win.fetch(FEEDBACK_URL + path, {\n        method: \"POST\",\n        headers: { \"Content-Type\": \"application/json\" },\n        body: JSON.stringify(data),\n        credentials: \"omit\",\n        redirect: \"error\",\n        referrerPolicy: \"no-referrer\",\n        signal: controller.signal\n      });\n      return { status: response.status, body: response.ok ? await response.json() : null };\n    } finally {\n      release();\n    }\n  }\n  function createFeedbackInbox({\n    win,\n    settings,\n    scope,\n    getAccount,\n    onChange,\n    onUnread,\n    storage = settings.namespace(\"feedback-inbox\"),\n    post = (path, data, controller) => postFeedback(win, scope, path, data, controller)\n  }) {\n    const currentAccount = () => {\n      var _a;\n      return feedbackAccountId((_a = getAccount()) == null ? void 0 : _a.id);\n    };\n    const readToken = async (key, account) => {\n      const token = await storage.get(`token:${key}`, null, account);\n      return typeof token === \"string\" && TOKEN.test(token) ? token : null;\n    };\n    const receipts = /* @__PURE__ */ new Map();\n    const received = async (key, account) => {\n      const saved = await storage.get(`seen:${key}`, 0, account);\n      return Math.max(receipts.get(key) ?? 0, Number.isSafeInteger(saved) ? saved : 0);\n    };\n    let session;\n    async function load(entry) {\n      entry.request = new win.AbortController();\n      try {\n        const mailboxes = await Promise.all([entry.account, \"guest\"].map(async (key) => ({ key, token: await readToken(key, entry.account) })));\n        if (scope.closed || entry !== session || currentAccount() !== entry.account) return;\n        entry.mailboxes = mailboxes.filter(({ token }) => token);\n        if (!entry.mailboxes.length) return;\n        const confirmed = await Promise.all(entry.mailboxes.map(({ key }) => received(key, entry.account)));\n        if (scope.closed || entry !== session || currentAccount() !== entry.account) return;\n        const { status, body } = await post(\"/replies\", { tokens: entry.mailboxes.map(({ token }) => token), received: confirmed }, entry.request);\n        if (scope.closed || entry !== session || currentAccount() !== entry.account) return;\n        if (status !== 200 || !Array.isArray(body == null ? void 0 : body.items)) return;\n        const latest = confirmed.slice();\n        const items = body.items.filter((item) => {\n          const slot = item == null ? void 0 : item.mailbox;\n          if (!Number.isInteger(slot) || !entry.mailboxes[slot] || !Number.isSafeInteger(item.sequence) || item.sequence <= confirmed[slot] || !Number.isSafeInteger(item.repliedAt) || item.repliedAt <= 0 || item.repliedAt > 864e10 || typeof item.reply !== \"string\" || !item.reply.length || typeof item.message !== \"string\") return false;\n          latest[slot] = Math.max(latest[slot], item.sequence);\n          return true;\n        });\n        entry.mailboxes.forEach(({ key }, index) => {\n          if (latest[index] === confirmed[index]) return;\n          receipts.set(key, latest[index]);\n          try {\n            void Promise.resolve(storage.set(`seen:${key}`, latest[index], entry.account)).catch(() => {\n            });\n          } catch {\n          }\n        });\n        entry.items = items;\n        entry.unread = items.length > 0;\n        onChange(entry);\n        if (entry.unread) onUnread();\n      } catch {\n      } finally {\n        entry.request = null;\n      }\n    }\n    function check(ready = true) {\n      var _a;\n      if (scope.closed) return;\n      const account = ready ? currentAccount() : \"\";\n      if ((session == null ? void 0 : session.account) === account) return;\n      (_a = session == null ? void 0 : session.request) == null ? void 0 : _a.abort();\n      session = { account, items: [], unread: false, mailboxes: [] };\n      onChange(session);\n      if (account) void load(session);\n    }\n    return {\n      check,\n      async tokenFor(account) {\n        const key = account || \"guest\";\n        try {\n          const token = await readToken(key, account || \"\");\n          if (token) return token;\n          await storage.set(`token:${key}`, feedbackRandomId(win, 32), account || \"\");\n          return await readToken(key, account || \"\");\n        } catch {\n          return null;\n        }\n      },\n      markRead() {\n        if (!(session == null ? void 0 : session.unread) || currentAccount() !== session.account) return;\n        session.unread = false;\n        onChange(session);\n      }\n    };\n  }\n\n  // src/core/resources.js\n  var ResourceScope = class {\n    constructor() {\n      this.controller = new AbortController();\n      this.signal = this.controller.signal;\n      this.cleanups = [];\n      this.closed = false;\n    }\n    add(fn) {\n      if (typeof fn !== \"function\") return fn;\n      if (this.closed) {\n        fn();\n        return () => {\n        };\n      }\n      let alive = true;\n      const release = () => {\n        if (!alive) return;\n        alive = false;\n        const index = this.cleanups.indexOf(release);\n        if (index >= 0) this.cleanups.splice(index, 1);\n        return fn();\n      };\n      this.cleanups.push(release);\n      return release;\n    }\n    listen(target, type, fn, options) {\n      target.addEventListener(type, fn, options);\n      return this.add(() => target.removeEventListener(type, fn, options));\n    }\n    timeout(fn, ms) {\n      let release;\n      const id = setTimeout(() => {\n        release();\n        if (!this.closed) fn();\n      }, ms);\n      release = this.add(() => clearTimeout(id));\n      return id;\n    }\n    interval(fn, ms) {\n      const id = setInterval(() => {\n        if (!this.closed) fn();\n      }, ms);\n      this.add(() => clearInterval(id));\n      return id;\n    }\n    patch(target, key, factory) {\n      const own = Object.getOwnPropertyDescriptor(target, key), original = target[key];\n      const changed = factory(original), scope = this;\n      const wrapper = function(...args) {\n        return Reflect.apply(scope.closed ? original : changed, this, args);\n      };\n      target[key] = wrapper;\n      return this.add(() => {\n        if (target[key] !== wrapper) return;\n        if (own) Object.defineProperty(target, key, own);\n        else delete target[key];\n      });\n    }\n    dispose() {\n      if (this.closed) return;\n      this.closed = true;\n      this.controller.abort();\n      const errors = [];\n      for (const fn of [...this.cleanups].reverse()) {\n        try {\n          fn();\n        } catch (e) {\n          errors.push(e);\n        }\n      }\n      return errors;\n    }\n  };\n\n  // src/market/updates.js\n  var numeric = (a, b) => {\n    a = a.replace(/^0+(?=\\d)/, \"\");\n    b = b.replace(/^0+(?=\\d)/, \"\");\n    return Math.sign(a.length - b.length) || (a === b ? 0 : a > b ? 1 : -1);\n  };\n  function parse(version) {\n    var _a;\n    const match = /^(\\d+)\\.(\\d+)\\.(\\d+)(?:-([0-9A-Za-z-]+(?:\\.[0-9A-Za-z-]+)*))?(?:\\+[0-9A-Za-z-]+(?:\\.[0-9A-Za-z-]+)*)?$/.exec(version);\n    return match && { core: match.slice(1, 4), pre: ((_a = match[4]) == null ? void 0 : _a.split(\".\")) || [] };\n  }\n  function compareVersions2(a, b) {\n    const left = parse(a), right = parse(b);\n    if (!left || !right) throw new Error(\"\\u63D2\\u4EF6\\u7248\\u672C\\u683C\\u5F0F\\u65E0\\u6548\\u3002\");\n    for (let i = 0; i < 3; i++) {\n      const order = numeric(left.core[i], right.core[i]);\n      if (order) return order;\n    }\n    if (!left.pre.length || !right.pre.length) return Math.sign(right.pre.length) - Math.sign(left.pre.length);\n    for (let i = 0; i < Math.max(left.pre.length, right.pre.length); i++) {\n      const x = left.pre[i], y = right.pre[i];\n      if (x === void 0 || y === void 0) return x === void 0 ? -1 : 1;\n      if (x === y) continue;\n      const xn = /^\\d+$/.test(x), yn = /^\\d+$/.test(y);\n      const order = xn && yn ? numeric(x, y) : xn !== yn ? xn ? -1 : 1 : x > y ? 1 : -1;\n      if (order) return order;\n    }\n    return 0;\n  }\n  function findPluginUpdates(installed, entries) {\n    const latest = /* @__PURE__ */ new Map();\n    for (const entry of entries) {\n      if (!/^\\d+\\.\\d+\\.\\d+$/.test(entry.version)) continue;\n      const previous = latest.get(entry.id);\n      if (!previous || compareVersions2(entry.version, previous.version) > 0) latest.set(entry.id, entry);\n    }\n    return installed.map((plugin) => {\n      const entry = latest.get(plugin.id);\n      const order = entry ? compareVersions2(entry.version, plugin.version) : null;\n      return { id: plugin.id, entry, status: order === null ? \"unavailable\" : order > 0 ? \"update\" : order < 0 ? \"newer\" : \"current\" };\n    });\n  }\n\n  // src/ui/controls.js\n  var CONTROL_STYLES = `\n/* Keep both states visible before the microclient's theme compatibility pass. */\ninput.sgs-switch[type=checkbox]{appearance:none;-webkit-appearance:none;position:relative;display:inline-block;flex:0 0 30px;width:30px;height:18px;min-width:30px;margin:0;padding:0;border:1px solid var(--sgs-border,#665b42);border-radius:12px;background-color:var(--sgs-bg,#201e1a);background-image:linear-gradient(transparent,var(--sgs-surface,#2c2922));box-shadow:inset 0 1px 3px #0004;vertical-align:middle;cursor:pointer;transition:background-color .16s,border-color .16s}\ninput.sgs-switch[type=checkbox]::before{content:'';position:absolute;top:3px;left:3px;width:10px;height:10px;border-radius:50%;background-color:var(--sgs-muted,#b7aa8c);background-image:linear-gradient(#fff2,transparent);box-shadow:0 1px 2px #0005;transition:transform .16s,background-color .16s}\ninput.sgs-switch[type=checkbox]:checked{background-color:var(--sgs-accent,#dbba70);background-image:linear-gradient(#fff1,var(--sgs-accent,#dbba70));border-color:var(--sgs-accent,#dbba70)}\ninput.sgs-switch[type=checkbox]:checked::before{transform:translateX(12px);background-color:var(--sgs-bg,#201e1a)}\ninput.sgs-switch[type=checkbox]:focus-visible{outline:1px solid var(--sgs-accent,#dbba70);outline-offset:2px}input.sgs-switch:disabled{opacity:.4;cursor:not-allowed}\nselect.sgs-select,input.sgs-input{box-sizing:border-box;min-width:0;max-width:100%;height:32px;border:1px solid color-mix(in srgb,var(--sgs-border,#665b42) 65%,transparent);border-radius:7px;background-color:var(--sgs-bg,#201e1a);box-shadow:inset 0 1px 3px #0003;color:var(--sgs-text,#eee3cc);font:12px/1.4 var(--sgs-font,sans-serif)}\nselect.sgs-select{appearance:none;-webkit-appearance:none;padding:5px 27px 5px 9px;background-image:linear-gradient(45deg,transparent 50%,var(--sgs-muted,#b7aa8c) 50%),linear-gradient(135deg,var(--sgs-muted,#b7aa8c) 50%,transparent 50%);background-repeat:no-repeat;background-size:4px 4px;background-position:right 13px center,right 9px center;cursor:pointer;text-overflow:ellipsis}\nselect.sgs-select option{background:var(--sgs-bg,#201e1a);color:var(--sgs-text,#eee3cc)}input.sgs-input{padding:5px 9px}\nselect.sgs-select:focus-visible,input.sgs-input:focus-visible{outline:1px solid var(--sgs-accent,#dbba70);outline-offset:1px;border-color:var(--sgs-accent,#dbba70)}\n.sgs-fold>summary{display:flex;align-items:center;gap:8px;list-style:none;cursor:pointer;user-select:none;padding:10px 0;color:var(--sgs-muted,#b7aa8c);font-size:12px}.sgs-fold>summary::-webkit-details-marker{display:none}.sgs-fold>summary::after{content:'';width:5px;height:5px;margin-left:auto;margin-right:3px;border-right:1.5px solid currentColor;border-bottom:1.5px solid currentColor;transform:rotate(45deg);transition:transform .16s}.sgs-fold[open]>summary{color:var(--sgs-accent,#dbba70)}.sgs-fold[open]>summary::after{transform:rotate(225deg)}.sgs-fold>summary:focus-visible{outline:1px solid var(--sgs-accent,#dbba70);outline-offset:2px}\n.sgs-segments{display:flex;gap:2px;padding:3px;border-radius:8px;background:#0002;background:color-mix(in srgb,var(--sgs-border,#665b42) 16%,var(--sgs-surface,#2c2922));box-shadow:inset 0 1px 3px #0002}.sgs-segments>button{flex:1;min-width:0;min-height:26px;border:0;border-radius:5px;background:transparent;box-shadow:none;color:var(--sgs-muted,#b7aa8c);padding:4px 6px;font-size:11px;line-height:1.35}.sgs-segments>button.is-active,.sgs-segments>button[aria-pressed=true]{color:var(--sgs-accent,#dbba70);background:linear-gradient(color-mix(in srgb,var(--sgs-accent,#dbba70) 18%,transparent),color-mix(in srgb,var(--sgs-accent,#dbba70) 7%,transparent));box-shadow:inset 0 1px color-mix(in srgb,var(--sgs-accent,#dbba70) 14%,transparent),0 1px 3px #0003}\n.sgs-line-icon{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round;flex:none}\n@media(prefers-reduced-motion:reduce){input.sgs-switch[type=checkbox],input.sgs-switch[type=checkbox]::before,.sgs-fold>summary::after{transition:none}}\n`;\n  function controlIcon(doc, name) {\n    return createIcon(doc, name);\n  }\n  function styleSwitch(input) {\n    input.classList.add(\"sgs-switch\");\n    input.setAttribute(\"role\", \"switch\");\n    return input;\n  }\n  function helpTip(doc, text2, label = \"\\u8BF4\\u660E\") {\n    const wrap = doc.createElement(\"span\"), button = doc.createElement(\"button\"), tip = doc.createElement(\"span\");\n    wrap.className = \"sgs-help-tip\";\n    wrap.style.cssText = \"display:inline-flex;align-items:center;flex:0 0 auto;vertical-align:middle;margin:0;line-height:1\";\n    button.dataset.helpTip = \"\";\n    button.type = \"button\";\n    button.setAttribute(\"aria-label\", label);\n    button.title = text2;\n    button.style.cssText = \"box-sizing:border-box;display:inline-grid;place-items:center;flex:none;width:24px;height:24px;min-width:24px;min-height:24px;margin:0;padding:3px;border:0;background:transparent;box-shadow:none;color:var(--sgs-muted);cursor:help;border-radius:50%\";\n    const icon2 = controlIcon(doc, \"info\");\n    icon2.style.margin = \"0\";\n    button.append(icon2);\n    tip.textContent = text2;\n    tip.setAttribute(\"popover\", \"manual\");\n    tip.setAttribute(\"role\", \"tooltip\");\n    tip.style.cssText = \"position:fixed;inset:auto;margin:0;padding:10px 12px;max-width:min(300px,calc(100vw - 24px));width:max-content;box-sizing:border-box;white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.7 var(--sgs-font,sans-serif);color:var(--sgs-text);background:var(--sgs-raised);border:1px solid var(--sgs-border);border-radius:8px;box-shadow:0 6px 24px #0004\";\n    const nativePopover = typeof tip.showPopover === \"function\";\n    if (!nativePopover) tip.hidden = true;\n    const hide = () => {\n      if (!nativePopover) tip.hidden = true;\n      else if (tip.matches(\":popover-open\")) tip.hidePopover();\n    };\n    const show = () => {\n      if (nativePopover) tip.showPopover();\n      else tip.hidden = false;\n      const box = button.getBoundingClientRect(), bounds = tip.getBoundingClientRect(), win = doc.defaultView;\n      tip.style.left = Math.max(12, Math.min(box.left, win.innerWidth - bounds.width - 12)) + \"px\";\n      tip.style.top = Math.max(12, box.bottom + bounds.height + 8 < win.innerHeight ? box.bottom + 6 : box.top - bounds.height - 6) + \"px\";\n    };\n    button.addEventListener(\"mouseenter\", show);\n    wrap.addEventListener(\"mouseleave\", hide);\n    button.addEventListener(\"focus\", show);\n    button.addEventListener(\"blur\", hide);\n    button.addEventListener(\"click\", show);\n    button.addEventListener(\"keydown\", (event) => {\n      if (event.key === \"Escape\") {\n        hide();\n        event.stopPropagation();\n      }\n    });\n    wrap.append(button, tip);\n    return wrap;\n  }\n\n  // src/ui/feedback.js\n  var FEEDBACK_STYLES = `\n.feedback-form{display:grid;gap:7px;min-width:0}\n.feedback-form textarea{box-sizing:border-box;width:100%;min-height:76px;resize:vertical;padding:8px 9px;border:1px solid var(--sgs-border);border-radius:7px;background:var(--sgs-surface);color:var(--sgs-text);font:13px/1.5 var(--sgs-font,sans-serif)}\n.feedback-form textarea::placeholder{color:var(--sgs-muted)}\n.feedback-form textarea:focus{outline:1px solid var(--sgs-accent);outline-offset:1px;border-color:var(--sgs-accent)}\n.feedback-form .actions{align-items:center;margin-top:0}\n.feedback-form .actions button{padding-left:10px;padding-right:10px;white-space:nowrap}\n.feedback-form .actions button:enabled{color:var(--sgs-accent);border-color:var(--sgs-accent)}\n.feedback-form .actions button:disabled{opacity:.55}\n.feedback-status:empty{display:none}\n.feedback-form .feedback-status.error{color:var(--sgs-danger)}\n.feedback-replies{min-width:0;margin:9px 0 12px;border-left:2px solid var(--sgs-border);padding-left:8px}\n.feedback-replies[hidden]{display:none}\n.feedback-replies summary{cursor:pointer;padding:5px 0;color:var(--sgs-accent);font-size:12px;line-height:1.5}\n.feedback-replies summary:focus-visible{outline:1px solid var(--sgs-accent);outline-offset:2px}\n.feedback-replies article{padding:7px 2px;border-bottom:1px solid var(--sgs-border);min-width:0}\n.feedback-replies article p{margin:4px 0;font-size:12px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere}\n.feedback-replies article p.muted{font-size:11px}\n`;\n  function createFeedbackForm(win, doc, scope, getAccount, getReplyToken, {\n    version = () => `${CORE_VERSION}-${EDITION}`,\n    post = (path, data) => postFeedback(win, scope, path, data)\n  } = {}) {\n    const form = doc.createElement(\"form\");\n    form.className = \"feedback-form\";\n    form.innerHTML = `\n    <textarea name=\"message\" aria-label=\"\\u53CD\\u9988\\u5185\\u5BB9\" aria-describedby=\"feedback-disclosure\" maxlength=\"2000\" rows=\"3\" placeholder=\"\\u63CF\\u8FF0\\u9047\\u5230\\u7684\\u95EE\\u9898\\u6216\\u60F3\\u8981\\u7684\\u529F\\u80FD\" required></textarea>\n    <span id=\"feedback-disclosure\" class=\"muted\">\\u63D0\\u4EA4\\u65F6\\u53D1\\u9001\\u53CD\\u9988\\u5185\\u5BB9\\u3001\\u5DE5\\u5177\\u7BB1\\u7248\\u672C\\u3001\\u56DE\\u590D\\u51ED\\u636E\\u53CA\\u53EF\\u8BFB\\u53D6\\u7684\\u6E38\\u620F ID \\u548C\\u6635\\u79F0\\uFF0C\\u670D\\u52A1\\u5668\\u4F1A\\u8BB0\\u5F55\\u8FDE\\u63A5 IP\\u3002\\u56DE\\u590D\\u4EC5\\u5728\\u539F\\u8BBE\\u5907\\u9996\\u6B21\\u6536\\u5230\\u65F6\\u7684\\u5728\\u7EBF\\u671F\\u95F4\\u663E\\u793A\\u3002\\u8BF7\\u52FF\\u586B\\u5199\\u5BC6\\u7801\\u3002</span>\n    <div class=\"actions\"><button type=\"submit\" disabled>\\u63D0\\u4EA4\\u53CD\\u9988</button></div>\n    <span class=\"feedback-status muted\" role=\"status\"></span>`;\n    const input = form.elements.message;\n    const submit = form.querySelector(\"button\");\n    const status = form.querySelector(\"[role=status]\");\n    let attempt;\n    const showStatus = (message, error = false) => {\n      status.classList.toggle(\"error\", error);\n      status.textContent = message;\n    };\n    input.addEventListener(\"input\", () => {\n      if (input.readOnly) return;\n      submit.disabled = !input.value.trim();\n      showStatus(\"\");\n    });\n    form.addEventListener(\"submit\", async (event) => {\n      var _a;\n      event.preventDefault();\n      const message = input.value.trim();\n      if (!message || input.readOnly || scope.closed) return;\n      const account = getAccount();\n      const userId = feedbackAccountId(account.id) || null;\n      const nickname = userId ? Array.from(((_a = account.nickname) == null ? void 0 : _a.trim()) || \"\").slice(0, 128).join(\"\") || null : null;\n      input.readOnly = true;\n      submit.disabled = true;\n      showStatus(\"\\u6B63\\u5728\\u63D0\\u4EA4\\u2026\");\n      try {\n        if ((attempt == null ? void 0 : attempt.message) !== message || attempt.userId !== userId || attempt.nickname !== nickname) {\n          const id = feedbackRandomId(win, 16);\n          const replyToken = await getReplyToken(userId);\n          if (scope.closed) return;\n          if (feedbackAccountId(getAccount().id) !== (userId || \"\")) {\n            showStatus(\"\\u5F53\\u524D\\u6E38\\u620F\\u8D26\\u53F7\\u5DF2\\u5207\\u6362\\uFF0C\\u8BF7\\u91CD\\u8BD5\\u3002\", true);\n            return;\n          }\n          attempt = { id, message, version: version(), userId, nickname, ...replyToken && { replyToken } };\n        }\n        const { status: status2, body } = await post(\"\", attempt);\n        if (status2 === 429) {\n          showStatus(\"\\u63D0\\u4EA4\\u8FC7\\u4E8E\\u9891\\u7E41\\uFF0C\\u8BF7\\u7A0D\\u540E\\u91CD\\u8BD5\\u3002\", true);\n        } else if ((body == null ? void 0 : body.ok) === true) {\n          showStatus(attempt.replyToken ? \"\\u53CD\\u9988\\u5DF2\\u6536\\u5230\\uFF0C\\u611F\\u8C22\\u63D0\\u4F9B\\u610F\\u89C1\\u3002\" : \"\\u53CD\\u9988\\u5DF2\\u6536\\u5230\\u3002\\u5F53\\u524D\\u8BBE\\u5907\\u65E0\\u6CD5\\u4FDD\\u5B58\\u56DE\\u590D\\u51ED\\u636E\\u3002\");\n          input.value = \"\";\n          attempt = void 0;\n        } else {\n          showStatus(\"\\u63D0\\u4EA4\\u5931\\u8D25\\uFF0C\\u5185\\u5BB9\\u5DF2\\u4FDD\\u7559\\u3002\\u8BF7\\u7A0D\\u540E\\u91CD\\u8BD5\\u3002\", true);\n        }\n      } catch {\n        if (!scope.closed) showStatus(\"\\u6682\\u65F6\\u65E0\\u6CD5\\u786E\\u8BA4\\u9001\\u8FBE\\uFF0C\\u5185\\u5BB9\\u5DF2\\u4FDD\\u7559\\u3002\\u8BF7\\u7A0D\\u540E\\u91CD\\u8BD5\\u3002\", true);\n      } finally {\n        input.readOnly = false;\n        submit.disabled = !input.value.trim();\n      }\n    });\n    return form;\n  }\n  function createFeedbackReplies(doc, scope, { markRead }) {\n    const root = doc.createElement(\"details\");\n    root.className = \"feedback-replies\";\n    root.hidden = true;\n    const summary = doc.createElement(\"summary\");\n    const items = doc.createElement(\"div\");\n    root.append(summary, items);\n    scope.listen(root, \"toggle\", () => {\n      if (root.open) markRead();\n    });\n    let owner, renderedItems;\n    return {\n      root,\n      reveal() {\n        var _a;\n        root.open = true;\n        markRead();\n        summary.focus({ preventScroll: true });\n        (_a = root.scrollIntoView) == null ? void 0 : _a.call(root, { block: \"nearest\" });\n      },\n      update(entry) {\n        if (owner !== entry) {\n          owner = entry;\n          root.open = false;\n        }\n        root.hidden = !entry.items.length;\n        summary.textContent = entry.unread ? \"\\u53CD\\u9988\\u56DE\\u590D \\xB7 \\u6709\\u65B0\\u56DE\\u590D\" : \"\\u53CD\\u9988\\u56DE\\u590D\";\n        if (renderedItems === entry.items) return;\n        renderedItems = entry.items;\n        items.textContent = \"\";\n        items.append(...entry.items.slice().reverse().map((item) => {\n          var _a;\n          const article = doc.createElement(\"article\");\n          const date = doc.createElement(\"time\");\n          const timestamp = new Date(item.repliedAt * 1e3);\n          date.className = \"muted\";\n          date.dateTime = timestamp.toISOString();\n          const guest = ((_a = entry.mailboxes[item.mailbox]) == null ? void 0 : _a.key) === \"guest\";\n          date.textContent = `${guest ? \"\\u672A\\u767B\\u5F55\\u65F6\\u63D0\\u4EA4 \\xB7 \" : \"\"}${timestamp.toLocaleDateString(\"zh-CN\")}`;\n          const reply = doc.createElement(\"p\");\n          reply.textContent = item.reply;\n          const message = doc.createElement(\"p\");\n          message.className = \"muted\";\n          message.textContent = `\\u539F\\u53CD\\u9988\\uFF1A${item.message}`;\n          article.append(date, reply, message);\n          return article;\n        }));\n      }\n    };\n  }\n\n  // src/market/dependencies.js\n  function planDependencies(target, installed, catalog) {\n    const existing = new Map(installed.map((item) => [item.id, item]));\n    const latest = /* @__PURE__ */ new Map();\n    for (const item of catalog) {\n      if (!/^\\d+\\.\\d+\\.\\d+$/.test(item.version)) continue;\n      if (!latest.has(item.id) || compareVersions2(item.version, latest.get(item.id).version) > 0) latest.set(item.id, item);\n    }\n    const done = /* @__PURE__ */ new Set(), visiting = /* @__PURE__ */ new Set(), result = [];\n    function visit(item) {\n      if (visiting.has(item.id)) throw new Error(\"\\u524D\\u7F6E\\u63D2\\u4EF6\\u5FAA\\u73AF\\u4F9D\\u8D56\\uFF1A\" + item.id);\n      if (done.has(item.id)) return;\n      visiting.add(item.id);\n      for (const id of item.dependencies || []) {\n        const current = existing.get(id);\n        if (current) {\n          if (!current.enabled || !current.active || current.error) throw new Error(\"\\u524D\\u7F6E\\u63D2\\u4EF6\\u300C\" + current.name + \"\\u300D\\u5DF2\\u5B89\\u88C5\\u4F46\\u672A\\u6B63\\u5E38\\u8FD0\\u884C\\uFF0C\\u8BF7\\u5148\\u5728\\u5DF2\\u5B89\\u88C5\\u63D2\\u4EF6\\u4E2D\\u542F\\u7528\\u6216\\u4FEE\\u590D\\u3002\");\n          continue;\n        }\n        const dependency = latest.get(id);\n        if (!dependency) throw new Error(\"\\u5E02\\u573A\\u6682\\u65E0\\u524D\\u7F6E\\u63D2\\u4EF6\\u300C\" + id + \"\\u300D\\u7684\\u6B63\\u5F0F\\u7248\\uFF0C\\u8BF7\\u5237\\u65B0\\u76EE\\u5F55\\u6216\\u624B\\u52A8\\u5BFC\\u5165\\u3002\");\n        visit(dependency);\n      }\n      visiting.delete(item.id);\n      done.add(item.id);\n      if (item !== target) result.push(item);\n    }\n    visit(target);\n    return result;\n  }\n\n  // src/market/official.js\n  var officialPluginIds = Object.freeze([\"social\", \"player-info\", \"card-styles-extra\", \"backgrounds\", \"audio-schemes\", \"shanhetu\", \"cards\", \"play-assist\", \"daily-rewards\", \"seckill\", \"gaizhu\", \"effects\", \"skins\", \"poker-lobby\", \"themes-flow\", \"stargazing\", \"baisheng\", \"appearances\", \"ledger\", \"recharge\"]);\n  var marketIntroductions = Object.freeze({ \"audio-schemes\": \"0.6.371\" });\n  var stableVersion2 = /^\\d+\\.\\d+\\.\\d+$/;\n  function planOfficialPlugins(installed, catalog, catalogVersion) {\n    const latest = /* @__PURE__ */ new Map();\n    for (const entry of catalog) {\n      if (!officialPluginIds.includes(entry.id) || !stableVersion2.test(entry.version)) continue;\n      if (!latest.has(entry.id) || compareVersions2(entry.version, latest.get(entry.id).version) > 0) latest.set(entry.id, entry);\n    }\n    const result = /* @__PURE__ */ new Map(), existing = new Set(installed.map((item) => item.id)), pending = [];\n    for (const id of officialPluginIds) {\n      if (existing.has(id)) continue;\n      const entry = latest.get(id), since = marketIntroductions[id];\n      if (!entry) {\n        if (since && stableVersion2.test(catalogVersion) && compareVersions2(catalogVersion, since) < 0) {\n          pending.push(id);\n          continue;\n        }\n        throw new Error(\"\\u5E02\\u573A\\u7F3A\\u5C11\\u5B98\\u65B9\\u63D2\\u4EF6\\uFF1A\" + id);\n      }\n      for (const item of [...planDependencies(entry, installed, [...latest.values()]), entry]) result.set(item.id, item);\n    }\n    return { packages: [...result.values()], pending };\n  }\n\n  // src/market/bulk-updates.js\n  async function updateInstalledPlugins({ manager, client, catalog, checkCurrent, onProgress }) {\n    const installed = new Map(manager.list().map((item) => [item.id, item]));\n    const entries = new Map(findPluginUpdates([...installed.values()], catalog).filter((item) => item.status === \"update\").map((item) => [item.id, item.entry]));\n    const finished = /* @__PURE__ */ new Map(), visiting = /* @__PURE__ */ new Set();\n    let updated = 0, processed = 0;\n    async function visit(id) {\n      var _a, _b;\n      if (visiting.has(id)) throw new Error(\"\\u524D\\u7F6E\\u63D2\\u4EF6\\u5FAA\\u73AF\\u4F9D\\u8D56\\uFF1A\" + id);\n      if (finished.has(id)) return finished.get(id);\n      const entry = entries.get(id);\n      visiting.add(id);\n      let error;\n      try {\n        for (const dependency of (entry == null ? void 0 : entry.dependencies) ?? ((_a = installed.get(id)) == null ? void 0 : _a.dependencies) ?? []) {\n          if (await visit(dependency)) throw new Error(\"\\u8BF7\\u5148\\u4FEE\\u590D\\u524D\\u7F6E\\u63D2\\u4EF6\\u300C\" + (((_b = installed.get(dependency)) == null ? void 0 : _b.name) || dependency) + \"\\u300D\\u7684\\u66F4\\u65B0\\u3002\");\n        }\n        if (entry) {\n          checkCurrent();\n          onProgress(++processed, entries.size, entry.name);\n          const checkInstall = () => {\n            const list = manager.list(), current = list.find((item) => item.id === id);\n            if (!current || compareVersions2(entry.version, current.version) <= 0) return false;\n            if (current.enabled) {\n              const missing = planDependencies(entry, list, catalog);\n              if (missing.length) throw new Error(\"\\u8BF7\\u5728\\u6B64\\u63D2\\u4EF6\\u7684\\u66F4\\u65B0\\u5361\\u7247\\u4E2D\\u5B89\\u88C5\\u65B0\\u589E\\u524D\\u7F6E\\uFF1A\" + missing.map((item) => item.name).join(\"\\u3001\"));\n            }\n            return true;\n          };\n          if (checkInstall()) {\n            const pkg = await client.getPackage(entry);\n            checkCurrent();\n            if (checkInstall()) {\n              await manager.install(pkg, { updateOnly: true });\n              updated++;\n            }\n          }\n        }\n      } catch (failure) {\n        error = failure;\n      } finally {\n        visiting.delete(id);\n      }\n      finished.set(id, error);\n      return error;\n    }\n    for (const id of entries.keys()) {\n      checkCurrent();\n      await visit(id);\n    }\n    checkCurrent();\n    return { updated, failures: [...entries].filter(([id]) => finished.get(id)).map(([id, entry]) => ({ entry, error: finished.get(id) })) };\n  }\n\n  // src/ui/plugin-market.js\n  var MARKET_STYLES = `\n.plugin-release-notes{margin:8px 0 0;min-width:0;color:var(--sgs-muted);font-size:11px}.plugin-release-notes summary{cursor:pointer;min-height:30px;padding:6px 2px;color:var(--sgs-text);overflow-wrap:anywhere}.plugin-release-notes summary:focus-visible,.plugin-release-notes-text:focus-visible{outline:2px solid var(--sgs-accent);outline-offset:2px;border-radius:4px}.plugin-release-notes-text{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.65;padding:2px 6px 4px 8px;border-left:2px solid var(--sgs-border);max-height:160px;overflow:auto;scrollbar-width:thin}.plugin-update .plugin-release-notes summary{color:var(--sgs-accent)}\n.market-update-actions{margin-bottom:8px}.market-update-actions button{display:inline-flex;align-items:center;gap:4px;min-height:29px}\n.market-update-actions button:first-child{color:var(--sgs-accent);border-color:color-mix(in srgb,var(--sgs-accent) 45%,var(--sgs-border))}\n.market-update-actions svg{width:14px;height:14px;flex:none}.market-auto-update>span{font-size:12px}\nlabel.row[data-market-list-filter][hidden]{display:none}\n.plugin-card{padding:11px 10px 9px;border-color:color-mix(in srgb,var(--sgs-border) 65%,transparent);position:relative}.plugin-heading{display:flex;align-items:center;gap:8px;min-width:0}.plugin-symbol{display:grid;place-items:center;flex:none;width:29px;height:29px;border-radius:8px;background:var(--sgs-raised);color:var(--sgs-accent)}.plugin-symbol svg{width:18px;height:18px;stroke-width:1.5}.plugin-name{font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;flex:1}.plugin-version{flex:none;font-size:10px;color:var(--sgs-muted);font-variant-numeric:tabular-nums}.plugin-description{margin:7px 0 9px;color:var(--sgs-muted);font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.plugin-prerequisites{margin:-3px 0 9px;color:var(--sgs-muted);font-size:11px;line-height:1.5;overflow-wrap:anywhere}.plugin-bottom{display:flex;align-items:center;gap:6px;min-width:0}.plugin-status{display:flex;align-items:center;gap:4px;color:var(--sgs-muted);font-size:10px;white-space:nowrap}.plugin-status::before{content:'';width:5px;height:5px;border-radius:50%;background:currentColor}.plugin-status.is-running{color:var(--sgs-success,#a9cfac)}.plugin-status.is-error{color:var(--sgs-danger)}.plugin-tools{display:flex;align-items:center;gap:3px;margin-left:auto}.plugin-tools button{display:grid;place-items:center;width:27px;height:27px;padding:4px;border-color:transparent;background:transparent;color:var(--sgs-muted);border-radius:6px}.plugin-tools button:hover,.plugin-tools button:focus-visible{border-color:var(--sgs-border);background:var(--sgs-raised);color:var(--sgs-text)}.plugin-tools button.is-destructive:hover{color:var(--sgs-danger);border-color:var(--sgs-danger)}.plugin-tools button.is-enable{color:var(--sgs-success,#a9cfac)}.plugin-current{display:flex;align-items:center;color:var(--sgs-success,#a9cfac);margin-left:2px}.plugin-current svg{width:13px;height:13px}.plugin-card.has-update{border-color:var(--sgs-accent);box-shadow:inset 3px 0 var(--sgs-accent)}.plugin-card.has-error{border-color:var(--sgs-danger);box-shadow:inset 3px 0 var(--sgs-danger)}.plugin-update{margin-top:9px;padding:8px;background:color-mix(in srgb,var(--sgs-accent) 12%,transparent);border-radius:6px;color:var(--sgs-accent)}.plugin-update-info{display:flex;align-items:center;gap:5px;font-size:10px;overflow-wrap:anywhere}.plugin-update button{display:flex;align-items:center;justify-content:center;gap:5px;width:100%;margin-top:6px;padding:4px 6px;border-color:var(--sgs-accent);background:var(--sgs-accent);color:var(--sgs-bg);font-size:11px;font-weight:600}.plugin-error{margin-top:8px;padding:7px 8px;border-radius:6px;background:color-mix(in srgb,var(--sgs-danger) 12%,transparent);color:var(--sgs-danger);font-size:11px}.plugin-error summary{cursor:pointer;display:flex;align-items:center;gap:5px}.plugin-error summary span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.plugin-error summary::after{content:'\\u8BE6\\u60C5';margin-left:auto;flex:none;font-size:10px}.plugin-error[open] summary::after{content:'\\u6536\\u8D77'}.plugin-error pre{font:11px/1.6 var(--sgs-font);white-space:pre-wrap;overflow-wrap:anywhere;margin:7px 0 0}\n.plugin-search{display:block;width:100%;min-width:0;margin-top:9px;padding:8px 10px;background:var(--sgs-surface)}.plugin-search::placeholder{color:var(--sgs-muted);font-size:11px}.plugin-card[hidden],.plugin-search-empty[hidden]{display:none!important}.update-summary.has-update{color:var(--sgs-accent);font-weight:600}\n`;\n  function createPluginMarket({\n    doc,\n    content,\n    settings,\n    scope,\n    getHandlers,\n    render,\n    notify,\n    el,\n    button,\n    svgIcon,\n    iconButton,\n    browseWhileLoading = false,\n    waitingMessage = \"\\u6B63\\u5728\\u8BFB\\u53D6\\u5DF2\\u5B89\\u88C5\\u63D2\\u4EF6\\u2026\"\n  }) {\n    let pluginSearch = \"\", marketPluginId = \"\";\n    let officialBusy = false, officialStatus = \"\";\n    let bulkBusy = false, bulkStatus = \"\", bulkFailures = [];\n    const autoUpdateKey = \"marketAutoUpdate\";\n    let marketState = {};\n    let marketRequest = 0;\n    const installing = /* @__PURE__ */ new Set();\n    const dependencyPrompts = /* @__PURE__ */ new Map();\n    function currentMarketState() {\n      var _a, _b;\n      const client = (_b = (_a = getHandlers()).market) == null ? void 0 : _b.call(_a);\n      if (marketState.client !== client) {\n        marketRequest++;\n        marketState = { client };\n      }\n      return marketState;\n    }\n    function releaseNotesBlock(item, expanded = false) {\n      if (DEVELOPMENT) return [];\n      const details = el(\"details\", void 0, \"plugin-release-notes\");\n      details.open = expanded;\n      const text2 = el(\"div\", item.releaseNotes || \"\\u4F5C\\u8005\\u672A\\u63D0\\u4F9B\\u6B64\\u7248\\u672C\\u7684\\u66F4\\u65B0\\u5185\\u5BB9\\u3002\", \"plugin-release-notes-text\");\n      text2.tabIndex = 0;\n      text2.setAttribute(\"role\", \"region\");\n      text2.setAttribute(\"aria-label\", `${item.version} \\u66F4\\u65B0\\u5185\\u5BB9`);\n      details.append(el(\"summary\", `\\u6700\\u8FD1\\u66F4\\u65B0 \\xB7 ${item.version}`), text2);\n      return [details];\n    }\n    function pluginIdentity(card, item, fallbackDescription) {\n      var _a, _b;\n      const heading = el(\"div\", void 0, \"plugin-heading\"), symbol = el(\"div\", void 0, \"plugin-symbol\");\n      symbol.append(svgIcon(item.icon || \"package\"));\n      const name = el(\"strong\", item.name, \"plugin-name\");\n      name.title = item.name;\n      heading.append(symbol, name, el(\"span\", item.version, \"plugin-version\"));\n      const description = el(\"div\", item.description || fallbackDescription || \"\\u6B64\\u63D2\\u4EF6\\u6682\\u672A\\u63D0\\u4F9B\\u7B80\\u4ECB\", \"plugin-description\");\n      description.title = description.textContent;\n      heading.append(helpTip(doc, description.textContent, `${item.name}\\u7B80\\u4ECB`));\n      card.append(heading, description);\n      if ((_a = item.dependencies) == null ? void 0 : _a.length) {\n        const installed = ((_b = getHandlers().manager) == null ? void 0 : _b.list()) || [];\n        const label = \"\\u524D\\u7F6E\\uFF1A\" + item.dependencies.map((id) => {\n          var _a2, _b2, _c;\n          return ((_a2 = installed.find((p) => p.id === id)) == null ? void 0 : _a2.name) || ((_c = (_b2 = currentMarketState().catalog) == null ? void 0 : _b2.plugins.find((p) => p.id === id)) == null ? void 0 : _c.name) || id;\n        }).join(\"\\u3001\");\n        const dependency = el(\"div\", label, \"plugin-prerequisites\");\n        dependency.title = label;\n        card.append(dependency);\n      }\n    }\n    function pluginCards() {\n      var _a, _b;\n      const manager = getHandlers().manager;\n      const list = [...(manager == null ? void 0 : manager.list()) || []].sort(comparePluginOrder);\n      const state = currentMarketState();\n      const updates = new Map((state.catalog ? findPluginUpdates(list, state.catalog.plugins) : []).map((item) => [item.id, item]));\n      list.sort((a, b) => {\n        var _a2, _b2;\n        return Number(((_a2 = updates.get(b.id)) == null ? void 0 : _a2.status) === \"update\") - Number(((_b2 = updates.get(a.id)) == null ? void 0 : _b2.status) === \"update\") || comparePluginOrder(a, b);\n      });\n      content.append(el(\"h3\", \"\\u5DF2\\u5B89\\u88C5\\u63D2\\u4EF6\"));\n      if (manager == null ? void 0 : manager.initializing) {\n        content.append(el(\"p\", waitingMessage, \"notice\"));\n        return;\n      }\n      if (manager == null ? void 0 : manager.storageError) {\n        const error = el(\"p\", userErrorMessage(manager.storageError), \"notice error\");\n        error.setAttribute(\"role\", \"alert\");\n        content.append(error);\n        return;\n      }\n      if ((_a = manager == null ? void 0 : manager.loadIssues) == null ? void 0 : _a.size) {\n        const details = el(\"details\", void 0, \"plugin-error\"), summary = el(\"summary\");\n        summary.append(svgIcon(\"alert\"), el(\"span\", `${manager.loadIssues.size} \\u4E2A\\u63D2\\u4EF6\\u52A0\\u8F7D\\u5F02\\u5E38`));\n        const errors = [...manager.loadIssues].map(([id, issue]) => `${id}\\uFF1A${userErrorMessage(issue.message)}`);\n        details.append(summary, el(\"pre\", errors.join(\"\\n\")));\n        content.append(details, el(\"p\", \"\\u5DF2\\u4FDD\\u7559\\u5B89\\u88C5\\u8BB0\\u5F55\\u3002\\u8BF7\\u5237\\u65B0\\u6E38\\u620F\\u91CD\\u8BD5\\u3002\", \"notice\"));\n      } else if (!list.length) content.append(el(\"p\", \"\\u6682\\u65E0\\u5DF2\\u5B89\\u88C5\\u63D2\\u4EF6\\u3002\\u4ECE\\u4E0B\\u65B9\\u5E02\\u573A\\u5B89\\u88C5\\uFF0C\\u6216\\u5BFC\\u5165\\u63D2\\u4EF6\\u5305\\u6587\\u4EF6\\u3002\", \"muted\"));\n      for (const item of list) {\n        const update = updates.get(item.id);\n        const maintenance = { updating: \"\\u6B63\\u5728\\u66F4\\u65B0\", waiting: \"\\u7B49\\u5F85\\u524D\\u7F6E\\u66F4\\u65B0\", restarting: \"\\u6B63\\u5728\\u6062\\u590D\" }[item.maintenance];\n        const failed = !maintenance && (!!item.error || item.enabled && !item.active);\n        const card = el(\"section\", void 0, `card plugin-card${(update == null ? void 0 : update.status) === \"update\" ? \" has-update\" : \"\"}${failed ? \" has-error\" : \"\"}`);\n        card.dataset.pluginId = item.id;\n        if (maintenance) card.setAttribute(\"aria-busy\", \"true\");\n        pluginIdentity(card, item, (_b = update == null ? void 0 : update.entry) == null ? void 0 : _b.description);\n        const bottom = el(\"div\", void 0, \"plugin-bottom\");\n        const status = el(\"span\", maintenance || (failed ? \"\\u8FD0\\u884C\\u5F02\\u5E38\" : item.active ? \"\\u8FD0\\u884C\\u4E2D\" : \"\\u5DF2\\u505C\\u7528\"), `plugin-status ${maintenance ? \"\" : failed ? \"is-error\" : item.active ? \"is-running\" : \"\"}`);\n        status.title = `${status.textContent} \\xB7 ${item.source}`;\n        bottom.append(status);\n        if (update && update.status !== \"update\" && !failed) {\n          const label = update.status === \"current\" ? \"\\u5DF2\\u662F\\u5E02\\u573A\\u6700\\u65B0\\u6B63\\u5F0F\\u7248\" : update.status === \"newer\" ? `\\u5F53\\u524D\\u7248\\u672C\\u9AD8\\u4E8E\\u5E02\\u573A\\u6B63\\u5F0F\\u7248 ${update.entry.version}` : \"\\u5E02\\u573A\\u6682\\u65E0\\u6B64\\u63D2\\u4EF6\\u7684\\u6B63\\u5F0F\\u7248\";\n          const marker = el(\"span\", void 0, \"plugin-current\");\n          marker.title = label;\n          marker.setAttribute(\"aria-label\", label);\n          marker.append(svgIcon(update.status === \"current\" ? \"check\" : \"info\"), el(\"span\", label, \"sr-only\"));\n          bottom.append(marker);\n        }\n        const actions = el(\"div\", void 0, \"plugin-tools\");\n        actions.append(iconButton(item.enabled ? \"\\u505C\\u7528\" : \"\\u542F\\u7528\", item.enabled ? \"pause\" : \"play\", () => getHandlers().manager.enable(item.id, !item.enabled), item.enabled ? \"\" : \"is-enable\"), iconButton(\"\\u91CD\\u8F7D\", \"reload\", () => getHandlers().manager.reload(item.id)));\n        if (item.hasPrevious) actions.append(iconButton(\"\\u56DE\\u9000\", \"rollback\", () => getHandlers().manager.rollback(item.id)));\n        actions.append(iconButton(\"\\u5378\\u8F7D\", \"trash\", () => getHandlers().manager.uninstall(item.id), \"is-destructive\"));\n        if (maintenance || bulkBusy) for (const action of actions.children) action.disabled = true;\n        bottom.append(actions);\n        card.append(bottom);\n        if (failed) {\n          const details = el(\"details\", void 0, \"plugin-error\"), summary = el(\"summary\");\n          summary.append(svgIcon(\"alert\"), el(\"span\", \"\\u63D2\\u4EF6\\u8FD0\\u884C\\u5F02\\u5E38\"));\n          details.append(summary, el(\"pre\", userErrorMessage(item.error || \"\\u63D2\\u4EF6\\u672A\\u80FD\\u6FC0\\u6D3B\\uFF0C\\u8BF7\\u5C1D\\u8BD5\\u91CD\\u8F7D\\u3002\")));\n          card.append(details);\n        }\n        if ((update == null ? void 0 : update.status) === \"update\") {\n          const notice = el(\"div\", void 0, \"plugin-update\"), info = el(\"div\", void 0, \"plugin-update-info\");\n          info.append(svgIcon(\"update\"), el(\"span\", `\\u53D1\\u73B0\\u66F4\\u65B0\\uFF1A${item.version} \\u2192 ${update.entry.version}`));\n          const upgrade = button(`\\u66F4\\u65B0\\u81F3 ${update.entry.version}`, () => installEntry(update.entry, true));\n          upgrade.prepend(svgIcon(\"update\"));\n          upgrade.disabled = bulkBusy || installing.has(item.id) || !!maintenance;\n          notice.append(info, ...releaseNotesBlock(update.entry, true), upgrade);\n          card.append(notice);\n        } else card.append(...releaseNotesBlock(item));\n        renderDependencyPrompt(card, (update == null ? void 0 : update.entry) || item);\n        markSearchable(card, item);\n        content.append(card);\n      }\n    }\n    async function installEntry(entry, updateOnly = false, confirmed = false) {\n      var _a, _b;\n      const client = getHandlers().market();\n      if (bulkBusy || officialBusy || installing.has(entry.id)) return;\n      let dependencies;\n      try {\n        dependencies = planDependencies(entry, getHandlers().manager.list(), ((_a = currentMarketState().catalog) == null ? void 0 : _a.plugins) || []);\n      } catch (error) {\n        dependencyPrompts.set(entry.id, { entry, error: userErrorMessage(error), updateOnly });\n        render();\n        return;\n      }\n      const previous = dependencyPrompts.get(entry.id);\n      const signature = JSON.stringify(dependencies.map((item) => [item.id, item.version, item.sha256]));\n      if (dependencies.length && (!confirmed || (previous == null ? void 0 : previous.signature) !== signature || (previous == null ? void 0 : previous.client) !== client)) {\n        dependencyPrompts.set(entry.id, { entry, dependencies, signature, client, updateOnly });\n        render();\n        return;\n      }\n      dependencyPrompts.delete(entry.id);\n      const locked = [entry.id, ...dependencies.map((item) => item.id)];\n      if (locked.some((id) => installing.has(id))) throw new Error(\"\\u524D\\u7F6E\\u63D2\\u4EF6\\u6B63\\u5728\\u5B89\\u88C5\\uFF0C\\u8BF7\\u7A0D\\u540E\\u91CD\\u8BD5\\u3002\");\n      for (const id of locked) installing.add(id);\n      render();\n      try {\n        for (const dependency of dependencies) {\n          if (scope.closed) return;\n          if (getHandlers().market() !== client) throw new Error(\"\\u5E02\\u573A\\u5730\\u5740\\u5DF2\\u6539\\u53D8\\uFF0C\\u8BF7\\u91CD\\u65B0\\u68C0\\u6D4B\\u66F4\\u65B0\\u3002\");\n          if (getHandlers().manager.list().some((item) => item.id === dependency.id)) continue;\n          const dependencyPackage = await client.getPackage(dependency);\n          if (scope.closed) return;\n          if (getHandlers().market() !== client) throw new Error(\"\\u5E02\\u573A\\u5730\\u5740\\u5DF2\\u6539\\u53D8\\uFF0C\\u8BF7\\u91CD\\u65B0\\u68C0\\u6D4B\\u66F4\\u65B0\\u3002\");\n          await getHandlers().manager.install(dependencyPackage);\n        }\n        planDependencies(entry, getHandlers().manager.list(), ((_b = currentMarketState().catalog) == null ? void 0 : _b.plugins) || []);\n        const pkg = await client.getPackage(entry);\n        if (scope.closed) return;\n        if (getHandlers().market() !== client) throw new Error(\"\\u5E02\\u573A\\u5730\\u5740\\u5DF2\\u6539\\u53D8\\uFF0C\\u8BF7\\u91CD\\u65B0\\u68C0\\u6D4B\\u66F4\\u65B0\\u3002\");\n        if (updateOnly) {\n          const installed = getHandlers().manager.list().find((item) => item.id === entry.id);\n          if (!installed || compareVersions2(entry.version, installed.version) <= 0) throw new Error(\"\\u63D2\\u4EF6\\u5B89\\u88C5\\u72B6\\u6001\\u5DF2\\u6539\\u53D8\\uFF0C\\u8BF7\\u91CD\\u65B0\\u68C0\\u6D4B\\u66F4\\u65B0\\u3002\");\n        }\n        await getHandlers().manager.install(pkg, { updateOnly });\n        notify(`${entry.name} ${entry.version} \\u5DF2\\u5B89\\u88C5`);\n      } catch (error) {\n        if (!scope.closed) dependencyPrompts.set(entry.id, { entry, error: userErrorMessage(error), updateOnly });\n        throw error;\n      } finally {\n        for (const id of locked) installing.delete(id);\n        if (!scope.closed) render();\n      }\n    }\n    function renderDependencyPrompt(card, entry) {\n      const prompt = dependencyPrompts.get(entry.id);\n      if (!prompt || prompt.entry.version !== entry.version) return;\n      const box = el(\"div\", void 0, \"plugin-update\");\n      box.dataset.dependencyPrompt = entry.id;\n      box.setAttribute(\"role\", \"status\");\n      const message = el(\"div\", (prompt.error ? userErrorMessage(prompt.error) : \"\") || \"\\u9700\\u8981\\u5148\\u5B89\\u88C5\\u5E76\\u542F\\u7528\\uFF1A\" + prompt.dependencies.map((item) => `${item.name} ${item.version}`).join(\"\\u3001\") + \"\\u3002\\u662F\\u5426\\u7EE7\\u7EED\\uFF1F\");\n      message.style.overflowWrap = \"anywhere\";\n      box.append(message);\n      if (!prompt.error) box.append(button(\"\\u5B89\\u88C5\\u524D\\u7F6E\\u5E76\\u7EE7\\u7EED\", () => installEntry(entry, prompt.updateOnly, true)));\n      box.append(button(prompt.error ? \"\\u5173\\u95ED\\u63D0\\u793A\" : \"\\u53D6\\u6D88\", () => {\n        dependencyPrompts.delete(entry.id);\n        render();\n      }));\n      card.append(box);\n    }\n    async function fetchCatalog({ reuse = false } = {}) {\n      const state = currentMarketState();\n      if (!state.client) return;\n      if (state.loading) return state.loading;\n      if (reuse && state.catalog) return state.catalog;\n      const request2 = ++marketRequest;\n      state.error = \"\";\n      state.loading = (async () => {\n        try {\n          const catalog = await Promise.resolve().then(() => state.client.getCatalog());\n          if (scope.closed || request2 !== marketRequest || getHandlers().market() !== state.client) return;\n          state.catalog = catalog;\n          state.checkedAt = /* @__PURE__ */ new Date();\n          return catalog;\n        } catch (e) {\n          if (scope.closed || request2 !== marketRequest || getHandlers().market() !== state.client) return;\n          state.catalog = null;\n          state.checkedAt = null;\n          state.error = userErrorMessage(e);\n        } finally {\n          state.loading = null;\n          if (!scope.closed && request2 === marketRequest) render();\n        }\n      })();\n      render();\n      return state.loading;\n    }\n    async function updateAllPlugins(startup = false) {\n      const manager = getHandlers().manager, state = currentMarketState();\n      if (!state.client || manager.initializing || manager.storageError || bulkBusy || officialBusy || installing.size) return;\n      bulkBusy = true;\n      bulkStatus = \"\\u6B63\\u5728\\u68C0\\u6D4B\\u63D2\\u4EF6\\u66F4\\u65B0\\u2026\";\n      bulkFailures = [];\n      render();\n      const checkCurrent = () => {\n        if (scope.closed) throw new Error(\"\\u63D2\\u4EF6\\u66F4\\u65B0\\u5DF2\\u53D6\\u6D88\\u3002\");\n        if (getHandlers().market() !== state.client) throw new Error(\"\\u5E02\\u573A\\u5730\\u5740\\u5DF2\\u6539\\u53D8\\uFF0C\\u8BF7\\u91CD\\u65B0\\u68C0\\u6D4B\\u66F4\\u65B0\\u3002\");\n      };\n      try {\n        const catalog = await fetchCatalog({ reuse: startup });\n        checkCurrent();\n        if (!catalog) throw new Error(state.error || \"\\u672A\\u80FD\\u8BFB\\u53D6\\u63D2\\u4EF6\\u5E02\\u573A\\u76EE\\u5F55\\u3002\");\n        if (startup && settings.get(autoUpdateKey, true) !== true) {\n          bulkStatus = \"\";\n          return;\n        }\n        const result = await updateInstalledPlugins({\n          manager,\n          client: state.client,\n          catalog: catalog.plugins,\n          checkCurrent,\n          onProgress(index, total, name) {\n            bulkStatus = `\\u6B63\\u5728\\u66F4\\u65B0 ${index}/${total} \\xB7 ${name}`;\n            render();\n          }\n        });\n        bulkFailures = result.failures;\n        bulkStatus = result.updated || bulkFailures.length ? `\\u5DF2\\u66F4\\u65B0 ${result.updated} \\u4E2A\\u63D2\\u4EF6${bulkFailures.length ? `\\uFF0C${bulkFailures.length} \\u4E2A\\u5F85\\u5904\\u7406` : \"\"}` : startup ? \"\" : \"\\u6CA1\\u6709\\u53EF\\u66F4\\u65B0\\u7684\\u63D2\\u4EF6\";\n      } catch (error) {\n        bulkStatus = startup && state.error ? \"\" : userErrorMessage(error);\n      } finally {\n        bulkBusy = false;\n        if (!scope.closed) render();\n      }\n    }\n    function markSearchable(card, item) {\n      card.dataset.searchId = item.id;\n      card.dataset.searchText = [item.name, item.id, item.description].filter(Boolean).join(\" \").toLocaleLowerCase();\n    }\n    function filterPlugins() {\n      const onlyUninstalled = settings.get(\"marketOnlyUninstalled\", true) === true;\n      const terms = pluginSearch.trim().toLocaleLowerCase().split(/\\s+/);\n      const cards = [...content.querySelectorAll(\"[data-search-text]\")];\n      for (const card of cards) card.hidden = marketPluginId ? card.dataset.searchId !== marketPluginId : onlyUninstalled && card.dataset.catalogInstalled === \"true\" || !terms.every((term) => card.dataset.searchText.includes(term));\n      const empty = content.querySelector(\".plugin-search-empty\");\n      if (empty) empty.hidden = !pluginSearch.trim() || cards.some((card) => !card.hidden);\n      const filter = content.querySelector(\"[data-market-list-filter]\");\n      if (filter) filter.hidden = !!marketPluginId;\n      const missing = content.querySelector(\"[data-market-target-missing]\");\n      if (missing) missing.hidden = !marketPluginId;\n    }\n    function updateControls() {\n      var _a;\n      const state = currentMarketState();\n      const actions = el(\"div\", void 0, \"actions market-update-actions\");\n      const update = button(bulkBusy ? \"\\u6B63\\u5728\\u66F4\\u65B0\\u63D2\\u4EF6\\u2026\" : \"\\u4E00\\u952E\\u66F4\\u65B0\\u63D2\\u4EF6\", () => updateAllPlugins());\n      update.prepend(svgIcon(\"update\"));\n      update.disabled = !!((_a = getHandlers().manager) == null ? void 0 : _a.initializing) || !state.client || bulkBusy || officialBusy || !!installing.size;\n      const check = button(state.loading ? \"\\u6B63\\u5728\\u68C0\\u6D4B\\u66F4\\u65B0\\u2026\" : \"\\u68C0\\u6D4B\\u63D2\\u4EF6\\u66F4\\u65B0\", () => fetchCatalog());\n      check.disabled = !state.client || !!state.loading || bulkBusy;\n      actions.append(update, check);\n      content.append(actions);\n      const autoRow = el(\"label\", void 0, \"row market-auto-update\");\n      const auto = styleSwitch(el(\"input\"));\n      auto.type = \"checkbox\";\n      auto.checked = settings.get(autoUpdateKey, true) === true;\n      auto.addEventListener(\"change\", () => settings.set(autoUpdateKey, auto.checked));\n      autoRow.append(el(\"span\", \"\\u542F\\u52A8\\u65F6\\u81EA\\u52A8\\u66F4\\u65B0\\u63D2\\u4EF6\"), auto);\n      content.append(autoRow);\n      if (bulkStatus) {\n        const status = el(\"div\", bulkStatus, \"notice\");\n        status.setAttribute(\"role\", \"status\");\n        content.append(status);\n      }\n      if (bulkFailures.length) {\n        const details = el(\"details\", void 0, \"plugin-error\");\n        details.append(el(\"summary\", \"\\u67E5\\u770B\\u672A\\u66F4\\u65B0\\u7684\\u63D2\\u4EF6\"), el(\"pre\", bulkFailures.map(({ entry, error }) => `${entry.name} \\xB7 ${userErrorMessage(error)}`).join(\"\\n\")));\n        content.append(details);\n      }\n      const search = el(\"input\", void 0, \"plugin-search\");\n      search.type = \"search\";\n      search.placeholder = \"\\u641C\\u7D22\\u63D2\\u4EF6\\u540D\\u79F0\\u3001\\u7B80\\u4ECB\\u6216 ID\";\n      search.setAttribute(\"aria-label\", \"\\u641C\\u7D22\\u63D2\\u4EF6\");\n      search.value = pluginSearch;\n      search.addEventListener(\"input\", () => {\n        marketPluginId = \"\";\n        pluginSearch = search.value;\n        filterPlugins();\n      });\n      content.append(search);\n      const empty = el(\"div\", \"\\u6CA1\\u6709\\u5339\\u914D\\u7684\\u63D2\\u4EF6\", \"notice plugin-search-empty\");\n      empty.setAttribute(\"role\", \"status\");\n      empty.hidden = true;\n      content.append(empty);\n      if (!state.client) content.append(el(\"div\", \"\\u5E02\\u573A\\u8FDE\\u63A5\\u5DF2\\u5173\\u95ED\\uFF0C\\u53EF\\u5728\\u8BBE\\u7F6E\\u4E2D\\u9009\\u62E9\\u672C\\u673A\\u6216\\u81EA\\u5B9A\\u4E49\\u5730\\u5740\\u3002\", \"notice\"));\n      else if (state.error) content.append(el(\"div\", `\\u68C0\\u6D4B\\u5931\\u8D25\\uFF1A${state.error}`, \"notice error\"));\n      else if (state.catalog) {\n        const results = findPluginUpdates(getHandlers().manager.list(), state.catalog.plugins);\n        const count = results.filter((item) => item.status === \"update\").length;\n        content.append(el(\"div\", `\\u4E0A\\u6B21\\u68C0\\u6D4B ${state.checkedAt.toLocaleTimeString()} \\xB7 ${count ? `${count} \\u4E2A\\u63D2\\u4EF6\\u53EF\\u66F4\\u65B0` : \"\\u672A\\u53D1\\u73B0\\u53EF\\u66F4\\u65B0\\u7684\\u6B63\\u5F0F\\u7248\"}${results.some((item) => item.status === \"unavailable\") ? \"\\uFF08\\u90E8\\u5206\\u63D2\\u4EF6\\u6682\\u65E0\\u6B63\\u5F0F\\u7248\\uFF09\" : \"\"}`, `notice update-summary${count ? \" has-update\" : \"\"}`));\n      } else content.append(el(\"div\", \"\\u70B9\\u51FB\\u68C0\\u6D4B\\uFF0C\\u6BD4\\u8F83\\u5DF2\\u5B89\\u88C5\\u63D2\\u4EF6\\u4E0E\\u5E02\\u573A\\u6700\\u65B0\\u7248\\u672C\\u3002\", \"notice\"));\n    }\n    function catalogCards(container) {\n      var _a, _b, _c, _d;\n      const state = currentMarketState();\n      if (!state.client) {\n        container.append(el(\"div\", \"\\u79BB\\u7EBF\\u6A21\\u5F0F\\uFF1A\\u53EF\\u5BFC\\u5165\\u63D2\\u4EF6\\u5305\\u6587\\u4EF6\\uFF0C\\u5DF2\\u5B89\\u88C5\\u63D2\\u4EF6\\u7167\\u5E38\\u8FD0\\u884C\\u3002\", \"notice\"));\n        return;\n      }\n      if (state.loading) {\n        container.append(el(\"div\", \"\\u6B63\\u5728\\u8BFB\\u53D6\\u63D2\\u4EF6\\u76EE\\u5F55\\u2026\", \"notice\"));\n        return;\n      }\n      if (state.error) {\n        container.append(el(\"div\", DEVELOPMENT ? \"\\u8BF7\\u68C0\\u67E5\\u76EE\\u5F55\\u5730\\u5740\\u3001\\u7F51\\u7EDC\\u4E0E\\u8DE8\\u57DF\\u6743\\u9650\\u3002\" : \"\\u8BF7\\u68C0\\u67E5\\u7F51\\u7EDC\\u540E\\u91CD\\u8BD5\\uFF0C\\u5DF2\\u5B89\\u88C5\\u63D2\\u4EF6\\u53EF\\u7EE7\\u7EED\\u4F7F\\u7528\\u3002\", \"muted\"));\n        return;\n      }\n      if (!state.catalog) {\n        container.append(el(\"div\", \"\\u70B9\\u51FB\\u8FDE\\u63A5\\u540E\\u8BFB\\u53D6\\u9759\\u6001\\u76EE\\u5F55\\u3002\\u76EE\\u5F55\\u79BB\\u7EBF\\u4E0D\\u4F1A\\u505C\\u6B62\\u5DF2\\u5B89\\u88C5\\u63D2\\u4EF6\\u3002\", \"notice\"));\n        return;\n      }\n      const onlyUninstalled = settings.get(\"marketOnlyUninstalled\", true) === true;\n      const installed = new Map((((_a = getHandlers().manager) == null ? void 0 : _a.list()) || []).map((item) => [item.id, item]));\n      const loadIssues = (_b = getHandlers().manager) == null ? void 0 : _b.loadIssues, bundleIssues = (_c = getHandlers().manager) == null ? void 0 : _c.bundledInstallIssues;\n      const filter = el(\"label\", void 0, \"row\");\n      filter.dataset.marketListFilter = \"\";\n      const toggle = styleSwitch(el(\"input\"));\n      toggle.type = \"checkbox\";\n      toggle.checked = onlyUninstalled;\n      toggle.addEventListener(\"change\", () => {\n        settings.set(\"marketOnlyUninstalled\", onlyUninstalled);\n        render();\n      });\n      filter.append(el(\"span\", \"\\u53EA\\u663E\\u793A\\u672A\\u5B89\\u88C5\"), toggle);\n      container.append(filter);\n      const count = state.catalog.plugins.filter((entry) => !onlyUninstalled || !installed.has(entry.id) && !(loadIssues == null ? void 0 : loadIssues.has(entry.id))).length;\n      container.append(el(\"div\", `${count} \\u4E2A${onlyUninstalled ? \"\\u672A\\u5B89\\u88C5\" : \"\\u53EF\\u7528\"}\\u53D1\\u5E03\\u5305`, \"muted\"));\n      if (!count && !marketPluginId) container.append(el(\"div\", \"\\u76EE\\u5F55\\u4E2D\\u7684\\u63D2\\u4EF6\\u5747\\u5DF2\\u5B89\\u88C5\", \"notice\"));\n      if (marketPluginId && !state.catalog.plugins.some((entry) => entry.id === marketPluginId)) {\n        const missing = el(\"div\", \"\\u5F53\\u524D\\u5E02\\u573A\\u6682\\u65E0\\u6B64\\u63D2\\u4EF6\\u3002\", \"notice\");\n        missing.dataset.marketTargetMissing = \"\";\n        container.append(missing);\n      }\n      for (const entry of [...state.catalog.plugins].sort(comparePluginOrder)) {\n        const card = el(\"section\", void 0, \"card plugin-card\");\n        pluginIdentity(card, entry);\n        card.dataset.catalogKey = JSON.stringify([entry.id, entry.version]);\n        const current = installed.get(entry.id), same = (current == null ? void 0 : current.version) === entry.version;\n        const unavailable = (loadIssues == null ? void 0 : loadIssues.has(entry.id)) || (bundleIssues == null ? void 0 : bundleIssues.has(entry.id)) || !!(current == null ? void 0 : current.error) && !current.maintenance;\n        card.dataset.catalogInstalled = String(!!current || !!unavailable);\n        const bottom = el(\"div\", void 0, \"plugin-bottom\");\n        const status = el(\"span\", unavailable ? \"\\u5B89\\u88C5\\u6216\\u52A0\\u8F7D\\u5F02\\u5E38\" : current ? `\\u5DF2\\u5B89\\u88C5${same ? \"\\u6B64\\u7248\\u672C\" : \" \" + current.version}` : \"\\u672A\\u5B89\\u88C5\", \"plugin-status\");\n        status.title = status.textContent;\n        status.style.whiteSpace = \"normal\";\n        bottom.append(status);\n        const busy = installing.has(entry.id);\n        const install = button(busy ? \"\\u6B63\\u5728\\u5B89\\u88C5\\u2026\" : same && !unavailable ? \"\\u5DF2\\u5B89\\u88C5\" : current || unavailable ? \"\\u91CD\\u65B0\\u5B89\\u88C5\" : \"\\u5B89\\u88C5\\u6B64\\u7248\\u672C\", () => installEntry(entry));\n        install.disabled = !!((_d = getHandlers().manager) == null ? void 0 : _d.initializing) || bulkBusy || officialBusy || busy || same && !unavailable;\n        install.style.marginLeft = \"auto\";\n        install.style.flexShrink = \"0\";\n        if (busy) card.setAttribute(\"aria-busy\", \"true\");\n        bottom.append(install);\n        card.append(bottom, ...releaseNotesBlock(entry));\n        renderDependencyPrompt(card, entry);\n        markSearchable(card, entry);\n        container.append(card);\n      }\n    }\n    async function completeOfficialPlugins() {\n      var _a, _b;\n      if (bulkBusy || officialBusy || installing.size) return;\n      const client = getHandlers().market();\n      officialBusy = true;\n      officialStatus = \"\\u6B63\\u5728\\u51C6\\u5907\\u5B98\\u65B9\\u63D2\\u4EF6\\u5957\\u88C5\\u2026\";\n      render();\n      let completed = 0;\n      try {\n        const catalog = await client.getCatalog();\n        const manager = getHandlers().manager, installed = manager.list();\n        const saved = [...((_a = manager.loadIssues) == null ? void 0 : _a.keys()) || []].filter((id) => !installed.some((item) => item.id === id));\n        const { packages: plan, pending } = planOfficialPlugins([...installed, ...saved.map((id) => ({ id, name: id, enabled: false, active: false }))], catalog.plugins, (_b = catalog.core) == null ? void 0 : _b.version);\n        for (const entry of plan) {\n          if (scope.closed) return;\n          if (getHandlers().market() !== client) throw new Error(\"\\u5E02\\u573A\\u5730\\u5740\\u5DF2\\u6539\\u53D8\\uFF0C\\u8BF7\\u91CD\\u65B0\\u8FDE\\u63A5\\u540E\\u91CD\\u8BD5\\u3002\");\n          if (getHandlers().manager.list().some((item) => item.id === entry.id)) continue;\n          officialStatus = `\\u6B63\\u5728\\u5B89\\u88C5 ${completed + 1}/${plan.length}\\uFF1A${entry.name}`;\n          render();\n          planDependencies(entry, getHandlers().manager.list(), catalog.plugins);\n          const pkg = await client.getPackage(entry);\n          if (scope.closed) return;\n          if (getHandlers().market() !== client) throw new Error(\"\\u5E02\\u573A\\u5730\\u5740\\u5DF2\\u6539\\u53D8\\uFF0C\\u8BF7\\u91CD\\u65B0\\u8FDE\\u63A5\\u540E\\u91CD\\u8BD5\\u3002\");\n          if (!getHandlers().manager.list().some((item) => item.id === entry.id)) {\n            planDependencies(entry, getHandlers().manager.list(), catalog.plugins);\n            await getHandlers().manager.install(pkg);\n            completed++;\n          }\n        }\n        officialStatus = pending.length ? `\\u5DF2\\u8865\\u9F50 ${completed} \\u4E2A\\u5B98\\u65B9\\u63D2\\u4EF6\\uFF1B\\u5E02\\u573A\\u5C1A\\u672A\\u540C\\u6B65 ${pending.length} \\u4E2A\\u65B0\\u4E0A\\u67B6\\u63D2\\u4EF6\\uFF0C\\u8BF7\\u7A0D\\u540E\\u5237\\u65B0\\u518D\\u8BD5\\u3002` : completed ? `\\u5DF2\\u8865\\u9F50 ${completed} \\u4E2A\\u5B98\\u65B9\\u63D2\\u4EF6` : \"\\u5B98\\u65B9\\u63D2\\u4EF6\\u5DF2\\u9F50\\u5168\";\n      } catch (error) {\n        officialStatus = `\\u5DF2\\u5B89\\u88C5 ${completed} \\u4E2A\\uFF0C\\u8865\\u9F50\\u672A\\u5B8C\\u6210\\uFF1A${userErrorMessage(error)}`;\n      } finally {\n        officialBusy = false;\n        if (!scope.closed) render();\n      }\n    }\n    function renderMarket() {\n      var _a, _b, _c, _d, _e, _f, _g;\n      const manager = getHandlers().manager;\n      if ((manager == null ? void 0 : manager.storageError) || (manager == null ? void 0 : manager.initializing) && !browseWhileLoading) {\n        pluginCards();\n        return;\n      }\n      const pack = el(\"section\", void 0, \"card\");\n      pack.append(el(\"strong\", \"\\u5B98\\u65B9\\u63D2\\u4EF6\\u5957\\u88C5\"), el(\"div\", `\\u4E00\\u952E\\u8865\\u9F50 ${officialPluginIds.length} \\u4E2A\\u5B98\\u65B9\\u63D2\\u4EF6\\uFF1B\\u4FDD\\u7559\\u5DF2\\u6709\\u7248\\u672C\\u3001\\u8BBE\\u7F6E\\u548C\\u505C\\u7528\\u72B6\\u6001\\u3002`, \"notice\"));\n      const packActions = el(\"div\", void 0, \"actions\");\n      const complete = button(officialBusy ? \"\\u6B63\\u5728\\u8865\\u9F50\\u2026\" : \"\\u4E00\\u952E\\u8865\\u9F50\\u5B98\\u65B9\\u63D2\\u4EF6\", completeOfficialPlugins);\n      complete.disabled = !!(manager == null ? void 0 : manager.initializing) || bulkBusy || officialBusy || !!installing.size || !currentMarketState().client;\n      packActions.append(complete);\n      pack.append(packActions);\n      if (officialStatus) {\n        const status = el(\"div\", officialStatus, \"notice\");\n        status.setAttribute(\"role\", \"status\");\n        pack.append(status);\n      }\n      content.append(pack);\n      updateControls();\n      pluginCards();\n      content.append(el(\"h3\", \"\\u63D2\\u4EF6\\u76EE\\u5F55\"));\n      const catalog = el(\"div\");\n      const actions = el(\"div\", void 0, \"actions\");\n      const refresh = button(\"\\u8FDE\\u63A5 / \\u5237\\u65B0\\u5E02\\u573A\", () => fetchCatalog());\n      refresh.disabled = bulkBusy || !currentMarketState().client || !!currentMarketState().loading;\n      const importPackage = button(\"\\u5BFC\\u5165\\u63D2\\u4EF6\\u5305\", () => {\n        const file = doc.createElement(\"input\");\n        file.type = \"file\";\n        file.accept = \".json\";\n        file.onchange = async () => {\n          try {\n            if (!file.files[0]) return;\n            if (bulkBusy) throw new Error(\"\\u8BF7\\u7B49\\u5F85\\u63D2\\u4EF6\\u66F4\\u65B0\\u5B8C\\u6210\\u3002\");\n            await getHandlers().manager.install(JSON.parse(await file.files[0].text()));\n            notify(\"\\u63D2\\u4EF6\\u5305\\u5DF2\\u5B89\\u88C5\");\n          } catch (e) {\n            notify(userErrorMessage(e));\n          }\n        };\n        file.click();\n      });\n      importPackage.disabled = !!(manager == null ? void 0 : manager.initializing) || bulkBusy;\n      actions.append(refresh, importPackage);\n      if (((_b = (_a = getHandlers().manager) == null ? void 0 : _a.builtins) == null ? void 0 : _b.has(\"cards\")) && !getHandlers().manager.list().some((p) => p.id === \"cards\")) {\n        const restore = button(\"\\u6062\\u590D\\u5185\\u7F6E\\u5361\\u724C\", () => getHandlers().manager.restoreBuiltin(\"cards\"));\n        restore.disabled = bulkBusy;\n        actions.append(restore);\n      }\n      if (DEVELOPMENT) content.append(el(\"div\", ((_e = (_d = (_c = getHandlers()).market) == null ? void 0 : _d.call(_c)) == null ? void 0 : _e.baseUrl) || \"\\u79BB\\u7EBF \\xB7 \\u672A\\u8FDE\\u63A5\\u5E02\\u573A\", \"muted\"));\n      else if ((_g = (_f = getHandlers()).market) == null ? void 0 : _g.call(_f)) content.append(el(\"div\", \"\\u4E0B\\u8F7D\\u6765\\u6E90\\uFF1A\" + marketServerLabel(getHandlers().market().baseUrl), \"muted\"));\n      content.append(actions, catalog);\n      catalogCards(catalog);\n    }\n    return {\n      currentMarketState,\n      fetchCatalog,\n      filterPlugins,\n      pluginIdentity,\n      renderMarket,\n      selectPlugin(id) {\n        marketPluginId = pluginSearch = id;\n      },\n      isSelected(id) {\n        return marketPluginId === id;\n      },\n      start() {\n        const manager = getHandlers().manager;\n        if (settings.get(autoUpdateKey, true) === true && manager.list().length && !manager.storageError) return updateAllPlugins(true);\n        return fetchCatalog({ reuse: true });\n      }\n    };\n  }\n\n  // microclient/tools-shell.js\n  var styles = `\n:host{--sgs-bg:#231e16;--sgs-surface:#2d261b;--sgs-raised:#3a3020;--sgs-text:#f3e5c6;--sgs-muted:#c4b391;--sgs-accent:#edc577;--sgs-border:#675535;--sgs-danger:#ff9b8a;--sgs-font:\"Microsoft YaHei\",sans-serif;display:flex;gap:4px;color:var(--sgs-text);font:12px/1.55 var(--sgs-font);color-scheme:dark}\n*{box-sizing:border-box}[hidden]{display:none!important}\nbutton,input{font:inherit;color:inherit}button{border:1px solid var(--sgs-border);border-radius:6px;background:linear-gradient(var(--sgs-raised),var(--sgs-surface));cursor:pointer;padding:4px 8px;white-space:nowrap;min-height:28px}\nbutton:hover:not(:disabled),button[aria-expanded=true]{border-color:var(--sgs-accent);color:var(--sgs-accent)}button:disabled{cursor:default;opacity:.52}button:focus,input:focus,summary:focus{outline:2px solid var(--sgs-accent);outline-offset:2px}\n.trigger{display:flex;align-items:center;gap:4px;padding:0 6px;position:relative;min-height:24px;height:24px}.trigger .ui-icon{width:14px;height:14px}.trigger[data-badge]::after{content:'';width:5px;height:5px;background:var(--sgs-accent);border-radius:50%;position:absolute;right:2px;top:2px}.trigger[data-badge=error]::after{background:var(--sgs-danger)}\n:host-context(html[data-sgs-footer-collapse~=labels]) .trigger span{display:none}\n:host-context(html[data-sgs-footer-collapse~=labels]) .trigger{justify-content:center;width:26px;padding:0}\n.shade{position:fixed;top:30px;right:0;bottom:48px;left:0;z-index:9800}.panel{position:fixed;right:8px;bottom:49px;width:min(380px,calc(100vw - 16px));max-height:calc(100vh - 86px);z-index:9801;display:flex;flex-direction:column;border:1px solid var(--sgs-border);border-radius:10px;background:var(--sgs-bg);box-shadow:0 14px 40px #0009;overflow:hidden}\n.panel header{display:flex;align-items:center;justify-content:space-between;padding:9px 12px;border-bottom:1px solid var(--sgs-border);font-size:14px}.panel header button{min-height:24px;min-width:24px;padding:0;background:none;border-color:transparent;font-size:18px;line-height:1}\n.panel header,.message{flex:none}.content{padding:12px;overflow:auto;min-height:0}.content::-webkit-scrollbar{width:6px}.content::-webkit-scrollbar-thumb{border-radius:4px;background:var(--sgs-border)}\n.notice,.muted{font-size:11px;color:var(--sgs-muted);overflow-wrap:anywhere}.notice{padding:5px 0}.error{color:var(--sgs-danger)}.message{padding:6px 12px;background:var(--sgs-raised);overflow-wrap:anywhere;white-space:pre-wrap}\n.card{padding:10px;margin:0 0 8px;border:1px solid var(--sgs-border);border-radius:8px;background:var(--sgs-surface)}\nh3{font-size:13px;margin:13px 0 6px}p{margin:5px 0 8px}.actions{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.row{display:flex;gap:9px;justify-content:space-between;align-items:center;margin:10px 0}\n.plugin-search{border:1px solid var(--sgs-border);border-radius:6px}.plugin-update{background:#3b2e1b}.plugin-error{background:#392520}.plugin-update button{color:#231e16}.ui-icon{width:16px;height:16px;flex:none;vertical-align:middle}.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}.sgs-help-tip [role=tooltip]{z-index:10}\n${CONTROL_STYLES}${MARKET_STYLES}${FEEDBACK_STYLES}\n`;\n  function mountTools(slot, win, doc, request2) {\n    if (slot.querySelector(\"#sgs-toolbox-desktop-tools\")) return;\n    const host = doc.createElement(\"div\");\n    host.id = \"sgs-toolbox-desktop-tools\";\n    const root = host.attachShadow({ mode: \"open\" });\n    root.innerHTML = `<style>${styles}</style>\n    <button class=\"trigger\" data-open=\"market\" aria-expanded=\"false\" aria-controls=\"sgs-desktop-tools-panel\"><span>\\u63D2\\u4EF6\\u5E02\\u573A</span></button>\n    <button class=\"trigger\" data-open=\"feedback\" aria-expanded=\"false\" aria-controls=\"sgs-desktop-tools-panel\"><span>\\u5DE5\\u5177\\u7BB1\\u53CD\\u9988</span></button>\n    <div class=\"shade\" hidden></div>\n    <section id=\"sgs-desktop-tools-panel\" class=\"panel\" aria-labelledby=\"sgs-desktop-tools-title\" hidden>\n      <header><strong id=\"sgs-desktop-tools-title\"></strong><button type=\"button\" aria-label=\"\\u5173\\u95ED\\u9762\\u677F\" title=\"\\u5173\\u95ED\\u9762\\u677F\">\\xD7</button></header>\n      <div class=\"message\" role=\"status\" hidden></div><div class=\"content\"></div>\n    </section>`;\n    slot.prepend(host);\n    const find = (selector) => root.querySelector(selector);\n    const marketButton = find(\"[data-open=market]\"), feedbackButton = find(\"[data-open=feedback]\");\n    const panel = find(\".panel\"), shade = find(\".shade\"), body = find(\".content\"), message = find(\".message\");\n    const el = (tag, text2, cls) => {\n      const node = doc.createElement(tag);\n      if (text2 !== void 0) node.textContent = text2;\n      if (cls) node.className = cls;\n      return node;\n    };\n    const svgIcon = (name) => createIcon(doc, name, \"ui-icon\");\n    marketButton.prepend(svgIcon(\"package\"));\n    feedbackButton.prepend(svgIcon({ paths: [\"M20 16h-8l-5 4v-4H4V4h16z\", \"M8 8h8M8 12h6\"] }));\n    const call = async (data) => {\n      try {\n        return await request2(data);\n      } catch (error) {\n        throw new Error(String((error == null ? void 0 : error.message) || error).replace(/^Error invoking remote method 'sgs-toolbox:channel-shell:v1': (?:Error: )?/, \"\"));\n      }\n    };\n    const client = new PublicMarketClient(async (url, options) => {\n      const text2 = await call({ action: \"desktop:market\", url, probe: probing });\n      if (options.signal.aborted) throw new Error(\"\\u63D2\\u4EF6\\u5E02\\u573A\\u8BF7\\u6C42\\u5DF2\\u8D85\\u65F6\");\n      return new win.Response(text2);\n    }, { mirror: UPDATE_MIRROR && UPDATE_MIRROR + \"/plugins\" });\n    let probing = false, marketStarted = false;\n    function startMarket() {\n      if (marketStarted) return;\n      marketStarted = probing = true;\n      void client.start().finally(() => {\n        probing = false;\n      });\n    }\n    const post = (path, data) => call({ action: \"desktop:feedback\", path, data });\n    const contexts = /* @__PURE__ */ new Map();\n    let page = \"\", current, refreshing, refreshAgain, noticeTimer;\n    let startupUpdates = Promise.resolve();\n    const notify = (text2) => {\n      clearTimeout(noticeTimer);\n      message.textContent = text2;\n      message.hidden = false;\n      noticeTimer = setTimeout(() => {\n        message.hidden = true;\n      }, 4500);\n    };\n    function makeContext(tabId, initial) {\n      const scope = new ResourceScope();\n      const marketBody = el(\"div\"), feedbackBody = el(\"div\");\n      const prefsPending = /* @__PURE__ */ new Map(), waitingPreferences = {};\n      const { sequence = 0, ...firstState } = initial || {};\n      let latest = sequence;\n      const context = { scope, state: initial ? firstState : null, marketBody, feedbackBody };\n      const redraw = () => {\n        if (current === context) render();\n      };\n      const run = (operation, ...args) => {\n        if (scope.closed || !(initial == null ? void 0 : initial.session)) return Promise.reject(new Error(\"\\u6E38\\u620F\\u9875\\u5C1A\\u672A\\u5C31\\u7EEA\\uFF0C\\u8BF7\\u7A0D\\u540E\\u91CD\\u8BD5\\u3002\"));\n        return call({ action: \"desktop:guest\", operation, tabId, session: initial.session, args });\n      };\n      const mutate = async (operation, ...args) => {\n        var _a;\n        await run(operation, ...args);\n        const snapshot = await call({ action: \"desktop:guest\", operation: \"snapshot\", tabId });\n        if (((_a = snapshot.state) == null ? void 0 : _a.session) !== initial.session) throw new Error(\"\\u6E38\\u620F\\u9875\\u5DF2\\u5207\\u6362\\uFF0C\\u8BF7\\u91CD\\u8BD5\\u3002\");\n        context.update(snapshot.state);\n      };\n      const button = (label, fn) => {\n        const node = el(\"button\", label);\n        node.type = \"button\";\n        node.addEventListener(\"click\", async () => {\n          node.disabled = true;\n          try {\n            await fn();\n          } catch (error) {\n            if (current === context) notify(userErrorMessage(error));\n          } finally {\n            node.disabled = false;\n          }\n        });\n        return node;\n      };\n      const iconButton = (label, icon2, fn, cls = \"\") => {\n        const node = button(\"\", fn);\n        node.className = cls;\n        node.title = label;\n        node.setAttribute(\"aria-label\", label);\n        node.append(svgIcon(icon2));\n        return node;\n      };\n      const settings = {\n        get: (key, fallback) => {\n          var _a;\n          return (((_a = context.state) == null ? void 0 : _a.preferences) || waitingPreferences)[key] ?? fallback;\n        },\n        set(key, value) {\n          var _a;\n          const preference = ((_a = context.state) == null ? void 0 : _a.preferences) || waitingPreferences;\n          const previous = preference[key];\n          preference[key] = value;\n          if (!context.state) return;\n          const write = run(\"preference\", key, value);\n          prefsPending.set(key, write);\n          void write.catch((error) => {\n            var _a2;\n            if (prefsPending.get(key) !== write) return;\n            if (((_a2 = context.state) == null ? void 0 : _a2.preferences[key]) === value) context.state.preferences[key] = previous;\n            if (current === context) notify(userErrorMessage(error));\n          }).finally(() => {\n            if (prefsPending.get(key) === write) {\n              prefsPending.delete(key);\n              redraw();\n            }\n          });\n        }\n      };\n      const manager = {\n        list: () => {\n          var _a;\n          return ((_a = context.state) == null ? void 0 : _a.plugins) || [];\n        },\n        get initializing() {\n          return !context.state;\n        },\n        get storageError() {\n          var _a;\n          return (_a = context.state) == null ? void 0 : _a.storageError;\n        },\n        get loadIssues() {\n          var _a;\n          return new Map((_a = context.state) == null ? void 0 : _a.issues);\n        },\n        get bundledInstallIssues() {\n          var _a;\n          return new Set((_a = context.state) == null ? void 0 : _a.bundledIssues);\n        },\n        get builtins() {\n          var _a;\n          return new Set((_a = context.state) == null ? void 0 : _a.builtins);\n        },\n        install: (pkg, { updateOnly = false } = {}) => mutate(\"install\", pkg, updateOnly)\n      };\n      for (const operation of [\"enable\", \"reload\", \"rollback\", \"uninstall\", \"restoreBuiltin\"]) {\n        manager[operation] = (...args) => mutate(operation, ...args);\n      }\n      const handlers = { market: () => client, manager };\n      context.market = createPluginMarket({\n        doc,\n        content: marketBody,\n        settings,\n        scope,\n        getHandlers: () => handlers,\n        render: redraw,\n        notify: (text2) => {\n          if (current === context) notify(text2);\n        },\n        el,\n        button,\n        svgIcon,\n        iconButton,\n        browseWhileLoading: true,\n        waitingMessage: \"\\u6E38\\u620F\\u9875\\u5C31\\u7EEA\\u540E\\u53EF\\u5B89\\u88C5\\u548C\\u7BA1\\u7406\\u63D2\\u4EF6\\u3002\"\n      });\n      context.renderMarket = () => {\n        const search = marketBody.querySelector(\"input[type=search]\");\n        const selection = search && search === root.activeElement && [search.selectionStart, search.selectionEnd];\n        const scroll = body.scrollTop;\n        marketBody.textContent = \"\";\n        context.market.renderMarket();\n        context.market.filterPlugins();\n        body.scrollTop = scroll;\n        if (selection) {\n          const field = marketBody.querySelector(\"input[type=search]\");\n          field == null ? void 0 : field.focus({ preventScroll: true });\n          field == null ? void 0 : field.setSelectionRange(...selection);\n        }\n      };\n      const getAccount = () => {\n        var _a;\n        return ((_a = context.state) == null ? void 0 : _a.account) || {};\n      };\n      const inbox = createFeedbackInbox({\n        win,\n        scope,\n        getAccount,\n        post,\n        storage: { get: (...args) => run(\"mail-read\", ...args), set: (...args) => run(\"mail-write\", ...args) },\n        onChange(entry) {\n          context.unread = entry.unread;\n          replies.update(entry);\n          updateBadges();\n        },\n        onUnread() {\n        }\n      });\n      const replies = createFeedbackReplies(doc, scope, inbox);\n      const form = createFeedbackForm(win, doc, scope, getAccount, inbox.tokenFor, {\n        version: () => initial.version,\n        async post(path, data) {\n          const account = data.userId || \"\";\n          await run(\"mail-read\", `token:${account || \"guest\"}`, null, account);\n          return post(path, data);\n        }\n      });\n      if (initial) feedbackBody.append(replies.root, form);\n      else feedbackBody.append(el(\"p\", \"\\u6E38\\u620F\\u9875\\u5C31\\u7EEA\\u540E\\u53EF\\u63D0\\u4EA4\\u53CD\\u9988\\u5E76\\u67E5\\u770B\\u56DE\\u590D\\u3002\", \"notice\"));\n      context.focusFeedback = () => {\n        if (context.unread) replies.reveal();\n        else if (initial) form.elements.message.focus({ preventScroll: true });\n        else find(\"header button\").focus();\n      };\n      context.update = ({ sequence: incoming, ...state }) => {\n        if (incoming <= latest) return;\n        latest = incoming;\n        for (const key of prefsPending.keys()) state.preferences[key] = context.state.preferences[key];\n        if (JSON.stringify(context.state) === JSON.stringify(state)) return;\n        context.state = state;\n        inbox.check();\n        redraw();\n      };\n      if (initial) inbox.check();\n      return context;\n    }\n    function updateBadges() {\n      var _a;\n      const catalog = current == null ? void 0 : current.market.currentMarketState().catalog;\n      const upgrades = catalog ? findPluginUpdates(((_a = current.state) == null ? void 0 : _a.plugins) || [], catalog.plugins).filter((item) => item.status === \"update\").length : 0;\n      const failed = (current == null ? void 0 : current.state) && (current.state.storageError || current.state.issues.length || current.state.bundledIssues.length || current.state.plugins.some((item) => !item.maintenance && (item.error || item.enabled && !item.active)));\n      const marketLabel = failed ? \"\\u63D2\\u4EF6\\u5E02\\u573A\\uFF0C\\u6709\\u63D2\\u4EF6\\u5F02\\u5E38\" : upgrades ? `\\u63D2\\u4EF6\\u5E02\\u573A\\uFF0C${upgrades} \\u4E2A\\u63D2\\u4EF6\\u53EF\\u66F4\\u65B0` : \"\\u63D2\\u4EF6\\u5E02\\u573A\";\n      const feedbackLabel = (current == null ? void 0 : current.unread) ? \"\\u5DE5\\u5177\\u7BB1\\u53CD\\u9988\\uFF0C\\u6709\\u65B0\\u56DE\\u590D\" : \"\\u5DE5\\u5177\\u7BB1\\u53CD\\u9988\";\n      for (const [trigger, label, badge] of [[marketButton, marketLabel, failed ? \"error\" : upgrades], [feedbackButton, feedbackLabel, current == null ? void 0 : current.unread]]) {\n        trigger.title = label;\n        trigger.setAttribute(\"aria-label\", label);\n        if (badge) trigger.dataset.badge = badge === \"error\" ? \"error\" : \"\";\n        else delete trigger.dataset.badge;\n      }\n    }\n    function render() {\n      updateBadges();\n      if (!page || !current) return;\n      const node = page === \"market\" ? current.marketBody : current.feedbackBody;\n      if (body.firstChild !== node) {\n        body.textContent = \"\";\n        body.append(node);\n      }\n      if (page === \"market\") current.renderMarket();\n    }\n    const waiting = makeContext(null, null);\n    current = waiting;\n    function refresh() {\n      if (refreshing) {\n        refreshAgain = true;\n        return refreshing;\n      }\n      refreshing = (async () => {\n        try {\n          const { tabId, state } = await call({ action: \"desktop:guest\", operation: \"snapshot\" });\n          if (refreshAgain) return;\n          let next = contexts.get(tabId);\n          if ((next == null ? void 0 : next.state.session) !== (state == null ? void 0 : state.session)) {\n            next == null ? void 0 : next.scope.dispose();\n            contexts.delete(tabId);\n            next = null;\n          }\n          if (state && !next) {\n            next = makeContext(tabId, state);\n            contexts.set(tabId, next);\n            const context = next;\n            startMarket();\n            startupUpdates = startupUpdates.catch(() => {\n            }).then(() => {\n              if (!context.scope.closed) return context.market.start();\n            });\n          } else if (state) next.update(state);\n          next ||= waiting;\n          if (current !== next) {\n            current = next;\n            message.hidden = true;\n            render();\n            if (page === \"market\") void current.market.fetchCatalog({ reuse: true });\n          }\n        } catch (error) {\n          if (current !== waiting) {\n            current = waiting;\n            render();\n          }\n          if (page) notify(userErrorMessage(error));\n        }\n      })().finally(() => {\n        refreshing = null;\n        if (refreshAgain) {\n          refreshAgain = false;\n          void refresh();\n        }\n      });\n      return refreshing;\n    }\n    function close(focus) {\n      if (!page) return;\n      if (focus) (page === \"market\" ? marketButton : feedbackButton).focus();\n      page = \"\";\n      panel.hidden = shade.hidden = message.hidden = true;\n      marketButton.setAttribute(\"aria-expanded\", \"false\");\n      feedbackButton.setAttribute(\"aria-expanded\", \"false\");\n    }\n    for (const [button, name, title] of [[marketButton, \"market\", \"\\u63D2\\u4EF6\\u5E02\\u573A\"], [feedbackButton, \"feedback\", \"\\u5DE5\\u5177\\u7BB1\\u53CD\\u9988\"]]) {\n      button.addEventListener(\"click\", () => {\n        if (page === name) {\n          close(true);\n          return;\n        }\n        close(false);\n        page = name;\n        panel.hidden = shade.hidden = false;\n        find(\"header strong\").textContent = title;\n        button.setAttribute(\"aria-expanded\", \"true\");\n        render();\n        if (page === \"market\") {\n          startMarket();\n          find(\"header button\").focus({ preventScroll: true });\n          void current.market.fetchCatalog({ reuse: true });\n        } else current.focusFeedback();\n        void refresh();\n      });\n    }\n    find(\"header button\").addEventListener(\"click\", () => close(true));\n    shade.addEventListener(\"click\", () => close(true));\n    doc.addEventListener(\"click\", (event) => {\n      if (!event.composedPath().includes(host)) close(false);\n    }, true);\n    doc.addEventListener(\"keydown\", (event) => {\n      if (event.key === \"Escape\" && page) {\n        event.preventDefault();\n        close(true);\n      }\n    });\n    win.addEventListener(\"sgs-toolbox-accounts-state\", () => void refresh());\n    setInterval(() => {\n      if (!refreshing) void refresh();\n    }, 1200);\n    render();\n    void refresh();\n  }\n  var request = window.__SGS_TOOLBOX_CHANNEL__;\n  if (typeof request === \"function\") {\n    const attach = () => {\n      const slot = document.getElementById(\"sgs-window-core\");\n      if (!slot) return false;\n      mountTools(slot, window, document, request);\n      return true;\n    };\n    if (!attach()) {\n      const observer = new MutationObserver(() => {\n        if (attach()) observer.disconnect();\n      });\n      observer.observe(document.body, { childList: true, subtree: true });\n    }\n  }\n})();\n";
const MICROCLIENT_BUILT_IN_AUDIO = [{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.0/guan-yu.mp3","sha256":"5ac8329bf5f38375d382e41cdffaec8b444bb8e4d9600db9a256ddf947fc4159","bytes":3328996},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.1/genshin-dawn-winery.mp3","sha256":"f13a2ef1f4b19bac8a4e90f0f47d9139dc47c68638d9a4d1a1185728cba90d94","bytes":1642796},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.1/genshin-liyue.mp3","sha256":"eee87621a1cf6cf28e058e89dbd23908256073240a7c6d67f4549719f77ff70a","bytes":6633260},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.1/genshin-rapid-as-wildfires.mp3","sha256":"39cd5d4f28fe8f26d47374456c15e733f0b82d1b8640eb728d947b31d6c08c39","bytes":6232940},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-cao-command-the-army.mp3","sha256":"cee74d02bc71136f12faa078a4a08a0b73b7ab307c3a6733ae78cbd907af3505","bytes":48740},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-cao-do-not-anger.mp3","sha256":"89c21e8a9c44762f19261f1d703e37f102a489debf10d61d54bbe84309522b9b","bytes":61124},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-cao-execute-him.mp3","sha256":"d841bf3a6ac7c6aa48552092fbf57d302cc3961cc021beae87192461c4d1a891","bytes":16700},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-cao-fight-our-enemies.mp3","sha256":"362ea2206aeec6ce85183bda78ffaa9905db000d068f8c07d9dcc8ebeb25b6ce","bytes":82868},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-cao-friendly-fire.mp3","sha256":"5e4dff76e09a832923adbb8b65c53251893b713b073a742dce566d889ca09786","bytes":12140},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-cao-get-out.mp3","sha256":"95044b4cdceb5e65cf6d63ef0c53a951ee35f4a0ddfb186b533274b2fd5236e4","bytes":13724},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-cao-hold-xuzhou.mp3","sha256":"cb29d56cd2a288bdb8ea5aa64427e6901d60819f3352f257a2c8c9634ebefd2d","bytes":41852},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-cao-how-did-it-vanish.mp3","sha256":"ccb736249d0aa5e9397ca70dc362b670335b33b53c5dba1b1194fbfb511ac0c2","bytes":27212},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-cao-impossible.mp3","sha256":"1f039918836326d92e61d4cd4649985c32cf7c35063739dcc983a2fe3a454019","bytes":41924},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-cao-need-half-a-month.mp3","sha256":"4fd078691ec63c7bee2bcbb97b7ee9a18a7cd4a5580417fbcc4f067a56595269","bytes":25868},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-cao-quite-possible.mp3","sha256":"12652598aa7f0fb7994f1d07382f6887f9368349e424c57b844126cea390466e","bytes":16436},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-cao-summer-night.mp3","sha256":"5219e1128abfe135b8921866b2cc2345af0b235f39c4e56eb7dcf94db0f4d99e","bytes":56420},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-cao-there-can-be-eight-buns.mp3","sha256":"3ca65290d3a62b3de5d6402fa2b91b2f0497ad981b53a97c98c8dfc298659096","bytes":25460},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-cao-toast-warrior.mp3","sha256":"62e50e089c34b166a09d2f31f4fb576636282e61fa2aa3852d9763ffe01c0b51","bytes":27692},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-cao-victory.mp3","sha256":"2ffc5a3ae026501ba58fe1689d4e283179e5a7162d6d3ea77eea41db8a8baaec","bytes":18476},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-cao-what-did-you-say.mp3","sha256":"c4f6f81f66922af519952e865790e0f4fc5798dbd39eb9cbf092682705cd3451","bytes":12764},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-cao-xuzhou-is-mine.mp3","sha256":"70a2f013ee557cd64e9e1942a2f1c387e243ef78c799cdc9d936477907539876","bytes":32756},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-cao-you-are-an-assassin.mp3","sha256":"f5253a76182f145df010014dc8b7970a81392152292e49aa8394a37baa1c3169","bytes":39404},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-cao-your-wine-too-cheap.mp3","sha256":"4d5fac3e34c38aac27f96fe18fadbf85d8d1013ae61928b6c3a9e8b6dfc49615","bytes":31004},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-empress-decree.mp3","sha256":"238e42eca9721fce83077602c8eaca530e765ab21dda6636ce08dc9c92660f4c","bytes":23228},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-empress-protect.mp3","sha256":"3f8bc1d52199d21e5ea4a9f9a460da53ba6457051fdb28eb4afdb68f4205c98c","bytes":30332},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-guan-enemy-kill.mp3","sha256":"aad18ac7359b0a766dfcfca75892a7b6a808576d34704520ea1364f717c0ba82","bytes":11564},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-guan-go-and-return.mp3","sha256":"e80241970fa25baee1887d1646f648945f92995aff5dcc0b4c6a6d7cce8ef366","bytes":37700},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-guan-one-life-fame.mp3","sha256":"287dde93a8db3761c62f5d2afe32befb620aec4ae700de020a0d3dc7bb411523","bytes":55820},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-guan-raise-to-fight.mp3","sha256":"a067cc464add2fbec695f8efcb52ad3615eed9f7273d9f33871d3109718cbbb2","bytes":35852},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-guan-wait-third-brother.mp3","sha256":"991dc9e7b2b9c29148cb4b0270df36c1e1fd977ac530dfbbe399687faab4a08e","bytes":18644},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-guan-why-borrow-wine.mp3","sha256":"4dc07116f1b55ff55734d7b4789164742f659cb5de4d82072be6e0c200e055d1","bytes":35468},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-liu-a-lifetime-at-war.mp3","sha256":"78be757b77c6fd3a214d66a999e9a94e55bdae07a661ce58f4f12ef1756fcbfb","bytes":28988},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-liu-heartless-sword.mp3","sha256":"3f04f2f8cfa90eba5699c0a67f89ac00eb210bf8e42ab09530252f53cfdbbfc5","bytes":27764},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-liu-honor-and-disgrace.mp3","sha256":"bc4d90a80f449f0ad5dda9981b18503d5300fe68d8f5166604586edbdc4799c3","bytes":18692},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-liu-keep-dancing.mp3","sha256":"dbcb449a4146cc7bca7ef6275576bbe68acaa1c41b95be162407e41cb53fdc3a","bytes":32588},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-liu-let-him-think.mp3","sha256":"d797bf3035a9392647430130291909c74264cb4bdf8c57c0645d7739bee7e0ff","bytes":24476},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-liu-listen-heaven-earth.mp3","sha256":"78876aeb30409a4c5f39ec19cbce2a9bce6d1e75802c65fdb3e97b69b1af1619","bytes":51524},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-liu-my-brother-invincible.mp3","sha256":"4c2fea82d28a560e462c5ef8efc35fde6514f226c66719371971a54a1d3ea8ef","bytes":23180},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-liu-quick-let-him-in.mp3","sha256":"1066d260cdb400a3fd169d6f3f79a63e241e81b269b480ebf4d837f44800b5c9","bytes":17276},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-liu-work-together.mp3","sha256":"368cc9af6c88b641d58370ace861fc67315298b41753df15cadd20eb61241be3","bytes":52244},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-lu-fetch-halberd.mp3","sha256":"ddc2fb56f174ecc9745a45c58021d182bdc11c83f613a3e91ca0cd90905a917c","bytes":41948},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-lu-heaven-decides.mp3","sha256":"643f36b464fd5b74244ede9d0caf34a61bc659c33e2011eb0592566d9bf4ee57","bytes":31628},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-lu-where-is-bow.mp3","sha256":"1db2fdd02229cae0fd68a33c575b0e18a930699e574da7be628e70d3e985fe6d","bytes":16220},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-lusu-one-heart.mp3","sha256":"cf704a1341655d4145a48ba46a24eac00bf017f37571e18e063c605872015cf6","bytes":28268},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-lusu-remember.mp3","sha256":"326a7b8263793a2e603c16e9e532fe3fb0e98ec39fa224bc1e978f58b4c74bc1","bytes":8876},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-lvbu-another-arrow.mp3","sha256":"b98ada166efe25e5fa4d13df92598842aeec6d1ad14bbcce91acb776656679d6","bytes":14636},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-lvbu-fight-as-you-like.mp3","sha256":"ea831f3c12d6ff2450cea901e867dceb1621b25b7954f5a01875433b5e465705","bytes":11948},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-lvbu-follow-me.mp3","sha256":"f3e965b1d773bf46b6c5dd6ece58a330c41ae7225a0931042ac98b6e697288e3","bytes":9260},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-lvbu-one-arrow.mp3","sha256":"768db0c7ae881783de90aa5d6d587e36a2f318795a633ae2eb0e31f45303608d","bytes":19628},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-maid-two-swords.mp3","sha256":"82a0aa367d6e6c9d176673f21afdd37b19d44be22ea838567f64126741713913","bytes":17372},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-maid-use-sword.mp3","sha256":"7abdb4d64c1ea3c3ac4a8d4272e43047bc8cd28bbaa2323f79624f7b9819d7cf","bytes":40268},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-pan-axe-thirsty.mp3","sha256":"8db2417aac9b39912377f5e91b3e84917b7f7be7aafbc9dacfe834fa42750534","bytes":29516},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-sima-brag.mp3","sha256":"9d27368aaf48892f7daf6c467741d49a57d5d07db87cc3bcd5ce54ed2ed637d3","bytes":21740},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-sima-end-fight.mp3","sha256":"15d288ff4cec6a089e50a5f0eed5de289acae52e39e8811dada9e586f57e86f7","bytes":40364},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-sima-hear-me.mp3","sha256":"87a466ea117f72bb6bf3b01bab570fa4894785590f1dcfb4b57b9f81276ba03a","bytes":13676},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-sima-retreat.mp3","sha256":"60e3f8a25e24e93b872e0c8289e373a032e36adfb2e302845d69512864489524","bytes":12332},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-sima-watch-for-ambush.mp3","sha256":"256d5389338c6aaeba00034be22aa96e2d9554f32e920559ce11ea3e05d3b58e","bytes":24812},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-ssx-cruel-mother.mp3","sha256":"bdfff33d2a542a527b2eaee726dc29a5a50eb38b2f6c64a437f7496d69da9ea3","bytes":30812},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-ssx-dont-come-near.mp3","sha256":"404ef27472087cac9602f645db6da1ca1bd5715cd12a150f1ec4f92fcc484e4d","bytes":30380},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-ssx-fate-go.mp3","sha256":"8e24a5a21134a33a2bd3ef51421092ce2b02ca18a7784501788dbf2a21464c6b","bytes":25652},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-ssx-last-to-know.mp3","sha256":"7b5007157820f3b55ebfa9bae62daa2b79b51f0a8a71dc002de209144cc68ffa","bytes":35684},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-ssx-no-marriage.mp3","sha256":"206b1cd193ee7878407116d7c1ee82be2dd378ab0cfee31fc493592b716fbe93","bytes":27596},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-ssx-not-a-gift.mp3","sha256":"a549069a240f850f0ac7e4d1f71ae19cf56f3400643838ba908198d9f662121a","bytes":27980},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-ssx-old-man.mp3","sha256":"93c77ee1bcadda812f0f2280a73cd6decf7907bb95894d8386c7362fae5170d1","bytes":26924},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-ssx-stand-back.mp3","sha256":"59217f0083d210e14cf5c178fc8b699fe483eefb04a311b8ee994cb9c3e619bf","bytes":11372},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-ssx-stay-by-you.mp3","sha256":"7712cdbb144be3af8f2a0e245c3deeada4af1a9ce30aa1c6e622fbe4afe8850b","bytes":29996},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-ssx-sword-sharp.mp3","sha256":"931afe11b40596c679d2e9a178735d25bd3e5ef48b0f2a85ab63d02d1cb969ab","bytes":19724},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-ssx-too-cruel.mp3","sha256":"cabb987373c89db04e242b894bf132c18c9648d902eb3ea26d4cfe9af953473e","bytes":17084},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-ssx-what-talk.mp3","sha256":"59a8f068bfec93115e546383e045edc60513600b1299c43bae122b25863c0da2","bytes":17804},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-sun-cannot-be-done.mp3","sha256":"a9bdf493cb496f96fd9883287e8c529917fde8ad9263d1ccb455d089fa9b71c4","bytes":17564},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-sun-who-rules-jiangdong.mp3","sha256":"ab1a60788acf81b214cbd0c045e6e9974f5b62a8c782747806dc77d22f9d6855","bytes":75596},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-wu-did-you-know.mp3","sha256":"a9b2576f909d8c284dcccb2890bb1bc0f2afe239d138c8fcc43c42ce669ec3ae","bytes":20132},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-wu-do-anyway.mp3","sha256":"2e57efc24171fd03eccc5ab1f2af2b46637d2179764897b72952e1f10c5dc529","bytes":23468},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-wu-do-not-worry.mp3","sha256":"6a43f6f52940853eab65dd882174b9181e54fb9545e6ef611f90708f65fb3428","bytes":21284},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-wu-family-inheritance.mp3","sha256":"a91091d865edc1766907ce1cb05691fdaed64f7a0ef23ced63ccee93a76876a0","bytes":30332},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-wu-forthright-question.mp3","sha256":"39fafd3839b067fb93db2554aafdaa3d4b9e28694b742c5195897d329d429831","bytes":24140},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-wu-go-sleep.mp3","sha256":"e99b4288c2096fc2e4478d949a498ce0fb64729b0c25eeb46880c4611021c45f","bytes":26252},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-wu-hero-praise.mp3","sha256":"41b28581bda1e89dabef6bf387318253b6866195ad2dda3544b56d48e7a63a48","bytes":53468},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-wu-hold-it.mp3","sha256":"c9565a9c106a8245f336c150e78a5a07916c4df4be58f17d8335c846d7270215","bytes":43244},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-wu-how-dare-say.mp3","sha256":"3c5ddb68fc4320778cebeff9dadafb48a131a90958de8c4d4f0911a04c4f4863","bytes":24476},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-wu-how-many-cups.mp3","sha256":"f25760512a4d09baa0d786a36ae7d4ef60889cbacda25638f6f531c6c9ea6b0a","bytes":34436},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-wu-hundred-cups.mp3","sha256":"90c745839599c0f608a023cedab94c8e09ffd9e7e4ef6efc3f87366274a4a750","bytes":31556},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-wu-hundred-years.mp3","sha256":"8832b7c6a1de068708f38ee34e8ff36d2fa27ea747d426f8da5c56fafc008071","bytes":22316},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-wu-keep.mp3","sha256":"542cc7bd83183b303f3d9d43c52d20e84afa5b1e7d7bf004fc37eee7fda9a3f6","bytes":22076},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-wu-must-go.mp3","sha256":"f4a3e407d8336f4f01d51df5081b68b66a6ef1ea3dee6e4f9a8edac705d96c26","bytes":22580},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-wu-not-enough-wine.mp3","sha256":"9fdc0bdd77024980c4651f64e3de2d57a79de25af1a16b1fe5d6d8e0d7aec090","bytes":32012},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-wu-pleased.mp3","sha256":"df46ecfc7c066a96205a914c47494e2352f3691ff2474084b39b602dff804a99","bytes":30092},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-wu-sleep-anyway.mp3","sha256":"0b175a5dc4ea3d29206fe98636e4bf62b7dc1312cf3a19573ba0e9f981cba408","bytes":42236},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-wu-sun-liu-alliance.mp3","sha256":"4b4669761e1955e3133bd0ae7b2ec7b8ae5a7d1a28874bc3baf0f16a39ff53e7","bytes":45788},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-wu-take-your-seat-tight.mp3","sha256":"37659c261bdf01567ee384bcb9728ca21b32d3b36872b120a8ce9a8a5ec7b8e8","bytes":10460},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-wu-willing.mp3","sha256":"9ec6c2ab705c25299e5743f1a601664d3500de795a081c28906d26dd8859d939","bytes":22604},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-xiao-defeat-cao-by-fire.mp3","sha256":"2452ad4f4b327ccca305f046f2ec54acebd4dfa29159670148eeabadf87b7fc0","bytes":97964},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-xing-name-and-fright.mp3","sha256":"d477fd2021288ea6d8b8828e58597e258b599a575d36b06b7cec53ca98e55586","bytes":31388},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-xq-check-wife.mp3","sha256":"954fdc4fce8b6d9064313ac3e37d57e0b7002aff05869456030f654f4edf0415","bytes":38012},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-xq-cure.mp3","sha256":"6f4b07224b70e1f2e0d846277c0db64eb95c90fd424a7c3c033cc89858ccb5f3","bytes":31532},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-xq-ferryman-praise.mp3","sha256":"554739cbc023ac12f08be564d20f1eef7a605589d255dad6127f408d24282fd6","bytes":25772},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-xq-fire-attack.mp3","sha256":"277dc75540bc9c33a624d3b9dc58de96fd16cd783e155e5eece752c8a0082be4","bytes":44924},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-xq-go-ahead.mp3","sha256":"f560f477026d6a2fc21bd3f593cbf71c125147ab2e1a849ac79b699440f19cde","bytes":21404},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-xq-missing-east-wind.mp3","sha256":"9953952af1bf3735dbd843d86b0c55217d0071379efe190da3af96d65bc16f6c","bytes":55724},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-xq-no-fisherman.mp3","sha256":"ca5c81d73ba0378b868256ed392858ff4e69efdcdd0c540be6a7e8125954cfbe","bytes":25364},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-xq-quick-boat.mp3","sha256":"c4891d5c255851a071bc9595ec0999cd2c4ae6b71e94dde427e567f0eba261f8","bytes":33500},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-xq-use-fire.mp3","sha256":"a4fc434cbf97d709cb75206586ca61152422a6ff01545d2b8f84338270e8fab2","bytes":21740},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-xq-waiting-outside.mp3","sha256":"1d6313fdeebe80e25055664d3e64ef615411434477d025ddbd3b37e6aea22a72","bytes":24476},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-yuan-bring-honey-water.mp3","sha256":"7f3e38532a1189271d3c9177d7c56b829af2d7e1a7dd60719553577594427b27","bytes":33068},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-yuan-retire.mp3","sha256":"b1586f08a6264001521c61168441926a1f8ea526426fc96fb501931febaf6175","bytes":43628},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-yuanshu-audacity.mp3","sha256":"d3468bbd9e798cd73a58df86aaf9f8575495607568a805a5e8a8b699f678501f","bytes":21164},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-yuanshu-fork-out.mp3","sha256":"cc319797fd9d4e03263a9fe712e91986d289aaccc341d9cb8d305b074e964272","bytes":9644},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhang-be-the-vanguard.mp3","sha256":"ae8a92542ae6503093775a5f44762986d44d2ded65177a80623a3f50d76dc45d","bytes":17540},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhang-bridge-torn.mp3","sha256":"5eb06692f2b10986fa534dfff31f49651addb53bc69b1d1daba5abbf07fc2d94","bytes":26540},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhang-come-and-face-me.mp3","sha256":"a72a82fa8ab8aac5dd0d5684b20ed00bc41fcc95c5430aa435d2f9be7ef12958","bytes":32204},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhang-go-rescue-brother.mp3","sha256":"860048d6b5bcb34560f9c9487499f349c0cabe321124038039f7ce40f4bde5f2","bytes":35420},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhang-grab-your-weapon.mp3","sha256":"f7af5af6a68fb7b6e9679732f44391f5b2c8f17dcf50f3cf1d29d9701f3b297a","bytes":23060},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhang-is-it-the-command-chair.mp3","sha256":"79e49efa12ca30aebaff7ca289d5a5f63795e6b5547175efa6661f7329cd3a43","bytes":39308},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhang-one-incense-stick.mp3","sha256":"deb69b45ff3da3fc68a2b5b227e9de7980901fdb42c1b37f134ddd9f3d8e7420","bytes":24428},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhang-poke-holes.mp3","sha256":"4a0aba641f0b13806f0b7a0576d4fb76e6b92b8546f0fcb4eb4fdccaacbc9cf6","bytes":30020},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhang-three-hundred-rounds.mp3","sha256":"fe8e59f855f74d2ca54e2fbb5fc88db41cdd959443065cd951962b6137ae2c8a","bytes":30140},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhang-who-are-these-men.mp3","sha256":"be2acbb37b612f04caa9ef299a11f906c3e60d2fd69db4dacf8157ed9dac3f2f","bytes":23972},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhang-why-not-my-brother.mp3","sha256":"ff558abadcf0ea0f5a2bf08080cf8c4e9110c571103fad5c3830e3283db9ebb3","bytes":28004},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhou-burn-supplies.mp3","sha256":"19d5ca7c4a5630002b54f4fc1ee07108ffffad35ed865621e8365f5736f84495","bytes":15596},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhou-cut-reinforcements.mp3","sha256":"e6a502733e28b71a4bc3c8bb06976ffda5ee1b06d7304591e613ea78187481e8","bytes":15020},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhou-enemy-plan.mp3","sha256":"2bd3613f1426de17e31d0ca5ab7c9cce427f40b418a0db975f38ee46b7a8a0cc","bytes":16748},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhou-fire-attack.mp3","sha256":"9e11e7badb00a6e6660a7b3aa1b1322251a7ff13b59e4e0fd1e50bd24a11027a","bytes":21740},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhou-fire-backlash.mp3","sha256":"954fb22111005e18498f6ee04a44f70df5a9340eb3d4c126a14833befd7f3f4c","bytes":21164},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhou-have-cure.mp3","sha256":"07f2694de65298c8944ac9c8ad13b07c7c03bcd798c7882445ef9f60e09cf632","bytes":15788},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhou-light-fire.mp3","sha256":"923db6e7dae34b97bcc708bd06c72d9ec27c2a08d233262a813bf17df1dd2276","bytes":12716},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhou-missed-wind.mp3","sha256":"7aa68e3638a761019925487c710a9218e10c9911369629092b43c2790a061981","bytes":19820},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhou-planned.mp3","sha256":"166a795b42c231f039efe8e3e794e7e95dfd5beacafc1ecf40ac7e1b2b72c6ef","bytes":17708},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhou-river-decision.mp3","sha256":"60c9d839e56f1ea731ec99bd4295797960539bc385e0ca4ee92d8ebf66755e17","bytes":18284},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhou-two-enough.mp3","sha256":"fd5967bc6e405db74a90cf966b8261fb658a73ab6038b6f2743b51f93e94ee12","bytes":11948},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhou-victory-outnumbered.mp3","sha256":"70447cb04625e1357394285c5cb0a50075cc31d57baf2df5708c8a53d0ece60c","bytes":20204},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhou-war-imminent.mp3","sha256":"d038005521f6ac65d6d5b948d4e2ab82ccd3e428b8bdc4534e93f92e90a6a32e","bytes":13484},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhou-what-a-genius.mp3","sha256":"5dcb43446e30d3f08f64d523bf701f74a12f4c0325f850d24a84fb9992e1bdf0","bytes":29588},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhou-which-two.mp3","sha256":"add26985d87f04e23a2ac655b877d1c7202fa753759ec8aad08f403d899e3111","bytes":12716},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhuge-ashes.mp3","sha256":"3e175f816ed36c8f7cf3c0c4437e4d08b61629834fa79dd1475016d4ea21e626","bytes":28460},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhuge-coincidence.mp3","sha256":"f0af8016583660cc31b21eef4e4abdd2283ba95ca27fd00b457cca441f771bf3","bytes":8108},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhuge-exhausted-army.mp3","sha256":"717a8de853b1d80cf7cd5f72904f6035e628b00db006f83f85e077a7b0d728f7","bytes":19436},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhuge-fan.mp3","sha256":"c1aa4ff4dc23a1b9fe05c0b7459eee4d2b2049ade9bcf1e6c77ab15575baa05a","bytes":21932},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhuge-finish-plan.mp3","sha256":"17553a17e9cd278e7e519628ca92f4739dcd39bc33a07398835d52cbb5265103","bytes":22892},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhuge-lead-with-bows.mp3","sha256":"ab2a2bc624181d17c881ed5c3c868408dfa02e3d86efca503d00de288c9668b7","bytes":10796},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhuge-not-concerned.mp3","sha256":"320fc7c57e871b086c4c51e3bb7a6c31ca1f04b503be4278eb73d6452c94c6cb","bytes":17324},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhuge-old-traitor-retreat.mp3","sha256":"e6c7c4780ec9a379f41d542f4d2eadd956015f148f962d2fbd729539d9fb0888","bytes":13676},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhuge-only-three-days.mp3","sha256":"2c2deaf85bcfbb69bdede590e075cdbf6f0e56355660a50032dd0790f972d41c","bytes":8684},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhuge-stop-war.mp3","sha256":"b3d5af5694eb405dd7c483b2cafacb8607b737ea7366187f041c3235762047ef","bytes":22124},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhuge-summon-wind.mp3","sha256":"a86071322de3d6c40513d343dfecbe5c52ff28957c38b20b3ec08889a263fb40","bytes":13484},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhuge-vile-words.mp3","sha256":"3b690b0fb8ea9e937feb5d104ad40f74f8ddcf1e1e60168248ac60b08c9333d8","bytes":28652},{"url":"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/9567120ebb7c99f3be70705a3d03a08e0bea2dbb/standalone/audio-schemes/audio/audio-schemes/1.0.2/voice-zhuge-wooden-ox.mp3","sha256":"6b3123c7b22c04d128980d1ee5786c3ca1ef5a48a4bb0384e1107d64eb97778d","bytes":17900}];

const { app, BrowserWindow, clipboard, ipcMain, screen, session, shell } = require('electron');
const windowPreferences = typeof MicroclientWindowPreferences === 'undefined' ? null
  : MicroclientWindowPreferences.createWindowPreferences({ app, screen });
// The official shell creates its main window first. Resize it once only;
// payment/login popups and subsequent user resizing retain their own sizes.
app.once('browser-window-created', (_, window) => windowPreferences?.apply(window));
const fs = require('fs');
const path = require('path');
const code = fs.readFileSync(path.join(__dirname, 'toolbox.js'), 'utf8');
const installedPackage = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')); } catch (_) { return {}; } })();
const CHANNELS = [{ id: 1, name: '官服' }, { id: 3, name: '4399' }];
function channelFile() {
  let base;
  try { base = app.getPath('userData'); } catch (_) { base = process.env.APPDATA ? path.join(process.env.APPDATA, 'SGSOL') : path.join(__dirname, '..'); }
  return path.join(base, 'sgs-toolbox-channel.json');
}
function readChannel() {
  try {
    const value = JSON.parse(fs.readFileSync(channelFile(), 'utf8'));
    const packageId = Number(value && value.packageId);
    return Number.isInteger(packageId) ? packageId : null;
  } catch (_) { return null; }
}
function channelList() {
  const login = Array.isArray(installedPackage.LoginURL) ? installedPackage.LoginURL : [];
  return CHANNELS.map(channel => ({ ...channel, url: login[channel.id - 1] }))
    .filter(channel => typeof MicroclientAccounts === 'undefined'
      ? typeof channel.url === 'string' && !!channel.url
      : MicroclientAccounts.loginChannel(channel.url) === channel.id);
}
function channelPackageId(fallback) {
  const channels = channelList();
  if (typeof MicroclientAccounts !== 'undefined') {
    const primary = MicroclientAccounts.readTabs(path.dirname(channelFile()), channels)?.tabs[0];
    if (primary) return primary.channelId;
  }
  const saved = readChannel();
  if (saved !== null && channels.some(channel => channel.id === saved)) return saved;
  const value = Number(fallback);
  return Number.isInteger(value) && value > 0 ? value : 1;
}
function channelState() {
  const channels = channelList();
  const installed = Number.isInteger(Number(installedPackage.packageId)) ? Number(installedPackage.packageId) : 1;
  const running = Number.isInteger(Number(global.PackageId)) ? Number(global.PackageId) : installed;
  return { running, channels };
}
if (typeof module !== 'undefined') module.exports = { channelPackageId };
const mainFrames = new WeakMap();
const crypto = require('crypto');
const https = require('https');
const UPDATE_SOURCES = [
  'https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/main/microclient/',
  'https://dl.3gs.xyz/microclient/'
];
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const versionOf = source => { const match = /^\/\/ 三国杀OL工具箱 · 微端 (?:LITE|FULL|MAX) · (\d+\.\d+\.\d+)\r?\n/.exec(source); return match && match[1]; };
const maxInstalled = code.startsWith('// 三国杀OL工具箱 · 微端 MAX · ');
const compare = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i] ? 1 : -1; return 0; };
function updateFile() { return path.join(app.getPath('userData'), 'sgs-toolbox-script-update.json'); }
function valid(entry) { return entry && typeof entry.source === 'string' && Buffer.byteLength(entry.source) <= 12 * 1024 * 1024 && versionOf(entry.source) === entry.version && hash(entry.source) === entry.sha256; }
function loadUpdate() {
  try { const value = JSON.parse(fs.readFileSync(updateFile(), 'utf8')); return valid(value.current) && compare(value.current.version, versionOf(code) || '0.0.0') > 0 ? value : null; }
  catch (_) { return null; }
}
function saveUpdate(value) {
  const file = updateFile(), temp = file + '.tmp';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try { fs.writeFileSync(temp, JSON.stringify(value), { mode: 0o600 }); fs.renameSync(temp, file); }
  finally { try { fs.unlinkSync(temp); } catch (_) {} }
}
function startDownload(url, limit, timeout, label = '更新', resource) {
  let request;
  const promise = new Promise((resolve, reject) => {
    const receive = response => {
      let expectedLength;
      try {
        if (resource?.range) expectedLength = MobileSkinSecurity.mobileSkinPartialLength(resource, response.statusCode,
          response.headers?.['content-range'], response.headers?.['content-length'], response.headers?.['content-encoding']);
        else if (resource?.body ? response.statusCode < 200 || response.statusCode >= 300 : response.statusCode !== 200) {
          response.resume(); reject(Object.assign(new Error(label + '服务器返回 ' + response.statusCode), { statusCode: response.statusCode })); return;
        }
        if (Number(response.headers?.['content-length']) > limit) throw new Error(label + '文件过大');
      } catch (error) { request.destroy(error); return; }
      const chunks = []; let size = 0;
      response.on('data', chunk => {
        size += chunk.length;
        if (size > (expectedLength ?? limit)) {
          const error = new Error(label + '文件过大');
          reject(error);
          request.destroy(error);
        } else chunks.push(chunk);
      });
      response.on('end', () => {
        if (expectedLength !== undefined && size !== expectedLength) reject(new Error('移动版安装包分段响应长度不符'));
        else resolve(Buffer.concat(chunks));
      });
      response.on('aborted', () => reject(new Error(label + '下载中断')));
      response.on('error', reject);
    };
    if (resource?.body) {
      request = https.request(url, { method: 'POST', headers: resource.headers }, receive);
      request.end(resource.body);
    } else {
      request = resource?.headers ? https.get(url, { headers: { ...resource.headers, 'Accept-Encoding': 'identity' } }, receive) : https.get(url, receive);
    }
    const deadline = setTimeout(() => request.destroy(new Error(label + '下载超时')), timeout);
    request.once('close', () => clearTimeout(deadline));
    request.on('error', reject);
  });
  return { promise, cancel() { request?.destroy(new Error(label + '下载已取消')); } };
}
function download(url, limit, timeout) {
  return startDownload(url, limit, timeout).promise;
}
const contentCache = typeof MicroclientContentCache === 'undefined' ? null : MicroclientContentCache.createContentCache({
  directory: () => app.getPath('userData'), startDownload, builtInAudio: MICROCLIENT_BUILT_IN_AUDIO,
  bundledDirectory: maxInstalled ? __dirname : undefined
});
if (contentCache) {
  if (app.whenReady) void app.whenReady().then(() => contentCache.start()).catch(() => {});
  app.on('before-quit', () => contentCache.stop());
}
async function updateScript(action) {
  const saved = loadUpdate(), current = saved ? saved.current : { source: code, version: versionOf(code) || '0.0.0', sha256: hash(code) };
  if (action === 'rollback') {
    if (!saved || !valid(saved.previous)) throw new Error('没有可回退的脚本');
    // Never persist an older script than the installed host baseline.
    if (compare(saved.previous.version, versionOf(code) || '0.0.0') < 0) throw new Error('旧脚本低于安装版本');
    saveUpdate({ current: saved.previous }); return { version: saved.previous.version, pending: true, rollback: false };
  }
  const errors = [];
  const read = (base, file, limit, timeout) => base ? download(base + file, limit, timeout) : localSync.cache('microclient/' + file, limit);
  for (const base of [...(localSync ? [null] : []), ...UPDATE_SOURCES]) {
    try {
      const metadata = await read(base, 'update.json', 16384, 10000);
      if (!metadata) continue;
      const manifest = JSON.parse(metadata.toString('utf8'));
      if (manifest.format !== 'sgs-toolbox-script-v1' || ![1, 2].includes(manifest.hostApi) || !/^\d+\.\d+\.\d+$/.test(manifest.version) || !/^[a-f0-9]{64}$/.test(manifest.sha256) || !Number.isInteger(manifest.bytes) || manifest.bytes < 1 || manifest.bytes > 12 * 1024 * 1024) throw new Error('脚本更新清单无效或需要新版接入层');
      const newer = compare(manifest.version, current.version) > 0;
      if (action === 'check' || !newer) return { version: manifest.version, current: current.version, newer, rollback: !!(saved && valid(saved.previous)) };
      const bytes = await read(base, 'toolbox.js', 12 * 1024 * 1024, 20000);
      if (!bytes) continue;
      const next = { version: manifest.version, sha256: manifest.sha256, source: bytes.toString('utf8') };
      if (bytes.length !== manifest.bytes || hash(bytes) !== manifest.sha256 || !valid(next) || !next.source.startsWith('// 三国杀OL工具箱 · 微端 LITE · ')) throw new Error('脚本版本或摘要校验失败');
      new (require('vm').Script)(next.source); // Parse only; never run remote code in the main process.
      saveUpdate({ current: next, previous: current });
      return { version: next.version, pending: true, rollback: true };
    } catch (error) {
      const detail = error.code === 'ETIMEDOUT' ? '连接超时' : error.message;
      errors.push((base ? new URL(base).hostname : '私有同步缓存') + '（' + detail + '）');
    }
  }
  throw new Error('脚本更新失败：' + errors.join('；'));
}
function topFrameURL(event) {
  const frame = mainFrames.get(event.sender);
  if (frame?.waitForCommit) return '';
  if (event.senderFrame) return event.senderFrame.parent ? '' : event.senderFrame.url;
  const processId = event.processId ?? event.sender?.getProcessId?.();
  return frame && frame.routingId >= 0 && frame.processId >= 0 &&
    event.frameId === frame.routingId && processId === frame.processId ? frame.url : '';
}
function allowed(event) { return isGameURL(topFrameURL(event)); }

const boot = typeof bootstrap === 'undefined' ? null : bootstrap;
const runtimeTools = typeof MicroclientRuntimeUpdate === 'undefined' ? null : MicroclientRuntimeUpdate;
const runtime = boot && runtimeTools?.createRuntimeUpdater({ bootstrap: boot, sources: UPDATE_SOURCES, download });
const shellFile = typeof path.resolve === 'function' ? path.resolve(boot?.installDir || __dirname, '..', 'index_wd.html') : null;
const shells = new Set();
let runningScript = null, scriptCheck = null, scriptError = null, busy = null, revision = 0;
let scriptErrorAuto = false, runtimeErrorAuto = false, lastUpdate = null;
let coreOperationDone = null, startupSynced = null;

function corePrefsFile() { return path.join(app.getPath('userData'), 'sgs-toolbox-core-prefs.json'); }
function corePrefsIO() { return runtimeTools || require('./runtime-cache.cjs'); }
function autoUpdateEnabled() {
  try { return corePrefsIO().readJSON(corePrefsFile(), 4096)?.autoUpdate !== false; }
  catch (_) { return true; }
}

function isShell(url) {
  if (!shellFile) return false;
  try { return path.resolve(require('url').fileURLToPath(url)).toLowerCase() === shellFile.toLowerCase(); }
  catch (_) { return false; }
}

function scriptIdentity(source) {
  return {
    version: versionOf(source),
    edition: maxInstalled ? 'max' : source.startsWith('// 三国杀OL工具箱 · 微端 FULL · ') ? 'full' : 'lite',
    source: source === code ? 'bundled' : 'updated'
  };
}

function coreStatus() {
  const saved = loadUpdate();
  const target = scriptIdentity(saved?.current.source || code);
  const script = runningScript || target;
  return {
    busy, revision, autoUpdate: autoUpdateEnabled(), contentCache: contentCache?.enabled(), lastUpdate,
    script: {
      ...script, pending: script.version !== target.version ? target.version : null,
      rollback: !!saved && valid(saved.previous) && compare(saved.previous.version, versionOf(code) || '0.0.0') >= 0,
      newer: !!scriptCheck && compare(scriptCheck.version, target.version || '0.0.0') > 0,
      check: scriptCheck, error: scriptError, errorAuto: scriptErrorAuto
    },
    runtime: {
      ...(runtime?.status() || {
        version: boot?.activeRuntimeVersion || '1.0.1', source: 'bundled', bootstrapApi: 1,
        pending: null, rollback: false, recoveredFrom: null, check: null, error: null, newer: false
      }),
      errorAuto: runtimeErrorAuto
    }
  };
}

function notifyCore() {
  revision++;
  if (!shells.size) return;
  const status = JSON.stringify(coreStatus());
  for (const shell of shells) {
    try {
      if (!shell.isDestroyed() && isShell(shell.getURL())) {
        shell.executeJavaScript('window.dispatchEvent(new CustomEvent("sgs-toolbox-core-state", { detail: ' + status + ' }))').catch(() => {});
      }
    } catch (_) {}
  }
}

async function runScript(action, auto) {
  scriptError = null;
  scriptErrorAuto = auto;
  try {
    const result = await updateScript(action);
    if (action !== 'rollback') scriptCheck = { version: result.version };
    return result;
  } catch (error) {
    if (action === 'check') scriptCheck = null;
    scriptError = String(error.message || error);
    throw error;
  }
}

async function runCoreOperation(action, work, auto = false) {
  if (busy) throw new Error('正在更新，请稍候');
  if (!runningScript) runningScript = scriptIdentity(loadUpdate()?.current.source || code);
  let finish;
  coreOperationDone = new Promise(resolve => { finish = resolve; });
  let scriptVersion = null, runtimeVersion = null;
  const operations = {
    async script(op) {
      const result = await runScript(op, auto);
      if (op === 'install' && result.pending) scriptVersion = result.version;
      return result;
    },
    async runtime(op) {
      runtimeErrorAuto = auto;
      const installed = await runtime?.run(op);
      if (op === 'install' && installed) runtimeVersion = installed;
    }
  };
  busy = action;
  try {
    notifyCore();
    return await work(operations);
  } finally {
    busy = null;
    coreOperationDone = null;
    finish();
    if (scriptVersion || runtimeVersion) {
      const state = coreStatus();
      if (scriptVersion !== state.script.pending) scriptVersion = null;
      if (runtimeVersion !== state.runtime.pending) runtimeVersion = null;
      if (scriptVersion || runtimeVersion) lastUpdate = { auto, scriptVersion, runtimeVersion, revision: revision + 1 };
    }
    notifyCore();
  }
}

ipcMain.handle('sgs-toolbox:update:v1', async (event, action) => {
  if (!allowed(event)) throw new Error('仅允许官方游戏主页面更新工具箱');
  if (!['check', 'install', 'rollback'].includes(action)) throw new Error('未知更新操作');
  return runCoreOperation(action, operations => operations.script(action));
});

function checkUpdates(operations) {
  return Promise.all([operations.script('check').catch(() => {}), operations.runtime('check')]);
}

async function installAvailable(operations, auto = false) {
  const status = coreStatus();
  if (auto && !status.autoUpdate) return;
  const installScript = status.script.newer && !status.script.pending;
  const installRuntime = status.runtime.newer && !status.runtime.pending && !status.runtime.check?.unsupportedBootstrap;
  if (!installScript && !installRuntime) return;
  if (auto) {
    busy = 'install';
    notifyCore();
  }
  if (installScript) await operations.script('install').catch(() => {});
  if (installRuntime && (!auto || autoUpdateEnabled())) await operations.runtime('install');
}

async function startupSync() {
  // If the user already started a manual operation, check once that operation finishes.
  while (coreOperationDone) await coreOperationDone;
  await runCoreOperation('check', async operations => {
    await checkUpdates(operations);
    await installAvailable(operations, true);
  }, true);
}

async function handleCore(request) {
  const { action } = request;
  if (action === 'core:status') return coreStatus();
  if (action === 'core:set-auto-update') {
    if (typeof request.enabled !== 'boolean') throw new Error('启动时自动更新开关必须为布尔值');
    corePrefsIO().writeJSON(corePrefsFile(), { autoUpdate: request.enabled });
    notifyCore();
    return coreStatus();
  }
  if (action === 'core:set-content-cache' && contentCache) {
    contentCache.setEnabled(request.enabled);
    notifyCore();
    return coreStatus();
  }
  if (action === 'core:startup-sync') {
    if (!startupSynced) startupSynced = startupSync();
    await startupSynced;
    return coreStatus();
  }
  if (action === 'core:relaunch') {
    if (busy) throw new Error('正在更新，请稍候');
    const status = coreStatus();
    if (status.script.pending || status.runtime.pending) { app.relaunch(); app.quit(); }
    return status;
  }
  const operation = {
    'core:check': ['check', checkUpdates],
    'core:update-script': ['install', operations => operations.script('install').catch(() => {})],
    'core:rollback-script': ['rollback', operations => operations.script('rollback').catch(() => {})],
    'core:update-runtime': ['install', operations => operations.runtime('install')],
    'core:rollback-runtime': ['rollback', operations => operations.runtime('rollback')],
    'core:update-all': ['install', installAvailable]
  }[action];
  if (!operation) throw new Error('未知核心操作');
  await runCoreOperation(...operation);
  return coreStatus();
}
const mobileSkinJobs = new WeakMap();
ipcMain.handle('sgs-toolbox:mobile-skin:v1', async (event, message) => {
  if (!allowed(event)) throw new Error('仅允许官方游戏主页面读取移动版皮肤');
  const { id, url, limit, range } = message ?? {};
  if (typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id)) throw new Error('无效的移动版皮肤下载请求');
  // This validator is bundled before host.cjs by build-microclient.mjs.
  const request = MobileSkinSecurity.toolboxDownloadRequest(url, limit, range);
  const label = request.label || '移动版皮肤资源';
  let jobs = mobileSkinJobs.get(event.sender);
  if (!jobs) mobileSkinJobs.set(event.sender, jobs = new Map());
  if (jobs.has(id) || jobs.size >= 24) throw new Error(`${label}下载请求过多，请稍后重试`);
  const job = startDownload(request.url, request.limit, request.timeout, label, request);
  jobs.set(id, job);
  try {
    const bytes = await job.promise;
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  } finally { jobs.delete(id); }
});
ipcMain.on('sgs-toolbox:mobile-skin-cancel:v1', (event, id) => {
  if (allowed(event)) mobileSkinJobs.get(event.sender)?.get(id)?.cancel();
});
const privateSyncJobs = new WeakMap();
ipcMain.handle('sgs-toolbox:private-sync-http:v1', async (event, message) => {
  const page = topFrameURL(event);
  if (!isGameURL(page) || !/^[a-f0-9]{32}$/.test(message?.id ?? '')) throw new Error('无效的私有同步请求');
  const origin = new URL(page).origin;
  const { url, headers, body } = MobileSkinSecurity.privateHttpRequest(message, origin);
  const { PRIVATE_HTTP_LIMIT: limit, PRIVATE_HTTP_TIMEOUT: timeout } = MobileSkinSecurity;
  let jobs = privateSyncJobs.get(event.sender);
  if (!jobs) privateSyncJobs.set(event.sender, jobs = new Map());
  if (jobs.has(message.id) || jobs.size >= 12 || Buffer.byteLength(body) > limit) throw new Error('私有同步请求超限');
  let request, timer;
  try {
    return await new Promise((resolve, reject) => {
      request = require('http').request(url, { method: 'POST', headers: { ...headers, 'Content-Length': Buffer.byteLength(body) } }, response => {
        const chunks = [];
        let bytes = 0;
        response.on('data', chunk => {
          bytes += chunk.length;
          if (bytes > limit) request.destroy(new Error('私有同步响应超限'));
          else chunks.push(chunk);
        });
        response.once('error', reject);
        response.once('end', () => resolve({ status: response.statusCode, text: Buffer.concat(chunks).toString('utf8') }));
      });
      request.once('error', reject);
      jobs.set(message.id, request);
      timer = setTimeout(() => request.destroy(new Error('私有同步请求超时')), timeout);
      request.end(body);
    });
  } finally { clearTimeout(timer); jobs.delete(message.id); }
});
ipcMain.on('sgs-toolbox:private-sync-http-cancel:v1', (event, id) => {
  if (allowed(event)) privateSyncJobs.get(event.sender)?.get(id)?.destroy(new Error('私有同步请求已取消'));
});
const accounts = typeof MicroclientAccounts === 'undefined' ? null : MicroclientAccounts.register({
  app, BrowserWindow, ipcMain, session, channelState, shellFile: path.resolve(__dirname, '..', 'index_wd.html'), isGameURL
});
let contentReads = 0;
ipcMain.handle('sgs-toolbox:content-cache:v1', async (event, request) => {
  if (!contentCache || !accounts?.tabId(event.sender) || !allowed(event) || contentReads >= 24) return null;
  contentReads++;
  try {
    const bytes = await contentCache.read(request?.sha256, request?.limit);
    return bytes ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) : null;
  } finally { contentReads--; }
});
const localSync = typeof MicroclientLocalSync === 'undefined' ? null : MicroclientLocalSync.createLocalSync({ app });
if (localSync && app.whenReady) void app.whenReady().then(() => localSync.resume()).catch(error => {
  console.error('[工具箱微端] 同步服务器启动失败', error.message);
});
const joiningLocalSync = new WeakSet();
ipcMain.handle('sgs-toolbox:local-sync-cache:v1', async (event, resource) => {
  if (!localSync || !accounts?.tabId(event.sender) || !allowed(event) || typeof resource !== 'string' || resource.length > 230) return null;
  const bytes = await localSync.cache('plugins/' + resource, 8 * 1024 * 1024);
  return bytes ? bytes.toString('utf8') : null;
});
ipcMain.handle('sgs-toolbox:local-sync-enroll:v1', async (event, payload) => {
  if (!localSync || !accounts?.tabId(event.sender) || !allowed(event) || joiningLocalSync.has(event.sender) ||
      !/^\d{1,10}$/.test(payload?.userCode ?? '')) return null;
  const check = payload.check === true;
  if (!check && (typeof payload.request !== 'string' || payload.request.length > 512 ||
      !/^[a-zA-Z0-9_-]{22}$/.test(payload.requestId ?? '') ||
      !['device', 'recovery', 'installation'].every(key => /^[a-zA-Z0-9_-]{43}$/.test(payload[key] ?? '')))) return null;
  const { userCode, request, requestId, device, recovery, installation } = payload;
  joiningLocalSync.add(event.sender);
  try { return await localSync.enroll(check ? { userCode, check } :
    { userCode, request, requestId, device, recovery, installation, claim: payload.claim === true }); }
  finally { joiningLocalSync.delete(event.sender); }
});
const sharedPlugins = typeof MicroclientPluginStore === 'undefined' ? null : MicroclientPluginStore.createPluginStore(() => app.getPath('userData'));
const pluginClients = new Set();
ipcMain.handle('sgs-toolbox:shared-plugins:v1', async (event, request) => {
  const tabId = accounts?.tabId(event.sender);
  if (!sharedPlugins || !tabId || !allowed(event)) throw new Error('共享插件库仅供微端游戏页访问');
  pluginClients.add(event.sender);
  const { changed, ...result } = await sharedPlugins.request(request, tabId === 'primary');
  if (changed?.length) {
    for (const contents of pluginClients) {
      if (contents === event.sender || contents.isDestroyed() || !accounts.tabId(contents) || !isGameURL(contents.getURL())) continue;
      try { contents.send('sgs-toolbox:shared-plugins-changed:v1'); } catch (_) {}
    }
  }
  return result;
});

async function handleDesktopTools(shellContents, request) {
  if (request.action === 'desktop:market') {
    const url = typeof request.url === 'string' && request.url.length <= 512 ? request.url : '';
    const bases = UPDATE_SOURCES.map(base => base.replace(/microclient\/$/, 'plugins/'));
    const base = bases.find(candidate => url.startsWith(candidate));
    const resource = base && url.slice(base.length);
    if (!resource || !/^(?:catalog\.json|packages\/[a-z][a-z0-9._-]{0,95}\/\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?\.json)$/.test(resource)) {
      throw new Error('插件市场资源地址无效');
    }
    const limit = 8 * 1024 * 1024;
    const cached = localSync && base.startsWith('https://raw.githubusercontent.com/')
      ? await localSync.cache('plugins/' + resource, limit).catch(() => null) : null;
    return (cached || await startDownload(url, limit, request.probe === true ? 2400 : 9500, '插件市场').promise).toString('utf8');
  }
  if (request.action === 'desktop:feedback') {
    if (!['', '/replies'].includes(request.path)) throw new Error('反馈请求无效');
    const body = Buffer.from(JSON.stringify(request.data ?? null));
    if (body.length > 32768) throw new Error('反馈内容过长');
    const headers = { Origin: 'https://web.sanguosha.com', 'Content-Type': 'application/json', 'Content-Length': body.length };
    try {
      const bytes = await startDownload('https://redeem.3gs.xyz/feedback' + request.path, 512 * 1024, 9500, '反馈', { headers, body }).promise;
      return { status: 200, body: JSON.parse(bytes.toString('utf8')) };
    } catch (error) {
      if (error.statusCode) return { status: error.statusCode, body: null };
      throw error;
    }
  }
  if (request.action !== 'desktop:guest' || !accounts) throw new Error('未知的微端管理操作');
  const { operation, session, args, tabId } = request;
  const snapshot = operation === 'snapshot';
  if (!['snapshot', 'install', 'enable', 'reload', 'rollback', 'uninstall', 'restoreBuiltin', 'preference', 'mail-read', 'mail-write'].includes(operation) ||
      (!snapshot && (typeof tabId !== 'string' || !/^[a-f0-9]{32}$/.test(session ?? ''))) ||
      (args !== undefined && (!Array.isArray(args) || args.length > 3))) throw new Error('游戏页管理请求无效');
  const { id, contents } = accounts.toolsGuest(shellContents, tabId);
  const wait = { tabId: id, state: null };
  if (!contents) {
    if (snapshot) return wait;
    throw new Error('游戏页尚未就绪，请稍后重试。');
  }
  const url = contents.getURL();
  const payload = JSON.stringify({ operation, session, args });
  if (payload.length > 12 * 1024 * 1024) throw new Error('插件包超过大小限制');
  const command = `(${async (expectedURL, payload) => {
    const handler = window.__SGS_TOOLBOX_MICRO_TOOLS__;
    if (location.href !== expectedURL || typeof handler !== 'function') return null;
    try { return { result: await handler(JSON.parse(payload)) }; }
    catch (error) { return { error: String(error?.message || error) }; }
  }})(${JSON.stringify(url)},${JSON.stringify(payload)});`;
  const result = await contents.executeJavaScript(command);
  if (accounts.toolsGuest(shellContents, tabId).contents !== contents || contents.getURL() !== url || !result) {
    if (snapshot) return wait;
    throw new Error('游戏页已切换，请重试。');
  }
  if (result.error) throw new Error(result.error);
  return snapshot ? { tabId: id, state: result.result } : result.result;
}

ipcMain.handle('sgs-toolbox:channel-shell:v1', (event, request) => {
  if (accounts && typeof request?.action === 'string' && /^(?:accounts|tabs):/.test(request.action)) return accounts.handle(event, request);
  if (typeof request?.action === 'string' && /^(?:core|window|sync|desktop):/.test(request.action)) {
    if (!shells.has(event.sender) || !isShell(event.sender.getURL()) || !isShell(topFrameURL(event))) {
      throw new Error('仅允许微端外壳管理工具箱');
    }
    if (request.action.startsWith('desktop:')) return handleDesktopTools(event.sender, request);
    if (request.action.startsWith('window:')) {
      if (!windowPreferences?.owns(event.sender)) throw new Error('仅允许微端主窗口更改启动尺寸');
      return windowPreferences.handle(request);
    }
    if (request.action.startsWith('sync:')) {
      if (!localSync) throw new Error('当前微端不支持私有同步服务器');
      if (request.action === 'sync:copy' && typeof request.text === 'string' && request.text.length <= 2048) {
        clipboard.writeText(request.text);
        return true;
      }
      if (request.action === 'sync:open-view') {
        return localSync.handle({ action: 'sync:view', id: request.id }).then(url => shell.openExternal(url)).then(() => true);
      }
      if (request.action === 'sync:copy-view') {
        return localSync.handle({ action: 'sync:view', id: request.id }).then(url => { clipboard.writeText(url); return true; });
      }
      return localSync.handle(request);
    }
    return handleCore(request);
  }
  throw new Error('未知的微端外壳操作');
});
const preloadAfterCommit = 'sgs-toolbox:preload-after-commit:v1';
// Older installed bootstraps can run this small loader as a preload reply.
// The real runtime and game source still require the verified main frame.
const waitForGamePreload = '(' + function (channel) {
  const { ipcRenderer } = require('electron');
  ipcRenderer.invoke(channel).then(reply => {
    if (reply?.mode === 'code') new Function('require', reply.source)(require);
  }).catch(error => console.error('[工具箱微端]', error));
}.toString() + ')(' + JSON.stringify(preloadAfterCommit) + ');';

// Electron 10 can report the old renderer's frame IDs during a cross-site
// redirect. In that case the new preload must wait for the committed IDs.
app.on('web-contents-created', function (_, contents) {
  let committedFrame, finishRedirect;
  function releasePreload() {
    finishRedirect?.();
    finishRedirect = null;
  }
  function remember(url, processId, routingId, deferPreload = false) {
    const waitForCommit = deferPreload ? mainFrames.get(contents)?.waitForCommit ||
      new Promise(resolve => { finishRedirect = resolve; }) : null;
    const frame = { url, processId, routingId, waitForCommit };
    mainFrames.set(contents, frame);
    if (!deferPreload) releasePreload();
    return frame;
  }
  const needsGamePreload = url => !!boot?.activePreloadSource && contents.getType?.() === 'webview' && isGameURL(url);
  contents.on('did-start-navigation', (_, url, inPlace, mainFrame, processId, routingId) => {
    if (!mainFrame) return;
    const wait = !inPlace && needsGamePreload(url) && committedFrame && new URL(committedFrame.url).origin !== new URL(url).origin;
    remember(url, processId, routingId, wait);
  });
  const redirect = (_, url, _inPlace, mainFrame, processId, routingId) => {
    if (mainFrame) remember(url, processId, routingId, needsGamePreload(url));
  };
  contents.on('will-redirect', redirect);
  contents.on('did-redirect-navigation', redirect);
  contents.on('did-frame-navigate', (_, url, _status, _text, mainFrame, processId, routingId) => {
    if (mainFrame) committedFrame = remember(url, processId, routingId);
  });
  contents.on('did-fail-provisional-load', (_, _code, _description, url, mainFrame) => {
    const frame = mainFrames.get(contents);
    if (!mainFrame || !frame?.waitForCommit || frame.url !== url) return;
    if (committedFrame && contents.getURL() === committedFrame.url) mainFrames.set(contents, committedFrame);
    else mainFrames.delete(contents);
    releasePreload();
  });
  const cancelSkinJobs = () => { for (const job of mobileSkinJobs.get(contents)?.values() ?? []) job.cancel(); };
  contents.on('did-start-navigation', (_, _url, inPlace, mainFrame) => { if (mainFrame && !inPlace) cancelSkinJobs(); });
  if (shellFile && contents.getType?.() === 'window') {
    contents.on('did-finish-load', () => {
      if (!isShell(contents.getURL())) { shells.delete(contents); return; }
      shells.add(contents);
      if (typeof MicroclientTopbar !== 'undefined') {
        contents.executeJavaScript('(' + MicroclientTopbar.mountTopbar.toString() + ')();').catch(() => {});
      }
      if (typeof MICROCLIENT_TOOLS_SOURCE !== 'undefined') contents.executeJavaScript(MICROCLIENT_TOOLS_SOURCE).catch(() => {});
    });
  }
  contents.once('destroyed', function () {
    cancelSkinJobs(); mainFrames.delete(contents); shells.delete(contents); pluginClients.delete(contents);
    releasePreload();
  });
});
function isGameURL(value) {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && url.hostname === 'web.sanguosha.com'
      && /^\/220\/h5_2\/index(?:_\d+)?\.php$/.test(url.pathname);
  } catch (_) { return false; }
}
ipcMain.on('sgs-toolbox:source:v1', event => {
  if (!allowed(event)) { event.returnValue = ''; return; }
  const source = loadUpdate()?.current.source || code;
  event.returnValue = source;
  const identity = scriptIdentity(source);
  const changed = runningScript?.version !== identity.version || runningScript?.source !== identity.source;
  runningScript = identity;
  if (changed) notifyCore();
});
ipcMain.on('sgs-toolbox:preload:v1', event => {
  if (boot?.activePreloadSource && mainFrames.get(event.sender)?.waitForCommit && !event.senderFrame?.parent) {
    event.returnValue = { mode: 'code', source: waitForGamePreload };
    return;
  }
  const url = topFrameURL(event);
  const isLogin = typeof MicroclientAccounts !== 'undefined' && MicroclientAccounts.loginChannel(url) > 0;
  event.returnValue = isGameURL(url) || isLogin
    ? (boot?.activePreloadSource ? { mode: 'code', source: boot.activePreloadSource } : null)
    : { mode: 'skip' };
});
ipcMain.handle(preloadAfterCommit, async event => {
  if (!boot?.activePreloadSource || event.senderFrame?.parent) return { mode: 'skip' };
  const { sender } = event;
  await mainFrames.get(sender)?.waitForCommit;
  if (sender.isDestroyed?.()) return { mode: 'skip' };
  const url = topFrameURL(event);
  return isGameURL(url) && url === sender.getURL()
    ? { mode: 'code', source: boot.activePreloadSource }
    : { mode: 'skip' };
});

// Read only the official cashier endpoints; never forward cookies or execute HTML.
function cashierURL(value, initial = true) {
  const u = new URL(value);
  const gateway = u.origin === 'https://openapi.alipay.com' && u.pathname === '/gateway.do';
  const cashier = u.origin === 'https://excashier.alipay.com' && u.pathname === '/standard/auth.htm';
  const assignment = u.origin === 'https://unitradeprod.alipay.com' && u.pathname === '/appAssign.htm';
  const method = u.searchParams.get('method');
  // Redirects may return to the gateway without repeating the original method.
  // Keep the initiating request strict and validate every redirect endpoint.
  if (u.username || u.password || !(gateway || cashier || assignment) || (initial && (!gateway || method !== 'alipay.trade.page.pay')) || (gateway && method && method !== 'alipay.trade.page.pay')) {
    const host = u.hostname.replace(/[^a-z0-9.-]/gi, '').slice(0, 100);
    const route = u.pathname.replace(/[^a-z0-9/_.-]/gi, '_').slice(0, 100);
    throw Error('支付宝收银台' + (initial ? '入口' : '跳转') + '地址异常（域名：' + host + '；路径：' + route + '）');
  }
  return u.href;
}
function readCashier(value, redirects = 0) {
  const url = cashierURL(value, redirects === 0);
  return new Promise((resolve, reject) => {
    const req = https.get(url, res => {
      if ([301,302,303,307,308].includes(res.statusCode)) {
        res.resume();
        if (redirects >= 4) return reject(Error('支付宝跳转次数过多'));
        try { resolve(readCashier(new URL(res.headers.location, url).href, redirects + 1)); } catch (e) { reject(e); }
        return;
      }
      if (res.statusCode !== 200) { res.resume(); reject(Error('支付宝收银台 HTTP ' + res.statusCode)); return; }
      const chunks = []; let size = 0;
      res.on('data', chunk => { size += chunk.length; if (size > 2 * 1024 * 1024) req.destroy(Error('支付宝收银台内容过大')); else chunks.push(chunk); });
      res.on('error', reject);
      res.on('end', () => resolve({status:200, finalUrl:url, responseText:Buffer.concat(chunks).toString('utf8')}));
    });
    req.setTimeout(12000, () => req.destroy(Error('支付宝收银台读取超时')));
    req.on('error', reject);
  });
}
ipcMain.handle('sgs-toolbox:alipay:v1', (event, url) => {
  if (!allowed(event)) throw Error('仅允许官方游戏主页面解析付款码');
  return readCashier(url);
});
