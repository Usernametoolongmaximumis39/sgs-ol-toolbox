'use strict';
// Microclient runtime 1.0.30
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
      max-width:calc(100% - var(--sgs-footer-reserved, 0px)); box-sizing:border-box;
      padding-right:10px; white-space:nowrap; overflow-x:auto; overflow-y:hidden;
    }
    html[data-sgs-game-tabs] #eBottomDiv::-webkit-scrollbar { height:4px }
    html[data-sgs-game-tabs] #eBottomDiv::-webkit-scrollbar-thumb { background:#6b5333; border-radius:4px }
    #sgs-room-roster { display:inline-flex; align-items:center; gap:7px; height:44px; margin-left:24px; vertical-align:top; white-space:nowrap }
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
    #sgs-room-shortcuts { flex:none }
    #sgs-window-tools .sgs-room-shortcut-toggle { display:none }
    #sgs-room-shortcuts-list { display:grid; grid-template-columns:max-content max-content; gap:2px 12px;
      color:#cfc0a4; font-size:11px; padding:0 4px }
    #sgs-room-shortcuts-list > span { display:inline-flex; align-items:baseline; gap:5px; white-space:nowrap }
    #sgs-room-shortcuts-list kbd { font:600 11px/1.25 "Microsoft YaHei",sans-serif; color:#f3d79d }
    @media(max-width:1024px) {
      #sgs-window-tools .sgs-room-shortcut-toggle { display:inline-flex; padding:0; min-width:24px; width:24px; height:24px;
        border-color:#554831; border-radius:12px; background:linear-gradient(#352b1e,#1a1712) }
      #sgs-window-tools .sgs-room-shortcut-toggle svg { width:15px; height:15px; flex:none }
      #sgs-room-shortcuts-list { position:absolute; right:0; bottom:50px; grid-template-columns:max-content; gap:5px;
        max-width:calc(100vw - 18px); padding:9px 11px; background:#252017; border:1px solid #6b5333;
        border-radius:8px; box-shadow:0 7px 20px #0009 }
      #sgs-room-shortcuts .sgs-room-shortcut-toggle[aria-expanded=false] + div { display:none }
    }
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
        const guideButton = button("\u540C\u623F\u64CD\u4F5C\u5FEB\u6377\u952E", () => {
          const open = guideButton.getAttribute("aria-expanded") === "false";
          closePanels();
          if (open) {
            guideButton.setAttribute("aria-expanded", "true");
            windowTools.setAttribute("data-settings-open", "");
          }
        }, svg('<rect x="2.7" y="5.8" width="18.6" height="12.4" rx="2"/><path d="M6.5 10h.1m3.5 0h.1m3.5 0h.1m3.5 0h.1M7.5 14h9"/>'));
        guideButton.className = "sgs-room-shortcut-toggle";
        guideButton.setAttribute("aria-expanded", "false");
        guideButton.setAttribute("aria-controls", "sgs-room-shortcuts-list");
        const guideList = document.createElement("div");
        guideList.id = "sgs-room-shortcuts-list";
        guideList.setAttribute("role", "group");
        guideList.setAttribute("aria-label", "\u540C\u623F\u64CD\u4F5C\u5FEB\u6377\u952E");
        guideList.innerHTML = "<span><kbd>C</kbd>\u540C\u623F\u5207\u53F7</span><span><kbd>K</kbd>\u53E6\u4E00\u53F7\u5237\u624B\u6C14\u5361\uFF08\u4EC5\u53CC\u5F00\uFF09</span><span><kbd>Q</kbd>\u53D6\u6D88\u5168\u90E8\u65E0\u61C8</span><span><kbd>W + \u7F16\u53F7</kbd>\u4F7F\u7528\u65E0\u61C8</span>";
        guide.append(guideButton, guideList);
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
        if (nativeFooter) {
          const reserveFooter = () => {
            const box = windowTools.getBoundingClientRect();
            nativeFooter.style.setProperty("--sgs-footer-reserved", box.width ? innerWidth - box.left + 8 + "px" : "0px");
          };
          new ResizeObserver(reserveFooter).observe(windowTools);
          window.addEventListener("resize", reserveFooter);
          reserveFooter();
        }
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
          guideButton.setAttribute("aria-expanded", "false");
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
          if (guideButton.getAttribute("aria-expanded") === "true") {
            closePanels();
            guideButton.focus();
          } else if (!syncPanel.hidden) {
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
      <p data-pair-hint>\u5728\u624B\u673A\u5DE5\u5177\u7BB1\u7684\u300C\u4E91\u540C\u6B65 \u2192 \u79C1\u6709\u670D\u52A1\u5668\u300D\u586B\u5165\u5730\u5740\uFF0C\u751F\u6210\u56DB\u4F4D\u7801\u3002</p>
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
        const https = find("[data-https-form]");
        const transfer = find("[data-transfer]");
        const progressBar = transfer.querySelector("progress");
        const transferLabel = find("[data-transfer-label]");
        const transferSize = find("[data-transfer-size]");
        let state, pending, timer, transferTimer, transferPending, indicatorPending, refreshPending, fingerprint, detectedIp, selectedOrigin, lastCustom, operationGeneration = 0;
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
          else if (name === "credential") void run(name, { origin: selectedOrigin });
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
    @media (max-width:520px) {
      #sgs-microclient-github {
        grid-template-areas:"name check" "routes routes"; grid-template-columns:minmax(0,1fr) 24px;
        grid-template-rows:22px minmax(0,1fr); gap:0 3px; width:96px; height:46px; padding:0 3px 1px 6px;
      }
      #sgs-microclient-github [data-route-suffix] { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%) }
    }
  `;
        document.head.append(style);
        const status = document.createElement("div");
        status.id = "sgs-microclient-github";
        status.setAttribute("role", "group");
        status.setAttribute("aria-label", "GitHub \u8FDE\u63A5\u8D28\u91CF");
        status.innerHTML = `
    <strong title="GitHub \u8FDE\u63A5\u8D28\u91CF">GitHub</strong>
    <dl aria-live="polite" aria-atomic="true">
      <div><dt>\u53D1\u5E03<span data-route-suffix>\u63A5\u53E3</span></dt><dd data-github-api>\u68C0\u6D4B\u4E2D</dd></div>
      <div><dt>\u4E0B\u8F7D<span data-route-suffix>\u7EBF\u8DEF</span></dt><dd data-github-download>\u68C0\u6D4B\u4E2D</dd></div>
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
        return { handle, tabId: (contents) => {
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
      CORE_VERSION = "0.6.371";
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
    if (typeof value === "string") return Object.hasOwn(markup, value) || Object.hasOwn(aliases, value);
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
      #sgs-toolbox-core-trigger .sgs-core-version { display:none }
      #sgs-toolbox-core-panel, #sgs-toolbox-core-toast { right:8px; width:min(312px,calc(100vw - 16px)) }
    }
    @media (max-width:480px) {
      #sgs-toolbox-core-bar #sgs-toolbox-core-restart { padding:0 7px }
    }
    @media (max-width:360px) {
      #sgs-toolbox-core-bar #sgs-toolbox-core-restart { display:none }
      #sgs-toolbox-core-bar #sgs-toolbox-core-trigger { width:26px; padding:0; position:relative }
      #sgs-toolbox-core-trigger .sgs-core-label { display:none }
      #sgs-toolbox-core-trigger .sgs-core-dot { position:absolute; top:3px; right:3px; width:4px; height:4px }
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
    <button type="button" id="sgs-toolbox-core-restart" data-action="relaunch" title="\u66F4\u65B0\u5DF2\u5C31\u7EEA\uFF0C\u70B9\u51FB\u91CD\u542F\u5FAE\u7AEF\u751F\u6548\uFF08\u724C\u5C40\u4E2D\u5EFA\u8BAE\u5BF9\u5C40\u7ED3\u675F\u540E\u518D\u91CD\u542F\uFF09" hidden>
      <svg aria-hidden="true" width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M13.1 6a5.5 5.5 0 1 0 .1 4M13.1 2.8V6h-3.2"/></svg>
      <span>\u91CD\u542F\u751F\u6548</span>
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
          find(".sgs-core-version").textContent = indicator ? " \xB7 " + indicator : version ? " v" + version : "";
          trigger.title = "\u5DE5\u5177\u7BB1\u6838\u5FC3" + (indicator ? " \xB7 " + indicator : version ? " v" + version : "");
          trigger.setAttribute("aria-label", trigger.title);
          const notice = find(".sgs-core-error");
          notice.textContent = uiError;
          show(notice, uiError);
          for (const button of buttons) button.disabled = requesting || !!(state == null ? void 0 : state.busy) || !state && button.dataset.action !== "check";
          autoUpdate.disabled = !state || savingPreference;
          if (!savingPreference) autoUpdate.checked = (state == null ? void 0 : state.autoUpdate) ?? true;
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
        autoUpdate.addEventListener("change", async () => {
          const enabled = autoUpdate.checked;
          savingPreference = true;
          uiError = "";
          render();
          try {
            accept(await request({ action: "core:set-auto-update", enabled }));
          } catch (error) {
            uiError = "\u4FDD\u5B58\u542F\u52A8\u8BBE\u7F6E\u5931\u8D25\uFF1A" + String(error.message || error);
          } finally {
            savingPreference = false;
            render();
          }
        });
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
      define_MICROCLIENT_BUNDLED_SYNC_default = { version: "0.1.18", files: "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" };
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
              } else if (["pair", "credential", "refresh", "remove", "restore", "promote", "https"].includes(operation)) {
                return control(identity(), operation, body);
              } else throw new Error("\u672A\u77E5\u7684\u540C\u6B65\u670D\u52A1\u5668\u64CD\u4F5C");
            });
            return ["pair", "credential"].includes(operation) ? result : status();
          }
        };
      }
      module.exports = { createLocalSync };
    }
  });
  return require_local_sync();
})();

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
const versionOf = source => { const match = /^\/\/ 三国杀OL工具箱 · 微端 (?:LITE|FULL) · (\d+\.\d+\.\d+)\r?\n/.exec(source); return match && match[1]; };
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
        else if (response.statusCode !== 200) { response.resume(); reject(Object.assign(new Error(label + '服务器返回 ' + response.statusCode), { statusCode: response.statusCode })); return; }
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
    request = resource?.headers ? https.get(url, { headers: { ...resource.headers, 'Accept-Encoding': 'identity' } }, receive) : https.get(url, receive);
    const deadline = setTimeout(() => request.destroy(new Error(label + '下载超时')), timeout);
    request.once('close', () => clearTimeout(deadline));
    request.on('error', reject);
  });
  return { promise, cancel() { request?.destroy(new Error(label + '下载已取消')); } };
}
function download(url, limit, timeout) {
  return startDownload(url, limit, timeout).promise;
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
      if (manifest.format !== 'sgs-toolbox-script-v1' || manifest.hostApi !== 1 || !/^\d+\.\d+\.\d+$/.test(manifest.version) || !/^[a-f0-9]{64}$/.test(manifest.sha256) || !Number.isInteger(manifest.bytes) || manifest.bytes < 1 || manifest.bytes > 12 * 1024 * 1024) throw new Error('脚本更新清单无效或需要新版接入层');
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
    edition: source.startsWith('// 三国杀OL工具箱 · 微端 FULL · ') ? 'full' : 'lite',
    source: source === code ? 'bundled' : 'updated'
  };
}

function coreStatus() {
  const saved = loadUpdate();
  const target = scriptIdentity(saved?.current.source || code);
  const script = runningScript || target;
  return {
    busy, revision, autoUpdate: autoUpdateEnabled(), lastUpdate,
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
ipcMain.handle('sgs-toolbox:channel-shell:v1', (event, request) => {
  if (accounts && typeof request?.action === 'string' && /^(?:accounts|tabs):/.test(request.action)) return accounts.handle(event, request);
  if (typeof request?.action === 'string' && /^(?:core|window|sync):/.test(request.action)) {
    if (!shells.has(event.sender) || !isShell(event.sender.getURL()) || !isShell(topFrameURL(event))) {
      throw new Error('仅允许微端外壳管理工具箱');
    }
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
