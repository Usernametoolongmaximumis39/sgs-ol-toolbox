'use strict';
// Microclient runtime 1.0.29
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
      CORE_VERSION = "0.6.370";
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
