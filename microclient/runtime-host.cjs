'use strict';
// Microclient runtime 1.0.28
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
      CORE_VERSION = "0.6.369";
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
