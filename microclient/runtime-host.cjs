'use strict';
// Microclient runtime 1.0.32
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
      CORE_VERSION = "0.6.374";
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
      define_MICROCLIENT_BUNDLED_SYNC_default = { version: "0.1.18", files: "H4sIAAAAAAACCuy963bcONIg+CpozXRVpk2leE+mXKpuXdKWPsuWjiR3dR/LlQZJUMkSk8yPZFpSufyd2V/7AvMwuy8x8w7zJHsCFxIkQSlld7fLe8qnu8TEJRAAAoFARCDwceP4aH/6+ny6sb3x6ugCHccBSQtymV6m+9nyLo+v5iUaBENk6qaL3hQkT/GClFmWZOnVAt/Gi9UiLqwJVDgl+SIuijhLUVygOcmJf4eucpyWJNRQlBOCsggFc5xfEQ2VGcLpHVqSvMhSlPkljtM4vUIYBdny7jLNIlTO4wIVWVTe4JwgnIYIF0UWxLgkIQqzYLUgaYlLaDCKE1KgQTkn6HLjnFe53BjSdkKCk8s0ThFki0x0E5fzbFWinBRlHgcARkNxGiSrEPAQ2Um8iHkjUJ2OSHGZlhlaFUSjyGpokYVxBH8J7dty5SdxMddQGANsf1USDRWQSEdXg75sZTkqSJJcpkG2jEmBaIdr/GghwH4Jw1rygSog5WaeLZp9iYvLNFrlaVzMCa0UZqjIaJu/kKCEFCgfZUmS3UDvgiwNY+hUsQ1TdzEnCPvZB0L7w2Y9zco4YMNOJ2JZTy/PKuY4SZBP+KiREMUpwnKXcsCgKHFaxjhByyynTba7OqIoHE7R+cnzi592z6bo6Bydnp387ehgeoAuN3bP0dH55YaGfjq6ODx5c4F+2j0723198Q908hztvv4Henn0+kBD07+fnk3Pz9HJ2WV69Or0+Gh6oKGj1/vHbw6OXr9Ae28u0OuTC3R89OroYnqALk4QtMlhHU3PAdqr6dn+4e7ri929o+Oji39ol+nzo4vXAPX5yRnaRae7ZxdH+2+Od8/Q6Zuz05PzKdp9fYBen7w+ev387Oj1i+mr6euLETp6jV6foOnfpq8v0Pnh7vExtHWZ7r65ODw5AxTR/snpP86OXhxeoMOT44Pp2Tnam6Ljo9294ylr6/U/0P7x7tErDR3svtp9MaW1Ti4Op2eXKZRjCKKfDqeQBi3uvka7+xdHJ6+hJ/snry/OdvcvNHRxcnZR1f3p6Hyqod2zo3MYk+dnJ6+0yxTG9OQ5lDl6DRVfTxkYGG/UmJiTM/r7zfm0gogOprvHR69fnENl2ktRenSZbmgbaRaS2SILVwkptv46X16TrSBbLLJ0a33WY6PdX+IyW8ToAMfF6pr8wW/+4Dd/8Js/+M2j+A0pFluzMC1HxTxeFKNfio3tjSBLixKFafkiyXycFGgHffz07DIlt0A9qJV9AYS5g4Kc4JK8gsV3mme3d4OrKleTYA2fwSpJ6VLv1vFxQU78XzREbssT/5ch+niZIoRQTspVnqKU3KBWQV4A/l2RcjArgbOVGlrm2VJDs5wEJP5A8qFcEP7FERpAGVgurcbkf7xhVuItVHj3rFnqU/MnSQpyDyCO90OQPmn1d9Ht1gecrMjndikkCSnJI7rUwBntsNZbVXj3yryRI3eDNXuaZ0uSl3fNHnXwTEiJilUQkAJIK8JJ0W7wn9ZZOsRVU60OKEZDbpiPzH0t3zfhj22aDzKv0jPO2U36ktwVYoA7uLHVC2hBMbSDzkiUkKAciYqiU89U9cht2VONT8J9tc5JiXboIj4n5YAnDtWU9HY0GgkkR1GclCQfDK6HaOdH9Kca3GiOi8H1cKih0WjEk9/1EmAUpz0EqKGQFMG/bUWJsWuhVDE1CaVHr7MrUp7cpALmASmCPF6WWf7AinscPxQd6G2MgeBtfRHHfLCpxqgN1+OpQDb3jwdvvTkk6LffUGvtK2bhEyDxaY19d5GFbMPlG+sTFOXZAl1ujLaKPNgieZ7lsCVfbtSb70f0GpfxB7KbXGV5XM4X6FOzFhYZnYq7BIdHoYZehhH9Qxbw51UWkjaMOCRpGUcxUTR/ML8mnUavyaLYCiGnU34a9Bc+zUGwjz+QYosE3Zr7s9OZ6bga+7I8m385pqGhaXDQBKGt2U6rWqfZv++v8g+kVWot2Le0ZhfgbP/N2d+ms7+bjmNMtPq3bXsab45N6mf16FYC0Gn78M7P47BvxuYiVzEI+d2yzF6Su3bF2yqn29h1GJ3Psem4DBtNpFie3UpxDFOklNlunuO7vVUUkRx+vonT0qNp3QEIo2Jrfh1GXeKe7h7M3pxTGb1NzWlJ8ggHpNjCBIfTNIAexFm6n6UluS07sF5OXz0MKnyAjI5396bHs4OXp7PTs5ca/3n+8gsgnr85upjOjg5mh9Pdg+nZ7OX01T3QrsniSPzqLq1Xp3BuOXr9/GR2PH394uJwRo9kkHT65qKV9uro9dGrN69mp+cveU5nYug+30UZmKRrv8mTi2zvrgSKDrI0wKWG5uS2SovNk2KpobioSOsUxzkkHJA0E3//ZmjomiwuIP8FSSsGqKEkwyGryr7PV36ZEJFym+UddFdlnBRbi7joch3sM6QwuY2LEj7S1cIHysTZqlyuSg0FCcEpUzuIXtGDzN9icsN79prXiYvjqYYYhItsL76K01JDK8vsQSnN/KQ7XfMF7nDROS7mW5DRKV3QJajBX8ozC7rclPWhqKq+NasgzAQMa+YYJv26Jobp8S9arge01QG9yEINLbObDjYB8LAtulPiXFEtLa+yBcnv+uqJ/E7VW8p01dVYnqjy4Hbd3l03tjfiBd+4cQFn3PN5vKgaGjXP1bQNXv4jep2V56sl/CDhFPZ5GcPmxo+LuzRA1Zm5TeCDSnQBEY4jMWqezv+0s4NWKZM2Q/Tdd6g+m48oM8yaRRrS0NYW2suzm4LkhYZeZyGQJ/pxB32AvWw/yVZhlID+66csv6Zl9laphkgZjGoYXJrqNDsqaE+4EMWFta2tqpkfoBmPJZf5XQutv5bFZnyVZjnZBu0a+0SXGwz25UZdmB1DPqIb4vP+fkI7CN/guERsTgZ1teEzAA60sM2T2v2owCjxD3AZzNGgeUAv53l2Q88+nakfkGEN4FOtZklwUXSkPQ6SdihfBSAAN9o5ocrG9smipFqYy40ZXsagxGsJuyRdLUiO/QQGMl8RrXOIi+KrVX+BmzwuezOpumC7Ji5JYB42B45R+qwg5WrZ7BWQNvRhBB24h1brOZLlcnkWBAwx+93l1JiLtZhCtfltbG9sbSFQ5MbpEvTWJL0q50x9jQbL4lpDy+J6Foeg5I4yUHNROshnARNFNBRfL4ajlqqtuyejHeQZE/NZp2BrP0c7yHQ923Jsx312mXLkFnEKNkqBXhYhjE7PX7ab7W77aAdZJoPjX27AAmtUoFIF2kFbT9BfZ7PTN2fT2Qw92aJUXwt1A33IQOzTUUR78dVRykHgFPT6DaCvZzraQXr6rJNuoB1kKNJN6LUifYx20FiRbpm0XypIjguwHFeRp9+OAQH4k667e7BtJ+CnBKCWJ08uU/QEUS4N9hOw2oDQFCKq4vcTskmLF2gwL8tlsb21dRWX85U/CrLF1hKvkkWcJPmWXBToBzG4DQibSDIpCSuSiU7xKkGv4iQhORpUEAH+sIIDVJPlIL3gpMIzyQJqBcLlNi20NoJbfpL5W/4ktCeh6dtG6Di6MzawHjg+sW2LBL5rGvokwpY1tti+6xdljoOSDx5QCXqyVU1KS6P8ktxdkXRAqSwkabaZxGnJtwrk43SzvFuS4jLNcRpmi3MS5ARURxooT06piegluWsrn6s2rhn0grSYD6OMQkBDO6gFn1V51tlOPtaVuN0K2t9uYDOoigzRJ8Ginj2CR7UErD+I7zOITwxfRX5iCN+A8I6iLEe8CArjDzG104HtLopJEhZ0ZNBz+EbZB5Ijw4CeYBTFaVwSNHiBkywuhqw4ZMFx7ork/PyAYDPHzHr3fpGFyDDej8QIUQMkSrOq4W0Esk2BcrJMcEBC5N9VyC1WSRkvkzigwgWK0w8kLwiD9VdGRlUH//Sl80jh1ILvTJdE3VHr4AiiH+1rgXBO0u9LMPBSkyaX47fQrW17yF/FSViwXQQnwSrBJYGRpLhnyO8yhkUWDrCG/GFDggLD8yoBrTRGf0b+s8aC53k/7lCk/yJ+byMfPeU/2ALcevIEHWSkQO9vfx6YPy+zG5IP30OTaDlC7+G8M7B0DdnD92hnB723dCgGv1QsjBa/pcckOEGyLlVog2UkJ6CAv+XY3sxhSQxo8c1N9CNg2+BLUPzJDvx51kz88w6H3hTD6u5/Bn+RDmJ/sJjPYjHVCDIuQ50gqKme6Q+3QG2IyngBLgRznIeEumzAinokljCDcbkVTLCnW8bY1G3DjHBo6Lrr265nhX4UhZFlhWZAwshpsbxX9ZmcwkMLUs6zsBiho/J74ERApzhJ7sBVIiHyGZ6W1yiUX1ZgjFqlARVDP0BusSRBHMWBAEjZ6t/F8qe9rzr79uz5PhqPbe9dRT43NzejPAo2SRiXWT7K8qutPArg/1Bu+O/gcZUK6Sg9wyk4o9AEoRUCjZCkO6qUQ/AT8pjUwHNlXqlQEVVtyoKPrEsIZJV0VRpYk1SopXeRmbUGgrZGpep72XZQ3OAlK3D2fB+GGl1ukFu8WCbg0BISOHbiEC9L5hzDpP4R1KX1z57vb6PLjXC1WIDktMDF9QBADqlvx+B2ZqK/n5yh25k11NAN3e+kMnFBVwhOkk0DPF7gQ0c3WR5yPxfaRoEXRBx6cIEAJuzOtzPrcmOETsCD6ZaEmzdxWM7RAgfzOCUUSIH8rJyjABekQEFWlLQ1ADcSx5c5ZttRmjEoiELRUJEhjD7qqYaM9BM4GxE4s6MQtos0K7fR3zxUzLO83AziPFjFZYHe60CjH96jTUBPQ8waE8Ba0mgbUOA79OG9ht5/QE+RnrKvTfhCm9SrC6XZJtgQ2ebw3uAQqbgBy1KIAHcjyvsSHIYkR9AG6wb1NqKch87rDrqelXQCrmeD8qlB5yAO5ugmWyUhWuBrgsqsxAnKVynlR2W8IAijJE4JzuvNLYvQPLuhTWRRSVKEw19wQNIS+dB17pTEZF1UBJiJUmAZ2EY5WWQlSe7QguCCaSOYg9ZNlpdz9F92BQPTBsAdd7Mk+QIk9prSzjM+Dax/GEWrJKkmvbhGcVqUBIcMNtWoLzMQMFCOyznJUTnHKSuZRXB0pjRL4aNTqtVhy0BmKds091/ImgVXPhcEBkyTrsnBcBu9P30PVHFNyFJD70/RU2TQBMjXUDDPCpKCfAhjn2Q3MI4wjO8hn4uYh/EV9J2OMPV2o4cpPkisIFDXEhdcYGNcXx4yXMhLgbaRUtjLVb7MCrLNUKNLGn2HjHT4ntNXY4GwlR4y1zlgBSn5QJsgFGZcUP18ztAG1Q7sq0CSHEs669AN0VNanIR0eApE6CZERW2Q3Gva4GQx4rtGfeSkfOhUQ4wVNQ+N0CHan000YB37EQQ0Y4h++IH+rSRIhi6UKG8yfgQgCQH3yoL2Er2Hhugo8ynUKMrQ8wUrwbr//vT9diXZIBQCOjvIhTq3MwttAuPjebcz83u0g0L0hBH0U8oUERrABnE6ZKLi7cyCQpQHUxBDBuP7hvhEbssco/fuKYf1Hn3A1BeyEFL5KeM1WRQVpOSjTd05SbhiQwlnl5CkIVpmBTWCAXXRFuIUZZwZbwbZCvgFnZ4sZ6wZWixG6D/wB3xOHQMkvgw8WWiXNilfAm0bUMUzyudoA8BcYO9n7Ictos2QLEkK3LfFojUq3jBKoepNqSSXzBjTImlAaml1DzCt5vTVm/MLhJOc4PAOHDjpMJCQ7s2nz9AqFQlMlxhkeb5algzDa7IsN4s4JIjZpLpESZf+aeu0w4d+B7mAzmnzuDOAMdRgYjU2yTs/KrQbqwUcPQQlPGvnh2hHtCJRW6cYBnpqUt0Q/bnCqKEbuZ2Z2whTnLZp+5sIt1UgcAKj1k6Q3+ckWVJDBNeuMjIpSQGbQwpb3uusREucl2K/YToXtHt6NJKPZAzX2exieg6aVGimqdjkynZwq/6VDD4yVqBxWehTw9XxA07iEJfkZFkWA8rlG3abPzEZ+rffEKimwEWb/gZN9+VGRpu53OgxKDAjAkhbSxJAd2lbKFtyR19Ru3nKgzEZsB7C9RUYireXGzgEifycbrxUAgWx7XJjmd2cLuJ0VZiXG+8USq9gledA/DsN9N8CYNkVCnoqirKuifFpdU7VwfdLnGMQP//7R4D76XKDqUhob7dR1XsBUkNXWYn++0fe4Kf3w65NoHnibU/naDRi0yA8erpKBXGmYVN6QKLWiqOeHsxnsjX9UPaZXPQjOtXo8IGc3JoFqg3gM9A4IGzTH9SaRZtqQIwLdmpis4J26IgzRQoV2yviEwW/+46VZHMDmpbLjeF9JMdHn9aqKYyrVmosZ1wXCvQtJTeK12O5B5vzToX9X5DpOGgb2bbXqMAFU8HpGnl0+zwmaQOMZaJtRO0gdcEXq0aRSQpFhPGIHUvo+RL9N2e7SoRdTGwoCJs20OHA9lzXNdEmModoC9lgmzAN13WYJAYzzo/vrC22sTF4A8NxLdOV61oT3TPqqrbt0XN/VaVmozXyDAr0gOGSNnoKeDZKU+ygNG2r2edtoW+73GA7NCi7YFsTGsm4ktWjLF8g82fTsdEyWRUVFEIvMMB2C2If3SWRT8obQlKkU6kRKhloExloQC8vFPEHMhRW2y2m6YMzofmzbY8pcBRlq/wBmLbt9MHkhBanbGU1hgMOuE+eINOxYUj4L9seNwdxgW93Q7hkIVf1YDOt6hsp2qTGqW1kSxm27fCMNsAKmRqxp3VDT2kVSiVShxrrJjyF3TSlGzaoOVMNtZbDixVdb2gHkRTO4m8GL1aiRMXMRNaqpTxknvdNJQXIh6eD1VCrVtqwY8N/BVs7pWCQr4F4QNiGtTxgxDXcRgMjBUHYdJwUhEojlbFeUQjySA9gXKXybJhfz/R2X0Ki6gvTywxWNdawt632sywP4xSXEgsTqlbgIC3lzWAlFxLr5SeQv9ltA+hqsQrmCM48zI0tBjVIdVOKrh3GBxqABv6KXvmhSq4hExCpgATrbAFqhyK+SkE3htmBGfH7VBHVWwKeo+Zmy4du2NxZU/TdDhtdRUeOWqgyMTUIyBJwSzcDnGYpaCPY+ivoslvmGfVip0cRXDSgxpRP3KE5DpFP6ChVgi4cC1gH4LizzGPQqFD+2miqAU80mxPKQehqn9C9aXU1r5NktaHgDB6w2J9N024AhMJ1dVaKV7dtr+vFQmm/TfAt0mMLecA0GKoF1SaqzpY/qFSEA063DFiTeFna5cZwOGyvQHqkhH9P0AoFFY3DYTIrQN0NGh924mKHiiCLMBx7NMTv2THhBwYPrhOWBfrPFQ7BAhWg8iYuSrRZtVDWSqSCpGF1jE4J3ycWoG/4leTZCJ2DuOknWXCdAJAk9ossjFcLRklZUW7u/226aerGeFO3xpOqjePYv6JuNyjAeX43qlb5kJNUwc5OKIrzoqSqt7JNSYzLxelVgU5pe/QkXTURZEmClzA6cLmQbSmGoAA4GdTcKcluTmAI30hXGvhyqyf7L+htc+mBRrWdYrRSThlna6VapuPqrunoE8N1nLFtGeOJM/Es13QtxzUM3bUMc2LrumcYztgce7bn6Y7j6rppWd7YcMcTc2xalqPbaRv0xPJMyxmblmN7E9ewHc8Ym5bu6mPPcBxLNw3DMB1zMjGMsTGxbd2deMbY9TzT8xzPsSauZdvOWHc805KBv6s/t9HbWpvMe/iuswcxcn61SsqK2ldtZ7TzbFGd2K7hLgpwghWc2YtCA2pLsptNSt0jtM8oeFXOuc4VTIrlPE6vmyyqRCkhIb3Y6ZNKWA81BBz5hsBVzpiyP1LOaUOjRn2h2Avy0d1yVGZbJAjno3m5SP6bgCWXbzJdwm6HwhLZmz4/OZtKi2mEDkhJmPqKlqCaRaHqhuXEFQANkJT+QRNbQDGUZytYkfgKgwqLK/mEapSpWjU0xym9covTBqhVCoPH9M/MFlbi4JrkoDaFy8Rc25HlOEjICB2LoWdKC2i/yBoAwxzUOhK7iFOqrw7JFUnBvE1QUcJ/GZdiWiXo6CZXyTWgyYZs2KzA3BBHd/RWc06KOFzhBIiko58ZtU+wyyxOS1jLtejQOrhWC55eOmLlhw+eWusz0jKPP0DHslyiXi4ykLApenzqoAfnlPqIdEzHjiOhKfeclpDyJs0JDuagNKdbW3WwCRK8WJKQL73iGdUtUX9WElH7Vwx72rKct0QLwGiHmsaH/4oREBcvuVC6XHUFzNMc9G6QH1KbMptDtNqsNzs0wB+yOCzoBpGGIDaxGrCjsS0KbB7DprB8wIHusK2+lpWZ09pyBbuo1AO6KHnnRmjvDoUZlQGZMN+kUWBQNbKjXv63hwuiEh/uI4cK84cp4ncwg6wnso8T2mkNwLNWyfM5KOqZP1Wj8LOuzCPZp283Qe3XngjOYeu9nyoUVmDia1mECiFKVOY7ZnJo2e24xjlbFjXQ4yxbIqqwJjmDzX15uDWBkgO9FUDNdkCsAg6mDr8EpC3wFppz2wOD+1emDONcS5bv0OB2CNQt9Z/tgrJoUgHgNOrfcXse1YbSZcQsLz6phq3y3H2C/srmtmAXsmnxZotUcmyJTQqtGafblYYUlC6s54PLjRVoIVcas0efykQmFRKisACm1QdqrT5nDzu66OuKkjpZt9THdNU6E95SD9P6JC/Sf+Xpeqe8pYDyK01tQuG6JeDNYJ+4LoTNCgd5VhRiJy8zNM+SsG2TfSbsdw2AwpZ3fQump/K9sJVTYzg9S2lVnA0q9OM8j2E/gF24KeaIweZhKpZxWlDwg5bubhMZQ2jzGu6uUxmaslqQu66aACkcYYKjEnsDT7bMqJhDbbFgCWO2OOo2J3THMkg4bSCcwMFjk9en/s3cpOzHZWfrv74F+zb6GQ2uhXVOmhOqJ4cJKxssV3T0GaIeYvozVG5u9ly2XjA9RmUoZF1ky3xQDtt3VsFTgRpuUU7+cxWDp1bDFFQ841uXOHBRecknYM+Mq7KjJtDBx8qyQ7XFtIWWxaeNyIAbX37lBbYp0bZq08xfFbVZ33crc9GvDTuQVGJXbLS76AnaVYPZ42A2e8Hs7Qkwe2BqU4MBVfzuLtpEe3vK/H3ajEWxtZQlDniJzf4SVX8O+vuzX2G7349tiAMf7QDAp2h/r6fITJTZ7JZhnIc2Q2E9oSDbjf1alwKG90RUmPEas8DvTC7jgWzWYNr29hRUzFXjxQJOIQNjvAnMAtbTLb8Ja7h1Eqi8mLuMaaMnaAom/qIDkm7k/2WMmSOCT+4yeob/P//jf6KUXCXxVQwCbrxY4qAUaoxsBZtvc/cftYeg6s4UPUHQp6cCkWGPYA5eMjmOExrKBxbENm3t7Pn+9xXfBjZdoOuZTkMxCacZzoElT4vrNk/qsAwZiceu5c9fxwyZX2FwagPU4NeZye5IvX++HC2zG/BWZUd6c0j59gK0n0UCHqkIWNgHnJC0VCvSgJKeoF85xDOWwxKhoZ8HS2oXGSpkR+bKRcPTyOFSuJ/8dq0oq3Ml73pFLvjndzI+Kaxa55KTP78I0LSWg3wN6VTC7r+rxIo0TGWDtka9RXZCGUhAzOcjMGK/Ljfgr1IKh4xnqv5Qn0IYwU7PPj27zzhat8CuQ2w3r17cf7OiGa5CluqbOVUNeY4qoV+ZCMcGKYN2T/rNLSHb4mNUQDywgYwRH9PHBnNQXCv9wwF6fQdoErJR61yt4Cp8tnA34bjJFUXicsVBHEUx2TwkSbLA9HYOwlc5oTYMNBB6juG/5XaD8n5zn3et+lZz9y4zd0MxUnHfjSeYqbjoxhMsSLCkBAcSqDkb1CW09JMnYDyjNpNUlONjz8NSLNmttuhL/pEwlZ1fRAPL7GZmzkzHnFlwSm14SswMnXZQb1pcZyZNNtvJNk2228keTfZaydD1Vicb+bcm9W9DT9Ct7IbEQyWxTLPOpcbpny0NGUajIBjYB/T6hm9qMD9wWEVPkG/K9QwHKraqOnVVW4O55lWbLTbrGHpdydFgtkV7jqoXUmlD1+h4i/KGrqhgSxVMqGDWFUxVBU+qYEMFu65gqyoYrlTDgxpeXcNT1TBlpAx3rSqO3A97jZ4DlS5nzsyT6jm6PKENKtnaQj+jiwyqwcl8sHxqDbc8rfKwhvOtf4duR43t9GPdjAYkxh3ZqiXTtQfSfb9aNGAIIayos42eV7ZOjbpKUhU8jbpJlZ2WyXd3Znaknrhp5cvB1SUVXDi0g3xazkHDnxDcNTzX3h/U1ABQWXUK/63+DizMpu1RwtV9IPeZoet61QaLaNlj1eawE2iYWw01GbxlUPiGOebwdQq/WlNSHwoCUTYfbgYAQ1tGu53fdpBrV83o+kyvuiFbcms3xDN88/Ce1btJdd0Pb4UPV9v5cDCQhc6HGF0lclcea5IIdyqJP+DKtS35icnCc3UE2KZaxqbIK7x2fh4sN80hwtcY0etwpuNsmsZQdXrtLAIJ/eZeoQ6DBt4udIFKYGZWzaVaykI5AljXxU6W94Y0DMBaMl8VrKMh7bHAf4hm8kgOcPVheU02f+EXQf96lWerJVOxt64zswqHy2vCYoOQ25Ia1dkvRQiIZqwJ0FYtSFHgK9JS+ROqd8ZpAD6aFFrnSMIrwkyMukCkgwiN20YDMzCXT+FgCNF20yuFQ6cE+R6IvZUg4IC6XrFaknzAS8oTTsM9UO/WHfYtjRlNb8R6ELN3JIwdoCEnJcnXnC9e7xSqNeetnsmPjZYgghPz7s5ybsgVxmcaUBnHySonazb/t6rieo2zwxU15XCrDnClguQxTuJfPweDc16XfAkCIfkSFA6q2msiQdKAqlof18wUaq3XQEg+p4EDsnYD3BwmfJMf1w/6Y712CoKTR/fjnOBkPfDZkqSPBn+yJOm6o/SfK7iNUd2l/0DyCDRwXElIqqhwiMdiWROFV4ztHEOMlzMwsYuATg8ufnKHljjOUUgo+X8OsYMzBQ+Xtl6jcPOhENGHHtlcN2ZVX2trbZwsgBku5n9oSh6lKaEqra6e5BAXc6ruisuYe2VSX36qemRh5pk3TdC8oSiumTc1I/VdZr5eHriHDJLvblGQvARjOdzcpt7iBdy/mivDHGDIGcwbt2C4JDHvXA6RLsbMR0zReP8Fkq4LAx2fBVw3v8nxcskCYrCxZAChAMk792T4AAzmI7ZBS5rZOot6M/KcT31RaVgDA+j3fpYWLAYUja3eUoVAieegxxgsiisNLvIUVNgWNQc0ZbRagmMZlBmOwviKFOWg6fZdLkCXU9Wq1dDP2q2B3YsreHEB56QBw6ERKazq/zZArodDkqrFOLAS4pdUgI3ENhr0dEoqOhqNaJAsSS7vVUdTII/R1MrRE1nUrnacoE26ttNsk9yC1SguN3F6Vy+3+9gUAF+TTbGiHTbFIfwO2BTDhLEpk+iBrhMDY8Oydc/0sWF5uh9ZOPI933BtI3L1iIRshGFwu1zq1e7+NtjITEO3K+Fe8jFkG3CoDEbTDbAgYnTSiJxrx0qgrEfWufJdSI4cyba8GeCrOnBBDbh+e/eI4HsZMICvFH2POhbpitB7D6Mdf5toC+bz7WFeMdZvD3UQNeD5m6+EOX0o4rMQD+EBouzud4k5l5RwMW+kMjvwNRhXq50dunJN7pomYKr5oKuYSwNc4Bm0HUK5hFWX5yLG4+/qXm5MxXVcoXCi705RpsqcIMTZgYlgjMcM74naKdazUOUwBEVqu7vVGmoWr5I7Pg5t8ArA3DqAQ37jQwppKct/su+dABrgFFwp/fjqSkTDqFd5rV/F4Qhee4FwJTxMzY81jL80506If7AHVeIf2qZ7ksp9DUKe6s9QjH6g7TD4z1D89GlLNbvE4dv4HfoZrICWq6Qj0fYSh60eV87PnHIG/GYYvSQQCXMBdIl6CDLXHLod05A+N4QOVU42VwV1DBS3O7kxhbAQNehDjFEATn7taX+AyqkjPFzmELECwH3yu+8QXoKhhmHzd3i76p81fOhnpN86wTMVnj2jSGUZOZGvBF7aX0VNN1kmA1FONrx3tqBm1zMEyjUbYsR0lJbZIFuVazXGmVEG0dGb66/e0BRMSWwX3ddvJOxb6Nw7lP0FHoDC+f9gqBqKgcIDH9xlO2xAaq9zWKyb6sWEz0i2KptYzCip0xpl1r4Otc9Ow4BJxWqFPy8sFv7SnJBcURFDCWqA4rFH4pS7kNJYSnDZCW5JXafgTip7y5YZ+u236pzIVxf/Bc46eVZmsIWcRIw+NDjZPusG4aYDpKGY/RE0QN+7YXuwVjE9rWaT1DgkESvHaAeVWSNFJirx2SxQtUNv+/DvZhFpN1DtMFljf1FtKlCE8yJGD405ZHnDZnmxQ8eK8nG7vFi8rdCNtNJAdd+URb6ugbYJXdB/U4lSr4zeRcqXV2v9tNdwd3l9+vxDIbu6QHeNzVrJUs6xdGuBxg0lo6sRfw5BrgnEv1m1A/KSlCmS6wIhLjErwePZsYhEC8XjDN//lZ44t/ipGbK+f9YsztDpqQCZvILwAw3gCgIAGoh3Hb6/Jnffa+h7jt/3dFA7dmOK1g6qT6qa6BBVuwC/oKdb6ShbaZR4OVmrRI/zXPMmQ+0F9uwxmphF+Ice5l+kh5ktwq4apoqV9Irk1wnZPMCLK5yHbE0xifxR+pfO0yjSeyjtx0/W0CTvz7M4INsIo78gH22jQKlB3p/HNKSvhoJ22LUBRt9BrN+f0eC/4DOo46yhV/gXeEvhTgoUBHwNTkBwbRSir/HLq+Cnna/ISNn6K/zLGq2zxuHLb6LBYqgqRr/aq6ER6kRAT01sPvYb7K3M+ECjVweOhs6OTqevDjR469Sg/zVHSrcCXMxfHaiUWopdVwN59oQG9GKP2TxC3/WHBuYroF5N1zeoaCyOp79HrLe2qH8dBIyDF5TZJlmghAU8gZM9EDoq4l/J2kuDPnb27U3Rh5jc/KGV/LdpJZmW4Suh/Zn8Jyu+KXx/z4rftt5zHWWn8jAKhaqNAe5yie/Oaa04ntKIW8fTDh6UZa2n+qQVgFdU74KDKDiQ4Kh1W3DSeoy+iZZXaBg+UMHT5y9KViOo0CBUF8lAF4BLLBR7Cg3gMiuYDhA+foA6z3ru+5YQDnsHvcLlfLSI02qIIDY3nYqsoFe30CbAUlycfI6pormcb4M+Zo4hhk3JPbHhZjPbcOKUCaoaBCYvQVtaZrTrckiu7iu/DLudmpyUD/2K66Ul/ltnHtvD3hiqZ/V4/7BT95IN29MHWq2plWE/EAhoqpFSPCbMUS/j9KHHtBl1UH07nfhi5dNgbQM6OxRZOpFDrZq0dvsiHboFRVvZ/TnVc2aUph6aisaAMNLWVUNRQ0T6Pc8gt5YpNzQ87aN/WogGHtiniul/mQqZca5ah/wIbTHcboKI4K3wAj8xawKLqoETeuoWIVgYN4uoXEdroiAD3Q4NMB9HKG6GVLrBBVrm5EOcrYrkjgbp4wBJSE0XI7S3omvwhmpPgzkNlLAkOcTHxDwMdItNCQbF2VV1+qJcWMGsgAt9pGSlyIRLFUsIclRFQv/e+B44Ar1mwTQ6kqMObfrtMiuePn0HBOPD9Qz417FESFy7sUjaEYYEp6rl4nrLSUhEgxWKHhcZN/XAQEov5cXNYA4iVjAdGo3G6KpCDcYssgSY42hkK8VjgXX7khmN8dyuAfPhNdZdWp/aJIhWaRknNH4MZ9L0YgkNOQ/XWIoeyxJlkGBbqrZ4hWWJz1n8roUFfS8TnKr4Q69V1Ag+qCyomWF6LGIkvfTDIptVo47+4xzdxElSu8X6JILH0kCp2mjpH9mKzUOZUfmGIEyZAzIRuWXbMhqsXHu2wLdoC3kIwtvqpv3kiTscskDcoLGDECaUXEet2G5AF78wLz0ADnfIixK5tnTrCJdMeJKqwowBK9+Lr0A0cW15z/XaOqiBzPieIIg7QFUbHZGpnx64Eagr47RMOrJ80ZTVWhN4cjHd5pHmqqfD/DtkI3h5IheRA6j/ok9QJJ7FAsNqQlC2ZDQm3r+6Q/9xdNEKX0ZS9GdkPxjqaQZq5m3J7iLaxEl8lbKJt0w/btnzKqsYE0OhtS1kdwowQxMfiytSdnwQOIQfefwZNklr+Bt00JZt7RRWr3uBysbL0FCtwkzQGhCaZQ4gRkSssSbexu+apPSgGbHeBO43dLUMh00huvGcGZwTOLOmV9t1CfSDZs/O819rWSG5YRCmo33LZtAycoG4NRqN6ulXie/1TigGh5FBj7GwZ0Ncz9L3oLWQs4kd1JWMMi5tAffuLDao9OdasGvRbzaS5M/ubP4zzXuNm00xVWGdH+5umoxkt1FE30fJwBoAKi7KZIv/XEFUzTzL2G/mt2G4LERvgczRyLG4SnpOgmtqDn8PTyzQR9WpHWvziqSb8YfRL8V7usRyEtDYeUwGu1rF3J63JZ5vqHAD+xhb/oiGWdJHI8ukaOQ4qB5uKP6T/a1RMiZdMxgDNzv6m+IGJVvB9Bg7ApvEgAdr1W9drE+I6441keD77hgTz6kSrMAlkTU2qwTs2FHkWLhKcAydOOY4qhImvu64nhdUCUbkWeEE+3UVn+hBaEy0y5TGRm2Ni+XZ7XFx7QfHxYK5Ug6M5dmPHZjA9/1J6IQVyoGhOxMSelWCa06wOTHrcbDccRA6ej2WE8OZ6IYjldDHehgadQnDMSMSSECjsU6ciTWpWxlblilPUBQFuu5bRpXgEd+2sVeXcD3HMxyjLhH6emASve6La0cTL8J1FXvsO7Zn1CV8EmE7wnbPBIH09fgJ6iVcxzC/mHAjyw+Cie71U7JnBxiPLb+ftCMysSPP9O+h9cgILTcy+okfh8T1zNDoXw2mbxE3MKL+5RH5tuGHrnK98CrWmJjGuFpA61uggWOtfxHpD8tyzph817QMDJdZMoWpdIR2R9cjLDwxNPhrebbGzyvi78w07frbcUcVOMcVIbMiXMAmw+DXQfVpzC84xGgQGS9lxbjst5fga9LZq+jDkbZr2es8HAnlhtVTVG+fH52eI8PTN6XK6YdkufKLURoX5egq+7AFH5CyBaW3Xh+dX4zga0TrjZZhNLzXwr4/jzVuqdXA1KzVG5lWs25N4hJyCJmwdeXhCUR8WLl2XWTl2t0nJJntPovD1zHET8+zMn/k+5PsilPf1QpBImf0wFg9+L7N30UGEcMyq4OeSi5hUel9STKpg1C4tsRRLYNGHIAxbcgBLx/FTW3Tw2Y0qZnn2LDGtj2puZjvBHrkBzXTIhPfCX0sCQoTxw1MR2Jak8gwDIlXTkwr8ky6qXBe6RuBQ8IaRujpY4wlPAzTsxxfr2GYtmV4jk/qVhw9GIeBVaNu+sQJx3Urnh4S34iIxJHDQHel7S8wJn5kSFWIPfHdSVA3SyKf2GPPrRL0KDAmYeBKiOkBNgKJzYdkYgZuPWI2HtuejaXNJPB1PAnrKmM3mnheWJeYeBZxDEcSvjzLCFxX2qh13TLHgbTtRc5kHAVS51yiA2erB9nB44lh1yV0N8Cu5dS9NWxzYk6kzdUc+2MdS3upSQzfNKy6WTs0AzeM6r44luXpoVE36zo6HluOLfXWxTr2a4LxjMAMJqY0UebYNAOpWWz6EfGwIY2HgV3XrmEEpu17/livE8Zu4BhY6r4xMYkn7aWhO5norlkjFtk6sRypWUN3MdYloMYE24Fh1LNvEGvsBpL0YY5tbzy26/GwbF/3A19eL0agB36NmE1CD2Nbog9/EgTYjiTJziRuJE3l2PYizyT1iI097LiWRHSeHXhjz5BWQxCMdVPCdKL7JIqiullsO7obEF8WBifYimSSGhtjLzJl6fCMrAq6P5UEWCXO78TxHF1u/HS5AWpnUiB4/Zk+mEQZJzyBPOoyr58UzEtY4zgDG7h2LZdyHy/L3KRaSOpMVG/PzK2ItcLu6h/umjPL3Kuvdfd6CtUahUboRRqHw7Ub/kOexmycLZUIPfyr9CG7GtrT0L6GDjQ01dBzDb3Q0KHqgM+Pvm/VNd4124Nztrpg1+UVArjuot8aSlaaAUFb91QZcH92X5UB4WIPVBlgZp2qMp6jHfRclfEC7aAXqoxDtIMOpQze46b2kj3K2HYen9KZljZRw+UPHtNnGdjbXwsc0yd9bY/n3bw13NHItd6JDVh4yhYQ/WCVEPbs0f0aNsOl2jWtei5yB9kdPZ8gfKb0ppq3q0rzlnG3tAZ53afbo02iH2hAJ1Dsqa23PxkQjK1uGWLlOe+U0Xd/MtslTXXBAmKQgTw1+AnCv43BI7D+aXjUQxAa/vHHH5GljgZcGBUMU0OGBAN+ThgIk0IwOraL5kAOCgM9bSI+fgcv1ertZMN9N2zRXNPoAe8h5HDBB6JXVBHecZyiJIMHqF2bRy1vm7HWX+cq6rl/Cov4aoGr4ZpqyK0GawrB9+RfpqMe7guoPziEUWHQnlKHU47qsB6olzCm8rB1RqyFWEULuxo8+Pdz9cOw5F+m2YMYjUfIIT2lfqh8LIeqhoE7vGilASt53koDvjNtpQGTGhygp+jCUIEG5rbfSgNO2A5DDWxzt5UGPHZwAaN6Yd5PYbthyJ+nYpRGQhTMV+m1sG0KIyHd1KhhqK5OW4FYzoyvtxsCxAZ7InuvnQ19GeyL7P129oEYHcbp29l08KYie9rOhvEePBfZz9vZMEWDFyL7RTv7UBAn2wGGqn3hni2vuVPI1v3GlkyTBGGvfWME2tU1pPjf8D7jckdlXUswgMImqAHagkvzsj7XFQjxpZJnFAKMQm6xzJZB+6fKQg2XEemWxm4psitULAG8AG5guwzJLX3jEF6EzmMQ+ZrWcWa/Ixhe/1vCI0S/khw0UcsYlDxSQzm5ikF9Ib8xdb8P2+5X8l2rVBIQ8PG3z3TA2/vqyBufj/z+V0fe/HzkD7468tbnIz/96sjbn4/886+OvPP5yL/46si7n4/84VdHftyHPN/3tthuB6YkeDuDPaLAvBjYzcE4Rb/A0xcBht0CtLr0ZTz+AB5sT0l2M6KQKkUr1bPSpI6alZ79Hqlq9XRJ1WrrE6GneAlY90aqBZ1zsUzisqtgDcemh4lpph1Nq2mRyHWCMO2oXElgh5ZvRmlH9+oZ3iT0/SDtKGEjy/Z8x/LSjjbWd3Un1I1J2lHL4siY2NHETzv62RC7oWcYEjShqMWWbummLfVHaGzhmUw38knaUd3ahNi+6UlYCx1u6ESRbxN5dLgyNzLHvjdxpTEQWl3LN9yJ6xtpR71rOsHYMC0n7eh5g8idmO7ETjsK3wmJDBuHEgZC82t5dmQ6xEo7KmDP94LQ8Z20owsej3EwCVw5hyuFnYnp6+ZYyhHaYZdgl9ie1I5QE/uhbUR+KGEt9MWeZRiOJWMgFMeEuG4YYXlOuQbZDH3bMiFCeFuVPPEi0O1KYy10yj4hkU6IhIFQLlsh9rwokMZNaJknlo5hLtKOupnouuWZ8pwKvbOOdeKSsYSbUEDbbmiaUSTRjtBEO4HpBhPTTTsqaQcHtomJtLKEbnoSThzfCiUMhJLa83HkWiFJO9pqKxiPfRNLa0Gore0xCTEhbtrRXxs2PDtrybPAFdl2EBm65dppR6PtB7Zp6bpE10K1HeqRNxlP5Byu49Zdx/aJJY2bUHaHLokcs7GCudbbcVwHT2Q6EOpvZzw2TN3EaUcPbpm+Hxq+BE0oxH0vNEM9kHO4ZtwxbAP7jpV2VORh5BHiTySOJHTlxJj4tiePtVCaB04wcbArQRPac2LZhocDaayFGn08di1ijaU6Qp8eur7pe1jKEYp1JySRb8r0JjTs8C6xGbnSuAlVOzYiHftjaS0InbuBXduaEAmaUL6blmsZxJR6KrTwIfFMPyTS6Ah1vG8G7nhiyPyN6+WJNTYdy5TGIMDm2CIBIdh0XWMSyBTiub4XjE0YWFMfS5wPh3gchm4QEp34hrQWImcc2tE4IsQloTH25LUd6e4YFrwxdiNfoh0du9Y4DBxsAofB0ioxDCuaeLoN/dJDLLVj+GND9y3HsIzAHhtSf0wv9MfjyDEt3R6HnrR+LDPA2B/7th6MTXsizakVTIhPdGw4wcQn8q5pW0bojgN7Ehi6HtpyThA4oe2TwLeIbfquvJ+OI3MyCaLAdcZEXiVOFPhuhH0Lh26E5dl2A9s2Jl5gY3sMT0+n1IDCYrA3nGFezvulC5A93urvVLWSB2oZvBZ9f6rHXFO0gP40O1zDGuPpHWx+mh2vXbGhBHHtR5hxXPtLzTiG6TXsOIb7WEPOXEO7iYb25hraSzS0P9fQfqKhg7mGDhINTecamiYaej7X0PNEQy/mGnqRaOhwrqHD5F6DzxdBVhmGvgigwoAEdLo7VynldoEYdxOldQlq7Slr7UGtPWWtfai1r6y1D7X2lbUOoNaBstYB1DpQ1ppCramy1hRqTZW1nkOt58paz6HWc2WtF1DrhbLWC6j1QlnrEGodKmsdQq3D5N9gKHPthqFsPPm3GMo4V7rHVKYwCnGOdE8l1t4jrGuerjbNwKssOtreQYObt/Gm4bxDOVi884xeCTCG6BagqfI8VV4xj6MSjYc9Jrw5s8xVg8KseL2GmZ8MJ5FrHD9Yo9ChCTjTgsHm/BDMd3ONAtIQtTD15IGxr3t5jx6O5+2y4x5ToJ7IbR/f0/bxI9o+vr9tmECjmkCzNX8TaZJaea6hyGPz56rnz1RMn3nP7JmKybunfGG0586EbpuJMKSKrD05C7px/8zVRftMuO1562v3eP12j+9rl6uTatMvNfH2mH/bll9lH87fvBKdwGFoHw8KPdGgZ1p7AsbvOklgTu6DOpegHg6gGQ0WGcCea21iaMA+7IPd5oq0lS5RtPkg7WKvSZKbr//p0s0axnRP7xjTVTvGPRz4nC1g0ly7Nl+frWRPmWyr33JiVvLWuhKjAC38rMzo50h8/YmStjHsN6m311VPu8drt3t8T7tbW/9CD4H9w6M5NRzP0Xfo+ZyFsKI/XsyHfTUSWiOBGgmvAT9eJAp2QLF+AGl6aqqQpmvjbfxO7SWRSNzAOR4cwqplU6JR1LT6GEavxzUWW5/rhcQLnMMBNMJWDicyCrlmCi/nTciH90AGbCnS3QmA5cEEFNwgeFOsg2ayZauTJ/3Loy0yCCZieq1NR2RAG/cvj6rk5J7l0RYXeto9Xrvd4wfbfbX7H5SOd4F09xgd0+999r3Hv/sqU5LeBSreYyRNv/fZ9x7/bru6KI8MNEd5YqB+FsrDCc1Rnk2o64byGERzlKcg/gb3fJvuCsk2lPhUU/iAncM0fujSKP3zD5rSeX39QHnmoznKIx91ZlGeLmmO8nBJ/WOU51iaozzG1jO4K7MF6xiWsCZoUaPz2+7TrrTmrcPBLiz5C0OseZADgKQ6tRgeyb/Mg4jN2y6bt93mvImzPp0rcbqnP0Tibnf+GMA9BnBPAXBPBrjHAYrEvT6A+wzgvgLgvgxwnwMUift9AA8YwAMFwAMZoCDaJhErAKppX+gVaoBTDlAkTvsAPmcAnysAPpcBPucAReLzPoAvGMAXCoAvZIAvOECR+KIP4CEDeKgAeCgDPOQAReJhF2Dt0fVluqpHen7xDVXettfxA+t17lrDSazvfw/5h4Ht+UH/MCjU8A8DRel6/mGuvb6bwe786/kZsPtgX+KStZt8dey/wCdr7+uP/Rc4Ze19/bH/Aq+s/a8/9l/glrX/9cf+C/yyDr7+2H+BY9bB1x/78Rd4I379sfe+APuvP/aTL3Cm/Ppjb3zBZvv8d7DZfsFu++J3MPpfsN2++B2M/hfst4e/g9H/gg338Hcw+s79/ridEwQE4fnME4TtfRsnCBZc4ls9QXDsv9ETBMf+Gz1BcOy/0RMEx/4bPUFw7L/REwTH/hs9QXDsv9ETBMf+Gz1BcOy/0ROE2K2+0ROEQP8bPUEI9L/RE4RA/xs9QQj0v9EThED/gROEHBivvsReuffQgD8iGt0IHdFY3HH5fSPg3XZvXDt0ni0g+F2UbVeRATfRRX4Hjqjmz4bpIR5qkD2NeEVK5Oh/pgHq+aPMWZLQeNMaWtF3ev04L+ch3G0vSxxcjzjMvYt9lJLyJsuv4WYie+bX/HmsI/F4IQnQwPx54oiEO4LzIYSeW5Ic4ho6AtQUB3NxnZGF8isQuSXBquRYezSAfX2vUVR8kWUhQLLR7vnRfkHD+4cZMnX9Yk7bp1GwLUfX0Q0u2bXFJdyg1FCQ5TkplllKg/2XGTJ/tlyB6S/ZKiEj1TOKHMuux74c8I5fJqDPIDIvn8FQQzD1zTo8tN5Av9WNoXDwbxqv+uhChZj6tuU9iDmG+SBiVhMxOO4+GjGo9CjELM9+EDFz+OiIntYfET1tuLOGbTd0PROHka/rDiauZdgkmEwmkekYlu65/kRE9LSUET0tNLgmQYCvh01i0OphxHQyLzfOlxm8fFE/Fg8W4vgqZUv4IAZrMDhbUDLKkpC//w3PSQLDq17mZpHiYaI6j6bTp9bq4ZeiekKIzU1TNz8jMKepmzQsp8aCfP5E/CIuSQ2I9X9UErwQ3/NykYjygHvIOxeQonq4HEJtW/Slipe0Ug0wyO+WEBEdeCy5ZQ+G0On8zxUpKNfbMpyxOd66meNyE+dks5yTzWtytym1s8nboXlhjqNys5jjTWsTQmuGOA83cRryitD8ZrHyh6qhew9zv4nDMEuL9+wdAUKdS4Pzw92XUw1dQ6RW6EdWznlwkt7opXlWJnuHGvt7zP6e89/nxxqit8DlKKGqcKTdR0bZKw7d10ariKXFDV5a5lG0N9XQyjK1z4peqvWGL91CR1mJmdNEHb50hM7mGR2Z05jev4fXP+7QKs2zJGGvNLCxPx2Jq2AzHd5I0NPqbtjMgARDSjAhwZQSxpAwlks4Li3juFIiXJynsOFvnQxLeHZ0cgHxkN6+ewZOUWmGlqscHv1OMxaTfRsi18CKw8kNvivoG6OXaeVgzLq9A74YZ2gHUH7G035Aps2/Ja9jPlzsBwCAl8dmunj4ooL7C3Nc/gX9gMbP0C8tv2VoajA4Qz/8AC1S77/BGfrxRxiQIXrCezwcoj+zEWkF4j9D38FYtsPvo59pBwDqYMA/9uKro7Qc/DIcok3aVuv5g2oMR8tVMR+U/C1XNsKQfg7u9TS+QV2WvS3buATIMuj1QVrrrf5OkX1cZRvv+H78npFRZLi6/r5mlDUvhoeMWBiHpApMVGYIh/RBFUG2q7RUv2jLqXRQaNzLHKjL1tBeNSEwon/aGzYDaLWvLtbB56p3TXCSQISkGBgjrJBbk8dQuiGoKOGdGf4AfQHLlr5jT3AIwhuEtxj49NUW2heIbcEiYAxbZCTI07TRJsf/fvoU/tBzUmL0v/4fhUv9LaPMW7iEBX8VLvV7b2/prQr48zP8QU8RnOXFtyl9W9K3rb9Tuyt+BJxud/RtFIe3+o6pwV9jx1N6M89ZJLnk/HCw99Z8p6G9t9Y7fgNo762nvsBxkYhax6pak3atAgwBP++gi3knw2AZSTejv0pvHbO3jtlbx+qtY/XWsXvr2Io63akx+dTYfGr0h6fGpoPs1IOsrzM1nVpGd2rM3v73Tk1vFaO3jtlbx+ytY/Wj1lvH7q1jW+tMjc2nxuVTYz48NS4d5HE9yOY6U9OpZXWnxu7ri9M7Nb1VjN46Zm8ds7eO1VvH6q1j99axnXWmxuVT4/GpsR+eGo8O8qQeZHudqenUcrpT4/b1Zdw7Nb1VjN46Zm8ds7eO1VvH6q1j99axx+tMjcenRudT4z48NTodZKMeZHedqenUGnenxuvry6R3anqrGL11zN46Zm8dq7eO1VvH7q1jT+6dGghFMc/Q4H//X0NxtBj87/8xRP/nf/zP1vmieTExWOWHVB5psDGec0xzrHbOxVxr4rG1hUqQQOgV3R1jcD7U0OnRjintdDI5QJsahQ8TK8GRZ7+3UI1xY1Os0DUbux4TE1ojyiSEHUUnDNEJS3TCsB/uhLVOJyxlJwxb2YlmAGnG6TudACav6oQpOuFWM2E+3Al3nU646pkw1TNhtWbCVM2Epe6EVZGTLnphrTEVzUjWvQSlK/thqSfDak2GpZoMq2cy7KofTtUPd41+OGv1w1H3w1X3Y9zqh6vqx1jdD0f0w6zW9xrdMNda36Z6gat70eqEqg89XXCrLnjV6l6DRZneWn3w1OtbzaSMFpMyVEzK6GFS44pJuYM9TlKqBb7X4lLqFb53fE+pmqTUS9xqLXFLtcStniXuiX7YjuiH4T7cD9tZpx+2emkYaqIyWlRlqMjK6KGrieiHU/XDXmM+nLX64aj7Yavnw27Nh62aD7tnPoxqCzfF+rC9NdbHWstD3QtP3YtJqxeeqheTnl5Ue7hhi26s0QvDXovh2sp+qLvR6oWqE319qLZwc1ztGuuwqvFaczFWL3E1q7JarMpSsSqrT56qtnHbqNbGOmvcWGuNq/cNW73G7dYat1Vr3O5Z40a1jzs10/XWWORrMV2nh+mq6cpqEZaloiyrj7SqjbzaBM01NvK19kD1Fmiqp8NsTYepmg6zbzrqvbwSq8w1xENzLbHKVPNcUy0emi3x0FSJh2aPeGhUm7ltVQtkjfVhrbU+1GcOdTdavVB1oq8P1UbumlUf9Ic74ZrrdMLt2TrU3MpucStbxa3sPm5V7eRGvTjW2TvWWh1Gz/JQL3KztchN1SI3exa5We3k1qSakTXIqhmco1dEnKhnRE1XdpuwVJRl9x1lq83crfYPYw226661f7jq/cNQz4jRmhFDNSNG34zUO3p1njXWOJWba51nTfV51lALiUZLSDRUQqLRIySa9Y5uixlZQ9i17bUYVqMUtVZ0NzYVXvtz0Hf930OFUe6OGeXu0A/IoX+f7sD5v2uY05lh7q6tYwQNJMsBW10316xzzW6uVeda3Vy7zrW7uU6d63Rz3TrX7eaO69xxN9erc71u7qTOVVj3IJmZxP6Ldv47laZdjBYvZrFijrqYKYrZrJirLmaJYg4rNlYXs0UxlxXz1MUcUWzMivX01BXFPFZMVxcbi2ITVsxQF/NEMZ0VM9XFJqKYwYpZ73q1vtTDZPC//t+hvEbY9Ei+A2+pMbu17FuFjpuF6rAZzBEJFU1HLUXADF7wY8uaf0MQDgKyLBHOr1bwADNEQUXUXUe23dMXJuDBpFH3dpyfZME1jStcrKIovm2EGiYpeN/+/QSeyKIhhxsOCY2lfr93MPUq+EoOwh+yOPxMp+ZlVnwlpD8b35NV+U2hHMVpXMxJ+JWQplT9WYhTkrbMb4+oeZygb3DIZ1/riTKFZ9VndUAw22+PaNjm8O3hXW1m3x7q1eb7za1THhr3dzjiLBAaX4VoB4nPTlA0Su4grNOPdnZFVWinFpfahWThqfpuF6rEKe4o2Tx84RT5BC0xjZRIXaFXBcnBOzOkbKQqzD2yB5Ls1qD91oOa4LiKdpBz66AFLvP4FqRE1/bjcoRYJhUZd3Z24EYPEygbAHT0QzV24NWp601v3z8NGiW++65Vetg5JpbzPLuhjHaa51k+uNzI0uSOu8JuUlfb2kEW3mNbLUFAhl2sJyY+m0jqzlr7xnqMgQMKz1RFLbjIs7LMQZ3Ucj8OkiwlzaAS/DkMWmVG84/SMhu0KrJH6AtSMtmc3voqMxSncRnjBA3IYlneDbkDLpyyc7IqCDsNsFaK9gsfNZKjKE6SQbdTy6ygx/Ru8smqVOUIeUxI/O38SnpoFeCdZPPVirlRXQYYyAMt4yo8nuV8TV4h/Mdsr6HHeBjwA71tDg/vw2oZ4pIMQlziRj/4/QfaltwGux/Byj9TUwUD+SYtcEQaBSXaOI6viWh7qCEfrtdcx8sCGFscYnY03Mf04tIC/MhJWsC9AZot/LZTuOawXJU12XSbVr0RIx0DKSBFWHRWNKFMD+CMEpJelXPV++BiWOnHD1DnWc8D4SW+huX5Cpfz0SJOq+Mo2qwmSKNtbgKsdtBZVcx1gMiirnfDJtO+vRWAnz6lB3Xoy1v2swUeOFlNJjv1dqEATcsJ6lczJIkgmrPP1lxz0VRtiwXZapMBu2f1wg75rDvRdAjqwz4d32rQ1cHwD1hw3iXcakivpOVHR3OZFXQYOzsl9GDAN9Lv6IOIQ/SnnR2kw3bQHlF4NqB9N6RnRFmzckXaPjTQHo5WbT7cIEUwDp2tyt4V3npkSVroUKtnnVeg+XqTirZXeo3Flyx2tsfXq12FQGfHEPTWIQ8WIpbxypqjPutnFyqKaXMBjfOMbFUKlnEfX5AXHWDy42ctu0dxmBO4wtbLZABv2HmrwRkVK58+FzRoAJCRfkqbHWoqeI1yO4xfNUvA6HRzupwkW5VN4rrNIiVdQ0D9Oba2uB5xRZ8+oje0QTyNC3h5ycd+cocWcQHNaohKX/TGYSWtVLe84UzSFPeaAu8awh1vF55aX2ZFEfv8kiMAqhrsFe2US06x2G6zaEDXbHOVc2GZ5fSsZDGULcGR1WlHXo6vSFGqOQpboJDOKGT4bH0e3x021tJgiG4w3A7MCQ7vUICp+/FGR+5RDk1bkhsoRqBDWFW7PVKvNAKtAWuel4brxKzuyJntrayOaa0S0CUJvMweEna6Om8hb9bHNwWPKzP022/sVMHW1Jp6dAG+MRmZEFwpm+mVZDMurQr+0cmT+Db71SwhywYy0TVL3XsgPWe7ObABdk0azA3sXnKzP/3H5+zhw3P28NE5a9JHg2AUCzprmF4YGVyRlLPDHTQQc1bPojR7ENMD7aCPn2ikhJ7gCQ+TwZBBkoI6WN0oJKP2xXx+ADYdtyfCw0wdFaPqHkRscDVkWK6G4FB1b2gHb9hArxNzog8HdZyJDg66rSHbewCHSROHTkCOPhzUQTjaOIxNDbn2AyjgCgUx/ObDA8GKzqDoA2gY4O9oC9dmuZkHyUFQzT3tP0wORkUOrfbXmW/ezBozblQz3mpmnSnlzawxqYaY1Ppy9xVJz+dM7vv8pZ0tQQUm8u5f48uyGIVMp7izg1YpU4yG6C91Y2hbKsZvo3c4wsspxAkCxkelM8P0NiH+TkGCVR6Xd2rSvyZQaadL0pepGIiBfmtE8HSsx96PvYf2/WEDHyCnCh/TcdfCh9HgGvgIpnQPPsEjo82wCBZ/BJtZP9jMDIasE2ymetNjTpIlyQsqnkNJiM8AAp5rUwkPsC0zHhBACjGloSIDD4V4sUwI+CaguORxrSRTGo9eUmZhhnKyGdAwKKKzcVGsSDEK5nm2iFeLUZZf8bQt2zQN0/E8RfATRodvLHP2avf8pWvTIBwR/yeF4rBoZA+LhvZoxFTai68GKRwIhYqzEXYhISopmL4y85qdK1L0ndT8kL48w7MGKY2YYZnpsFkIfWq9B8PB1g3N1wACb9ZIVwr7MJLKfWKxM6r+s7AZSVEq+y+rAJOibGoA+XtTc0UkioRUQTzEq1T3l1Ip9kBb0HlNUYj08L4PFdTFBCZFSd+iSxoanLe77IW6XXgCD5yx3kLFd8qx569bv5Oji5TZXnwFuwpUo/vCgEcrmaMff/wR6UMaH4VOzW8ikEnCs1jkGujaOX1yNU7RW53uwgI8fb2Ug5/BO120CQa6eCaXOhZIiEKDOY2hYploExVDaJ23W4gH1eFpPMTfxmsiYTSQYE/iKeAzaAyy3NazRs1/JmYDi23sGnd4gpAkBSqWJACLSYALMpLb3jvsadu1220PgGVbZgv5veOeblfF694LmD19YK6cOzuWiQY06gsYKwqUfDdvDLRlUpxnFT0lz5rZxxU5MFpgzR2TaN25TM57RqWQh0M1l4liLpO65rxT8z7EHjeViWIq2bDLE8ExkGZCAtBHh82ZbAPY2oKoj6uCFMgymawTX6U0eFRJrsQ26MflTVwQKS4iupnHwRwtCIZvAkfkNCspvILugEwPGeA8v6NhvrIIwYZJW1gtkH/HKEaDyikhIagYVgWEMvtAY0KOJCYNb5c1Xx9rc2j+ZiNnSU/pQ40VE2pvW/Ac5FN42O4pGgwStIVM9OQJjBF7+4y9hJZsI/oWmtgx2Gt+NMoRkw0XED2IxoYzEWE7fiEmhD49yHDib6Vx5qnGEX7sSwjXQChVJNmNRh8ChL7DK5YUUtWHfd6R7EbZFRme3UIKHm5bGzH4caDC0lZhCe/CKTE9WB9dR4EuvDH3eSjDj6kKf6cPf3jTrr8P0wc7srWFljkpy5jkm/FVmuWkOjx8hIY1Nsfsz7HGxpL9Yb8c9ss51sQ+rz0Y4o5zWfHBU3iNnNfIeY2cBsWb0590m+Uh8jS282uU+lXdYIO3otImX4oCQ/aLgWHfDBZPp43V38eaeBCwrDM4ZvWPPTlnT86Brsq/pLxEhpfI8BIZXlLBgympviwp1Tqsv20p3ZbSHfkbysDQ8dkOSYRXCR2vdc92cUjSMo5iiHjYOt6R2hkEHZ6+nELQRFIog8i+ykJSz9AeLsBv9VYX0vBpcU1/G/z37qqc0wRTShCFLN4nNSIvyR2apgFeFquEbhHoFQGdaVws0ODl9NUQyT1S4fqSLI7CGtnXWblbsM2I4VxhfTC/JotT03EPr8PonIbJZSWMZgnLs3kJy7N5CaNRwjENXsKBm7K0hCmXOCfB0nTca6PTlCUX+7vpOMakXcZsoPN32/bajZkCncM7P4/DCtLLO5/kY9djpSwB51XykiyqynYjuSptG3KyoZu867bo2N9/itMrSHPtMX5wTg9IHn9gE/pc7MeDlwfP15jPMJLnsz06FdG156givvZo6WLMoXQNx5ZSayCOlFpDcOtUqkVq0c05V+a0iOVilftZq4rZyWvSRv+owpqCkWMKj2lKw7FWYsVuUWRBTLMOMNzI2J3uHjw82LsEh/Jo75LCML0XwaI12LukMB23Thfd2J/jYI5N/TRL7gxLd1ojPqVtnaTJHWQ8f/78Oe/ierwMVCsRDkixhQkO6y7vZ2lJbkvO4GhIRHRN7pjBlome0P1Ru7PT3YPZm/PdF1OIfPkWXEcpRPDABH9v/uPdZ+AXUr6Qx4u4jD+Q4j7MXk5ftRF7OX3VwCuExUP24rJg2GxtIf9yI7xezpb59eVGq/bx7t70eHbw8nR2evZSoQVuWRrfsqkxKr5o6GPxVZHnxOkkGYbdqPBuWGFW9CF1vg4+huGABnz8bvgZA39NFkfiVzXq/uXGy+mrDk7nb44uprOjg9nhdPdgejZ7OX219nCNxYC4E/4xFqOmS3/X78N1GBVb8+swYlhXkX2nr04v/tGIA0yRLzohgF9jILXd5CrL43K+aFTBIrUbODhLA1wq4gwv4iKQAgf7lxsgI2x+MGAY2fhBwuxv07Pzo5PX6w+coB9PjFN3KO2a2jyRNBGj2Y76WmZSI9SJrzrV8dNa27Se0b971C+F1+CxcLuwu0VlpSZNqfwusghJxVXqTlq+qTUDMFKtUVz8LSY3Ai0FjFZvmNsic7LRuBMjeFucRFFBSjnlmGodW74SoyKJAzIYcghKjZ6qxWG3YvuxOdh3GVFW7821afRj5dzFsXqC3oAO4Sfi79Po4ujw1e4+UwzhhD2HgNM7xBSo6GZOwCJBPTl8HFwLB+ckJuGogniak4jkKFvEJX2eAZzyqhrU87Ms0H/gD/g8yONlSZvcgrDnJmLLhAbuzUm4CkgF1F+lYUJYIHc0BRdkjiGEB06zfIGT+FemjgADw3n8K0G/kjxjTuEVchW8vy5xjhegN6Z4TW/LHAclOlmyeMgoIVc4uKvw1kAvAp1Z5iQgIaFPYXwgeQWvHkEYvDRLiYTjzTwriBhEFoy9YAxA4FqPHusbDBPkbRa0V7yrVZjturmq4lb3zmSrc4oHBte/KxF/rWtYTAxq3JMAFw8qpY5q4XTdfogB/6YuH86KFXhIfa0poFviZyGOkyswU38lvD92/TBTvCDb8AzQq939yw2tWwDoAwpQfuS4yjJsIW+DmbmV++nzpre1UH+3N5LaiDLDm5zS2mvTuBxw2u26zgmqpv5X9KtZ21/FSXiMfZKQ8Oh6MUjgU0Px9UIBi1pkj6A9hZ8gE7oGsvykNXHQkAT9HjTSKKvwSKOMuuN+JjbNW/zmyfkpWBYhUlqd0xbpwKT544/Io+2+G2porS5x3w2pT7i4SwOQEmDOBrC7dMcV3+C4FCBJuVoqHLGh5t4qghnEiSz1UP+SVqDzv9DuyAIeBS44cktQ2m4Jg9BAF4H4esHab0mO9SwKmY+jKuMIXv4NFNB33yl8oDtU/yfZd6bjRNy4ZdWq2vY65UgNtY7MR/s1bImJLRYjPJAgwok8W3gZj5gk9ZLcDS43cnwDLIU3pqGPnA3S0pxFjyBJ4+yvkUE9oD5pIrDC22ZvLzdA19dgk+8UNN9GDyoNKjYMfdD4XPZQ6hKn4WCZX/etu/uplTlEpOhHZDoOetKc9TXcwKdpmWfLO5SAggHlBAfze270sXlZ5tcq0lzm110yXnsOGVCtMUOfOzWs6ex60b13KLk4iKDPy5x8QDtMFugAWcTUv7V5Mqy5TsNVgj4oQnJ4vkZDGT01MecJ/v0DoFTdwOClFS9pcAZAT4SdDgC2HAZ6CujVP4z2RQd2YgOfZqjVn7uIQw1JgJUl37LyvDV66WdHdKJ9fYKNaAvztVZKdYbuDgj1+kM7DNHqBoiu1TdLpC5o0lijTT4DHcBQht4sAdBizjqF2Ow95ddgurfuFPdCrhfKY3Bjd9pNwylb/dU29Xk84DEbBh9KXJCX665MBpg+MfnygN6Fr1ZlU5+4Bnesyw9aRF/Jr6yNZmYP826VgmFUbq5am5yjbLujkYkyudwnTQwSu5j0pA4B2ZjLhIlP04bA0SPPdcekKaewu/H9suH9CNT7yL1inAqJumoXBaVcyP7bvvVRi4bKe5S1VLzDue0a+9PrrBQXtEFfwK7kMfF7qNymPqnVR+ws3VIiSXqlj10lg0KrMBqNqkBPjRv9EEuqdW5HA3bAH1YajP8/6SK2qHfBI7r2ldUTchjxT+2pu6CXa3O8IKVwMPqJ+Ijpoa5yvJzfod3To0f09g/1wH0r0fLsf9tKhGsSbCWa385KNO9fiZZnN3tse9/OSpQDr/+xEh9YiTDT961Ey7O/aCU6hvlvW4lwk4itROvbWYnW/SvRkSPdQo9d+9tZia79x0pceyXCTN+3Ep3KneHhlbieGZ8suPeHyo6voaPXp28uZsfT1y8uDmfHR3D7aQ3b/gEJ8JIK1xrzjuPfRykNbHEKM06TGsAIpHSBqdwe5Gr93hRNOI2jWAOC7MugcjfQUGyeFEsNxQWjzJfk7hTH+VpuCAQT4fYiu5ZMd6eP9HcRvkyTyt2lTnqcu8sc5yScFSTISQl4bW2hkKTZZrQoW56u3A3mcPdsejA7n+6fTS/Wx5j5xdgaYEzxoRhTzx3AWBQwNDSZSFjzUobb8qBgWwp1KlRtGky7FC80dB1Gj4hZ+9U4/5eEaaRT983ZYUkafHM4L1d+Egcvyd23hzn1YCXfIuozWMjf3rKcXYfR79b4TE0McdixScNQU313vOjkXYeg6r0Oo67lsrI9t5i/YrduRPVi9ag+nG6qA44cGG5bjzxWOIwahnCVfrIgOdPdnYrlOrgmdw+oJGnXRz1VVa2E5AvaUVZuqocB1APdq9b0Z/SvWfehDj6+JXXtNbtYmwQi8EYrhammYIPFwwOthccDoJTNX5EU7vgRLtkN1mqoU0k9pmCMEEXa2np+kxHfHFE74oNmeFZStsL/qJDR71F5d0TwweXGRZahJEuvQP//UDAuxazL/WP4qY3QcBAY0NNeM1AXWDUbIdCgo6zciMCw3OsvQMN/SFj1TUqrOyQpCPOJbcr0UsPd6LVwJazGKy5Y+LQVDdsLUc1IAR6bIwWCdbV70PmntSYNR3N6pM7dZ3snadCy2vWzylElIXUtgMvrfLEmII5ZToJ4GZO0PFVBBUoJ5wozOsswenNMRU6Z37VHnIG4x6LMKH5Ou12xOA31I98281Lsw7nRSqYeAtfFQoFma0EUJA1JDmbV+91opK36GuLb9JB5BU4RdJE5HbULSh1XV9nuVHnWLcimZI2RLq6Lx4xvNcbcSyycGxo0pi5nKOIpSxjekyvo+588tKJffSPbw307y6huW4E7J7SHBl+1SK+Lzoh/UnlRXJMFv+RUT0WrPZIGXb8tYBgQTvO6WKjdM5ju4pyef1ucRTD+c6nIIJxrEjJtmN3wK7XMHmzDfxS6OBmF7cavtmquh8XiMpijwb1+U5XObEB6GHUEcYQSBQfrIdp+YlcT+ielKNOzg8u7Rstdi284aaDaHYhqc1AKykoAxXXev/wqZtFdgX9BijK9fG1bVVq11f0zcVEzgvUZQKPFL9qXr/Pf5Q5cXOfAJ8i/aoetRmCNffYRm1mu/X/svXt3HMdxKP5VWrQusSsOBruLB8GFQBiPJQmTBHAAULJDMMDsTi92tLMz65lZPAzid+TYsuVEipyHHV/bybXzcHJz/bxJHMWSkz/uN0kEkvrLX+F3qrp7pnumZ3cBghKh0MdHxM70VFdXd1dX15Pou/nUTrKnOA2GG8gndUBoLiinPBJOx6QTI8dzxaSHGnSWebuxM5jItIqal7SjmGK8gPVY7L+fVeAsDWMOdPAB09gbZLy561ii/h5iDUA/GV9Ibt1KBm3IOPbtZvD0JlD7TtnpTXRJgPYYbaTsdSt+tCFi7bOmtXzrGks/kWqrZuFQP6gtbq9B9lGD/QW+AeyvyUrZILXGkoqpIcEeo+m3AnocwUobi71gj642C22aaErCfQe3o/yM7dKQshGYuuwY2rUh8J/pA0ZNoZEPZnx6oh8YNc9GPpjJinxa8awp1Ty+k5npws49T8peUbtLlpdQQ1BrVMnLR23aOd4ppqtSxhkalm6NsmyZ8GE3nhkEsDaKE72GGWMhpnJtFGc5pC5tQGf1Q95fki/z8zaFIE9M5XAPlBqfdx2vnV0Yxyzxg3jNZ+XYQCDy0/HpiWPiB8qzyUr5WJS+NMkGohPHysICSjBDeG1KuyEvbxF7G0Bwruuy9lhR0+JhsiZLJsoMjk5I2lB7s+kHCKrhd7pW5NQd14kO2RiwnAR0v8M28Cs7pGs12pgyAai277guVHgKaMffwyRjgArLLgonYMd6ww/IHg14BrBsZdBaI3adyRBSF5XMw3PBVApzzNdEYUezS3YMsqNZ9TvET6JzdzTreadoprsDEzrrb+lGoqdakjVQ0je4okMN43KaZKdNOzuicoDvUZgrmD2r7u/RfjG7bdoxEA+ND5HKW3izmfPix0u6FBpDZTvom/Agm08h3+0i38Ohr5ODMkHcU2MpuYTxJ5l5MshGqsmQJ06cLcRI5f5In0L98pOoMIGDTU3cC9xNfwEC1rnHRhpino9Gw/JsKMdCh/GGWJxfWVpemt+sDe0Jce2a8IEocfeHcmlSOEJcZb4O3JvjgcjKvBlzMpVjIUvGfZXLWDXpmgV7TTLlgFuSjfsBfI/WFG9cCJoHZ2b+s+5EHYtlw2o2jbg4cYZI7DbRCKfn3d1luzokcTBbxrRBpiYNUjEgqKnEsseXrxkEMrkbZEJ2eiqPT7BM4BXI8z5VFl9NGRDXOQE/xmV3RaXpODYFkAYZv8b6Gb8qtWawyqyB6PaBiNnwqlKO4RL/XzP1v3qDTjUty7aulq9eo9MTzfH6tYbVqDQbU+OQ5spL0iT1mWU4cc80yyxje84sy56ebJYnpj/RWb46nZ7lqdPO8qRBJmAeK9ek9hMIED6aMMjkJIM9OW7EE6o0jQetn9lh/9e4OjU+YU+XmxPjVyu23ZycLlslu16ZmK6XrKtXLdqgjfK1KavRaExWrl0dH27mJyvls808fJg785OVcmrmp6ayMx97lJ3/zF+beqYzP4kzf3Wcwb5azpn5eNDqzJfKzaf9nzVZnp6avjo9Xm9WmtempupXm41GqTwx3bxaumZN2qXxen2yca0+PX3tWmPiqkXr9alm/WqZXiuPT09NlK6J1RHfheqYV5qfaIU9NcqKR5/qgjelqCnQekEW7z1dwm1WCqsMabevs/Tbo6OK2ORDPCYEYEr5xWGXKMGtEFE/S6a9bJogj9WBSwf4p4OvuEWaNHw/sB0PUgozd9fEFK3m92Fli1hy2kWQxgMakmjfB4KNUs92oJ7qYURJGAWOtxsK4TG0OgK0CVcTW9wgiN9kkgBk549Y+h5mYUDvmhBS3EctCzQK9BDL4tRZdhxMLmM1IRy3h5mN47lzaRhutiyvYBmkHhNAl+88LrCYSXoONLRgAoCM9fvOg7xYeWz0KjbJVQ7xpqKWp5wM3gl/jwZ+IakYCRhajYZUMvN0iMO3D2cRLe0EIuxZBv04c9NJX29OkYyJ30MYX9Vy2ELmvjnUXfPp7jqaewoilntTOYXLWes59TkbgDaO/wLibbm7FxBrb619EbHeaD+/qXxazDeypTpH8vQ1yHVmGffJvLVcKC1xFAeG1BaXbsE4ZYkNvzSTJ4otmYHx1iBNQZlc4Y1BqCOvkEq24UZb4IKNzug/2T87gEb1nxOcz7i9EvvfVm2UpzPDqEoIrSnm9E6c5zFYppxYt/b1XpC8NtRTmJ/CU458GN/OUw+cyaFv7Lc1aR7kqX5jv62Z6qSQ/NYle+sSaEbf2G8XtVZWfdg+t9oDYNV1UWN65JOUVhYV3thv38f+HwxIGPRsV+M5zspZlmOmDvKzXo+D/HSfigKwqhhYFDU5r9EurEHE0noP5yyxsTFYwFlUIEPREHlXB9+SYKcBMDa2YZd8dmxfeP12/sCe9cz39bY+r4NG6qQQn7yM6xqSEvrs484a4obY7v2cwc/IfIfzHk/a2+3uWpDm12gZSOWZ4VZyRUmf8cjgHt/6rvzAxlRVqipDkpJMz0jElKLGZydspx5qEmGVZkjYVt3E+2W+EntSAMCsZtpW+q14w3JczJTLZpNYuCG7lhNkt6NmS0oJkoAa/X1v1GlB3wU2fUbaGsFNHmJUBikXZdLqEMP+75dAwxP/eVmWYU2uGpzRE/AlrjngtbcvX07UHnVmhcH5L+bSNkyvQvk4BE0j7N1M/e4+dGXZivUuNMfD+n4mjoBVErY1HqCxd14162mfyJRhu3huDqFZE92wvOasMi4vE9R1Yocdq+v050awKd/YTy8WTUP4nywxDi8rpn3JkHIa6GNj5IYT0KZ/wEt0Ea5kssgXXr/NjIIWeF8s3ZIlSC6SgDIn8DtasBZZu7248blptPyD+hWdCliMEkAo3PW/4rguuBLskkqpVLp6bbJokDrkXcfim1mQHGBARzmSjtdwezYN07DBl4BrHwM6KnA1z0Tc5KWcjA3V++pr+dv4Nb/A9DlVB8ycTV0aUZJI3jN93rfp4bbfDbOtlJM/PRY+0Df22xpM7z/4JOUddP0Er0VVFZ7dGf33pHRyOFi0ePjEd3ImCq5wyONrVdJNM71jAxihpE+QEtWlL1dOFH5it6d+cnpakx5HEl6+DMtXm8gWlCpDpIsTsri0NTEgCxTOTrdFAwxVzY2k40fnMOhsnAodiZGdFh8t2foI15oMjkj+4TeaBrDu9E/JRrnxo7nXmkyWwMMu3MCA5o1gj18OY7lx6xJ5+DB+mcyE5e5K6riBk7ITG7WCPeaDhwATP7zTTEEKaxvRUnA+5R2yDZLLjr1Dwpbfc210sqpTEtIz3Sdz+O4pl0NmkLMDBznEAGFkTb/n2acJaz3VgLIXSXVZ6tZ0W+N/bYFNPZa1mPSdGNs1ERwMlub2AO2TdL1tTbZd8TFG4WN7g5RyG7QNIsM822VcK2SIboYi63C+1zHmz8zz+gA5wMCqR/2SI32i7nZndArM9dIz4tpYxrk67Lm+ZfMSMAO99mIwX4zDrdIfHcRvYlc/7vQM5SBJ2sgcl69nNf/g+Lzre9Gu36HBoXARLrAyhWNQ07CYeDxv9Opou6Yh6YIJG1uPYs3jptNQrM+xnydh+eLhqAabjME+KiI8EPN9XkjHPYTCmiyZM+nQqOXbISlQc9c0QO8jVBCAL0OuqPUf/iIu2hzHYdkubbm7KwKzjQQxjaV6sKEUAL0wTX9ieF9QT4AXtulzt03zvQcXRPZXjvGY7/Eci3He2/7W7axdnJ+7Q1hd88WJtcDvOCE1Axr67h6FL028NTETyikvnBmgMNUF7QX0XKzJF85ePIxN8oJP1lkG9tkxp74wmH6GDKY5qvjA2t8YUhmPTVOXT5S6zcDybL/Dgohhap9CIb8BA2kwCR/u5dae5bhw2gl5dsW34V5FXp0le+VpUtu4W5zh4xd1oPIsaQzsPFor2NQl14lCfv4WAXadjz9deTXPMIkQRJfmLo3WkUyvobdwQYGq+1SQW2k4TNR8KJBM7j0F5cg3GGwp/SNIKfrLtGJAXktP/y5NsuwUAt1IhCJiGJTW2kkuzewWFKY42bDWbRspQ9xTmM/O3VL/Kdni47q5T2GSF4vvVFZmuOxzb4DcTTH0Es1iu9EuDr1kP8N220EW29xV1+27e7n8lUPItLTWf+666kY+P2FOcyb2IdSw9rScMaZIpWTKCNsmHvNd/Lf4aUqtw5q3pLrXvMNCgQ/VIKzrIpm9rpP4zmwVY/3Go0pLXVz/zCNvmHPmANnh6cxi54/PcBtCY5+SspbOSZuFVFUWJzW6/4BU84znx+kKWMMYup5iRSC3iA65kWn19lruJSBF7Njm1Y4Ohc2rHR0e7wwz8VqLG1D4lH1n7G1D9J1reHsK49uA5djXAjekr1MKswOOGQt6exq0DlS72ZDoDLddMr7XiHox91DRdKZLldpnpp6eHvYnTQ+7jzTUhzjH55XMgpm4WLzdizwWp85j8WwsZEPksnjlFW4EStfU4eGMX5TmdYig8i9uL95bf622zWEqoeVwlrHneVkjzjeCvHQwXjJI6aBC4b+lisGC1bF8khG/hawapYOSXDeudFAaxw/r8N8pbDDFgEzg84r0dykdHA6TsOY7XpTFtVBIn6BcFs/qEcaVpH1d5nF7LVvHtCv2b7FQlFIFgLnxnGcUIGbnc2JiOjWbcQm+ZzObE1PnMZvNZAbHLenv6Wczm5NTmtmcHHY20cK7dEuTbItvszE236AXYgm2QGB9nda5bXx+bbmPhVe7Ep5NBLXKHeSoaXmVvYicfhGB/MLK+wljvdS6gFgnJ8nF3JQX1NslPhMvgjtDEhY/IKo+aaiJnO8Xus8cIzLB8gOj6aUGS63+DZKFHrfTOnqy1vH8xI3jJy8C+V8E8r8I5H8RyP8ikP+FX8p/u0B+pj59Ecz/CQbzP2PPAQS/oA+J7+OAMlQMeQI7YwWP3+SEjb+IE//kJYlnEB3cN7TrTDHCR0O51vF43a6GFpoYypTMH/v7DMDtHIKDE0WwymL1LUWkcL2raXCsxMrBjUoTLny62FIY0lBU0PojFuiAs7n/wZc2sw0d4H3GnfMUwd2D5m7ICO+l1osI7xcR3p+BCG9wZMmN8B7k5ZIb1C05uAwK6j5ztLnW9+VFmPmLMPOnCzPPjxtPKydPEUKe/nRANHlOT8WZU5HrbFHkp3WNaR3WA8du087AgO/caO+0A0qmAvepfVJOHemd7zOT47iifH0Kp5WNe8ubte3lpe1btfml2vo2mLlzQLVpZ1n8ysBhFQF5SjMjXVZTAXn66PBsaLhiSb8lplwXH+3YBoGU7gY5XTy082lZtcCloqTaV0C3xcqUrfjRfBg6u8D4hhyI9+mZubYuQXmeMxi5kkJ+n9YknAlt6jUuHM6xyuPiYR5rcy4c6tvWRTQ8X0Ccn1OPIZR7HDAnO1kDsgWqhKxZGXJ+Zp4yw7hqF+daVrhfosU6JTZqTnwZNf4din4sPylH1iCVokHGizocTMdzogL/tHhGM/dw9oUcQM+XEXu4oWhBZe2Dz5uh+rTzpEJ6zuy7p5+pBNanO1V9LXm8Znd3Pq2WNDOfzWS/Wkh9VR/iq24725dup3TnzVjkyEIJ+0KRphHAxD912GTHoMVmoT82/aDI2CzkYKO3ReWZmTQY6iutd9vzukrrC8U4+jF1KMmWr5wuk+Ho+wx1fYY5fR7PnNr8ehprah9L6vlHYvO1QKndP/P3KQyr4xVyhUxN5HQDRQHhXzN0nQYtQLG8ir5lRW05XoGqfbodnd1V6mRgt5rI2XyOkP2+kvv9C97wgjcM4A0DPJKAIYDPXtpywP2MXurjZ9TPY2Tr0sgb++0RUbc6rsne307Uz6WoT/cZNaKkmAYNN2Eq7vOyCeUKqsPqu/MFKN0EUq9hdQsYMBIq2EFmG9ruwN5Nij1kXi/kvIZBM6AmbXdwouNmYKd7KaVplBpn54LtXKo5X6SvND6StN1JGwOnJgbYVnSzDT13eiEaVaYmeDUJx8tUz8yLo2VUBGxyTgbeakFppTY5zrLD9b7nmmYVcWoFtOF0HeolmSuKOm67rjt8dFDb68m4REtFPVXsc8Ks646ovr2csouAhtmBsFV/RLKkqOLIDZiHKpu5Yy3MLNoDYC4kMBdUmPoDJZRyZVSJnn/D2Ey5YZabA6pqE0EqI61cafTthnqNHOjwppjdU9lucqTLHAbEd73XyN31XkN3voN2Rs9c4pmBJa8iPEc0bSQBQG1d1bXWoDLsDk3YdNjWCZeD9qL8vW4zKhrX/K0SDtqNun5O3UmoGwtunfTRmNC2ijTQrVjqNbID5gp9RXrRYaIb7TCYLPTHZFg0+MbPkc1CnWwWLqS3mup/L3KX6GSIc0tcYqLYw4S3OJnEkHliMAIhdvYZLllN20zSHWCoUezA4Z0+cYmaGRqdOVLgh0ykYub5GqkH0ylTutBDLlYwzNQ+BmMWpwLNSwSaTnKjFzfPb6k8awKdhTi6TCGeNslQfr6UDCG1Qvez2XIiX8mp9pwS9fMZ3HTq8XOBdt0zWS7PnESfxL5L8vKAd3rslQtRZ3nUHdbnSHFmSfyNXiFWSGwv2mg5HTULzLbtRWbYcjqa/DTg4qF639jUi5ymQxPnISU9iBMuUc9/DRSGLB3GlifyfriOJxJ/EM+HQmWu03CiUcs73PI4ZqbtRTddv265m2xe/QYNw1RdxiQJxmKLNtoh2W/RqEWZL2vQ8yKnQ0GBAphATglQpBR4ZlhW24B8ni3BkNR936WWR0ZRmwNLTAOEx8OJ7LKp5BnNntfAig9s7InZY6iBi4V9CgLo9hJgr+7EoXvnEPoiMGfu0SB0fC+cMwGqqvaYwdWpmRTaYpMilEmO14UidiFRfbHYHKVzkvD1pDadJYUDXFfcA/OAe1/6aHXfukQuX2ajYrnMvJ7rxo/EJxK7yPs6aSoO9FRLeRH63h4NItCbRHQXlqFP/EYEhUcxb5hJliurG2up+iC5iwgt3J5B9uNphuWxDymNS6qhMONUit9WSeT7JOxYrosZeBIlznECziPXZ0llcoq88orU0UCorhXsUjHODGChQYiyd8N90TQuveqwoqsOeZXsg9rMmyFOqtBqQKP7+2SUFBxyhZSLkCPHI/8D0JZYpEdmyV0raplN1/eDgkfGoEEKM77EAxqllireT6hngdorQTfkTIIlm+laMLnSW5jgOuWXG/zYVpmKBNaWPsyZcX5JMk0Te4pJAFRyqYd0kognkgr5TYZZUdZceuTKLOlyb9iZgdPiUk9QCnrzm80Qm/XvMDVH6JjRNfjX8vHF4WVRGjAtS7ThQ+3KBRGcPUo9eGIT24osZXL2NI14uj5lSgbOQiYQfK+oOG/yBmSW7JkB7bpWgxbGRsd24Ti/snWpmDzcZg/Hkv2RlOrdQNTgbh759QIDWRw8T8mnKUdn3XbKNNbvLEfU7OVtGy0rWPRtOh8VnCG3T81j85RgClsjnpDURKlTkExNvwnUTRTMzqYffyVNlIguinyrwEcFkssiHxlssT1ZyZDM2dbWFTZro1uXchqMsQbbOQ1mX3mZNWDTrlnNLXrARwZUSqiRItOtuFm/FUw+j4w6ZFxayC3x+YrJ8aUe806bFj3Irnc4IPaE7z4ce6U86V1OzfYg5zQIcct0wOGkMHZ/a8u2RpsPjirHY7vxMoMOsSE7sAecR3Dnk0d2Sb9as/pcs2N1C/HQCy3dqLpWENJlLyq0DFJOjpFicZiVn6L34KWvznX+Yr9FD7LL/D4s5wc4KC4THZiRz9Z9oTxVNLuWvRFZQVSowLosweXYfMN3vIJmkcZCDBP5I5/cpodxmjdlOODWjq3Uscjtc0bTpp1NkORuUi9uWmjTxOsi3HfQL0l+xtyVQsr9zVliusrk1K223dxoWZXJqeqw0dYDq9cm5Tmh2dpoZXIq006OrM7gNT49wfEan554dniNT0+cDq/JSpnjNVmuPDu8JivlvnjZtGn13KiayZORRphlBEym+LQYp/KKasw0x/Hy5OVBxCKFqh8bvXrkUlH7Q+aL2ltS1gi8m9ygeLmSl3JvcGNjZAFYOQ3CpIDJdShgcs0gi67fs5uuFVDyuh+0sc1CzzMIjRpmhntlujVDHEnmZqjWSeF3HtXxcGyMfD4K+c0RxH/CL5FblxhsOZKCMfsjsk/rDVGAURggmDahkHzGwkdAk1Hlj9LjiMFo8efOi9t0wEFxw3JcirwM5pTIk6ocGowNkkWr0aI2CWiTBtRrUPgQDlWeNZPd/FDiggXTCnzP74XEasD9mCVKBUFsOy7qIl0R1zmPzIKTQLlcErgHVSCzC8j3SMe3KchhTDsRGlhAnlhk8QsbJKBf7jkBlcmM0ESBGERcnXYTU2gGNOy5KDQ0GAGsZsR1KU0ngMI4luvmyQ+7NNLtkoQIxczcKgTiC+2uOrAq17rUdduifNWc4nsguzkSFPgNPn+/qjG0p9yz23K1oMyHM4MHnbcVcS7FnFXFrMLsWISp/UZdv2G5pO54NoiSjgefxNAKIPn5MicoGiT0yT6VFrYTEdsJaCNiS27g3hdY0AMnRD0HYlnvOa4dkj3HAipr42PFh0x3IlaNRr3/VB3mMyDNpkjpc5WJjD/WZy3ITGLWETqT1mNsjMi5jnmzLK/i7C5VByr2zUlCi2cGHF3p7ZiaWXFQJPt2ZuAAaht3+7ERkN3ZdCkluYp9XdpPdbqc5wlznpOefxjpJ7mpHkiLmjV5nDqVkId/cXUd6Z66M2r48QHU3zVIXeHGVtpmUpceDDhDD/ygSmyniawjEjVQ8J4Z5igA672mxjlE7rKP8kJul9Vb1HtNprew4J/fJ/X7zgPt5a/ea86c1mTi+XWX1yrQ6M5Hm46rUaCLKcJjBZs4IaqKbODCCHJUlH5uRVE3rI6N7TpRq1c3G35nrGv13I7jusGY3FQqDK1AGCV3lzfJHadBvZCSQqNIKqVKhaxZPZfcdVyXBuCayCEC/GIMB056P3B2oeR5jCecJKCitFAif4UMjeBY3fXrY/Vr9sQ1u1KfKNuTk6XJq2Wr1Jis04mJcdqoT1XKpWtNa3z86nhCYzMK+cIVdLtFDwzudgg1q71ep04DAo2dyKFCEctmj3+aFJLYLg0TPh/zOqlxpugBN1o4TRL6UCMbj1b5fm+SBUoaVkCbPbeKrOWNkPA4+X3HdWVDjJljHmKKFit9kbdk111Jo/DwYbLyC5KXmOmErzl0HwBdvkwsUwouZ/ZsdtxKSgfptk/mwxAv+so4u36I4fhCt68fgcWmB6wTkRO5kE4XVQkys3lpBduYTrhhNUGTAuAKXhGylHjk1ZQuieuWA9p0DsAZDqFevkx2ti69fIS/jrcukZ2ZfBa18/IR+/yYHnRpA5azsMNcLxlk14/Iy0deks7kuD8h5AnXkqDOlGVwPBucHeZQI9H6hui4t5B8qap8mZIfX8zpVPcepXZ4Bxu5CRNP+yYj8VlvDx+SQvzR5cvYAXzCdcdPOQPsC7/JMIr7mSM7YCLgGL585HITOmFR9xkAMDOznDxzZIc1n8Xv8KMdkCFnXz7ioiSS57jfSuBjuAJh72IpyHuAXOFIQwu2MvDhrh/pNYjYJd84Y8RqWWFL3s3E8/e56AEFCICzmOYYtML/IK+T15lFEILY6/CL57OhHsQGRoF/SG0yRpqO54RwE9MuQCYTFwQYgzSAdd0Q36TCEtBFnzc1406K/Y78WxksVQyTYx+Aq71fvhx/aYphDJAwoLvP2c4uDaNCEbuz3IBa9iHrFm6fcp/Z/ev3Iq717mK0tXs4CnZPG9cWsZCVainJPiz4PcgSwrGOkeUbHV/GWw30qAzVZQ+FbAYibenpOLAzYkKwRneoJ5HN70VCw/4qtO9LpJGcXkm8zplFMtl+12dHyBWEq5JtDLQLwCHJPgUfjiiwwtCAOLgtT+Jxzi7Goxc8ZR3xnejx86UO0kSUusyJtGV+uODsFry0S2d2+uOTh4GLhyRtUC+1PaF6l5QhTxxKopXQ/89Imp0wIr1pMkZ65Sn473gFKNYbr+iZfG+8UrCCIH1OC5F2vMJl2iCIY/jw78OIrqLJ05BN0uIVF8DHyIRkTSC/RwPf+QollrRcTfK6FXiOt1slX9iAVb3ngLHB88luzwosL6I01GPeAGcWsHMhnMRUqxW1mak7z0bIXt93HqSSmiYbcC2gow2/0+3BCmSEwI6oZzuW54Hfik0jyjADbNnu2GbvN2kYcflpNrfujyD1/dJBuVypjI9PTKCdKQuJH7MDCghl+pZc2mBIyyFkyMerTte1IgjmIq4TRS4dZV/Okbt+GBEroCZZcHZHa/g0blwlywt3dV4sd2pkNoMv1v0B+9rBxARHAOR0XAjhvtUlwM7QWwTp2kOC5NqJNvatbmHfD+z0ui0U8DF59VVSmSiSy6R00GyW8H9FIsuYcbNpuZWuzfXr1+VGeU2S7uQlv+h7tgNoW657KI3WacKdyQJOwKmdTIJu0PDR9HJzoSbxKT5kJPgc8Ug1IY0nofB5m3YDym4/mdkSXwBoCGcV3Yg1gmg15HkSl3O+XPtOUYq35OzMfttSMt3DuNgTvQhjBYGiMFJoN15B4vVyiNeTiDdeKfTkGQwoeNwuWZEFNxE4eCyPH7XIAayQTeyoS/eoSzqW53R7LnN80jMuhMiuNXrOKzrry3ZVXithjJpuPwKsA2e3FZFCwwkaPdcK+O+w5TSj4vA7LvCjABe6IT5NbTqxlwrjFTLK2xTJQ5LsDvYsFjAXeo4bjTpolIeVyD3u4lt5w/KcXkjxWt6xvdE3rD0rbARON9oGzWjkeOE2IDyN87ANAmmLHghe2bLCW/RggTXUMMqC5K6Z0sz1QrCF3AJYXASQbknQDRj/TWyR0fTGHnV6sPA1Apac7lLAdVCLqLYcG2OBruBqCDpyz6YHwGxKpFCZKBVBIuxY3S4Tj7jnxUizNBKThB5ozwxpYEexZzA4yx0bpLBtEAcp5Qw0tsfn1K3aF7c3V7cXlm8ur2ySWcLL2JU8bp4siz8q4o9x8ceE+GNS/DEl/rgq/pgWf1yLASagY9jlGHg5hl6OwZcR/oOsW6MsRasuDsxQVRerVsyOAdPhJXpgrsKhBxb4P8oeDZlVVDpoYPG9Jk2q+VXGHxSLsHpGGlaTlsqV8ZHBvhL4Z1qUr8u52/uuciHIKnsma8lCgGzdFyS4XRCLrAbTKHRAeqPM8hd2IWPD1EHicAfUnJWvx3n+XPliGoC4MsvW8n1set95oFeKtuhBzGxepzhgvxs5HbwsRbTR8pwv99Ds2eBzr7osJStBLGwrbDhOiEWTtktVMjFtkO1rVTJ51SDzVQK1FW9UydWSQawquXbVIM0qKZcqaIZPbhsAg/lzlacKjZZy5WjAVYZ3Y26X4H7ZaIHdQTy6lp2WRouMJp+gJWCkMgJbdrI0OjGdA3w+A/tGDuhC/MUoKZeYqWFkATuYmhotTE2OlkvFnF6sTC/NAb1Yci917OXa9Gjh2tWkF/aZ1p8ndwbPuHslf7FkP+L2HHozD/ZEa9ED3b0ThtKnHnP2aimNXXOrTKAWMzbZQSfVEMwhe4oVpK74AeQS3Lk6pZ+F71xwZ5bUBi0XHKDPOu6e17VscLCEFomyAMnRcrXGHMb4s+YcN2PEsZBlGaTFWZeFkqwLf1y5go+vzKZQ5+pNCBZRuQDQRPJHbTma0GGvMvgz9BsvppI3QH+Kvw5opit9QiySPgE4m7L7LecBUA3/gm7SlSMyOpzcWfF8bxRFvpYFyYFoQLYugfYGO7tCRrYuESvi0s0IuZJ1emo5OekUcPLuW3hd8MrkFVKeAnVKBZlJp+dGTtc95F4eGLFgEGrummTEGkdGUy69Up66Mo5/TpXIFcL/HM+5aliHOU6FKgcKSS+En/c2b0wT9PlNPCYFo+lFzemY01j1Rg6TgUPl2rRBrl3LZSwypDAKdJwljII0Z+m3v1KzmGj/9J6n8HOTHkTMZzQoFE3m54zYMMYuRPx6b/crjmu61lh5aro8XbqmJycjYiLUDiYnl43uRc3pQl8iMlELCN5fykJIqpgljR6Gy9yeYbg2/pXIX5rrKNPhofB2jzOpgtfrpGwpTFyS1JO9TlGRwmfS8o7QsV4mZTLH5HK2a0k1EYe0RxEzY33aZxFGZfTAULKyXeojI0qHSEZC5OxyELd0soxyAE98ehYH7BP4aJanpbkeyeNxjDqgT4fL9gQYGtX71n1PLw37vQj33oKzS5gWr+/KXED1tLIoY81zr4NprZWWCVeAqUJLWa8zkz+r8KzuwLOysBPst8BOD7FaKaspm5z/QdihVU7p2AHylVkANiBMSqYodP3qq1LnWWLFeopaVSKaQe7UquQO6khjOuYwDbanFmp6xiFvu8xdLodvKIDv1Ia4+AGductj7qaSb1wgfsMeu8722uhoKmqAQyrwv0B5imtwwdmFMAJxI8uLqIGP+rNEPLlAx4nm5szik0K4PJU5puOKQia5iLPQy9FfgLH4FaJoMaQYDVOyQEPX/Xged+aIAwczB2VAwyHGfmeYscPU7ZFZQXaZDBk6sBnLD4XTMViXagMUARZTx/KFu8f13Z68ufbI9euzZNrLxmGyii0r26WnJmS8jhJpoetQ1aHhdfBg8UYivND0pi2e1KVokDptWPwhNAFj4kKc4+gVdM1hvz+Hn3B1LfgnYtpp0vC7hyZZoXvgvBOKj8OXckMeu4cL0t5McYK0hCJLDsyAgEMLoTvLVUIzHQ9dpXNccFioJes5aySDKQ97nXT84+nMZvzaBFtRGNCklcA5kqXmt+4Av7a0IZLy5k1nzOl19CvWIF3LPieEYctDfKeFQJWSLJadj3Z6g6dj4a6OwoEzv7G4vKyNiTMID29DJzpvFCUXEh526r6LLmRkgxUEgmJAVpPGt3SsaOV4u2HaNo59mYo3Pj2wwAMfPKY4V7BC+bqA0BiOCBYQynO8FKIVm174MWhRYyODFBpCoZyZEyGcQdluWVIrpQW1hsyVy3CfjT+9TsqVq4OLQPE5aPheZDleiDRnI5dFtpePEOn7zgPwCcLgA5hO8vKR6O8YhDZm0vc98vKRk1tHKtZ1sQ/jQLtYzFiWvNK4q4Ened/EHgYpMuc4KYDeDfwFX50VjgEZ9zxv3fJ2KZw1HQf+Yx1kDWNJr+DpIn6i/4byAL69fBkdQaBHDHAHRw/rQN0PwoclbohtTLKyulmrkuVoJGRPmHOkH0EjaKDc7hiLXub4jxyMGOTAAKMCGC08dsPcx91ihWGvQ8kBmEYcjxTKnmlWJie9vLtzDBQdwQyiow0ok1uHqRHE+FqkgG/EiyJZXSd1/hCb44CKczEwWPuOTQOyNgvoY4+zJdbp7FrcbJRYuD/xLR+e8EMfLVeTtb7jpAgzCpRZK+5IoOocAPMLdg9jSBB+BMvf8b2qBhSgtQYSoqeA83sB2bcOgcpYXg+cMmgYVVN3HD04SXX8km5NDrhoxmyPJbdh10t06gO3typ7ANSHn2LG2EPrIO0al3UfYgc/+GyBs0fKGY4tH3Aorvt7lEcngdMbfsoMx+CIuxtY3ZbTQPN/SBu9gJK19ZWbXCeNBZ7ATXl1g5uPd/TRETvskB8bIxnjLLaSJAzuezML2Umrso/tEX4fc1zQ7nEOsiuHC4lEIqQgPQZXNe+wmAT9ICScuEYAXJhDagSZuI6XdAEx+PnTBocgkGP+r2CyGQQKmgQDnEhFDiU29Z//jJ1qulI8WIpcOe2gGFVKU6R0jUyVyPQUmZgmpTKZmiSlcVKaIKVKFjffsVecEEqJNJtO5kSQtqLv2NWsglI9d0sHpSkj8+ha5tFUKfNoOvvhxHQWVjkLazLbajz7aCL7qJJ6xEggPXwg8j8enyLYQimddql6SSmcJpVb01ROYxm1WHXDwy41SC+0dlE0vv/gFIXUMFHcRSscBAO+eFhTVvAAeviUkIc3Z0I9TuJ38ajOtsVzW2aqjbVD20peYXyBacLYAZx+laRZBGcDFuaPsS7H6ZYxT2B/zGQDU/nVIDe/qwrm/oO88Ly+7K5rNdrWLsST+d6l6iXsQpQ+BClMbszzFGxd4i5frEXZLI+bpfidTZmzV/x+npeZJLwgATDNmocHL+Y3ubV2u1aMz+ZRuB6z7nggMYrPiAZpWh3HPeTPQzPus00PwVsthA75UbZ1Cb6IMytsXQqajWvl6ZL0pMVqnImfdkv6gcKDEx1Kj2iMM4v5fMA7t3pRyw/4WN9wIr/jkCXLCXtx91uXWn6Hdq1dTlNN/JptveFYbzhjgPToG+FYFFA61rEcj5P+cxBq0EkABhQvnX5wCCCPBI6M+0Ifu04k4d4L3PjxlcHdm/g1fHzM+3NZMB8Dcnd5M0ak3tsNFRTiroYYpROGPWAAck8waAbAHGMraazj2xgDJ1qwKDveBs7rVAOgQph+b0Ogi2jBDnMVcVP6Bb9ZyExuN3xVsQtYDsJ8F8bTYCrbTXykPpNp0exh8Hz+FLd6dd0sa0gfdn0v9INQzIHaEdxka80mbTCaYBpJQSpv1/GoSipgJ6yn67PlKbME218Gty2qXtkLh6yd7UWft+keNOvDkQI6dmd5sbayUbtUvSTFkG55W96i3z0ULrEYUDpO0rvN2/LWaNBxwpBf9sDfsn5IdjEWwTZIM6AYfQLanF1qgMrN8g5JlwYhiNB1UCqBfslCze+W5zeRyZLQb0b7kL4B1AVWGPoNB12ybb/RizMlYrhqSApwld66tME/2bpUxH5sarlbnuPhTVu8xKsn2MECCFpyuGeT4zXcHiZNEK9dqELMOsG0n0CGcMtjykQDkTWAKzpN+Jfi2PDYCFsGsR2AXe9F1AA9Ad/JBoxlDJKEUNcFPzlUVftNBT9sBNh3gawRJxSa9PdbfkcdixOC4ivgEVYwZJ+EPvaJKUR4mpKm77r+PtfiMf/6sApTB67P7ELeiKfa8yNQ4yMWMBHdZHr5q7AFCSTrlFONBQ1Z8pACwABCnCLHcgnsaegyPVQTUbhVIxurNzZfn1+vkeUNsra++tryUm0JOPsGWd4AUeX15c1bq/c2yevz6+vzK5tfIqs3yPzKl8jt5ZUlg9S+uLZe29ggq+tb3vLdtTvLtSWDLK8s3rm3tLxykyzc2wSdGbmzfHd5s7ZENlcJ9MlhLdc2ANrd2vrirfmVzfmF5TvLm18ytrwby5srAPXG6jqZJ2vz65vLi/fuzK+TtXvra6sbNTK/skRWVleWV26sL6/crN2trWyaZHmFrKyS2mu1lU2ycWv+zh3oa8ubv7d5a3UdUCSLq2tfWl++eWuT3Fq9s1Rb3yALNXJneX7hTo31tfIlsnhnfvmuQZbm70JxcfhqdfNWbX3Lg3YMQfL6rRo8gx7nV8j84uby6gqMZHF1ZXN9fnHTIJur65vxt68vb9QMMr++vAE0ubG+etfY8oCmqzegzfIKfLhSY2CA3kSZmNV1/H1voxZDJEu1+TvLKzc34GMcpWht9uU2CVdPbnhHZJ5aNpR2X4JSBLwo+ZJctSt+li54XvOSL2oIjv+41W33KYp+225Cf5hYyiB3aQhC3R3Y9OsUk93kF09f7VIvrqNuuTkl1V+DHpGBpGusq/JdkiYZqBCWK9M3Gx0D/qxMTt1sdOTQdLgkW9SywzGLhjcbnVSe5SNOgFXQU2o/o/H7zKeLTrdFgw0oi2oQTSo18VDJYyYeKknEDCJ/JTeW26Tw8yxQ52ew0qb8Sn/bph1ePJ61zIEyMTGdINAHxsTEtIAwYB1r5iNJq31E5mvzS9v3NmATG2QFBxgntzPU8i6DVwfTgsxjP4u+F9EDiIiMqGeHadg6BUm6lmjY61K1NOaA6sSBtX/7ImpHtj89nU6SRarPlZcTNlPvJ692WUgtt+DsGZjw1iCWpXpfqWVto14Xks5nXWQtF1LNpmgiUuTN1zZGby7ezeTIc/aq6VKXe+kCfZYtAvggKivdHrDV1EaSDJtRuk5O1zH5NbBgubui3A3T9CmwgR5FXaWZSEdGv0u9zy4Zuzoy2vRpyNjVklEiTtoNLe6hT7I0JUZB56acngZdCWDcPHLLpD6jvMPkL9P2AKVdMRXWLFUP16inFPRV2iR4pLmvpmwzzFDyAS8QyVXaR9k1BRFnyHnkUyYTiB0n+IHvypVp+BaVO6ABwi+T3PNwPzj6vOt4bSaNgXaoaTXocZJy6HUIAGEuxTvJUbhj8AzDPC+EuMKxE0uYosIubUB1CJYblt9MduD03GGFxSh4EvhNgYMkj6DcFh5jD9SyodEOExjNWGLaSbCUjd/4YGdnh2UXIuJoxh9Ekrf4A1kI4o90ohB/lX6SOcPhLjoToyHVuucuO1J3BYFTm3aqLKo123GhKLpu203WSvcSiMrexgMUL9n5gyRJ1VQQ4gVrrxMh1NSkkGYjNQekUDoolUrlIgIe7nh27E/pcGaoKiczmOjTY1JHXJ46xdDarObMpzS+8lSO1IHjqJxiHJ7vNeinOZJKv5GcZkYia/d5mxHhzIfOE4mOnkv4eQcH39vJVSAlLmq4f2Vy6rPI/dkleYc5OoVc1RVWz3YYMGCf4cOADXD4w4CrIMQ9c/jjgV0v0ZF2F/W1YXrjpqeQHx6Vi3N4VPocHmxM6ojHKxfm8BivvDg8LsbhcXwKJZWi/ZMVVRklZx91lHyuSOpGSED+mTpbkrGdx+FyurMk6fvinC4JzkMeL9LiGXSaPLenQLPZbOadAsn4LgbPP5t69dPm72d0mftUeXnp9PeA7fRFIHEFzjDvwtYltvYIOKyn82MOcVo0El6xIswy8nHBYqUMUru7BqZIrAIIJtcbq9t3ais3N29to7EVHq3d20w/y9ri7i6vLN+9d3d7beM2b6w1l8gxQPnnU4zluihgzohBA07L5U7XBXOdZ9NA+0qyDFH1fSaBdNyHBED+Pki9zwBgaOR8HcovM59ietX5XtTisy9/yVJqiyTWY6S+dQkyj2/jbgWPEJHGvNkRWcxF4p478wu1O9sL8xu17ZXVlcVaNrqMu3thXoCrBimXJw1Shiwu1+CPcgn+U+Z/XbvG3m15D4oxKvSgCzjI/dW+uKbpCKGWKwixIgFwvKa/jdEDQwwF1+Wt+Y1buSMpl2LESxWOPY6lNKEMcUIdBhqW1L5u176kHcZVTqFypSwB6IbtbcceeiCwPZaXBgylXInRvSpGgf8pDTWmkDYCGqWHtVFbXK9t6kaWzD1MdHlCjLM8JQEFkbD/ADfuLW/WcHC1+aXa+jYKkXljvFoxyHTJIFcnDTJ1zYCoRvX/YkSSpDqMPyRje2Eio+23nEYLA6KEJEttLqT67Fh/RciUwv1rf3/f3B83/WB3bHN97HVaZ17r82vLY+QheZ3W5aiJQzK/tiwJwRg6wiOD8ALNJSWt6HrMXXQoC1O0Qh06b4SB6fgyj7f9xtj/NybBIQ9J8vpzageqyMvpETJ2EyINWBRTQjhA3opEoLBMN+5Ixez850k6mN+ANn3wnUp5O8kBKkk59hBytGIIWijOTby5eP5+lYu1o2Tp1u3a3QLzJzDIrdtLN0Y3bs1D/dh0kwnIbSYaTJYrSYPFlrXYsiqlNd89LI+XJuOJXvbAwMdczwBl+DqOKwlFrCVzrJIuPEBVJDorC46g2vQwdqzChcDjPS22jHaAuYCoI9lHlpvk0O+RfcuL4ux2LUp6XkKOPMqxmxB6jPkBR4Oh4PoeFjhuWV6qY7aXui6FQm7QmWYtp/YAG26c3TiZ0ZhGyR1slKccDUniLYwUpAeQD8ePWqwwF56lrJREfCrzIhIwVxwpJn8pp/Kxvk366D/m2KwJrIFPuHQ0bPmRjNr82nKmV7DpZ7oBC/WxUqUDgqyQ+bDplq5LqZux4CGQtUFUC+36kEM7vqHH2UxZLDPSqQ+N1JxB9yA/ICxEZecny6d+qN2v5hkscqfQuGpu2RfPIpcltCVTOTmTeDJq9zDFyc5Ae9nvTHbdkk+JfEoSljoe0vyinhhdRdntwlS7GeDMxSCjD9boAa/S+HRzle7rmdtPF9M3p0EuWkxGgf/JRcWtTkjmSYh1txMVFt+pUOqMe0xjb4wmouJjAm6ZcQmK+jy/gevFjrMncCaTuY0dZwF9ftAnouVYVo3DBvN0nmdt2rmIbmcY6XLRsIalfwHRxi2w/FxiPjZGbtfuamsgss1hQtVkFnfGsvlo486Etiez+wpbl1hh5oblsZoxIGTZ2tpxsicThMslCKQQXrrRF2G7+ZQIg/P1KRGGPiUEVITB3tAPY1jWT4cyU+qeDmfWq4xDxqOML9zsXVd3Iy7mfY55eFANF3vddUzHNkilaJCJU3xmN+PPpob/DEYWfzetcZsDsJ4TFRQw6dy60kl4k0ZMgr1duytk+VjqTYQhM3Xw7FLwBuwUdB4TMV2G6XXpxml7tZv9eo2Xa79e0WZ2um6B8H36lVacpmNxbQK5LXNzQlHD4jeCM8oWSSzHMXkoHqbCInTixlBiEN5vEDsN9mYCTNSgnx+qtTqAjGb9GFiLWJe2T0NZ9iYQlQrWzgYrZpEHNQlYOTbyqJKaa+ZPqrmb6uQr4H6c5bAh3x7ogptWJSdcpC9/22NY02WPFbHajVoCoZnT+fDarZQLLzAwCoTSAORVoasEspUyt5GiQdbCNv5dLhoEhoI/KkXQU8BP8Xq8aKY777BEWgVBtW7YTpVtnyNlUiVqLRt0I+5PZzJHKvidxp1aHezhBoQc9Vy6UQBsDGK3zLBlBdTeQIUsPqBewyAqOc64rePL/dPv7PjDh8lLNUTrGW3+eAzD7v8hP/gkWIBEPyOXbGdhDmml1FD8gSnFLwCXkHeEhl/Y9GLxixy6n4FrrHOuobKMgayCm0CwgDwLgMTw7LOzh53kbNshD8lOXlglvoxjJ/FXapHvnJU1SOqRYQ58DjMi81C5C9TtwCUtKZF6nQoI1M58aFk2mY9DdeTtD6HqVmQloJpMNwfFsLpQJjrNIRJGxdU6DBOIfkdObnVDKJNFbQx4EWBPJWXkTUfSIp6TU3IfDEpjM2OQboTxVGSWOQiIOnqaLJbRgbqN+0g42b2Q5k5RlYNqRAcmQ4ghko6tol6jio3gQM1GUWk2yhLNbBTUWZ5VQN5JDgBc/Gnejw/jMONntT+GPBAZ2EZE5r1kJ2j3CQ8w+6T2Sdydbuue09kbT8IpNwSGF4oN0XjKDZF3quedD7C2EQHecbaKTTdw9qDg3R4NnObhWtjGwznEY6SKp6U4PqpgLBfnzJoqTUjpEXf9CE7MWZJ7KEplsNSPUPuRf5ZevkySd6ZjywVTIfu9DBZEG44JABHwVYQ11QmW0Q3BCSPYDGsbt4mD5BhRgB/rO4LMj0wimJ1FypkoZjx8SNSnIFQUB2ISdy6snzarugRCJtTTpnZ/pF7KxQqeapFaC9uD8boLKUC8XZH91E6olI+PEhnJ0kZKwZGS+NJPelFizsbIorB6oeEcU6BA8Vtm3HTAAkUbPXQ4RnNonEZThiEymmMLTHLlOvXACg4Ted4CgzOo+ALkbfQAOJEDxjbmbMz8HgBtUwatdIMbWLfB0pKZFLbLd4O0GZQ6G+o5NsfYifqwqjjKFZStk9MhVvVOidN203StOnWpXWN5+grc2S/jimQwIFnY4KSVjIX9Ssm5CDMHZfhAD/QM+MY+YAbRw5VWo0iuMMv9HNOxwvdhDh8UjbTGNqZl9pXAuqidgT4TPoBGMK1tNbKZk6kN6v2ENnjq32EEWm53CrJbF05gFoRwfWT7cZlNZg5Er+kXYj8+Q0NMQ/pSOIYM6lIzxTxn5Lxn1w66lmcXVJbhtDuGBu9BnSfB6lyRzSsvg3M3VADN+HOTV8ZyotjJETceJ/DSGFXTwzzWX57jdTks6W/XvtSP9Dg27mE+TBD9sPTmGA7XDTihroAP6rCDSvxQB44t9kTv0+0Zx6igPbhT/QUlszBSt5K+qyTVuE0Pq5gaQH0c41lNc6D4TfoyFNIvV0kp/xqUPa03tMe1rJzMCrasSkWO9mII5YVcZgaX6hAZJZAEuW7eicXLwEoWKXLDePqXJ0ig50NVwOQSdH1Y+edTpmU/h/r+5BxMSZ0jfQpmio799Io56k6UQdK3C3W4Ukv1opGJbjil/XgTKvT4UPfXa/q5dmMJ2ewFKt2h2hjmUkb5VU1YRQbEILx3QMzHOLuWtUehgge4cUbk5aMs8GN28VaqeqSGNxjr65qYkVNjLVGbd6ESfDBW6Wvm+SPl2H1xOs5PMDNcDA9NhxClYnh40E5+4ruDvlGgMRwNLxgigEYNBEyjikCE45yuA11+M+ASud5m0ts+rGlsDN1sqWePRv4o9WxZMQasEvZu0FE0UoN9kxrRwXObb3ubaZyONNKF5LVi5kWlxf5Dh8V8SYQ3ip/oBJDYLvLlfEmk4Xe6vYjBKLQ1B2NIv8yKM82y1V1oI0DSTvqWdrVGYDuAdSQhGkMscpVdqkqb1wgwumGDfjmF0NhYcqsI6ZehRGChDBUAC9MQogyPtTgVoWJM5vhqMxi8kJx5d/6L2xvzN2rbyyubtZu19T4nUd72Lmxd4q9YolsSsJe5BxND4cosKc88NWfKsASZLykpPIeMH9Tk6FRymvULF4zDnjQxTwMCnjDISBPSPByvSrGh4cOd1Q9feMaeL0NkfoaqgyG+ySgn1Acqa0Dz0zZLLbidzi3Iuc1a4HeckJoBBWoV8kJ5V2TvfqnqJu8J9fyfSE/s4sJGXUhtYrUIp3RXsfZTeyKT5zIFKXNLyUA4tWQ2pFQmEBEmsHznzuAw55aUq5JExYJmGRkJs8koDbMjLzIy5+iLrKjRIgXar6JfwlsLtJhXu0LhaP3ufINEtDSs3Lv4mWQ93YU9R/DLl/gGcFqv8dwyKuo1gAd5jdMev0miY21sP8bNGKS2uL22jUFA+Bdmb8a/Jitlg9QaLBQqANnB2QNFRxJHw8DKiZ9TTybLFfFkyKzHmsCrVHgNthiYR4TrOpHFq8E/DJzG56gbOB3eOjPqQkKltt1MO/2DU76pwTy9RMEfCWLPoacMoOc4/1W5lMl8MsSY+w+IhZ8/j4mvBnKKTxHpqckzId0V/mcXEHXmv3D7+UuSpjlDNXnzz5N7xeDOxL2Qs/fnXgrmWu5VvoDcq9yXe+WM+TnnXhPTF5B7Xbt6YbnXWVF/HriXdq3kci+lwMd5cq8Y3Jm4F0qj/bmXgrmWe1UuIPeq9OVeOWN+zrnX1MQF5F7l8fELy77OjPvzwL+0q+UMt+C4ZJDmFpy91H5xe/He+mu1bZEY6IuLvWCP53rI3ImHS6Kan2koydYCwUa6dKqw6TXZVDfzk6byzExxzlSeL/WMyaOYQzB5qMup+tTZuAeWZsgmgNFm/XhmqWA+8fQi+gQqz1AHkpySkIRv7BX5lMng8coYAuyzJQrp7QMnbvYAf6V/PxyfC5MovNJXUZIe3lPkDH9+tSenHsqne6if3zieh2P+HEfznKtdTnfwszp/+ce+pKeO+RYm+zu/Qz+TO/C/+ZE/sACHVEFSOfKV2o7P7sBXusk/7pWXZy/AoStb+Qwv3dJhX84c9ioWpznqcY0PddCrfXBMLs4x31ejqA5OpcHUxEU65HOv6TCUyakLc8hPTp3XOJ6HQ/4cR/M8HPKTT1XupNOL6AE72/esgGxvIz9dYwO74VDXvokuPDhmiJVkLhvaZkWImhRxhOA136DOHviUhZEFpZLbjgdl7mO2iw57jifSjVlbl6CDl5pFyRFj87BLhf8J745YjQYNQz8g+1ZIhHu6qEZvQbqnCNOWzSTd8BxniAjvLg54vETmiMAV/chZq4cPyUtNUiUv4U8Ih4pHVMzDcJHlPAsgm5kIHO5QcEXkUfAe8Vm9+f2WH1J+eNmOjaGUNm24WKtecqjh7jISmTqIMGCWot0caZqQ9zZBk1RJEx/jUiFVNjJzl0ZJm5ktD7xHcyZ/Y7jJ3xg8+YjCwDXQgWxz/We/Q6OWb7No1ijeIep0P4NVFX7qqwqGStPLCrKQnHVRFQYtID5r6XU0S9T1FErrSXxS5H/Iy+su8Jpt12+0qZ32W8F3A4U0BQT2y1hx4rYX+i7IalqHPPhMhedS2KyYb/uO32hnzCoePYjgBZcJeTeFAu+nSGavZ/3bYnBklvCGMzknjjDe0D3H74X8Gz1z5SNVKABnUFN1vtNvTv3HYnQaMMw9T0Ys6wOeJRw7dZReOOVep1b7rsUyFQ1xKnk6f6vz9puKAWdTEUthGboKL+rnuS5XRr4/g5FvLFSqqmhc0DIX5ItTsEFNuf5UtRj4ROVVZGCv//vWZRglO3l6kx3RIF1zYec8yh6wkgd5hQy0Ewz/GX0j1Nbb4O8+9zxVQBiuBsKzqIKQUwfhRSWEF5UQUoTOt5Sa51jrXW8+PE0JxgtXqyDWKmbPoqNMMWk2C2uj6Pd8Lubq8y/+2aadM9X+zHVgPqcC08OtwAtcYPr05my1T1W/rXX5z1+R6MsqVuT49MRnbUUqIvcnuyKVrlMrMn7yLFak0nH+ilRePu2KVPpMrUidG3f+ikT/xHOx7z2fK1K56Z3TihxoA9R0nWcefBYrUun4k7EBqn2mVqTONTe7IqWDWlqDSzf0a9BufkJr0G6ebQ1CARFTOp4TJHGgPAkcqj8hb2touRGWybO8Q14hzxQtITZTujz3Isi+yNqwJdrrAr6VyUkSOR0aamvqvZACzsxzNYf/EGe+dMx/1tYzHO6fxfX830SG0IgOQ0gMkpDwWVvPIBpcqPX8QgLRrGdZ8MiRN4awgWgKor8w0r8w0r8w0r8w0j9LI70uveQ2egkpuexYyug4538qjdRQ6fC0uezkhHiavHwqCOY0IH0ivJmyeTF0w0qSqWhRGeSMwJxATdO0gt0eiB1K3tA+hJQcF1j2Eq23AqYrYtmKBlRE6G/zz8fDGOBq0O9L5jFA5uZY8jR4WChqHAlEIlZmChTJWJ+2X5O5csyonhzdaKZv6qFuOlE2VH+ArJpIalZFQs6cFzcqppY3TkvmIaSUOnvGoXgrafMNwf+ajme57mGOw0mhX2UpJf9eMqysT0c3Ul058qfibI4doWwqfSHRvJBoXkg0LySaZyzRZFKP54ozcU2v516cyYzp9LKMlOi3b0q4bEr0C5kKLm8Z5Apj/fLHpcq5nYOUloPdIBEt97NnKZ8N6FQvnDUGCGeNPOEMKfwpC2cxY/hUhbNGSjjLmYezSWa9yHHDlMdtJvXpECGb65g5NVXeFfW0t2t3uW+lVCQqOSdk90Lm8IYfxEehhzDB0Q/5DRAFS9m1qBMQeuCEqPat05a15/gBg/B5B3S/nuWq2rpYXsjUaYUKrbKMsHUJOt26BAWzIIrw8mX4x0RM4ARrWm6oLpxk0egSx2L5VNDSYjkxqBjgg+tf1puzfshUz7drd5MNOzCqp2s12tYueAn73qXqJURr65JndejWpWpKs2qwl3s0CFFwgPdls1wyy/E7m4aNwOlG8fv54ZyN/QArfvVcihO/ZwXgRU6+YO1ZGwiQBD0PNdBxV216uO8Hdgj93Gej3boE2PIW8DNoNq6Vp0vSkxZLkCx+2i3pR0gbvcCJDqVHyREMKawJecA7h+n0Az7EN5zI7zhkyXLCXjuhU8vv0K61ywkpHFl3najVqwNnGrOtNxzrDSd2Z40CSsc6luMx52QQzjsJuIB2/dCJ/OAQAB4JDEG0Yz3sguQUY94L3PjxlcGdm/g1fHzM+3OdBvVCDvvu8maMSL23GyooxF0NMUYnDHswiXJPMGQGwBxjy2es49soxYgWuDREG2BAqQZAhTD93jajpAXbyCripvQLfjM2ltsNX1OsSl8OwnzbxdNgKjtMfKQ+k2nR7HlQQTR/ilu9um6WNaQPu74X+kEo5kDtKHRsWms2aYPRBNmSIJW363hUJRXwD9bT9dnylFkySyo4m3bhbPEaTupDle0DgN8vm+Xx9Pfbu9QDV2FqLxyyZrYXfd6me9CMsTA4c5BnWd0utQKwt40GtOtah6O2v++5vmWnTiNI5n9j+U5te+FLm7UNcRSNmOYYq+Ezxj9vOi7MxcjMlrflMSktZvgBRTpSrFVQEL8Mltqf83EsDilemT7WgmT1BOIPzBa1wOsZ77Qj6EDuRaPM0jZSLJLrvFYAXLvib+q+fViMK/n0XBe5uhDAAB4LGEpaA/h1fAOyW6PV89pQsuH+A/wSpKrQ+QpIbSV8IElVwHYLMzPSycT6ORIXYtv3IMxFiFysfxP+kWQVoAQ0LJJ6QK0kBAh7vcLvY1KSceVDbHQ9pqzaUQPm2y0UZxR6JKIRG6vZ7YWtArvZycL3cSJuJZjHwUgA9TghbZ0XukjlDA/jSmQuVv9thqhzYJRE8vFCs4AJ2FsZSjASVjUX7g34zOBfF2cEmCuzrLVMGoYSHy1CmMGtEAslqZUqNsF8vD3WcXkX9h3PgKF5FBsaZNfq0GXbIKGz61muQRqs8Ke8mvmjAmpLXhr7/fvl0WsPtrbso5JRvnb88pgZ0TAqMEDF7BodG0On8jhqx282nYZjuYTtOOL6frvXBX82FkEAcWwh3aPeqG0dkpYTwjlH9h3P9vfNZGZ6gSvmZf1OYUQwPd8dhYAI3wwtb7fnhy0LGaDVdcbw+RjuioYfiAKvvcCFW0LQaCXgNvA3M7gXjkDL4ve8qCoRzuTPGAEduxoTMnIabagrN1IeMUA0s6pkIwocb7cgfx1QqyiumGw8fpfFRsySo2QyAmqDHGy5YZWM+B0nGoESXbYTUCjDPYJlr/FRkwYBDdZ812kcVsmI54+KZyO8vgvrpUMjC+tAJ3tX5mns2b7jmU0aNVoFIE4roE1DoFc0yNTk5PgUwxyXRwwSVke8VvJ5VdeFEohf2FhdMbtWEFKsk7BJD6Il2vCRW5k2/lUQkItJb/j5nAmvUUFVAqE6/XCkNALIcE0XvjUBzpwZ4Mxvw9rBhiHOzEg/ZK1DaZklsCRQKnbWoekHzq7jsR6SdQkLBJcgHjHK8kR0+cdQDBdkbulR1wpDkG+zaMbBlP0mkUNJz6N6IhZnMmerTfdGpfMVOEzqUIU7tRXQ19gtIJRP1Y4VtGk01utC6biQn6jxh3dqSzdr69sbX1pZ3F6b37wF2Gwu3koeaA5o6H+0a0WtDDTU/wQdat+h9i4NantgTjOYMmWbdQUVHeDdEmeMBtlzQqfu0gXLhdFJuLOOWPNRNsuZHvP4qwSlr2TCxAuhlGO+KYdeY54xlQ2Koa+cxUCY8E64G0a+79b9A2lKwlHgvNWXj3jL452Z/CMB/ZJc947fsNwE7Y1Dr7HGJNBCx/KsXdR+0wiuw6FBuu1dfhLI5UtH3FwgI/FeEEBQyoESmmRkpIjX3m571wzR67AolzYShYcRTSQAR8h0nTAqFM2m49mFrtuDvTV7nbC/RBlZANqxPKdJwyguwYz8KYH48GF6xRbilya/yhoqJP60SF4lpSJnmQIt/m0BiITdxUMOxZClofY/sOHXTatD+Qq4TflRzWdWmQRZJgG+WfME36T4VyG1lAoCiHzctFhx55Rck7AOFqJphr165FLTdnbhjB/ZuDUP8UgjBkOCQ+RcCEGYsP4LAJ21gZmCf83I58dgeapodi17A0IFCxUDuHWxaL7hO15hZCQmU6JlYTXRDhoty9uljCrABQw+D6ISjygNg3QtxMcz066yA1WOuGdHF4NgWnuW44KCOCFVtjT7k1/868lbb5/88B/+6813Hv/8x4+//Q3yn9/4U/LRb/7k5NvvPPrZ3/3Xm+8+/uBPTn7+/ZPf/tnJt9598s8/OXnvX+Oq7YzqVjy98QE8aOaV77vWIXCQ+GMxACrIE4+bkYjrlmPQMSUkgxCHOSdEGjy3kk80lGDjPfnBX538LR/mR++/+/inPxlJ2Wo4ZHx4nFr/qfldonsqP2FE4OODysCNdq+rbAMxZiggrlkjqQMlWS4JZxBAObrcMmGFQKOCrKdPyNoBdS+knxMiGhzVIS4svnmyU3GUfIWtyXE8DUVTvGLdHZF4KVZJZnUapAHV425D2UDxUjwRwiTcR+oOKg5g4tuev49HmcilgEpdg/iuvQK4SBwBRzp7mhHLdiF+NKTRKqSWMRo66SGuMY4mXorYn1ARjB7O5OI9E+NNpIKtM0nlQkDkyz3a4+dnAkXZRVxIjXcRWwcmv2oUtDuv4fo9GRcOY05MoNmxugXYJ7PXyf3A3zfFfQAFXSZnOs1DaFJ8UEzBxgXDTjwGrOm4EWgMGLzUNZxxeVsI0Srs+BbNFzWjBjOfx1gVkf4CzuXLbHT9GokLtIo45AAR08GW9uXLaaTYcpGmn4/WZAoPOJQTMJcvSz+gezHfGV2EuEcM3HRVQV6+cqs5PZA5PoRqsrIM0usCB4Ni9Mx2KO1dRV/BLgY+KyUMDTVs89Hb33v8wf/+6P0//OjDH5384K8efevvH/3Fjx595+3fffjOk1/866Mf/POj7/6SsdZHP3z35A9/PJJ0IakUACgqFHBQRTHBoTJ32mWnYiy2yay6UZQpKMr7LX6qWjKFXb7vVirG+wSMilwFdSwLDyrzBR4Ec4iC5gLC5LZbmUHyzhqWdw+niTNReNx0XBeUX4dSq95uK7rX7cdEDTEky2byfJUUhlKWzF4/D5XLcXHgIcluOOdyQGbvYMoJKQSO3VjWlG2CMesSVy8yy29YaRkLIaDPCHtfLDKguGLZI0N/g+NvTYq/ihnhAoDsxkCKuWuqGVD6FebkDyd6ev3MJQsIFmf21OUcL141cOO4HosPwMDSC7HggCJsLnsaOnZR4S8MtLLKF3zfpZZX4BPKm5imyZ/ABj3ipzQs1FuprZZmlGJWBu9Q3nJuTrk5pw+UI8LvRFUiz89r4vrEZquaTKmYH1ij7K5dTV++RZOkFDE5FiMX5TDTDF4V7DOa6m7PdQ0gG+PgqK2GT2b0x0hCW/hwzuS62DmuXXCdBoypJJvfq7lnDwcGH8cI6I4SUlVHofDnl3gVYifcsJoUwpB20YYA50yMUlFoiaRn7Kqavb78808e/fCnsegenz4jarcqITRJbs9tPUkryjRNHIQRc9FqSl8Tcwo2r5nFlSwdyUUi1o513cMZ2Rp3rNN2OXBa1nuon0U119gYQRbeoDaxIlLvOa6NoU8zJPR7QYPykKYwznHEEpQSGRTY4m3atHpuZG4FKZ3PUu212p3Vtbu1lU2o18r0ldvbGzc3tjdXV+8srH5xW2qyvc1UijH7GIFp6tN8JtNhbWl5c3l1Ja8z/lrT0Vxuy6oyijkyYtO9EVIlI82e645kUbi7vLi+unhnuc+YpSbDjFlpnu3wzuri/J3t+bW12vz6/MpiDU+8vK61jYdBIufDLDr31pbmN2vbd5fX11fX89BQGg0xHen2VTKiIf3N5c1b9xZE43vrd4ikoA6sfZNZjEEDza2SaDu5xzXSoID0vd2OdeB0eh0nHL82Fu6Go747ylWT6LCg6Xdp9fWVO6vzSzk92645vhuaB4dfycf57vz67dom/zI7jitkZIzpA8N+/StQdFj1h7O6saGCiIcABAjFKJAqCUlAD64Bdmt+5ebv3Vq9lwOx0WqPcqVvOArny1dafs/0w3C04SW/Ldc57HmNkBn5c7qVuRz3Nkj7amG5Ziuiazj2tYCG1IuY81Wi0WaEGYWlAUGlXI2tDGptfvH2/M3a9o3V9bvzsL9HJKRGOYC9svRdIuJanu85DcvlJtvEAMn0ik7IVJTcVVcw95H7I+QKtyXDFTwGI1SKxkgRpvVBoplmjsDgGc62HncQhi3GfJITe9DIEUDncmSbHoa8ezMEf68i9tgGaTB13Wpjn1X4ODWu++0HxRRqxyOy0JqCFNuvj/NUx3xKl5iKVmiu4Yy0QWOEelx0450lu65ft9xNdIfE56fTKydDEb0g/ltbHg7Ut2mePlirZk5QG6hmNkgdFcmn0yKnl5hY5Xc59oVOYg+T7N0dYee2Rr/yAP5TGr1mjj44KhlT47G5uwNGBsnK2DHRaCdbFREMe25GgdOJDehbW/aVrS1T+qcwVx2FnuZHf491dqU4l/QkjBA6ncJ7f/rRB78++fa7j//+l//15leXl8ijt7/7+FtvP/rhT5l4919v/sFIovLsmFbX4aI64lrOhfnxD9988pOvfvT+uydvfXjy8397/P2vP/rR+yf/8TVIq5cAzWccMnH7Ld89GjjNQ2GD6rZ3dXPSbe/OmU0/6FhMPZ3iM8k0gMElsQNLEyFeCLXTdVIukVdIuVSZ4P/kU/edtx796MOTD9/76P13H/3sbx7/+OeP3v7uk1+/9eQ/vglA7i5kyRGvMNmYpNCDjYtnylV2sPqJwJtp4/jil8xKZuTf8fdpsIiOwv3H8OOP//Gdk7/91ZN//rvfffjOo+9+E56/94snX/vto3f/18lfvpcMQ1yx27v6jQRWNMel0qTxuQLtM3PQS3yKhDMnYyw3OIzCyNYlEJthihoROAEzLhKPFx1xZPfqvKF99MHfPP7RV0/+8EdPfvtbMbq32bhO3vuLj3/8Lx//5V+TxY018vH//PbJ27/+3Yff+t2H34euqNmhYWjtUuHyw3Y/wxZshQm7w2dmwvVgLpLX8owpPIF9ZjUiFv6Ca1IQcaTYf0Afvf/Hj95/6+Td78AWfOffPn7r3cz8xJROXWWyB7V81i+urte2X6utb8BFIDndOZNJW7qdcLnhextd2pBN8j1nzIFDI90a1/8686Za8SMaauz4HDvuczXq+Yl/QOZ6dGP+3p3N7bU7924ur2yvrS+vri9vfonMkvHK1anprPCxUruzvTi/Wbu5ur5c2yCzKQ3Q/RFQvY0YZMTqRX4H2RT8QiEL/mD6GvjL8Zo+Noy1eSMPgPb8DgwKm2XQeeWeEnHbECNPBM+FLwqlh8KF6pXi1pbZ9zdCUoaJNF4LHMiZexjHNc1eJ7HCQCgLuCB1+TJvc537y7Bfr86iK8/kjGRs5Q6tAnosirGtofQcC2LZVfzHf3rym/c++vB7J2+9/fg3f3/yH299/OMPHn3vF6T0n2/+GXZJ4DT5zj8/+s4v2ZqG7ccGB8EIoFvgjoYd6wCVq1lJTbB2MRx+wibsPRmpePYq2FcOMLBu7P7WVrC15W1t9UqlUmkU/y03H/AjNxa6FI4n+w24tBkZJHB2W6pt3kI9aDMyw67rRIURc4QJiQvO7rIXMTmGfZbTIvEgBF7qoFMhccirZHyGOFeuFNmxcd95wExo950HsbCKT6/jMzJHyqRKRssyuyj1l4p0R3h8DB2JpbHImQrh4QsGC4NYBPpETt1x2aLkCq5ZcnSs0KfDbIQIdUaVuATTZGySS+LwQpX/O/mHHOOXOrknjfzly6RjCv44UB767i/5IYor+eRvfvnoe39MUl9XSZmc/NuvP/7qv5z8/G3e/MM3T977kyd///Un73wtLYbp+o7v96dDD6SSP//Fo3e++uhnfyt3/Pg3Pzn5+feZLKh2/1KKombDiijk4KZMoSg/MEO/QwsN2IQvpRksBB+5PZuGhUaxyAx5EO0UqRBN9OUF7BW4bFPmCyxvf+Pxrz5gc/no7e9+/M13T/723TQV3/B7EJ/DzAVZGmYHqnzAx6o8k8TDyjR5+FCoEu+bpplq+oCRBpatxKLwZ+YWoB4T29XknHAYx4HPkIaiw4SUKs4yNXWY63bH42+9c/KrNz/6zR999MGvn/z8rz/+3lsxT/7o/XcZaR9//+usAbtLPPrOLx9/8PU0vWXP/mHILbfn1JYfJcSemtC8RfIyYwsnrmNnScvPYkZGfifjPmHxHS0hpoKRTEsNXjpSnnzr3ce//bnMDlJEZK8IXMSQhL/78J2P3v/zj95/98nXfvvRv//lk3/57pNv/uOT3/yffqSdE4RBoioChLgSdhxv0Y/PIxgjeNdpHNzSTeGmbE6aU5UR5tM2aIx/+L+efO23T37y1Ue/+gOS6vTJN//p5Jd/8tH7vyEMYjIkIfmAaE9mNbwMZqecuAqyhnAww/lfYHdmg0xMD7ryJrJF+T/f/LOJaXLys794/P2vn7z7nSc/hhvOyc/+QiW06IuvtjhCTV3NRRkXqZVBylOlfJwe//zNjz74IxWn8lRpIFIvZcTmQkfEJODPPkce8xr4xlsnP/+3j3/8AUwG9FoplUS3H//lXz3+3795/JtfPPruNx/98Ke/+/Cdk/d+cfL2N578+J0+pAHpXkeT5DpQYI36zNAP/v3Rj74ZU+PkrZ+evPUr/vDb7z56+7sn33770T995/H3v04qE//vLyoTBCj0rf/75F9/cfLvKdYjo9YVom8KvbTsmrTUw0mt5hS0o0zGBO0XMitKN0jY28Q0sqohdrKOnKluk/V1YB6aXyFMN/H4+19//A//dPLz7zMtTfrYT2+0IdlEiXOJ3DmWJA2yVybDMIpSGiuNADkUhvJFFqKmNGjuyLosrr96+SgN6hiUZmwnMbrBJkEnTsD55SO5o+P/evMPdrivgXwVz/Pc8EBp5TpfoWuWR90CpH80SKIsSLSO8EYSg/FnWhKW3pkDz0LeSreiPv7Lv370l/8Bh1S8mNjiATb1y/dOvvE/T3715sdf+4dHP/rmk198Q92KMg4BxpAP1muw/nhf7337o3//AeGfnnzzt/EtMN6kADpyIpdmZQzGlJMWBpku5Y/w0Y+++fFff09lyNP9+TE7unhguS3dViTZFVyI8G+46SAu8e+5OVIQH4v9j4cdmYuB3i89kJ1ApHOgj4DNO2Aq5LiH7Pt86qNAza8wP/wHLqckgyIfvf8zdrX53Yc/OPnb73MBnO2fH3/w6J1vwh4X/WhmbFi+rDROwQD9zGsO3dcIlzGJcbWhIgdpcX+kbkWRi1qbsGV5LTryIKGLArWoo07c5UcfvPX4z//ho9/8MTpoEUY14ARvfghsgPUCnIKwbjQk2A38Xvd1J2ppFm68jlRJL4WpANBnHt/7R9Bs/tuvT976u5N//b9symA5S1JbRnRPgG9adQ1xs+/xAo+Hljqwhw+JtD9nlanWXT0++PrJN976+Mf/8vhn/y5fn1PYnvzpO6wN27F9kA8HYR8q6A+m6sl7//joh996/Ec/ffx//ijGB+UmRu1ffPTB3z361n88+e1v5bGkRSeFfkq/gFIxX5IXq2J4gV7/BR7YU2a5Uo4Fey7C9J2TwQc2wkyGKx966LjDTjSIgJTCb2LrJz+EEo5pELH1q0RlG3NzeQpf7gnGFMfLak8GfwyeqdILdoHgXzRAPZN8A6Lt3BwZ4WaXEQX8Woxd/MEQGIrwBq4EDBuOgx5SBqmj/tIir5I6mSOjoJWzQEnHNXSlWE/c1Wh0dQpXMhdnsspBZkZvsLECruJbDcCqy3A7im09ohcr4c1kNHlclx4/fMiGWODmKAvEDEMYp+pM6Mg22lPWttRefcHUwXkjAClKGYBsr5LGoExmeiTqSzb9WXzFesNXqSHK79iAYyjnTUmNfYdlVsKIzFE0aqoWnroV0qmJXuAaaHxZED/TMY5dy4F+BAhmgYmrijYdSAY0snFzY6lsjsTrtBc1p3VOAnEDXhEPIjSi5rTwHWAAi7q0CkmUM7jIMq8A5iXNIpYsV9Wxd6yIBhBALrz/1Vg1RgYANRJY+yOGggaHWjTIyNrC7aUblRFD6LHvj9g0cPbgNbP1JKmT1Fg40apwhBEDVQkUxL1VieS/4ESi6F2VTIGpocQGBHEEYhxx7A+HNl/bGL25eHfE4NnXqwRqNhxLiPJUNCDy2JT9+WBQgCG1XJ6RazGmd5bYR4QFLzOfVHC43A2gkKOqxccRzAq6QES95dl+5zXgS2Ha2aM8pQQeOnvDf1lRvmxLUXPDrBnpU04wauesGf6+oJkDZ88glm07QEXLXbIiqxov8WMDkOLzJy+zlBPPfS1RHxTV+Em+564k+7eQEMP0m5AtGAaGbs2AlmmaKYrF4ywWB6wHyFo7xHqQfbHE9rbjbIrc6BbLQaqDxdVSieUEgKdYGTIEIUywAo0s5nh44m1zBredzLJyOxOOSgpzY52HkKqI9xCrcdOrj6fgwKblKYNUps+4zGRAJVAOFlOXyL6Ljr8/46JTOq9MKz3nrLf+aRdGelFzdHoEeEDTiixXeKnH6Rji8fC+VPKLrqYmdW8RAYOMVzKKBDlZQpyO4fQrIxZJc/hX9hQNqRXFjt5LTojx+z6IFgZpOgfUhlvhso0J1yzYXTxBC0u45lqHkFiO+e97FBKmAkCyvATlS5O8PLBMMVz9iHvDcESbnuzgEj+WgxoR6Yw+CQtBbFArWm00el2H2oWewzfo2BhZDm/0XFeUY224kH15JCQwNhose02fmWtNMs9T4FGb0E43OmT2TN91aUCckEODrHKW50ctGnAQMyx0g2npLBfyAPGkthYJ/BCKl7BgBilTC9JlVsIcMFbTV1h2oYCCMk4KGwTzssEzT2+4TgCuQTY0MFjHpBjUc+xKgalh0wjcSKYfs2Cm30vLQxnIMB4YZcUDA6qpJAJ9MvsDBpwMNEvCnmNCkzTiPQfS3ERcTs28a1iBDeZxWBJBHgC1USga8XQkfTFetoefHCnakVHGb5L76TlwPJtC+s7M4sl5jkgsFaUQP+WrJfUTTq28x3bxgWIiSBxTgBZw6iVPEl2F8nhE1uhKj+ss/mukiDvS8XpUCbkF06ZIKKbktgI0MuvPYWYbx459fxybvAqrLvYacezMvT61DBWmqc2NIl8+5LDCBYjBVyMNMdmMQTo02KVSsJ9B/HpIgz01AlDjPcb7RjzU5CyC6964t3lvvbZ9Z/nuMnigl8EWllyzc52clRZ3uOY2uYqz05aLd9wJ3BV5y9QYGynYCbM5sRw49nxUxdUhx8Hdf5AEzMHfPEL56Jg/jp1LcFkdp7vShk1CumH+x3UtVQs8oDIVZf4ShA8HdA8UpRmfs1SynFlSoF4E2hwPPiZLkFLb8/fBA3X2OsF3phhmqh/oJvGVPvnJHzz6+nuPP/izEViAEM3m75v0oOsENJyPyHXsALVnDGjb86PXMReYaGxBq/RLePrwoeYx+GLSROsKABwuLWfZVyoGjQ85FYIG1xlt+CrrXESvyqxvL/YGlNrEirwjkQkO/Ke6akaqejID6RhKBFUUKdcWOfOALPBYGj7uNPR58HhI7B7IW8TCYFqbySsNlrg9bDtdIC8WY0fmwpHikYGx0gZmMc6Sk44RFdntqqRkYAC52AJi0asbggfxoS0kp7vZYbo7RV9JmLOaG1HwiYQbpC91AlARgiAmy5Ws5x5DhrnvxUtE8u2AXmPnxCzj5A5/SpYN3EMJsPvOA0OkcczHFIP/yRXuccHjPHF8VwhPtJhh0Sn81CSO+ALTK2LKCU6sK7MILTlOkiQRMTHAwzuBqkrueZMI32sIOMfepGcZwKdmWWuYlU4gHrTdBebn90IDVWjsewEX1NaYuM0gEgc6Rv5nJAtS2uMu5D2LMLSYs0EJb5ZDRHSYcMp0EhHQbwf+/oNikY9TzuDEMyMKdt8HPm8wHHTMtx4HE8/CzuX4LcZ5SrgmCuGmnqYlOJ6vIt4tstgUHwWz6lGABjPlIMiRhnwXEw8gqeP0JSL7V9KHJQ6SK4p0UJSju69cmUn6EDHEyPdcyI0UIY4c2OXL0LOZpEuC55rw+xiyEtgNn/JzFlJcMOTDGHmD2VV8F2YHm8U38ZnsTMCbGN1jQt2Qxr0oJyT0asn4aTrmu1nbh5xBVT/F/KRLT/CZiS9PMV/s8hxzIRJt9ClpssCIl6TD4Ykqg13JtWfoGRJ9DzlFqU2RN0EceZ6CRsJK1x2uQdaTSCvAvk/3T6qcKjmIpGcRNjsKDiBqcHYxo/LuNcb4sAH7C46GgKexpCEaM60IbrPZWc5pe32WJNyJv5+TGzx8SEriqsrGG/NfpiwTQEWqzCw08WZkBMmSbiCNkuWWheRTMWufY8s2QTL1CvHDhP6KyKmlgRiGdHBI6CRPZXmE4ZhMXjqpUjIvTE2Sep8ebKJ1S21ukJHlZYKUVPp++FDQB/rRoB0vXbGO+HSJw1S+/sBhmdx+UrjMoZc1Z0t7zCJQfCDTKj6VxV4Rh74yBgZHbCMtIHGoq5esFBR+qheKmS+FqC7Q4CSryvtFFhSqgoTHGhs6v1UkR+5xzrU7Za6TL91JcWiljK62wLlcCFzcr5PSDko412BDYnwvj5uqYeH9YEh39tzCvINKpv//zL1pk1zHdSD6Vy71ZHaVWCjkvjTZ7AcSTRIWtweAHs9rtMlcgRp0V7WrqgnAQEdItiVRb7R4tzyiF9mWx56xJXnGIckSFY54f8VsgPqkv/DiZObdqqoBSKOIeYwguu69uZzMPHnybHnOOcnSN6eVznE/ntKMmZXel4op/6mV5euX0q5cfffq3v/1zt6168Wc+jbe2ljqypu/duX6Xil0hWwulIMVlELvbCh05c329v3F39hHF/TBfda9kOZnEKbhlXyZNt1H290Z38cjwunpp4flisLBYHe7/Mx3FfBp/WW4O9jdvnFj/DQlh59JHXcuUsEN7RymGIgE2ITOvYPesWulguN58CcuDFL09ZRaKkfeygHl03PhgUfg//IU4dmhCnAuNRyd4OzwamNs9k43jwnL3oz3ZApuJoN8GT/bpfoJA/qa6KIPzEa2rnvnbnpX3yPP8T268Qxas1ubPCB/WLO8gXPOeOtx9jfoqm9X6VtzSsPrtjYQMp9kecyxyN7OxOxq+M0T8IPaEI4gaTp/IRMzBGo4x+ZWp5bome/3Xr782lZmLPzLJ/P3k0k/GfB7Vvds+H9pslzU/gEFi1LUnxzT9TGBDhpb890V/wQAd9w0MlyxZ4FnVWsQTnwvLM92n7KkJe2ZjtuNlpyk2uZzh2uC8VquC+M3rlHufuOm7eF6F7xRhTHr8CBplxWMAa5C4ccg4zx337MAJ9xYt76ea8V9rH9I3xw8HFVPiRg5HuH+wdqCpRluJ7gNwX38PstLcmu26O//RIFAzpktujdDmynLBLAzZenCVH6b7kklUgZaXKDn2+UGcab+aEROh3U0iUw126Qk+fnFZBJ4zCIY7+dhsegThY53QorykcAZlZaHm4Yv1oaf5K10PS5euvAKuqC3D56rYU3FnhqoIrHU/vZ+NTvE9sWLKVYMtJojwgzH8DvF5yirP6ou4J4hHVK1jKqlmRyC9bxtvF6j7e1e78njM60jqFJ305+m6BbQ7aJiTAZwMzk859pJ7bWS5DYotpv+bGyqKr1mhdx4PM6kR1UX6g8FbS5Ag7U+D5TyhwOImpL8SMLUD1cVd+ecxWmLJEk0fwLvBLCFlm1dkhemxkr/cTbfM+7WYJCeR1U23SUHx0m4A8ctNI/FIH2oPlORGomyq8KV6bKuCpS+h4ObT90w9cezyXSZ0e1+tTxcjPKt/VEFu3+U9mL6V4wKR1QlmxxYXkDpdK/1IFjObodpF103RuaDZtPGStT0hQo3v1/M9+zTkbyxau4wVc4/6+rl6cUK3Y3lv8bN8BkYQb6Tdfy+gDdlGPCqy+PlvZTfPG431XPWQ+hbdWqhFSSQ5+BALt9DgvwKLj1AUt7DRe35OqweVIO0JtVuRZo3aVi7Feu+ENVupZoXZZy7FRbpXY680scknNd5/RslA1ovcQ+R2vMyA1zWHVLI9nif9DZ5slTbq7MyHJ3vFFOExTK89iiAX5ubKgNvySb82lg0N93MSzuUvv9YLlBTgL5jZIMf682vU/K0K/cKvuR9D7v6/cmyzxjEQ3OzNqIs9tFBcpC8AjOwU749W7H6pei8VOnl5Xpf1q+x6KaySZ8kqZ6rBrnvareiBZGeqwZ1Vw0uNe/ECu7Apq67ICSdrM/UtWE31bXA17fLurwAMPy8O+pJlLPmR+Dft4ohpH2TDTw97hNIzE7G8Zst/g9rJF/5BvjfuXGUasN4axr0tIPpCVayA8/S3A4pCEa2oK9Eia/lnC7PVZt7GgvRYWeQVUf0OuzmCSvbtk7YXPXseXnr7lQNXrR8McA3oGTYEaKKDiLt1WSw6ZUVvO9BmNG3xS5QNqWCbHhQApCNt9Zan2QEbxEwVYEoZrVUmw/LvNjljAQaAOdkIR3pdPyVipRO6wqDweR4P3+8UOGD6oUXKgWEEhoa9iKmgQ6srrV/UIdL216HtjkR212429WI1C6BaRB5JMN9dDBckUzL0qVIJd2N8+BBp+Ff0nnV8N9LSJZVR1FuKMewnP/rn8iw5gnqg7+Q+Jp4b2AVTp/C2ToLT5BkfHI8SS4uNcSPZzFWHPDrU6irItru6oL60biL633JLQJKtHEWuHv5fgfgcFjgersWDbfbd+PkYQpBkLY3efH3M5dtcK4uOcpT9uU+L/akORh1gJj4zf7R54u63bqj1YOshgrSla99/Dk9p8vi9tU6kKDoag3BZ8O9xZOl5LqqYOgc+fiFCkv6dLqap5WNi0SdAlj1VAu9Mu04mnVdG+CgaapzpnSrbgC8qLHf9eH9iQvvHk0WKTXA1vApEbkBYAMuJ6/sMHXbaz7eCijAUyL08aGZ9PuvUQfWftBtOjfrV0hQVm12WKRVdWbdwXDUbPQU1bDZ4mkf1Kt0rg8DIObb89ks1nLOFLKbjxofaDBHZAthdqxwtyDX1RQcJEAreNP8VkoTU5yqITT5ykWPCMnbU9bQp235YO2ieNPRqn9jbjyLrW2pjs6jA9ZOk1ajW2urvgk1mx7e658Dj7mNkVvYdLEqmVneh1jd5zg39nz7fq6McW9f3Xtl7+oeRIZ+9epb77x97dwMdylxY0juICtR8Tohu04OSxZLWPUmRU8TJL1tY2VB7zf+LGBqy+5t4Ad+uEjeZvlNdx5LOu39rfwpXzlKFbaanHr5+aBNVdDxNxlkhdh4PPZ1P0ny399KheCugx9V5dtBJ91BN6/O4H6TNGNDQ5l8tHk1NjRW4gCCqW0SFoPu/OzuQoyy3M1+0TIkpvKgNN8pDJ30SqQeDs7bnmmZrk3N8eLWbDkoiLF6lS0lRdnpeIKWhy6MEEat4bqbAPxrUfU7lo3925Op789tlXJhdmEo6Zgm0xwuqUzksMlClPZYPfXb6+tYOPHGpaFtKa/tsPZMKg39HA0UbBu2oy21zq/SXSdgKtd2XOv1mS6odsrvT/zBShd9G+3KDtvONL7ebmXdTtPoBt1o0Z0+hh3Hv/urO3SDybeNx/mp7U/1THy9AJ47+d43lWzNFHh17+3XL728d7kblb4Ezt0UGzMQpwJijgpmotcxGsNp4AJz4RDXiErpOcccx4gsCUoQpowliBIbFGEWSIMMkTvMI+WKCBI4NoQSHSXXSEsfrVbScUqZVUZGTxHHnhlNvCU8aoU5tMGcEZEG4YQwxFhMNXeOY0yiwIZ6ERFlxtMQnbbUKRER8oFaSXVUwnKV4LDBcSOsUtQQFonDhnhkMA1eEuOCU14Eq4Ki1AUraMROCq6CoZEERBG0wWnUzBDitOSIBC1J8DF6bjkmjFMZpHHYW4WIkUozrDUjOoRIXCSa0jQWJX0UyjiHNbcKE20I09hJZFQgQiJJuFImBmZsCMGQqJ2wmkuJLI8mmGxo2ryqL126cu21vTdffdyaIoOF4ThIT7j2KARjIxfCUO8J0wY5roMmXHkfhNAYSR1ddApWlloaNYwBa4KN5RhFTCKWlEqMLUPBGOmNcygaZGJUkSjMeUCWYe8cYZh75AVRjx3D3iuv7L18/bEjoMHqQFTQwUnJPXXBuBgsgfW0ytCAtUFGRYmkkQ5Jh50hWATuqIkurUJ0AXOhWNQ6UEpoNDSEaIxAPmrLnEbWKy44yuM2jigFXZGorKZeppVUnjqMqIzUcIapishFgzFlhkZMuMAyeKxsRNoobRmyShHmQuBcYKULRumIqOBaeRwoRUZiip3GxDuBg0GaCYk59dEQEx3mmGlGsQhWIhQkTnAgRQlmBhCfaSEkbCKFDCbKYhyQ1sQKL53H0gfrMeGWIql0lIhIzAlNQW0prKLzOEbjMCPWe6MNJYYpKoIlCEcnfFTRRx2EYkFiaqwUCkdpvBGPW9Gre//h0tXLj1tRTiSn2iBJeSRMEEI4og4hyahwwVPJHcOWec2kNcFpFjS8tYyFoCQWCSeDMY4TIbTzVEtjmNNaIUmFtI5iapmR2mPpUNTSSkkN0TIImBHqqE20yvJIvNaBW4MiAscRoCNCCuphK6LAuBBOaMSlEcFLH7DBiHESLY3BuUSriKBOUI8UpigaqwLmiAqEJCUhRCW8IxKHSDFTkkkcCXdRE2IM8ZSoRKt09IwbLHXUAnmkcZDBEoW0w5F7JJGiwQXNfZCYGMs5N4IKpgD1pGE8010qKIkRiUhJ9DE65p1VVGAfledKWW3TentJOJY24bYR2lmHBXcJK4IgSHIWbGDO+Sg5U5TJKDSK3lKkEEeEYx+8oMJqI7SRRAcEU0Y0MykADzKO2ai9EIq5iI3z0XFKrEPeeuq0skpLhqL1KBBMtTcES8GUMzQyF9MuEch6jzg22EYuheICW0OsctwroKHRYuq4kop7hrHwJHoThbKOW0Wt9qkN4oTFnjPiEUbeCoIjFxpRgymVIRJho5NKRCm4tQgjHThxSNnASLQojYUrGrn0XEZsreUYO2kED9Ir5oghxigmqWeEUi2lkp4qp53SUUiEmDAJDkliFMQya5TicHxYHYP3FiGkGfNBauutN8RQwqIxiitjUQzEciACMa0LVcoJ45Sw2FkZlKM6eiuZj4ppQVSUESHtqY3SchSCQ94brCOyQnDGEp5KGiKRRmIRiZVUYmUDUcZS5LXg2DuLUbTUGRsQCZgzzE1wnmLHUBDWb9jxL1+6evlanw3BY6m3Npe7vPfGW6uFBb6QVHJQ5eLFKsl5s5N5Fe5CiN7a4+7wXptPKfj8OtypY+bny7jzOk3TbFqZ1BiwUNXJ8c258WFcvXyyWM6OmjojaBFC8XiQTkErA3d8T6YloXO1nB3ZxXI2DQv4fm98Hq17+QmUTmnjg6SMGOOQNZoYZZEVllkgesww74wM0nOKnQrWOml4MEhyLYMRyiRKp6LC1AOWBAxbWjNtuLaREyq1EczwYGPwQiEvENdUeMV0pAzxSLVKZwajhjkbo+DSUayDstJiG0lwUigdkOFcAjdlsTQaaeQJgyOUeqy49D7BoRzixFrqESHOKxuskEaJCAhuFXdEWB6CtIxHZ5mxHEUbFLOIY2sEYwkO6XiUmjrjuONEWqUEskQyLR0iEXnpDNGK0MCpx1YxRjUjDCOJDTaZSiFihMewVQg1nHKpnMIeEDtq5yUP3iispLdRyoi8Dyxoj50MiWrZ1EbEzkgaA1YMSeKcD0YYHI1n0lIsvKKex0BRkExgH4KmKnGrlAlETKZSQXJDjRFUGu0kodoYGJ3DxFnGA5A8JrSlhnDKlOTEBOFRFNxGi2hMJ1D0kThinfKaIeYxwxFphDUWxiGstCGBCeQ00cJwESPD0krFsSRRhKD1LwsOzylyXhDEebQERWGo4sRyykigBmNtgWXUNHBlmAlUK+sFc5RQEoSJJJ1iQOcZiiI6aZBV3iGqlDDRKOIpVthwqrAQAVEbMXJYM2oZU8AXi4h8jsK0ha22kTA4ypghjqJgozLREMU0sZxxFzj3nCMsHUXRUSsJjdxpoiySjJRmAmKUWGSkiEwopnmUDE4VxYXyXJIgYogkMiM0cipwEqm3XgbhOFNaiNKM0I5qTaLXLkSklVFCa2YxwdpgQzQgFaIcR40ZgfGiiJi0yDtlmbWyNKMC0VZ7TazmBrYH8gERbTCcAoFTJnkwlDFjEaVMCk8UsiZ6R5wRQYUaGqU9E4EpjDwSIWAsFLGMYM2wE4JrLblFzkiPuGFeRY2EtZZqwxylzdwgrh0WQgQcpTLBOWslss5axUjkkSiqg4ueMWelVAoRyiJIDV4pblQzN9wGoYwP3jpqOPGYB8slRthLLZCmQBB0jFHzgJ0TjsioJcU0Au0wDJVmmJNwtAnJPaHBY2yDczwQZwXlWmmtPPMkBCaDjIFTIAuW2xiNYMLoBhrJpdMcxBpEmULCMa6C8NFr6zBjAYRMh6SHrYEMCcZLo7UhnEejnaqhIZxJGglMnrOIOsUjDMYIJglB1hiuiVTEIYOZBq8OFaNQ0nmDsZU1NERKwjkWyDHDLPfMCYEIpxFYCYSol9JGjgkBicEjLZ1GlHqrVERCel6akZFhEr2yglpmNXB0JHIePKJSMSKpsw5ovTCGcmkBS7XBSmjOrSYYl2ZisEpjZZBgnFJrCIpOWYSYc0YDI+lEhJ3BjVTGWOE0kRJrprmmHmla4w2mRganufI8CoG0lcLhSI3imGsRhJXMmECi4x5ksICMNpz5YImLKJjSjLfwhRsvWAgoksTTam2Q1TbAumhBEQuOYCUVRYLzGBANBiQ4F3g9KKVFVMwHzxzikVmEaaAEy6AEd4gzp60ixEiNI0GeYcGEc9pqHLEiktVTbHlEUQjhuRCCKhswEDSOWDQicEOp98ZZTVAMkkRGtdEiIscxMtEJUHoUQiGN9cExS5XXgGmCUmJk1F4ZJgxWjEtstVExKhCcQa5ByhPqRBCCNYQCK2spk8xaK2k0NjrCHZGaoiixQokDNjjSJCWECGvkgkMiGo1ITUSRcsaE6JkPishAJInYe+2jAoEzRuZN4n5NdCREaRSDIwIjbrzDJtZYrJVAgQnmFfZRGKusExJr5WDzUOo8pUxQzJ1HnnlOlQpeeeKj0iIEi5vNoBHF0hjNNNHcBSWwUhhbYaXETDuugRprKSQilBPkJJPSeoFohB1UQwOEUUVLtNciUMx9CNxgFyyNjhHLMTPECs0Zig64YCEj0TE4o3GkrG6GU8k09pJxI0SUnDviuedOUskFYU5GFwOWzEsCR5qUHDPvNI9cEStJTURVpCxqgkhgmCCLsNXceUlNGnlU2lISQfUiXKQCu+BDxFwih6RWRDXnFGWUCOlNBMEPhHkVtJBERu9UoBLBSYU9CtYa41WM1AqLQtCEGqRMPSikHQfq6j3SOhALyg9naQja0CR3cqM0VRR5LKz0goHsJEwQSivsdL0ZjGOOCSMd6KyC9sJoF62AkUbEdeSOEAkMGHGSIKaN8VRG64VyAH1NRKMCJQQhkhnkDEh+3tEQhddKcSCBgkXhpJBaOipctNp55SXCyBEmoqtpcZBUc4G1iE5JHSVTWDHBpOHIAAunNNMsAmphxxRoAqjh2KDggze2hsZFR5kPUaMYggf2WAgTImc0EuMED6BpQSgA/WNcCaQRIZhzhyTnkjQng2cyBkK0FtxqRFlg2GvPJYsaThIhPJXKg0JNCqy58cYIyTmB+SS0bsZQxyTxjlkvHWLeuhAl0AhipTZSgNCMvRHcclAUUiOiIk5oC4yp4jW9ocFK5pwNAaReFZiVoOuIhDBKNGcgtnmMGNAKGaxAimBrEGImIu5lzZgER7m12GsUNWGeCSlBgwmqscSERNBgAFsMvDAJ0kWldNBWIQcnU43FlGDqBQX5lBAiiaZEKskooDWTxkuBMMMgNwRsHYjkHk53YlCQyoWabFnqGFFESsRBVSu419RE5oyLnhMcqGUIKYc9Y5ZE7uEM5coYinEI1OgGi0V0QopAPPYUa28NJg5UJtYoLhnylAYqAwK8QFEFaXxItDUgj0hq5mC4no2qEfuufRaCbZ4v9lmtkSXaCqODiTZwBHplRZAj3mvJKcgnQRjNTfAaY9g6glPiTPTYkiSyeYUEd2noxBuQ+QN2EQNqqygZHLqgD5JecKUVpVFIjTk13mivdEwiGxVGMK4Md047roILyAVvPFBzinlQxJhoCQaNj0FcBtCUYOkkooarDIfRSiOupRNEOgGfAGORkZpSHZ2wCtBZ4ggTyi0nBGPpXRTGEaZwUoJ4IpSHsyqKqKP1zGqlOeNcs0CpUAoEOiUQz0hkrY80Cqo8Ni4ilMQLHjwIdqAtQcJ4bqxAVgUuWOScBYwsjtpjGg2mXis4OQyI3go0pIwmJYghXAJWMtCxCSk5QZEiaYWP3MBhQZWJkgiMFbXEcymQ9o75yLDzPovjNroYEULSB0INrIR20Qlk4Mx3wBZZpxiocn2kAjlho4jI8OgUJkLCWG58ymLLOAaxmXHJnbNAcbT1ysHZSSlRjBNBg3IuJE5USaqsCJJwHSy2Nz5VjkTDHUIUa4SUiIZzj6zWHjhCrxTFVEqHI7ZYssh8DMwyJQNMmnKa4ZoF51Fr75QimOKApMBA3JRGoLoTPlqDFOEBaVgBxqwUMVAaiHCKESF8vX2JEIgZJ4UhziBmrXEsRk9ksLAfWdTMOqs9D9gjE2VwUUdjnNZERqybc14zEGE4Uso5Lj2WAdhIjFlwjGuDnSdOYaUMYwIZIZXDBHsUY2DaYvnk7fvapTdf27v+zuO2MIvAidAoVLQ8EBkp1oZRTIwkKkYfBUsctNac+xhiDMZjwXFwSAatkrYjqEgEBVy3wrmki6WcMAT0iQBfSbWxzCMeAkHaeo8jw2BJkTIo4hLaCy15IBgbLa3AoGvBUTEugrEB+HwmNcFRaiecokGBkpFq5bywAWYnoT2insI+8YEnrIzBYq2d514GSqijkiLvwNbAQW1JhAMdPCPSgOEqw6G5QyIoECooARFZ0qAd55Ygh4U1SIDADcyrRRoFE7xXDDQZzlqkYoQ2iPTaRCZipKDEos5abp1DVgemg2BKCOx18GC7M5FLxIzkHhkKat2Q9cuMSoNjtIIZTVFQkggWhLYuamwUFwbD1CEhvARthHJKMQxCsgsiMJ6tMIQySTnX3gpjMEGMWousR5aAZEIoQYx77UMMPjBDjDA6Us8FMZ5gmjRInMuksqKaEIyQYZR5Kx3jJmLtHfUWYw6MBjaK4egkwQopGqkWFhmX5iMYyTFF1NAgg/OIIk8cN5gACfPJpESigKFakO8ZxlhEKwXlUoPUn+GgDKRSaTkGNZK0PtrgHZaAUkFi7UhEHCPQmFCNLENEOSY5Z86FkLQ/WiGnkQI+KwoCZhVtLLHReuMDIzZEKUD+YDRyyiy2CNQVniLhMOiqUxsImFdCkDDcosACCSH4gEmgGkkhQbckNViXvERUBhwIoVEaixwnTKU5BVOBMNIgYI+MxTKQSFmgQQolwPjLI7fAyTtOmSY4KEYY0wpIjMU4jYV5ZUzEPlKlDWIE+egEdwyIOQEVAYmBwdhRtBYT4OiEtkrBvGsTky0laFCkh4CoSmYjDRagiHXEIggVKDQWraQYAZ457oFJ4YwLJyNi2R6jtbQucuU4FzKgoLWClpRVHKxb2PPAsXPGS8ujQgG4cBMUM94TwYVPx0SkiFlgwyjSHCEtOKIGUFMgsGKBAgMYUumMwIxaQbVV1DtLPBhFpbnxqdQKkVQHwzQKDnQvQXKLvRcmIMSRc8h4ZB3nIMU7iry11AkiUFBg4iUxt0IpMHbOaeIxllp45T2IK4wLhAkoDIzzlFNJBLDZYFwM3HAruFSaZli2bGQEAbheMY6wkzyK4AjzSDPjjOaEgMlUIApypmCKeAHSBebOUJZslzc+RagXQUSwDSowCXJlNKHaJgcACzZhT4IAhlgIQbR1hmnCCLYeycgQSpBEQoRXRnnCpAtMAclgFpgg48EOhwNokyjR2FgZFeIgqEptZTDg2pDWGDRiJESwEItgDLKEOeS5D1bBfoEdA1oNEi03EXnDdABeACnNaAgitSEkC9HT4EXgEusAOmxjg5GIWOaFBwU4F8hiZQyP2HisNAOzFQN+L9upFFApTo1zHnOmQFAVIGtxJhjYVy2L3iKlDdjJo3OIC9B/E64pArGl0HduI9acq4A1SGtYk0giQYSYGLHWSFGOglJEKe6iBDyOQSOOFcIu0VUJdM5LDQQbYeYTYntvgP2VUXprjUJc6eC0k2Cwl9YjhRAXnnEs03xgjp0AqVVwHLkBK560nFCCDdKOaEYIYkBvEVU8EKY8k84Ka5nQUtRnJlhfkTHc80AoQzSppjURztioIlPGE+oj8G9ea8Jj5FbQoEVQ0rlkX4bz37nAPKMS6LHSXGLhmfQaMzBrMqcjpo7YgLU2MUbOtcYMPEqYzmeVkFQQRzxQEmrAKCjhsHBg2mfOAZHiOPM2lEjqEQs0RuICmJ2DSHCAllMygx3HEjltDVE8aqYkojgwSxAnjHtOpNPScmt4JMILFbUFSS2fuwYD2huvwOkFRRKYQxaBu41xTsEQiLECexy9MIyHiJGVhgqCLeIaJxu1kRykFROCch4L4xG1PGmTUPSgOglGUhukpV4YzARMpURRe8RJdCTxQ1bYQDBSimisgFf0zGAcLUI+WdADSqotTKPm4BrBGTB9ApS2RBiWxBFCkZRGSkaisS5YLZQH5UZiRIgmLrnlMC+Q1i5yqyODwzlwUJDYzMITMPoCZxqItAGIFsPECB0sFGJME4kMD5rFyDThFAeQCDTwwA58BNIZwZXDnAGP4QUySnkSwb4H6mAkIhiLrGUReQL2GWawsoYHsDCBfYnk/QIyvwDRE3QZHPvokQf/EEMUMdT6EARlTmCESRBKcsmsDByBc4sgIftBCCB2RpJoLSFcuUTaNeXaUQZKdRrA1OWQwBYLjLyUggWHEBLKcYnz2irDGYvBWMmCFV57b8GuA/TTI0wMo84rboVWQqvInDWgv/TGG0VYFvG48czCZpYc2+hjUBToAhwjxgKfToL1NFiCtcCYwBEelGOgzrFGJDylQN4kB2MXxpoBBTQsaJRcubBwBgg2Bz8gQ6LUgYZAg4+S8UhktNlayqkQwXsXwbIuhfcoYgymdAtKUxpNcBwTDtZGZxC2VoOHGTgKUMWylw6jyiICZ4oWTNsAig7HiCSUMOIl1ZgbqnBURsNrTC3hcEQRHbgMCviQaouBsgEHjAJL7gcRUa2ZsMAMYGUCFsRrFTQ3lCMLbFEIYO+JykcqbUHUKCXYBwiOzCuqJebgByeC4ZQEQzAHNixoiyz10SHGARUN8kFLhRPzL4KN2hnBtI48WnB3EpEFjZXWSBNGM7KAEiJaQaxGRHCsJWHGgQCW4EDeOCCanipJowQlETGgUFY6yRJEWu6tcGAPETR4m3xDTAxgjs6bH8zPgH2IR9DbS0s1k9QCSREOE2EoUxwJxb3mmgtnkARXqoCCES6AteixMt311/beeKxzI6jSLYjqYOxgTocQrNDROTAUgFE8Yum504IJwozAwnoMlknqMDCHaT28pRJUS55bbZVUBtQ51grBkjbKEOY9t4QIJ7hSCJsQjBeEaeu0QjrNA+WgqJQKe6xhF0iNknVbSp40cEY5ZyywPpJogY0GVUWgNgrweqwdMc53CXz5s+Dr+uZj3RKYShYlGS1x2Ctw/gvSOpbcT5CO2IA6BBOJbRARYeIFJpoKRrGzwWaHEgOGEJ+tuUZ7cFUiSoIvlBIROwz6OwsopxWyEXAFA7mLmjPqfT7sg43WGUMMC9wQS8HHk0pjkGcKTkBLOfegTAGxI0ZOMdJYMCI551akzRo5icFJBqqNyCQJ1FtmjHY2auDgBfNaC2uI1gZkD024lwQzKaO3xJh6Pi9erK7fClWczPPtk8UsJ8X2lQ/v144jlTmEsBj3qtqROAVZj7P5UZhXL4WlqY5m/uQwrDqMvLF39dWnUzxkdar2EglQ5RMXLEaaWaKx9swED15pXvkgItWgkIGdbCTyHIOvlmHKRv/0GpCX9q5fehI0nirhvdRWB4Uod1IZz5kC7Z0PDjvsrFE2RORARlUygNaJaE2xBtJfq5qllDQooimS4MAlBY3gqqYc08RL0HFxo3wAnQPmKJoQNSj3JY8cPExqXZUFfxXHIpBCyXTAwRElFeYBvD+Bl/eS0QgyawAnDh9jpOAPR0CaIrWOGCCxYF+jmEgSwEkB3CoVHMDKG05cMIQFpBVhgkdCA3jhYKqAJzKoMZjEoEFRyZknWEqJQX9JtUUCGRt0BHqKBYcTTRDHNXYEKAZjIhLBJW+0+ToID1Z86V1QnHkfQZwMLFoMZoAoneOIOfApjEKhZEbBBtyflQv13EgdogILmVPahoiV9oGJ6Ekk1ngmsEHYY0PAixX8oSVo7J0HX1MkbKjNfpZJZakPHBNDgQoLwigTMD5FwYFOyhAj4YEQZ1WUKjqLODeKJRtTPShPrGSIeDiiDTjagR6MOC+8M5RwozUiUoBHXuDABeJIwFFRSs4E5s1KCVB9SeFhAhzChjEto5fgDOgkWIWZkcIY66jG3kqFtbSUwJlNiWfNoLDW3GFjg3QBSHZ0GqwDFuwZHjS8kYEpnjMJBALEMAqivuJaCIJQbb4JWlOKscdwViEflDMWBG4SiGagr7HgPc5AsaMMkyaAFthwbhwzXmrUbM3i6X9k5rfD8mLO07By12gtKfCGG0M5DdWFkiv4whSKrYRDL9u7DQq2tbi5uLCczQ7t7O6F0sD7uE3wdOVyjhzWSVg+fjeF9tK8G0es9ea7+Bs3bvjnbtwYd/4MdrcvQPiZSxf+b3Pht8YXDp4rccOeW33bafLylVdzmLQcuMxciAf3BQQvm7RFSs6zNy79eglUvFOp6jMVRoSVPz3Kd2gWi+qNNM3p/mEV7i7D1C/ybcTOXZz5iVvO5uVa5lFYLFIc4fquCtzAaW7NLE6Ow3ywWmbszMkipHCV6df2yofT9aSfkJxvsighcKutDphb3e8l5Q786cQzrVsHF8aTxWogmVSxfGputpQX9QWXlfA8i0z+B92cP91b9qmLFIj+2Wc3JC6o89TCfe5+IvgmT0G/w4TgV1Ialza7XbfXVYhWuh2XNO9NjLRnn62uXM7Xx+sCJYboas1uNPFu9d7X5gbuTqVS7oSC8d0e6sjPmwe3B6EdS2D21fnsDL0UaIHMUeHbyMgdCNtPJRZcG/gNrY41l+1mOV9trVewcDnvzA975ZpW17OU53q9TOWbYVjkcJOr3ef9nuezW7CZzouf+Uz2C54HuLn3flg0TrzjxLBl+gW5Gg1cEzs6ydH1J/Ee8GaTeWXc8sQclhBgN+fm+NbEVX5yE2KMVp+5uJFQvJzI8TptyMEs0/xUdUgpTOQYjdEYb2NJk1I+hqW7deXoGErdPJxZc3gd9mJ6XW4kLidHYXayfAO2Js5J4Y7M3ZfKBfF1Enfapz9wCzDdL/Y1lUiZhfKrTtirAm0vz1B7HbtDbQZbV978tUuvX7n87jtXXwe2umT3/uFvn334o7MPv3f25597+Kd/9fCPP8h5QLvRsZ8Z5G4h0uxy5mYFd2B2Ftspxcn5Bba3cpT59LkOxZU/N9O6VWdWrErAMyh7sgjzJvBvad0sFndmc995tQhm7m51XkB2vk5jF3/lwY0bN260gdFyO8tb0PSwE5H56easO1s//daPIXvqa9evv32t+umf/9nDz33+0Te/c/aTP/7ZR1+BDMLwoXr44T8+/PBHZ9/8i0df+27+2s2MfrqWgL5FrPMTbvcAfGXv+suvvfvOm5d+7dKV1y+99PpeAjMlNn/0te+e/fXvPPwf33r44ZfPvv7dR3/095BA/ie//+jHH37y3R88/Offfvi1b599/W9WU7W38atemUwhQGuDySl6VYvXL0C6mV7Aq1KhxvNUvkF6KP70E/7W29evvPXmtXbSP/n+Fx7+6ffP/uArZ3/41bMf/dHZ3/7Xs+99/ad/9ntnH3w/Jx3++Ic/evhPf9PLNN7McDop241d48o8xHG5VzC4eOPGxec+fXEE6Um7B3PJXdZUys/dEoVavW1SNpl6Y7736fvdXk8v1kTt4nvDBgO7zXRpSvO7W6BLUZrf3QId+lL/rNmAfC4tZofvh7ebI6B3HmeSczI/7NGbkzRf9ZhS+VG1NrT3fnHy85UvfPzD//zJT37yeAoEMYc7SeS6C/PgAQDZIxfw3KUV8Ax0of6diUaHSjyTa+Q16QZTXV3fLp165jz++caNi/8rvPKNG+P/tJhN6wCJfdBSQIpVqJokiE/eXm9dvQJphN+4cu0NSD/SW4i8jR7++bc/+dJ/yxQkU7W8/x79l99tL+ScS8rqyAww4/MQu+iXQ6yUiBe/uoBMbvPDlWiInQR1Gesu2dk8BQHJbwd1d4CrZQ/0kkXAO//WybJUf3s+O5oswmDwLgSyAD5z2AlX1RzS1U61CMvr+aGkAWvKNCFwkjCxsz6n16+8sffWO9dhLj/57o/Pvv4n3ZM1k62fffQVILl/87mHf/ntTIHP/uArD7/8jUff+VZG/O5U5nlMTHHqs/u+naCxgalZLQEhS3u0olmfYW+eyjKkBNZpXVYGDfM7D4vj2XQRmsYTSejCmL83EVT6ZGyQ4oF3ylfVUVjemvntauvVPZiuNsHjYrvamh1NIFSEM+4WxGCdzi5AcHcws82Dn8yDW25XW2m4WyNQwkEhN5svtkbdLuB2fk2uukRquJk3AUkOwpKE5aUcaPTasXHQ8uFsdmyNu50TC9w/HY5K0sPt7hrkVx0ATjtLUQhiWaLuTOQ8qiut5AXNch3s3fUC82AWs2kHG87Z5G/uXf8Pb1397Lt7V6++dTVt8T/9q4f/84/XkbOHlmlL19j4+YKlX/9/MpY++i+/+8kP/v7sL//yp1/46qOffAfQddQKwXlrdMfeS7XRIEqbDK9+NU4heFZ5nftPHGJ9mFzdu/b2W29e21tlaD/5tz86++ZffPyjL+YTJfMM/U22Gcbx7Pa5vBZwdM2kvtfrLvFTZ3/7z5/8y7d/9tEHifX79P2mzSySn/7soy//++d++z2YuPxmu1op0p3DlFul/gzn8LPPVr3npA3okNBfiOxnhjZNT6H8X/j+xz/+k4wHP/voK2c/+B9nn//w4T/9dcaec6YwExXj3w/z5WQBOdJKbr0SgbiBO8fdXOymJC9bKeTSdHkhn19bw/7g15p7sc/mnLtONVK8e/2tt959/dLVV/c2D/iT73/hk3/7UpeT7A8vEUFzp0//4E1D8Xpo3E32+v+DTb++3WvOGbD059rBaxkU6qhLc3Nn2IlZub5CT0bNX9Zina6sUmZEOrmQAdbHLtA5AL506fK70MxmsD7+4VcffuO7Dz/88sM//gBYJCj5lHN7OmzYmR7MGbUK6zKeg3CyX87rUcPgHLQMcpxMzeEhNOAOg5nXbExhAepyPS7sVjCHy1uDZvid8/tmWL4M2S5mNxvo2rzLt7dLRHTIODlJB2VX05xV3VujauFuhSPTJF3BbVKUFoZuRytcYH7d5yu6jOOaAFJqJMb5vZ4w2+gXS5Ekk9bFe2AmeppCMq+oNuvSWQ+1eAouG1Dm2suv7b1xqUWafL4+/KuPzj76+sc//OrZFz46+86/buCg68S5KbYptHwtLJuV6ER/ypl4II/ECngtdGkC1pSUw58fahAOfu+/56P04Z9/69E3v9Pfe3VQwqzrrHZAQsy6vok//T/r30WPevpej8rDSEE6G9TVf3EAf/qlr5797VcfffmDhx/+Yx/A1Inxvu2kJeoZuVZF41V16WY5p8z9RuQujfVUw7/ENcnr0BWYu/hzfPsx2+dph7x5Ix3fzpvo+PZNiPoOGWaeSYENezaokpukowGH8kdmOolhsezK0YUj7H7u5I6tNcnQ3lqRoh7vCuXrCuxerQ167Kqvw2pivXermePJr9X5H8vQN3yDOJ7dNvtkpFfJmWW4OYNAdesNtt9y2ofB+0k2q40bvXk5ZyKTNWnj/HUyzGyuWtT4a5W7evy23C9IDM++8oVMCdfxt6P16c3KJOfRq8nK2qx1c9X26M2TIaxR98rlzYqRT3703z/+8U8efvAnmbR8/MOv5S348Q+/+vEPP/fJl/7lMfDnaRovZ6/P7oT5y2YRBsMOjJs+Pxngly9dv/T6W6++m9dkM9APf/8bn/zd59dhzTLf2Qc/ePgn3yuanUxCf+9rP/3SVz/57nkK6nU7UN8c2Rqu1sqcvwOfONKre6/vXbq29+6bb13fu7ZhoA+/+S8wji9+4ew7//rLGWsdiPj2zY4JtW/Kz9nuStzQlIf56BhC1ExPjsJ84io3OzqeTVO8wDuT5S1QMLnZNAkz05tgszqqlrPqcLZY3Kt+9RpUs2EOSZhLepPSDOhmRpVtFTMGSHqrsP4N9Nxgd+fGDT8sWuvKQrDfxxToWCffAL0hiBgD0+YOsU0mYLDpmKQpsdVuhartylQvpt+Q1yEnUAGerp8uYLApSW6Kq5iTkIEidHjjxnjlB+hGB60a9MLBcyX7WPfV8DPDdY3puUV3P31xHO4GN+gYb5uxZ4hSjEaIIbSdX7T5YVgO2Vve77OD3U66Hpia/YM6muNqOFCXUaEcCIuygN2UwSEua2PCwEAI4MnNW+0b24mxnIoC6U1FNkRZLuxAIkqbyWkvVTXKWappnXO6Tr46L9k/MtoNoNsxzEtKPJ36rh+Hz+eQ71CjycydnoqQ0cANuSE7keDzEDovh+t4uF7kQufrSqPnDy9VOTJ3V2vUQ+m2sSH59t0UITfXTBMA7GxTc39y0OGJckTnlgI+eFDd679qhrladLe6ABsJr7V275wsyHenjRNObRm4OxxV99Zf3+tzgvXy3k1R+O9BmPl6pe+OoLtt+ARkOn0b3J02wKVv1YvVvWbbd8DdhASrQVXRmo1/sYSYXBClO4XhgoeqnAg5zNfi5CbY7YN/vg4DdtGHo1lrepiHFJ3/yEzB5l/aWfTs/M1uhFjmbyex6J1MsgelPCTVLYGCNyf0rtNrD1eD7jZiV796k+Rq3fJTr0ufKTlnmeuIaP2M1zXT02PIm6Ig0K6QnV5fozazaUOfXwRbbCc7dN1DnpZ7w7WlbCYuRVEuLhmrmT/q7LAd0HPJDux9rMw1dp84gNxKA34nlflKGr2mv1GddLVWtZYua/+m3WrrZGreN5OEhFtVXeDFCqVvCWHa1y/k19NwJ8zh7ZY7mc8hAHKt2uiHGi/C+EVzfBzMPCW0vWjNEnLT9T0Ap2Y5eT9cC2Y56vyGgPCtI+B4XEKXB7NcjTk+T8nLUrjzlSrFfRDi4V+Yn0xBHbRaOXf4xsyHbocXwbhy2LgYXrxYvZnKVXkTAXyvTO4GD2ltrlyu7pjD2wtIh7GE7CUTiHacGkp+1nlgd+bm+Bh4H7NM7V3bu3Q9cduXfn2c6QI4WQMOHIZlgBWbejP3VZydzC+kliEoPzQwny2WYV5NFpVxLkAuh/H6tp+b6e3g354tJvA4WITDmOHogAStLroJv/rCWvn84EEuuJaVr1bM5HLjlJ40fWxzd+1DToYR5DmjBxAtfX5vAM5sL5YW+4GqocLK+xrsjR+bkQwbEtzsiPLcNFBdaAdePVexYfUrFYMsnufFNC94OPFh4JZ3Ya5qSDbkR6vl5R649cMLqAHv/nFZj20AdBQnN0/mIf0+XU8KsQNoPRgMd150y7tjCE6e9JLgvzXYetUchZIXYquXtudksrkeQPLOlcVgONwdw5EwOJnsvNjdbIOTyXBnZ6cZQsnmvVud01wu9s6VQa97WKIOACWdxKu5/3Z+htDw4DHdwwndfIVvhdz1M0LlyWz7S8Sh3Zd+WKZ4rQS87OeyaFZmXQlSvgyffbb++eIObh9e2GG7/XWtVdJpdQsEOzv4wYPmN91dWfvTQmX2UkzQPPQKiNLhxWuhli4m80JWFvcW7y4W78JiHBobDt+FpNqTm430NItx4ibm8OpsdrTonOT7+1uYkotwwZiIA8j1iplKj5SXR917FOgi3DVl7KAbGLVNP3g4uTmxh4l6gm3hjeRUPDd3XoXsAX1X0B5M6Vh879P3S53Ti+lnqnX6Xto9aLNsMQcH32nw19zsOAzmTVZ2mDozP5yEeeUNXFAx96pD425X6a5KqGbzapHncVy9swiJ1ob3QRPq4MEsq3B3sliCANrIbDD7HfPd7M7uuMALhvCyKmvf89Cff3wSxdR2dg1LvWS/sDJTYF14vg8HrGHnnCr1205SGZBX57M746Os+GpcmDvvdlJrLb1MOX+7+2AzuGWwhazlgdeebz0cSHA1kzNMnMZRdufesJjH8xloU68F4AmOwhScE93tsFyjtk26mnthDvicjvqm8Nbb+UMnjeyq2jEXyGrG/Lt1J1YbpMpHP/7DR9/500df+4ez73z/7IM//eRbf9+VLXspfOazOwBS3WziDOGEG9xPxHC7Oh4nCncZfDgWJ4fpzdX0a1TTiOq40KRRBT5ckITieJx/Vac9+jq7AygHfUJi0yWQJ+jseJw4BJjuZuq6MJo7YBFbnzlgiFbzirWsQhnTdupvBH1vwz/11O0kW9EuvIKsl5lAF+JXNsr2aofw8vq94wDpWOvNslbo1dnJ8ZXLUAQoXKKC62XqL1tNWsiTuUk0uFr1xSzDT57n9VS8uJOY2foxA7+i0ajdhGCt3sx3F/IDTHn9ayc3tPXJ73x49sE/AFvc+QLTs5WNzStfCOfp27/+z7N//lxiph/9+A8f/sWHDz/8b4/+8ttbG4jtncn02snRkZnfG5Q0Hb3dcWcyzU6POadJwY55AnXcBXbYKANA+xaeqhKuK3Vz583NnaeqDCmXN1Qvy3VeE2uLOK5rrGYOT2jqt5tW6uHBjNSDHGVwR9XJ9PY0IXK/dHUhT+CFelIulAo1Oi/Ddi7xXF1iNz9frAa998P+Rmixshlw3eVu51WdHHFxcjSq5knduTg5qp6r2mGP4Ii4uN7MRtTtYc3SLCeL5cQtBk1+F7Ac5ds+yRMne5BDYuBRyTeKRtUiZ9zcyvO71ffOX8kDfa6uAAjrLFYNxnY+TTx8qaUIOKVy1vrDYauYA3Vvya4MLMPEF93j85XJ2XaABXi+LrJIRUaVqQ3+dXKnJovkQUmABKWAquXkRyVnT86GnqYmZcp58KB67+E//d3Z975Y/R+fvj/xp++lzDedjQhNQFK1wi03CDy7k3bB7M44Tx6Qm6OcA3LwTOuvDwWSDa8j8MC3YdMgrMGgVYHnJQGzFFQD1z2TG0gB5kNRwg9sejmqtn7rVsp5ObD7UPMAuO4LGJSKA9N/Aylfa1gvwNzmnw8eVAYMTaAWz+qLx4v3ZR364v0bb13eu5Z1EBkNN4vZ855E32HzRn0k7tRutAm5Ovy/ljpu4sNbEVZklJEQ8Hde8wkNawRzSnnzrc0Ll8WH2Z1x/gnzlZrZLS+eryvUHFXD7u9uHZqpP5zN/dZ2h/HfigbuUW9tbxVStFWaOM1/Ll6sOhIMSPnAq8JBuLWoZtNwARw+fCJ6WS0zBjeZ7NWZGQ2I8t+0tXDzENLNySxT1JJK1jROZ6CwWIa5u2WmN0NSRYK5JrPEufnc1KrIBahdHjpzUr96fn2Kd3Z2iGgYz308Ygct2jcy1u5WEtO3tvfJiG4usAhuNvXr87fSGWNNZw3UaVVKB52X5PxGSwv916fnIRowCYkHHqXHBp1qbcT9GiO2t84+/N7HP/zx1ihjw/bW2Rc/fPi9398aJei2mwnb3Tr7wgcPv/yff/bRB/jfP/d59rOPvry1Xd5tjTLUvdK/97Vcmvz75z5PS+n0but0uA9AHdQIC+JCqUn57lYx8Gb2I3WR65U3w3bkFy9WLxl3O04ODytISJi3I2DpApikmQXHqOATzoIrdpgWV+7qZJqun03iJPjMxJb2LlWH4aZx96rjFVSeLKop6I1aYQ1M9C3ub1qJtFKguVnUuehGVYdjqnfGpSpJzfOj4KtwN+EZADU7qszhYlY8eeIkLKrJclEdTkCfVoMJeNbdF0391l0Jzpym+zbP38HKGfHMukSbk/R1zhDQjnWQvO4sadw6JKv0lrjUnJtxpaumIrgarTRcdXL0rbJjT1H9tDsbcQ5H6Ev3rvidmi+oIUoj23lxfw7a6fnBcDgqnfVKd3Mi9ko/3+1mCo43h5PfCjuJvB+HMB/uvNhMxyQO4NVuIgjP7OzUtGEIb3eyprAt2p4Tw2d2dpr9Pixbdz678/zq0QCWgJ37sMyzO7Uurz0pdndz7/lp1GiIupSzLlM/n66eJgWq3BfoxxrAdmEA2/lDvQZ9mnW/zPn2ytw30zaYdyc/8VfztKbDeuVLCunhaAVHtlcWqNtku/iPa/H0fEKaeIjgO1xrbnJU5eO+5l6Td+nsyE6mSU2b9AKgzujwqQnqQTMRpZ16EKW5050OwShFyqcVhCsVGzQtpTYgdeaDdjpc8bzwxb28lYkDBYq2v7+Ve94q83cw2t8qzW/V0BwcDNsGCl+dGNAVpgWQZqc7M7tb5vBwa7vDCtXrd7Mw3rBGo9vh3g7o5Mo+Od3+9H2oAr6K7T55prB4QANuh3vDYYf1hmTa99OtlLqNETRQhrS9f1CPZHv/4LQlPB3+HlpMU3PQ4e57FGaNox+nC3mLwfBgHA/NEqY7fehQgrJ6YX4ztDSmZUdz+XFZ+oRbw/6apk0+WoTDrNe6CtLgfAxC4ShJhkneK2IoGoE4uI1GWRzcRqMkSG6jUS16otODDtldW9K+xJZhqzE/AzfMQ0lznldvdD9z4duoQJkAKd2tAJ6AhQMpN9JBgVGmZZ2l6cx2Kd7Odjmkdl4c1DQwLX0GuFn88tziwcuzk+lyuzvltcBed1ow4nXQbG+/9+n7SX7Yb9s9OK3+3x9Un77ftgyEEVAc+J8PPvnOtzKuJ26sA05bfnj63ml7dHVYm8eINmnLXADH1hXxpqsAHfUll3NElVbOyVuyU6wRoLLdsZWhwOXr3Wv/8c2X3339yhtXro8Sr/VqlpcX+enaval7I7n1bDSCtgNYyd1cCPB5nfyiza4Gh2obr+OZYLEhoEkunVxY6+GBF1i5dns4OZrk+4ubQm+0oS3aYBFr717Yya3A2jffurbJjSpw0Dw8+yzoLMBtYGO26lqdXc9X3zzx1iGY0BNrPM+J2OBqHWhPnJlWiyVw02AvA8eO5a2wCA0XV302hOPEX9+ZzENpLk2QWc7m2W1gCRiYWjXHx8WW3BG4Fwkb7wArHu4mWa/2wht33bKAt706yV4Jm8weWRco0pzu01HVFeHa8q0VZLhuxuh2slsxVm2vWJE6/SUVzUajSm3vWDNtdK/XgUIppXRed+S9+Bv7+II+uHHD30cjrE9r/5S2zrARkl6a3Lwy7X0CFLgbV/6b9gzenHemJs1J0oe2rT7Tw/Cu9mtUqU6xjcgIpcPUB3+pWMbXlKWzO626tGms+zY5c5R3pSnYGb0in0lBO5LRp+WOs/qp4Y/XLO99h8c2q3Y7f/nm6qi1ERSc6VsPm9fpqWhTC6TbXbBHVZm47XRObdInHqzq0QxotGrDQW2WaZdp1FHbdmdk1KgStquO2ii5kx0eVrlwXaRvBl4p39EodfS3rRIjnYyrsY56fka5xE6X6rwCr9rqReptZqHrOJUKrC9e4fDHdePp75ofVCqzFgloDZACRM2QbPSc6GJ1Kr+brm0nrE7P6bENs9HfNblEs2/AF7/dOXW/Pdreq9H3PznXieR+unC23YHnHJTrNT5s/GObkyJfi2mt55kStwcsRBoq70bg2wOc0qha1WHUl7CLGNTTx2eGqqOP78l+WY7fLywj4OBBj0SngEKTRovxVPr8jucftLuYncxduXZRW/wv3JrALfZ7W12KvVfrcx5fFGbsnWkDWHKjXVeYbPYjrGnQxnO5uxmKXnhjI0mxXu+EnsDUaWF/q9z+A6f8ZizJB/3eVucgSI3tlklK/ER606qgm/Ms3XPujjMVbK6rgB0hV62xvHXqe/BghTfqF0zddpnHle+rVKN7FeMJlCc1dA7VyRNVyM55RKa5gFAveBJxSnv12ZEWq6VJtQLuON0hrnbSjmzqN+JKz0cpTDusZTaF7TaKu7qpRpzsaOIKiSpjS95RPbPVNpimuq60NqQ+moCjs6O97DOb9INdSBrFYCZUhYlpjVGrMcWaL+UmU20xgp2em9ivbVrdYsXDH40qgYb97T8PLkzeT3OYL83VxGjQ0KJ6bloaVEZ2O9xbDPJwh619s4x/LR7gBheNuvNE+euHlo1fFU02+Gyc/d5XHv7Tt8+++Rdnf/vVJ3lrNB3UKs7uXsvC/yrVGHbP53IrrdHhAl/U8YhMJVaUuIV37PhJplLFDb+OYPSYMfUuoH7wjUc//oe+5wY0d543YxLeu+fM+qEymbrZ0WR6s3ee2HuvZg66PRE2K4c7I1w7a+qdu3beJHpxxS+eRmu+USXetJSY0Ve6h19ahvXDb0PdBMUbjfJ7ow76SSfnybTYBzL5OUf/3u2pe5Ls1lPXHfKanaCd4S6JMd4H30K/fzDKr5rJKAQJbogsbk+OjxOQaPVYv18Vbi2rcqpTOORXUKK94wy3m+tjbjtrDDNoYCFfZk+jrmBxYZNc0Ttmk/cdyKQ7Dc41M1RG3Tlvm9LJnp7PkQcPuliQ9JN1sayCXj3fL16sXg8mm0QXSXzOZ72bHYPRZzlLQnQ9zKpwJhXEoRpVd25N3K0kuYOxqGmwhGQEOXwewGGzMtNqdujLmWmWTX730vwymKMjswzj3sWA98P80CS/ihqxMr0pzMiLj2Eb6tO2nOrL4uuU/l6oMIEojC3jUTPX6e9zFYWvbTCIBw/yTSJjayahv6CNCPrCTgW5JVHvtnQzCjA0Niu2Wz3TUyo1X9KughO0pgrlQnwJoNdz1nmuh/bNKbGzfkx0mJeC/c899/wqJpxu4hpbiCE+UtFwJjeRjjSQpRUoksWCLme7vYGtBaca4P1ScCVnDpPebGtUPAU7cmA5I2sghv0BJ914hxHqMFeZc8zkpz9br3SVrXBJbO1IXeHzslNMT1ZvxfNWFK69GPMokvWlFhBza93eE+S/UMOjdSmsxdRGHFuRCBtleNVTsGxehCctXhu+5LQKYGjqcLQtcq0Ky/d7S9ejzqOGIp8+0bOmdpRZc6z5hZW9uXITcLqx4fnsY9w9SLtMXqqXD/ksxadNX9ro+Cj3/c4xJbXPOWaqdjDHTDc/BWr9zLsXbrKD9JXL5WpcODZgcml9Dlq4a3Zzkkgu3JBJE7UYn3e7ozhT1xEgG/m/O4p0ChXdZi6Y7i6g5GC2xmb1G2xP6XRk9lrpcm5rU9+Qvl2oud0Ht/HDWu194he9rjdw2eXzgweranJQnWxgPz/3Zz/93JezC1x2g/7pH//b2Y/+rsdYQze5tXRGZdljs4anzEB926d9zA7wT4AAIrb3eu5Yp2pMzYB0kfPgnEvK5nh5Mg8DPzcRBJv3w7R7tyc9j0EIy4JX2uattvN+Cb5XFjyXPso3AxpaBOuRv9QCYpcgJTNcoWmlNzhKWjXgMwm0da3UJvCynNaFbzwel6FtVFXt199bojgej9chPihqrM3d5tFsrfCHrUqiMwWN+qF7vDUquvaWdPOqi0w9SJ+ktas2TUID0+kagU4lNiNJZsGvZgLaykz5dc+Ltn/XZTP/P3imVByvmS9gNstu6JYZDguHW96lqKx1xZq1631cqRCmvlf8hbZ4mHaCxne6aJxT9zPP00OQrOOr5zJ54iblerNU15KCYvA4H9ph9wZft9PhcHgOZevY6ptF+Hk8mPNButGDufZTf6LGs3T89B7MvS2xhNsZpbOuJ/PTOx4XA38aVkNE0Kgq7uyoYRyhr3EuDbxuo5mtV63ObjAsIRjHqYVNRVfuZ6bC9Tcof1oPqPa7hhLr16azRJwKrnkPFO/rmr3OfvYAQwKqGEoa0C92PtXs8mN8r/Mk/G/2vW6rzdNl6t1qYJPrSNcZu/ci+WIX2MEXu/zs+2JX21Xt1H2hqp25n8Zd+zD4m2He5Sd7Zvr/+M6lN1+69FYJ2I/F8ytm/F+9dHnv3Wt7l16vdiqCCaEa4c1lXrt09fK1XEoSnkp1Pu/9+suvXXozBRyCQvtYEEQRHlVYUCQRhmMbnDQPw3xZLMSTQwisNgEGz4djED6ncNUR9v5iNk2BEOCoASH9/cmilF/NUXXp9b2r19+9cn3vjQ2JoMrgR+0oRxXBlAsFkEFSZMkQ7l6FrIP1TTOgO9Wg3s/ZSaHtbc1SXnNBbTKAR9/+4NHfff3R57+76fqPD9GcHC6v35qHxa3Zoe90dL/nY1zVwzjYrnjKubDfDOdgu8KoHRMUaMcFT9XpcL+F76Bc010HsNqtKETEQefxoou3lrfC/FeNhxu8h6vAFu2iWWTdYtvj88W94bNpj9cK6MT+J2XLfA4ygQ1xNs+XOG/OZn5RpYgagBqHM+PTffhmQkonQPVa3AVasIaG7QrlOiur8/FHf/XxD//k0de+/OhrP9oabrgoNslcLpwl57qRTNMBPU3XzzYschrNZVCVZyf9Qb7Y2z+xZrNlypIDX3bH8FiCH3RFrgG83x0bayHuRdK7gS8qhEjIx3aiwDGpNeP42q3ZHFoZvz6b3jzoX7BaaTGBeDhZ1D+7zRXa2zv60nXcjRaQ8qoEEUlWuXI75/aoej/fzNnPA8vOgWlB8reVsJw1zkJn4yuXh6PU7UGJSnEejibx0EyXV5bhaDHwIYJ47kDU+ux0tkyzmc/JDezC/v3qyuXtqqEY+QjfOvvC75x958+3RtXbEwffJapOu+ra/2SSFwz0lcbUoGQrS0GRYX2yJn1JevP8Y25d7Xd25ghuEn7j7Ks/ePjdbz76xz9Kz//1Gz/9g2+nXwl7H/311x59+UsprcTf/fbD3/36ox//4VY+kTO2v1jt5zNs/6Ce6XV+KA2hPs9X2J2S6Kk+YvP+OfvuFwEKuPVYACoOE50kECnQblujgQ42TXdlIPdS5znJyx0HpCuXN+h7O26miRLtdl1Ma5alP84FDHTFzbS/NJlxWfQNMen7ZpxbzpbJ3admJn8+TjTVOpcZXYaj9tsYHuvN2YvPs9m9bRmOxj4cLk12KOo+b7SLp63eY2ihRsvVgukgJAY13D0OU4gBjHq6zbaHHIgn2UJSreq5nar9+nzWtSV9c26putD73nXiyZxohiQrlNe40cetzjny3v2sbUoixXJW7VRXpolC3xvlSc9SB7gtJ2Hj8DBpdBc581a1tVHu+M2TkMIEJWAh9CHwkG0AxK3funXh5TdXDHwbpcrE6C6TIAhAlvv+JnlzLWc115uBqZ0qatjSdfFFDidUmw4GeRw7ZSR1neZt+gF0uCl2PIdr4mmPpt2Xn6+GO2beSJ/FLySVv2wXL7t3FmH+KpwftybT5ZvLuFVD3mgXCMJo2IHrmTxlRTLNtrMOjrfy6Tz1vFgRTzvS6SThKfTRNDkpsVTPXYiWOUh1EutW65/bQe+mZnZ/jnag8wJWtxkY2ZUukPUhli4uwZxlZ88SlAocaaYzuK7kTOEWIRmaDe21LGsOU7HMUY2rpJBO7c2Ok8YdHEbnwRwt0qWu7PubzPwXgR2qIIABoO4JWASrYNyt2k5VzaYuZC/V1F6jo803wcotb9DKTus+RiW1bGrqN1PiMggh707yHcUTuI+4CJs0t24ezDLAFp26ScqGkndVyhUWpj7bEIvRs1YENSQCwkjDjfFuweq0GBJyNKVBAyEg16gyjQvWFd8xkbRNlF+9eAwp4NBx2YUKLGMrcaLzKtQW29nJ8jhlYNk/aMptoOwJol64dhh1iaa4RhFXGjmeT2bzdHsuwzvspyVpohYOKzsP5vbzqx9T/XGenEw58k8IqZE+leC0hfo2xsMUuTCXyM1DoX5Mw/WzujtVtUFupU71mRLmcDIdtFZK+DJqrZadfoe9ptsPcJr07VVNVO52rFuw47aG9bLVZqwaL7ZLe/XzKIVha86htCol4kA3Bn7yaIXD7Xw4Ll6sXptAENXsoZJjhJnpbDoBS7A5Arec5yuTos3NM10ooU8XlYH7UIfgZT5+iqGdB8NpP3tDnvsa58s8NFumO2oo2d8+/bEX8SBxAA02tRCB7aNlEbZTc8/3YSn8Sd49NSygxl6GozLrG9M5PH7vHmd8aaq1ofVg+22X7kbNFq6ZmkxGTs8LdQN0vQkbsIH9e+pQCk3lWl238SRuD5MV3vy4MOb546i6HUqweogh4654uPZ1/P8x967dbRxXouhfKSseA4jQTTReBEFRDCVRFk/0OiSlPAiO3ASaREdAN9LdAEXTXMtO4lhOrDgzie1k4pzEc8axk0ls54wTO3E8WevcfzJXIOVP5y/cu/euqq7qB0k5uWvdychE17t27dq1a9d+8PMHNnGhANJHHJ3uiwFstYjZM01zRE8ZIXJ8HKr4mx/G7XhaEmBkj4PVgOXjP+e5Z0euB9Mr8XK8Uf7CqtNHbgmXOPl5RZ5IrCFiJiGJ3JdFvdwOL1da5LgH3qhK7CxzzQRKJUzf6Dtb/pm0VTtONIevtlnvvYpUShGxleNLKJdAlJPilxy/hrLhletr60vXLy7fWbtxa/Vi3psyDe/YR+Wry5eeXl7lVj6gX1DWk8DwJ05aXl+/unzn2lqZ9NOuYvvLIMMrSytyJTF83GEl5DPqSFaury+v3kYpZrNCykhaWdQzp76FY/sFEQT4vBINWGjcpsMEK6qaMsqzsblfa0pjE/kQTF0+fePGpTW5AopKXA7DXBacNHqkRFnMEuoXaZmhE1xyBpirpGMdiMwSfM0ee1u2D3mb8VguLD195/rStcQ4Tilk4Bd9XbwQt42g/TJSHQnQk8BH4QWNzf1WuVWBONmZECTFkYmjtsy3RNJADO6csh7qDZxuOIv84TypTGtVKiDsLxSOswwjfLoZ+NvuwOERuD1uIxEqPsOVWKjZQQzQxe6+VbYqEpm6aJ8VP6rTt7Cb0BJV66WEPdKXHXD7iWNZFJf5JwRYRY55nMfNffRgdhFfxzHOwsgGU+4gKoLguVABr14kK0OoFxU95ySk8UYmHblvdDpj2KkG/rW28c/s9ubMDvp1R+ALix4+0Db3hyvGja6BovgbtZUO8nRmtUW7QLcnxaSPTikBGjRUEwBzFTMtVJxOwJEu6KU82yl6E+Qa11yjCv0P8F55OHBO9UuK/i8EA3JDeXk39sY2bG4K8Rc/NMZSStkJGNeHLrl6460cqB6GNbkeH0AsTl9MSMdZWy9DT0GLCfkjEzgghICxDDRPBsilQG7ghEtRjnmU5vSFQ1vWKaVbwdtaKhXubc16Rf0/lDrmPmwIdlEFtQZg2XY70ZUGaJVxKKYADZKKNGDBSFEQbBSF8sDOpxhvzmjVMWVaeZHIXL2QZmgb8WwYNPyKtY3qlblmHvZz9w/HMcLZ92F9Q0JevCNPI/NUbhvkJy9Ds0TdoJwZ5FfvstgchNLYGD14wWP+0cu/nv7oBUZv+aoQNG91cqSukll3kU+Pr8Q0DeDUueMHAGCRw1Ky64KjBQU24GhVcUG+bFi0mKlrI7qQTLACnLYcDIfOwTHMseZbIGmuqbx7a3IFW6yfGiZhiyeWTkXZkbVM0nV5GGp0XU015ZH9+KSdVyWygI5AuEZqitSnrnaJyxwovnRXuE5ySDKrFQlt7aaHesyqAF411es5cFZfHLiOF6053cCJlu+NBn7grDqjQpIJ6K4kGQPsPRM9ZmbYet8he5tRJDwukU8z8ItBJMdkSzgDA1TmwQsTyY7dkNvF25kyRTPl+v4Y0JbF9R3kbQSRdhJ80lINodhmGjFZIXVMuhcL9T2Vk1F2+9v3D7/z18MPP5l+71325D5dq5/hvAaLo4Tg6iL8kT8nQGvXAKTm3FwwD6dICL6gU2YpHU8YeJHUtMcxQ02AkOLBGPXHk9dBdRSxeqIUvj+hUXc4dOJ2s9UXqQLJ5fEB5bxER/lCkHlFIemheOHR2KDjWNLTYEYZuf42U5k3SClxJSR8lxDrrgBOV93md1KQmDfrEAFc1bCRBEhmF7eUEKEgzN1yPRvfhfAmoZ16UBROPV6Flzy7wJ8P8Gn9Yt9G3hvb1R6PtiLfLlKdkmCqlwaDYuEsXNSMgp44A4l34sTizMLZJ2UApUyiCt1fkPMS7jp4FJvktYZuVlluGSiAUcWYu2NsntVvyhnqwa6HNPkOUC/Nzg+BxBbYLdeLWsSVwACLduRvcSVhdb4GzPdsAgh3IHGmUCqhrA+d0sJfs8uBvBQVhcULTC21qDA9muhzzzEleIIWLgzLqqEVBMhOM1exttBGFhpybURj5PsDjCRu7zgZOl9PL19fXl26eufmjRtXyRYE1LZSMhHe2k3fH9D1nZuFAmAKGEbUCdsFMDeh9PnkcBJhOFTRFjjoV6RUob3tGJCWFDCdUC7rSVd1G40yy/3ExvLQQfw22xCleLQAFAZjkik8bJZyM29sfSMzcyQzxWmVLIE6K6Pj2sASspfNBA/ApRRqPZjRxl1nTwSrirebhntxMum5cHTCZCXwW0pJifAA3CtlKijFmrk5EmyhuoRBLPp2YHcjjIfdFb8TagtpGwoynBT213apnFI54VlbKrPdE/6A6KhWbKvFE6y8it4ZBc62e0/24MIvEDOcZfFNVeVjsbFs2X/P3/VALw3CIlMwEZD/0I0rbSoCUc0XGMTa2HW9nr9r3lq9atKrJylM3Vq9isGolSIXBv5WcQPjPBM5dbf3BAmmA6ta2gTWnI440Ice8JfiGQgXXEh4mbf5CHp+dwx++Xn/y9xLf8GGQHu22Q+cbYbx1+FLTBO9zNP8ILk7cLt3izobgrGueB/omgjj0hLuJmYeOBP/rjLzMcZkVWryEM9F3iqK4iqlLGqYLShOEsOUCBtpYYoYpsTabIG1Uu6sMqsIsTejp+FksZQwPi0KfhyJLzeoinlFot2C74K7JHFT+oVSuRzjjZUjBj44hrTRoHoC5yTbSYp82kW5JH0SYAJpluWYqqtXMxG4q8w8554Wf0fkxJyfcy+S57EM+CXUXZDQQTgaRR1GFuIRfDHfjrQsyaZjptB/iZuP71HUOvfukcX4xi3olzohsxJtUgY9yNE7A1TUUp96KlWcntKSxSl1MQ6r1tbHJFtBDldOg3jfrElwJCjG4IcuRSoukrYi6jUDbgeyQyV9EUuythzlPEWSnplhQteDlFhRDRi9DpMyiqPpwCBmwW0S3sNhDMGe8GctHKeNAsfo+kHAw5gAHg/HcGqhm+HAATbJYbZovse+ObYxeLPiKc0NL8YtLLAi6SOXmb0dOUFJUYFFNMVUM+NOFEdfiUPfgZJGLPqihpUtJbbtBt/JmKBqPCj7NqUlSwOhxrhTJN5cVnUQgZJag1Dvk/3xhmPDMBUgyQ2bvTu1GpATR+grpfaDpo6cJZWEoLTXHTvY2iOZF1iSoBclodukkA167ZVm0FXRG3bCfUQmxU+oz7NlCusWGXNzZIchhd3EX+dYlX6dPVuWr8/g789Jq8g6NuDahb01rviQEHdm8U07SlQl1baINyD1uBYFm5R5kY/V8dBhTSWhmbTBR1ZmPogmN3Fk2lgRH5TOLGaIQbT5D7SRVZSZpJlED5wWOnGbi5oyoqqcuEj9A7Wiopojobipp56KsVem0oJxYRz6tQN0KHGhB0TUZAtxnCVl8ojwGMDI93p5c8+eY7Jk6MS6ZBto3YSNHzdj6pZxdaJNLSrzQc69O+uhnGwuT9IvKauOJpRU7iOHT02N+znhFjda86ppaHy0cYkW0HvKUoVEx0q3c1palCcMt9Vts2e4HO/Jfaqjno8HyVQ8BqXwXVViRnUQh9QOCDmERa5AFSEb03wzJB0hp9RBNjZL85kejhOK5yoAT6En+9xz2QI6tYFSpma4shApKnJXcoWSymsb7gmBK8qEZVLGlFmcmzttEW0c/CAdr4tP6kdZyvhpyl9Fmyc8W6U50ZJHxERsNXS56jjESIzAqNbfRkYCIKUp0roeuv/fsncYhUM184Ym53vc4NKqL4BYKT9OyRNoiwiazVlTeA9JmR1yt0apa0+mK4jkrYe8QcBeqDbbrHD4g39++OmDR3/4GcYChITX3xARK1i9Dk/ID1777Df/dPjGL6evvkLxX/O8/QqBkpWlZ6M6ogNOipQGebBvcHQDYaiVeGMUhToWNdO36uERa2iGq5nXDN0Jjdatak6HrcV+drA34aAP84RHnDhbpIgSSiQsKkAJ0vYaC0nfSHExmZTy1+eoZvtUWPG2l0IAUi8z+AXZ8HyQOCIKgFviEfRhDxClpc8bEWl6nnwGj0B12gNCIhXL4QnHDZmD8Sp5TGIzS4lqlbq97pNANkOHSgseXszVvdH8NXP9m+PdPFe5NyM4hBL6I5UW/dmiP13646SUSzT5c0qgOQrciR05tLn6UTRKSDUvLF388q2bd1aXly7dubm0ntCGoxRlp1DCzdXly8ury9cvLq/FyarMEzoDL1RhUo1vbX1p9emlr69cfzq7YmQHO/azrrdj0CmRrSaHVelguXNleenS8io8R3zVWHt6zVgnN5fGjcDdcb1CcjffXF25vbS+fOfK+vrNO+sr15Zv3IKdX8va+VpZKXSup0Qo8mIEkL4J01YFIrC8hZmJNTMKfB+FIPDBnxnF55br9cRvIIETJxCfY48ylXawo5nA+ebYCSNRTiR/w3e9ZBrfWMlkYB0yGob+jG7gYHgZG0yFMhf8VKiSxq8sFCh3vM08j+U4JqCDtKLFPHkkABzEb4rzGuQKNgqA9mEbJg+/2qq7U3j/EgF98GUUEuBFz+MO27CAHYa7PloKCc6BkqO+J3wgF2YKojjKHFGSHQxMHwfNzuIzTfrF5NH7Hz36zx9NX3x7+t4rh699ePQv32GAbezw/uv4Y41N3/xg+vPn/89fXjl845efvfn89K1/n373p48+en/6n9/Rn1ji3vKVChCWV6JotEq4U9yHamW25ff2QOg1ceGFXzw7ph/FANLJJzHoVxK5hlVVdE2h2VR5SIwrZOyxGMpPzPwjrt1iu9OZ6XRmiovtXWer0zFD29sZ+2Hf7nTMrj98zqrOdjpmhf+z2tZsrWqVxNucmE3cMJ9p6rlBzFPJT77+2cazS8bX6fVvv16T2o1UpZT1BHj0zguHb75MjjIfvf/R4e+/lev80+71AicMFXQGaXIs16JsibI0QsJq0ndQiBCywbIGR1aB5FhTZEokTZXOcfqpzogQNMvrkYZcfcfuYaTWfVbAsOBeZGCY1Sxhf5ltpGn8Zls8h3PvF6bJoQ5Lt8+WxlHfD9xnuVf0wgW47QasgFpEhNmlWJsycUyOtwZul05J/jaY/S5OBW9xBVL0kaIyYxx/+MO/riKcUojlARsUH1OcS0h4nZKqsOhsK62uKrR6sze9HDAGG0m7Y0jpsI72L3YP4M/XB/RndLA5szPGp/VMreKTAOp6EzdKPqcC/3YTC11ELWOqQDQebFjvOt5lcDoWQUBUvbDCMKjdwGkm+QVxJuMT2QIrrD19c8VKcwO3LlxdAVX72yvry8SMACmfVGcm4MliBs5AZ0gTQLTKYEZoCCs4x4sUQaLo82nEFeVjaTyNIo2uzDbSxfNOQ6x8wUU7k3U72BH+xLTzMMIMwcnyJYsPRMomZ0zhV9yozwcCh5RZKCkeumhcbW1tilRd2MiA+FqTGm5wGqLNBt2E5sye2oP3P1V0oSAA3ywxKNMktpR0q5U5cj6ykjo0ofDEumj6tp9D8B5+/Pzhb986fP6dz771/KP3Pzr65QsqCf8/f3nl0fsfffbSg8PXPwA3yPf/WCgpr9P5O4OjrLovpI5GWddX0QL1xKo7Gned8LZ4XOAbLi7zujx0u7PL1p170TImBCBjI4U7Je+SQ3mFcbRttApodG5H4LaNJE8pnzM00zWYNhxIuLWEAREkzhSya0BcUVlB7kVkVlMV7DAkLGELYIVRNeaWjCv/zbh+0/j65j4YsiRrKIhFVVR1HjrQ51NeU/CaqBCgBca1GBQ3gC/+dvri7/mR+NLvDh+8lzrk8/ZzBmMLknt4tJZbLJvJjfH21Kyl4CgLIgAxbDeVDY55irBdOAVLfCwvHDuzQs7YDvul3D0mB8zHefjmg+n33pr+9F3JAtOPhx//LpcXPjgNQyxQRztTFpikSCQdI4qtUEZ2VtGKo51j0p9ill5DSG9QySXPpYNcGYJbY+wniKvQ+QUfljmEO8NnptUEox+CdAqLJdXUvODgVEY2PAgRBTDpTzFDe46zATSK2JevVSppbpYTOvfQEQ4WlYYUvTJS1RIZmu6l4KvgU+XKSyfPTvhQtLkeeXLLZNVMPmUkqZPAGHHQwOphUJ7QAX3LrMO+sPb02m2roJz2SpXNUj4lvOp6d+HNwQNsgHZVmoGpHMtB8ydJcs+ywhcKMl0MnaplkyTQ0bopS6eIEj8TVM6ijJFnJX+BOBN7ba3UWyetkaylYDYnQDOg3CgpBhLCAcFDUEI0GJs/9apKI3HXu6tTrSToQCMSCqmkj9eKaR8mcK98p9hnFF8M6gAp5NvHSoUKiXkoFUeymCiJVWSqV1PvkvxWt5DNBCn8YJLVwk5Jfz6VByMpiZmjbBhmw7sCMApcPB4YCUYtsX+OD0pEml63ocJFd9QH849gbxT5wJAozZSZXCjdrw04sw9cDJlDQUSouhmOtyD+IXFT8MRUCOzdQpnppB5HeJYVUI1U9FAqs8LNC1++dLla4O86ZbZR6DngCu6CG4WFTU3z143kDV8q/xazxhK3UNwXlnGyH0ChNiusXVkyqo1mQRgW2hAoTB9zIdwJDc53IoSMiYXjp5VG9XKS5IdtMjaugBRIAKoMYh09mAUp154GejDZ+LpYqwKolpbXjKcvXlNh5XjYDgjpeg791GAGthVoQ1B0J0I5Hl3koHNODpq4XShk93ouvRxcssHS59gje4Njjmh5s1QStkC6ixYetydoqyry8Rxr1ZLQoyW0DcFoakM0C2x1ZLuDcDP1vOlOQN2QgLnjRKu21/OHt+mhLoEqcjVSp/cpcIpDukgQ1cGJ6sfl4yHFJ6Cc8TJChjdxBhDFMTUOdxJzB8qpHzcgqpILhElOBlSFtU1VF5ZaMZhVTo1aKG1qXjDE+vgjx1PXRxRPL5BQ2NcZIdl89oJk72ptBUi/Phxv2QgrEKrALkkuSqKYhgPp+eeycch9JWBxAsGNWQLhd0wQ3JEPWjh4mSNyqxHaHOoOrlSghra7OaVewJ9CyhT5t0Yj7p1KObDiSx+dSZIKHydgP3zz5cPX7h/9y3emL/7u4acPDn/x9tGb3z/65Qua+LWL54mybI9/0mimdCLe/YFsEiAmxUP6dVdpNSYyNCIRLSxI0KSbgT90Q8e0B4Niwvca4TS5qIw1VVC/oqA7R0MpQYEcW/LuYFMcY5yo4AIIBqQOkW6iqPrLIXWcQioYn/D/wufDY3tzfRig6gfs/3qDaam6lgyvmIjUJU3LhNU0qfaI8GXpS8WimTbvl4LYOGiponsorak1pUehq0xD5x/ShSDYl58toLj2QM0Dj+PwbFcs/N/Pv0AXuQLZ4x7+4YXDDz4spG1SKeK08M6OfpUL0/f/NP398yiYqbRZ4dG33yyUmQW/PvxFASO+glbEn/6jwA424kiim5wcpkEoXuwFEIV3ew7GBHDEFNgMK5Q2dY/XF3x/4NieLPK/P2KFTLExBSQ0QDs/SwVk6at3Lq9cXY7DM1eP12eHCsu3l6+vxzVOUXiN9OkrsfsNop2A6xj9Cc+B8ynBWEnQWLKuSra/trx6e3n1zvrS0yiQtr2nx/5a317DeMu6YHkAqpqr+GKiENRg3I38QDPIY6jjYIqjSZhZyQyuRwgjBSYIr3R0kGyNt7fBDw//2oucG9vbIQhi45Sr2jGLDYrINzJCF2IliJsDZ2i7HpioKIFK4tEJBsDQ2+GXssi+6xQh7NwpHIFSMQz5+6wjggTj7/PUthxJVrSOT1+bfvvVw9c+OHzw3vTNdx+9/8n01ddBQnb/h9OXHxx98qPDn/+ioAtGfIQLaGNqA88CytkFHIhOmxQYyNPb57DWqiv3wLHrRbVqMaGRe/JIEI71UsYAUNS840S3qGU5AKnbJfu1mp+z3+pJ/VrNvH4nduB6UdzvwFG8zVY8Vd8Yw8T13W2ew3+fW2DNmvw6u8BmvUwGTkwCB2yVNiqbmg4hb3gBWxPGjyBIS/oc5IN7bkEE38aCTzGrOlti587ROLSmscA5ZlVbpZSjV0XVMAdjH378O+BdXn1/+upPPnvtr4evfQg4rD66Yn06u9QdGJOuYjxx/sBIC8RBD/x8rgov+bjWSM+xLoFFpk2R2iGTyFlMGxlEqBs4rEil1F2rIV9k7yhWdVRWjlnbqOQ7fAFrnD9/ntW0XIhMzzOfYrOKeBKLq6+sIPjAtvLpxx/vH77w/vR3bxy+94ejv7w+ffUjbSkIf2MjRcbCXRekU0UYhIqXYGRWaWsGksr05hNIh8WttiiGS9kqzaddU2LBaqpdde2TkMzurKF3Vs/qjLv9b58ArB/+O7Dgb/7m6BdvH/3l9ZjzZqpY7gnuJBlUF2gJSqrfZExSdXgV785UnLR0FR2gPMfKGRG3CDBDJwxtMMzgnQkPlQwdriioL4DLKywqo1g07ahoWBqvntYa3IJbALqR5GtCpMS0QyCW14sQkEzYlbflOPKGDzZxTi8x/MRTf9YMS+w5PMpzorJi0fDYZosZEBA+9zkDmNCpFNZQ/rYiJeD+/pHSlI5fpJzxJB3gp8wDqHcIDk7V0wNW2Y/cFdMdrJ+4eAJZ0ZFq4kzKIpEK9sL/5ZLJ0w0itdGTNhun3B78aDkG8IkNccJ+OAYT2KJ6bPEniAwll1S0+pHt9eiEKcOyo/bIwB26kfKCQddS5WU1VM2bgJcfgjIxaAuTmUyRWhLvB7kPrtNPfzR9+cHhH1599M796U/fffjxg8Mfv3/4yguP/vrTh598yo/xT/969ON34ST/wfeP/vJreiKWT7EZKEF20zilzRL3bVwsmSN35Kz3A3+80xe2Pig0JATSRBr9sXc3EWVXaKtzFl55ZsS9Mj+fEWiTP0/2wEN2LM6QSGn3iro1BhRMMk1CBijej+I7hlZVPh7xpcs5Vx698z+nP/j+9Ic/ePTHFx/99SVi5R9+/L3PfvrDgiKNw/mnjgWB/nw5iw60LKetTa4L+Dkolkwsym3A9w/iaxGMDuvz98Vt17MHg73Y2xuHEergXvWlrbmy5tK9dkJwqgo6YeUkJ54Kj4zzRNcFOGE5Fe56GE5PzCnzNsTweYtnF6hick1U+kBNiT3I/SbJ6MNm6I549HW2G4DJFmreD/bIqTrecrlADPT3XY/Z7OsrN03FRtINv+6ONCZTdR+yUaEQ85V7jYr0S7JhicT6VpxYpcRanFKjlHoedXPDVRQ9XBT2eVnD0MYH79QxkUoLceutkuJKP778l44nYmMPgJfJaR/LTMt9Cjf+A8nzKc6QlMGXkn5ZCLscDA+RuK5Xq1ok8l0nuOCPsSA5N7fvwWwTlZqNRmNW4/Kh7fMLSgPaUZu4nTogxsYrIl/cSrPSqG/RukNLZ1m1Cu9X+uWS51TUuurAdHrkeD3D0N1dQQPn1EmCSkVqaOwsq4suEgXkIFqiALyJWoIY5ZW2KlrxbDk2RBn9/q+nr/5m+sqL0x/++8OPn5/+/nkihXCgvPeTw9f/RLvw8PWXHn7yR02yzdUHsmdjNdULORd5uWD67Ad7ayBZyatYVSsi2deqnWP1Jkyaej+baBTm6uQAOQr2VJBU7lWqFQswIF9/iEBBB+v0lRePfvbe9NPX0ldkflcc2DthYlq4HDTQVhogQyfq+738KnINtXeN7l2nlwU9qlPNqBPmwJvXqKdrgLD5qjjSc0ZXzZgRj9We11W9mt0VBofKI3yycrPM4t/cJw2XJ8bYUqRleIpZJUWIlxDzPvdcsgV2PoFJqJsPdgE7ofS8rLk8BYUFnC1EkGfn+dDSiIeFEohXr9QA8fL3sGhZ2/OELqUsVdIMvjDG2n/5zuHP3zr62XuSNVQwA2OrLqgzOZs3lqrY0scUaSU3L3WgQIcSzgo85jmlE/ceSauIDD165dvTn32YYesAvhUXks+a2GM50bG+pfa4Cx+xIWGVwAOevcvaamILDLKRkeMXg8DeRfWCbXC9YZB6AgmTE/5GnhCdgBMV+qnqqVGdk7jSo3/5DoWifvjxD4gWPfz4wdFvf6XbSPDmBU+gv4aovsOSbyHoZmyBbWMgv31+lRFeO7yiphIlFCKFqcs8N4NI9JZhfJfsVTXeWllfZlJTdGZm55451+j2fW/H7Hpp1V6l5uryzRurYEuXbO0smIK48AjkB9FxLcS2gwtkuhaP/RS1qX/F6ld9EjruEXxN9vLfQt8rBk44gphA2WyayDXB/mUxdTvj0i5IyTru3/nW4U9+cfi9tx+99e7Dj/989Os/a1uH6G/wmMrZx10JxQtS6kYI45QiQz4jbsuDF/xClxvz0AYBdb3zecA+YaKP/vrS9N/eKWjeRf6Od1G+CxTNCH43pEfJArkbRjCKhzxFxYIAdNLVlUr9nQCgX14TQ+MwEOILuc6J623iLjrx3d4p77XHXVtT77aaxW/62VYzCsU9SxGDYQQhVi4c571M1lLCj2RY9mYZJS8I01Zn2wmc/O7U2qvLa+s3VpcvQWXQnIvIpLitNGJwL0y9VENJg1cxAhDdjkczANX8Otn9UtX8LnG2FCR2TaeKe153hgcByrN9StcTBhd5FbG7Kysw1q/duXXz0tJ6eshkbu7CgPcM8kqRO+2LN25cvXTjK9cx0An7Yna0E44ON1eXb68sfyWFEdmeNVH3FEyHL46D0A+KXfyj3+kzLUB4wAosvmg6I7/b594VpU+EbD/kvEbofBO1JugbPkU43ZydE2NWwhwow/FpbN+T4zy1MN8JOh78k05JH9diPzhme4hzM2UIn1/pztOrN27dzAhnXeAIA3qfivPWEL63A9fxesrPq/ZwhJ/kLmLNicATBCnX8gkL52fUTdqZg/AkCouTFu/7WItcAunqMEJyKLvo26iMSjW419aF82J6aEsD7cND1o1d72bgj5wg2jO7oKmlVlKa9D3nBjirhIitigmKPoMwFimlxrRFWjbHh4nhhQpKvYj0WlDaqvV4bMybpCsLrK60KlyTY/hs2WTmtsmMfCMbAgV8vZETYvGgoW0lEcRIsavlCbqxLU/U7G1VGIHWWWQPR48/mQXF9UdW0A6lFwhaTTgQoX+zoX1Px4EsrMxajKF9L04m3zPQYhJbLouY3HedvVDBXzUGNmSZ4WjgRsUC42qCqP99nm2QYiphFPryk63LaN/6ht+HEsDaeRFc3NuE9MVC5Hp7sLPDIcWmLcCrUM8O0CnGACxEIXJOXJdv/Yv+APwZOb22GAUvFIGr5/bjRm/a5H9NOAgq5blGMo6T2vpX/OBu2PdHuWPoj3vLvR3ngtO3J64fyLl6voeeOPpuD/9uu/ecnpwePD/Z3ejGyO660Z6o1KyUWYubW/OCYTdwHC/s+9EVt+fcWkl2H+dj6PTuOGofFx5M0EwFqVSgmV3hYUg6uwnkWSjP0M34LAUA1ub0TWhSdKennmIbhW4U0EKDogz8sAf4Z+hEdmGT4yzHMz4xaoS8RmvgipY9e2uQXgHKvOkP3K6EpAS7c8+NjLuev+tJ2IMzLCe64Q32bnn4MDnIaDRwtgMn7K86KAvJ69kOemvR3sBpI3UtzjVLSs5lu+vk516wu3fzczFnDfwKyxmFzmCbIDgopIouo+wjOcKDUvq4Xr9x4+qFG18l/uDLy19LH9f8CyiCeKdPHr27cJeQZIVvd0zkQerEqEHFvUtxF8XA2AAOeOWbPLbLeXJFE5hqdxxG/lDOdmB7vYEf9NqcghYRcPVWCXZMCXQ4giFoU2fmUhOmaWYQv42CaHqFcyLYEv/gA7qqF+Gpl2XJTbFV0rSTD+iYfRkfo4IGwaDFBjhQD1zkipKwh8sDeHbzBKSpQLFgey4Y+PSYHUV29+7y9rbTBRVtBYHAW4ccu2mqtSFcioeCiLus54ZQGjwTOuAkDYONhGzbHwcX/YEfhKxve701wrSxF4EbbhbedQeDi+SrGX9TEFko+TQ4olsDAujtUGhpgcRydIx3dhyZ5EUu+oPxEAybqEi9zBpl1iyz2TJrxc3xOVzDqHDyUBoipQjHLiId0EP4SzooBewBoKBVgkdEct7UHQcBaNuTLf1dnFV8CNh627JNMaCBD5JPANqxZPsYFoQ3dcD/OrTAOhKEzoD7CA77NvzzWBS43bsQ8todQcJdB1y3DBgsES0UA3qzdheiZYPHQvwVubYX9sfM7glPa2zL9jwnQFeFXXB03LvkRywc+Du2x5yhz10b74wdFCqjb2SuucNdu0G4mC3pml6CBiFs2GHohlGhTa4xtSnBGEFcwexx5F8kP1ts2w2cJUR0mMToK+N7roO/1m0f/y5hg+hKuWf7iJgssEeujnNDB8Dt9NagkxXYIHwHx9uU3LtXShLwHCUMiC1RoIg+xL2044uKKAsr0Heisb5KfEM5njN0nZD7NmU++sVbQXZBDjK863phBlTs3gRADL6i3e7dS8IRfkwdBJPAxh6gHq4q/by059lDt0urfRPnErJu4Ichqa6zvW90h7wQ+Oobchc8CuA8G2Cj7wAkBQFyfRBe3Y32CjHMQh90CnQogCfMm9zQ5nLgOKu+PxT0Kk0HOYt4OcWHxsSdJzn8U6WfJRMeCUCftbhBoQ4hHgRa09AAE3V5jAnyKU+kHdieTeFRXlqMKlmljDP45tVbT69cP+URnDHR1HnMnRklT4XCju0+2x+3eXb7S23CptCYWAWF6o/c7l25Yv42shkBWibCLz/oER0E+atybsPG04iii67kIlxsj5AD6GlAmmwKooSRP9JqDm1vjC7oCpE9cQKq5w7xKMDSV/wxeJVK38m4yU7G3TJXfIMKDV3H5e4N2BdZjaxhS0liWujZ7mDPEKGjU2BUYYhcjJ3B/iQJl7sDbsLdAYvs8G7Idp3Btg2O3ruRO3Ej2PkA2MsDd4Tm3iFXqrmIv7sDd7Tl20GPPlG6RD+deygwWHW6wRgfw/Dzoj8eoc4cfq2jQTT/uODYXswIHKQ2GJ/tVTdU8Ao4eU67tv0BqFD01rp9kOW0v1TIJJNgVMwO0ntg6eLFG7eurx+zCTZiZg03gobkBNiM7Hi8pc2MrQcisJu0o0iSRlEoyGswb4Ks6Zw96S+r0P4SYKQaUyijaS68XL+yurx25cbVSyDGvLzyVRBgkvyyHfXhTuEPem1VMEOZ6yKPBjTzj6k6X2pvWMbcJsg9KmWrgS5sNCrQhX0p10q8HaB41I78ICzl3P0TVE6pwJnm2NhQJ3mgv817QdEY3CblNZDf4GJiyckkthGX2FSIWWz8DzO5qcn/Yh8VgaLspN1mM95dDl/9Z3icfu8/jz5NeeoJMpSJFRDGby8QVj5NhBEB05vkQLSsaO3JOXO4boIGXwLq+xoH0RbcQ6GtXrbUPmV/pZgIAVQyFkWHE18YPmn8ypo5Zmjowyd2kDM/ialZ0xMrpA01jfkkRhDjTlJ52QOhmvhC4VtyPjJXH3VCCRpoXjb2cQ+znw/tph+9PX3xo6P3fn8M5vGRZOzH1BVdbEB+qcxYYbqn49zTu49Xk6DnlJAwTEg6scK8ujpQjbzwpGRMaFssG0jG7SJ04Nlxm+Jdl5yYgGSoTAZUZWaDOTTIhMhunGrOxwy50uxJ9UV/B5yu5Czv08ozRNYaZ4pg066X0g83WUTo+z+a/v616QffPfz9Lw9f/9PhW/ePIUWh43iKY+EEtlD3sKg87pG2n2LMRBvt2EUrD1OW4+mUItpbWkR7qkH6Wo7jyYAdbq8kemSJDmLPYGoXIodb+0OaTJJgrKE/2Scy7Lt7od4fT+R+o9DRek5QZRq8C6qeVunzrwqj+UNcMD7/JF5SbHfKFJFYxRTBTQPEejVNU6yomFY6uDCEdhG8EhMHSQ7+XqZnswzUxZRFU1zQUdWUoqNqZMvkD2/kAYgzbvQIQ6ELSrzcyPWwULwMWZvD5O/IyibhKaqXqEoWrXz70+mr33/03gegx5m/L/hBEnOJ2skiZzMfA4IX0PpHK+InRA6Jn+nuF/i7xKAQDITbVhQigjUnRWAmx6pPPRUDQz4Z8WDMjseDu+P30A1D19vhfvk1B/N6RVmwlOlcmIA0vf/Go7fePQZIHOTSdZdYglyCwSerRZfWpowHU1Z65PNUbRoYcjpn9Ic//tP0hw+OWeicHQUjoC/4BV5j6Qs8dNg8iD1Eitf3jdLYRFzKrDIboeBE3Y8Klm9CZ4hH7axzWaDNUAoMBNKI8WPifooGEFa0WYwhyMglMATdG8tPKh3nglfjTR4CFtf44GTygE/pfwcSkb+kH3x4PEL+nXbtSQN47YPPXnr10R9fnL7059g0KB8JPt8iZ2+dzF0jCEXmBlEJblqgKM8HjeQyJiOChmmH5tq5T4VKn2vR4hCnqDh4+lMrUV9EXs2Arxs7r+F8aTyxp55igs/ABPVaqdIeCphKHG4Mo/S7i15W3DRVljJ7v7pw0+IjUCmMwlsmt19SKYlusLHCz+e8R5A3+VNfX/cPlJ2kXBOkAk5saM1TxM1Pu+6IzFJOa5oOT9ykmizaTfPZWrG8HoRWUNw4T5E3VZX/yaIj6dZIsSjZIqbqrSpkUy2U13pCTynuQM8QfWSJNRJF1Z5SPptzHLZRn6WSGnQhoc2Vi2DTf3vp4SefkoElq7NrF5Lk89jrMgZKXfV3MRDnthME4CsLnxHg5IOXJ4n2MtpZKMKdySry/FblCoL8ZggUsIMSRtITsZPlz0Xeb1GkcKdVuJMTM/N3w+N3Mk4v3smgCEKPaen5JubpkcZVzjx5yFNK1ffOU09Re/pWSV7gR3yfCZ8c2Y2pvN+GYKnwSIupYTrCY1b3ZDOBbSq3wRKNA01PlebjxjHyaoI0wMlC1USMss3Ye2TGnVqX4eiQE4RBAk1ebBLwAkd9qWpltgURK9WKibMs5qkFoGH0tuCtScAvvjY1cCe9Tyrw4bys4GPphNkspZYGoRfTvv34uFMYmjgxzd7SYCGdjxR+bpY2lUqSHYp3sq3AJ/5Z3HYDdAWI4SHx+KefnKtl5xmWEJ9KIElMLymdcoDRYMU9RcGG3LhzSliKaqwnxWL+Px9JiNYnEIVoewxZBeLibDgJ6hkAzOw6hmRqAMcCeV9lBGV01F0gsP6gR7FR+ULY8SLYsAAblF6mtE3WZhta+7F4Trt/EQJBByn5xYbIM10ukMYxwNdmHntYVjthxFrx52uqzJkt2TTxgwdyUXGBc9dai+v7GLT81giex5U4wYR/ZQxcEnX7ZQo4F0ycm7h/xp7re8oBgNLK/YPjyT5vGu57qfqLx50uYjBxeOu2dFqvHiJP4FhLsf1XqpMUM0oBzNsxxLIjSWqK2yl1bP0+RCPbwLqbJWyZfyRhwZMRJFqtrC38RGo6FG9crop88w3Vk0CG9paHQZKQxr3HW4+oZ7IuUkw5Ng7lbJDG2MfV/8fujAtATej7X1xavbR2Z+Xijetldmlp5erX7qwuf0VJW758efniuvhau7J0/cry+i3x+eWV6yJr/crytWX5wd8N4EuNnkNhF8U4YruBmRmGjtB7bOh7frcf+EOHVev3qnVGhdlNrqMDonV0dUvBycMxhHJyQrTGBHXK8ciMnyEpIU8pmGucKRCg9B13O2pnASOh16SBRtOGUeBC6SN74ESR09agxHV790b+TmCP+nttVjgHJhGst9A5c63GrDk2xxqDJrPq1xrMqvdb16wmm+s3r0HOxKrApzXXb3bOzJwviOa4QYy2BFLddNROLGFcKYTuwcaZ3VvonKl1zrC9hc6Z2c4Ztuv2ov5C54zV6pxhfQeCa8JXvXOGBbzszHll5C02e7veb01qMIdq32pdsyrMsia1fn1i1NTBxopJ6sytKqsNqqzG6obFLFZnNVYz4J/F6kbdsIwqqxlVo2bUmWVYRt2g3BqzjDqrM+tZHE/XDboDh3VhhFa1c4Z198SvQAxajAPfOVnhpDpziYlaVWZVJrPwtzmx9ImBh/5UkxWzIRul39BsA36pDQ+tBrMarG7iP7VdrqmmwWsI8AJMmcwNjDnWMOaMxu3Ws9dqrDWYYw02ZzRwpLXJ3LVZ1hhYFdaY1NVWQctjKKKYqfOrserVOmDe7MCwWItZFcOq9Y3ZZ9XaXD9Zr1qtsJbdYi1WYRarsAprQVJt0ugbDb1y6ER61Rau+NygwRrXamyub1XsJmtiI9AUrEZcvzvwwwQ4oDDMt3qtyawW/L+2Qbr20AnsZJdNs8HmAN79xlWrCZ/9mtmwq6zKO66y6sSqxAlGlVX7htVQU4zqxFDLsKpR/fpxyFgTyJjEgGsw8ErfrGhYRWbliTWqs3q/OWkOK0bTgFk0zQbst2rlSn1iNIcVhrOBLA0K3IhAb6yB+1XDjW7fmQQJxBg22Rw0y5qGBtrQnqQarPWt6qDO6hOrfqV2u/bstVlWmzT7VuV27dosq1oTo9W3KpOW2o5QwUyThYlVHRp13OZ1IAbX6sxqThp9qznR8coOAn/31ijVQrVyuz40+Njhv6lKoKqYqlafWM2hwaskpz3yXS8CbW8VRA1WY1adzRmzzDJqTN8yUndK72iONa40Jlazb9VvN/pG/docq/Wbk/qVuWevtWBpWvCnqRN8VLxKUppmNr3T8bAlCjVOUcaa0wrFE51jVoU1cbBWfdBkGvaAHokOlxZrMMtiswb8hwOFjexxEhVbrDGx6nDCwV/thAvsJLWpsSYcM3OseRsAVrvWZM2BxaxG36oMLMPCHUGkuo5/1fbIWjS15Fbzdm1oNFiDNei/ubjW7TugtKivPiANq1+15gSKMXvgBFEG5Yahta5Un4VO5yZEq2fV4+RAtXOyB64dOhmGTmyHYlIgV1MAUy6PTgqpvwPq43xbcZoNST55ecTE0IkKLMtUA3iFO9eXri2frBtHPFeGUhwNPKEKp/jDWun63trI6WbIp3OtqUoJ3ZXj7SBpaMJNIjx+nKoaH7mol6EG8TeaeSqWTSrEKFMN9W5Bkawnb7SkVQzzyLJWyF95xYwssA5UeldL0Is04mpsz0afCXM2SFQaRBNdMtK6Ntzc6HTCTqdnls92OoazfG14dXClf3tysbsW/vdvrkdL9tef3TwrjLagJZzFTKfTU9OU60zqeQNjJgDyFHt+tyydQhY4rwSxisC9+XXyJIRW4wPXc/AWUkhcmMOR02ULGci4yNttq+1CC+CcyO+aNIrlgTN0vOj6GoWTas/M7O7umrs10w92ZuD1cCac7KAVxmRHCrahFZBZLkVR4G6NI6dYAAc6F+iuC4xEtc6qdXDamFEU56bOMbuYHbi20Xd7PYdrQo+d4waw7XfHIRiakQnSIHRyut92yXwSbQyzi4RR4N91FAMVtNE5rneqYeC9A+pZZuPYtnE9u/YIlcXBtuDk0iJouSiujAVul6ETmXx1OeYTZqiYv0hpbWkcpitP9W0MTHNMdSJHG5y8bEARjKtAP9r4dz5FBHnDGhHEcbtg/nJl/dpVincycnhd9AKryFR6TLQiyMa+dHWEHr0+Bz5DTQA6kgId6GBR2xPrAV44vB7t6fmEzAwKZEktEkKDM+0zMzOMnq4Y1/MHAUAU2BNnwHbdqA/2snD+udsOnJghupAO7C6EoaJJAmhDCDtOUksUQHT9ANTabY/1QJgAbYRAM+wg2vWDu9iyP44YmHCCsqHt7aEcnqKTEDFAYaEp3QIQBoF9PYe0qvXMj23MaSeSefEDCpk3M8OWieo5drdPzbpezwFYOh54vAx9ZnM7FGnNBOYrIONArQeIAAZWcETbE6d7LAEBde8vsi/duXPz1urynTvsizPYWxFNEJAd1e83cCmq65eiK3P6leh2I3EhosBhhWt11mBV1hxUQb5h1dnsoMYaBv4zGliqlA5+fPPGl5dX71y9ceHC104xYOCvLs6ZNdY04VZpVUwQJ1h107LrZpXBvwr+b9a0WK1r1g2zZs4aZsucMyyzalbNutkw58w5ZpnVdBWjdrFaoVatujmLvUCXcorIRpqN21XrWstssKrVn82ZlyaVOX5SNbjTs9qgCdAzqhOrOTCarGo0jSr8lZ3TLbjCZgcAaZCPVFlNyWx2IW0WONCqYZ00rgvL60t/x8FZVTY7aeFdrt/KW+urS1+7s7S2trK2foqeAfhzZt2uw1KbJHiwWAvWS3QKF3yrcbtptmzLrDP4x9ESyt+2qvHozBqzLLOeXa42rBh5bTTshtliDRwA7AD+1Tcss2k3zDpriBpG3WwaVbM5MCxzzqiZ1VSDNah0lUZ9DIyWV++sXL984xQwqjO4vpwg1bhST2zg2ZwNDChtWThu2CBzQtZj1GAfyDT6X81sff1aA2o07RrsNtPiTTbjBbLqJIbp10GIAR9W1WwpX81+LQcQaXHtSYja6lutSf1K7eso9pjM9a36xJgDzGxNrJqCqK0rLbvGahyjakbt65jar8vUCogg80jW2vLFL69cvXqKMTXYbN+qI0GEYYEctWGDpIMA1WKVSYyieHGcgztuDYRzddYwmn2jnjeKp5dWvn7lNOSlTqvasGfNBoN/1LlVMxqmddUCbGzBeqC0zKxO6matb9TNGGBztGyJBgyrxqABbL5hNqifObM1gcp9tYGKWWdzJoi9kZ4OjLpZZ1Uzd2qqHP6kAwyFD9VBlYZ2tWpRB8yKUQzIZrU6MKpmw8AyUKRhSMjDolctVrVADF+b1K9Zs6zRr+etvnwKOH5oLaTDrDGoG1XWZA2QcaFE0bKutG5blQFsTSCX8fZjtUGLzYGIpAZEdpaEQ3nUdO3GxZWlq6ciEvX0Kd9M0IjWwKiZDVabGLUUvWjm0At8vKgnGm4kRapmY1IDEazV6hsp6Wo1Pr9aZrXfhHPMyod97BTvFAQBFr9G2AlsSQ1OEcJa7dhqmdagas6yullXMBbeZ/D8B7Tgn4i/8fdkVtkiLVab1K5ZLRO6aeRStdXli1eWVp9e/ty0vfp5aTthdhP/ABvRr0oqPQsvAlW5Yej3LLNmzYaSzL9yJgau2MBH1/VTEWtEyceeWx4eVnGbAx1jlgWyaVYzq3AAX61afORypRpE7mzMQFoGxxZSfTXFqNEhljFTYK7vrK1/7ery2p3lr66vnoaLQoypWlcax7PS6W1aj/cHPGG0JjWzQb8nYp8gBBAjKzivJoN/4nWlataA3gJ6zxrAgVQRQ2chLVEYcirxzhBbp2tYZsNsGFXgirGRBqsBO4UsUc2sGWaTtlYOwL6ysnblzs3VG0+vLq+tnY7Jt2bxscyq2HUcbk2wFkbzKhBVsbXryXzWVK4jVauP1LSaT1GU59sTBwVnBGvZQMokyCoqxLDILGuYNfp9G/kcTLUwOaYvzJrjzEYFX0Qrx4/v8tUbXznl9ciGR2bxSGe1WNWs4j/i2qpm1aia1W7FMJuGWTUs04JfwB7A+lYlE2eZDaNmNvtV01oC9q/GGeAKzqbSBaZwzqgbs8acMStBMCt4DbxjiVGYFaCZbNZsZaTX8eRO5+TSmZW1K8unOgBm8XY7adog7ec8C6wXPJpeqU2qkhOrgGSfn/pKMr4+qze/+qR+rYVPXDXYicg1wnW3ike5oEgZg166eXN5aXUJ1WVPw8lWK32rJXpusGoFeKpGv3a7WuGkpDIBVoanNPEbMjAhrmgJsgAEYwD3xYaBONnAl9HaJO+Y4vbmp7ikAYxrJ0kQmidIEPB0imdcZbN9PKSq9Ae+kEGnt5Qq/5t/d+BOMGD4axnjTyqPZKuOoOMV/64TGAN/a2uv0E7JKsq6w5WEIgbUF5nGFjgla2fcvssZHmmS9+RyhhOY5D2xnHYqUcjWeUFthi64n2lrVxnM4V491NtF+RgdmWwNGcX9isKkUrp0gN1OcnNlEh12++Csr61zSuWUI6okv0Hzh2U0QvBaFhrOvSgAmGef11R+1w37xijwdyBeU6GdcVSVpbu+MKHsA/Upw9ge+LuFdopY81G7Yd+B+WqkC/MUH8btFJEok2dt9NSgbsgyPSDyADrc1EL4R2EuOPWAuOCRQ1paIPaUIb+MtYEd9smJlhMUQvZfz795+PPn/+v5n5PPLTPHo9tpiNYsXL+tmrjoKgpDzWsWKiI0FWI6NxBKQOpN+0z5DKouKd6dDXCrYQ5VJTcQXXMVNA9cvcA3+O+VOnDDuz03oMBll92Bg78GI4yQHThkh7MbuJEDmVKbDZvaDmdGFBI71FrsuQHaIGuFUUiuloKow7dWr677FI0b8tf9y5SoVx0HA61mlndiOyR9QRHcO+XQ2g45fix7PdRZKKc8ZUtVPXMmz9m2Ng6lPqrHay1iNA1QGvWBfoJb5GukygpidfmZ7JOk2KHmsBsjhtPKJgagTvICdK3PmwJ65PSgOPc2IKj1INk4RCW/ioVgtOClhXCjd8GOogGgQ+QEISVROVLjVTQeqQ8cOjpMdgA1U51w06SL4EAfPZSlXS53RZ5oIMObzA0M8x4qNvsbMlrCrrNlhra3M/bDvm12yZ+SeNQ5Js+qzpoVs2JabWu2VrXQ97HuluemHUVO4KGnmA3b2EZfnM06OoVJCGq+urK2LsMpQMQVCCihbgK0Mbq1erUIawXPvwbZ+4QzGETESOzzGQLpN0L070QgNUFD1BwHg1I8Ur4vlsLQiUiL3mNsQ9ktm222UYAnlXtmPxqS+yfnXjSDHxSwXC0O3rX4p9kNwwJWVxNEfcw8tvo3ErW/EVf+hj2xw27gjiJs4yDT5XgI72kiUALGMYlAxxtiQEi/4zyKAtKwKxCtQJTaZ4WLPJrCOvgabEM8jNHA7aIy4AzAdR7MI4LQiRYo0IOI7CBbhf4T1iXYuQw7pkW0wC3voMmOiDaW4eSCcsnHgmJ/m6Q2GVZkrodeYu4MqR8tiAVP4+ZZaB6TpE1xqAxemLw7cCsa8CBROqlTPdwKbyYTFvBaHxa5vQEvqMCEW66qFrZS3QWsKwXoqFzsACO2zJWKJ889l9Aa4Ya5+VPBAqmAXpn209TWfK7VdL0y13ysnqQqe0+hZGI9hJs8viRkv2QPMRYsUkrwmw+p/LOkLccxVtbSs5RwnUGW1vFg0NSMO+9GazNwZ0SRf9YoVKmSKVVqlEVJKc6ozkjEZ6xH06yUTgjdB0jEA8N8c4z+u9XYo1ogFcwXcVQ2kjFUNktZwS9XwRKKrxZs6TuR79/hvrEfK7oLKB9QyJRk7Eg+MBlyRQY9odiQAzXgiRru5PHHqsc2wd/peM1KqJYL4+1tiFnie12bR7IMS2bk86WGsDetwkkLBGf7kjyygMpcsiO7SJwfW8g4EMucRbtMBZ55ch+KHpiU+gy4MOZ8QJnxcBeK6Y9cE478aOkrmYrFRbDoGhAeZpzFInpVFkdSlCMRTeOp+4wIZZWMwn7V2bG74D2OIEKxXhTwxhF0YKY4rDLjQOXxYTDCKQWbQroCn4pX8OXrN5avr8cagIX9g8K8FhxVBqfhHJI9QYrCwbZoivNgcVEJ6EMD1yLacj5HtbtMkEBsWnPGCSeMcNUQO2rQOabYw9gx5JFCsNzhNQtxsBzFEZUYVeqATVncgo7oirS6pf2qQ4kQTcY4ymCBizGGShykFiRkQ8fpCS+IoUBpCa1SHF4WWRIA7E26RZmBE/qDicPhn9hOAGYxv9CzR+AHLBFCF69yRX79QrQqlTEgGURGcUE9XQ1PJWrJ212M5tFw9EyZJRgb2Sm0OUS3oRW/Wakk26NbY7IxHE0yLiQi4RpvF5SF8lwjbsT+9rhtb1FxYKh6NNwQ9mSxEetmKROgzj0ydxVrVWZjvMCAGTn9At/0EsQKM+2PYdXEeDAwl3RZubgoMVLS3gQDphiKk0EhLwc4QUPCWHOgeDifZxguhpqK1+Xcc0PuT05wDTvcJJzwXw/W9YQoD4pwku3TKnA7cmVogEU8iLaMtA6NSX4ElX1Fy3GSdvUtinxqX5kIyx0IWgvG9bDhdswGASYmhymtVpVAXQkmV8TBTPLX0gqXbgxtYObocgE2s0hm4c5AK38HT+UCj/WnhJwnJwuAlqJDiZjK2c5HrUAB3VtwAiOIC91iBBWQeBtbtyLhm9cWhjalSj0QitrWK5bKbIM3t9mmMR/E7UhMD2NMj5n2eQ2yKaBVK5UYaLIymuHKTcYWQRZwV9An1o6RUY5GQhZZDgHevh0uUZsUVwVtncVwgWdFzzUQkJTIcFy+SAGB0nQBnOIPnJitjO+X+2wgTnbcnWVxt4Z4PpgDzucn4IGdNOLLnC6Sh95YQqHIK8qUSyfvkraizm7y+1YwwFiHxNCOwfNi1/a+AkghqSeAUO33ptaUXoyPdi1yB4OlcdT3A/dZ3DpqGR8HqvQrAhLyDI0DU+7GoRNdoRiMhYt2t+8YcNsOfK4xTQIh5UhP1/qqod7PjRvc2TNWDz13e/vY2qtk+B8YFJGE98rdAQTHVr0I7tYNWiBj1aH4nEo7QMcMmv2x7dy2yeP6Db0okkoOSyWCauHp5XW8GSnrSxkzEBMAdIzF7krIPXCLxRuojK6q3a5DEg0hSEShUSHe15y/CynEPT90yQSkqMmMVPQrSatukbsRZ27Op45KZ3eVQqeqGLywwBICIRGoT4CHRgUBOeJGErTxCZ6VB5R6pV5WyLTnR3e2Ud9dpWwiCDTun9RFMXS6xraD0lc3cgqbiWqePXF3UFiErD6MOAZO1kSVtc3oA1iqwiatOG/aKWiHNd9w4DiDfoGc45kn90WjIUSxAMa8G+yNINjIIg8YWwBFfZT8H7RnZuIKYif3/TA6eAYdoimTghMbIAOH+YYMpKQi/2YcHw1KlkopFxapRampi8KBc4eauwNrxGmltkon760yW3O6xmWE4xqsVXKJZTxxWqdFvtvarHDzxtq6DubE3lTjS+fNqqHOigrnzkbit8byCHci+OACcpNNMdj5uJASKVathS4B1MCsyM3H0mQhiOfgninw+N7ZUuO49UzayEnyGlwq3GgvJoudMzwWjxEGXW4UM89IhktJGDppnuGbo5bS9T3P6eql3OEOfufK8OeJ/zOQuIFjbNnnlh06xjhwZcK2HwwNm453SuucyZlqLCfmVDUpJH7myX1YnoOEbPgZdYm1FgFXYIXU7DhadAKVGtRpcoOMPXtiuwM0SkIuVzLfB8TlKViBxHHmHxVZdqeD0uziYnv+uSdL0rVwnlwMI+9s8hCcuThvaTgvbuxYVwdFDtIqzCD/8d8h+BBYqaFR7A6QZKvMI+5CMkViKZQpShEviE9FC6wC/khZOtxfWe2YsbuuB0SgQHHvRk7g+so3ybHawDetEtvO2bwtfPJKRD/WhY8o6NUQAPc557pSriKFQZNaQPPXnCUtEZfMkj4pKL4RQ6dAOIPh3fhDgEqnEZzk/DLTYTNAvkSx2HcccNqc6owPnVYhOXBMjeXfrYpSQ1vnZEU1M65vVSpZk+VxC3d8n6KAjQKMA6XME1a6pJcOnRB8RqmlCANUF91i7Z9Qw3emh5AJuthHb2Y2d9WLGHuOEWB8do4S6ON8CoGPkY7hKus4l8UY8psPJyWKZEruwHbivoFCwazN2dZXiaT3tFnFRuW7s80RgRfRASj8B5dxP4p9WBawF/utnX5uLlJOKX1DyrrrHJSlLLiUTX15XHhOqXsOGEnuwTU8dcJXsqidIM+cCiRJc8y/AAXV78kidu5VIXJMcv26tsK85l2eV0rcFQBlEzoNfwNzTDJb7eaKF2ri1fLPBZ3DO5azy+IvlrpdJwzFXdFYgkr8KlYQd9GTLlI3bq6v3Li+VshkuG3qoMs74PkG1Rf8NzKFCn926pFew2aQJlEb84/dBGViEyrrUWbihs7jfWXyrCdNcxS4EztyDM9Bu04xXzKJPv0Yb/JmrvNmFKtq7xiGql5Cbkgtld4ZOSy4WJO/nQVHzOaSHLjbkBAkv2VLbXnL9Xqut4Nb3g3S7f7/hPECWfLI3gMBmyrXxvdmXkTjy3jZYxgcSXUWM5SM2inVJx09pQcF7GXRfCy2h9cyJfuTfyQmX4qody6TQ28NWlPYP+WijPnLICw8FV0TUt+hG5LiQ/KGJ8BVktBHGq/rShXlEqVUuRJS3P1kM0KYK2YkpbHS6XesZSHKcG0L+XYgzypxINI7Y1LQcorzkZ4rMYqv14WVjp+k2SKrWzXWTpyhx9dIPmMz9dCl2SQkBHknLFqvL/C3NjPqO15RfZXdz8aTJzIFo8VS5qOAlX4UyKAS8l2AQzXuLC0AxiGkkzN2wn6G09C/YWQHCcEYyGgpEBoNd9GUSYuLMs2O2cbECBNSmC2Ks4oP8yS2Lor29N0jCsL+hIPllI8xoloS2PFmPP55Al4ZkfyJR1vxRChGqWyessI9J6iK2n3CMzw1f0y7Zdma8jyyIMCQOPPRvTnNBMtgZJeEKEB1qkPaSvx2VWLaXOGFiMhFPChFu0me6tAlwEvOdiF30RMMsHRfTrtUtCufwWGrcvUHvjllGTyrpOBA1fNTLuVQf/5YnUBJ8E4nfQkpNOEd/FaYe/yPuFnAlrCDqKipWvE1oKeksvJKRUGo+UfY5lSIL4GaJe9p4vIknt/b4pmrqLyRwfNiUXuQhtetRfnUCFtzA7xNSyV5seriBRDfyQ5EZ0QiA2foTxz1vSz52sx97AplnCxdEtZmibdGDYn1dwdoj6JNaHjccwZO5JAzW4qPJrPSz5vcA2wSBzVkp5nFT4C4WEKBIytTwpaGomYeiAVyIKyn+6xTBETMA5V6EGE52YXcB+giN3sfJHwsa/3TmoFDXIgbDF757kVFZRgZD8HqG68KHmykmAGaZIYEi56RHJIfOjASVeEknOdf6j7yQWmC1z44XrsMN52uXgb+ZKDkArNm69U58ok9SnqI9jKl5jnKary6pklFYZgXUDDNXQVRaObivrhtrrtDxx9HbdYCESTjjL5MbUAArIMyS78xJ5Wmsh5q6NUnVk1/cp+GBLHRwDSnWDIBDAfPnJKVFXwVtK1dzrEuQMk8+UlcVy3ifwi0wKZzDaciammBhpjzDYxHEc+Wz8H3IM4rEVxZbF4rAlTS8YowR3CPJeBQKAuWThSkfXwVi8NNNtkqkqk9xDht2NpQEHmVtie+2yOgcLSej5XCObChtkDepNLq2Ls4cIuKkuoo8OF+bdrBziSWSxYMg+BaKCUUkCT68e2csQ3UB15/4JgDf6f4zOGbvz1888/TF/8yfe9PFG3k8M0H0++9xVKmDnn49OS+8pZ58AwHmfb8IA7oYOxdQw+MPRiQckTTexM8SaFRiN0but4M7w5MOxKaZFozOqgo+EC1JHXKENxC1cr1bpI7L7XOhrWJ7LY4otDKqZgoUdIor9DuJH0h3iqoPuvvZvTSq1owydIlsx8423wREXkEDqQ1PcWCYRLX+Rw6YQgS+Xk5FeeeG11ETVBmceQ7UKzBMm1mVKfnFFH81q2VS7qZFT4a+yfZhtG74dgbuN7dv69lmFg9UreAVxn59Le7qz/9zfSdAEfKlYCcwF/1x/iIP/OPVKvTmel0ZoqL7d3d3U7HLC3KBjodaKLTwUagTKfTO1tCgx2uEkE+z7Jb3HW2Oh0z3di+Va4eVKuVTmdm6Hru0/bQ6XRmAmfg2CH8Gth7dhVTQvjv2IN4ZFC40xFL1unMbLk7nc4M8KxuF/vrne10zJG3kx7eBTvUgZR8H52ZqVYrcjBiKDQQGIYYxMxQDAC6553PxNDt2XD/q9bZF1mzIv4DQdLm4/1276a941zgeu8tzMcK8Gdes/3gXRWFoUEZz+zAdiPULomNYk6KJrrAKgm7j7Q0KRHwVA922uQvS3EjykgyJFMKVnC5lDLwrMCmv/vV9IPvHv3sPYiz+PO3jn72Xhw0zNNiLIpopcpwNbCUmT2xIzu4FQzaanocGD1zBcssTgfL47W+P5oplFKclVwb1E5PKb+DGRhfGDUmVJlxsSVGhYJCJINaGgyKM+fo2b/T2dr4x/ObX+x0tgDECxudM4VNXT466HU6Z0FIinlY+nyR/KaubX5xsXQO9gM2dn5mx02ehsALsAVVt54PSpXJQqFFc6PwJS5fxaVdiZwhsAaFjIi3UMF0eQHuBrJUwvm6ntQp1fQ7s6qoYmHVlith2gXDweoeYvyNbRhaeDJCHb72wcOPH0zfe+XwtQ8LulJXbK4kteOF0ZcMP6pdTsCUh4f5Lkpqajr3nC6FUQTdkEUTjsfkRQQthtRNTTFMI2e4yKP4KQnuEI6yTSkBUFdJmCKhOi7ARIHRCcBgK5fYZy89mP7bg6SJAG801jtPR1577ydHn/7T4Zu/efTXH09/9j/UZgulPC7OsXtyfwDlK6IGFwZac3c8e6DdMwSzLJkgXrhIBx3w0FQLjteeC1Eo2kwyq93AQXN1G2NU+KBjDEqf3b6D73YG/pRsuy6v9e+mAfcMTZhmy66sr99koA8m3n1QWiKYO701lLY89xyTZlU8XdxNQOqQtK0qgW2VejwkLBa0xhfNLvCwA8nAHrvo0x89mP75xw8//vPRr/98eP/1R399afpv7xRSJgY9B+P18a0AEfwuUQpaMRmtAsB/GxZTv8JQ7Ygu7Ypxl3BIfQrrLmVqctq8ujTyApuuq0lDL3lE6ZA7BTg0KDAcPtl8cTCY9JdMuhDz8NFeTl0BX25d3agw+8zAyuBmuFg4lZ1YqgGyidoXewVUcRw0n8doAxMb9KB79l6Z+R69GSxI7nnXDhJKyeD7oe+E4Nuh6wfwhrJyKWR24DB7K3S8KHb+sOtsMdqCoG0PtZi/ve2Cfw6IWwBlQevL7kZOwCJQx4Jut91gGEJ9N+AnNXRgCpRJU+ONjdlKq8wKR6+9Mv3dTz/7Xy8cvfq7wmaZbcw2mzz5xf+Y/uk/CpubtJBKGNzYOjNFeonePvPkvsIiHjy57/aIYTsARvKZ0qZiggT8HwQX8y4PILKNagrlbjuQy0e9tOUHEX8DHjhC0qM8IepmZqc0dlPpP1Y1w27fGdq3UxGR9QOaysa6Hblb48N/nf4lFeQau8xYFLAtoVQUHemd0ArE3JrGoIF5Qv6CqHziZmlTXJwzn9wSxn5PaMZ+HNeLzzx6/5Ppq6+rc5z+2+8fffg2+98fsSf3tYujvKiT1UTqJMNQCMUEWxU5cGOzUclO2nE9uR/fHIslsuvKekoWOtVwpLEFwpw1/DJtb6+4ITDLFKeeWiIiGRkoX1Yqpc2kGq/rdf0hWTfFeHX8UTyfKYbNW3TRgdJzyEcGKLayjYN1VB2Gz2d7l7a+k0BPWd7tM21bYOxsCtzRgwDll+zIMT1/F24NAl1FrMB7UWxupDBcp50Vt+VThhbb8SV3USyQzntNpjZJdhC3WcqVdZOiho4upk1DVXbD9P5Hh69/8Fi7gcmHHDzExXaI3O7deC8IqsgWFxfinWJuu549GOyJ8cbFFBXP+ZQcVSOxvF/9sWgHYkEBI35egBVZKrcnX4DonUl/s0YKjgZOeXDS3sa5DIomKtOoEQheGa3w87UIReLjtmSOvcDZTkn4SWavbH54B1DaGDpB3I0cIo4tpQakw4jp7wBSvpXQZY/9lpxpnzn3RM/vwi0P76PnO945+MsGtrez0DnzbN+4eL1zBpMdu3ceWj8HIjypyd05gzwhlhF5sAEWOmegMyDkEBKIeNyFzhkKDkfP4BSxASDmArduhF174CxYoq3IjQbO+Ucf/urwzd8CYpI89rN//c6jd+6fm6FcLAibA2LVLHTOkHOuvuNAryBGXOicEY57FIcrogu6JrMw6GaU+0bYOYNyDgi94/fGA6dz5vw5cbXueOdmOEzOAb/K52+73nlai3PE5VOkjYXOGVD5NCiNd4+leu7kfPw2d65v8RmLefYtNXskmxuOI6fXOcNciAyEomEUj505f/i7/zl9811+3iHIHr33wfTT1/7r+V+dmxnFHc+oPcMwZNOk9h8qo2TsnOuNxhH1xp+wDIpaFwNJfmP0EPT4tdA5c/iLtx+9/6+PPvzV9NWPOmcYil/6GEYBw9qxh58+OPrxu4f3Pzr65QuH918//Mkfjt75oHMGOHni6rFYBZodR37XH47gOXGhc8bf3taHqM8BxwhYgFFMzp+jwNraDJJD/ez5lw+//2sxVFhrrHNehxVj57bGUQTEj+ZNX2ItKGhS58x5IrJiHalQJvgJkZxAfI6oISTDEEXLH0AvGA9KmY9cy3MhBRhV5jJwelsQhWvLHqDzI9wsKtb1q9RHssBnLz149KsXjl7+9fRHL7Bz4cj2zj/8+HuHv33r8M2XD1+7/+idb03f/8W5Gcw4N9OvZiMQbzUUIIm/z+vz5iPPn8j/CwZ6eiEcBlLC++APrImtlMxOb7hEudDZAcFTGMMZI7omMYO6P/r9J9P/8X2tsXxkgBcvgy6LsJgT3gs2C2FgQwdAAywOwP2FH01f/OjwDy8cfvBhCldO3wvXbkh3g1YZQBzu/+Tok18//PgH05f+fPjWd/+GrohI5vc0/c8XD3/58fT9P2X0kdpPCnE5JVH54ZtHH/6rRAqVVrQqKSpD0J3+8MHROx8c3n+drVxS0SafEJKPH4nG8lMdOo5I1gAabFA5gMFfnp++8/3DN/742RsfapOE23M8RWBLsSI6LcNNgq2etpujT350+PNfZHQT+Z+nE1xnxFfexfmjn34y/fS1R698e/qzD5lGSMkOIbkjSAeAPE0g5YL+pi+++9m336Wmzs1QkWOrceMTwNo3n3/01396+PHzh799K7cBhVqfemK04Whb6xMDM4vHmNbhG29P//rGqaaFFjiwakhkxZY/RUWy2IGab98//M5fp69+8PmhQB4SCQriRJm+/6fp758/fPet6V9e1YFBpcHa9gSQVGKAYDOnmle1CUv8g39++OmDR3/42amq1BpQ5fU3pm9+8PDjT05VpV6HsT147bPf/NPhG7+cvvrK3xd4j/787w8/+fTw/uvTF+9Pf/iDw5e/nwXC0D0RhIRVDz9+8NlPf/j/xfoCsfgfb2YNjnQNH2cvY1Ongv6uC/v40bffnN7/9akqDHzk0ulaeqoaEIULavzpP6a/f/7vDDk8LOm0yYIcWtU+BuBoJU4JuKgP9T76X9S9OLdPWdUfR0g/f3NC7VzgHHM6Er5kclh515TxcGgDzyZ4LXo8wcNodFr+mkTiwI+4GHKwd376/l9gYnjPEDh5DLvNp0EXgSEq4yl8ZZyiMRxHv/vZZ8+/TK0f/viPhz9+f/rD+4/ee0tlyLUuxgN+HfB3aYJjBaiezfuHS2GYzWxO73/3s7f+ELd/SvDA7RUJyPcefvz8Z2/9IYv9AvY9e4VgPHTzAQ7/lF2CIAu7/H5Ol+dmPDub6T83w2/M52b4JfrcDBdE5IkvlGv8mfaZduD7kXg7HPiBgXI/p816dnCXvzeBwrnVGN2bscxGg4V7YeQMjbEL9vfX3G7gh/52xL5mX3HczhnwNuyFBmimbmN1w9jaabMvWJZVsxo8JRwH2zY4C/mCNWd1qxWeDE84bfYFp+fM9URlhG6bfcGes2dtURAiSrbZF2qztWatytN2/AGUc6pbvdk5nhZgVadn27bNk7q2N7FDo+/u9FHw02ZfqDaqltUVg+UXOq1ArVqrWmLsuM+x4apdbciKIl0Mruk07NocSZK+yPbZln/PCF1yrb4FT0KBseXfQ/XuDcLQTVRXCimGM7gMYE+QGpPtRVgOn0NBBTvYcb02q8yzoesZfYeGaVUqk/48rWKbTeygSBAtzSuu2dsssHsgK9qBv44XFZ3BwB2B06aIRT4G64WKSTCVwNydsrZ2SqxZrYzukW464B8O6h6Jo9rMslqV0b15OU4QO0Coyl4PJ98d2MNR0WqN7pVZfbJbZo26aMtUZDxlZup30DIzuWClzMzA38VkePCYqHDbHjj35iFq845ngAZA2GZdB4SD85hl7Ab2qM3gv/NsB36azUbgDJkVOMNTjUH0zPbZN8Zh5G7vGVw6BxFE7a4DwQR2HcdLtcb2BRCMLT+K/GGbWWatgR1LjODpo3ss9Aduj8MccIpA1LfKrF8ts5GOCJgDj5c+yJXcZx0JZ5ofB3XVrMJXaZ4K7nLUabYq8/A4F4Hr7JHdxXUyK/UGh0m/qjdtmQQuOQCICdJqBHFxpJBihIbrYQRglCa3mVmnkkqD5mwrThKjqlcqCXRGYlCaZ7t9N3JwpKDC5NNqArSxQBmFy2UWDu3BAHUcM5o46HiYT4X16ZktMRMhUJEzifwRTL8pChChBvdHsPtBFAuXRySntKS5a8lXHLYhGAWZBBO5S8xGFdCSA0aPryDmwsloKXvTE912vb4TuBHRIX20AJpxEEJFNPiGPZIHWarZ7vsTJ2g7HvINoh1KRRKHU9IGA2S5pDYhuA6ld+7EZZ75gHvRHqII1mljYGRj4oYuPHzvM38cEX2tJqDK++H5hr+9HcLjRm1EJFaaDqVIBRGBBoE/k248FgryrS5IVYIyVir/kFmKow0T5aqSGolxyyVTmhu6XtGaxd3dtQfdIpwAu8xgtdboXqk0j/oUBqwNBMBoM6L0bkgNC5miCpGdwO3N438NeCsbgL111x+MhxBCZOh6Q/tesVJm1nZQSgBOadGAd/HsRuEkMGgw1KyafnxHAo/VnmiffZ7R8zNJL2sHjh22WecManZC8IzOGSYYWkZ/MAUpBr0WMCHIY0KeR2YIiEfxuQCED30ORbbrOQGaXcOciCy6zzrqzqcDSZDE050MNE+D1oToK4wD+AOOLJU0yalTR/SngiUUGgMt20HMKFj1Ss/ZkVxAkk8qlRNUid7aBPrxg9f29nb7TuAQPZIogxDf58gQODYpps4n92rqBNf2K/hggkGLZPDqpO3iGEL81EXwS/7JrOl4jHGftUFhyGx12cQpW6sAN9OAI7ZO3IwNIa8jIwCl0zZozZNveGPbjdoCEXRkBkNnb0fvkJBuXj976xlnZbORPCs5QcRSE7geeZHhjYdO4HbboEc0HtgBJIQpMFRzxpXBW1SIt7Ba3W+6ZTG0kl6fn6/KrCBlXjtRzWqaitC20ipS2olV3V7iPJ+l5c5lG4QxYcyg8XPe0rgzSsxlzUzxFpJ3yFitxBlfVVuX25KYi/Rxv7VTytgCWsf8lrmv1Y4C2wtHdgD6wYkzWsuKx1WvI2Fo1iVoEz1sZL7CbCY65vSAX4xK85kMgnZvKmUj8UHHEydk6jQVH/E5xJ8ZEkybOUclTndcBM7IsaNitaweHGa1sR2gQX5GJuSIhZ5NjYUEZPsJgqzxnMRS5zGrsiUERJnJb8kYqI3NKey52CZVffpouB6DD2Gpjw561WRUabw+niAL0nvSPYmfWukxx1eKL3DRV5JRl4z4F7im576CxjU63xqzqetGK77ucXnVqdkgvvjEyriRxAFkxiqVfygzq94Y3SslUCJjdk2edC+mvbRGMctGbIo6TJC8JdFI2bh8xo0cEhLfGFK8gNZz8rTWgVdPAU9ctZLYBQuD5graZVWOF26dbhhRSDiSeXC0QxYynlcLp2U9zl05dyq8fXGJz2EhFD5BxUMc2ShJWmoym+TZMhzEaZEK1jnF92oj4ywkZ7pplVtpnFLYcWGVJ0iPdrSZ1dl8cpOxU3KPTtmLG0anoA8crLies3A3S6+/ih26hEOGnMnsh8QQtGMyyRDvm/aYuELZ9wRZSpK/1EmjgWU2BWeuho13kpEfuhHqTQbOwI7ciaOO0RIIJZoX3zEP1so8rPBVPjEtlcluc1l31tZPSfTmH1dCUc/FGGLmE4BwhztJYNhboT8YRw7w0Hg9ryQOIEWW+Q80M41rBitnkRS3SoBg1eo/nG7e+mj51SOXXKTPxMQeP8uSKcm2c890XMnH3DVWfJidwNbHPUhpXFoSgQSt50S2O0hxTPVTkgiNOIq24gObd7ntRvFWSwmeJG0NAGIauRkFjkFwOJam79jglNncRXF0DhdpwrNomX2BLKATxQKxLjJbE/qJWZLAOcXTCCqjCwrjywnGdjTQw6m2ErPNipBRURHwHHyCRNvxerlYwu86+jDqjcQ4sBNxMiTPKDs+0zIXP70llEaToiyJaEqZL8A1zhjZYagWpCt5UgptVTNGLu85Wev8N19BDjrel4ZOz7VZUZkq2B+P7nHFY8F+m+pzdyhuq6e4T1gW3ZzNmnanqGfcKcjTgBxRjDr1qjKg9B1QHPgkr8iWu8cMNEu+deSuZPZgZjOg8xjwOM10W3EPaTFrAom1QT+OTPAgq/lMUGCr1BhKePA7gFPYSjUjhM/61tFbYDPM0Jqp5jQjr3zJlUkPXCKD1lU1a7AnL1qSQT34u+wEbeUZS7RjKqp6yWkIiOkYM8KAG6GhP2fzV0xEHuXNO/nqrRoD8Jfr7dZ2w9mWafHb9fb2dm+7JTP463V1rtrgL9rq+3Wz2thqxMn8kbg316t0LZnK37BnG42qZctUesWea1W3+WN3zju24ziNXiMefMZL9nbN6TlxI8pbtuM4te52KkcMdKs212o2FMcnJ2kXoAMQ7oJvbwUM9MjOpOd3x0CnwNCEG61f2Fvpgc2JdO7gULoS+1ILzFWQ2vrgb0D434x/cr168kuOfhvLsXFzQbx7kHtuUZBzK1jH3w15JGzULiFn384E/9o72ClobMBfGBd6ovUxF5U54RdoP2KvKJTAsdFNmTfMsVs6TKdIHPIL1NziL5LBxN+oLVWgmGQEVLQC3OJg3FQC8Ub2lggFJQGPXrLXcH39AFwnFDYUzeTNAhrL84UAXU/uB/u0zaj6oVpjOPjHbEylBVpj5LiAW9WteNHAJBvxy34wtKNiAQ1vCjEguiCPUIuDBRt4x9IrgP0cKPqu0YW0EPZp+QDZRBqQmTGset8fB1a1TR77yfqKIzyh2ErX91Z9jDL3d3GZEoIzjafdiXNhvIfOUmZm2E23u3KJNNbC2KYYHMsWQoaasmQzTIbFcCpMHDb91bcOv/Pq0Sc/YvwGETLkrYSfFzNjIis9zXAVQywXpi9+e/rezwtlNlsBU+LCw7/88uHHrx/94OWjH/y5UGa1WqUxhxlHb98/+tWrRy+8XyiDg7J6lVI/+cn0wUeH7//s6Lc/xuJ1q86jNxeO3vnJZ//8NqbO1mex+PT97yaTqKujf/3B0csvUQvVOpUVU6TilQq0ixaWGPJuHIDIW4TMygr4EEeDIKDBYzcQi3UyX3bujdxgj38M7D1/HF2Gbal7ngFnQ8XI3injU2yZVMbA46XmrYGTOzAvF/uBfLxx+ggtxN4RlDZ4RVMmgUm6+C0roEOBJ/SwxqIm5HGP3xC9ThhUClcW0qmIHkwZ8DGM4AXIjnJmgjMvcBqNm8/cpp1mR/xlUIyhx3ciRy/YmFDIjPyVtRs8/GvpNMPi2AruQ7RRde2gJ4fUc4GQS1DEB4IWY5fCB/MqcHvOroMXfF4RPelA7CuvV9TqQaxAyCzFayiSyBN6jKulrFaGFEsC6rhq325PWLOTEx+wQALjaW58tHIJvGxgpQMymgY4yLbRTJz3gA98hTInqmKhoC73+VtWlhyS5RpyE2mkD2whQS9kFEicvZw8lU6Yf6ObFglxd7iTA3CoHEc1g0qmjV5uCwUtER1HkNV2AQ3Q9Wy711uGnZ721CdNbLEcidPi+JMY88zrpkyrqTTEDkLr9cQBAA4RcNLkDkH4zVGWg7zUxJ4wBJKIeGPa0mloUQDzLrRcOXztg89eevXhxw8efvz8o5c+BItPaUOkMD78YbWg+9SADlIbyg4CcBl8gXNMRSgUoitG1GMUwWr0SMgBOvYRLJxUM1HQZcceoQffIHQuD3w7Ku440UV/OAJOGQ/ZIjRSMonNf9oeadGvbdIRYgvsmh31TbxLl+n39sD3gyLWBty7ACIA19u5iF40Vp1uVCyZeGViZ2EQJTbDilatwr80lA783Yvc1TB143o0fe4eqBz3XuW/u4470MqwGTnakrr5BfieegqhZXb77qDHaT3vlHwRXaT4roo1NQ9z5wSr4FNJnXWiY1kbjqoosNH/tVLiH2QJ6ZgDXxiklxnN1RS5wgD2orjP/cm0YxCBW9E7oPrWc+6p/jUFQvjj0cnkF+6iKZdSgEk0rLNi0meFMyDsjp2j6YmK2JnYKKZp0pzJcSM2VIZWpU8CMWWQp2mm89iO6qATF4r7PrsI6xU4HnQgop/qGwdMKeSuwSJ8i4CpOvfJWlRYCO3owZVVHSzIOFyMe6giflj41QJHXyY25oRLEXf1pSSchyZj9JOtxT65E9s8LgE3DL4+8tAOnfTmTkGGFnsEZOfwX771/7D35s2RJNl94FeJ4tZWREwlEkcd3Z3VqDR0FbobnDogADUHAQwqgAwAwUpkJjMSdQyQZtTyGkoUtZRpKXKMWmpkpEQz7Q4lLZeUeOx+F2m6e/gXv8Lau9yfH5EJdPdQKzON2XQhIzz89ufv/D2IF/qL/0ixr1/88FeJUKE8A0c+dQ4eg2WYQ7cxOIbw9ncIlWF7dtwvJk8ttpg74i4l3zYP9pMOQFHbOTBAfx9D3SXhN+eaqSNkAlkquhScVTVdyVu2s9j5BZjvVrKyfPe9u+/fuX/3vTzcIMhmbg3fBLxKMZ5UR317E/Yr77jgMSF8XyLBTedKTJwOX2OALi+Sx4f1o6MXdTn+BKSE02oweTY57iQpsQ+f/eDf//TP/s3f/vIPv/hD4LipMOJ/oFCxNpmMq0P64Ke/8luf/dav0aJ+9k9/77Pf+t2UkRpME4/LPn6mP6B2vvi3f/W3v/9H3AI2UJzX5fi7xfngsBhSeZIyoOp/9Cdpi+G1iKhvl0fjcrL+dtQfjsutcgT9x+C+L37045/++I9SRsXn2fJuUGF7YK8gggPh2S8vQTYIjhH849/97B/9B5oMyAhB84e7i/7cn8sboQFGlmnkLRK+5RVSSIfwGAG9gH0jaD6HphKUv8+gvrx5AYWR3Zom/KNX9idF8jDBQd3GrBb/5Qf/LJ3evHC5PdzDxWGd2a/yfPqylYS1gKEFK7L0GvsTZ0Hxe8ODJjQhshL0YYTxoVjN3C3tj9YW5DEj+krIxXIZXKd8mnz+f/zopeRnp+MmDfA+oUE7ENxi1TLnjX7zDPAvr59WpfT5H/7xF3/wjylU9ad/+m8+/5VfgzPMW2IMIpIHvzMGCkKy6Uoe7yu36XBxXCQgN2yP3Bq+eYpmoTpDNqhWd0uLOCJFigzsHJU1jA9ZlgxbwNBxAFLT72dLDpTdcIJ4TFzBuOydH5VZVp+ftegZktX6/Cy5nTCUCfCG3zBwdAvJsqLaVN2Hq7bTBm6c+/RA5+kGzaXfy+R2ssw9lYslB1TReiIqKfxqXw3icFwWr/DtPrC+EO5ChFcQ+uCDXap+HzHh6on+TezU4mLyoi5ROXNcvimZtWrBgwEowqszwKCE16SSOSqTaoC/WdM1PDZAS8AKIWkwVEOzb3bqHvCzh9AJ+nthQcECTpLzGqHTwCmWT6epjtirVfE7EW6Laufft28rGB6s6/YqruBteyXS2u9i+X2131zIJfz4oV5YnHYPSIsYQurK7WTZeyupQaDUAvfbLQFLJVw9LVs56O1DVbQHzOrxY6rxG4mbYoTwXaWmD7kmbG+fUJFMK6ur7ttbt6idD6Uheu4knnA+WLW1PdCJe+233Gf1ljasfW2ZW2JweQfbApa/XMBV9BNZ2AQkwWYDl3GnObtDpIjz3ox0cTH5uOr3cYfDgg2Pk8lpVaNRG8cMFGJymhTJqHpb9pN+eTzB5knXloxZtmtTdXz+d93OLCTL+1pOXGqFwwcSY6+fgJy4dJQaZ+TIOnPJJb6rLWFQ9zk6Rw2PLeOMbHyo9Ha8qQIcfmEliEzVExIcx+Vg35UR8N1M+VdhINIFy0Tjw2SFgKftOYwiENOhhrOIX6MhAliW1YfELsxs3BXy7G1ypUtqltYAxq21BiYxHa0MIYteUJ/tNTZVy6+WLCwHC8hVWbw2HP/xcLxeAJwc/IwIwu5Yk1WzXYkqJl1gZtxn09Hbl8hiuUmlYHLRWa5NxTfQtL8+4JTh+IyYpoZiUsjNiDT1NzqYQwGw6wmOVza60nMzQB0m51gbVGeIrY1vMifLmf5Eg9U53CwI6byvQ9EyckqMxnZfbWSt3sibVFc6o5V/mK24H2WeQFWYoceMSvGqCYDECjaLZK6bmCOYMao4fXne9z50yQKzHfUEcmaSJHY+KbPUxsCnLfLtCQQLDSZqAN49XFHNakQoULNoyh9Z9SxsQyMT3LwwPDrhJib/E+DEGrmA5V/yHfQkm/Szf//rqZoHKmVTd+DP2GyQ/jbIFcp6EBp+kDYp1EUrZiWmcpbHYGtmnXO/+P47/3WjTpqYseOi3wfXJdCN2vXwW56nuHYzsUmduZsOXaurpYiT1Fn1BaQQJ5ExqoCoBk5bpVJf+TNFbZi5tliftGSh+tvmZIXdw++pdMvdFLSLU+1raeF98XhI7ROISTJEns9pVKjk8506vtMgq+Hd4ubcwVoCaoFn/L+BZkfOmafbYCkZ3AtYPEbdRcU/GZsUP240XkkmwdVVkv9/+it/AOK/92oZX/3ZH6JmAICk4x+/Id1B7GPwzWS9Qh5T22AvfXVLOegBJO0ceV7T8PSz3/jLz/7gL7l//OYxS9OsuYI36GbBz5NuUMXnP/p1rkIXhNxzMeUnmGF+/L9/8cNfNV+6ys85AjyoHjNQjsmWMgZszAulsyCy4Rqfw9/a1lpLyZgqW9fkJG4Aq+xzBLzBGeczAn9i1jxlmqZe5WFz6KAAogqViPeJ4tDYEGJNb26/RCuxKpK1VKPdgvY9w/aNaB23bqmPPd+hfeqyZHLpJunn/xEwHD/7rf/8t7/2T7744a8SyGVK26VDnTQAycDREewjYZESBGNy88KxhLvf5FNk+GjH0Gc/+Zvf/9t//S9/8p9+mzRHVAtdGo4uGisShkkThQvjhT3lidRWpH7xDsV/LgOe0+DNLj/hODp2uzfVYKvA/ET8aTd5CUTkp7/yB1/89m8kNy8yp6ZFKYZI8GDP/7h6W/ay5Xz6Pyve1mwD+dhdOnHNWLXOGTTn3eSlxhQKFH+UMA1tYNNkMXgtrVGdoBX8lz/67C/+4xd/+Mc02S9lZXUH2HT6dbXN1l1qW0y1yCD98H9ByKkfffZrfxzpFHTrJSFRNtYtyZmnyWf/4ZfRFoyEp7E8EjFV/OaFXswpLLJ6Rntjmvz0z/5QPYVNWU+Tz/7z/3XzgjcLs3eItk8Tifjy3LtUn8E2uc8JrcBkSIRgmOYMoD9rq9xmSgHepvXkyRAkLd6gBHn4k7/87egJVB/wGZQlQMpNp+6LH/4q1UK2dm/rsnNfM1U9s0TVAfRH7PcS3YnKATqRBfbTwHsl1/4DcZW74qpDxwHj7QFeGYanYneCl5//8z//7Nf+OLnt7xPqaU78+5//4Ke//C+S//KDf+aX4nHk05e5B0bODgY2BU8weYbg33DmrG9TlZhPyK2ybaBE5Bt7C0oenEFPbOX6HJvt1zX8WtIxRjlVAVlaS8ejgW4I9364vLTvwUzOm1g/ngzNQ5qYrKFH7PLKgOzZYTGZ9Ev2m8zyvF0PQciGpLQtcvyj1ByYoherAlfSpEvv8LgtJR31K4WVzi0liZ8/U9IZBPi1+gW85UTVVuQg0GHTWai6iX2E7IasVi60d1exymYpIncx4r2l6vqkB8QrJ8xoaQNwbOrzQOvhDgydgT22BJ+B2swrOi5f692JPNmHq6yyNsUwV4Jf7KGuOuyBdz2+vHkBT+mWsd/h+fe945x9RETGZISDTdMR1wrLFSnnZOaIcshyAWX9QuizzIWEi0YGPyzKDs1SOMG7Jywmfs6036bBiIh12q56paeKpeFQR5Hz8cauDrgk611NdsGdFcAl0Vu730/39812OZPEKHfu5fIJqRN38RUaju/Dzvzs137w+W/+47/76x8s/9df/od3/+6vf5PEIXyKDuPVuJ6k+zxBwdcIfPp3f/2Dlf/6y//wjvkan5K/+tFw0Ev3c7dnJFxdXibmV9jPlKBeoZY+pNYdjnspecr++h98/u9/B/tWjM/KsdTesL6Rky0NUcIgFg8UZVLyg36pJQepgmmb87nlB6ALeT5z5yVUKtgrx+6+Z+oO/tKrUcrdtb6okdc5aLjBOQRzjS85Jk9doaH5serkpVvZ+/fvLun/Ketn8iH2OJJ6SANY/+2P/urz3//hT/7ytz//we9+8X/+5k/+8rc1irafCZLFno6RKC8vta6BX/8D0MF25kpL4khN3tO8x6HLrWQybCV0vzRcOK0E7pZO7KppJb/ktu9cwdwM3DANF+oFn/9OQAOnSQdTdk1nZN3DeyuaZQ/xachp+cXWk23s02YxLs7qDDDCUclEPc0pUx35XT6Yl6cvSyWTBrSfJreTDJvqJmkX/liFR+UAvGBebG2ADWQ4ADdxchVF/Qn4qZ6Vk1OY7nTz+fZOalKCd5KLJOULZGEH0lN2klQlyFyEzJipybYCmJMd3z0BNREyJ9dIBDg79x9vSvMWOpI1JUQEXaucZvLQ7zo5XiT+pQYdJsc9zMorZnlLTN7jOv6GDE5E13x4Xr/zNM1BsjInATzuLkOYWtjZtptCChXV3PnVVSyRK2XQvLRewadGC+wN12MqKOcGpUCZkdjoQUNtZvLQPdjJfpRwKiOwRMQ66LORoF+OTrQJFFVEHt0rt4ZvDJmfzZTmV9E/+FoKjwsMt0com4RlApGHi0z1YNA1ao0IbcYEN1D/iebPxKs8mO9nOt99M7+yZi2dkS0ntX2hRXlAmaDo6NJwAyVgaOCgiTAWDnde4ppG5Cxm3FZhIxjg61pRnElUwT80OepBzFfU7SXmdG8ly/fQPWqqe9emEMXYuPvV0SvTJTVzzucoasz7+AK3x8KCuwCJ2xGURq5W0+3bM2vi6/lnP8sXdtt7/XEnW1lAOZJ4eJzsOoxdS3NtLZcNafksCzoj63hG5H0JTmH1IVmRXMN1llJEbZrn4gRDPZm/4RU9584DuYzLaLkrFDHptZM04zBa27dPypr3BN3JejXZEt43tnCt8b/CdXgBM6vuROpCEG4DIrxpBAQzxb7e8BUNXj46avp8DJ6JL7aecKwdaV1ebD3JgEf4qD88zHYjXI/1ytwHHotwPGPsU+66uWCKNdHiFak1Uw5etSHNGjhHGPMoPu0N3wxgcUjIxzE18Lepl5QIhUayIKTTBf6WaWC3De7Vj0BO7HbRMdVg/qdT5Lhe6k7gQpt9FJw/mL5x+Xr4Sk0f5O1uIVjGTPZkNgNCGQnmsx7zGY9pSAImxSH6mxWHkOG4OJxP9CJqI/gOJrYuJ7wuzjYzEaVhOd8ngyEaTI/od4zDZLzFtJVwWCR/yv3JA3cPS+x0JHcupMdMV2xjNdelCV9jXTeCuiy5ZZqJoaow5+3J8OSkX2apA/2QtqL98rk2JQpG2DV+rdJZNauCOYMv5NDD5Dt4jsLUV6k2s86mqbjzfIqs3QWfH9bl+LUJZN+C0LBSHmauPhKDl52v2kP6I3P43KuU08ZCE3QMuDB1N3Ia2K+lNxzArRT2yh20jwyBzCMAy5TtM0SFoKQGAN6DlPfToj5tJTbRLwgJoJhJgVh2jsbvRpMhzLn5DPPetkx+5xanjG3ZxLZuFcf14mg8PKtq2ommHs6c6xYeFZNTpxR0n/m47bLsmdLt9mI9Plo8Go7LxV75egGMLMUYQ9ngk/Yvuo3xEvSe4KTgBNetZDQeAt2kh2zP9Z5iUe/Z5nhISa1fF/2Kq5QE1l7/Rv1zcCsUjQIuBvAKfb+D6083d7578GT98SfrW0lR0+9WQt895suolZyV45OSWnwxokeMzi7m6OgMYbu8ISgleu13gI79Fr1sUfBAPWc40ZE8ff54fbvpQ7tMdfxrUB8+Pybl8TO9PWZUhOGCMiA54Ztrn6wfbG/8wnqymtxZMgf/6drOo08Ptta3XzzZ2cZIrDeIcNhKwKiKiZZBwO8kK/fuoWIqopVCcvbzoB4x2+BcwnC/TG5oPy+0ScANCbeD4BSxA4jVYGl4f2nJrYqTOHv1SCLnJlUbbSuTs921UVwxvztndiYEN4rkdvObrzr5zbny9GKaPmB9FZZ9wBwcdpWhZb0eD0flgHq8/W5wtA0EjrvCOFqudyinqed33Tbt4BrYMDsefwa0hyi+Uhgcnp0QG8hZCc/cXgvTOr8jPfouO0vKK2S18X2L2AOT6xsftvUz6GWmHisbns7QDs5PIOqy9nDfiYQTCshD+HZZvIJhMNNiZhVLIStdZ+ycoUWgG1JN+7QwBQIXTo5bjhFd+cYor0yFdTnhl3hUMD7naDg4rsZnAJHUFHorMfpTz4GRt5ap/sRUr5wRvT11NDw7q4y2h5fPGb/ZW/xHG08tDdB+R5sFmzSao25XaDrValhoSP7DO9AnLLhHIhhMVH/eSmSn7fOusbPAXajLYDg6H7k3/vItCb/2k3O8ZDw/ZASZGp7XGO7UPFJHArtIeK/Dkvaro0mNpsHgPsukcmm75QRj2+2uhVEaO/C88nXOcxpfUdc34sIeStM5VDFk1IP26LzfR0OGCIUd717OeGyqfMs7SurwQpAEb2vXBtK0LEBb4C6s7TgG6C701ZeFyZeF+hJ6Rg3Igct2xWmGiJk0hYGf9W7V28fZt0gjdl0gq70JC4iuCe5yu+xYZcd9Su20Go4DNwOTOXW2tzVXVPWEucg6Y5njo3dr0oOqVw4mhGqRpmZWeXtAXARQzO1ykmHsD83tq/IdqkhEFaUq5Hf7OYGEoWtIEI1Ce9ZZKvDnbCVcG8aKePVKIS+w7iIRrQLNHp4srL/bHhGvCpqZi6n5zux8dGNxv2Y37E5iVRXJLr2QJ/uyLz4aDvtlMcjbvzisBhl6bqVwDb0k/8zk5sWr8h0DQCy1kvfBDfHFaFSOHxV1mUGAs3VtLyYd6bTxyoS+gHvYU5iJDi6FLF+XhE4wNnS7gC+wbyJc6Rv0kcXdaiLQ1AvjudxKluT0gQ7Ov2LM1ri8TLLF7+3t9W7fXGxDNZm8Ms48XazYTNutW4kpox1nMcLdKQlPTUMd5127Ghz1z0F4Nc0p5yGB9+m2J8MnkBi5fDJ8w7MrIGyxGkwV7RpsdlnRSg7dqTpsF6jOW2olh221CHmyYAsVtlDhFIqfQgYnjBxARYK1zduzaJMhuhXYtMl43UqKPoSv1S02NLekQdNM0e8P32w6D0FXfVRMiv7wxPDwJmaAKQYH9c0gIG5DoMwA7YUeyowFsovh7r3shlctY4uIq5n7Nof9FhlgZjzFHcIvCJPWiJV0zYDbx9WALzXoCF1e0qy5UMwA692lfadyLGqa6LaRyjQQvPi9ZImgPvMhJQypgMd1ANvIvoWan0QS2XxDO5VMCBPll+Yso/MNhyswKhzBRJpt1sXuV728SzBk4OKHrdvb9PIyeTkjTssNmzAteFeM4PWvRpoOrwK54Tu681BUxaqZd922eQYTT1p5FTelCuroNi5q6W1s0T8x3aZRsba16uWkaoXluLz0e3klCoi5+WTk4bR3r16J03FJYBTXbdrrgZ9451zdRuB+iOqOW7ecxx+uJpOhvSrhZrlBRA5ji4QyGAc09S53P+M36Ju3qp1MSfFCcVOqCnT6ilah4odMJV5ckaNs2XW+249Xejw2uHxSJ/MYmYn1of5FvoCQdUVOeZ5kv6Bealemab9hU/DGsK11TdqLbleHLLEnsLtnc926f7cemuVcSArDf9jL3NHAZfHABxb/ww0kYnDH0riWjjq0dybE43XkKqWLkx39O3yfut7/0CoeE2Ylu21+0656MFXpYIgqV0ArBi9+iiFrBTGJfO+gm0f1/bL31JD4BoOAnKqOnJtIRe9QhUezooZu0FJoWuQCaBt0jrAkt9EJeyhFZEQUqxErGC4LbVjTCARzXO1DHbiX+z2g+I9rV7RsO4KxIteuYOXePanCkG6InZU8RAZ8IXTz5uChQFWEtFep1USvEkEYs2gHKoiDYzaUfJrbu031q91uk0rbqHD2WVkHX+IrEm0zfRNi7+TKRFmPUHCsfXnqSODojx6BRkRwQhmaQQk0KmqA+KxPh28Gm2TWMvAtxPZite4xYg1bxiyvc1qkHRK7MlsxgG0k37DN6ka/oXujww9n32iihPaIq3ipixY/kzctfc/kCAcIVLCjb7tW0jvHxI0Deiy/Wsaj3W5LJT9K0HxHU2kcieIUcuPuHhL4oKzhbBRNb7ezGzLpt24BJL7DijU2biJcEx2vOq8bJqzVME657Di4MWCrdgw0bcEzU0wYQatjjw2IKIDCRY/o7xb7TwgAW4vx1egJY9V55FvUCZq7V3oCq4nomAJtV72gXrCuoqOD3NEtkeY3j/hJj8T0JoIh6Yn5oLdm+yHbaEytcwv1gLWVbITcoARDHkZTIRPOs7xlOwnij2WKpcdGqSEafqvlkBUVu3DHN+qRdAJUgoYQjJtbdkmMaE8wuK7TdIsXE9XZ4gQWSKgCkx6rnFRzJbrillVPGjm45cjLLdEydtihgyVAUTVK1PdpUa/pKbQlwdZAyrF6UIzq02FQIpAmuU7SpDJQAhbw7x8S7oR6zrIGJZ2kWRfvAMVwsdOifv6GYClbCYrgmiPrlf1yUmIHIJpsX6E8NNkDBkrySCwh4DmgCrWCcOrMAnpKgG9us71hmj+Q2rj0A1CqepY4x2r4kePUL44gcLyM384NE44HZGZ4rKPhKJ0YMvoEc1vVhBjHnqRhtEU1QLP7AfH/B8SwpG7cNQlCoJciQYekCblA7G8WHljYAJ0ANmsd6g1U6cZgUoKNB0UqE+xD4X23biU33CXH67CVKPkLPON2uVUOQ7IRRToqSEUCWRFFSWEgZdEobIwgyDk8tfod2Yxxbv3+acFMpiWPdRVlKv53eD7RnSLe9por5IS80fJI+7IcM7ebaysq3pGJqF+dVRO949y9xOWs3w2M0X8ofNnDZOXefZyEeCViFVVVuNLFQ+4OzWbj7NA5OyCbkbN/TW741bCTcB/F3FZytiLrj7hbwSdoibVRI6Zus7JkRQb9CNXgvsjnjolcTAQqqZwkI7ngoT3pHprVvMwIF6727jXZv1vJ8Pi4Lid4Qp3Pu11r1hBS47nkZFwJDsge6O3iuJRDTbVjAW7oQ4ro41+3bklPkKvAWRDiO28uxGZoFITY79XY4Owti3MmjMOrwXDy7WrQ49BoZwqZHZs9i759h29+dza5Jj2hltmLuT9lDdVqA+ANZX4ybCLZafG55R3t5YBcoU+/MMeCOV/LS0smjjtRfmxZWp8WK/fupzkzV5nnPpaxLpEjbaX1PM/zdq86AatOelq+TXPqJM+NaLyvuuQ8uNQD1pXq7HrOWbdiIulPnKVS3wfbP7q9C9raBeoRlyKkjRqhQvinQwuVvpTfouaLlLPxFkFXe3kJ+ltocRbFgMEcvMHRmBOiBrjqTEPHMcZyr/ej7KkQtZbR/Y9cdlw1wheO8ZxEb7mid1YNFvG/C8Q5e+6TVb2x+fqu6744KCeONxtA9FXj8lsUQi2ebIsQeIfumNphrTeQJDKL38u6nd1i4ftLCx/s2z8X9i+WWveXp/Im7+7ttfPbVyl4c9E4wI1LcojZLAhD0pi209Oy6NNlT/sY/qJjhJmyXi/jf1coQpnvZnaOAp35GkwV1Ar8FE1calrFxf6UQF5P8Z+H+K+BvgTl0h1kZOg1nH+sFn4iCaD5xte4uXi+yBZLT4ERW/ze7t5er71vzLT4Kn8QYyiwV8WkxK4DQ/8uwxgZL5y9HGAsGRk48ChiKQ3mQ8NmCoZv2/RM07GuesPQFRL7hablxcu9vcWbiyct9EIwED1sY6DJc5qwU+U3gXPLTYBNQ6wZqlq9N7PF78Fm2ecdc4A76M7yVOYQekzT62wfFMzwHYCp84nGlT9AR948bIj7z1NKnT8kDX+seMB/wxJgT3AtHgJ2mfz4cDW5f+/enXuqL5j+LVLtDZy5y0u7L2mbBMPA3edxrjC0TpIuQhww/N2yGwSKyzZp4mILOSescoWQjVZCM6w9LjFEBm+hySnen+N+G1Fz629Xk1Oc9uQ2dCNvagmynuHWfj6uTqpBduH0z22Nw6izl/BRZ3Hx5gWUnXZuXkDp6cu8PcRK5ra1Raik3CTq2U9akNzzdDgG3wN9tFA7QwSPd157Yf92nnU7nWx3eeGD/V0gXxdLrbvTHIhYu3xbHmWmLoyhiS0v1Qtcm1lefLS7vI97h69/erayD/W8v0RmJeowGi3JfMQPZMPon6ur7KMD9bKobfYP7pxWcnfpjrN94mvSMfXQ6nScfkhkWPMFBbl83wzHPf+OIne5j95N4CKs0ZkfEfyqwQlc1+u/dA7K7C/r8H8OuLavru34D75Cc7z+6bvq+J1b7nxS9Z1yJQygBZqj01ZS1TvDV+UAtPmvysHc67YcV6/Lb6KngmkuozmycSIYONED3hK3Kb3uwG49xq15Z2Waq5/3705zddeSFndSbvLygMYeNWDp2jJQD+xoNuNu4juVvs60nzlvJ0eh4twEtPvPLSu3mrwfPARQnJX3aefeupUs7q4t/ALcA0z2uUF8A+MLHt9Y3N3be7u0tLC393b5eG/v7XvHbqEGd3OCT8hk23qu2qihUVs3W76vxWPyLiEdlllFU1cLK2gld1acc/eSl+7mBbxuT4YsCRC7D3QOPNX8xy8b3eXp1j7m83DkDwIS7w7HZJ80bvg3L5xBreRBe+ipH40JMBVKc0D79/YGqRcI0EqO+8VJJ0nfvE1FeY+Bn25ogKqOPN2JffZiBfkbOuf2m9z31Z/rqO/uYxVdsLiYPO9Ttut6UvT75IyTFINeclYMgDrRlZccFYOkngBmPdAhAK6v4KNqUhX9RNZeUnACkj1Il/7g7XTSwvH5u+JUxqfIi29AwXV9/Tsb2xDf4E8TSfa8gGC+mxFKkTP/ZpWRlhjREZN9BweRiZ88i6HU/PhHX/yvv/7Z7/zeZ3/661/8q3/4+e/+xk/+6s8//xf/6vP/7Qd/99e/9dM//Yuf/M3/+8U//5O//Y1/8sXf/Piz3/mbn/zVH3mcj1Ymvy7HQC+9E6xw8wxGAvXogY/FTje/GhLe7YJh6qjTb5yR5yH3Q4Zq2wYYQ7gJMrgI7HO6GEydXqURAmu+NG1pCI2r0p+Pzo+PAZMP8rXZa51OuKVLGpxP5mpVZgtG5F3TGZqbwrpXTN0NWn/y6G9cKDaA0HB8umwt6dpiELVGmE09kDSm0pPp7EAekCgm7jr0qjGG7b+LB1XRu0hAVcsc3/dsSJRIaOYK9m/lzA2doiGiQ7NqKyVGCykGLGN8vpzzIk+bmTfA+D4fLcD5r33W7aO1R998sXnw6PnzJ4+ff/uZjoPjUDhMGtyj+kYojnmxdJonviJXBPY+vJ6S1eQuQseuyD8PdJkn1XE5oayx95JvJPcZKytkY4D6f4TD3IJRZhdJ7xASARSDuqAS0xZmyKOV7h0SHUgfba2v7awnO2sfPVlPNj5Onj3fSZCqbic0a0axWifZYYXJLpKd9e/sJJtbG0/Xtr6bfHP9u7RHD4pJsvFsZx0iK6GaZy+ePMkdhftJiVjOhxBvADDIWbq9/mT90Y75/OOt50/Ddr/96frWeiKNryZdp9LR+HxQetU+Xn+yvrM+szpp8kO/PnPAdIUbz7bXt3ZgeM/DCr+19uTF+naSdVtJ1x2wOKqI140XBSZVyMQCONKr0g+MUIuYZbGEG7xBOHSHCc1JSd67XDX4wPKIu13GchMSjV88xGqUL8C4nIzfrR1PwJmBM/5hQ1OPTMNJfocQAK80Rj4uS3t8PsiwXo9+4Qs7aqj3tn8UA/qNLQUpPbTje3FS2lptHNFGzyr/vTlWof/ooYR5yfch/p+8gSgPEjyURIuwY3Cqcyoi9mDr7CuRjAVCntlOoAYFP4GFsc+1Jl+VjiutPRGcWrl1i5prm0MCnqX8961bMnjM1ITl6AHmJcXNDN06oAH2UJr+II9mpeKKblsCppI72Iq9fEwUo9QD2Yi7CV+acCVnGsNpUSqho9PzwauOU0l9fligcl2GBJlPFcN/WNTl/bspH4wOjuPDSDfQ/bLHTjLWcdpxBuOdHh7b6LFsOBhmMJBXFYq0EuxHx2E6/Ex5ULAtXhm5jqTRZgmvWOzgGMh0LtQCtqgejrkXqHbV5dFyqefpw1W7+Ipc+PV5PueYLtnK4YLXgxBzGRy8i8TM5iHpUWhBO7Y1zkcPU4UHkLehuSOnQcCh3Uwd9Dbk/ePtnKWWGtGMraM64ozRtYj0DIgAgmfMMHr0ytcVJPseHA+ZK5FcfMM3NQRNr1I08+7i3t5h1u2s907WLtd7J9XzbfgH/l/me3uLi60khb8ZcFWKP9/cunw+KseFlMEfutB2cVafD04+ova41E/+029+/nt/+Pn//U9/+m9/8Nnv/4lX6cfVuDwevr38+G31fFsq5ode0Uen4+FZefloDP39tCx6/bKu6aF8SL/0d/ikOj/TBarzM7fXx8W44gL0A1/vRxmjXlkfjavDEqLXH+OEZ8WJgN5BELsNvWaJClN5oa8SAoWcVUfjoTxcJRA7RLH9f378xb/7U/DChk6tg6/deDiAbpHUiK1gTgV5l3z243/9+Q/+Ar4S6GdZaooEynZHxWRSjgcc/Uk/dHV5t727vG+TWb+rJ+WZkVy5x9Wo6NmuXl5iB6vNore3d+h0LucKYC7g/fPt1KY/hgp5JavN0+GgvKw2h718Zh3RCtYGvfGwmtk4F/E/JrthnTzbSZaX9vbaSzPq4LG/4U/QDxvzrUgly8spOu2GxZacYkvoWM8/Z/To/t5e+86sQUnZ99vLc6pZuVI1cypZvkol70XWh99d4fPIx4/Gz7dnfUknPLovnhZH1WAyrE9nfX9WHEU/flINzt/O+hALpK5FiU5xS0rNIM2s8Vqoy8n5KND2Gw39z04z72ncH6PTxHV176h6+RgQQpL7S0p8NFBXJb0E5K7HFQKJkDxOv9FKp+cBQd8cNboP7IAuIttQGPw9pCKXvpLPoOYFYlrDj4dj83mAzQKoRjAhHdY8gW+J4Q7A89diGSS37TRMEc7FahtbMWgXURYNLb52k0Kl6G3Q/OCI7bQNvKRY7N3jDysmdM4EfYE0uplFiAlRYBQkgK8qFSgYrSp1uCXjHO4CHWO/wJVFNiGrPtmPZ4a3F5czq5KTT6X7UElTfj9cdahaXL8O1sORqrTDG+yh0V/i7vB0l7xj3KFwPYxpK17UrJVHZfpc2J3muYbNp7R0MaKjOI2FN8Pxq3LcRHm+NjKDWv+nxaA4KXvAIWmKQqBqhqQsLiY7p2VC6avQciCXCoA5L1SQN/Z8cHRajsEFDVPe1uBnI65p8MVRcXQK5gIJrhlOyCp4VNZ1uxifvN5d2be+LOIKOAMUSczpoq7DPi/wl0SvWgmNtn1WQiIqxG00qn8uadq8wEyw42F/cziGi6I8GrM7ZHMfkGTCWFpJyl8zpbQNWUNnOQYe1Jx0fwGAtBF56CS6YngIFZLVevm9u3c+aLGLg9ixTbfxsjw7LHs9APRRDpBmOD5WJPoCAlhsur3xycYzwFGHv3bWt54C2qqs0HBwVGZkkxZkWgTF40G1j/pD8H1hoNzYFh+Ny+NyXJKLrQeTB74pm/Y9g7DZJwLEtrm1/vH61vqzR+sHn2w9f7G5PU9nq9qcqbmF+UcjTvO9GlO7bo6r16Dmts3Eta9kIag9DezLGRrYEdV8oEaQZA6+FaliRdsKvgfDUek/JKu191CpbxOLEYPfowNm/tK9n4peXHWLX0gbqHCN9Zp0rtLpVcj/s/V4fSv56LtUgaM1PR/V5XgS18A+30q21jefrD1aJ2VsdIrc4RjgOK2nDVS1or9QQA2rD2OBKDAV7aLfN4g/OooPQ/O4VUUx4Cl1Yj+P2fqM8sRZXBPIo+bhJU/7443tnY1nj3aSR8/XnqxvP1rPina/PCmO3h2gAatog2/o2nbCv8AF9wCvqLVtCqYSfVTjmo2Sn3++8cyicxTJ82fJqG0XcVbTUjsvPGPc99BGsI1b8GWOs2hyUWKBjp78Jo3+lTZYmqOOWRaJW8FoGzWtZASZU3kqX4e4XRcJgSLyHqvRwezoFCO08DLapOTbDdpb1z2YqkJWhaEWjXvwUvjww9WQEvI7JzJfHE+59jZgr6Lc61Zn6y9fl2PuDMxS2IgJU8Ayufbmc2bN0f/S/GDDMaV2aM+WM2GWUAVuGYmOao0GjPFoONDaDMcN0OHmWgkPhYJCpewu/tWSTtHP/X2lfnWiwyZ0h5lX5BKBzwAbxLvfeEYw8oucHS6UM4G5i7K74CHRMMG2dWdb8RgRHuuIgKMULtIV192bKKjGTNPcFZ9hs4rAqM1aaphWZeq288p2riiTkI3I78Gq60xrEJLaSng4F3RcO4lb3j2+Hfcwm0qnev6Tr2EN7f2HAauJWSp/D3vSMIY20t6kgArvvYxdyujpVUwgVT88lvZzvog1HeUd0JrVBV098zxtErSylKlrB7zyFPghtuedvVRPk2lXNaRbmkbsK8NXAv8ac5OIc6fYuwUJ7/U41NfFeX9ikHvx17ZwDSELagGBsaSHBzyTlfyU2s/Qa8dnHNmxpzoZ8yYh0GlMvTRyvt8YbP9Sv5qUaW42rWJ4yrdVPeEU3I55GhOucfW5YyA1KzYevkEbqSwvt0vw4C6QqTSDPuxyvnPTuoucubtv8DrlvcZWpCRvAGlg7S4+jhWcbgGdXZWonaZB1DgKacsLDFIcobPWmcCPG/wNfiEAhcawyb8NeqgidW0XawWqoYxLnPayGvQ44WU1YPd9jhbJcxlftF5658+PcoUzw6f9qPK4zDmm8kGEfzWgLmZbGhCmpKMyrWnMVLe0LFlYuoZ4ssLEuFPBdYGivNA8ht21TiqMhI/IzEtp9haR9h2ORZwZ1P4Fmy4so6Cl7QuwwUlxVm5QRhVO9Eh4KoScAPSNC3BKQE1Ep3N6SVOC/fRmx++fpmDZhV223X2pRUGu2ImrZ9CWFtKVCCUW9zhU60oMRuEg+SEOKZ6m0HaOfQRbdIhHbNBKgTYgDgjOHd19Y5NYFXFEvuT0z905/szK4YiO3scttoN3kY9VKBQH00FqZQafM2CjD5qmandXRZTxZ2kr4b/2911/DIpi1mC+bQ+I2rYx7PfUNeGVD+RfsLTDDdHEaEBZSdbhnyiZgMpZLNoHD3RBzKfZ7wlokFl7mQ9JCIqtgBIwsriIi93vhR48zaeu6kHX4SMCn53ZHqiy9yNAEl91UzHOhs2W1lijJez6DGu6nmMeKSUdZ1+ivm+ktppZ/NX5Yb9ifqghS8ZZcXTVyJnx3ACVBvXebOuZrjaQfbX2cfvgycbTjZ3rah91/TQhL0yAt/3t52Rwa+aJpKllqM6gcmAoYcyPaM30cOE7WUozavi/E276rbUXT3YOPvruzjpkcLgf+Kn65bd31p6sH9BXT+GT95JvJFierY/4JVggx6IOf/L80TcPdjaeUvYIa6I0BUAFxfO8mqzoN3Q4ngAEBDjRLi0tLSe3G1UiZoRBUKpch2Nh7M+Kt8ad/okAXoyD4DdXd2O4KUCUZIpgFTVnxVuI6YV9f4CgFeBjtwwRa2Mn3kYHCstLTXzAao3gI9wY92tmz+Aj7Bb8ofUAd5RIelSNTssxIDSm0q50a5ewC9F9ypQClrNC15NYByR4theESmUBO4s940dyZ0mlGAtvvyDSimFS37Mh2O+33l+a3lysBCw6b/iabnr+Wgc9Ln8wtVDTTV9rYRTqmKEVq3qOgoQW66DqBTPb573b0EpXYdplIdm5nay8DzBzd5PF5A7EGy+vRA5o09rYpQzWyL5SMW133o+/+nCVhmGnjSaYAtwoxtmEiNvP86vtPQoBwfm5naR4bVW9+LhuwPFRCFZp75yy1ZXRFcDSRa/HME5jkpfGSrSBEvhi6hFHV2JHSvwtONm1yOuD4RsjtIPPrEuHqVRuDq9wPIHFSER77p0xGMkQZhiOkNKArcisStWLeO0fjUuEKi/6gckIbOlVOfafA+eHRlnf0T95vP4xEP5kqWUbJY/SGUUTSqvXm1FGarNLN2/cB8IRq+HjC3cwiT1RPF8EPom7LRg27yD/hTpG7hvbtGNow4YEDtbUmn+JQZKsi1F8apyMJhgu9XE1OCnHo3EV2gxjc/Pi2cY/eLEen6LrdbYq3xyAH+PZCDZkNYptQ7TZ+FsAvKsmVT8MKblKs2A6n9fscVH1z8Gh35uPKza78ezx+ndmNUv+9O/AauZ1B1u4xlrbc/plN3XzSY9tT1v6eotNbOlBNXhdTWRvkm9NMP3Xrq88EOxAl6rJOulxrL3Yeb7x7NHW+tP1ZzutRHfB2+EgLNTnbJekmoB+D/gMqWN8XnulrEUVS9JvdKSA3/68vZQ/Ykoo5847GvbPzwaaE9R20M2ttU+erkEezH55AJ7jtGZ1nrI5FaVxqgMFNvwLIUBzO+eomeWG8M5MzWhAv2gMo2tPdta3eGn4Tll7/Dh59PzJi6fPvBlI51YPnbhu9WZCZ1YPOsJr1AzF51faL+rJAYhKB8XkGpXrz2S3qHb0Yr7YfAxbn+vYXt9xPwY3CbJryzUJsFJrzx57bZA9nQ3e5Eynm3MC/WJUi9o/IJynA5h2oFnCQ5hVzhs6Y7cB9ITPVxrpgg6iazja4lTIXg58cskwHxIX6g8XgpY3niXZnE9NY7l1QRkP3yjmcOqKZf3h8BWYpGLOL9+g+nmqqDsY6dLFmVEzlbqVHr57YZLSxNw7KkSLB6gbZ6lVazK71Khdg0jbdqDEkD1e337UokEna9uPXrpdw9t4zaZkiQybEp6ELiimFyAu5uh+Qnd7OEvNU0Pb8BH7cbDaSfcJVX6Q3OscEm47X+IzUQnQp9o6httgTZVKEch2ecmpRu2wdYFPaqpsw5Z1rGxOdWBExYLljKjS5rtTOS7l3lyRIjBat+PTMufocAhsQ6c/NVk3rtL34DCrK5av1rgnlmr9vC5nNP3yGk3zra1ua3VRG+bG6w70CCjgo+fPPn6y8WjHrMPj5wmT7O11c8MLY7AK7kGgAUAkbq9V723QleA9eVkSJ7LK/lLhLi03BsfDOAU5bcscnLaxmlYy4keaTsMZPR9Ah2U8zRQzOU2erH+8Q25hkT01Igcxs6mkC7zZTttEGqMDYUT+6ECAGJ62LaO2ts1bag1HJwsAI6nVQ+vvZhE0T+3swgucZcvjzZ6gpgl89lim2P/uqBhsnw7f/Oxm1r0EcII/ZPqfdYUxAJ/JU/ttN5f3Amv8fCvJYkPLge5hMZoAyPnCDZobBduECyUhrdTKcmx5cRiolMc4ddzUD5XK3wCKtpjEmnxuoxLS2Jl2BW80rU/qBdaC01R2LBgpERkDNEphnOfjvqEyNmC8xJBTIjZoRoprVBvBN0l5+TBx3Hv0CgcqLTSUqdNrE0XFGh6DKikF7M7j4fmAQrPvNpdty05N3W1W9MFr9d0BrqKEd4+d8A+0r2k1GHUXJNey98iKj1GGYFnd8I60ShuTBFXhTI50Zf7FU/SaG7MuwBufPHu+xR7AYaMBHoOu/xyCaCaoGITtzV49joQ8jYllvG4cU4If0fJLlImVmTEcH7lGXFwqO2t9OfL5gF/REi37O8eefoxgse3Fq6ZoF9gUtqjIwhiK4y+t7awpdoW+hdvHP2SS7JWTbGSUUoHQJrxJpkQb3IeQ/+3gL9Clrk3EKExJ8ZxaAOGqFNcB8mpU6W0chvoGw0wzEBDkbgnKPFz1LFvB4C/cLmP7Laev7tGyGJXEiwrSM4fKqGlBPGOBh3ZdZ51wKWf8Nt+lZ2DMTFIKg8gc3zs6tyYbDARJemDSgCmTgX6pMe+WInRRoTb7s+hnMHHNoZluJffnlIaO7habBk9bUY+9nwulbUdqcrkxI9PARbjxMdCSFOJvLPPoiHt7PxfcLYOh6Yl1M46v8A3zWPyWohYOrkXxNgCUGTxcjeB+A7AS7bWDs6oWpxcCzXQUIH5tqqdeTiQrwqLiyW/RVqy828QxLu4j+4G9twDTCZrXZCdOR0jfYVubyh96K6BmJJwTvaGMl3fbXsbO1oL1xBC51WvqcIgs6D1FZKLrbqE0uoPWQBquJu+yw2HvXRN7Au/a1IimEYTmTNeTKaItb0zb1VGUQVpVUiuxtZv8NfjIudemrljaFC3kGT6QlXcMy5qREDuOz0Q06G1s21sxCCfRXVyrKeBXyDxr1CrS9ZB3AVvHVjD0vZ/7OsduOgSqLuNsxMZtX6VlqVJzYJUjTbttR8Riw/9b6bjRqOWKy47F2Qq79unLpnXEBGzooXNWGidGVsfwQ6RA9DzwRuNuWb801ea+2yZkWFJt8ri0o6w5f7O8MpTbPFfRbmN6MJ+ju0jY0ctC7zRq275h1WktRUnOzzIiqtq4ntxO+KFajdvJyl3Kwr22zQ3O329pPpeFJQ3fh47HDPAE1MSH2otolg/MPM24sTyv2j9vJ8syd1ZXLkeTIMYIrsfrf+DujJcOuhe4a86pC8UDhjyylUMMKPv2zeUTcr7gT4e+Aa5s2aSnm7cUMCItKs6uZ4Ycdu26lLV5flW+k6Cd3eBqVWAKJ1UNPr5wtYBf7PFwfFTiZmopHUJEYgjkN+u9IAw5g01uo1wApwwaie/m3RnV7bMwwXfq7JvUqXX23Tz/WnZlRj2aoFI9c4p9Dz4y2QBmNuxnI/QEFuQDhHn1PrKRfM2yMDCGAhurGU0tpRPno7jJiJQrrJtdeJSR5Wc+e3aT2by6V87lyJx+Obz7NM7ERwh81Ws0Izn090rSuGrL5GCZL4Jdi7NvOYiTvpbC5EpXHH/SnakFUEEfztbQm9bZHyircEvddk3v5woVRMpAmYZfWNd4vYrCfYB5yuOUopcSW7HURbTk6v3ZqUTJlp6DUCLyAbsUafUXQJQZXyz46eyOl7rjoYO9RFaoltSNRByRriHh8SBBD1+bDT21UEwygbqVLyXcBSuhGtEkzWnJ2e3KbpjlyYeONRDEGCMAG+ZDa0FpT9mLJkTfdKZJtRuaC7E1VwHLmDK9sFm/Nr4T1JUXVHY+KF4XVR8qjNUX0xaq6prb1tZE3AOsBWzzhX7djvhmPFUnnfxWMlsmx4xkkARO70LaF83rceNKC+IQ0DvxbR5jjQJpCbzLek3sR8zUF1Ns5hFZywpdqXJK1lKFrwf2b72rTi8rKIx0z4C9lk/z5bKfH1aDNfJmi4ss4lonznR4vblOcEzHRhE5GqGDVRv1DNN2rFJq88OwYuKsm3vfgDHittFouzYhkeYudlhah4lNYsE/TnGKQ1cfUYAN143QQFQQTu0kpqczrLHdj9rI4bPBxmA3EqLBNTdc93ZSfxHTTAOmW7Nvmy1fmKn3thJZwkYxYmZcNVfl826bVplgq5Oug8/E9clXwGDs7jfTPSlnNNcq6qSVpLj8/eHRK6IWK1ch386pnMl6zlfaaya7G9WvzrRRdUP+O8pwKajntyNZ0fHwTddw1UAhcGOk5wPZrWWPwrnSK9xB0i+hT0nX8jYdM0sL8syrEu5nP1eDRkyWXudu9ga+wygwZ/gG/tHWDTSaOqpzeavb5rgGlqX0gsTtIUEJ1yhC6hHDZMPCmGXttjkahpfqwu2HYx+ddRm4k+dpdunyJWrviWQOiMKS83iqfwREWmO9hzuzPCJZECKkzXnjsN4C0X7Y/AaQ/DYsjImPf3g9Mk4aiBCVglrNDcC8rdarj1GyobSKeVGxZ10490kHeAXNKgRGDqaFcWFE3rYUzVxdxZq7LplRx8Fwy+o42HuAedrtSTE5N3BR2YXJ4+kwxZy/ueOxxohMKFJXwDuZV3U52Qg5K07J18yWz0lEOHZjYuu4a51J/RebA/QFsqUzry+NORR+Zgy92IvId4uBTvVdLg4g1i2GfVZaV2TbtXue5tQj3bhARnMDP9gCowAgoXNyzcDHz+HQJZ8E9ix2YChKWw1rGj8bdqn6Va03UXaRHJbHwzEyF0iMiCLYxPFmOgiV32S8j++1TGoTq/7lZRJ13aFyeCfwJw+TpVwP8datxORmZ+8n+Av+1anZsbv5FZx/PBWLdXpDFQt3otuV7j5d+87B9trH6wcm3EBWRf6lpuXfsCGwNxgtTN0H3POlVrKyFGqsYB2hsMDca73NQ3pl1Tj0s5hkC8s53FQ2X0Kw2PXp8I06llUvyqPSMcG8y74zVpPOj90ZvRNJEHTheZRsVtEDF+k2gQE0d3wuKfGE6GBY7dhhvYrrrnUXjFg6PF1NbGSQ/0lT/v5shUr05PA34OGEGuaHqzHfN1fVMpPMO+7YfEPFOm+w9zxDeCDtiHXIGHFaFFkdEXjmD1cq47hutjs9XE0Wlp0QX3rhjLQhvtxnGbBvV1Y2uaHd8C32DKNZyTiBIbMPk6CglNMR4Cvz4pRj48C25tjF0rUUcpuUxSS7836+n0f1KzEnhqivE+FGi/lvFSZfBt3Vw1mKBN/j86towK/KKvjGjZmmii9pQLmOSWKOUcIy4CCvjYX9kA51KQks/L1lJDqBTUOsvEAGE1uLWRFEXjHnxJNXBPW4LxIloRw4y9vVxn7EVzVG/g5t7eN+MXka2XIXvpCm5WBbqfZslAp8iUd7MibdZFftZs9nYD9UJ3iigHO3ytR0En/mDIXqmAlqUVYgtVbTZhGMJA693XPtwuD7L8RZuObuJbclgbN3poBXUn0nzm1Wv+O3ESOWdcSWjIKLfdq0JyT5TsfYmel3aMZ3JBs4JZQgL7xB5hz5OUd85vmLDp07HnbkaiToq/TH5jcwRvrC9YCwvl3s51UcI6OZmZND2krncOmPTDl1aObzJhPI3Ubh6060esuoo75ZvqupS5Hrn8FT/MsK+xU5AM7NgyTGwOLq5hRIqvPYuWod4Am4UY2zhLhyHNBkR4TFK102o3FFaTpCRTsdnVmOGowIYG3J9GCGDvMGtXd5SQ23+XiurjpbQ41SogtwDRtMXI5uG7O9Xo3/vYpLTOiN6IOP+n4oTV9o6hmcgygdvYL5IFiY0IKAw4hu/nhPm49QL1ZNjMZ8RDqYLAbpTlvmarsKPRI1uoS/09yexDp+WtTb0PeOqfbh19Y9d9Pb6wAN4U/lu41Br3yLwGdRTHC/ldSxxeD22lb06zp3i2ZY/p7O95yYooibQOSkzDyvdUxAjVYU3ciIL1i+yQIDFmRRiJi7ohaYMEJH2UWNOADtRLQ017WBFbOMoYJybC2hLiiKawmNWMFc6ixtXV5Ks21j8MROqhfsm5ncAxEIW22yY+l92OyvFTfsmIkNyn1lS9LXY/QJJGrD+zILq3lN8eI2Msg0Lrw2noDI4mqLdNROokLvZ9g43WW9nSwD6teDeJeaLiOndw03EZhSaNe6pOqcUyDeg4x5vk0l6cztNz3uzDTHxAwnXsvGFNPy++TscW1E8c65MqAoXtpRU4sxZVf5XrTbUe89k7GU3cG0/5cTfRzGHrvBIpiawwSNzQRN8Dz9MQQ3NRk1rt3lmY0txxrjeN/lpaWg2X11NUIdvgbVoWdzvb6tg918r7oGxahyYGq89mRLTC3mWwzClDNMUaRxkJ6rGPSGZy9ebDxugCy14JzFEWRUAn0n5A/8+8goqGf9egmOtnHMLyi4uleNyyPCT1Fw9Jxi6mNScn2prFwKmt5q10ySLdWAlw+PIkoeagcQlDglt5ckbaPjzO5kyiXol87LesIdN4ODi4NSIcqTVpJy2RotQbQBTEZEB1W/5mR/tDMf8mJn8og7Th0iPx/6W+QiSIno5hqs0cCbeQj1NkMaJRPjedMZodVy2TSYVKxjE4OBc251co66P+yEl715dzQenoxxw7I5Y980ukn7EWnArj3iOjmankQaiZ8grSm1oRi0p7nk4OHUAKATMisn7/aDBNDtdtt2ffa4OfEHDS+W2dlIWZPzWhI14SpxTzLi8ltSfVPSH2c28Ggc0G6K+lMOPD0yjkWnj8N98SDOK0r5tgzr1q3kxm56dFoevQJfFeSEwRm6D7+UYdN+eFrUwP56PT08r9/5XQy8cVlbT82lyJeqp9ywxA+r5ui9nQooYbY6BbdS6X4BsKIty6J4veSPAvWLM6fAmgzHBaLMzDrylrhjUtG0PTkbqYw3fg5TU20keam3Ua6Wl9RmvqGmMCulakWfB5VUhtLSUI5KB2vdy1yJc76OiGBp7vvH9evySlsgiaQXBZfd42pQ9Pu275xT0/TednguhrhNS2lv3tPJZKTvPvjtgGHDg9ov4eNlS/Lao/Nx+Wg4wHvFuVIn/fgnBFpO+4Pzw9OPDcxBV50MWsmb8pC4gFbynXtLHzwqx5PqmFAo5qObn73qQVrZq2T/HHtMAXxVD/uvyyh34GCRA91dG5/UbsnzSdX3Slb1xubru26xQTnxSg3KCSQxBUvq+Lg4Kr16h35vDUwLDXSzqODAbNGuBhflos/PIIHz4GhzPBwef8SBk83Jd0b0zQJs8hAjHWslEPtH2jc2Wp+kByL49Gh9YbZ5xWr18MECoDZGsOZ1bo7rphNyhgTSA7uFgVt3Q1W98vVCMRqVxbgYHNGY5uHTf0U8eiq0DV9sFpNTQbv/VlW+gd9Xqx0EubDqzRcfPdl4dLDx7FsbO+sHm2s7n0rtH5HL7U4xPikn8pB8Ma4+JPK+CJtFarnx7JOD7e8+e3Tw8caT9RYyzGtmXnEfFJOC9vTP15SFFewjUPHzcXWC+QFtJ/wlCffJvMzgyLEDU/815D/wEa5bTk4A+72f2CFWTZAlVX/vpoVtzMKwLU7Z+hFOPqz5V8nE8NHao2++2DzYWl97zPuH99SjT9eefbK+zQ+xLf1oXpvF5LSOp2YgYyRomvRMHOLTBdgtdcNMXienQ2wJBFRPT3+Q98z7HMe9/fzF1qP1g0/X10Ab0HxyNJmEizYc//bO2tYna79gjs6cmZwU45Pi+0DFSbkdn1ASUJ9WXgZfYlcWzvB505QqCTdIga2E/dinpnPueeKHDV+tYebmoq7fDMfoDwy+We4zVFw5z1QDyAstjPhFpBFhZibnI9I9+dnqVWUVPV6o4XmkLkozXUxOOYtTC/kp7BpRMPWA72t53h8eFf01+b5l7LP4CNJUvQsGhTmO3KwkxKifDlHlnC6vvNdeai+1l1OVDeRkXKAV5H4siUhdTiC/GyaEEz55pzorh+eQSxsKt5LTsuiV49o8vodPX5XlaK1fvS7N85UlYMlV5UVdlxOqOqUhLKadZDetwKbUPp2coQ8pcJOL+GO/ZcoVIzwbUJr/lJK/WLwugJMYTXT5evKuX7aPavrE/pKv4O99p3N4gtakh5LAiXWau8GNvAuHjxJzLLAVhg5hbByi5vOrAeGIP+bexap1S6j+z6qW+vKLTXWq1+E0Sr3tdns3jbEUEF4tPCj/RlgVKqX4LUrqRg5dD0V/GOkuBV/vhgQtNS8j3SQ9KiOTsNhPPCxUq3HBd9PF18vA/A+PobPwAyKM5G/o8WtKBgY/UdcxPpOf5wMqS/3nmpBwL/IJkZLyGMQJ/9m47JdFXfqPUd3uPYPmFmyAStpwibciV3Fw6zqzg1xHbG5WFvHVoliYqEfy1A5HnoiLqfuUbuTUZ1e5DKccXATymnrP0CAvMxxlJ0K+1RkZ+ih/PByfIZCUl1XlYmVlenNRlT4r3iJZ/WjYA13G8sr7OhGMoYTno2ckmcmU7VryAsqk1NIbFuHUkyPgTPvqAU3KIoVnpPuqKbgSXowhiB2vEdC9slr4JbzqLC7evACSPu3cvIAS05d5e4jXhqqkHPRGw2owoYqyi2TSr1tJb3hWwO2CFRNao6n75sWkX4MpiER8MAKhOmCKDdKXoIqa23RRG1xlUhOyh1q73abfraQavb7bwZr4puuYzMC2nqp+Aq8eU8ur3Hmo7IbtzeL3sm7H5DS6vbfXzr+BNULlkj6HiucEHQIiuHly6xZXC1gI40n97WpymuFFmXpdwVTUlFVv9SE1u7y0t9e+XP5gZW+vvXz/ffzxHvyAd7v3Fz7Yv1zZ2+td3tldWt7PoWvcH8poTyZ27A49cBok6WFjpFt1SqNKEjtmH9CJuYG9o84tLVF/7u/ehf7svrfwwT70aRn6hH+s7C4tvIfdu1xeeQ//uf/B3l575d5dOzyoZXdpZZ+evM9jpCFD4ct7yzAJ2Fp+ubJ0h79ZXoa/LldWsHn8c/fOXWgY/763u7Rwbz+YGTURzAf1QG2JYayoE1VptkvOWh5oTbI8V+6vZDTkwuQDyz/4cuOQOsSkgi2GSb8qqG1QIMolNozvIf0R9IeznoNekh7wkcou2EZpH+d6TEgA1s4np8Nx9X1xLN5NLRUpB+MhRdDABQb/OuQ/lVuCQiboL4wPwE/GQ/C8wFsYWXd6fzwua4Au5OONrRCJSNG4MBwxETKmkzMQqXvrXCrjwQDixDFeHMOx9Y8CnaiMFhWiqTGbpKkTSn5GCcMlJNT5SAWC4hZGcre3t7i3t5h3M0g71t6/nWfdTifb2+tdLLfuTfO8e3ORPI+4qvZkXJ3ZTA7KLwWb7rZ3l/eZAtpHK/uJhBBl+Gx3ZR+cqNVYH0RS2fGBrEZ0GuncwTGSHX+5cgcO2cpd/O+9vb0eHDRJmjayZzax8VYSQjHCCQYlP/T1IXnp498frib37927c0/549BiHZg19WLrhcqra4HuBDZbydXQScCFga8Hh7ZPvf2LWkQEmCuPxuWEc4TmzfDUWMxATVNpAzV9Wr7lLqujD7zHgJoAcZL6ZU/VKl4g5hJjc1qGPs/vJFRUO46xBhx4gywt+WhwsQdOEWo6c9oTW+OFqef4OKwGxcV3GejlqU7nSjvqD+uSZGZIUsZ/uP3vDQel6jQaI6lkl/uFGbd5YaF05vUeW8F6Yi82en3Q0g/KIwoldLpp7abFcflpMej1y3F2Sv+qbI7YtBgSUQofDQd16XrpyVMIWvoUhcQsfVQcnZYLYCQYD5GUDYYLRLk0FFP43RZooMbleGFz2K8wWA2+HPPTOR9/BxssB5OFnXejcuH5SGJj08GwHlTHx+p7Mcqy8j9zTM48EZGBi9kVt4Pnq0jRBtytXllPxsN3OtV2vCCL1duI8GUCrd1aIg51dIkAUCT2BG2FgyOgtEaLmXTpZZvLdsKyW8DNS+G7y3diZbbfDSbFW1NoaSlB2V+HrJWDnhlQSwzAoImFjzpX6eJZWdeQ4KBjBoYeS+iyBPumOCkP6AhqpyUjh2kvrHa7nc1oETzVsUnB4XJCy+D1hWAtdbyS09xxx3RRDZFuek4JaKYZ1hO7kfrN6VK5DPh7nA45Dnzz+fYOXvD4DJG5in5/+IZNtffy2GW1+L1iRJkdq+Fgb28RPAmybufB5c1ckoBKW7z5dtMjPjhwW6f74H2IYM5mpvE5wFHe89L0kChFRkvR4PvDjXUSP3QRI2jIQ2T3kDe44cboYWCDd9+ZeMVpNHXtI5RDsmowOnezir8lfg+eofD9VCM5S7wkXQsoUI1LMnpvEjuxxPHho3M3wY6ILjIsLNGWp5r16TrvmJdpT4ZPhm/K8aOiLjNgSwxPFQ/EvDoHIZv21q2Q/9Bj4zBONdiHJmxQPYxUm91wSlxewsQFH2I2dWmHJwnKNQEuQlkPo6g3qJ+RQ5uWCfe1eHix1Lq/PJU3eRcEj9tXKcjqggCS0IihvFwWrGTl3h0c/bX60ii5ynwCTOVbK5JknjTb1dsWuFeaEqcqB9KxPxyOQE1zQC/NjCLTMQF4OuMQpDa9aBGcFZy6ubAILpn2Mv7AqBg6Z/jAz+BsSsPfuvCr8l1s8iUdLzbkCQ/8Dmv1c/QCwLBdJtit970AX4CauX/n/bs60671OkhtPsJ3PqbqITjQopAKraAckS0uwP8+Wv9k41nyaH1rZ+PjjUdrO+v4dHdvr97b296/3cWf688eB0UWTzDTlgqbxLWhlqTHgGaPwMkE+/jV20TMfhGklGcxeRUHgKWnRNy4UyAT45/C2Xp+G/RSBbQoAMZdVP63EC1hH6AYsW4j5OcBmOVjMDBhbEHyYYI/yJMR5XRcvI/HwzNU/aiiD1fjZXeGM4crWIe98i2RNuwd9TlZSJb326gk2MAcS5w//PIyCYuhOz9lGG+TIvCbEAI3q+2pXn8mPKQB8kgAt7bEnfl0aM4+sF71Od6jnSQdQCxeCsxLx/9mYzNz9X2zN0Ho/pNdwIFq4a5sJWfV4FvksNVJ0p0n26+X2yupZpmuSmSkQlM376h1yBdb1p3EDINX0+a6YHeuiwaQzaXGw04Tb9D8PMfS58cZ6TRnMQnNQ3H7j8wDVech43252qJJuEP/2PHkaTGACDiYkOwi6RWT4jG4TcEf5Dd8VEyK/vAEnCEILQT8dElvwIqU5ffurnzQYtWAeXRnCdFwklVz+JglR8Xaa0RqJfdRZl/FsWNVu3mIBYHV76ptuu2C5+MSLlLUQPMT6rVC0DGvqD+oFEMjgP2GNBUfl5OjU/nBniK1snrjTFmzNRUXqXtyPvp0SE5Yk/ORmpdlZfm1uRIlds98mLeS8uyw7PXKno/h43Iiqv9wd+rpEpXfAa6N4HfWAuggpoooN37DtK5Qt+VZm1U6SIbcFYInwfjgIe8eq/W6YdbKvlbLpI6lNHsgvsdYwvSbRA10+MvMDsZIpfNxjZBetNHEQfQ9dhB1UmidVeKJTw6tUk9KFnb0/kkjHxlHg1W7XgQKCsE92LPAeSEzzUmF/RKyvilPg9Vwk3SVTKW9EmxfBxC21dHpjUQzQHhRxs0p88aIblP1L/WrSXkHhDyiOVCd4grN8G7d0kk9zxBnjbgt2gqpuqqpIKmlLNX3b5TUrDCf64PhoP8u9YDvYZIK6wSxGvGMyNS+dbtpP4S8xJeX0pULgUnrBDPewguwow8zTEzHHulWAs5KHc9lw24u6LGpVZ978vXVXDM7J6367koZjsFLmkLBPquBrxkVxpVrSZWedK48qFZ9nyr1uY8uaz3QVhtc0+Rjr1mYAthomnXGB0ZHEPf+yy7Q3N8xVxHwwv62xeWVsAh7U5kgafLN6kQ8ufzewpqZhDyu+7e3hx13bTeHDxld/AS4iiyo/XiuPK9UGlxUdzUVAlEZbygvQw0Uqp351H5d+l43e93pagtC+oYdczXbqOJhv7/BDzt6IMv3xGVI46K2kmO4AzfORv2Oe4ci+ey4VylwBx4Z1rerHAUdSOXdvt7H5iaekYLYFmqcT1vEkkx+kClqETTnjN5nC9zRwqEYGNZFdc9cyS2GoYRtPeghlWMWiwM4EZoYtmTPsi0m0J30mgSFPy4n43drqKJSrctafgr8Qcv9qamTLiv2QPeqU733C6YoA6WpVlupq5P93mpd361bxuMqdvfkatosYqdikgOjFk2B5Zc7oKlTsypYPBbTZ9mIDjB44kuYf2Mexhm0LZB6ly98LkFEq6F5wdv5dc3MqRl/KyksmLd6ajm+teh7vkPV9PpTylQdb46nFBwanJTIve58Ldoozu9G39sqM9RJOaxhx+Pao9WpTWZdSHRbmXF/sC4iLIm1lW+HPAJVIgjiumexaXjEjUkIsz52uM3228fVoJeRHY5sd/J3t11aRlceth2DIgeSmZe2d3m37Qh+1hOohkv5nTMRIibwk1u3tDKD6wzlwTx5yDn/XJ6jGGySF2B8/VwGil7xB83Ek7GoCLUskhP2ggzv4BFLnoiUwquYFG35FkGBgrRfdHdgqurDog+sAtAtSOZWI5KWMcngOYWaTRWLi8k3y3KUTE5LSyMdAJZ6AuuXvDktB8n2P3gCLkzgCjioJ+Pzo0mNX3J30fNWPBu9PC7FpNi2ExAMtXOtYUz9FK3FayT22ic/PmVAMdlHBoCWMvwyN3hnupttl7XDkqFyxiKM6W8dlJoOgVN4cXu6eK7yj7qXAZ4vm7eeT2C73TbOtxiTaofN8TI1UDuYM9g9cLTWzPP9MKcdaI7Gwzf7ed5GFwQoZXJksw8Qaa/YmecG59Wu18ZHp9XrsrcNvwmyynVskT21LSZYGoIzsMy4DGFP+sVh2TdeQ9IP+4q8z98x0lvdZqQiLOCseltDBbUUMBB/KA+wsATs53ks43A1PnskZM8Qugh8DN7IHr3OPNLGZiP4Eu8QctjwDN9QkSWoq6v2WkYaz3d92zxtcy/h/Dj6YNi35Gc4ENWHuuH1i7Yi7Kq2DhFIOHaB4pX/8dRnx9Wgqk8fDQcckaoxtIkRx22JsECb/aIi7aitXO9nLKTeicQBn/qRdrUqx0scBWbyKiM4L+nHI7hFzkebxJ2kAbwYfWOAnTa31j55upa8KfoHqCWmFd/ZevEMLAe5L6h7MzU6H5+UW+iw1suCbHQl3lE9wwcX+rDVWS5HU6WjZi/tF4IQ49xtbCbhag3R83aeWqG6HFdFv/p+mVG/A8SpMEsUV+5h5Kg6yT2PyRHCOOHgvll6wIJ6E9A3MwrDuPxD7ZTOZUMoeK3m6mi6z4rxq01YoN7M9FXRnLWIKlANTr5ZvvsY5Q2+8mcY4XB2TotapkZQdg2tFYW0IbVJFytyOGu7tSCjwqbL7+otpu1LI5CdjHXJY5JznF1jIkLzTCnck1e2TXDX2agaRFL+eJsfkfa5h/iF7Vy8896tT16pQReAJVPt+86Jk/IM/UFJmcbOFwe8bX0YF24IPbdRNrcI/F6ZkhVvslj1OVNdalBVYaQQiD82QBHFuOj3y37H8LFWrlNk1zGv2qaNXICLQ/6JoGpl/0b11JPDNFgUM/mmNgDzRbFRngD2xWR4NOzT1kU+vJNaedKUgwsNfX2d84wSJnuT2irZ/SGb3Qj4Ut0Fh6v3l4BXSjpJZu/DbpfZidwVF/TgUJBjkAsb+k0zMy6PqlGFiMjipS/2K2cET4vJafu4PxxC/yGqjE9BsohRX3lLFh+vo8m7NsTqA5egFl+TkPlnx+E0cRAKGb9BGccgSalFqE/JxfsdUrCojm7qpy1GwZiAcC70LWlDOAYIw6p0DvDgQZi01l4hUC644sZlTeibrA0gx0IsatkBoyig0g6Yy0VoMaVSDZlhWW9A3GKfEsL22GxitQofvdsWIER5FHQ9CuGHLt9eJQQG+3AVo2fyhutzFzvEnyIZ9qvJdeUuSF8eFJbN9KpsTnYa7+eH2E0F+2ffCyotuM4D8cTpC+H/pn66V/JZUXNpagRaHRFphZjeMN9q3xcXnxDIFD4xQHB2OfEiRbUWaljoe9MWHQosc/u2ZX+CWSl5t2D5hmtF1QU94401Y5qmromDfRJAPjL+gIJGaD3wRJ/JmMk6V4kpguj25LBYA3LdpE2ixpqKKUCJQ7mjSUsWscfzeUSSrn2k4Leb7FD5cZJKcWeIKtPQL1iAknLtFe2kABcNTtTN85P1nVSPUr+DYHJ0xSTjrk7LuHI/yEMMBqlVUw/Eaep4p8WU2K/G91Cgqz8HZe5iGiFH5J+MaD7gfp3dWXofzLCgppugYlVHIMjk3KYOTvM2eAxH2Ck14zjMdeYYGKQiG42rs0IxJfxb+Mu8af65HHFJ8NfB+eCoX1RnYX5LNy01tnJa1OxIX/ZMU6quXlUfyXu3uriIBGYGtHpJmJzJ/SSsk6UvpK8GxPCAWltZGq9Spyq0dfVBHAJ3GaUulq0cpKVhTSR5vqNyyAYGsKg0Jw7AmzujIjBdSuWRh+N1z80vGmTHdnUNQcmh8SXZFYR+8Z2BM70vMiWzoaSZsUGGbqgMBC9KMgkuM83D3qENWJ00pks6ii2SB5L0IzOJWYic2ytGlPEJNgHRhH4xQPmKenGDyZ+KM8QXYa8peChaVWD2YdsMBhN57/I2IQ2s2qFoohoBuTW03jbM0adwKfMILy+NpEAdzbUfrFE9STr0cKYo0m5SoXKTx9pNdv3uQ3oKaRNez1l/Nvgn03w/6Thwr85mIzMEP2I7hPQdiCrvUptpahkEF36qx2Kc+cxxUwPDvcvSkArqZUlI7jTTrufRaAWwGdmBbbQ4ckfqMphzeUjti3hdzYTPjhBZn5RfhVY7cMPMwmJmdW3lcfw6FxeTNZFSkqM+iEigO0zqSdXvJ0jIIVQLLAAo6vSST3d2NrdNLBrnIWMd8OAkqSa1eB60QxBoqo74Ps/Y0hjuoV/CDYxvLI6Bt6Q39JaDLei0Y73wb5jO5CrMaC5bM4nlfj+EBGjl+Dlvw4AIqGhC97Oqd1I2fbUbIui44RD7QYXndTU4+QhrhRn2Z0LzjyHBC7TV1ldNdmjj8rhOjHhM9OD8urIb7oxJODvcwJdZt3N0Oh6elZdnw+9f1sVxMa4W3pSH+QL0f4BWagqN3f3e4v7tXCIGnCojN5QQCWeWuu4idNyl9LaW8jWEcBJv/3qz7UPgaLrRUo5cbeAA8zjeODEf2GJsLzKt3F3ab2FSpvK4etvxq3bzDE39oLsG0sVeNYupPRz8iAy7EdbnQbzqgK2PnubTsuhPTtP4NHjhdCvgtHyRDF+JYg16VB2VnSS1WGg1YrAYXEzPMi8mfeDmmfilMyfKW9yr0C4ZrALUCe6PPJbaYZeAXkCNDJi5+nuQpfX3kbRdCC7kRKAhuKhcjFS3j6RsUHWjKZlrYcb9dfMBbICsWrN65l9xkahYjrJDH/pq8s5Gue79HEegL9TjI7g8B2X6ICHIG3pUl/1jeASYRs4TFj2cZ8fj4qxcwI0xGY5rUyHA9yycjyvz4Hg4Pltg0Fl6tvdzDeOwsp6ZIggHBRUmb9FUh9+mHVxSACV6AMLIuC4nq+eT44X3Ib7rOwtbw8PhpF7YKU5SCFIYckDIYHg8BOqa+gnDfNETDonqCO4DExiTfgiBgQ+hJfwLLRGCgrQgnz1EHx78csZZuKHBheIs0RyWSe8jYNZj4G4zWTJ9/mxaTzjqjj4gSFJCtyQiw8iBcMiypaih7QloJBBUm76bwaQWkWlvfo1APw1p7tj9BOlvCba/zWJcnNFBT4NUI8YMBl/d4JS1eVNOO15dZiC1ioB9V/GQwn9ime0cZYGuaB4rq/Ymm7vgEovdXxfSxY4W81VD/PvFGBwq1fy2/PYS4kA2ne87YpBrHjcuFLk8+Nn5ZubQ2zWL64GS+Y8R+yvQuBHp/1KT5PdUjB9no2JSHVb9aoIuU3xdUYzK6qr249MiizCohcZkCfM3OrXPue7Cu92cEuGKHDiHi2gSxKhCbcVVqDFcFIUTCDRNlrcpnPa2xdbz9WuRRb3qWriMrhCMll0jHVtjMh+VxJ6whV/n4pu5ELmE73SSYAluKC422tw2CHCCtQMeu2RLMZE21+1L7rWCM/EEu2fOm9vLrpy/L2H11m7VHt0sBt+GPWFOd5y18y6DJO4QBOVtVjrORpfETlogV9fFGUsN3yIaHmeODFbxLAnXSyPuSxJK22FIydAIVlGdx1V0Ua6hKJTgpInLS2+wrSSldwH+wh3XEBUyfN8qxohhQpWl84qvYRoMgU1ZWIOmFvhbOXxXETyeb+5sPH+2HcoXV2zyKdaFFB4XbD5nG62GXmI1mjNsJQ4mVhryHgE8BeUHWTji6vn9ggDpig13n4YP2xlxqa7YT/bKWHhm0fyoipkMqCXVK0t3Q4rbLHpiJ6/AAzYgbLiAIneXPrgfTqDj/yykYE5W1BKymkQUc9ci4OkhWWpcvnQ5OpMxOdck7RB0YMy+ms+Y2Bm89yyeWhGdubY1pUA3er8ZRjYFcBmVMOesqK63HPSkVsLKzLWZ0Cth0DmBzmsY8k7DLjGjaWJLPI+5LJ5S+svJKh+EbDQL4JQVYPX6/MNstp7qveIW9TP+GSdcqqXByS6mZ1ILRJJRPmv/j4fzpBPw23OyiUraWScr6nVS7Np+OxnmHVykiNTleSK5mRCcqrptyfAWNhsYynvoDYwY/jLZJ8UZzDVB+mde+oZsG/0NGRQHK8hzQj9hx/GDs6pG3/zwzo6wxpGMyTbtBDlYios7uXh7GddR03w7STGNbiyLunbx9rcTpVJ3VvKVTercJHfOVhhGhL2ZkoGWhN2zDOwPaxIjmyh2y0UwfRs0A6C5eSezXbedBOBe98XnzSVLM13am+2teUNa+ujhhD7m89LNR48+YyTnEUobSc2Kh4e2RtA/niA/W/uDWZOq4oDbveGbQX/YmNLcbF3VB0FElJ0rtFClXv7vdY3EuhYgYXv3rN7NCow6WE7xxUslBw1VhzM6a4itZPleK7mDQbZL8cW03o8R6SvsGth6YH3UZ0rKfDBjF/rqykjdCiXC1q+ue3IPjaZri21mL/u5qvLqC39BBttxp8ll1cZ8SnCIPJlJEOdsGARJD7YBjwsj2GlMM/f3/+9GGWcrr0a6pfx/X7Tb5UKUUcdualZ6HYj5IMZOzOgBT4/k7r7CtriGOOmnBIiRryBJwNcjb15DVviaJIWvWU74KlJCgGkp0Yo44z7/ekWOVJAJxmUB0SBissVLxGMYI9aSucsOe4MDRk+L+vkbIVFpcQw3X57HRLzGbU2zPxkXg5rsiHKmOdMSCvA0FmJj29hMns80QZjdWImjPE+HsCfCOXOSTLrgAKCRH/euQRs0ezQCrpxbpf4K95MFs2IDZS9MYGqjoNjS4V+deFyv/41Kw62czmrA1JXppd88wb7SeurP8vQaJCWafOTLkIwgO1ly+3+Qkb8HMhJWSpHQWKdFPAa8BN9YEG7e0G4QndMZp0zveMMjBPKvA/I7e9N+qftKnGoFWl5bGxDywSThEDsDI9jPNDP4SnlX/9qkeJzj6XflzdzAoob5ivwQVhFW+P1VpJSlFiEBxRSbJurMXQ8nT2mm8rzinuT2oknIPQbVuq82hAfMcDJVEXEWXJh6ZmDE/WjdmQGbsRgDJ/bNhB4tzQkugv8hekzl2qJ7Q7CGow8f67hM0twMc7LleXtU9ACwaJIBiu0Swlgmb05BfRf0B7TjI89VMIzYqynUlCH1ZMpkgzhLxrix5u1Gr2Nz1NoJh7vYu5dKwfGkENzbiQGYahF8uwIIumC7V0cnX5lemeumGbzOvRem9Go6NvDyCmfmTvzMfKkdPYcNgx5J+DHxLm7UNl0DfJHk+ZedFT9TWdMEiX3OFr3CdK38tyIxcXoBe7BhV1vduzkBV6YuP4vVh2Xh1f9kXAwmWXCZTq91aVDmOm9xGSyinBRHpxuK+c5Y22SfXOOMxnXVV+stXJWzLH0qw0Ab88UFMAUqixz7VpuyOkAQH0QtetG4WR/ypG0jskz47Mq9+4G0FUTQMrXECNpIZTkjtFDgtgmfjTUbj6C9ckdnVBl7hWhEeXuASChtlfErKvEZZEz6HHScNl98tnwfkiPwNWizUHqrER1BOcnMz5YE1DYSmBGnO7qgXdFR+6bl30SztG0qAM+7/GA+OokDhEOx/ugLIyowizLWdUMpXXScE0E/8BqBWxR7rvENBXUSb1X7IoJuCNg4eaRKfTGzhQ+JxfNB/51Xv3pjzrYKN1R6jupkUEzOEbMW/ta5pJws9hmuTQ704lX5LtCAcoMoRfTqYn1wNOzh6NKqLMuF0fKd+3fSa3EOiEM1HB63bB879s/4frw+BcMso003KLy8Clu+8vfHY0CXrsBcIOs1EwLkuhMl6VqbpRh8/z9YjJ/h4vMcz+Qsvka9ypfVqcxlbhjW8OrhN+Tu6rhWg28g2cBYi8FqmS9BAzjXcJTVEvQTagTAaeIqzq/GYMVDt9U9Ci76uBHNMwM0qXMqyMtQJTWDe/Dq1anFcArA2P0YR202Qa+E4JhDQpCmV4HXIHidLBQn5QBzhFMjGPK5MTgeOrv3Z2eWuvaqqD89cFGDDQq6I9tCl+BD25KeA4pSILNkdaesEZ1EQYa26ArlJ8hmNmTvaAkmQG6bJGd0t0XbmJT34Nc416I3KEHOaBOoL3rPRKO+mdvpJukSJrdfAsdlV/fmAQUgF6eSERNck4/Y6jrSKw7FA6aiyADsqpsw6yLKgUoZgvBENAeBfm27ycRWzbLq5y7v1bVQMaZinXBgix+qHRrraxTsLQBdompVCkt/zRogl8xml+INeEV+PL6D4SZVOOmAOf+VwdT0s+46yXjPIXxmfv5Tw8PTtiAWvK02I+mZ8jmDIBDQEOhQQEvNBegilno4hzcI6BAIPW5/H/cwyMQkcCOPONZJmptVL2ibh2/Yp4c+fJgsCVJsiANbjKpOstxKXgtVMAlB+IlBI+IrHqfwkYTvc/T+FgGbuoEYAW5LyxuSkj1kKetObOe0kqPzejI8k0dhIVUVQa+5+Ofobah2i/NShCyG4V7nfJYBfrpkrtmA6oO9Kym+tUTF4cUdG2fMG6ll1rJjV5X3fdVrJeJKCa6CfcyBY7eJ8Aa0uHgunDj069egUHyjUDZ1OVnXs0GMoX8YDD3GO9gKtl6aRqTWJFngiaUouQieu7MAQlYBNO9i2uKv4L8BMqBrOOTPIKmaBhS/CuC4ndVMEnN5ZdBDShbee+nWcGM3pD0cMe9dTiq0TpXNY7lzCF0lgIeyuELOFDpYbxarKri4Rt6FNfIvQHNL8eUKwKRevrCvwIqEjGGtExF8ygnP+cw+iHTLbEQPSmhK0Q8BDiUhBiZ2SuyV6wA40Z4jrKbUn3vJg3KFLjtiVPO1jG0zXGH8Jk48Isdghj7Ha2uTKYpg3oXkLlkNPAnj5IFYQaEQMQCp4NoMHRwZMkcDzAjQb5ig0GoPfWng7UJ9QjAJC1ZK2fdxUTGln03gqmoMEtdjavo7U0j1eQy5PS/urEwFnUMJSSblqn2oQIDu5P4gWJlssxjGyddVYHhMCKoTcGWpCM22R47iaC4ELoWTc+sW4YYWh3WGnV3gNzmm1LwHeWKAhjppP9D86MyK2qro7D9rwUBBADKczUjvZycDG6uyYvM+Em8h2/BMaKKZqndnOJ7SXSArnRHHtO1uCU83zfN7m+ZwXq7z7U+2F0D6Xdhkb4E5k0N1zJkd5yaYFfcsB5VOBbAu6czAFp9fzpsuZcxyc0WsuCt5gOieMuhYNzkr3iLOzEfwrR8f5eG4+sqBBuDw+k2FBFsOlesoVdRlkpaD8bDfTztxP9oLa2Y/IvbMqvwsz8Z6tSlzUw1+/9dTYWLQzBzVpSfYbPSsWwKTNxPkk8/2Lr+i1tOM3iLQmOgi0xSRJa2F0+wQKwrT+EhYUw3Z92JxRWagefzzeViUEQsbq6CK6swYS3Lfm41rRXRY/BM16gcCr26dwAQdrehj7ogDjZEW+GXp4M4GUM34KEXFH1fkph+VxbgcJ9YzdUbsgoEbN3Wa1Ik+ALnzLWGi6ypMrhoBJW8+OFdHKY/HSoFjDm8j7w0xddpB1VhHlCBj1os60nHGMQ1MKNp6AmnazopJddTc18Bp1uMZMY0xpieegaSNiOGNQNqeevlCCEBHhi5q79a80ASxnmpp2xF98tnhCzNsx0hdwRqSdqKkZ7bVwwzOge8n+2bluTFQU8r3pdPgnTq/SXXsA4zK1pdSUrTb7YiKBLUHdIoe0mJDcPS+71ncrodnpcKWtHyfPBNTFAMRaLnT5IB7EL/ZzDE4AccUw1jhNaaOsuO90rBIF/Ix3VsdjYHvp0/Rl5zpgvUoU6OZu3ux46ENO7IP0bbUmem0/FUgLyNRg4+rE+O2At52dmHilkEPjqnBqiXVzWr7NeFjzEFIMitHxecTgvmTbHZcAzNlPXwJCNYYEsi7WpS/oerF73tEajcZD40OOrhuwySKRYDvC/87HJfFq3ljpVwxaSeex0bn8hP6ziQ5ZatXBTxMpC2pHj++Wv3476PTqt/LrlD1aDwEw1gDVf56zoJ8jy25PZs72dRLSo86s5PaicygdYNEcUh67XTGtnHyuracOhqZRHmfvB5WPaMjRmzg7KrDGpfH47I+TTvxShq/IyHJ0tWYhrf563oyHKUdK7OC51SWUv6s1EQSQ4c4x27+wNIHaxB1PaEJG7GjUkmD5EvppO8u3XUoUKOBG9vw5dCY3XVmGCEIhfPh3SMGOU9ZKpKaMRNeWJ+wqeoKvbcm4FmWV43Zfk20dtPQ1wbbHtYY4reHWNe7p5h628XWngfhLqEaL2FyOouLNy/o3bRz8wKmffoygMa2yUVNlk2nyZgR/yppIHxwcu3m5NjBvZWVNOyZm0WVxECVRjWPJRblmZhlG/eGEE3ZIcpguK1Ix6EdHiYFhgsJCqPeSwiTKWWD7Gv+jkrcVKIyL5Iyt+j3s91Z1udWxMp+AxUG3EXwo4x9L6W7UpOBvZQDF1q3Jv0yzPXn5rhzU9EFmQfRwIRarWhGxBtOFkTJ32zy3OkD63kkJCqB4qpvmWjIpmhsFZxeyiGzkYzSmpaydOn7THG+aRPKsbS0NKdW0yeHoAS+azMTQio80K8jHSTmwmhwjppGjJncidVkZiebFlpMjlILDwWe0zR+6Ly/DcLHURlsnzAZES6qzetIEyOJs8OtMCMv9iz0AHZXVgk83WRRxFPLacsT70FbJS7xeqw3tGO5bTJXtfzKZ1/NFHXIpDSrBqPzSVPKmBuRPaOCIKvBwWg8PAGW3te4eTZvz8iNjXqCh38tteIZrP0eBlj/btqDXJm2rwJz1hxWq3Jqq4tpblbuuGnchjXSA9sffwrJoEHJ2GP28FBhD2S9J6UJFN56G+ya+lxAerCsJx31er9hSqSBuBmekWYbijh+WDAFw/EENtF5HUCjKE8zY3CPyKmNrJzKhR5+ymGnLuMQFpMEOumgfHOAfW0OP+V8A/3elmVmvVOp3UBLh+tVnz2YcdM1eN/hLeD23HXOUy3FPu/GfOiovrgHXZhr0ukbpMuQ/jS7QAT+DhGfiCu4QEQTIRtiT+THvdF8/XCIAKPYKbUyecQnMGCmvoY5cVdSTY374hozpDXaUbHQqTl0DEn8nawEG8/fXB8AYkebJ0+Vjc2fd897DAg7pTS4orCbo8/feScqsnNm3P23wQ3Q4amotQ72xbIT81gq53p3/VEsc+ImQ1NFZrOnlhNdenAl31bjRBPhIWalFPVZCsiy0BeWIhDwFXcW55ZCPiPg82ZfzAF9n3vRf7XFp4XN5/Nss9bra+LnYPeDLE45Y6Ialp+14iTCaojXjeUvCCEbOY9ZunJfdX0qQ2ObPUFBqyZbc9Eowr5eOUnP7L5eLWePUbQ3JuyxvC8sZCwewiNirhrF1Z4Y/Yc2jbLY2qA8/ECYMS2L5qFTOzU0NwM4SRhrZoyBkOHQcJENgvLNMp7ZEw4VQTpslMYXYepBwxrvxjjpmCGkNYOxckJDAwLWdatpfq+r3G/atBGeGkc7ms9JmzUEplNJnQ6ZCqdPlbQusGbCuvZEm36oAA0nLsPSJttlbzcrQ4E9GTYbtbeLI6ybDt1GxsO4cs6I5HC8UyM80jRIF887FUYEydb0jKHewkwFsuQe+ZMCCKLjFXBg+u1zn0Uw+15lBA1fRq4a9IFw+j87YXVd1nDvoc8f/83ufvyrrQlWbso0RNeL/9WkGpcbgwqs0tvl5HyU5Y1Jv6e662ZfwbRZHau1oPDK+g68zSSKIw1q6IXoYls8hXLzpGnDRfoCrUhkPdG+ceaVCWTwSBihRsU0Zn5ByK/VM4jSAuw1M7GjULni6BR2JOed9jYZ7MJMD7NrDAfqKVkKMK1RBxrtipB8eQmz4jVJRjVl5s24+5R5kZQCoQTexeF4co3v1gjmNDALUUo3rjeezE3iTzB1EDWgjevYkwAnAJnELeYRTQMqCyt81pJiGMVj/+aXldrRnQS3lPSFWWLVoF0PVstqRsbkyLGxQuZU6ww6ztXDOXE6Sawo6dP1lujacsxKBd2Axe94n01Br+3nGYSEO2kMfAHnCDvFM3rrVuKmUmxYoGu0gSFGZuCzsgJxMBLzfVRji4h9xyebGm2QdqaNqqJT/fzYaOVZwGxFRLiOHPYuLbP5lh5bf6XImlspyJMn9bf0rOWaiItevxqUsYJWwW4cDiOFWMtuJscTX6ZJkDKb7oTJ+Si3Fmxw/CuAnp7XcKhkWDRbn1Ki2Exi7jDXjHa+ef5mUI5JrGNvy/HRafWacwXV5sM8SNxdDY6HTqwh0Mx+cVj2a87+BgnADRHZBY0nOnp4cYlgWOXgwV2IFnwloPRY136eh3GC7XYbWteBa2478LbtxLJxC3T8xsM33NUO95gSPwLUvkHC7HaxF+L4C2KBWn8z60R6NiU9lQvkyzF6xvex1keUIRCtZ2RtsFBaOpJIG2M7yQ1bgfuqpblZSry7WQ4IkER9NHOVITwzFjKIsxbGDWLgq3chuWTGfUlJw7ie1Gzvlg6ymokRo0sqDqATYRX0FOIqrIV7RdLUsA+2BNYG5I/KhR/SrgdN/n4rojVy5p1IsHmnGnM+Fu9c21tVByUrAx2yd7i9GNxo2i8+W7mJacaDhtvfBjQ7z7zOTefyeTGe07PZ6+t7vnlRl7ZEUD30RasvwVszPZ3JVLMRXoL6GI87m8/5zlVWQKiUr7EAecO5RF2NhXDQ6Mp6MY2wzUeEbaRrdyK2KCo5YC3Hw3PUqUkvVv1+JF0HPbQT3vVhEB1V1hA+V1eTaORcXR4tHJeTo9MFKBHEzPULcYGfFTC0y/kJMW0kZyrUuSJhtApiQkGjRvoBLLFk+xoUr6sTYIIb9KU4KrhQK073TXlu3UeQ8W2B/FLxDY/pSqnfmkKlKHVaPGrPC65bXV31dt8V2v1KGYa/UqJg/FgnCp6bAZv2MsLd0C7wzJfNWTDfd7Ng8mkgzjhIdBm4agxfVeUzTFErB7GbpAcHwNZDdOEB0IcD6lHScc91N0lNCTiitljqffkg1ioewVW/Sqf7Hfjv/1fdtz/Hcdx3/itDlkqzI84uAL4iLbTaA8GlBAsEeADoRwAYHGIHwIqL3dXOgCANbpWvEsVynRw7uchxzr4rpy7O42LLyp3P1sWWU3V/i0DKP+VfuPo+uvvbPT27C5Dy5Vy2iZ3p6ce3u7/9ffXn6/0YFEl3qfCbZhPU0Fo26HbySjgf0gGiUYvxD0ZmFdvJwTamUoIJCUpdCsJGWLiVygyZ7ktR6SbzFPOtklsuBXMl38Mpwte1TI2oJWuOD7IfXcgyBdzauv39/bS91MNppYpNFWWbShaxOXjDmSerIF1UeMNBd1Sjyo8Gi5QAy61BHoxNVc9CrmoKmvbRWS9aJQu7Zqbb33f3zlR3IOdmL1918bF4PwiwHbJnKTy1SYhzsULsNcrtAn1qhcPjzTON0YbDqNIwRCVFJ4iyTmncEEXpJqCPdPYeU5w0XhyLSh0eVAs4yZAw7P/IsuP+sO2pR1ycwKI7+NgPL0bki85j3/MIRrghPWIRbVQB7slRgROMjkKiMhie168Wv9O/J4B1upu4eGFPXReknjZ4Aptmi4gtYICfXw1eUVmPJLiD7rrDC6LYwoOWB6a+FMRGKGs7jiZlXl1P8+oi8rEwDu69dGJ42qjx0gm3PpoPgKs31Gv4MZoPoAWAuZwP1pPDdL2Tpw24GLubzwe3k0fVhf208dIJ3pjfTTvdir41XlWTOQMg4bPRCBpSZ9R8QBESeEqEo3vPhyk27TltpwVJsizNAeUUZTMP19mE7H4xYiVsY9AwlN/E4ts+gsuUqdhZKy9sWMea4ACaBz/aMEvzxlG+V33VCevQAXbwaWaxvVudblpRVt2wNgMXU6mTnUMwicGoE7z/FgfhUb73auiN8+b+AoFdto65EZFonV47fVQ7yA+7Vkbjpu5ZDZIOJXD94XVgMm+EsTgwmgE9RStMFXhoFRc0/eajoYrl38BF4C39RhjJtuu6bc/k2xB/fIJCNglkdWVgijY7ttS0MoFbMV38g+0hlKHVEfeFph1i4R24YARbp0TKLhyIA2bm5zgT3cwQ9r02OAQW5HHB90H5V/GoMD0ZgytYAh1QOLXGiUI4fo/U40gqEyf29ywHnEMScKMXJpzh6u7FtKd44JUKRPIyM9t21J2ant1umgztpM/Pc86c+3SZ/T0dHLD7bKyZbtreT4czTs6o8+Xn8UWXoIWarDY+g81JMFCWXr7VAJoyW3wX1D11hE4QdrgFaW1Fyck7ZGIitlvU0eYs7aLuOp3PpBDPTAOiorNja/+t5beNzoiMokQ04IRB3cJEmcR3U4xSsGb93zqv42AINz7HzVI4mnLDWHNR9KFHJZuI7ZtT7RbhPC54juCV13VkXpR4FeLJZ23ZrLPvb2y6BVKnKMr8AvHldJibX6juTNEDjSPNIeqBvIIr4tY1JldTvmILSC3vL/eP0+FiAjdN7S1apL19n8FzkeEMNxh894cIMsoWJ8uJrDH20TlcumAmkHiQHtq7YjYaF2fPcr3G5dvW7MO6nkeVV/eOut3dAyD3ID0MVZtVWJEP0sf4cBvNUxhO0XjDiOiYGRW4+83OMEbgViOQO3g7rJMkGSYHIFQVghHEHp4xxB2f1zDNOATUhK2V1dYKmGn9keJ+2VYDEqlAFIvch50sgxVZoLZ/RYzJFbbprgljO6ewY/GAqpnhA7H4gqABQily2wUwO1XxO+EQLXmZlj2fAY/cmBa5VHbQPy6tguwU4rXyV8by5GTPpHyILsgqlS46GmSnpkmypsC96GtL18Bb73bfKS7OBhQoMkkOPqDN//mnP/3sk38+fe+np+/9EwyDX9Jls/INfIZjd8LlVVnEQYAYU+ULS8ao0Q/HhXl52yzEJE2Ifh/X8fLbbXk3811tE4/LTwXPrHk4y4QzW0UR7AwojKCMjFatBQd3LYU6lGua0KGTNiZ4PCARAz1O41I8BqUpXwtrw4LBQJ+dJlJYrNYqPegmHbwbtAjm36PBHT1qRE0rfDwqPqK1TMgTi/0eg1YXltNoTLbJIriGb7tDgHJeRZrZe16nN4cLT5hYU53PZ29EMfZypuKKjmfELJHEl1E0YyFLpuk5HSzT9ZvvHPAa8aw/JmmWqqClZaid6IoNnb1/8oR74b1cKsYTPR81+citjxHBz9TVKdmujYYzxSUjif7VUUB8lKZ5ZJLFI+qXoVHlDClNoFICABNxXSnCQ7qhlbL18uws5dQmQeaFkRxuI7QRsssNmLGBIpWQanL1KpXAyK9hNBZoTPIA/MiFMdZvlGIJEL7XMWepzjJEpxovPB9AoqGuFyMRcOft2acqGRpvIxma5DKEH2rAJkbjgM90pVP3VpMdTQ1iVZRjcI1ZhCLwTOzzyklwP93rD1XyOPoRBxQWxg/pR6w6VJoNa8yiRLn5/ws+MGEf1xVK2Rk2tOKwB/1jwT40JNl5NjmrGi+MotxFqtbTyReYvckaldKQ6lOlxDybZDA1ltk5kMzGnn5CyfsixmXpkOc8oG2Vs+5V0sw1GbbCqmzvxMUoSzsJqueRQ1HFn15CVKE4BsnPK70ipqB31Y7tlTJa1Mepq5xpy8JloeRyHD6R0o2ugnbhGHNwmlsLN2+uLa3cXW9hEF/x9eJia13beqa8CeqcaCVmorOoDWy7GUsX61r5GeqeJGxT0LI4rSahd+pN8hyCtm9h+hfCZGxLMok+HqQC2/JMXcGsxlWZqPi5O4ZVKtzgM3VH5SNUUv2UR4K/j3744iia1LhEMz5nB8aYiF4kBDBDzXB8n3W3wdwcghBJvp1UK+aC+SKQhM8NHjx5bhhxtboLwKbPvVB96K3nWK0Mtjp9p8ZgtJ6heUKYnwFvgd0oZ4lMDlWWSC1PUvZmcC9M38wUGvaZuWipmMJigKWXTZ3hlYNhsTMUmUvsWT9oNov6pWcgb3NyAQVCxzdbjA3JLib1R/bQZwq4V5eM7C1n3JLORRjzQRyE6r7NDl8CchBHS5SW33/G3jPOkJ3+wJfsgKMn+eK7ndxA5xLQpIpNwgM5FnZ6ivwH9bIMG7Gdh8ABTXK9gibkrp2KS99Jl2ksCZNkpLeNZ8gxpRDa6/b7w0pK6Cl8HnA0ZFzGS0XHS/h6aTbvlO747tIFQpsVF6CCxmRMoA6PTZkwXjmrQhdcDqMWMzME7gAxvTWpLRR1x+INk0kM6Xw7R20aT1Vf0NqgQGFeExAwfP2qyUbtrI0zaNTFJSAm7Jxw06Mp8KOnjeApwZoixGz7El8Jtiw9dlG0MGRtqZenw4dJt4I8tpiplz1MZdhhZXC9COSkroULbCcBoElvmwbdSZazklrY9/wvqHcuti9uKlULP9O32uFOrLI3EOW2i8GZeIDx60J+Qff5CNxJSbf7mHOrmPTqRagV6pqLHmbR0q7ixEFKeKGYVX6wbYl/UYoiQIgY297dNTHBnxVZVaQ+ozhhu7EB/CwNXYcrjo4Dfnz8lC9GSuQWKHdKT+XkZBZ9v5Y+Sncr4c3WcmujFdxaW72troPvoOifhV7gRgXWeMLwVb48xWHoTYF6FujeS8Gcw+vcUC+SLCKWMBhy1ZIcS0NWDJH3x/ltI0+s4BjX7KiANVyCb63AOmUGTskswq5l9pO40gy+otGcZqNxgJo2UOTIrtIIzJKCGqH6RMKfCgoXQbf8GU7NR2EsavCRy1G/CMHc7qyX4zigxWJG7Vyl7spRCVtOCgJkWf4IKyc7W1nLMlq5Mpk3Fakw82mj32GaZcl+6hfJitlevxB+6wHzK+Wx89Ny6kSiFI3jyZMg+V4sZ7YO6CIkYhHG3sLz8gGmORBiY3Pjuo6HC2w1RiNfbxc0WC3AReWhfgUUMXstTQrk67BYFQUsV9EtOC1t8flBjpDCFrVvC3rAM2FLJvvpDnYqnKfNEpNgrKTGcXinlRJtxSR2g6FPBhXixXALb1Xtp3kAMiqUjjCDJWVZKc3sNC8ARuBjTXOnhjJAJxfTqwjpZEpMglSSfaFZqLMJszA7MW3Ku27WdnzK4icb9zT8RPoIjxYXleOop+wfgPWeDPdNdK8yleL1S7KMDuAa3MJwH/gmlI2D/oCxa/SyD/FSWBuy3wHM5eNBWhe2JK3NYLEZyIaVDGFXYGrdUNAgpEAmupmj7zOJOpUbTVTK2BemDnM37axfEt+lK29aQT5LBfQlLAsPIYoFYXYmUGzuD65emZOfDlACm/DJ5des1pie07U2a32q7GFVmLqzkoOktKp2w519HrPzTaTlCC1Zl1ZHSVQ+Z0+VUnCWrwQutb5lnW361/+2A+nS76a1bn+/ouwlEIpmXRQcplm/+zDVterduR0V4LNsdV/2pbgbxndESS18v/Q5esG4PySicm5fqsU6AO54CmzKxb4d8RUjf0mxCbUcI+9cId9WUODqI8FdtiVUoV0psgCnUmjIws9tmcQQA5MTgtJD6G5jYgjn9bZYORewWo6q1fAaNNJaJ4Ozf1+NOSKYMSjzRiOYM79ebwTXr127ci0inNTjYD3NEcw6i+jy/gVGj840/JuxTJFVKnz2jz8//e5/e/qXP3764fuhPXJWTgwRba4ih6P0QOdCdeurS+sbSytv7qx/bWVx59bScqvcO+/1y9uXLGS3//Tjpz/69un3Pnj6s588/fDjp9/56On3v/XZr3/52SffOf3ZD05/9PdC4SiKbSN7oMB3IDd2w5jZhrk8bE8CvnKC+enKtocCkzbrQfUACgFB6gb7q0iaoG4C9pS25mBi1vVUODzawHu5QHP6A4dXbst7t3VrnyjuvR0LHskbWT2Q8s/R4C0Ev/TtJbEl4sIW0pUQx0fTPCD19HcB6irtPaytv7m+s7G6unxj9as7by5tvHX3xs5aa+Hmzsbq260V0QcTH4OTZHriHijbBBBlz6GnWGSvEcUyw89/8bdPf/TTzz7506fv/+DZr/+BFiCmseZFVGOp1vs1FX/20V8/+96f/O6v/5f1nZKiUdJknCt51qhyUvCNnOrf++mzT/8seGtj407gb8T62NdD+uz0z37w7K9+ffrph6ff+pneWsXewpJWtQhkEry01d8LNsP1pTeXVjbAL7m+9OZGa+02EFbNLyZ4hLIquaPRcLAJrXzwTOApczG+mPf73WwGyFx1Q7xqh+9kF+sXCbIBdYIEEjby2y9lECq1vrGw9ubCH8LWW2vdWV3bAOPssH8YhLXaTK02kw13ZwirT1RczfpHw9209k4Wzm/1dP1aOTR14H3cFDoCJbd6yl+CKTWVShc0guuzO4hdogvkw8fi9dw16zVcsd0HBnU9eCW4Pov/ZxXoZGvpbn+ojzwN1qTznQmvLJcADtvHS3Lokb2wMBwmj/Ge8zDhQynCMWgdBD2XaymMvjJMVdqEnsiDTb3QL19+ObBrpRe1LMUKCefYecaHIv+kM0IgD6om+D2efTwuflTLO3mXw5yV1AgXc6zXCupKdZ0zC4r7tlT4QafHsYDZg05P3LO2x6WKQ5rsjHGpxBMek+p8NO84fNy2cnRcF8mnSu72u0eHPbshfiYwQMe8BdHhqsDMc4tRf+kXTAFTWD0QpI3KeznsH9tdhAdeUsAW741grbHya2XqMFu4chLo9KKI6Ld0OIDtgn/HcKk7GPGShPjy3WT3AIqyYyq2k730vNiXuFErkVp05HdxkyKgSUzLC7onlQJziZELkRW+HoQpx7+ayKmsHoR9ukCJva2Dj7BKiZVjYWIiMDfQVRZ2d9MBVJYMBt0O4dvNvJP1e6AbYUBR0q0HC/f7w3wdf9TyzmHaP8or19EXOlKrT/lGFNoEYbPDtrk8Ows7Rr/SSUKSrBIyUkx1CKGXYST96LDLZr4u+rW1hT2rNOtbW9kr809eimY6tTxFC6VTN9qMVd2w3MKIMesiMwEBHRH6Y3BrN2sU8+gDznLyOQkBconCMJj56BpD89HInXXWbIyMax8tFeG7EvS94GGa0cT+AGxikove0FJGXHcqEgcwrQoRazRvZy46KaY3UtBZ1lGjPiM1rifteuwYwP0Bo62IeSDTrcLzHRcYa87QHcZbbctR0eWBDgItMlCeaAJyX+KwgcdDoSrTAZc0aEPOwUr31/Q7HLq1fJgTBM1mw+z1GjtntRFVlRJXaOYDaz05Dm93ybwo+nD+T0UDmsICEUg68LdybfaK3YoTpGwDVnDFtMLU2og50y0w6BL5iyQeKXqRWeGtJDuI1d+HyS4YfnvpMMkhDhICPaCjcTBMeu3+4Y3HOYRU0o+lHq3wTm9/PdlLW+8eJV0tZfUg6pJiSwiXQTcLPj4IXYJ67eLZu92OAnvVxXWUU4xFb5ifd5ZWdm6trt1e8MmHu/1hShTgKC40tJB0KKuHIhzgtp6m7bKa2unDqmNe1XXB/3TMDcOBDzsACxNcATkQ41oUCh4VRM+xLjV3DaVFVUQYmHnzcXQZrX0xE5UrlwEHYx2P+UqoScVaiVUJ3IqSoqeZ/UqYHSSXr10PI0YeZ8GyRheYKuFB+shXI18xkJUWpVcRTzjz9c2F6h8m1W/MVl/bqW6fXL0yemmGjhoBSug0cVPd6pq6jaS6N1t9bfvk+tUpql9T4XTnHsXlyxObSXFnNMAGswf+us7+QR6JhuBxoR1+h4Wtl6TMoT96L1fCIhTAogJExtmalRtHe3vpsAbrG3sSxYF8RN2KCkuwm2SZUKMA5aTXzuhQtLwbw6PdvD+skJBCoXhgpc2TjoVykh0N0mEFbwMK+09Hwd2jhxr+sBzbXI19ZzKi79S7hmpM2jxHYihChLRzqrY7dEeHA910AKgK/IwD3Te47q/GQqxffe5n7pIakdeJ5MrReVqh5GmcYqt/7DiR2vc57YPkpPiNIqiKWrmnSHhnbeHN2wvBO/0jAKhB0IagEXxlYXneKQHXGTv7vR3ADA0aweqKW4DQyHbo5pu3xP2j7PEOy7NBw04avrjWWthoBRsLN5ZbwdKtYGV1g8xs60jhNADMrmCj9dWN4M7a0u2Fta8Fb7e+xhiq9Bw+Wbm7vBxNUykFlO7sD/tHgyyodNqeulVw6tLKRuvN1ppuAFQRiNMBKcP3DoJH2/rNzdathbvLG8Hs9P2i8PKgIqITidkV+4gD2FHdV70I1lq3WmutlcWWM9IKhgHz6i18pt84j0Ueh07P/SQfdgSN9GjHEAJjm9L0MG3v3Kc5VQ1MRSKVVKRk1uCixo5eLHJodATT87srS//+buuFTRsF7FpT5u0c9718ttTgzjdR5aMopfDSys3WV/2j2SEvvorLD1ZXzDj5WRR85a3WWku3KxOxjiGXipOTF7KmW+99iOYrIca0ZDrTarND+qbq4xkneRybeY5tQlMFCesBvbZst+x2MRIcXsRB9jjL00P+gZZg+FO1ds92vEAgR0PhLH5pfXWlhmELlfb92mCYDpJhWgnXW8utxQ1m0hghScycFg1+GzTDCO0HAJDSJBBqtB2A3TN0fT2Ybc2AZ9PlJ9Hg0sp6a20jWF0L1lp3lhcWYX1vrHKrX15YvttaDyrNOGhGYVQbHvWoLuw9CVEALEpV202LmNCgESBekHSA6WjQG603l1aCpdu3WzeXFjZaoZv5kWpjATKg9MHz5vPF1du3lzYgFSkrdViyPCOk+XJtdXn5xsLi22FZIuN5FYtcGtwq3ABowyQ/gIMFptau5ZlmiUfMxD0+87GiHUgGVXnpBH+MonsRBpBHtax/mAo7Jf1VI9w4kGvJjwbM3AklFYLMwvJGa403gGohWLh5M1hcXb57eyUwdeBivjcem01itGNdMfeKAK9BBIRaQkRt3ywQRzEL0CzBf7ZpyIW3h8T1U5lxyC4G+Ds7xFyKdeBLwrYtvIM8WTsUNQCvmFefoeUhAYTtJAgJx/yo2A6CibVFEcPk9HkTbr+o9bHXSbttWB74h1kdNC/nXheAuAsVjODt40E6mrAyzBYllssChO/4VLTaEWtvdUXILea5Oj9FyaV1TU7NPRyft7oCgxc9SrczR/cSQHLQCNBIqz51wqMVjLK2JdFvNy1U0hliRQUzUCVMAQ7jBE+N9uLREKKnMeA+vXzt+sM5C8ydKnvn+AGGunWGNXKIv53ifTAwtZ6wDbUehO8cP/B8THd/4O6jvurGGutuv7eb5JVNqcBuXgUHv2Ukqrxz/KD2KA6uXPa+eYxvtgvguoLyJ4G6nMa7/u30cZ3Hox94BkSomRy0NHiwmyHSPfg5BgO4Tcw3BcWt4cyauFh3opCWT73wr5pBp6dtJhXiLzE8jITR5zDZ1UYf01CN+qatQPSx/gl1eExCvOlx2WkQ2YhGY7Atv6gLEXN2tBd1IxHwYbov1sPYZLHhWG7s3SIKdMrQ5hFx6CLsK1GwsE5/k7ij93xBTGapBy7AHemNpg1yi/1eLwWMXLZA6qZV7JNkpdyFObtJtTa+tLpk5HYjwquUe3gjgbM0dtrcT/1EdDhYWLmpP5bPl5duL20Ec/d4QA6rMhhQDQ3EZFFQdb9TeyUO9mv6dj5kCmctm35QiwvrrPPyAzVMHLvUnjs0clvR3wcKdGpaa24E+2bUnZpGimryaHil2yviCJM8ddolA2njJXTIXG4OXfjNRI2DpKZ1VBiNAhZo14Qes7BuLvTq83pxdWG5tb7YqiQ1c2BAfZ02LjyVOdOiiZr6NtFDr8gEz6QaEkF3jinRpsdNmvPCKkjkE6aUuZ+qLKjyxrfRFDwLWO2hTtu7abgrq2vylLT0BsQEdhaevP2ldw/dVhJvQnezY8s3HqPZtzDDqqOvjOln6CcH3z1zt/OJe7xg7j95b61Zg01QSBN4TP2D4HjT54q8JKzymvSPMUCEYD9p1jCtqp18Sp022uZopYjtMxXtrgnRS0H3e7Z1W1slYrOA5fJ1Fi9m0SU5Fh6r5K9CaF1cWG8BzVcCI7BKsSnYcN5dgpi9lZu0qdAKdLeXd7reKnm1YRUhkD7k52I3ixKEhqFr73dlRyvu4WBtSN5qY9lxCc9FgtFzPJlMk76FWXHIBCRaXYMbfcN9sasdgr0RNGUyudW1m6214MbX0I7QCJpRcLO1vijmdtg/7rTVYTA7y0K87fhi+w2taQVUoR8y91WPfcl0qRLG//fUFfmimiENntl4zG/PtLU1v1Y8UXJETRmiAJBFkYGZATdpcwQm9wvvmHdHnLOPaW/Y71IwtvfsdjrnN+vxOtdHazjmaG23l+x9pgVVnGyBcmFwCSw+al8MVv1XjQkIj/sdvqM6LzQ8146ExiP/qKQxif6rTEqTe+zwXD12ArLBUeNf2pToqyV2WRJdO7UnSF+3kAPSRlzgzW4LO52yJiLPmHHY1AgP/qwdj9yDp9fPFaKPquyEzZTaQjlycxqzGRMBZ7BISWJjknawWks+A/6hHrfLkyH7BH+7Z4LDG9PrWPkgCGZmgrfTdBDkB2kw7OwepEMIaTrq5jC2pNfP4Ume3AebE5SBvLX25A+PelmQ9IJ+t50OA4hLqFlXt3kEzRrTCa1rp7/96Nk//jyMlA24YbIr0xM75z2ND7/8SqfX7h9n7PXmX0GlWZ+bfTI3Fymvt2mWP1YhYaou0yA9sRrUk/rkSSC67Y4Fo4YqPOuYgMx01O1AVFgVUmApbhHLeB47U13YDhEI1IurK7eWlxY3YIKDm6vB3Ts3wVq03toQF1kVvbU4lD7CRAXtmmqCxxYbUhXL0ivdnXu0AU1HzflqyO85I83GM1BaUAkCaJUwVhV9gaM0IQnGcivCFXoiR+zrjeDqq7hLZza3tgYni7sj/GdvtD1zRItGpQVRfJpnAvG/XGtMW/FLnzIh94dH7irdjdZAFQcqx9U50woimlp+iPGLhkka6EmH3/dkjl/DdAsMTbXI4dIYhFYmIykxW+X6bWO8C+VmsgOhMEBDZzmc+frspUqzsbXVjmZi3N32iY6TeJcrFzXrmOS2L5Bma6t9MhfPzeoAGgySgHd8n4x+c5i09ez1RjD7aI//4ztbVGcq+ojSKoYSwZzTxRpDRZXG7mAAT0Wr8IKKppxtopZLledZy3Qw4Ub5AZHOWasw2are2oCCWPPKHAB3z4aRPnUL9/VHE30/DLLo1fMstnyByjx54uQNZWmHVKao5PjlrE4eNRENEWe3Vxi6suGqVtDTlAlDm1bImMDysDZloP1FqjBs18Bx1SyZrqZlmqgpxYWsYF1gCDKmDZkypboiDduO7OttuKQbzgM/c+LFpsgLa61AK2WltGiFFh/WUpZWitptmdnGqVwdUFONxFYOJu8aofY04DAWPjS4hIredOM640clHXUUvDn83WkrfaoZuuxXqqN6YF6ttCDsktld4ShqPqIUXgv+zyvuOxtYpZIB65AsDqCNUxvcxmi7cz4l81wKpiWRl0euojuB5s6DoggMSQ15EpeVC18OyLJ4Cz6r6nWQ9yavRG0ZEDFHuCjdheYu06azRl32L/2c2EU8nlUbkd1ATIc3VMj0i4OSIbHxTryd97k/vcqxDMYysVfFFcymPquDYvRy5CV6playnd2n2sU94lKkZPsUiePxpUkxydm2CqVTIO1oBoa+BRQFsjg46B8NMwu+MragW0k+5zPjDrlX2fU1SIZJt5t21RNL6WX5t5jYwsXI1K6/oBHwntIx+pU5TL4bGUniKgkSLi3GAqKRgqkH4EPmUUOJtBd96yLvHemx8e9MGQSluA0wIRlrAXEZc+HWRRsaCWfC4S5z1wvcxYfJqjPaq4s3c7NWJL4IN/Bui0J4qchVr91a7kKfUxYkXkL8RVTW4tbFQpMqkk7tKuXoKjHvDADmSRKydO+Fc2G0ddHB97XMXdxpn71He54tt7MXx4pSg6hiGi7cj9npoAC6eH9yx+8kXUx6tnNfK3GvlSYCv2C26JMn+qqBQC3mbHAvCtOYHNRAv3FJVgsAE8BisCvwh4aXwB+Q0GdWKEfiK2RJ+Bn+pb+jX5gJ6FWhf7971M+T8Pk31gvdKU1np6hdSmN4JbiCO3WWuHBZ+hQLfbncqG130GM8oIkrW0vUAKwXAhBWDA6UR36gYslZnbWRkU22Y7PBx6+msZQ+D4OQ4UplR3PkEU/OzRnEGemRU2wWwZVjR5lmdYeEhnuMojGHOvMPJYyz0uaRydXmxsecszNVAMrquC4c1iw0w7axPD9FwdjmReo7MIO6beEFfHxdI2eeCdBU8RFukmV72QvX2KR+0CcAtkhA2JYw22g46o/uxli+69kpT57IkJtKFLweXBPVqYS1VjV0FZrIpHfamawuRdHcFt0dqV4om6RbClfqBJndJpMrr6rZ9Aro5mUp/DSOHIwSoHpOVC6thexTvH3bBBxnAKrDllEp+aoWiGXypjTN2RK4smNBHJfVkROIsOlDFtzdcdIwhOCNyg3UlOSIesl5j/SVvoox4NAb5kHa/CfSJInJGeM7lPZojB3BieXW3eAN8u00xovVShAlwkBYwFGualxqu9KDKjdOflBlatrR3DBOZzh31PuhufoIlwfNBOtdeNjJDiEQvTyDO0WoPK9d3jdclaf+uGY7J73zbxfRBlvWl8Q7jF+oOY/GTLh1HjFZ6oaE2rZcq9UKfYV+nEilTyPhTifojrHkTEPLOODQ8LIjIiijJezqSWQp10yLpTiMyWTJc81+bpoDTyyT+m0FBYpSRnmEw7J/7ApWwcsvW3OKHxn7p9wAqgZLYhsvmF0pDtpW9qE+W5NtoC5b+IwjslfHW+jd3G+iLcD3kJU8j4Ik620G/s1WVz4eND44Lh5zQ59dxZ2J+40sCaJhPOlxOyMRUZX1K5rFOwKuMOCaIehSY4P/vRTMSRGg6QtpgbMd+qG/AMXqWtAM5oI6rJLi0hYM5HjY7+3fAe8AMYJpuAA0JgIiAfLFfiLY+1Sse1L1rsJrlzi71js1UysEURvJjHmbLUadhUU54Ub2wi4eE3bQZKnjjL+39myzCde1sNG6r/FRsW53yTuHnCsne0LcJ0nOTuBrYQTn04kuaAEOCDZRDHUW0vwY26LrJCvS0fXDSK3T8HbZyLROYYmWrmK19KlaEvFkWow9cz7Br2BbHtjNxSdPQ/xd1bZSy1FsTsWJHoyiFdYcm2P4nRl8kbtNYRaW24PDOFH7M/HMsgQWiJrq4I9K3K1qhxW9cXW9ykdFedLqDB4tltF6MsGmMFsz1aIy7m5LkyQ7OgfeRLFxVG5GAK2jpk6aOAjxz51Bp+ceBVrdhC/GaILv9Ds9lXnyxNHujHqodnkhSMJR/CapcgVR3qvjOUqbV70bezxM4/IYFywRF2RfS6Xgn5jH0o5NLTsZ+2pF8qfNGjdctLnwaOwEN3Oeo8+vp8Yy1HGsuqnKjVM3dWyfR92cUpUsKli6Ur2V/20oTCWn6JnOzS/yTOK1U5NGXueZj4m7E1BqSnV9o3ZC18I9kefYXRxCJGP/nUswfXNalO0p9dkF+MNEAE2RIUqgdJl4hNjjMBRAXiVnb3niKF6NqtLX+fpT+ZGCjU7jA3DRLBTr0AtF+RzLHC7IL/Brnoua8Nh4l46d+VcvXQqEMjfhplhZwN6shWWskPbh42Yd9nkezCl0Jhti6Vk0xoRI5DKkKTVGfsEH03m3js+ko5ZA6VEiSWRed0qkX3VnMDuiyyYTr5hYG2XC3ZLptj9NC3SgaS5jNRpqkZvXftcc5YXl3onk2uPV7OcNLTUFrd1kDoipTlpMZERjEzwm8qW2mkZCKOwjt2akq145L78sAvVLKK/P/RLbdCHvsJau7HWI+oPfunfGaSzmE/v9Sx3FoFF7tON0YV9SV58IoXn8pIs87hqwRBhdy1gRxqubOjv+BamnYxSvul54U5xJ5JPz2CQUzCHB/Im9NJaB25cPaEByNet7bFbl888R+Oh6Pq1LbNEZRJeJl/581ZbSFQAbdw9K1/aZlMUJx2phAn162wTdqrgsummSKTF4mvvTrsY3hTo3diVNH6c6YSX4A7LPtx4UHaao+0zJVX2mIDut+9jID1oDi3CVWxG/0y4GcKC3qvy6vU9nH/aPm+NDJXwOLSOGIawp8E26aF6qmLyAeGc5mDMsnvj5Yu+lwZKlKdOR4q5CkACaKGuGppCKvdMXT7ry4vdAshdQDVum6XBeXXKhn43QqF7skDw5yefmiO0XSuT25pnUWVtikdFAaD1mcTKaNp4nGO+guDbZHXGeQJ1zhuZ4wnHkHig9mgbD/mE/P+cqLNPNxjOX/9fsZdq7TSAznZ+Pj7w3E9W1BHQ6Zj4MJgk1Mh3CiAN14eCCWPA5BeejF18BA9L1QvNiXxj8bIujYRFhyfD5xwqS9xmNFtOEN33hVglz4pzP1Ys0HgvEgfe05GYwRrKik9irgDjci21iAvWbPi6z/06K//pCo7qk5sx/s/L8QgK7/m3ou2V2zakhLaJxwB2u3bxE751ajxTTMD4GWadtUQGtDLyHuZYxDV8ctO/HcpvFMkw29mHGxWSvitFuqvlJ7CBzxdKNF1vnUuygVsWOWqMReiRWlH5Y8APEBQNu7FHzYkvKi63TNnYOA92WwQyJBYyBfn2YDB/cQe5c94B6+cQMzcvnYutGdpnoCqKkGfiC7GX9/MhnYw6bShkqWlSARXPTS94BW1p6TLffbOMDJ4Kjo4HeN33setwpC/3wDca56+hybydUWjNs7EXUrEG1Ismm2U7u8L7cSY/ZCGDfCWXkUJiTEhuz0FIW1iVqtR+RrjCCApYExxZQmxpc1RPlQyVqDGqtUsuJh4UzREFIu1diJ4vQ9h3TwiVU3/LGxtSlSeyjLSsHNlx1cW52u2ky5K2/aPKnVawJGitElAiTIhBjPii8UMEz9itbAPW/s6wXdhEH2cP30nmoyD/vBBBPNltYAR2GnCA1AAl3TU6e4krX6Chjs9bg0xpmzc2+0skPKuGNNBmmwwBSuKm3XbAJ/wEEc4XhfCnDUDJnk6QaKQIVAudGMgktBqtVUCOMSq2hhYtsXB7y3cBf+iIb/TI34PRbSx0VYp2tkha0Hgcflpr1DIRYQQWo7diPaI8TgHij4cBxjxPuJM5OXMw+88UF3nfa3kgMj7G0oIKOA8vxXMBDaP7DtId5uk8KtwzrwbhouIIJk8YQW9FdmkM4dY0N3xKWa6s2LdtNa1T19IjobqqYYKAv1DAq01hsRBZDWYKblkhNnbbFCCasLdt0YdYxjz0kD12J/QyWvjZYOAaOCcaLwtYo0TX99ttoitAgsU8MuTZhhNtasKvtHkC2zGzcwjZcgCaT9WhXBFFIC8AeGTrLs1OVkj/FJtXuTE9PQCqvRNOaoDyhG551j0yQgyuDZnAtqPujjhWmt8Ny5WzfADrWtVSMVUbOzjWlF2nXTY+87T3IbdBtqzFWddbAuGl6ZStAlcjuIPGiut+g4bvHbKyVnqvFYyBUZkG4xJwIJazN3wlmYgvr2B0Neq0gtJckNK8bXKSVDYTgbRfxtc/eXcUq6x5w4cjDIe1BufDaWstvSwgnF3S7YA8S4+Il4iiLvBwo0YSG2V3BXOcDDdA3qBUBHwGzarl1a0NCrhsAuAHgVw0Iv0rrT54Otx2QBU1nhU8lKH1N4+xG3vNBCuD9LK0b2yknaI8lEml5knb4k7mgmysUTw1IAbF4NMxkMvVCQnZKuZkfZG4mdsmRY85pOSEn+yDZT9c73wDpdu7yq/PyMcIRwPPZy1eDV/Cf+dLk1NBvGheYYO/rBNQmT97E7HSPe7s7RJsdSIcMKaKU9JgP0+TQl1hu0N89cFNVZem7hRRQOt3TWXoxxNzcJf3wpaMqDKFCXyA2Iesxiwvriws3WzqrNaY7d0ZQTL/lGxPc5X3c7SdUWFcoCBRw+zG2gme5lxBjUrDIIfWHAIq6uuInkmoqS9+l6u/RP5yKIU1KbAU4hzRCSmxVWAd0YjPx8dQWFdOlGKdqadEs1mcbLmcjqz5KxeHUx/JlsSqQNKHnRt0v6ebxsOPWeq+sl4qkfpRgmjkBdumZZQf7knpo8E7Td83aEc/5kTVvwAj8QIOqMZw6U19hDnk01G2XRmj6ge69IbEE4QHx5abVGZ/JSXXHpcG5evTm8uoNnXyq/kqI3cMd+vob8DzdS4dpD3JBkaOKWygHCLe6T9L1Gs9uozTww7cWit201xfV/RYuyulq9uwtUa8NrocnkmZmJzKY40Gvfwz2L6gOZUIuNW8QJbCINsbhr3kLQwO5uLDA0Tvc2Kg7qLnFguq99hIYBoLJbOY5i7ubw50GEWuk6EW4PXLcyQ86PQSDlonp8oMEMgsfHnbyDF/i9q0FdzC/EkxtRosxSAK9KHTNeR++6QyD3c7gIB3m6SO0JsTB8UGnmyppiWrZTYbDx9iEyi9F1qWDFKCnewq0f9jWROAV4eah58cMEGxgQ7lMN8VU3Om7iPdgT6guJJO2mX2EHcI8bbppIoecGlP80iXkB8ZIhgEdDNNZL00RyF0g9ktVQzV2F0exIkliCJLs5QQPn/W7DxH0fYd6s6N7j8KaNu+Vxg8b6auClUpTEW0dfCkyxrupwUoIi/CKUGON1jpEC/BH/ATu62EBYobqJRymZqUP0yzNzdVmOypHs5XNbWvW77MYNxvzOaDb8c07WL3gqnmyn9Y6OWYnswmtTg8WGy8Fc5GgqYKQkWuREMT5gyi4P0yTB/MFaxt+Ar2HGAuaP4R74H/1cVVYUDzvleJ3IpemqCKKtgutZyQBc6ozoNgydr3irFbqZYQ4dvNjx/zyy0z4S1T5G0akLpJAfTs4Ysf6sB3NS+v2uwxwICctUA00sIV5Y6Fx3ahcfcyrs654Zt1eg7Q+RnFwiM42+PG6XIh6yaldyIxsrX+cKYWIPS2UdfAwGVQqJ2NO5hF+s0kF2DiuT99QsbJYMiMxp2o+t7cjzRYycwDJjS7OXcG1DI3F6el5T+OF0Y/8ah0xrephBxKFunodJ4RLsgOti/X67bS+O3w8yPuW/nb4oN1BTpa0b3W6eOmzh+oy8lt4ZFexl82AV7eTpbYeCI5ouySoi1aR9d1hZ5DbhR4eWkXeXNp46+6NndsLa2+3Nnburi17VFLIkDDT7sAOuX8ER6erkj5Mh529x3eS3QcgSJZUMKDXBX32djJ8kOaLBMJf/PYQX8+QJcH9drd/CPLPl9NhhlaW0s9p8lTbSgEepoN+1sn7GDIDmeDvri1XChQBxM/8AKHhs0G3k1fCmTDihTwXB1eiGkwFPtWqdTLoAMrmQZ4PsvrMTDLo1PY7+cHR/dpu/3AG250JMdxR9WDedGrv7hCuvEIdl4JwZr+TzwzTvRmU5WYQMdwUTo5lO8PkmNsBN/xuv5cD0aBJuzGs19TykOh3C5MuBg2ClL+0tVUT/7w0o4uTzCRKbybVvdnqa9snVwGDXpcjg5qv3PWrshyvjDsJZoqb+fqge7Tf6WVbW3rNbG3NbCbVb2zD/81WX6vtVLdPZuPXro22tmaKXa0069XN2eprC9U/TKrfqFW3L0XNSrO+tXXJfbq1VXsn6/dEX7qdPL2d5gl3JoTfM8AL7vcf1Q7TPIElFGMx2l3egkB9XmsqqdIjwKHLDzJeaetpXtkMeaQzu0medPv72BmuXXXCbQtA4zu7wz5tCF7Y6kPrlerMO5B9WCyvHGIWi33ZO+p2PSO1n6uBiQrBcQmpRUkCeUOwQp0bU+e+xEKF7Jdc0e2Fr+6sL64t3dlAOxVbo4xRikqttW7tbCzdbq3ehWKXZ3cQZFa9XPiKfHnNermwtrF0a2FxQ5S4hjC1XGqrlwC7l+GGSftGvw0SQTbo9wBYTXtde1oip1e1/oOIM0kDSVtwSFTCNzv5W0f3g7c2Nu4EtAO5tL6KYkwcB0e9B0KyA6mOJZZZfADyW3KcdHIlxeEXJLFzrff77cf6SMSPLzWomBB3hM7GQgsPqqz3n/3z3z379j98/sv3Pv+Xb53+zd+dfvzd3/3V907f/6WWkKnrJNjg31FBPbPTzdIHMXYxohN3q6fJjqJ4QtehMlz3FViOcUA/YsWueKTG9IR+Gly5Blr1KN97NYwwp0er12a9E8ZOHyiOvrXVC6PN2W1TEMX3cGYmaDSgI7QBG40QsX3447TX5igALDdjFWQbDhQHfjqztTUT/Ds4RbJBsptuBltb+falbD+r9rtV3l5bW8PmSzOHBPJEbZhaTCU8fq6isrW1filSn6Idlj9t1jbntnEc/IXpEZGySCcR2cAUvaRJ1emhCSkDag2RYEEzUH9DsAM+M4pC2Xp6+uNPTv/ljz7/4//89Ec/Pf3zD07f+6OnH3789DsfPfv2+09/9NPPPvnOZ5988/Nv/SIUqwi5FC2Fkp7rZcSGa2crg/n6LvKg2yi/gf06yZObIImlPUBcgnC5o7wfB4N+twtBE8OHCZzC1wkady/Ndw+WDgfwaL/bv590Nw46WQ0fsxUegXWDRnATGDL8ObJWaBsRzFBU0E2HLJeAE7CP7uhMl8H3/DBEb2A7fWS/VXI7cn/LhnZwlLfJZAOkW7jfH+aL/V6O9+KGvAuAw3ANUPutbmf/ABIKdw5B007zZD8OukmWLx6kuw/iIAW6wUkXzlN2lMe2jShLCK9VCO/ErpSkW8ERwKD1jBk8GSFS0PLH6mr0HJPxXLCkFFlI8wNc2fgInUhCOyisRdb4lSUYu6YZ2sgFfyV4Mw4Y4AcV2RL8k6fDSmUTZMVtVHkuyKMWwgwq8M4eN9dVSyFQmr9WFzCplooRHUwdMFIhNTEqHNaOXnIheNE7jhCInpckYsyGICBzt5goPCB9NGijCX5JOzrYhaDpoLKbHCHyL+VUhx81DBxFzttaWW2tbISRWXfALn708dMf/uLp9z9+9pv/dPqzHzz9yx8//Z8ffv7zX59+9/v/+psPnv3s26e/fe933/rO0+9/fPq9D57+7CfhPHVciT4UKdAIKkfDLq30/hGEAyODy5DeeqNTmRP10mTUrgch9imM1UG730u6ddpl6/ijlvQeVzbVLqxRidgqwY1X+N9oO8LgNXORY9B5i1qmmy7pANNJVk6CBfxR54dxEMKxU13YT3t5WA9COFL4PKlaOqvqLwAlkdsQIZIWjvKD/rDzDRX0owLagkvKucg9g68dtgq8sqLXlGYWCthj3gFyRSkFhsN8gaI+SOGJpWTHt2UMDSphMhh0IYKv0+/NPOy1Wc25RKxP+8VgbMC5aGjh0l51pd9Lq7cxSr+OTE2Pxxh1LKEMrU9XZq9CFbx8HUOr1ILKGJ4jN85dv/LqVQjMJYberGUHyXj+x5yvXCw7ff9Pnv7Fz09/8+Gzv/h72Agfvh/aBO+lj/IWDLhhJERezGjDD4EaoaQED7dZU2MDCyZz4BMiXkNXO6+IYrPLYb+fI9j9cXBJ0Qi1zThQbAPnVrdFT5XZCQ6loyxdJNU1W0A9GjGMuYCzAmF/gYGoMmBdiebE6BJx0B9AyaQrscYdq2rSFkSCbaa/Qczw4vq4OntVGidL9ATLNHzBHpZlT8XDVMc76UVUcTYKkPZSQCMVqk4UzRuDYOByVxkdgUK/zZVqCTAliLemhYafzcuPCtMBpmlRYlQwSrKT1bJisDGCzB4wBHjaHKZ7jVAvlHkT2zwNPZBBu1pdHEzmGrVhcsycw6Kdey65W++e0og++Y+ff/pp8NIJjGMUnP7NP33+i5/862/ef+mETrHDNMuS/XT0r7/59j3MxwpPgemopvgfGg4aBCss6cVkyj0aZhgRBqQGW207rQez/T+YnTWsy9kIcL7yJiAt213lNiINlbEWqF+ggB2AW5QkG/cnnNUq/LBU4P/un3/261+efu8DkvCffv9b8PNX/+PpX/zv0+/+QDhaaNqJKtoaWkGBV5NHYzrgCIBce91kvx6Ex49CQ6nrRKnSqbXN+gXZA+MiUNVDYjlyrLdDUeShhb2ZdGckAdUnRs6yDhkyDKkoHeqI5nll9iPHdmIfC2QRZc1AGl8rJ8H9JEvvDrv1ollYaEB1XnrkDIBa1pjvVWR3xSlrjUUPgzoCR9EivXEEBhbrweFG7+FcGqZNJe/L89OjG0itQImhcKTbJmNVLNZOEP3d65A5frwSywsaT9+n73//9If/9Xff/KZzDPO2+lL/vrS3ReK8G6ZA90VNHnncCTXLcuFR+gfICcpTz0vBWttWB8iozERnf9od/YrySdRMWWXhLqwE5fwCp6DjHhMtwV64p8y3My+dcBqM9kj/zXQe4aK9N5F7fPDe57/6+elv//izT/702Q8/Ov30Q9dQoJw8kpZPnjQCd2DYNfNTfFsoWVJOkZUMv2oP0rlWWvyd/n1QPOTWsY5m7cWddw9swS2c4zzQft+xHEpWEM3bFaApzBwISByrwcK0sBqGs8Jq2I//+nf//QM6BUO7Ab4He9/Pv+i4etXPreg/MzPBBsRNkHtoF7QLCtY47PQ6h0eHmL5bs4pkP+kgNFqeQdS1ft4+wgQwMnq0JlvhGX1gmJPl0qoIEZ/ohKc6dGYR2Eneud/pdvLHdZ17rjCJgwf7tcOk19lLM7zhCnRWewK1efleddsUUk+4JNnVa3l/uX+cDhcTCE4VpX2v7WnXiWn4jupKHyYIatB3BmXOJaeM1Vn5trA+J25qvZ2f/tkPPv/b/+Df1IEUb5XYVBB4pEgaVeRPwYJrSbtdead/X75+2O+0YX/W4JoYX5KQn7TTbpqn+FWstu6ohPfhB2RXbwRXI+7rHXLg1oaQBFqUjIqygf0B+Ng95UeQiijpdo24JD5YT/Mc0K+s72yRE2lXJj3YLLSpbPdg5XFDJfhLvLBmnf3WCbgpzffbeovJMW5qnmD7vkhvjgPrtXGGRduqpamdBvMFOtgtwlclhaQTjqp1JCtwvil/YLmTTu2cEqFO18Kjj1EJkPIClviykY6UJi2fC+HIaq+gFqi3tiHD/sZSE/TG3yPHLkrM0uhEpKk+nCNfyeZcHFzeNt4D/f1BP8tRES4x7rrsULCwJ09sInjkOvfr2PoCpTtsuGgr1V8SG7WbvVC4WKmL8wkKfbMeBa8Hc56nbwgjheeYPf3tR8/+8edk7Xz6yXun3/mwTMzUBnjLH13iCWYycGRIYfGZOpxJNx8p+e8CYk5aQ1L6kigd2eWIpDZFZd3jHFLgZPvsk2+f/vDTp//lm6vLp7/6yel7v3r20T8F/+dXAVErWF7aaMFPkMUKp+kl5aEqIza5pFimf//75SeScEeN67z5QDASsb1LNpkonAmOI4mqyzqswB2zz58B9js0wpHNRXNGe4Ow1BizN6C9kNcZrHlkMUejppN/6lIQ1vLDQRi7MaDQLIpNjoouK6NIqEJN+LvoUYAa+aFrmmTHofSuk1naErzZA4Pevwpu3FLbGJui9DnO4YhOmLJyogXNZoNt41KmOJE+NIjBI7uQ9cYyIM0HI/As4Umv69CNCFltXlFypP3b4Mw0rljw6YETJs2Va5PrQ9kHqQM3DqXv0/bPMdWfPOFVUNX6sl4gIPFYFViVl0Zso3eRPSloYFVhhpUT5ZqtB3qW9HKtm3PPu4Dr/nMxtmOQcV3rgvpZTN3q9PbN5UZF98jjFR0pDwSpd1k6hFhVk+6azCOFs5dVSC5YOxp2VXykClib0QGS8yXWvPP4B23bO2l6tq3a2hUXlFHLpLoggzhufrC1VuB6L4RDVOxjQ43sMM0P+qT0hG+2NkIyqxffvdVauBmOb+ca8JCFbrd/XMe64gA/gp1it090mkpBViY8q++uVjyZCNdmr/g70Tk8PMqBoMai4EyL8wGxs3DrIhxkPNWX8LdT8EC7CE+CEByDWVZlR38ViVRdHXb2Oz1wDL4C0VyLye5BqoqEddG1ZhAO8OYDHEyPqsl+2rgydw1zA8emGAZ6qHK9fnUX6gtjc6KH7CuobjwepGEd17gIlOFYBWhN2ubh6XywewDCZ944yveqr2JLcK1i5p3kYUInoVskDlobYPxFt5535TGBNsPOXrUHrkAC7NpGL06e7I+bzyuzV41v2JlYT/HLQCj0bWmXsSYGhV6FdVqPSoTiNevshIbeJU1evgLJx70kQQyH76cK/gIIMprVI/s3fdenHB5vFVfyUIyuJDCaFzBO5MX6xZOtiwAAsHWxvnXxsN8+6qZbF0cX44vIA4dV5s2itIpFgg9ma3O1uVfhg9H/BTQgrpaqSwgA" };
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

const MICROCLIENT_TOOLS_SOURCE = "(() => {\n  // src/core/version.js\n  var CORE_VERSION = \"0.6.374\";\n  var REPLACED_APPEARANCE_PACKAGES = Object.freeze([\"e2c8e04c364afd9ffaa53e56156c0590377d55151ff0b2e86248ab2032be824b\", \"7ef5c15f358262e51a2329f759097dfb987c5334b8a7fd3051d4a92db25f9815\", \"4ca6f3e6c66a2ab1395cc5112f61a3d6f034ad3efc9b3c86f00de3b739f86b58\", \"7bec5a6b883a24f2c1a2d0a13ed72acec8d6eb8e833ceb63f1c7658ea3f2e030\", \"53f94a22c97502e972edffd5b5124537e7ac1db802a7894199429eef2cf29335\", \"87df68acc195b8129a2491c70a8e267072588afe4abeeea2f9c6b95770b5faea\"]);\n  var REPLACED_BAISHENG_PACKAGES = Object.freeze([\"0a16a51e7d259d0eeabf566a3dd249a0c59e9258dde6691079fcfc8248a3b3f9\", \"1921ab510f12f1733711b40eaa7dacc0fa0aff8f28155e0b41dcc2415d0d628a\"]);\n  var REPLACED_EFFECT_PACKAGES = Object.freeze([\"03eb9e28e9ec775d3ceacfeb22d0ab8a3e19a0a8f707a7c07c1ca216e5c3afc5\", \"fce15684f99e3323fa3eefaa60df9b4c90bd85650248a3bac28875d32f8b93d7\", \"88d3c1037f3a54138f0cfa1134a3f125617ed18bf09a89b40b8824cee5561890\", \"539f036598d1e330a7131c912dc61ea09467153dfa2afc151494316eb700e717\", \"083214a3c8649667d30580a128b11e0992b6d7cd17debd125b30789f70271523\", \"a37337cd1ffac142bdda9a32a4836eb201fc6df8fdf9e684e713ab7681f7ada6\"]);\n  var REPLACED_REWARD_PACKAGES = Object.freeze([\"527539a0735f246222503c007436ced375c41b4d947baec94e9ed37b44ee8716\", \"1eaac52669cd397aa4c99807367bc313b4a79d17c0f97b773a297e6ebd13c3bb\", \"b5f2d99e5ba0f0a2560de36763deea20e4566c69057a6ed7de1a10452fb3fecc\", \"4263c63d08130fab8e1503600732eef86dc271ef31487471f25cf922aa2d3288\", \"9fd45a179f960d091e7eb2809c1f5d07083ece95de712ab555a63648134a7a45\", \"7e3632ff06f32fdffc4dcb8361df8d588b9bcd1ffd72517bd32f8a69cbc165c3\", \"e620754ebe4ccdf7548347f690fdb308050251ded636b9a69a729e0e367294ae\", \"0ac4bf9d6684cf1acdfc532bc0dbd3c98b89740fbd0e2139da217648ca3f4cf0\", \"60bdd051a1bf5768561ba2b8c5d8b812fb13c58785d4116d2fdaf68bc5b83b9d\", \"62c6b1d542d010db621f56903a1337ef26bfc786f765bb0109e52c08be42fb0e\", \"583f57d57f1bbb511c7a65e7d84c2a2aa8473d423397787d38c9c89f670046ad\", \"72ff62b4ba885edffb9feddb000944de79bdbda2a324faa858ab0fe2b5dfa2f3\", \"388c6ac86b1cb7e8c39fdb74df849628f7f009d3bf7b50eec0dda19f0b66544c\", \"73ef27a716f2b73718be28ab30d9651dcb10fb3cabe02e15415aecd31c40e6bd\"]);\n  var REPLACED_CARD_PACKAGES = Object.freeze([\n    \"89ade7342aac0ba92a8b0b6b4b22254a4dca7e7d531c8ebbc7a5ea07597ea68a\",\n    \"18f813ddbdae1cb83949a59bf52379a64a5ebfed680d605936d849f3405f3987\",\n    \"43a4cbff657c319e8b7b1bf2ec7689e0a557fc9bb17a9090d24a2163d1857dda\",\n    \"8c052bb3d022cd8beb67a86f2ff6b85c26b5ee7b45fcb4ab50fbe84b051ba644\",\n    \"47c5f793cac5c527b8860b27497c02f0d7ca29823e53d1b844394241071a1ac3\",\n    \"02a6d1aa8523a53578c81d716ff9cd75eda8187dbf77f0dde4e9d1c7e636b9b3\",\n    \"f1ca73fe184072ccdea6a1fad47b316d83d5fe30e7461dee9387fd3034602af0\",\n    \"e75a3aa637a9c7239aa7c5fc12cb45e2bc0469b3a25348752ae6d0f65bfb03fb\",\n    \"fdf2c2bc8d9404d141f0901916ac0189a2e460c9296a56ff417b785172f6ee99\",\n    \"e75a3aa637a9c7239aa7c5fc12cb45e2bc0469b3a25348752ae6d0f65bfb03fb\",\n    \"d530cd62055fb20f6a3852b5342e3a119b66a393e58a4ae398bd64c3232e6af2\",\n    \"9c53240f6fc7a0b8dc03886afa82d3181a538166e03bf10c1943b44895b86f0d\",\n    \"1b9bf242ff04a2c30ebf8afa28492b545ce55d55017c30fc3b723f5c928b0742\",\n    \"e0432b0a76f468495f74bdd08568d572e6fef2f4a690c8e52f3dbd7e6c548966\",\n    \"69c3992fd9cef098a86994b1219a1a29e6360351f914203880f047b0dc8b4bb7\",\n    \"8e29b9d92b95afcb40de029a10094e53475ea344ab033476d280bafdc2ca6e8e\",\n    \"689d46e4810d06ee11682b421941c6659975b0ca7d05a4d8f906bbb39a4c3342\",\n    \"059c1666e1f78aeccbb70bcbb842f5f2839ecfd44cb77880234fbf56d885a866\",\n    \"5be68adedbc3a52d15eb57101d79609326b59fff95e1cc6c27f97313f8beba40\",\n    \"4c7c86b675d23ed11becc5e2cb63598998d4d2ee47e7fe531b84b5bffa646a96\",\n    \"5757c95dd24034806c458e6dfd9bc144e92dbc07d5fc10a2ead7a99a255fa9c8\",\n    \"425473f2d8f9cb03c85f6093a647220baa592782c0a14955358ff687cda11b76\",\n    \"277255160c4a4b5d4c660253ff1bb003d77bf5122d18bd097c9033db88f067d5\",\n    \"7f412fd8b63b4b9dcb82f55ed03784273cbc49f36aa357bd9ce9a186955b9211\",\n    \"feb8918a064533ba20fc8b004cca96481c6f08565a78aab6c92771949593d093\",\n    \"013a7ec958d5f6609b76c1f3a851596e6b74aae2fc5d1ca2e0a9a54deb2cf0ea\",\n    \"db2e0a5ad64ee0f212ab599a0b9be2ead96304ec2187830655fe03ea1568ce51\",\n    \"896f84ded4c05f4b013e3217e865c054c9b822a791f20d41646cc9b91f182745\",\n    \"b5f0f666d566638be16af2504fa6e5a33ddacb920fe72f439a96f0c510afc64b\",\n    \"697abdec4b38d9dbc06332a7f9d8a46a184571b9a8ff8aa7dec9408d23c6e664\",\n    \"8e18bb3474bbb73fabfc25c27930f7180d8b81a1f391e7eef4959cec06fa902d\",\n    \"08caaefd4de827e272f1dd9df87131ff4dafc786afc2ef7a84469b105adc1af6\",\n    \"9860e464d81df6ab8bc67198cead733cd3346315cd0d4d5388ed8d2df896eeb1\",\n    \"2790317aa949295ce8618811b6b77149c596fef9767023520c7477bd603f60c4\",\n    \"9476d8fb29d96e315dee5a1ceb3fc42b514a2b69540fceec067f29feca91f344\",\n    \"537491d745a66f755c2d5d5c7375624c7fcfe174d729c5377514dc95f582b722\",\n    \"8f34f9202e4120b01b95cd73a6eeb1f89b32f6a516cf361cedef1570c0798282\",\n    \"e343267dafd0917d308e96727fdc8e3702e6f1d0ebbaad8ff3b6b0ee923a08a4\",\n    \"09c5f973dd099e2be5c3cb3ee9a3874715a893830d16b7d6485d46ae68981c95\",\n    \"ac4c46a7cf68ae9d6a9cfb634f9f059f5c22702a62c72049aad37fbd68c09178\",\n    \"f892b62274a0ca0dbddc3ef6d9885ff1b64f6c76797c36cfb9cd8d7010c246fc\",\n    \"4e73956196fc879f748184647a50af1ca89494f317a1c489cd33a51a0ededab8\",\n    \"cfc34def90feed36d866aef543f2ac65efc1500e565a458609022155c0755728\",\n    \"4d47fe229965b9034e41d9d574f97a9966d378dc59e76195adaa675526a7c238\",\n    \"a3c472dc4bd7c04dbcef7d8a42b79a76cf1a1da65b5491c3a6f82c69bb31685b\",\n    \"3eb74ccbeec5b88e4b77c0ff22432954c40ed1041a1f7eb60821ba004af05d77\",\n    \"ec35bb1d90f924d46779eeffaa66d280ff86dad4730e72e7cf889e9b80c412f2\",\n    \"3213d63b1cb2227293278743dafd47ad76014122cde1bc2d01db6352a0e78ced\",\n    \"b3c428277050a1365d93af4cacfd521e3b4008c1d44b2f5d7bf558aa311ee3a9\",\n    \"ac6fc676e2d1d319dba12c6364ba85740d33e37e0c34d0f8e7ade180d8e0d029\"\n  ]);\n  var REPLACED_SKIN_PACKAGES = Object.freeze([\n    \"b990b29b6a9eafbe50ea3f820c2dd9753187de6a95aed91191786532cafd1b27\",\n    \"d8065ccacfd2da8c39e1cf1eded8f743a85de717d6589833f679153ada9d89fa\",\n    \"36a6458a5cc9c58ece0cedad1df6315e82aafb21ebe4a057e10db17c703a5827\",\n    \"a9890597c627c6c703bcef0a79339fc6b8472d71f37e05b522117dcf6ac2481d\",\n    \"d268def49f6f9fbd4b989545594e336886d1a86053d63b1bbdf3f638d1acf002\",\n    \"5edda81bdbd06ad5ab60b8e564f554e10b1f9d13fa13d983f60ae734867d343c\",\n    \"a257743d4091e677520f307b6df5a7f2938af7261183b2d57609dc4df41cdd8a\",\n    \"bfcff0007de23af7439cfc60adbc0cf660bc84a094df360c6bf6f0a5fc812672\",\n    \"b1b4516b854575ccb02219bd8cdf89332845263e8cced8f9c8738b6e7259eb1b\",\n    \"9a5c003190086fa55d0b99d9f36d8831377c1f1b174f4dfe4b487ee5648c9410\",\n    \"5f99dc882131e076134e4890fc536dfba0825e09dda844b76fe33e26c84266dd\",\n    \"26604ac76a2ca04bbac4ffd27ebfc674f94bcb9d5e1d0af7ecf9faac9927f194\",\n    \"994ca7d5088cc57d17e9a54114ec459a1cd2c8188a4460a678c121d0ffe49b17\"\n  ]);\n  var REPLACED_SHANHETU_PACKAGES = Object.freeze([\"4f23523f68fb5e27f319a4312a728ffdf648b0049955dfeffead1651ec07e984\", \"e8f263b989b6cc8361d35240ac6f23dda39ab4d05ee209bdd1f41aff877e82c2\", \"6975e211a97b612ff61f8456eabe869547921f79c6c83e8885e398cd6be4460c\", \"03d3564fde594df3feb199cd5d7e323c3730dc1494546ad26cd375427a8accc2\", \"95c06e8921132548973e9c55b20c16ba06043218bbb090eaedd840191cbb08ff\", \"27d9af46ff339493cbb5bcc0b9e49e648661d9ed7becaf5704a75d0a3b83beae\", \"437a1ffb64a930e87264e69bcf91a856a1e82c066d732408c884182b4ce6e450\", \"523473559db6aa12043bb0bd0b22e0a232045d9defede4a2a6a9f3d562ad2133\", \"5577c02f3922100a434db7c45af19dc3db115866a1a841fc7218083f396b0acf\", \"ea751303a3e7ecd030d2c5a12a13dd125612f6b64ab41c641116fb763579b421\", \"55340baa7b51c8d97bdfbedc17209be719c2f05105501390b4028c47554cceeb\", \"980c908196ff62ac529ab2bfbdade42bef76930f43f534b1b075ead306c10fe2\", \"9017d32206a5b0e4e2eeede12e390767620579836ed7037e1e223f7ab0c52483\", \"dfc56a7a02dc4ab17e2f34e3e76862f615f5bf344c534921e8424498fd27b11b\", \"4d8aaf1df389a0420dfc65c4d5762757c2fe454cc0fbb127fe269b88c5a19af5\", \"e9f7b5ee0383a29799057f19f16e68e34d57fb7310066dc5d3af45456c7f0445\", \"997bcf58c5567e0e99829798b855c411d5e51ccad7b5f80e81c9ae84add2656d\", \"f304bd28030950096503a45d96013c3d7a9e2297ca6143b639b83dcb2d3e197a\", \"f2739ea490ecf8bee75b1dd6ae0050cc0ad0bc558515c30dbb3c6260e80eaa2f\", \"332272cc92d11796d8dd7d304560129277acd353726feed7cd1e5a5b6578937a\", \"bf4207ca6d84501c75f6ec24d094aca952224ce60367196482d6bd6815ca3423\", \"23d6e6f7bae844ee58a9239bb739fb0ab8d2e64b7766629bca492421bd07f400\", \"f226d8a8d247ce48c0664ba057ad9f961e7c953291ab7f805714979b7ea35825\", \"56d82efb93d6eaa0b24c0d5deb8693030f49a0b2fb5af0da49ef6f008943ee65\", \"674efd3ed6e5719ef9cdabea702b4d6d4394560b18aa5f1ad189486f7467910e\", \"8de4a53accd1548f58266d9854642462b4fdb089a9a0afcc0561ca725930966d\", \"95c5bf19558e19c3ef192f2f2022aff19908350e882885cf7855cfe9051801c0\", \"71fc7d79a3b8014d5f80edda50ea7f7dbba80589ec9c7a8f77bd080056d45175\", \"151c6e9a3651f5a2c6b7b52321a09c294220400a40385e248d47cb6bb46976c2\", \"6907320aa5d5e23403c5324926cabf8f48ad23df23afd9925ff5b63e96e87cc6\", \"4f23cce4d4372a13895716d47d9141acd4c9f13c2be199afff5599148e8349ae\", \"67362c2dee033a700472210cafc14cc1df351e9a5413273d04e3ff2ce566ce66\", \"fa6474a1c5170c9ba285f9487031e4b205245d527c97b5ba5f26d68f9bf889ff\", \"a1f400ad8c8d60f2e4c0b0f981acc8c2be2ab61d1fd6a45ef10b7a3621b05918\", \"a7595aeaee8cd16ad03b5871310fd7375ea73be7b3d6a1466e8770f9d052fc24\", \"b6be2108829186604d4a11fb00d63d08e081a1f13f950a715441146c07d26a47\", \"23077a7742fabceb968d15a85b20c292c37e7a4d6099cf5b9f40a43e59c5fb8a\", \"2f7654ffde27bed353412a69eb9c5f449270a5e94ff492531e61189825ec560d\", \"e58c1543240d60a88d2fa92a58ff06ffd30bb4f0d2e75a4a18ba5efad4316d20\", \"742b76de181ca851dfd0df036a282a3bdee634c61012e687574b7e50216e62e6\", \"16d2e6a72fbb2258cb1dd69359c34b6753eca73c061b1610d7764ec00068c571\", \"a78a544feab74eb6d9ddbe6af6662d012a43cd85b698698f4cbadec9dada824d\", \"d5ad4b8005751bfdfe8301c060e8ab460a2ebd3eb2196112c534e8c44647ba6f\", \"31ad175296a119402b4a4e90bec5a16cad8a85e9eca2f79e3ee3edf745f27fba\", \"15366eddcf79bd76dd0f11fa2fb1f393faec512502f0ca01bb9ab13d54238490\", \"438b0292399649be12f2c42723242d73915a381f8a9c42713b25815c29e57e8b\", \"44ba81e10e40db62f039946b7e0e18ae162d98e95a350b6ed7eedc2cf8df37ba\", \"2ff778bd021f4d83971551126ea532ea215ad30e9b0b3dfc0450a88a0de9781c\", \"6ebf9ca6499f5fbf9b46f4e918990924369359c1191fb62b9026519724ac88cc\", \"20dac8ad2d3873f7779e2add9d89eb19927b5db6c553563edb69a72afe593624\", \"cbff0d7705f6f847b39473baeae6c126a34850685d95956ca07bf09e0ea6ce40\"]);\n  var REPLACED_THEME_PACKAGES = Object.freeze([\"fabfb9cfc1c6f4c9eeeb69fcc4c9bc319f17d5c964624a616bd15b863c18c5aa\", \"db376fc6d5b9b878a2dd9bb6642f5d7a24dd5b226c658801aeead6249bc98094\", \"3589cd781d192c53790071a1775924d4a8ccab648272961a991e6e3bf6034abd\"]);\n  var REPLACED_BACKGROUND_PACKAGES = Object.freeze([\"488b63b7fb2c1d88ddee7bc4a858a09f1a5a7f1271be6f012d612936431cbebc\", \"7aa96fde03bf1a9d1f5d287c63d86f1c11365bf5fb980bfd9d812b76f9543dd5\", \"1ebfbcaa2a4e5a2b3112f37aa0d48ce66b355d4a0934b1ff5310916427555b60\", \"f52fec744b48f472e3db4aa9cbf9e03864d996ba299aed70925d721477fdb2aa\"]);\n  var MERGED_SHANHETU_PACKAGES = Object.freeze([\n    \"39d706d0992ceb1094b2919d4aed0e45d8de6f399ddae918a70d51347fa48bfd\"\n  ]);\n  var REPLACED_SHANHETU_BETA_PACKAGES = Object.freeze([\n    \"d386dd79b9e8035c78ad5485594dec1c1cba8bef0cc64187e377c2993198ab47\",\n    \"7773e829307fb13763ff32f8c492d7f9c85a8dea8ac150faef994f375f5ff6b0\",\n    \"b89e0c4f7155749e1ec287815e7a7c7ce4d743fef76ed5fedfff3dffc2f30429\",\n    \"e829b3fab31272efa82321480df08da52cea24e0982465f23ef8131381b05a05\",\n    \"afe9638d54d21777163b139b060abe9f2b9016596a162c591c2d9bb446f26575\",\n    \"3e9e6d941c7dce854ddf56c7e4fb1491cf7cc504c2eeff68085ff11ab3c88ce0\",\n    \"79ef88fb2c89bef189de46fd2f2bad461a01d1a210371a2d73b1ccd2afc06be6\",\n    \"b478b3de512a37bf06243461777833a1377eff25e22cb8f78fcb055a84893835\",\n    \"d2b7402dedf7a6f7689b62cd6dca325a99027603a1e51fb01f2d588775461529\",\n    \"6a97b76dcc50c01a4497fd7c5d8c7ea154a76aabc391db78197b3212f232d4e6\",\n    \"1995c1abe7cebb66fc9d1d3b889eddf41f418bd54725d7f9cd38e34859662008\",\n    \"e993311d150680de8cabcb2d2e294612fbe030475138a47aedf36a55ac4ad790\"\n  ]);\n\n  // src/core/distribution.js\n  var DEVELOPMENT = typeof __SGS_TOOLBOX_DEVELOPMENT__ !== \"undefined\" && __SGS_TOOLBOX_DEVELOPMENT__;\n  var EDITION = typeof __SGS_TOOLBOX_EDITION__ !== \"undefined\" ? __SGS_TOOLBOX_EDITION__ : DEVELOPMENT ? \"dev\" : \"full\";\n  var UPDATE_MIRROR = true ? \"\" : \"\";\n  var GITHUB_UPDATE_URL = \"https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/main\";\n  var DOWNLOAD_UPDATE_URL = \"https://dl.3gs.xyz\";\n  var GITHUB_MARKET_URL = GITHUB_UPDATE_URL + \"/plugins\";\n  var DOWNLOAD_MARKET_URL = DOWNLOAD_UPDATE_URL + \"/plugins\";\n  var OSS_MARKET_URL = \"https://tools.3gs.xyz/sgs-toolbox/market\";\n  var HANGZHOU_MARKET_URL = \"https://chk-sgstools-hangzhou.oss-cn-hangzhou.aliyuncs.com/sgs-toolbox/market\";\n\n  // src/core/market-display.js\n  var servers = [GITHUB_MARKET_URL, HANGZHOU_MARKET_URL, OSS_MARKET_URL];\n  var download = new URL(DOWNLOAD_MARKET_URL).hostname;\n  function marketServerLabel(baseUrl) {\n    if (String(baseUrl).replace(/\\/+$/, \"\") === DOWNLOAD_MARKET_URL) return \"\\u4E0B\\u8F7D\\u670D\\u52A1\\u5668\";\n    if (UPDATE_MIRROR && baseUrl === UPDATE_MIRROR + \"/plugins\") return \"\\u66F4\\u65B0\\u955C\\u50CF\";\n    const index = servers.indexOf(String(baseUrl).replace(/\\/+$/, \"\"));\n    return index < 0 ? \"\\u81EA\\u5B9A\\u4E49\\u670D\\u52A1\\u5668\" : `\\u670D\\u52A1\\u5668 ${index + 1}`;\n  }\n  function userErrorMessage(error) {\n    let message = String((error == null ? void 0 : error.message) ?? error ?? \"\\u64CD\\u4F5C\\u5931\\u8D25\\uFF0C\\u8BF7\\u91CD\\u8BD5\\u3002\");\n    message = message.replace(/(?:https?|wss?):\\/\\/[^\\s<>\"'，。；）)]+/gi, (value) => {\n      try {\n        const host = new URL(value).hostname;\n        if (host === download) return \"\\u4E0B\\u8F7D\\u670D\\u52A1\\u5668\";\n        const index = servers.findIndex((url) => new URL(url).hostname === host);\n        return index < 0 ? \"\\u7F51\\u7EDC\\u5730\\u5740\" : `\\u670D\\u52A1\\u5668 ${index + 1}`;\n      } catch {\n        return \"\\u7F51\\u7EDC\\u5730\\u5740\";\n      }\n    });\n    for (const [index, url] of servers.entries()) {\n      const host = new URL(url).hostname;\n      message = message.split(url).join(`\\u670D\\u52A1\\u5668 ${index + 1}`).split(host).join(`\\u670D\\u52A1\\u5668 ${index + 1}`);\n    }\n    return message.split(download).join(\"\\u4E0B\\u8F7D\\u670D\\u52A1\\u5668\").replace(/(?:https?|wss?):\\/\\/[^\\s<>\"'，。；）)]+/gi, \"\\u7F51\\u7EDC\\u5730\\u5740\").replace(/\\b(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.)+[a-z][a-z0-9-]*(?::\\d+)?\\b/gi, \"\\u7F51\\u7EDC\\u5730\\u5740\").replace(/\\b(?:\\d{1,3}\\.){3}\\d{1,3}(?::\\d+)?\\b/g, \"\\u7F51\\u7EDC\\u5730\\u5740\").replace(/\\[?[a-f0-9]*:(?:[a-f0-9]*:)+[a-f0-9:.]+\\]?(?::\\d+)?/gi, \"\\u7F51\\u7EDC\\u5730\\u5740\");\n  }\n\n  // src/shared/plugin-release-notes.js\n  var validReleaseNotes = (value) => value === void 0 || typeof value === \"string\" && value.trim().length > 0 && value.length <= 2e3 && !/[\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f\\u007f]/.test(value);\n\n  // src/market/client.js\n  var PACKAGE_FORMAT = \"sgs-toolbox-plugin-v1\";\n  var ID = /^[a-z][a-z0-9._-]{0,95}$/;\n  var VERSION = /^\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?(?:\\+[0-9A-Za-z.-]+)?$/;\n  var DIGEST = /^[0-9a-f]{64}$/i;\n  var DEFAULT_MAX_BYTES = 8 * 1024 * 1024;\n  var MarketError = class extends Error {\n    constructor(code, message, details = {}) {\n      super(message, details.cause ? { cause: details.cause } : void 0);\n      this.name = \"MarketError\";\n      this.code = code;\n      if (details.status !== void 0) this.status = details.status;\n    }\n  };\n  function isObject(value) {\n    return value !== null && typeof value === \"object\" && !Array.isArray(value);\n  }\n  function validIdentity(value) {\n    return isObject(value) && typeof value.id === \"string\" && ID.test(value.id) && typeof value.version === \"string\" && value.version.length <= 80 && VERSION.test(value.version);\n  }\n  function validEntry(entry) {\n    return validIdentity(entry) && typeof entry.name === \"string\" && entry.name.trim().length > 0 && typeof entry.description === \"string\" && typeof entry.packageUrl === \"string\" && validReleaseNotes(entry.releaseNotes) && typeof entry.sha256 === \"string\" && DIGEST.test(entry.sha256);\n  }\n  var MarketClient = class {\n    constructor({\n      baseUrl = \"http://127.0.0.1:17321\",\n      fetchImpl = globalThis.fetch,\n      timeoutMs = 1e4,\n      maxBytes = DEFAULT_MAX_BYTES\n    } = {}) {\n      let parsed;\n      try {\n        parsed = new URL(baseUrl);\n      } catch {\n        throw new MarketError(\"INVALID_URL\", \"\\u63D2\\u4EF6\\u5E02\\u573A\\u5730\\u5740\\u65E0\\u6548\\u3002\");\n      }\n      if (!(parsed.protocol === \"https:\" || parsed.protocol === \"http:\" && parsed.hostname === \"127.0.0.1\") || parsed.username || parsed.password || parsed.search || parsed.hash || /%|\\\\/.test(parsed.pathname)) {\n        throw new MarketError(\"INVALID_URL\", \"\\u5E02\\u573A\\u5730\\u5740\\u987B\\u4E3A HTTPS \\u9759\\u6001\\u76EE\\u5F55\\uFF0C\\u6216 HTTP \\u672C\\u673A\\u56DE\\u73AF\\u76EE\\u5F55\\u3002\");\n      }\n      if (typeof fetchImpl !== \"function\") throw new MarketError(\"FETCH_UNAVAILABLE\", \"\\u5F53\\u524D\\u73AF\\u5883\\u6CA1\\u6709\\u53EF\\u7528\\u7684\\u7F51\\u7EDC\\u8BF7\\u6C42\\u63A5\\u53E3\\u3002\");\n      if (!Number.isFinite(timeoutMs) || timeoutMs <= 0 || !Number.isFinite(maxBytes) || maxBytes <= 0) {\n        throw new MarketError(\"INVALID_OPTIONS\", \"\\u5E02\\u573A\\u8D85\\u65F6\\u548C\\u54CD\\u5E94\\u5927\\u5C0F\\u9650\\u5236\\u5FC5\\u987B\\u4E3A\\u6B63\\u6570\\u3002\");\n      }\n      this.baseUrl = parsed.href.replace(/\\/+$/, \"\");\n      this.origin = parsed.origin;\n      this.packagePath = new URL(`${this.baseUrl}/packages/`).pathname;\n      this.fetchImpl = fetchImpl;\n      this.timeoutMs = timeoutMs;\n      this.maxBytes = maxBytes;\n    }\n    resolvePackageUrl(value) {\n      let url;\n      try {\n        url = new URL(value, `${this.baseUrl}/`);\n      } catch {\n        throw new MarketError(\"INVALID_URL\", \"\\u63D2\\u4EF6\\u5305\\u4E0B\\u8F7D\\u5730\\u5740\\u65E0\\u6548\\u3002\");\n      }\n      if (url.origin !== this.origin || url.username || url.password || url.hash || url.search || !url.pathname.startsWith(this.packagePath) || !/^[a-z][a-z0-9._-]{0,95}\\/\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?(?:\\+[0-9A-Za-z.-]+)?\\.json$/.test(url.pathname.slice(this.packagePath.length))) {\n        throw new MarketError(\"ORIGIN_MISMATCH\", \"\\u63D2\\u4EF6\\u5305\\u5FC5\\u987B\\u6765\\u81EA\\u5F53\\u524D\\u9759\\u6001\\u5E02\\u573A\\u7684 packages \\u76EE\\u5F55\\u3002\");\n      }\n      return url.href;\n    }\n    async requestJson(url) {\n      const controller = new AbortController();\n      let timeout;\n      const timedOut = new Promise((_, reject) => {\n        timeout = setTimeout(() => {\n          const error = new MarketError(\"TIMEOUT\", \"\\u8BFB\\u53D6\\u63D2\\u4EF6\\u5E02\\u573A\\u8D85\\u65F6\\uFF0C\\u8BF7\\u68C0\\u67E5\\u7F51\\u7EDC\\u548C\\u6258\\u7BA1\\u5730\\u5740\\u3002\");\n          reject(error);\n          controller.abort(error);\n        }, this.timeoutMs);\n      });\n      const request2 = (async () => {\n        var _a;\n        let response;\n        try {\n          response = await this.fetchImpl(url, {\n            method: \"GET\",\n            credentials: \"omit\",\n            cache: \"no-store\",\n            redirect: \"error\",\n            mode: \"cors\",\n            ...new URL(this.baseUrl).protocol === \"http:\" ? { targetAddressSpace: \"loopback\" } : {},\n            signal: controller.signal\n          });\n        } catch (error) {\n          if (controller.signal.aborted) throw controller.signal.reason;\n          throw new MarketError(\"NETWORK_ERROR\", \"\\u65E0\\u6CD5\\u8BFB\\u53D6\\u63D2\\u4EF6\\u5E02\\u573A\\uFF0C\\u8BF7\\u68C0\\u67E5\\u76EE\\u5F55\\u5730\\u5740\\u3001\\u7F51\\u7EDC\\u53CA\\u6258\\u7BA1\\u7684\\u8DE8\\u57DF\\u914D\\u7F6E\\u3002\", { cause: error });\n        }\n        if (!response || typeof response.text !== \"function\") {\n          throw new MarketError(\"INVALID_RESPONSE\", \"\\u63D2\\u4EF6\\u5E02\\u573A\\u8FD4\\u56DE\\u4E86\\u65E0\\u6548\\u54CD\\u5E94\\u3002\");\n        }\n        if (!response.ok) throw new MarketError(\"HTTP_ERROR\", `\\u63D2\\u4EF6\\u5E02\\u573A\\u8BF7\\u6C42\\u5931\\u8D25\\uFF08HTTP ${response.status}\\uFF09\\u3002`, { status: response.status });\n        if (response.url && response.url !== url) {\n          throw new MarketError(\"ORIGIN_MISMATCH\", \"\\u63D2\\u4EF6\\u5E02\\u573A\\u54CD\\u5E94\\u6765\\u81EA\\u5176\\u4ED6\\u5730\\u5740\\uFF0C\\u5DF2\\u505C\\u6B62\\u8BFB\\u53D6\\u3002\");\n        }\n        const advertisedLength = Number((_a = response.headers) == null ? void 0 : _a.get(\"content-length\"));\n        if (advertisedLength > this.maxBytes) throw new MarketError(\"RESPONSE_TOO_LARGE\", \"\\u63D2\\u4EF6\\u5E02\\u573A\\u54CD\\u5E94\\u8D85\\u8FC7\\u5927\\u5C0F\\u9650\\u5236\\u3002\");\n        let raw;\n        try {\n          raw = await response.text();\n        } catch (error) {\n          if (controller.signal.aborted) throw controller.signal.reason;\n          throw new MarketError(\"NETWORK_ERROR\", \"\\u8BFB\\u53D6\\u63D2\\u4EF6\\u5E02\\u573A\\u54CD\\u5E94\\u5931\\u8D25\\u3002\", { cause: error });\n        }\n        if (new TextEncoder().encode(raw).byteLength > this.maxBytes) {\n          throw new MarketError(\"RESPONSE_TOO_LARGE\", \"\\u63D2\\u4EF6\\u5E02\\u573A\\u54CD\\u5E94\\u8D85\\u8FC7\\u5927\\u5C0F\\u9650\\u5236\\u3002\");\n        }\n        try {\n          return JSON.parse(raw);\n        } catch (error) {\n          throw new MarketError(\"BAD_JSON\", \"\\u63D2\\u4EF6\\u5E02\\u573A\\u54CD\\u5E94\\u4E0D\\u662F\\u6709\\u6548\\u7684 JSON\\u3002\", { cause: error });\n        }\n      })();\n      try {\n        return await Promise.race([request2, timedOut]);\n      } finally {\n        clearTimeout(timeout);\n      }\n    }\n    async health() {\n      await this.getCatalog();\n      return { ok: true, service: \"sgs-toolbox-market\", schemaVersion: 1 };\n    }\n    async getCatalog() {\n      const catalog = await this.requestJson(`${this.baseUrl}/catalog.json`);\n      if (!isObject(catalog) || catalog.schemaVersion !== 1 || !Array.isArray(catalog.plugins)) {\n        throw new MarketError(\"BAD_SCHEMA\", \"\\u63D2\\u4EF6\\u76EE\\u5F55\\u683C\\u5F0F\\u4E0D\\u517C\\u5BB9\\u3002\");\n      }\n      const seen = /* @__PURE__ */ new Set();\n      for (const entry of catalog.plugins) {\n        if (!validEntry(entry)) throw new MarketError(\"BAD_SCHEMA\", \"\\u63D2\\u4EF6\\u76EE\\u5F55\\u5305\\u542B\\u65E0\\u6548\\u6761\\u76EE\\u3002\");\n        const identity = `${entry.id}@${entry.version}`;\n        if (seen.has(identity)) throw new MarketError(\"BAD_SCHEMA\", \"\\u63D2\\u4EF6\\u76EE\\u5F55\\u5305\\u542B\\u91CD\\u590D\\u7248\\u672C\\u3002\");\n        seen.add(identity);\n        this.resolvePackageUrl(entry.packageUrl);\n      }\n      return catalog;\n    }\n    async getPackage(entry) {\n      if (!validEntry(entry)) throw new MarketError(\"BAD_SCHEMA\", \"\\u63D2\\u4EF6\\u76EE\\u5F55\\u6761\\u76EE\\u65E0\\u6548\\u3002\");\n      const pkg = await this.requestJson(this.resolvePackageUrl(entry.packageUrl));\n      if (!isObject(pkg) || pkg.format !== PACKAGE_FORMAT || !validIdentity(pkg.manifest) || typeof pkg.manifest.name !== \"string\" || !pkg.manifest.name.trim() || !validReleaseNotes(pkg.manifest.releaseNotes) || !Number.isInteger(pkg.manifest.apiVersion) || pkg.manifest.apiVersion < 1 || !Array.isArray(pkg.manifest.categories) || pkg.manifest.categories.some((v) => typeof v !== \"string\") || typeof pkg.code !== \"string\" || !pkg.code.trim() || typeof pkg.sha256 !== \"string\" || !DIGEST.test(pkg.sha256)) {\n        throw new MarketError(\"BAD_SCHEMA\", \"\\u63D2\\u4EF6\\u5305\\u683C\\u5F0F\\u65E0\\u6548\\u3002\");\n      }\n      if (pkg.manifest.id !== entry.id || pkg.manifest.version !== entry.version) {\n        throw new MarketError(\"PACKAGE_ID_MISMATCH\", \"\\u63D2\\u4EF6\\u5305\\u8EAB\\u4EFD\\u6216\\u7248\\u672C\\u4E0E\\u76EE\\u5F55\\u4E0D\\u4E00\\u81F4\\u3002\");\n      }\n      if (pkg.sha256.toLowerCase() !== entry.sha256.toLowerCase()) {\n        throw new MarketError(\"CATALOG_DIGEST_MISMATCH\", \"\\u63D2\\u4EF6\\u5305\\u6458\\u8981\\u4E0E\\u76EE\\u5F55\\u4E0D\\u4E00\\u81F4\\uFF0C\\u8BF7\\u5237\\u65B0\\u5E02\\u573A\\u76EE\\u5F55\\u540E\\u91CD\\u8BD5\\u3002\");\n      }\n      if (entry.releaseNotes !== void 0 && entry.releaseNotes !== pkg.manifest.releaseNotes) {\n        throw new MarketError(\"RELEASE_NOTES_MISMATCH\", \"\\u63D2\\u4EF6\\u66F4\\u65B0\\u5185\\u5BB9\\u4E0E\\u76EE\\u5F55\\u4E0D\\u4E00\\u81F4\\uFF0C\\u8BF7\\u5237\\u65B0\\u5E02\\u573A\\u76EE\\u5F55\\u540E\\u91CD\\u8BD5\\u3002\");\n      }\n      return pkg;\n    }\n  };\n\n  // src/ui/plugin-icons.js\n  var icon = (...paths) => Object.freeze({ paths: Object.freeze(paths) });\n  var CARDS_ICON = /* @__PURE__ */ icon(\n    \"M9 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z\",\n    \"M4 5 2 6l2 14M14 7l3 5-3 5-3-5Z\"\n  );\n  var SHANHETU_ICON = /* @__PURE__ */ icon(\n    \"M3 5 9 3l6 2 6-2v16l-6 2-6-2-6 2Z\",\n    \"M6 12 10 7l4 5 3-3 2 3\",\n    \"M6 16c3-3 7 3 12-1\"\n  );\n  var DAILY_REWARDS_ICON = /* @__PURE__ */ icon(\n    \"M3 8h18v4H3ZM5 12v9h14v-9M12 8v13\",\n    \"M12 8H8a3 3 0 1 1 3-3ZM12 8h4a3 3 0 1 0-3-3Z\"\n  );\n  var EFFECTS_ICON = /* @__PURE__ */ icon(\n    \"M9 5 11 2l2.5 7.5L21 12l-4 1.5M14.5 16 12 22l-2.5-7.5L2 12l5-2\",\n    \"M3 3 21 21M19 3v4M17 5h4\"\n  );\n  var SKINS_ICON = /* @__PURE__ */ icon(\n    \"M8 3 12 5l4-2 6 5-4 4-2-2v11H8V10l-2 2-4-4Z\",\n    \"M8 3l8 9M16 3l-6 7M8 16h8\"\n  );\n  var THEMES_ICON = /* @__PURE__ */ icon(\n    \"M12 21 2 8a16 16 0 0 1 20 0Z\",\n    \"M12 21 7 5.3M12 21V4.5M12 21 17 5.3\",\n    \"M10 19a3 3 0 0 1 4 0\"\n  );\n  var TOOLBOX_ICON = /* @__PURE__ */ icon(\n    \"M3 7h18v13H3ZM8 7V4h8v3M3 12h6M15 12h6\",\n    \"M12 9l3 3-3 3-3-3Z\"\n  );\n\n  // src/ui/icons.js\n  var markup = Object.freeze({\n    cards: CARDS_ICON,\n    gift: DAILY_REWARDS_ICON,\n    effects: EFFECTS_ICON,\n    skins: SKINS_ICON,\n    palette: THEMES_ICON,\n    typography: '<path d=\"M3 19 9 5l6 14M5 14h8M16 9h6M19 9v10M16 19h6\"/>',\n    toolbox: TOOLBOX_ICON,\n    map: SHANHETU_ICON,\n    tools: '<rect x=\"3\" y=\"7\" width=\"18\" height=\"14\" rx=\"3\"/><path d=\"M8 7V4h8v3M3 12h18M10 11v3h4v-3\"/>',\n    settings: '<path d=\"M12 3l2 3 4-1 1 4 3 3-3 3-1 4-4-1-2 3-2-3-4 1-1-4-3-3 3-3 1-4 4 1z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>',\n    info: '<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 10v7M12 6v1\"/>',\n    search: '<circle cx=\"10.5\" cy=\"10.5\" r=\"5.5\"/><path d=\"m15 15 4.5 4.5\"/>',\n    package: '<path d=\"m12 3 9 5v9l-9 5-9-5V8zM3 8l9 5 9-5M12 13v9M7 5l10 5v4\"/>',\n    automation: '<path d=\"M13 2L4 14h7l-1 8 10-13h-7z\"/>',\n    refresh: '<path d=\"M20 8a8 8 0 1 0 0 8M20 3v5h-5\"/>',\n    reset: '<path d=\"M8 4 3 9l5 5M3 9h10a6 6 0 0 1 0 12\"/>',\n    close: '<path d=\"m6 6 12 12M6 18 18 6\"/>',\n    camera: '<path d=\"M8 6.5 9.5 4h5L16 6.5h3.5a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2v-10a2 2 0 0 1 2-2Z\"/><circle cx=\"12\" cy=\"13\" r=\"3.5\"/><path d=\"M18 10h.01\"/>',\n    expand: '<path d=\"M14 4h6v6m0-6-6.5 6.5M10 20H4v-6m0 6 6.5-6.5\"/>',\n    collapse: '<path d=\"M5 12h14\"/>',\n    chevron: '<path d=\"m6 9 6 6 6-6\"/>',\n    save: '<path d=\"M5 3h12l4 4v14H3V3zM7 3v6h10V3M7 21v-8h10v8\"/>',\n    download: '<path d=\"M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5\"/>',\n    arrowUp: '<path d=\"M12 20V4m-6 6 6-6 6 6\"/>',\n    arrowDown: '<path d=\"M12 4v16m-6-6 6 6 6-6\"/>',\n    pointer: '<path d=\"m5 3 14 9-7 1-3 7z\"/>',\n    clipboard: '<path d=\"M9 5H5v16h14V5h-4M9 3h6v4H9zM8 12h8M8 16h6\"/>',\n    share: '<circle cx=\"6\" cy=\"12\" r=\"3\"/><circle cx=\"18\" cy=\"5\" r=\"3\"/><circle cx=\"18\" cy=\"19\" r=\"3\"/><path d=\"m9 10 6-4M9 14l6 4\"/>',\n    play: '<path d=\"m8 5 11 7-11 7z\"/>',\n    pause: '<path d=\"M8 5v14M16 5v14\"/>',\n    trash: '<path d=\"M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7\"/>',\n    update: '<path d=\"M12 16V3m-5 5 5-5 5 5M4 16v5h16v-5\"/>',\n    check: '<path d=\"m5 12 4 4L19 6\"/>',\n    alert: '<path d=\"m12 3 10 18H2zM12 9v5M12 17v1\"/>'\n  });\n  var aliases = Object.freeze({ game: \"cards\", manage: \"settings\", reload: \"refresh\", rollback: \"reset\" });\n  var ICON_NAMES = Object.freeze([...Object.keys(markup), ...Object.keys(aliases)]);\n  function isIconSpec(value) {\n    if (typeof value === \"string\") return Object.prototype.hasOwnProperty.call(markup, value) || Object.prototype.hasOwnProperty.call(aliases, value);\n    return value !== null && typeof value === \"object\" && !Array.isArray(value) && Object.keys(value).length === 1 && Array.isArray(value.paths) && value.paths.length >= 1 && value.paths.length <= 8 && value.paths.every((path) => typeof path === \"string\" && path.length <= 1024 && /^[Mm][\\s\\d.,+\\-eEMmLlHhVvCcSsQqTtAaZz]+$/.test(path) && /\\d/.test(path));\n  }\n  function createIcon(doc, value = \"package\", className = \"sgs-line-icon\") {\n    const spec = isIconSpec(value) ? value : \"package\", icon2 = doc.createElementNS(\"http://www.w3.org/2000/svg\", \"svg\");\n    icon2.setAttribute(\"viewBox\", \"0 0 24 24\");\n    icon2.setAttribute(\"class\", className);\n    icon2.setAttribute(\"aria-hidden\", \"true\");\n    icon2.setAttribute(\"focusable\", \"false\");\n    icon2.setAttribute(\"fill\", \"none\");\n    icon2.setAttribute(\"stroke\", \"currentColor\");\n    icon2.setAttribute(\"stroke-width\", \"1.5\");\n    icon2.setAttribute(\"stroke-linecap\", \"round\");\n    icon2.setAttribute(\"stroke-linejoin\", \"round\");\n    icon2.dataset.icon = typeof spec === \"string\" ? spec : \"custom\";\n    const shape = typeof spec === \"string\" ? markup[aliases[spec] || spec] : spec;\n    if (typeof shape === \"string\") icon2.innerHTML = shape;\n    else for (const d of shape.paths) {\n      const path = doc.createElementNS(\"http://www.w3.org/2000/svg\", \"path\");\n      path.setAttribute(\"d\", d);\n      icon2.append(path);\n    }\n    return icon2;\n  }\n\n  // src/core/plugin-contract.js\n  var DEFAULT_PLUGIN_PRIORITY = 32768;\n  var PANEL_CATEGORIES = Object.freeze([\"game\", \"automation\", \"tools\", \"manage\", \"info\", \"appearance\"]);\n  var localId = /^[a-z][a-z0-9.-]{0,63}$/;\n  var stableVersion = /^(0|[1-9]\\d*)\\.(0|[1-9]\\d*)\\.(0|[1-9]\\d*)$/;\n  var validPriority = (value) => Number.isInteger(value) && value >= 0 && value <= 65535;\n  function requirePriority(value) {\n    if (!validPriority(value)) throw new Error(\"\\u6392\\u5E8F\\u4F18\\u5148\\u7EA7\\u5FC5\\u987B\\u662F 0\\u201365535 \\u7684\\u6574\\u6570\\u3002\");\n  }\n  var text = (value, max) => typeof value === \"string\" && value.trim().length > 0 && value.length <= max && !/[\\r\\n\\u0000-\\u001f]/.test(value);\n  function compareVersions(left, right) {\n    const a = left.split(\".\").map(BigInt), b = right.split(\".\").map(BigInt);\n    for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1;\n    return 0;\n  }\n  function validatePluginPresentation(manifest, { requireContract = false, checkCompatibility = true } = {}) {\n    var _a;\n    const m = manifest;\n    if (!m || typeof m !== \"object\" || Array.isArray(m)) throw new Error(\"\\u63D2\\u4EF6\\u6E05\\u5355\\u65E0\\u6548\\u3002\");\n    if (requireContract && m.contractVersion !== 1) throw new Error(\"\\u65B0\\u63D2\\u4EF6\\u5FC5\\u987B\\u58F0\\u660E contractVersion: 1 \\u5E76\\u9075\\u5B88\\u63D2\\u4EF6\\u5F00\\u53D1\\u89C4\\u8303\\u3002\");\n    if (m.contractVersion !== void 0 && m.contractVersion !== 1) throw new Error(\"\\u4E0D\\u652F\\u6301\\u6B64\\u63D2\\u4EF6\\u5F00\\u53D1\\u7EA6\\u5B9A\\u7248\\u672C\\u3002\");\n    if (!Array.isArray(m.categories) || m.categories.some((c) => !PANEL_CATEGORIES.includes(c)) || new Set(m.categories).size !== m.categories.length) throw new Error(\"\\u63D2\\u4EF6\\u5206\\u7C7B\\u65E0\\u6548\\u6216\\u91CD\\u590D\\u3002\");\n    if (m.journalEvents !== void 0 && (!Array.isArray(m.journalEvents) || m.journalEvents.length > 128 || [...m.journalEvents].some((type) => typeof type !== \"string\" || !/^[a-z][a-z0-9_:-]{0,63}$/i.test(type)) || new Set(m.journalEvents).size !== m.journalEvents.length)) throw new Error(\"\\u724C\\u5C40\\u4E8B\\u4EF6\\u8BA2\\u9605\\u5FC5\\u987B\\u662F\\u4E0D\\u91CD\\u590D\\u7684\\u4E8B\\u4EF6\\u540D\\u79F0\\u6570\\u7EC4\\u3002\");\n    if (m.dependencies !== void 0 && (!Array.isArray(m.dependencies) || m.dependencies.length > 64 || m.dependencies.some((id) => typeof id !== \"string\" || !localId.test(id) || id === m.id) || new Set(m.dependencies).size !== m.dependencies.length)) throw new Error(\"\\u524D\\u7F6E\\u63D2\\u4EF6\\u5FC5\\u987B\\u662F\\u4E0D\\u91CD\\u590D\\u7684\\u63D2\\u4EF6 ID \\u6570\\u7EC4\\uFF0C\\u4E14\\u4E0D\\u80FD\\u4F9D\\u8D56\\u81EA\\u8EAB\\u3002\");\n    if (((_a = m.dependencies) == null ? void 0 : _a.length) && (!stableVersion.test(m.minCoreVersion || \"\") || compareVersions(m.minCoreVersion, \"0.5.62\") < 0)) throw new Error(\"\\u524D\\u7F6E\\u63D2\\u4EF6\\u529F\\u80FD\\u8981\\u6C42 minCoreVersion \\u81F3\\u5C11\\u4E3A 0.5.62\\u3002\");\n    const strict = m.contractVersion === 1;\n    if (strict && !text(m.name, 48)) throw new Error(\"\\u63D2\\u4EF6\\u540D\\u79F0\\u5FC5\\u987B\\u662F 1\\u201348 \\u5B57\\u7684\\u5355\\u884C\\u6587\\u5B57\\u3002\");\n    if ((strict || m.description !== void 0) && !text(m.description, 160)) throw new Error(\"\\u63D2\\u4EF6\\u7B80\\u4ECB\\u5FC5\\u987B\\u662F 1\\u2013160 \\u5B57\\u7684\\u5355\\u884C\\u6587\\u5B57\\u3002\");\n    if (!validReleaseNotes(m.releaseNotes)) throw new Error(\"\\u63D2\\u4EF6\\u66F4\\u65B0\\u5185\\u5BB9\\u987B\\u4E3A 1\\u20132000 \\u5B57\\u7684\\u975E\\u7A7A\\u7EAF\\u6587\\u672C\\uFF0C\\u53EF\\u5206\\u884C\\u3002\");\n    if ((strict || m.icon !== void 0) && !isIconSpec(m.icon)) throw new Error(\"\\u63D2\\u4EF6\\u56FE\\u6807\\u5FC5\\u987B\\u662F\\u516C\\u5171\\u56FE\\u6807\\u540D\\u6216\\u5408\\u6CD5\\u7684 24\\xD724 \\u5355\\u8272\\u8DEF\\u5F84\\u3002\");\n    if (strict || m.priority !== void 0) requirePriority(m.priority);\n    if (strict || m.minCoreVersion !== void 0) {\n      if (typeof m.minCoreVersion !== \"string\" || m.minCoreVersion.length > 48 || !stableVersion.test(m.minCoreVersion)) throw new Error(\"minCoreVersion \\u5FC5\\u987B\\u662F x.y.z \\u683C\\u5F0F\\u7684\\u7A33\\u5B9A\\u6838\\u5FC3\\u7248\\u672C\\u3002\");\n      if (strict && compareVersions(m.minCoreVersion, \"0.5.0\") < 0) throw new Error(\"\\u63D2\\u4EF6\\u5F00\\u53D1\\u7EA6\\u5B9A v1 \\u8981\\u6C42 minCoreVersion \\u81F3\\u5C11\\u4E3A 0.5.0\\u3002\");\n      if (checkCompatibility && compareVersions(m.minCoreVersion, CORE_VERSION) > 0) throw new Error(`\\u63D2\\u4EF6\\u9700\\u8981\\u6838\\u5FC3 ${m.minCoreVersion} \\u6216\\u66F4\\u65B0\\u7248\\u672C\\uFF0C\\u5F53\\u524D\\u4E3A ${CORE_VERSION}\\u3002`);\n    }\n    return m;\n  }\n  var ascii = (a, b) => a < b ? -1 : a > b ? 1 : 0;\n  var priority = (value) => validPriority(value) ? value : DEFAULT_PLUGIN_PRIORITY;\n  function comparePluginOrder(a, b) {\n    return priority(a.priority) - priority(b.priority) || ascii(String(a.id), String(b.id)) || ascii(String(a.version || \"\"), String(b.version || \"\"));\n  }\n\n  // src/core/packages.js\n  var PACKAGE_FORMAT2 = \"sgs-toolbox-plugin-v1\";\n  function canonical(value) {\n    if (Array.isArray(value)) return \"[\" + value.map(canonical).join(\",\") + \"]\";\n    if (value && typeof value === \"object\") return \"{\" + Object.keys(value).sort().map((k) => JSON.stringify(k) + \":\" + canonical(value[k])).join(\",\") + \"}\";\n    return JSON.stringify(value);\n  }\n  async function packageDigest(manifest, code, cryptoImpl = globalThis.crypto) {\n    const bytes = new TextEncoder().encode(canonical(manifest) + \"\\n\" + code);\n    return Array.from(new Uint8Array(await cryptoImpl.subtle.digest(\"SHA-256\", bytes)), (b) => b.toString(16).padStart(2, \"0\")).join(\"\");\n  }\n  function validateManifest(m, options) {\n    if (!m || !/^[a-z][a-z0-9.-]{0,63}$/.test(m.id) || typeof m.name !== \"string\" || !m.name.trim() || !/^\\d+\\.\\d+\\.\\d+(?:-[a-zA-Z0-9.-]+)?$/.test(m.version)) throw new Error(\"\\u63D2\\u4EF6\\u540D\\u79F0\\u3001ID \\u6216\\u7248\\u672C\\u65E0\\u6548\\u3002\");\n    if (m.apiVersion !== 1) throw new Error(\"\\u63D2\\u4EF6\\u9700\\u8981\\u4E0D\\u517C\\u5BB9\\u7684\\u6838\\u5FC3 API\\u3002\");\n    validatePluginPresentation(m, options);\n  }\n  async function verifyPackage(pkg, options) {\n    if ((pkg == null ? void 0 : pkg.format) !== PACKAGE_FORMAT2 || typeof pkg.code !== \"string\" || pkg.code.length > 10 * 1024 * 1024) throw new Error(\"\\u63D2\\u4EF6\\u5305\\u683C\\u5F0F\\u4E0D\\u6B63\\u786E\\u6216\\u8D85\\u8FC7 10 MB\\u3002\");\n    validateManifest(pkg.manifest, options);\n    if (await packageDigest(pkg.manifest, pkg.code) !== String(pkg.sha256).toLowerCase()) throw new Error(\"\\u63D2\\u4EF6\\u5305\\u6821\\u9A8C\\u5931\\u8D25\\uFF0C\\u6587\\u4EF6\\u53EF\\u80FD\\u635F\\u574F\\u3002\");\n    return pkg;\n  }\n\n  // src/core/market-connection.js\n  var PublicMarketClient = class {\n    constructor(fetchImpl, { sources = [GITHUB_MARKET_URL, DOWNLOAD_MARKET_URL], mirror = \"\", session = {}, probeTimeoutMs = 2500, ...options } = {}) {\n      if (mirror) sources = [mirror, ...sources];\n      this.clients = sources.map((baseUrl) => new MarketClient({ ...options, baseUrl, fetchImpl }));\n      this.active = this.clients[0];\n      this.session = session;\n      this.mirror = mirror;\n      this.probeTimeoutMs = probeTimeoutMs;\n      this.fetchImpl = fetchImpl;\n      this.options = options;\n    }\n    get baseUrl() {\n      return this.active.baseUrl;\n    }\n    start() {\n      return this.session.probe ||= (async () => {\n        for (const client of this.clients.filter((client2) => [this.mirror, GITHUB_MARKET_URL].includes(client2.baseUrl))) {\n          try {\n            await new MarketClient({\n              ...this.options,\n              baseUrl: client.baseUrl,\n              fetchImpl: this.fetchImpl,\n              timeoutMs: Math.min(this.probeTimeoutMs, this.options.timeoutMs || this.probeTimeoutMs)\n            }).getCatalog();\n            return;\n          } catch {\n            this.markUnavailable(client);\n          }\n        }\n      })();\n    }\n    markUnavailable(client) {\n      if (client.baseUrl === GITHUB_MARKET_URL) this.session.githubPoor = true;\n      if (client.baseUrl === this.mirror) this.session.mirrorPoor = true;\n    }\n    eligible() {\n      return this.clients.filter((client) => !(this.session.githubPoor && client.baseUrl === GITHUB_MARKET_URL) && !(this.session.mirrorPoor && client.baseUrl === this.mirror));\n    }\n    async attempt(clients, action) {\n      const failures = [];\n      for (const client of clients) {\n        try {\n          const result = await action(client);\n          this.active = client;\n          return result;\n        } catch (error) {\n          this.markUnavailable(client);\n          failures.push(`${marketServerLabel(client.baseUrl)}\\uFF1A${userErrorMessage(error)}`);\n        }\n      }\n      throw new Error(\"\\u63D2\\u4EF6\\u5E02\\u573A\\u6682\\u65F6\\u65E0\\u6CD5\\u8FDE\\u63A5\\uFF0C\\u8BF7\\u7A0D\\u540E\\u91CD\\u8BD5\\u3002\\n\" + failures.join(\"\\n\"));\n    }\n    async getCatalog() {\n      await this.session.probe;\n      return this.attempt(this.eligible(), (client) => client.getCatalog());\n    }\n    async health() {\n      await this.getCatalog();\n      return { ok: true, service: \"sgs-toolbox-market\", schemaVersion: 1 };\n    }\n    async getPackage(entry) {\n      await this.session.probe;\n      const source = this.clients.find((client) => {\n        try {\n          client.resolvePackageUrl(entry.packageUrl);\n          return true;\n        } catch {\n          return false;\n        }\n      });\n      if (!source) return Promise.reject(new Error(\"\\u63D2\\u4EF6\\u5305\\u5FC5\\u987B\\u6765\\u81EA\\u53D1\\u5E03\\u76EE\\u5F55\\u7684 packages \\u76EE\\u5F55\\u3002\"));\n      const path = source.resolvePackageUrl(entry.packageUrl).slice(source.baseUrl.length + 1);\n      const order = this.eligible();\n      return this.attempt(order, async (client) => verifyPackage(await client.getPackage({ ...entry, packageUrl: path })));\n    }\n  };\n\n  // src/core/feedback.js\n  var FEEDBACK_URL = \"https://redeem.3gs.xyz/feedback\";\n  var TOKEN = /^[a-f0-9]{64}$/;\n  function feedbackAccountId(value) {\n    return typeof value === \"string\" && /^[1-9][0-9]{0,31}$/.test(value) ? value : \"\";\n  }\n  function feedbackRandomId(win, size) {\n    return Array.from(win.crypto.getRandomValues(new Uint8Array(size)), (byte) => byte.toString(16).padStart(2, \"0\")).join(\"\");\n  }\n  async function postFeedback(win, scope, path, data, controller = new win.AbortController()) {\n    const timeout = win.setTimeout(() => controller.abort(), 1e4);\n    const release = scope.add(() => {\n      win.clearTimeout(timeout);\n      controller.abort();\n    });\n    try {\n      const response = await win.fetch(FEEDBACK_URL + path, {\n        method: \"POST\",\n        headers: { \"Content-Type\": \"application/json\" },\n        body: JSON.stringify(data),\n        credentials: \"omit\",\n        redirect: \"error\",\n        referrerPolicy: \"no-referrer\",\n        signal: controller.signal\n      });\n      return { status: response.status, body: response.ok ? await response.json() : null };\n    } finally {\n      release();\n    }\n  }\n  function createFeedbackInbox({\n    win,\n    settings,\n    scope,\n    getAccount,\n    onChange,\n    onUnread,\n    storage = settings.namespace(\"feedback-inbox\"),\n    post = (path, data, controller) => postFeedback(win, scope, path, data, controller)\n  }) {\n    const currentAccount = () => {\n      var _a;\n      return feedbackAccountId((_a = getAccount()) == null ? void 0 : _a.id);\n    };\n    const readToken = async (key, account) => {\n      const token = await storage.get(`token:${key}`, null, account);\n      return typeof token === \"string\" && TOKEN.test(token) ? token : null;\n    };\n    const receipts = /* @__PURE__ */ new Map();\n    const received = async (key, account) => {\n      const saved = await storage.get(`seen:${key}`, 0, account);\n      return Math.max(receipts.get(key) ?? 0, Number.isSafeInteger(saved) ? saved : 0);\n    };\n    let session;\n    async function load(entry) {\n      entry.request = new win.AbortController();\n      try {\n        const mailboxes = await Promise.all([entry.account, \"guest\"].map(async (key) => ({ key, token: await readToken(key, entry.account) })));\n        if (scope.closed || entry !== session || currentAccount() !== entry.account) return;\n        entry.mailboxes = mailboxes.filter(({ token }) => token);\n        if (!entry.mailboxes.length) return;\n        const confirmed = await Promise.all(entry.mailboxes.map(({ key }) => received(key, entry.account)));\n        if (scope.closed || entry !== session || currentAccount() !== entry.account) return;\n        const { status, body } = await post(\"/replies\", { tokens: entry.mailboxes.map(({ token }) => token), received: confirmed }, entry.request);\n        if (scope.closed || entry !== session || currentAccount() !== entry.account) return;\n        if (status !== 200 || !Array.isArray(body == null ? void 0 : body.items)) return;\n        const latest = confirmed.slice();\n        const items = body.items.filter((item) => {\n          const slot = item == null ? void 0 : item.mailbox;\n          if (!Number.isInteger(slot) || !entry.mailboxes[slot] || !Number.isSafeInteger(item.sequence) || item.sequence <= confirmed[slot] || !Number.isSafeInteger(item.repliedAt) || item.repliedAt <= 0 || item.repliedAt > 864e10 || typeof item.reply !== \"string\" || !item.reply.length || typeof item.message !== \"string\") return false;\n          latest[slot] = Math.max(latest[slot], item.sequence);\n          return true;\n        });\n        entry.mailboxes.forEach(({ key }, index) => {\n          if (latest[index] === confirmed[index]) return;\n          receipts.set(key, latest[index]);\n          try {\n            void Promise.resolve(storage.set(`seen:${key}`, latest[index], entry.account)).catch(() => {\n            });\n          } catch {\n          }\n        });\n        entry.items = items;\n        entry.unread = items.length > 0;\n        onChange(entry);\n        if (entry.unread) onUnread();\n      } catch {\n      } finally {\n        entry.request = null;\n      }\n    }\n    function check(ready = true) {\n      var _a;\n      if (scope.closed) return;\n      const account = ready ? currentAccount() : \"\";\n      if ((session == null ? void 0 : session.account) === account) return;\n      (_a = session == null ? void 0 : session.request) == null ? void 0 : _a.abort();\n      session = { account, items: [], unread: false, mailboxes: [] };\n      onChange(session);\n      if (account) void load(session);\n    }\n    return {\n      check,\n      async tokenFor(account) {\n        const key = account || \"guest\";\n        try {\n          const token = await readToken(key, account || \"\");\n          if (token) return token;\n          await storage.set(`token:${key}`, feedbackRandomId(win, 32), account || \"\");\n          return await readToken(key, account || \"\");\n        } catch {\n          return null;\n        }\n      },\n      markRead() {\n        if (!(session == null ? void 0 : session.unread) || currentAccount() !== session.account) return;\n        session.unread = false;\n        onChange(session);\n      }\n    };\n  }\n\n  // src/core/resources.js\n  var ResourceScope = class {\n    constructor() {\n      this.controller = new AbortController();\n      this.signal = this.controller.signal;\n      this.cleanups = [];\n      this.closed = false;\n    }\n    add(fn) {\n      if (typeof fn !== \"function\") return fn;\n      if (this.closed) {\n        fn();\n        return () => {\n        };\n      }\n      let alive = true;\n      const release = () => {\n        if (!alive) return;\n        alive = false;\n        const index = this.cleanups.indexOf(release);\n        if (index >= 0) this.cleanups.splice(index, 1);\n        return fn();\n      };\n      this.cleanups.push(release);\n      return release;\n    }\n    listen(target, type, fn, options) {\n      target.addEventListener(type, fn, options);\n      return this.add(() => target.removeEventListener(type, fn, options));\n    }\n    timeout(fn, ms) {\n      let release;\n      const id = setTimeout(() => {\n        release();\n        if (!this.closed) fn();\n      }, ms);\n      release = this.add(() => clearTimeout(id));\n      return id;\n    }\n    interval(fn, ms) {\n      const id = setInterval(() => {\n        if (!this.closed) fn();\n      }, ms);\n      this.add(() => clearInterval(id));\n      return id;\n    }\n    patch(target, key, factory) {\n      const own = Object.getOwnPropertyDescriptor(target, key), original = target[key];\n      const changed = factory(original), scope = this;\n      const wrapper = function(...args) {\n        return Reflect.apply(scope.closed ? original : changed, this, args);\n      };\n      target[key] = wrapper;\n      return this.add(() => {\n        if (target[key] !== wrapper) return;\n        if (own) Object.defineProperty(target, key, own);\n        else delete target[key];\n      });\n    }\n    dispose() {\n      if (this.closed) return;\n      this.closed = true;\n      this.controller.abort();\n      const errors = [];\n      for (const fn of [...this.cleanups].reverse()) {\n        try {\n          fn();\n        } catch (e) {\n          errors.push(e);\n        }\n      }\n      return errors;\n    }\n  };\n\n  // src/market/updates.js\n  var numeric = (a, b) => {\n    a = a.replace(/^0+(?=\\d)/, \"\");\n    b = b.replace(/^0+(?=\\d)/, \"\");\n    return Math.sign(a.length - b.length) || (a === b ? 0 : a > b ? 1 : -1);\n  };\n  function parse(version) {\n    var _a;\n    const match = /^(\\d+)\\.(\\d+)\\.(\\d+)(?:-([0-9A-Za-z-]+(?:\\.[0-9A-Za-z-]+)*))?(?:\\+[0-9A-Za-z-]+(?:\\.[0-9A-Za-z-]+)*)?$/.exec(version);\n    return match && { core: match.slice(1, 4), pre: ((_a = match[4]) == null ? void 0 : _a.split(\".\")) || [] };\n  }\n  function compareVersions2(a, b) {\n    const left = parse(a), right = parse(b);\n    if (!left || !right) throw new Error(\"\\u63D2\\u4EF6\\u7248\\u672C\\u683C\\u5F0F\\u65E0\\u6548\\u3002\");\n    for (let i = 0; i < 3; i++) {\n      const order = numeric(left.core[i], right.core[i]);\n      if (order) return order;\n    }\n    if (!left.pre.length || !right.pre.length) return Math.sign(right.pre.length) - Math.sign(left.pre.length);\n    for (let i = 0; i < Math.max(left.pre.length, right.pre.length); i++) {\n      const x = left.pre[i], y = right.pre[i];\n      if (x === void 0 || y === void 0) return x === void 0 ? -1 : 1;\n      if (x === y) continue;\n      const xn = /^\\d+$/.test(x), yn = /^\\d+$/.test(y);\n      const order = xn && yn ? numeric(x, y) : xn !== yn ? xn ? -1 : 1 : x > y ? 1 : -1;\n      if (order) return order;\n    }\n    return 0;\n  }\n  function findPluginUpdates(installed, entries) {\n    const latest = /* @__PURE__ */ new Map();\n    for (const entry of entries) {\n      if (!/^\\d+\\.\\d+\\.\\d+$/.test(entry.version)) continue;\n      const previous = latest.get(entry.id);\n      if (!previous || compareVersions2(entry.version, previous.version) > 0) latest.set(entry.id, entry);\n    }\n    return installed.map((plugin) => {\n      const entry = latest.get(plugin.id);\n      const order = entry ? compareVersions2(entry.version, plugin.version) : null;\n      return { id: plugin.id, entry, status: order === null ? \"unavailable\" : order > 0 ? \"update\" : order < 0 ? \"newer\" : \"current\" };\n    });\n  }\n\n  // src/ui/controls.js\n  var CONTROL_STYLES = `\n/* Keep both states visible before the microclient's theme compatibility pass. */\ninput.sgs-switch[type=checkbox]{appearance:none;-webkit-appearance:none;position:relative;display:inline-block;flex:0 0 30px;width:30px;height:18px;min-width:30px;margin:0;padding:0;border:1px solid var(--sgs-border,#665b42);border-radius:12px;background-color:var(--sgs-bg,#201e1a);background-image:linear-gradient(transparent,var(--sgs-surface,#2c2922));box-shadow:inset 0 1px 3px #0004;vertical-align:middle;cursor:pointer;transition:background-color .16s,border-color .16s}\ninput.sgs-switch[type=checkbox]::before{content:'';position:absolute;top:3px;left:3px;width:10px;height:10px;border-radius:50%;background-color:var(--sgs-muted,#b7aa8c);background-image:linear-gradient(#fff2,transparent);box-shadow:0 1px 2px #0005;transition:transform .16s,background-color .16s}\ninput.sgs-switch[type=checkbox]:checked{background-color:var(--sgs-accent,#dbba70);background-image:linear-gradient(#fff1,var(--sgs-accent,#dbba70));border-color:var(--sgs-accent,#dbba70)}\ninput.sgs-switch[type=checkbox]:checked::before{transform:translateX(12px);background-color:var(--sgs-bg,#201e1a)}\ninput.sgs-switch[type=checkbox]:focus-visible{outline:1px solid var(--sgs-accent,#dbba70);outline-offset:2px}input.sgs-switch:disabled{opacity:.4;cursor:not-allowed}\nselect.sgs-select,input.sgs-input{box-sizing:border-box;min-width:0;max-width:100%;height:32px;border:1px solid color-mix(in srgb,var(--sgs-border,#665b42) 65%,transparent);border-radius:7px;background-color:var(--sgs-bg,#201e1a);box-shadow:inset 0 1px 3px #0003;color:var(--sgs-text,#eee3cc);font:12px/1.4 var(--sgs-font,sans-serif)}\nselect.sgs-select{appearance:none;-webkit-appearance:none;padding:5px 27px 5px 9px;background-image:linear-gradient(45deg,transparent 50%,var(--sgs-muted,#b7aa8c) 50%),linear-gradient(135deg,var(--sgs-muted,#b7aa8c) 50%,transparent 50%);background-repeat:no-repeat;background-size:4px 4px;background-position:right 13px center,right 9px center;cursor:pointer;text-overflow:ellipsis}\nselect.sgs-select option{background:var(--sgs-bg,#201e1a);color:var(--sgs-text,#eee3cc)}input.sgs-input{padding:5px 9px}\nselect.sgs-select:focus-visible,input.sgs-input:focus-visible{outline:1px solid var(--sgs-accent,#dbba70);outline-offset:1px;border-color:var(--sgs-accent,#dbba70)}\n.sgs-fold>summary{display:flex;align-items:center;gap:8px;list-style:none;cursor:pointer;user-select:none;padding:10px 0;color:var(--sgs-muted,#b7aa8c);font-size:12px}.sgs-fold>summary::-webkit-details-marker{display:none}.sgs-fold>summary::after{content:'';width:5px;height:5px;margin-left:auto;margin-right:3px;border-right:1.5px solid currentColor;border-bottom:1.5px solid currentColor;transform:rotate(45deg);transition:transform .16s}.sgs-fold[open]>summary{color:var(--sgs-accent,#dbba70)}.sgs-fold[open]>summary::after{transform:rotate(225deg)}.sgs-fold>summary:focus-visible{outline:1px solid var(--sgs-accent,#dbba70);outline-offset:2px}\n.sgs-segments{display:flex;gap:2px;padding:3px;border-radius:8px;background:#0002;background:color-mix(in srgb,var(--sgs-border,#665b42) 16%,var(--sgs-surface,#2c2922));box-shadow:inset 0 1px 3px #0002}.sgs-segments>button{flex:1;min-width:0;min-height:26px;border:0;border-radius:5px;background:transparent;box-shadow:none;color:var(--sgs-muted,#b7aa8c);padding:4px 6px;font-size:11px;line-height:1.35}.sgs-segments>button.is-active,.sgs-segments>button[aria-pressed=true]{color:var(--sgs-accent,#dbba70);background:linear-gradient(color-mix(in srgb,var(--sgs-accent,#dbba70) 18%,transparent),color-mix(in srgb,var(--sgs-accent,#dbba70) 7%,transparent));box-shadow:inset 0 1px color-mix(in srgb,var(--sgs-accent,#dbba70) 14%,transparent),0 1px 3px #0003}\n.sgs-line-icon{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round;flex:none}\n@media(prefers-reduced-motion:reduce){input.sgs-switch[type=checkbox],input.sgs-switch[type=checkbox]::before,.sgs-fold>summary::after{transition:none}}\n`;\n  function controlIcon(doc, name) {\n    return createIcon(doc, name);\n  }\n  function styleSwitch(input) {\n    input.classList.add(\"sgs-switch\");\n    input.setAttribute(\"role\", \"switch\");\n    return input;\n  }\n  function helpTip(doc, text2, label = \"\\u8BF4\\u660E\") {\n    const wrap = doc.createElement(\"span\"), button = doc.createElement(\"button\"), tip = doc.createElement(\"span\");\n    wrap.className = \"sgs-help-tip\";\n    wrap.style.cssText = \"display:inline-flex;align-items:center;flex:0 0 auto;vertical-align:middle;margin:0;line-height:1\";\n    button.dataset.helpTip = \"\";\n    button.type = \"button\";\n    button.setAttribute(\"aria-label\", label);\n    button.title = text2;\n    button.style.cssText = \"box-sizing:border-box;display:inline-grid;place-items:center;flex:none;width:24px;height:24px;min-width:24px;min-height:24px;margin:0;padding:3px;border:0;background:transparent;box-shadow:none;color:var(--sgs-muted);cursor:help;border-radius:50%\";\n    const icon2 = controlIcon(doc, \"info\");\n    icon2.style.margin = \"0\";\n    button.append(icon2);\n    tip.textContent = text2;\n    tip.setAttribute(\"popover\", \"manual\");\n    tip.setAttribute(\"role\", \"tooltip\");\n    tip.style.cssText = \"position:fixed;inset:auto;margin:0;padding:10px 12px;max-width:min(300px,calc(100vw - 24px));width:max-content;box-sizing:border-box;white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.7 var(--sgs-font,sans-serif);color:var(--sgs-text);background:var(--sgs-raised);border:1px solid var(--sgs-border);border-radius:8px;box-shadow:0 6px 24px #0004\";\n    const nativePopover = typeof tip.showPopover === \"function\";\n    if (!nativePopover) tip.hidden = true;\n    const hide = () => {\n      if (!nativePopover) tip.hidden = true;\n      else if (tip.matches(\":popover-open\")) tip.hidePopover();\n    };\n    const show = () => {\n      if (nativePopover) tip.showPopover();\n      else tip.hidden = false;\n      const box = button.getBoundingClientRect(), bounds = tip.getBoundingClientRect(), win = doc.defaultView;\n      tip.style.left = Math.max(12, Math.min(box.left, win.innerWidth - bounds.width - 12)) + \"px\";\n      tip.style.top = Math.max(12, box.bottom + bounds.height + 8 < win.innerHeight ? box.bottom + 6 : box.top - bounds.height - 6) + \"px\";\n    };\n    button.addEventListener(\"mouseenter\", show);\n    wrap.addEventListener(\"mouseleave\", hide);\n    button.addEventListener(\"focus\", show);\n    button.addEventListener(\"blur\", hide);\n    button.addEventListener(\"click\", show);\n    button.addEventListener(\"keydown\", (event) => {\n      if (event.key === \"Escape\") {\n        hide();\n        event.stopPropagation();\n      }\n    });\n    wrap.append(button, tip);\n    return wrap;\n  }\n\n  // src/ui/feedback.js\n  var FEEDBACK_STYLES = `\n.feedback-form{display:grid;gap:7px;min-width:0}\n.feedback-form textarea{box-sizing:border-box;width:100%;min-height:76px;resize:vertical;padding:8px 9px;border:1px solid var(--sgs-border);border-radius:7px;background:var(--sgs-surface);color:var(--sgs-text);font:13px/1.5 var(--sgs-font,sans-serif)}\n.feedback-form textarea::placeholder{color:var(--sgs-muted)}\n.feedback-form textarea:focus{outline:1px solid var(--sgs-accent);outline-offset:1px;border-color:var(--sgs-accent)}\n.feedback-form .actions{align-items:center;margin-top:0}\n.feedback-form .actions button{padding-left:10px;padding-right:10px;white-space:nowrap}\n.feedback-form .actions button:enabled{color:var(--sgs-accent);border-color:var(--sgs-accent)}\n.feedback-form .actions button:disabled{opacity:.55}\n.feedback-status:empty{display:none}\n.feedback-form .feedback-status.error{color:var(--sgs-danger)}\n.feedback-replies{min-width:0;margin:9px 0 12px;border-left:2px solid var(--sgs-border);padding-left:8px}\n.feedback-replies[hidden]{display:none}\n.feedback-replies summary{cursor:pointer;padding:5px 0;color:var(--sgs-accent);font-size:12px;line-height:1.5}\n.feedback-replies summary:focus-visible{outline:1px solid var(--sgs-accent);outline-offset:2px}\n.feedback-replies article{padding:7px 2px;border-bottom:1px solid var(--sgs-border);min-width:0}\n.feedback-replies article p{margin:4px 0;font-size:12px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere}\n.feedback-replies article p.muted{font-size:11px}\n`;\n  function createFeedbackForm(win, doc, scope, getAccount, getReplyToken, {\n    version = () => `${CORE_VERSION}-${EDITION}`,\n    post = (path, data) => postFeedback(win, scope, path, data)\n  } = {}) {\n    const form = doc.createElement(\"form\");\n    form.className = \"feedback-form\";\n    form.innerHTML = `\n    <textarea name=\"message\" aria-label=\"\\u53CD\\u9988\\u5185\\u5BB9\" aria-describedby=\"feedback-disclosure\" maxlength=\"2000\" rows=\"3\" placeholder=\"\\u63CF\\u8FF0\\u9047\\u5230\\u7684\\u95EE\\u9898\\u6216\\u60F3\\u8981\\u7684\\u529F\\u80FD\" required></textarea>\n    <span id=\"feedback-disclosure\" class=\"muted\">\\u63D0\\u4EA4\\u65F6\\u53D1\\u9001\\u53CD\\u9988\\u5185\\u5BB9\\u3001\\u5DE5\\u5177\\u7BB1\\u7248\\u672C\\u3001\\u56DE\\u590D\\u51ED\\u636E\\u53CA\\u53EF\\u8BFB\\u53D6\\u7684\\u6E38\\u620F ID \\u548C\\u6635\\u79F0\\uFF0C\\u670D\\u52A1\\u5668\\u4F1A\\u8BB0\\u5F55\\u8FDE\\u63A5 IP\\u3002\\u56DE\\u590D\\u4EC5\\u5728\\u539F\\u8BBE\\u5907\\u9996\\u6B21\\u6536\\u5230\\u65F6\\u7684\\u5728\\u7EBF\\u671F\\u95F4\\u663E\\u793A\\u3002\\u8BF7\\u52FF\\u586B\\u5199\\u5BC6\\u7801\\u3002</span>\n    <div class=\"actions\"><button type=\"submit\" disabled>\\u63D0\\u4EA4\\u53CD\\u9988</button></div>\n    <span class=\"feedback-status muted\" role=\"status\"></span>`;\n    const input = form.elements.message;\n    const submit = form.querySelector(\"button\");\n    const status = form.querySelector(\"[role=status]\");\n    let attempt;\n    const showStatus = (message, error = false) => {\n      status.classList.toggle(\"error\", error);\n      status.textContent = message;\n    };\n    input.addEventListener(\"input\", () => {\n      if (input.readOnly) return;\n      submit.disabled = !input.value.trim();\n      showStatus(\"\");\n    });\n    form.addEventListener(\"submit\", async (event) => {\n      var _a;\n      event.preventDefault();\n      const message = input.value.trim();\n      if (!message || input.readOnly || scope.closed) return;\n      const account = getAccount();\n      const userId = feedbackAccountId(account.id) || null;\n      const nickname = userId ? Array.from(((_a = account.nickname) == null ? void 0 : _a.trim()) || \"\").slice(0, 128).join(\"\") || null : null;\n      input.readOnly = true;\n      submit.disabled = true;\n      showStatus(\"\\u6B63\\u5728\\u63D0\\u4EA4\\u2026\");\n      try {\n        if ((attempt == null ? void 0 : attempt.message) !== message || attempt.userId !== userId || attempt.nickname !== nickname) {\n          const id = feedbackRandomId(win, 16);\n          const replyToken = await getReplyToken(userId);\n          if (scope.closed) return;\n          if (feedbackAccountId(getAccount().id) !== (userId || \"\")) {\n            showStatus(\"\\u5F53\\u524D\\u6E38\\u620F\\u8D26\\u53F7\\u5DF2\\u5207\\u6362\\uFF0C\\u8BF7\\u91CD\\u8BD5\\u3002\", true);\n            return;\n          }\n          attempt = { id, message, version: version(), userId, nickname, ...replyToken && { replyToken } };\n        }\n        const { status: status2, body } = await post(\"\", attempt);\n        if (status2 === 429) {\n          showStatus(\"\\u63D0\\u4EA4\\u8FC7\\u4E8E\\u9891\\u7E41\\uFF0C\\u8BF7\\u7A0D\\u540E\\u91CD\\u8BD5\\u3002\", true);\n        } else if ((body == null ? void 0 : body.ok) === true) {\n          showStatus(attempt.replyToken ? \"\\u53CD\\u9988\\u5DF2\\u6536\\u5230\\uFF0C\\u611F\\u8C22\\u63D0\\u4F9B\\u610F\\u89C1\\u3002\" : \"\\u53CD\\u9988\\u5DF2\\u6536\\u5230\\u3002\\u5F53\\u524D\\u8BBE\\u5907\\u65E0\\u6CD5\\u4FDD\\u5B58\\u56DE\\u590D\\u51ED\\u636E\\u3002\");\n          input.value = \"\";\n          attempt = void 0;\n        } else {\n          showStatus(\"\\u63D0\\u4EA4\\u5931\\u8D25\\uFF0C\\u5185\\u5BB9\\u5DF2\\u4FDD\\u7559\\u3002\\u8BF7\\u7A0D\\u540E\\u91CD\\u8BD5\\u3002\", true);\n        }\n      } catch {\n        if (!scope.closed) showStatus(\"\\u6682\\u65F6\\u65E0\\u6CD5\\u786E\\u8BA4\\u9001\\u8FBE\\uFF0C\\u5185\\u5BB9\\u5DF2\\u4FDD\\u7559\\u3002\\u8BF7\\u7A0D\\u540E\\u91CD\\u8BD5\\u3002\", true);\n      } finally {\n        input.readOnly = false;\n        submit.disabled = !input.value.trim();\n      }\n    });\n    return form;\n  }\n  function createFeedbackReplies(doc, scope, { markRead }) {\n    const root = doc.createElement(\"details\");\n    root.className = \"feedback-replies\";\n    root.hidden = true;\n    const summary = doc.createElement(\"summary\");\n    const items = doc.createElement(\"div\");\n    root.append(summary, items);\n    scope.listen(root, \"toggle\", () => {\n      if (root.open) markRead();\n    });\n    let owner, renderedItems;\n    return {\n      root,\n      reveal() {\n        var _a;\n        root.open = true;\n        markRead();\n        summary.focus({ preventScroll: true });\n        (_a = root.scrollIntoView) == null ? void 0 : _a.call(root, { block: \"nearest\" });\n      },\n      update(entry) {\n        if (owner !== entry) {\n          owner = entry;\n          root.open = false;\n        }\n        root.hidden = !entry.items.length;\n        summary.textContent = entry.unread ? \"\\u53CD\\u9988\\u56DE\\u590D \\xB7 \\u6709\\u65B0\\u56DE\\u590D\" : \"\\u53CD\\u9988\\u56DE\\u590D\";\n        if (renderedItems === entry.items) return;\n        renderedItems = entry.items;\n        items.textContent = \"\";\n        items.append(...entry.items.slice().reverse().map((item) => {\n          var _a;\n          const article = doc.createElement(\"article\");\n          const date = doc.createElement(\"time\");\n          const timestamp = new Date(item.repliedAt * 1e3);\n          date.className = \"muted\";\n          date.dateTime = timestamp.toISOString();\n          const guest = ((_a = entry.mailboxes[item.mailbox]) == null ? void 0 : _a.key) === \"guest\";\n          date.textContent = `${guest ? \"\\u672A\\u767B\\u5F55\\u65F6\\u63D0\\u4EA4 \\xB7 \" : \"\"}${timestamp.toLocaleDateString(\"zh-CN\")}`;\n          const reply = doc.createElement(\"p\");\n          reply.textContent = item.reply;\n          const message = doc.createElement(\"p\");\n          message.className = \"muted\";\n          message.textContent = `\\u539F\\u53CD\\u9988\\uFF1A${item.message}`;\n          article.append(date, reply, message);\n          return article;\n        }));\n      }\n    };\n  }\n\n  // src/market/dependencies.js\n  function planDependencies(target, installed, catalog) {\n    const existing = new Map(installed.map((item) => [item.id, item]));\n    const latest = /* @__PURE__ */ new Map();\n    for (const item of catalog) {\n      if (!/^\\d+\\.\\d+\\.\\d+$/.test(item.version)) continue;\n      if (!latest.has(item.id) || compareVersions2(item.version, latest.get(item.id).version) > 0) latest.set(item.id, item);\n    }\n    const done = /* @__PURE__ */ new Set(), visiting = /* @__PURE__ */ new Set(), result = [];\n    function visit(item) {\n      if (visiting.has(item.id)) throw new Error(\"\\u524D\\u7F6E\\u63D2\\u4EF6\\u5FAA\\u73AF\\u4F9D\\u8D56\\uFF1A\" + item.id);\n      if (done.has(item.id)) return;\n      visiting.add(item.id);\n      for (const id of item.dependencies || []) {\n        const current = existing.get(id);\n        if (current) {\n          if (!current.enabled || !current.active || current.error) throw new Error(\"\\u524D\\u7F6E\\u63D2\\u4EF6\\u300C\" + current.name + \"\\u300D\\u5DF2\\u5B89\\u88C5\\u4F46\\u672A\\u6B63\\u5E38\\u8FD0\\u884C\\uFF0C\\u8BF7\\u5148\\u5728\\u5DF2\\u5B89\\u88C5\\u63D2\\u4EF6\\u4E2D\\u542F\\u7528\\u6216\\u4FEE\\u590D\\u3002\");\n          continue;\n        }\n        const dependency = latest.get(id);\n        if (!dependency) throw new Error(\"\\u5E02\\u573A\\u6682\\u65E0\\u524D\\u7F6E\\u63D2\\u4EF6\\u300C\" + id + \"\\u300D\\u7684\\u6B63\\u5F0F\\u7248\\uFF0C\\u8BF7\\u5237\\u65B0\\u76EE\\u5F55\\u6216\\u624B\\u52A8\\u5BFC\\u5165\\u3002\");\n        visit(dependency);\n      }\n      visiting.delete(item.id);\n      done.add(item.id);\n      if (item !== target) result.push(item);\n    }\n    visit(target);\n    return result;\n  }\n\n  // src/market/official.js\n  var officialPluginIds = Object.freeze([\"social\", \"player-info\", \"card-styles-extra\", \"backgrounds\", \"audio-schemes\", \"shanhetu\", \"cards\", \"play-assist\", \"daily-rewards\", \"seckill\", \"gaizhu\", \"effects\", \"skins\", \"poker-lobby\", \"themes-flow\", \"stargazing\", \"baisheng\", \"appearances\", \"ledger\", \"recharge\"]);\n  var marketIntroductions = Object.freeze({ \"audio-schemes\": \"0.6.371\" });\n  var stableVersion2 = /^\\d+\\.\\d+\\.\\d+$/;\n  function planOfficialPlugins(installed, catalog, catalogVersion) {\n    const latest = /* @__PURE__ */ new Map();\n    for (const entry of catalog) {\n      if (!officialPluginIds.includes(entry.id) || !stableVersion2.test(entry.version)) continue;\n      if (!latest.has(entry.id) || compareVersions2(entry.version, latest.get(entry.id).version) > 0) latest.set(entry.id, entry);\n    }\n    const result = /* @__PURE__ */ new Map(), existing = new Set(installed.map((item) => item.id)), pending = [];\n    for (const id of officialPluginIds) {\n      if (existing.has(id)) continue;\n      const entry = latest.get(id), since = marketIntroductions[id];\n      if (!entry) {\n        if (since && stableVersion2.test(catalogVersion) && compareVersions2(catalogVersion, since) < 0) {\n          pending.push(id);\n          continue;\n        }\n        throw new Error(\"\\u5E02\\u573A\\u7F3A\\u5C11\\u5B98\\u65B9\\u63D2\\u4EF6\\uFF1A\" + id);\n      }\n      for (const item of [...planDependencies(entry, installed, [...latest.values()]), entry]) result.set(item.id, item);\n    }\n    return { packages: [...result.values()], pending };\n  }\n\n  // src/market/bulk-updates.js\n  async function updateInstalledPlugins({ manager, client, catalog, checkCurrent, onProgress }) {\n    const installed = new Map(manager.list().map((item) => [item.id, item]));\n    const entries = new Map(findPluginUpdates([...installed.values()], catalog).filter((item) => item.status === \"update\").map((item) => [item.id, item.entry]));\n    const finished = /* @__PURE__ */ new Map(), visiting = /* @__PURE__ */ new Set();\n    let updated = 0, processed = 0;\n    async function visit(id) {\n      var _a, _b;\n      if (visiting.has(id)) throw new Error(\"\\u524D\\u7F6E\\u63D2\\u4EF6\\u5FAA\\u73AF\\u4F9D\\u8D56\\uFF1A\" + id);\n      if (finished.has(id)) return finished.get(id);\n      const entry = entries.get(id);\n      visiting.add(id);\n      let error;\n      try {\n        for (const dependency of (entry == null ? void 0 : entry.dependencies) ?? ((_a = installed.get(id)) == null ? void 0 : _a.dependencies) ?? []) {\n          if (await visit(dependency)) throw new Error(\"\\u8BF7\\u5148\\u4FEE\\u590D\\u524D\\u7F6E\\u63D2\\u4EF6\\u300C\" + (((_b = installed.get(dependency)) == null ? void 0 : _b.name) || dependency) + \"\\u300D\\u7684\\u66F4\\u65B0\\u3002\");\n        }\n        if (entry) {\n          checkCurrent();\n          onProgress(++processed, entries.size, entry.name);\n          const checkInstall = () => {\n            const list = manager.list(), current = list.find((item) => item.id === id);\n            if (!current || compareVersions2(entry.version, current.version) <= 0) return false;\n            if (current.enabled) {\n              const missing = planDependencies(entry, list, catalog);\n              if (missing.length) throw new Error(\"\\u8BF7\\u5728\\u6B64\\u63D2\\u4EF6\\u7684\\u66F4\\u65B0\\u5361\\u7247\\u4E2D\\u5B89\\u88C5\\u65B0\\u589E\\u524D\\u7F6E\\uFF1A\" + missing.map((item) => item.name).join(\"\\u3001\"));\n            }\n            return true;\n          };\n          if (checkInstall()) {\n            const pkg = await client.getPackage(entry);\n            checkCurrent();\n            if (checkInstall()) {\n              await manager.install(pkg, { updateOnly: true });\n              updated++;\n            }\n          }\n        }\n      } catch (failure) {\n        error = failure;\n      } finally {\n        visiting.delete(id);\n      }\n      finished.set(id, error);\n      return error;\n    }\n    for (const id of entries.keys()) {\n      checkCurrent();\n      await visit(id);\n    }\n    checkCurrent();\n    return { updated, failures: [...entries].filter(([id]) => finished.get(id)).map(([id, entry]) => ({ entry, error: finished.get(id) })) };\n  }\n\n  // src/ui/plugin-market.js\n  var MARKET_STYLES = `\n.plugin-release-notes{margin:8px 0 0;min-width:0;color:var(--sgs-muted);font-size:11px}.plugin-release-notes summary{cursor:pointer;min-height:30px;padding:6px 2px;color:var(--sgs-text);overflow-wrap:anywhere}.plugin-release-notes summary:focus-visible,.plugin-release-notes-text:focus-visible{outline:2px solid var(--sgs-accent);outline-offset:2px;border-radius:4px}.plugin-release-notes-text{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.65;padding:2px 6px 4px 8px;border-left:2px solid var(--sgs-border);max-height:160px;overflow:auto;scrollbar-width:thin}.plugin-update .plugin-release-notes summary{color:var(--sgs-accent)}\n.market-update-actions{margin-bottom:8px}.market-update-actions button{display:inline-flex;align-items:center;gap:4px;min-height:29px}\n.market-update-actions button:first-child{color:var(--sgs-accent);border-color:color-mix(in srgb,var(--sgs-accent) 45%,var(--sgs-border))}\n.market-update-actions svg{width:14px;height:14px;flex:none}.market-auto-update>span{font-size:12px}\nlabel.row[data-market-list-filter][hidden]{display:none}\n.plugin-card{padding:11px 10px 9px;border-color:color-mix(in srgb,var(--sgs-border) 65%,transparent);position:relative}.plugin-heading{display:flex;align-items:center;gap:8px;min-width:0}.plugin-symbol{display:grid;place-items:center;flex:none;width:29px;height:29px;border-radius:8px;background:var(--sgs-raised);color:var(--sgs-accent)}.plugin-symbol svg{width:18px;height:18px;stroke-width:1.5}.plugin-name{font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;flex:1}.plugin-version{flex:none;font-size:10px;color:var(--sgs-muted);font-variant-numeric:tabular-nums}.plugin-description{margin:7px 0 9px;color:var(--sgs-muted);font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.plugin-prerequisites{margin:-3px 0 9px;color:var(--sgs-muted);font-size:11px;line-height:1.5;overflow-wrap:anywhere}.plugin-bottom{display:flex;align-items:center;gap:6px;min-width:0}.plugin-status{display:flex;align-items:center;gap:4px;color:var(--sgs-muted);font-size:10px;white-space:nowrap}.plugin-status::before{content:'';width:5px;height:5px;border-radius:50%;background:currentColor}.plugin-status.is-running{color:var(--sgs-success,#a9cfac)}.plugin-status.is-error{color:var(--sgs-danger)}.plugin-tools{display:flex;align-items:center;gap:3px;margin-left:auto}.plugin-tools button{display:grid;place-items:center;width:27px;height:27px;padding:4px;border-color:transparent;background:transparent;color:var(--sgs-muted);border-radius:6px}.plugin-tools button:hover,.plugin-tools button:focus-visible{border-color:var(--sgs-border);background:var(--sgs-raised);color:var(--sgs-text)}.plugin-tools button.is-destructive:hover{color:var(--sgs-danger);border-color:var(--sgs-danger)}.plugin-tools button.is-enable{color:var(--sgs-success,#a9cfac)}.plugin-current{display:flex;align-items:center;color:var(--sgs-success,#a9cfac);margin-left:2px}.plugin-current svg{width:13px;height:13px}.plugin-card.has-update{border-color:var(--sgs-accent);box-shadow:inset 3px 0 var(--sgs-accent)}.plugin-card.has-error{border-color:var(--sgs-danger);box-shadow:inset 3px 0 var(--sgs-danger)}.plugin-update{margin-top:9px;padding:8px;background:color-mix(in srgb,var(--sgs-accent) 12%,transparent);border-radius:6px;color:var(--sgs-accent)}.plugin-update-info{display:flex;align-items:center;gap:5px;font-size:10px;overflow-wrap:anywhere}.plugin-update button{display:flex;align-items:center;justify-content:center;gap:5px;width:100%;margin-top:6px;padding:4px 6px;border-color:var(--sgs-accent);background:var(--sgs-accent);color:var(--sgs-bg);font-size:11px;font-weight:600}.plugin-error{margin-top:8px;padding:7px 8px;border-radius:6px;background:color-mix(in srgb,var(--sgs-danger) 12%,transparent);color:var(--sgs-danger);font-size:11px}.plugin-error summary{cursor:pointer;display:flex;align-items:center;gap:5px}.plugin-error summary span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.plugin-error summary::after{content:'\\u8BE6\\u60C5';margin-left:auto;flex:none;font-size:10px}.plugin-error[open] summary::after{content:'\\u6536\\u8D77'}.plugin-error pre{font:11px/1.6 var(--sgs-font);white-space:pre-wrap;overflow-wrap:anywhere;margin:7px 0 0}\n.plugin-search{display:block;width:100%;min-width:0;margin-top:9px;padding:8px 10px;background:var(--sgs-surface)}.plugin-search::placeholder{color:var(--sgs-muted);font-size:11px}.plugin-card[hidden],.plugin-search-empty[hidden]{display:none!important}.update-summary.has-update{color:var(--sgs-accent);font-weight:600}\n`;\n  function createPluginMarket({\n    doc,\n    content,\n    settings,\n    scope,\n    getHandlers,\n    render,\n    notify,\n    el,\n    button,\n    svgIcon,\n    iconButton,\n    browseWhileLoading = false,\n    waitingMessage = \"\\u6B63\\u5728\\u8BFB\\u53D6\\u5DF2\\u5B89\\u88C5\\u63D2\\u4EF6\\u2026\"\n  }) {\n    let pluginSearch = \"\", marketPluginId = \"\";\n    let officialBusy = false, officialStatus = \"\";\n    let bulkBusy = false, bulkStatus = \"\", bulkFailures = [];\n    const autoUpdateKey = \"marketAutoUpdate\";\n    let marketState = {};\n    let marketRequest = 0;\n    const installing = /* @__PURE__ */ new Set();\n    const dependencyPrompts = /* @__PURE__ */ new Map();\n    function currentMarketState() {\n      var _a, _b;\n      const client = (_b = (_a = getHandlers()).market) == null ? void 0 : _b.call(_a);\n      if (marketState.client !== client) {\n        marketRequest++;\n        marketState = { client };\n      }\n      return marketState;\n    }\n    function releaseNotesBlock(item, expanded = false) {\n      if (DEVELOPMENT) return [];\n      const details = el(\"details\", void 0, \"plugin-release-notes\");\n      details.open = expanded;\n      const text2 = el(\"div\", item.releaseNotes || \"\\u4F5C\\u8005\\u672A\\u63D0\\u4F9B\\u6B64\\u7248\\u672C\\u7684\\u66F4\\u65B0\\u5185\\u5BB9\\u3002\", \"plugin-release-notes-text\");\n      text2.tabIndex = 0;\n      text2.setAttribute(\"role\", \"region\");\n      text2.setAttribute(\"aria-label\", `${item.version} \\u66F4\\u65B0\\u5185\\u5BB9`);\n      details.append(el(\"summary\", `\\u6700\\u8FD1\\u66F4\\u65B0 \\xB7 ${item.version}`), text2);\n      return [details];\n    }\n    function pluginIdentity(card, item, fallbackDescription) {\n      var _a, _b;\n      const heading = el(\"div\", void 0, \"plugin-heading\"), symbol = el(\"div\", void 0, \"plugin-symbol\");\n      symbol.append(svgIcon(item.icon || \"package\"));\n      const name = el(\"strong\", item.name, \"plugin-name\");\n      name.title = item.name;\n      heading.append(symbol, name, el(\"span\", item.version, \"plugin-version\"));\n      const description = el(\"div\", item.description || fallbackDescription || \"\\u6B64\\u63D2\\u4EF6\\u6682\\u672A\\u63D0\\u4F9B\\u7B80\\u4ECB\", \"plugin-description\");\n      description.title = description.textContent;\n      heading.append(helpTip(doc, description.textContent, `${item.name}\\u7B80\\u4ECB`));\n      card.append(heading, description);\n      if ((_a = item.dependencies) == null ? void 0 : _a.length) {\n        const installed = ((_b = getHandlers().manager) == null ? void 0 : _b.list()) || [];\n        const label = \"\\u524D\\u7F6E\\uFF1A\" + item.dependencies.map((id) => {\n          var _a2, _b2, _c;\n          return ((_a2 = installed.find((p) => p.id === id)) == null ? void 0 : _a2.name) || ((_c = (_b2 = currentMarketState().catalog) == null ? void 0 : _b2.plugins.find((p) => p.id === id)) == null ? void 0 : _c.name) || id;\n        }).join(\"\\u3001\");\n        const dependency = el(\"div\", label, \"plugin-prerequisites\");\n        dependency.title = label;\n        card.append(dependency);\n      }\n    }\n    function pluginCards() {\n      var _a, _b;\n      const manager = getHandlers().manager;\n      const list = [...(manager == null ? void 0 : manager.list()) || []].sort(comparePluginOrder);\n      const state = currentMarketState();\n      const updates = new Map((state.catalog ? findPluginUpdates(list, state.catalog.plugins) : []).map((item) => [item.id, item]));\n      list.sort((a, b) => {\n        var _a2, _b2;\n        return Number(((_a2 = updates.get(b.id)) == null ? void 0 : _a2.status) === \"update\") - Number(((_b2 = updates.get(a.id)) == null ? void 0 : _b2.status) === \"update\") || comparePluginOrder(a, b);\n      });\n      content.append(el(\"h3\", \"\\u5DF2\\u5B89\\u88C5\\u63D2\\u4EF6\"));\n      if (manager == null ? void 0 : manager.initializing) {\n        content.append(el(\"p\", waitingMessage, \"notice\"));\n        return;\n      }\n      if (manager == null ? void 0 : manager.storageError) {\n        const error = el(\"p\", userErrorMessage(manager.storageError), \"notice error\");\n        error.setAttribute(\"role\", \"alert\");\n        content.append(error);\n        return;\n      }\n      if ((_a = manager == null ? void 0 : manager.loadIssues) == null ? void 0 : _a.size) {\n        const details = el(\"details\", void 0, \"plugin-error\"), summary = el(\"summary\");\n        summary.append(svgIcon(\"alert\"), el(\"span\", `${manager.loadIssues.size} \\u4E2A\\u63D2\\u4EF6\\u52A0\\u8F7D\\u5F02\\u5E38`));\n        const errors = [...manager.loadIssues].map(([id, issue]) => `${id}\\uFF1A${userErrorMessage(issue.message)}`);\n        details.append(summary, el(\"pre\", errors.join(\"\\n\")));\n        content.append(details, el(\"p\", \"\\u5DF2\\u4FDD\\u7559\\u5B89\\u88C5\\u8BB0\\u5F55\\u3002\\u8BF7\\u5237\\u65B0\\u6E38\\u620F\\u91CD\\u8BD5\\u3002\", \"notice\"));\n      } else if (!list.length) content.append(el(\"p\", \"\\u6682\\u65E0\\u5DF2\\u5B89\\u88C5\\u63D2\\u4EF6\\u3002\\u4ECE\\u4E0B\\u65B9\\u5E02\\u573A\\u5B89\\u88C5\\uFF0C\\u6216\\u5BFC\\u5165\\u63D2\\u4EF6\\u5305\\u6587\\u4EF6\\u3002\", \"muted\"));\n      for (const item of list) {\n        const update = updates.get(item.id);\n        const maintenance = { updating: \"\\u6B63\\u5728\\u66F4\\u65B0\", waiting: \"\\u7B49\\u5F85\\u524D\\u7F6E\\u66F4\\u65B0\", restarting: \"\\u6B63\\u5728\\u6062\\u590D\" }[item.maintenance];\n        const failed = !maintenance && (!!item.error || item.enabled && !item.active);\n        const card = el(\"section\", void 0, `card plugin-card${(update == null ? void 0 : update.status) === \"update\" ? \" has-update\" : \"\"}${failed ? \" has-error\" : \"\"}`);\n        card.dataset.pluginId = item.id;\n        if (maintenance) card.setAttribute(\"aria-busy\", \"true\");\n        pluginIdentity(card, item, (_b = update == null ? void 0 : update.entry) == null ? void 0 : _b.description);\n        const bottom = el(\"div\", void 0, \"plugin-bottom\");\n        const status = el(\"span\", maintenance || (failed ? \"\\u8FD0\\u884C\\u5F02\\u5E38\" : item.active ? \"\\u8FD0\\u884C\\u4E2D\" : \"\\u5DF2\\u505C\\u7528\"), `plugin-status ${maintenance ? \"\" : failed ? \"is-error\" : item.active ? \"is-running\" : \"\"}`);\n        status.title = `${status.textContent} \\xB7 ${item.source}`;\n        bottom.append(status);\n        if (update && update.status !== \"update\" && !failed) {\n          const label = update.status === \"current\" ? \"\\u5DF2\\u662F\\u5E02\\u573A\\u6700\\u65B0\\u6B63\\u5F0F\\u7248\" : update.status === \"newer\" ? `\\u5F53\\u524D\\u7248\\u672C\\u9AD8\\u4E8E\\u5E02\\u573A\\u6B63\\u5F0F\\u7248 ${update.entry.version}` : \"\\u5E02\\u573A\\u6682\\u65E0\\u6B64\\u63D2\\u4EF6\\u7684\\u6B63\\u5F0F\\u7248\";\n          const marker = el(\"span\", void 0, \"plugin-current\");\n          marker.title = label;\n          marker.setAttribute(\"aria-label\", label);\n          marker.append(svgIcon(update.status === \"current\" ? \"check\" : \"info\"), el(\"span\", label, \"sr-only\"));\n          bottom.append(marker);\n        }\n        const actions = el(\"div\", void 0, \"plugin-tools\");\n        actions.append(iconButton(item.enabled ? \"\\u505C\\u7528\" : \"\\u542F\\u7528\", item.enabled ? \"pause\" : \"play\", () => getHandlers().manager.enable(item.id, !item.enabled), item.enabled ? \"\" : \"is-enable\"), iconButton(\"\\u91CD\\u8F7D\", \"reload\", () => getHandlers().manager.reload(item.id)));\n        if (item.hasPrevious) actions.append(iconButton(\"\\u56DE\\u9000\", \"rollback\", () => getHandlers().manager.rollback(item.id)));\n        actions.append(iconButton(\"\\u5378\\u8F7D\", \"trash\", () => getHandlers().manager.uninstall(item.id), \"is-destructive\"));\n        if (maintenance || bulkBusy) for (const action of actions.children) action.disabled = true;\n        bottom.append(actions);\n        card.append(bottom);\n        if (failed) {\n          const details = el(\"details\", void 0, \"plugin-error\"), summary = el(\"summary\");\n          summary.append(svgIcon(\"alert\"), el(\"span\", \"\\u63D2\\u4EF6\\u8FD0\\u884C\\u5F02\\u5E38\"));\n          details.append(summary, el(\"pre\", userErrorMessage(item.error || \"\\u63D2\\u4EF6\\u672A\\u80FD\\u6FC0\\u6D3B\\uFF0C\\u8BF7\\u5C1D\\u8BD5\\u91CD\\u8F7D\\u3002\")));\n          card.append(details);\n        }\n        if ((update == null ? void 0 : update.status) === \"update\") {\n          const notice = el(\"div\", void 0, \"plugin-update\"), info = el(\"div\", void 0, \"plugin-update-info\");\n          info.append(svgIcon(\"update\"), el(\"span\", `\\u53D1\\u73B0\\u66F4\\u65B0\\uFF1A${item.version} \\u2192 ${update.entry.version}`));\n          const upgrade = button(`\\u66F4\\u65B0\\u81F3 ${update.entry.version}`, () => installEntry(update.entry, true));\n          upgrade.prepend(svgIcon(\"update\"));\n          upgrade.disabled = bulkBusy || installing.has(item.id) || !!maintenance;\n          notice.append(info, ...releaseNotesBlock(update.entry, true), upgrade);\n          card.append(notice);\n        } else card.append(...releaseNotesBlock(item));\n        renderDependencyPrompt(card, (update == null ? void 0 : update.entry) || item);\n        markSearchable(card, item);\n        content.append(card);\n      }\n    }\n    async function installEntry(entry, updateOnly = false, confirmed = false) {\n      var _a, _b;\n      const client = getHandlers().market();\n      if (bulkBusy || officialBusy || installing.has(entry.id)) return;\n      let dependencies;\n      try {\n        dependencies = planDependencies(entry, getHandlers().manager.list(), ((_a = currentMarketState().catalog) == null ? void 0 : _a.plugins) || []);\n      } catch (error) {\n        dependencyPrompts.set(entry.id, { entry, error: userErrorMessage(error), updateOnly });\n        render();\n        return;\n      }\n      const previous = dependencyPrompts.get(entry.id);\n      const signature = JSON.stringify(dependencies.map((item) => [item.id, item.version, item.sha256]));\n      if (dependencies.length && (!confirmed || (previous == null ? void 0 : previous.signature) !== signature || (previous == null ? void 0 : previous.client) !== client)) {\n        dependencyPrompts.set(entry.id, { entry, dependencies, signature, client, updateOnly });\n        render();\n        return;\n      }\n      dependencyPrompts.delete(entry.id);\n      const locked = [entry.id, ...dependencies.map((item) => item.id)];\n      if (locked.some((id) => installing.has(id))) throw new Error(\"\\u524D\\u7F6E\\u63D2\\u4EF6\\u6B63\\u5728\\u5B89\\u88C5\\uFF0C\\u8BF7\\u7A0D\\u540E\\u91CD\\u8BD5\\u3002\");\n      for (const id of locked) installing.add(id);\n      render();\n      try {\n        for (const dependency of dependencies) {\n          if (scope.closed) return;\n          if (getHandlers().market() !== client) throw new Error(\"\\u5E02\\u573A\\u5730\\u5740\\u5DF2\\u6539\\u53D8\\uFF0C\\u8BF7\\u91CD\\u65B0\\u68C0\\u6D4B\\u66F4\\u65B0\\u3002\");\n          if (getHandlers().manager.list().some((item) => item.id === dependency.id)) continue;\n          const dependencyPackage = await client.getPackage(dependency);\n          if (scope.closed) return;\n          if (getHandlers().market() !== client) throw new Error(\"\\u5E02\\u573A\\u5730\\u5740\\u5DF2\\u6539\\u53D8\\uFF0C\\u8BF7\\u91CD\\u65B0\\u68C0\\u6D4B\\u66F4\\u65B0\\u3002\");\n          await getHandlers().manager.install(dependencyPackage);\n        }\n        planDependencies(entry, getHandlers().manager.list(), ((_b = currentMarketState().catalog) == null ? void 0 : _b.plugins) || []);\n        const pkg = await client.getPackage(entry);\n        if (scope.closed) return;\n        if (getHandlers().market() !== client) throw new Error(\"\\u5E02\\u573A\\u5730\\u5740\\u5DF2\\u6539\\u53D8\\uFF0C\\u8BF7\\u91CD\\u65B0\\u68C0\\u6D4B\\u66F4\\u65B0\\u3002\");\n        if (updateOnly) {\n          const installed = getHandlers().manager.list().find((item) => item.id === entry.id);\n          if (!installed || compareVersions2(entry.version, installed.version) <= 0) throw new Error(\"\\u63D2\\u4EF6\\u5B89\\u88C5\\u72B6\\u6001\\u5DF2\\u6539\\u53D8\\uFF0C\\u8BF7\\u91CD\\u65B0\\u68C0\\u6D4B\\u66F4\\u65B0\\u3002\");\n        }\n        await getHandlers().manager.install(pkg, { updateOnly });\n        notify(`${entry.name} ${entry.version} \\u5DF2\\u5B89\\u88C5`);\n      } catch (error) {\n        if (!scope.closed) dependencyPrompts.set(entry.id, { entry, error: userErrorMessage(error), updateOnly });\n        throw error;\n      } finally {\n        for (const id of locked) installing.delete(id);\n        if (!scope.closed) render();\n      }\n    }\n    function renderDependencyPrompt(card, entry) {\n      const prompt = dependencyPrompts.get(entry.id);\n      if (!prompt || prompt.entry.version !== entry.version) return;\n      const box = el(\"div\", void 0, \"plugin-update\");\n      box.dataset.dependencyPrompt = entry.id;\n      box.setAttribute(\"role\", \"status\");\n      const message = el(\"div\", (prompt.error ? userErrorMessage(prompt.error) : \"\") || \"\\u9700\\u8981\\u5148\\u5B89\\u88C5\\u5E76\\u542F\\u7528\\uFF1A\" + prompt.dependencies.map((item) => `${item.name} ${item.version}`).join(\"\\u3001\") + \"\\u3002\\u662F\\u5426\\u7EE7\\u7EED\\uFF1F\");\n      message.style.overflowWrap = \"anywhere\";\n      box.append(message);\n      if (!prompt.error) box.append(button(\"\\u5B89\\u88C5\\u524D\\u7F6E\\u5E76\\u7EE7\\u7EED\", () => installEntry(entry, prompt.updateOnly, true)));\n      box.append(button(prompt.error ? \"\\u5173\\u95ED\\u63D0\\u793A\" : \"\\u53D6\\u6D88\", () => {\n        dependencyPrompts.delete(entry.id);\n        render();\n      }));\n      card.append(box);\n    }\n    async function fetchCatalog({ reuse = false } = {}) {\n      const state = currentMarketState();\n      if (!state.client) return;\n      if (state.loading) return state.loading;\n      if (reuse && state.catalog) return state.catalog;\n      const request2 = ++marketRequest;\n      state.error = \"\";\n      state.loading = (async () => {\n        try {\n          const catalog = await Promise.resolve().then(() => state.client.getCatalog());\n          if (scope.closed || request2 !== marketRequest || getHandlers().market() !== state.client) return;\n          state.catalog = catalog;\n          state.checkedAt = /* @__PURE__ */ new Date();\n          return catalog;\n        } catch (e) {\n          if (scope.closed || request2 !== marketRequest || getHandlers().market() !== state.client) return;\n          state.catalog = null;\n          state.checkedAt = null;\n          state.error = userErrorMessage(e);\n        } finally {\n          state.loading = null;\n          if (!scope.closed && request2 === marketRequest) render();\n        }\n      })();\n      render();\n      return state.loading;\n    }\n    async function updateAllPlugins(startup = false) {\n      const manager = getHandlers().manager, state = currentMarketState();\n      if (!state.client || manager.initializing || manager.storageError || bulkBusy || officialBusy || installing.size) return;\n      bulkBusy = true;\n      bulkStatus = \"\\u6B63\\u5728\\u68C0\\u6D4B\\u63D2\\u4EF6\\u66F4\\u65B0\\u2026\";\n      bulkFailures = [];\n      render();\n      const checkCurrent = () => {\n        if (scope.closed) throw new Error(\"\\u63D2\\u4EF6\\u66F4\\u65B0\\u5DF2\\u53D6\\u6D88\\u3002\");\n        if (getHandlers().market() !== state.client) throw new Error(\"\\u5E02\\u573A\\u5730\\u5740\\u5DF2\\u6539\\u53D8\\uFF0C\\u8BF7\\u91CD\\u65B0\\u68C0\\u6D4B\\u66F4\\u65B0\\u3002\");\n      };\n      try {\n        const catalog = await fetchCatalog({ reuse: startup });\n        checkCurrent();\n        if (!catalog) throw new Error(state.error || \"\\u672A\\u80FD\\u8BFB\\u53D6\\u63D2\\u4EF6\\u5E02\\u573A\\u76EE\\u5F55\\u3002\");\n        if (startup && settings.get(autoUpdateKey, true) !== true) {\n          bulkStatus = \"\";\n          return;\n        }\n        const result = await updateInstalledPlugins({\n          manager,\n          client: state.client,\n          catalog: catalog.plugins,\n          checkCurrent,\n          onProgress(index, total, name) {\n            bulkStatus = `\\u6B63\\u5728\\u66F4\\u65B0 ${index}/${total} \\xB7 ${name}`;\n            render();\n          }\n        });\n        bulkFailures = result.failures;\n        bulkStatus = result.updated || bulkFailures.length ? `\\u5DF2\\u66F4\\u65B0 ${result.updated} \\u4E2A\\u63D2\\u4EF6${bulkFailures.length ? `\\uFF0C${bulkFailures.length} \\u4E2A\\u5F85\\u5904\\u7406` : \"\"}` : startup ? \"\" : \"\\u6CA1\\u6709\\u53EF\\u66F4\\u65B0\\u7684\\u63D2\\u4EF6\";\n      } catch (error) {\n        bulkStatus = startup && state.error ? \"\" : userErrorMessage(error);\n      } finally {\n        bulkBusy = false;\n        if (!scope.closed) render();\n      }\n    }\n    function markSearchable(card, item) {\n      card.dataset.searchId = item.id;\n      card.dataset.searchText = [item.name, item.id, item.description].filter(Boolean).join(\" \").toLocaleLowerCase();\n    }\n    function filterPlugins() {\n      const onlyUninstalled = settings.get(\"marketOnlyUninstalled\", true) === true;\n      const terms = pluginSearch.trim().toLocaleLowerCase().split(/\\s+/);\n      const cards = [...content.querySelectorAll(\"[data-search-text]\")];\n      for (const card of cards) card.hidden = marketPluginId ? card.dataset.searchId !== marketPluginId : onlyUninstalled && card.dataset.catalogInstalled === \"true\" || !terms.every((term) => card.dataset.searchText.includes(term));\n      const empty = content.querySelector(\".plugin-search-empty\");\n      if (empty) empty.hidden = !pluginSearch.trim() || cards.some((card) => !card.hidden);\n      const filter = content.querySelector(\"[data-market-list-filter]\");\n      if (filter) filter.hidden = !!marketPluginId;\n      const missing = content.querySelector(\"[data-market-target-missing]\");\n      if (missing) missing.hidden = !marketPluginId;\n    }\n    function updateControls() {\n      var _a;\n      const state = currentMarketState();\n      const actions = el(\"div\", void 0, \"actions market-update-actions\");\n      const update = button(bulkBusy ? \"\\u6B63\\u5728\\u66F4\\u65B0\\u63D2\\u4EF6\\u2026\" : \"\\u4E00\\u952E\\u66F4\\u65B0\\u63D2\\u4EF6\", () => updateAllPlugins());\n      update.prepend(svgIcon(\"update\"));\n      update.disabled = !!((_a = getHandlers().manager) == null ? void 0 : _a.initializing) || !state.client || bulkBusy || officialBusy || !!installing.size;\n      const check = button(state.loading ? \"\\u6B63\\u5728\\u68C0\\u6D4B\\u66F4\\u65B0\\u2026\" : \"\\u68C0\\u6D4B\\u63D2\\u4EF6\\u66F4\\u65B0\", () => fetchCatalog());\n      check.disabled = !state.client || !!state.loading || bulkBusy;\n      actions.append(update, check);\n      content.append(actions);\n      const autoRow = el(\"label\", void 0, \"row market-auto-update\");\n      const auto = styleSwitch(el(\"input\"));\n      auto.type = \"checkbox\";\n      auto.checked = settings.get(autoUpdateKey, true) === true;\n      auto.addEventListener(\"change\", () => settings.set(autoUpdateKey, auto.checked));\n      autoRow.append(el(\"span\", \"\\u542F\\u52A8\\u65F6\\u81EA\\u52A8\\u66F4\\u65B0\\u63D2\\u4EF6\"), auto);\n      content.append(autoRow);\n      if (bulkStatus) {\n        const status = el(\"div\", bulkStatus, \"notice\");\n        status.setAttribute(\"role\", \"status\");\n        content.append(status);\n      }\n      if (bulkFailures.length) {\n        const details = el(\"details\", void 0, \"plugin-error\");\n        details.append(el(\"summary\", \"\\u67E5\\u770B\\u672A\\u66F4\\u65B0\\u7684\\u63D2\\u4EF6\"), el(\"pre\", bulkFailures.map(({ entry, error }) => `${entry.name} \\xB7 ${userErrorMessage(error)}`).join(\"\\n\")));\n        content.append(details);\n      }\n      const search = el(\"input\", void 0, \"plugin-search\");\n      search.type = \"search\";\n      search.placeholder = \"\\u641C\\u7D22\\u63D2\\u4EF6\\u540D\\u79F0\\u3001\\u7B80\\u4ECB\\u6216 ID\";\n      search.setAttribute(\"aria-label\", \"\\u641C\\u7D22\\u63D2\\u4EF6\");\n      search.value = pluginSearch;\n      search.addEventListener(\"input\", () => {\n        marketPluginId = \"\";\n        pluginSearch = search.value;\n        filterPlugins();\n      });\n      content.append(search);\n      const empty = el(\"div\", \"\\u6CA1\\u6709\\u5339\\u914D\\u7684\\u63D2\\u4EF6\", \"notice plugin-search-empty\");\n      empty.setAttribute(\"role\", \"status\");\n      empty.hidden = true;\n      content.append(empty);\n      if (!state.client) content.append(el(\"div\", \"\\u5E02\\u573A\\u8FDE\\u63A5\\u5DF2\\u5173\\u95ED\\uFF0C\\u53EF\\u5728\\u8BBE\\u7F6E\\u4E2D\\u9009\\u62E9\\u672C\\u673A\\u6216\\u81EA\\u5B9A\\u4E49\\u5730\\u5740\\u3002\", \"notice\"));\n      else if (state.error) content.append(el(\"div\", `\\u68C0\\u6D4B\\u5931\\u8D25\\uFF1A${state.error}`, \"notice error\"));\n      else if (state.catalog) {\n        const results = findPluginUpdates(getHandlers().manager.list(), state.catalog.plugins);\n        const count = results.filter((item) => item.status === \"update\").length;\n        content.append(el(\"div\", `\\u4E0A\\u6B21\\u68C0\\u6D4B ${state.checkedAt.toLocaleTimeString()} \\xB7 ${count ? `${count} \\u4E2A\\u63D2\\u4EF6\\u53EF\\u66F4\\u65B0` : \"\\u672A\\u53D1\\u73B0\\u53EF\\u66F4\\u65B0\\u7684\\u6B63\\u5F0F\\u7248\"}${results.some((item) => item.status === \"unavailable\") ? \"\\uFF08\\u90E8\\u5206\\u63D2\\u4EF6\\u6682\\u65E0\\u6B63\\u5F0F\\u7248\\uFF09\" : \"\"}`, `notice update-summary${count ? \" has-update\" : \"\"}`));\n      } else content.append(el(\"div\", \"\\u70B9\\u51FB\\u68C0\\u6D4B\\uFF0C\\u6BD4\\u8F83\\u5DF2\\u5B89\\u88C5\\u63D2\\u4EF6\\u4E0E\\u5E02\\u573A\\u6700\\u65B0\\u7248\\u672C\\u3002\", \"notice\"));\n    }\n    function catalogCards(container) {\n      var _a, _b, _c, _d;\n      const state = currentMarketState();\n      if (!state.client) {\n        container.append(el(\"div\", \"\\u79BB\\u7EBF\\u6A21\\u5F0F\\uFF1A\\u53EF\\u5BFC\\u5165\\u63D2\\u4EF6\\u5305\\u6587\\u4EF6\\uFF0C\\u5DF2\\u5B89\\u88C5\\u63D2\\u4EF6\\u7167\\u5E38\\u8FD0\\u884C\\u3002\", \"notice\"));\n        return;\n      }\n      if (state.loading) {\n        container.append(el(\"div\", \"\\u6B63\\u5728\\u8BFB\\u53D6\\u63D2\\u4EF6\\u76EE\\u5F55\\u2026\", \"notice\"));\n        return;\n      }\n      if (state.error) {\n        container.append(el(\"div\", DEVELOPMENT ? \"\\u8BF7\\u68C0\\u67E5\\u76EE\\u5F55\\u5730\\u5740\\u3001\\u7F51\\u7EDC\\u4E0E\\u8DE8\\u57DF\\u6743\\u9650\\u3002\" : \"\\u8BF7\\u68C0\\u67E5\\u7F51\\u7EDC\\u540E\\u91CD\\u8BD5\\uFF0C\\u5DF2\\u5B89\\u88C5\\u63D2\\u4EF6\\u53EF\\u7EE7\\u7EED\\u4F7F\\u7528\\u3002\", \"muted\"));\n        return;\n      }\n      if (!state.catalog) {\n        container.append(el(\"div\", \"\\u70B9\\u51FB\\u8FDE\\u63A5\\u540E\\u8BFB\\u53D6\\u9759\\u6001\\u76EE\\u5F55\\u3002\\u76EE\\u5F55\\u79BB\\u7EBF\\u4E0D\\u4F1A\\u505C\\u6B62\\u5DF2\\u5B89\\u88C5\\u63D2\\u4EF6\\u3002\", \"notice\"));\n        return;\n      }\n      const onlyUninstalled = settings.get(\"marketOnlyUninstalled\", true) === true;\n      const installed = new Map((((_a = getHandlers().manager) == null ? void 0 : _a.list()) || []).map((item) => [item.id, item]));\n      const loadIssues = (_b = getHandlers().manager) == null ? void 0 : _b.loadIssues, bundleIssues = (_c = getHandlers().manager) == null ? void 0 : _c.bundledInstallIssues;\n      const filter = el(\"label\", void 0, \"row\");\n      filter.dataset.marketListFilter = \"\";\n      const toggle = styleSwitch(el(\"input\"));\n      toggle.type = \"checkbox\";\n      toggle.checked = onlyUninstalled;\n      toggle.addEventListener(\"change\", () => {\n        settings.set(\"marketOnlyUninstalled\", onlyUninstalled);\n        render();\n      });\n      filter.append(el(\"span\", \"\\u53EA\\u663E\\u793A\\u672A\\u5B89\\u88C5\"), toggle);\n      container.append(filter);\n      const count = state.catalog.plugins.filter((entry) => !onlyUninstalled || !installed.has(entry.id) && !(loadIssues == null ? void 0 : loadIssues.has(entry.id))).length;\n      container.append(el(\"div\", `${count} \\u4E2A${onlyUninstalled ? \"\\u672A\\u5B89\\u88C5\" : \"\\u53EF\\u7528\"}\\u53D1\\u5E03\\u5305`, \"muted\"));\n      if (!count && !marketPluginId) container.append(el(\"div\", \"\\u76EE\\u5F55\\u4E2D\\u7684\\u63D2\\u4EF6\\u5747\\u5DF2\\u5B89\\u88C5\", \"notice\"));\n      if (marketPluginId && !state.catalog.plugins.some((entry) => entry.id === marketPluginId)) {\n        const missing = el(\"div\", \"\\u5F53\\u524D\\u5E02\\u573A\\u6682\\u65E0\\u6B64\\u63D2\\u4EF6\\u3002\", \"notice\");\n        missing.dataset.marketTargetMissing = \"\";\n        container.append(missing);\n      }\n      for (const entry of [...state.catalog.plugins].sort(comparePluginOrder)) {\n        const card = el(\"section\", void 0, \"card plugin-card\");\n        pluginIdentity(card, entry);\n        card.dataset.catalogKey = JSON.stringify([entry.id, entry.version]);\n        const current = installed.get(entry.id), same = (current == null ? void 0 : current.version) === entry.version;\n        const unavailable = (loadIssues == null ? void 0 : loadIssues.has(entry.id)) || (bundleIssues == null ? void 0 : bundleIssues.has(entry.id)) || !!(current == null ? void 0 : current.error) && !current.maintenance;\n        card.dataset.catalogInstalled = String(!!current || !!unavailable);\n        const bottom = el(\"div\", void 0, \"plugin-bottom\");\n        const status = el(\"span\", unavailable ? \"\\u5B89\\u88C5\\u6216\\u52A0\\u8F7D\\u5F02\\u5E38\" : current ? `\\u5DF2\\u5B89\\u88C5${same ? \"\\u6B64\\u7248\\u672C\" : \" \" + current.version}` : \"\\u672A\\u5B89\\u88C5\", \"plugin-status\");\n        status.title = status.textContent;\n        status.style.whiteSpace = \"normal\";\n        bottom.append(status);\n        const busy = installing.has(entry.id);\n        const install = button(busy ? \"\\u6B63\\u5728\\u5B89\\u88C5\\u2026\" : same && !unavailable ? \"\\u5DF2\\u5B89\\u88C5\" : current || unavailable ? \"\\u91CD\\u65B0\\u5B89\\u88C5\" : \"\\u5B89\\u88C5\\u6B64\\u7248\\u672C\", () => installEntry(entry));\n        install.disabled = !!((_d = getHandlers().manager) == null ? void 0 : _d.initializing) || bulkBusy || officialBusy || busy || same && !unavailable;\n        install.style.marginLeft = \"auto\";\n        install.style.flexShrink = \"0\";\n        if (busy) card.setAttribute(\"aria-busy\", \"true\");\n        bottom.append(install);\n        card.append(bottom, ...releaseNotesBlock(entry));\n        renderDependencyPrompt(card, entry);\n        markSearchable(card, entry);\n        container.append(card);\n      }\n    }\n    async function completeOfficialPlugins() {\n      var _a, _b;\n      if (bulkBusy || officialBusy || installing.size) return;\n      const client = getHandlers().market();\n      officialBusy = true;\n      officialStatus = \"\\u6B63\\u5728\\u51C6\\u5907\\u5B98\\u65B9\\u63D2\\u4EF6\\u5957\\u88C5\\u2026\";\n      render();\n      let completed = 0;\n      try {\n        const catalog = await client.getCatalog();\n        const manager = getHandlers().manager, installed = manager.list();\n        const saved = [...((_a = manager.loadIssues) == null ? void 0 : _a.keys()) || []].filter((id) => !installed.some((item) => item.id === id));\n        const { packages: plan, pending } = planOfficialPlugins([...installed, ...saved.map((id) => ({ id, name: id, enabled: false, active: false }))], catalog.plugins, (_b = catalog.core) == null ? void 0 : _b.version);\n        for (const entry of plan) {\n          if (scope.closed) return;\n          if (getHandlers().market() !== client) throw new Error(\"\\u5E02\\u573A\\u5730\\u5740\\u5DF2\\u6539\\u53D8\\uFF0C\\u8BF7\\u91CD\\u65B0\\u8FDE\\u63A5\\u540E\\u91CD\\u8BD5\\u3002\");\n          if (getHandlers().manager.list().some((item) => item.id === entry.id)) continue;\n          officialStatus = `\\u6B63\\u5728\\u5B89\\u88C5 ${completed + 1}/${plan.length}\\uFF1A${entry.name}`;\n          render();\n          planDependencies(entry, getHandlers().manager.list(), catalog.plugins);\n          const pkg = await client.getPackage(entry);\n          if (scope.closed) return;\n          if (getHandlers().market() !== client) throw new Error(\"\\u5E02\\u573A\\u5730\\u5740\\u5DF2\\u6539\\u53D8\\uFF0C\\u8BF7\\u91CD\\u65B0\\u8FDE\\u63A5\\u540E\\u91CD\\u8BD5\\u3002\");\n          if (!getHandlers().manager.list().some((item) => item.id === entry.id)) {\n            planDependencies(entry, getHandlers().manager.list(), catalog.plugins);\n            await getHandlers().manager.install(pkg);\n            completed++;\n          }\n        }\n        officialStatus = pending.length ? `\\u5DF2\\u8865\\u9F50 ${completed} \\u4E2A\\u5B98\\u65B9\\u63D2\\u4EF6\\uFF1B\\u5E02\\u573A\\u5C1A\\u672A\\u540C\\u6B65 ${pending.length} \\u4E2A\\u65B0\\u4E0A\\u67B6\\u63D2\\u4EF6\\uFF0C\\u8BF7\\u7A0D\\u540E\\u5237\\u65B0\\u518D\\u8BD5\\u3002` : completed ? `\\u5DF2\\u8865\\u9F50 ${completed} \\u4E2A\\u5B98\\u65B9\\u63D2\\u4EF6` : \"\\u5B98\\u65B9\\u63D2\\u4EF6\\u5DF2\\u9F50\\u5168\";\n      } catch (error) {\n        officialStatus = `\\u5DF2\\u5B89\\u88C5 ${completed} \\u4E2A\\uFF0C\\u8865\\u9F50\\u672A\\u5B8C\\u6210\\uFF1A${userErrorMessage(error)}`;\n      } finally {\n        officialBusy = false;\n        if (!scope.closed) render();\n      }\n    }\n    function renderMarket() {\n      var _a, _b, _c, _d, _e, _f, _g;\n      const manager = getHandlers().manager;\n      if ((manager == null ? void 0 : manager.storageError) || (manager == null ? void 0 : manager.initializing) && !browseWhileLoading) {\n        pluginCards();\n        return;\n      }\n      const pack = el(\"section\", void 0, \"card\");\n      pack.append(el(\"strong\", \"\\u5B98\\u65B9\\u63D2\\u4EF6\\u5957\\u88C5\"), el(\"div\", `\\u4E00\\u952E\\u8865\\u9F50 ${officialPluginIds.length} \\u4E2A\\u5B98\\u65B9\\u63D2\\u4EF6\\uFF1B\\u4FDD\\u7559\\u5DF2\\u6709\\u7248\\u672C\\u3001\\u8BBE\\u7F6E\\u548C\\u505C\\u7528\\u72B6\\u6001\\u3002`, \"notice\"));\n      const packActions = el(\"div\", void 0, \"actions\");\n      const complete = button(officialBusy ? \"\\u6B63\\u5728\\u8865\\u9F50\\u2026\" : \"\\u4E00\\u952E\\u8865\\u9F50\\u5B98\\u65B9\\u63D2\\u4EF6\", completeOfficialPlugins);\n      complete.disabled = !!(manager == null ? void 0 : manager.initializing) || bulkBusy || officialBusy || !!installing.size || !currentMarketState().client;\n      packActions.append(complete);\n      pack.append(packActions);\n      if (officialStatus) {\n        const status = el(\"div\", officialStatus, \"notice\");\n        status.setAttribute(\"role\", \"status\");\n        pack.append(status);\n      }\n      content.append(pack);\n      updateControls();\n      pluginCards();\n      content.append(el(\"h3\", \"\\u63D2\\u4EF6\\u76EE\\u5F55\"));\n      const catalog = el(\"div\");\n      const actions = el(\"div\", void 0, \"actions\");\n      const refresh = button(\"\\u8FDE\\u63A5 / \\u5237\\u65B0\\u5E02\\u573A\", () => fetchCatalog());\n      refresh.disabled = bulkBusy || !currentMarketState().client || !!currentMarketState().loading;\n      const importPackage = button(\"\\u5BFC\\u5165\\u63D2\\u4EF6\\u5305\", () => {\n        const file = doc.createElement(\"input\");\n        file.type = \"file\";\n        file.accept = \".json\";\n        file.onchange = async () => {\n          try {\n            if (!file.files[0]) return;\n            if (bulkBusy) throw new Error(\"\\u8BF7\\u7B49\\u5F85\\u63D2\\u4EF6\\u66F4\\u65B0\\u5B8C\\u6210\\u3002\");\n            await getHandlers().manager.install(JSON.parse(await file.files[0].text()));\n            notify(\"\\u63D2\\u4EF6\\u5305\\u5DF2\\u5B89\\u88C5\");\n          } catch (e) {\n            notify(userErrorMessage(e));\n          }\n        };\n        file.click();\n      });\n      importPackage.disabled = !!(manager == null ? void 0 : manager.initializing) || bulkBusy;\n      actions.append(refresh, importPackage);\n      if (((_b = (_a = getHandlers().manager) == null ? void 0 : _a.builtins) == null ? void 0 : _b.has(\"cards\")) && !getHandlers().manager.list().some((p) => p.id === \"cards\")) {\n        const restore = button(\"\\u6062\\u590D\\u5185\\u7F6E\\u5361\\u724C\", () => getHandlers().manager.restoreBuiltin(\"cards\"));\n        restore.disabled = bulkBusy;\n        actions.append(restore);\n      }\n      if (DEVELOPMENT) content.append(el(\"div\", ((_e = (_d = (_c = getHandlers()).market) == null ? void 0 : _d.call(_c)) == null ? void 0 : _e.baseUrl) || \"\\u79BB\\u7EBF \\xB7 \\u672A\\u8FDE\\u63A5\\u5E02\\u573A\", \"muted\"));\n      else if ((_g = (_f = getHandlers()).market) == null ? void 0 : _g.call(_f)) content.append(el(\"div\", \"\\u4E0B\\u8F7D\\u6765\\u6E90\\uFF1A\" + marketServerLabel(getHandlers().market().baseUrl), \"muted\"));\n      content.append(actions, catalog);\n      catalogCards(catalog);\n    }\n    return {\n      currentMarketState,\n      fetchCatalog,\n      filterPlugins,\n      pluginIdentity,\n      renderMarket,\n      selectPlugin(id) {\n        marketPluginId = pluginSearch = id;\n      },\n      isSelected(id) {\n        return marketPluginId === id;\n      },\n      start() {\n        const manager = getHandlers().manager;\n        if (settings.get(autoUpdateKey, true) === true && manager.list().length && !manager.storageError) return updateAllPlugins(true);\n        return fetchCatalog({ reuse: true });\n      }\n    };\n  }\n\n  // microclient/tools-shell.js\n  var styles = `\n:host{--sgs-bg:#231e16;--sgs-surface:#2d261b;--sgs-raised:#3a3020;--sgs-text:#f3e5c6;--sgs-muted:#c4b391;--sgs-accent:#edc577;--sgs-border:#675535;--sgs-danger:#ff9b8a;--sgs-font:\"Microsoft YaHei\",sans-serif;display:flex;gap:4px;color:var(--sgs-text);font:12px/1.55 var(--sgs-font);color-scheme:dark}\n*{box-sizing:border-box}[hidden]{display:none!important}\nbutton,input{font:inherit;color:inherit}button{border:1px solid var(--sgs-border);border-radius:6px;background:linear-gradient(var(--sgs-raised),var(--sgs-surface));cursor:pointer;padding:4px 8px;white-space:nowrap;min-height:28px}\nbutton:hover:not(:disabled),button[aria-expanded=true]{border-color:var(--sgs-accent);color:var(--sgs-accent)}button:disabled{cursor:default;opacity:.52}button:focus,input:focus,summary:focus{outline:2px solid var(--sgs-accent);outline-offset:2px}\n.trigger{display:flex;align-items:center;gap:4px;padding:0 6px;position:relative;min-height:24px;height:24px}.trigger .ui-icon{width:14px;height:14px}.trigger[data-badge]::after{content:'';width:5px;height:5px;background:var(--sgs-accent);border-radius:50%;position:absolute;right:2px;top:2px}.trigger[data-badge=error]::after{background:var(--sgs-danger)}\n:host-context(html[data-sgs-footer-collapse~=labels]) .trigger span{display:none}\n:host-context(html[data-sgs-footer-collapse~=labels]) .trigger{justify-content:center;width:26px;padding:0}\n.shade{position:fixed;top:30px;right:0;bottom:48px;left:0;z-index:9800}.panel{position:fixed;right:8px;bottom:49px;width:min(380px,calc(100vw - 16px));max-height:calc(100vh - 86px);z-index:9801;display:flex;flex-direction:column;border:1px solid var(--sgs-border);border-radius:10px;background:var(--sgs-bg);box-shadow:0 14px 40px #0009;overflow:hidden}\n.panel header{display:flex;align-items:center;justify-content:space-between;padding:9px 12px;border-bottom:1px solid var(--sgs-border);font-size:14px}.panel header button{min-height:24px;min-width:24px;padding:0;background:none;border-color:transparent;font-size:18px;line-height:1}\n.panel header,.message{flex:none}.content{padding:12px;overflow:auto;min-height:0}.content::-webkit-scrollbar{width:6px}.content::-webkit-scrollbar-thumb{border-radius:4px;background:var(--sgs-border)}\n.notice,.muted{font-size:11px;color:var(--sgs-muted);overflow-wrap:anywhere}.notice{padding:5px 0}.error{color:var(--sgs-danger)}.message{padding:6px 12px;background:var(--sgs-raised);overflow-wrap:anywhere;white-space:pre-wrap}\n.card{padding:10px;margin:0 0 8px;border:1px solid var(--sgs-border);border-radius:8px;background:var(--sgs-surface)}\nh3{font-size:13px;margin:13px 0 6px}p{margin:5px 0 8px}.actions{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.row{display:flex;gap:9px;justify-content:space-between;align-items:center;margin:10px 0}\n.plugin-search{border:1px solid var(--sgs-border);border-radius:6px}.plugin-update{background:#3b2e1b}.plugin-error{background:#392520}.plugin-update button{color:#231e16}.ui-icon{width:16px;height:16px;flex:none;vertical-align:middle}.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}.sgs-help-tip [role=tooltip]{z-index:10}\n${CONTROL_STYLES}${MARKET_STYLES}${FEEDBACK_STYLES}\n`;\n  function mountTools(slot, win, doc, request2) {\n    if (slot.querySelector(\"#sgs-toolbox-desktop-tools\")) return;\n    const host = doc.createElement(\"div\");\n    host.id = \"sgs-toolbox-desktop-tools\";\n    const root = host.attachShadow({ mode: \"open\" });\n    root.innerHTML = `<style>${styles}</style>\n    <button class=\"trigger\" data-open=\"market\" aria-expanded=\"false\" aria-controls=\"sgs-desktop-tools-panel\"><span>\\u63D2\\u4EF6\\u5E02\\u573A</span></button>\n    <button class=\"trigger\" data-open=\"feedback\" aria-expanded=\"false\" aria-controls=\"sgs-desktop-tools-panel\"><span>\\u5DE5\\u5177\\u7BB1\\u53CD\\u9988</span></button>\n    <div class=\"shade\" hidden></div>\n    <section id=\"sgs-desktop-tools-panel\" class=\"panel\" aria-labelledby=\"sgs-desktop-tools-title\" hidden>\n      <header><strong id=\"sgs-desktop-tools-title\"></strong><button type=\"button\" aria-label=\"\\u5173\\u95ED\\u9762\\u677F\" title=\"\\u5173\\u95ED\\u9762\\u677F\">\\xD7</button></header>\n      <div class=\"message\" role=\"status\" hidden></div><div class=\"content\"></div>\n    </section>`;\n    slot.prepend(host);\n    const find = (selector) => root.querySelector(selector);\n    const marketButton = find(\"[data-open=market]\"), feedbackButton = find(\"[data-open=feedback]\");\n    const panel = find(\".panel\"), shade = find(\".shade\"), body = find(\".content\"), message = find(\".message\");\n    const el = (tag, text2, cls) => {\n      const node = doc.createElement(tag);\n      if (text2 !== void 0) node.textContent = text2;\n      if (cls) node.className = cls;\n      return node;\n    };\n    const svgIcon = (name) => createIcon(doc, name, \"ui-icon\");\n    marketButton.prepend(svgIcon(\"package\"));\n    feedbackButton.prepend(svgIcon({ paths: [\"M20 16h-8l-5 4v-4H4V4h16z\", \"M8 8h8M8 12h6\"] }));\n    const call = async (data) => {\n      try {\n        return await request2(data);\n      } catch (error) {\n        throw new Error(String((error == null ? void 0 : error.message) || error).replace(/^Error invoking remote method 'sgs-toolbox:channel-shell:v1': (?:Error: )?/, \"\"));\n      }\n    };\n    const client = new PublicMarketClient(async (url, options) => {\n      const text2 = await call({ action: \"desktop:market\", url, probe: probing });\n      if (options.signal.aborted) throw new Error(\"\\u63D2\\u4EF6\\u5E02\\u573A\\u8BF7\\u6C42\\u5DF2\\u8D85\\u65F6\");\n      return new win.Response(text2);\n    }, { mirror: UPDATE_MIRROR && UPDATE_MIRROR + \"/plugins\" });\n    let probing = false, marketStarted = false;\n    function startMarket() {\n      if (marketStarted) return;\n      marketStarted = probing = true;\n      void client.start().finally(() => {\n        probing = false;\n      });\n    }\n    const post = (path, data) => call({ action: \"desktop:feedback\", path, data });\n    const contexts = /* @__PURE__ */ new Map();\n    let page = \"\", current, refreshing, refreshAgain, noticeTimer;\n    let startupUpdates = Promise.resolve();\n    const notify = (text2) => {\n      clearTimeout(noticeTimer);\n      message.textContent = text2;\n      message.hidden = false;\n      noticeTimer = setTimeout(() => {\n        message.hidden = true;\n      }, 4500);\n    };\n    function makeContext(tabId, initial) {\n      const scope = new ResourceScope();\n      const marketBody = el(\"div\"), feedbackBody = el(\"div\");\n      const prefsPending = /* @__PURE__ */ new Map(), waitingPreferences = {};\n      const { sequence = 0, ...firstState } = initial || {};\n      let latest = sequence;\n      const context = { scope, state: initial ? firstState : null, marketBody, feedbackBody };\n      const redraw = () => {\n        if (current === context) render();\n      };\n      const run = (operation, ...args) => {\n        if (scope.closed || !(initial == null ? void 0 : initial.session)) return Promise.reject(new Error(\"\\u6E38\\u620F\\u9875\\u5C1A\\u672A\\u5C31\\u7EEA\\uFF0C\\u8BF7\\u7A0D\\u540E\\u91CD\\u8BD5\\u3002\"));\n        return call({ action: \"desktop:guest\", operation, tabId, session: initial.session, args });\n      };\n      const mutate = async (operation, ...args) => {\n        var _a;\n        await run(operation, ...args);\n        const snapshot = await call({ action: \"desktop:guest\", operation: \"snapshot\", tabId });\n        if (((_a = snapshot.state) == null ? void 0 : _a.session) !== initial.session) throw new Error(\"\\u6E38\\u620F\\u9875\\u5DF2\\u5207\\u6362\\uFF0C\\u8BF7\\u91CD\\u8BD5\\u3002\");\n        context.update(snapshot.state);\n      };\n      const button = (label, fn) => {\n        const node = el(\"button\", label);\n        node.type = \"button\";\n        node.addEventListener(\"click\", async () => {\n          node.disabled = true;\n          try {\n            await fn();\n          } catch (error) {\n            if (current === context) notify(userErrorMessage(error));\n          } finally {\n            node.disabled = false;\n          }\n        });\n        return node;\n      };\n      const iconButton = (label, icon2, fn, cls = \"\") => {\n        const node = button(\"\", fn);\n        node.className = cls;\n        node.title = label;\n        node.setAttribute(\"aria-label\", label);\n        node.append(svgIcon(icon2));\n        return node;\n      };\n      const settings = {\n        get: (key, fallback) => {\n          var _a;\n          return (((_a = context.state) == null ? void 0 : _a.preferences) || waitingPreferences)[key] ?? fallback;\n        },\n        set(key, value) {\n          var _a;\n          const preference = ((_a = context.state) == null ? void 0 : _a.preferences) || waitingPreferences;\n          const previous = preference[key];\n          preference[key] = value;\n          if (!context.state) return;\n          const write = run(\"preference\", key, value);\n          prefsPending.set(key, write);\n          void write.catch((error) => {\n            var _a2;\n            if (prefsPending.get(key) !== write) return;\n            if (((_a2 = context.state) == null ? void 0 : _a2.preferences[key]) === value) context.state.preferences[key] = previous;\n            if (current === context) notify(userErrorMessage(error));\n          }).finally(() => {\n            if (prefsPending.get(key) === write) {\n              prefsPending.delete(key);\n              redraw();\n            }\n          });\n        }\n      };\n      const manager = {\n        list: () => {\n          var _a;\n          return ((_a = context.state) == null ? void 0 : _a.plugins) || [];\n        },\n        get initializing() {\n          return !context.state;\n        },\n        get storageError() {\n          var _a;\n          return (_a = context.state) == null ? void 0 : _a.storageError;\n        },\n        get loadIssues() {\n          var _a;\n          return new Map((_a = context.state) == null ? void 0 : _a.issues);\n        },\n        get bundledInstallIssues() {\n          var _a;\n          return new Set((_a = context.state) == null ? void 0 : _a.bundledIssues);\n        },\n        get builtins() {\n          var _a;\n          return new Set((_a = context.state) == null ? void 0 : _a.builtins);\n        },\n        install: (pkg, { updateOnly = false } = {}) => mutate(\"install\", pkg, updateOnly)\n      };\n      for (const operation of [\"enable\", \"reload\", \"rollback\", \"uninstall\", \"restoreBuiltin\"]) {\n        manager[operation] = (...args) => mutate(operation, ...args);\n      }\n      const handlers = { market: () => client, manager };\n      context.market = createPluginMarket({\n        doc,\n        content: marketBody,\n        settings,\n        scope,\n        getHandlers: () => handlers,\n        render: redraw,\n        notify: (text2) => {\n          if (current === context) notify(text2);\n        },\n        el,\n        button,\n        svgIcon,\n        iconButton,\n        browseWhileLoading: true,\n        waitingMessage: \"\\u6E38\\u620F\\u9875\\u5C31\\u7EEA\\u540E\\u53EF\\u5B89\\u88C5\\u548C\\u7BA1\\u7406\\u63D2\\u4EF6\\u3002\"\n      });\n      context.renderMarket = () => {\n        const search = marketBody.querySelector(\"input[type=search]\");\n        const selection = search && search === root.activeElement && [search.selectionStart, search.selectionEnd];\n        const scroll = body.scrollTop;\n        marketBody.textContent = \"\";\n        context.market.renderMarket();\n        context.market.filterPlugins();\n        body.scrollTop = scroll;\n        if (selection) {\n          const field = marketBody.querySelector(\"input[type=search]\");\n          field == null ? void 0 : field.focus({ preventScroll: true });\n          field == null ? void 0 : field.setSelectionRange(...selection);\n        }\n      };\n      const getAccount = () => {\n        var _a;\n        return ((_a = context.state) == null ? void 0 : _a.account) || {};\n      };\n      const inbox = createFeedbackInbox({\n        win,\n        scope,\n        getAccount,\n        post,\n        storage: { get: (...args) => run(\"mail-read\", ...args), set: (...args) => run(\"mail-write\", ...args) },\n        onChange(entry) {\n          context.unread = entry.unread;\n          replies.update(entry);\n          updateBadges();\n        },\n        onUnread() {\n        }\n      });\n      const replies = createFeedbackReplies(doc, scope, inbox);\n      const form = createFeedbackForm(win, doc, scope, getAccount, inbox.tokenFor, {\n        version: () => initial.version,\n        async post(path, data) {\n          const account = data.userId || \"\";\n          await run(\"mail-read\", `token:${account || \"guest\"}`, null, account);\n          return post(path, data);\n        }\n      });\n      if (initial) feedbackBody.append(replies.root, form);\n      else feedbackBody.append(el(\"p\", \"\\u6E38\\u620F\\u9875\\u5C31\\u7EEA\\u540E\\u53EF\\u63D0\\u4EA4\\u53CD\\u9988\\u5E76\\u67E5\\u770B\\u56DE\\u590D\\u3002\", \"notice\"));\n      context.focusFeedback = () => {\n        if (context.unread) replies.reveal();\n        else if (initial) form.elements.message.focus({ preventScroll: true });\n        else find(\"header button\").focus();\n      };\n      context.update = ({ sequence: incoming, ...state }) => {\n        if (incoming <= latest) return;\n        latest = incoming;\n        for (const key of prefsPending.keys()) state.preferences[key] = context.state.preferences[key];\n        if (JSON.stringify(context.state) === JSON.stringify(state)) return;\n        context.state = state;\n        inbox.check();\n        redraw();\n      };\n      if (initial) inbox.check();\n      return context;\n    }\n    function updateBadges() {\n      var _a;\n      const catalog = current == null ? void 0 : current.market.currentMarketState().catalog;\n      const upgrades = catalog ? findPluginUpdates(((_a = current.state) == null ? void 0 : _a.plugins) || [], catalog.plugins).filter((item) => item.status === \"update\").length : 0;\n      const failed = (current == null ? void 0 : current.state) && (current.state.storageError || current.state.issues.length || current.state.bundledIssues.length || current.state.plugins.some((item) => !item.maintenance && (item.error || item.enabled && !item.active)));\n      const marketLabel = failed ? \"\\u63D2\\u4EF6\\u5E02\\u573A\\uFF0C\\u6709\\u63D2\\u4EF6\\u5F02\\u5E38\" : upgrades ? `\\u63D2\\u4EF6\\u5E02\\u573A\\uFF0C${upgrades} \\u4E2A\\u63D2\\u4EF6\\u53EF\\u66F4\\u65B0` : \"\\u63D2\\u4EF6\\u5E02\\u573A\";\n      const feedbackLabel = (current == null ? void 0 : current.unread) ? \"\\u5DE5\\u5177\\u7BB1\\u53CD\\u9988\\uFF0C\\u6709\\u65B0\\u56DE\\u590D\" : \"\\u5DE5\\u5177\\u7BB1\\u53CD\\u9988\";\n      for (const [trigger, label, badge] of [[marketButton, marketLabel, failed ? \"error\" : upgrades], [feedbackButton, feedbackLabel, current == null ? void 0 : current.unread]]) {\n        trigger.title = label;\n        trigger.setAttribute(\"aria-label\", label);\n        if (badge) trigger.dataset.badge = badge === \"error\" ? \"error\" : \"\";\n        else delete trigger.dataset.badge;\n      }\n    }\n    function render() {\n      updateBadges();\n      if (!page || !current) return;\n      const node = page === \"market\" ? current.marketBody : current.feedbackBody;\n      if (body.firstChild !== node) {\n        body.textContent = \"\";\n        body.append(node);\n      }\n      if (page === \"market\") current.renderMarket();\n    }\n    const waiting = makeContext(null, null);\n    current = waiting;\n    function refresh() {\n      if (refreshing) {\n        refreshAgain = true;\n        return refreshing;\n      }\n      refreshing = (async () => {\n        try {\n          const { tabId, state } = await call({ action: \"desktop:guest\", operation: \"snapshot\" });\n          if (refreshAgain) return;\n          let next = contexts.get(tabId);\n          if ((next == null ? void 0 : next.state.session) !== (state == null ? void 0 : state.session)) {\n            next == null ? void 0 : next.scope.dispose();\n            contexts.delete(tabId);\n            next = null;\n          }\n          if (state && !next) {\n            next = makeContext(tabId, state);\n            contexts.set(tabId, next);\n            const context = next;\n            startMarket();\n            startupUpdates = startupUpdates.catch(() => {\n            }).then(() => {\n              if (!context.scope.closed) return context.market.start();\n            });\n          } else if (state) next.update(state);\n          next ||= waiting;\n          if (current !== next) {\n            current = next;\n            message.hidden = true;\n            render();\n            if (page === \"market\") void current.market.fetchCatalog({ reuse: true });\n          }\n        } catch (error) {\n          if (current !== waiting) {\n            current = waiting;\n            render();\n          }\n          if (page) notify(userErrorMessage(error));\n        }\n      })().finally(() => {\n        refreshing = null;\n        if (refreshAgain) {\n          refreshAgain = false;\n          void refresh();\n        }\n      });\n      return refreshing;\n    }\n    function close(focus) {\n      if (!page) return;\n      if (focus) (page === \"market\" ? marketButton : feedbackButton).focus();\n      page = \"\";\n      panel.hidden = shade.hidden = message.hidden = true;\n      marketButton.setAttribute(\"aria-expanded\", \"false\");\n      feedbackButton.setAttribute(\"aria-expanded\", \"false\");\n    }\n    for (const [button, name, title] of [[marketButton, \"market\", \"\\u63D2\\u4EF6\\u5E02\\u573A\"], [feedbackButton, \"feedback\", \"\\u5DE5\\u5177\\u7BB1\\u53CD\\u9988\"]]) {\n      button.addEventListener(\"click\", () => {\n        if (page === name) {\n          close(true);\n          return;\n        }\n        close(false);\n        page = name;\n        panel.hidden = shade.hidden = false;\n        find(\"header strong\").textContent = title;\n        button.setAttribute(\"aria-expanded\", \"true\");\n        render();\n        if (page === \"market\") {\n          startMarket();\n          find(\"header button\").focus({ preventScroll: true });\n          void current.market.fetchCatalog({ reuse: true });\n        } else current.focusFeedback();\n        void refresh();\n      });\n    }\n    find(\"header button\").addEventListener(\"click\", () => close(true));\n    shade.addEventListener(\"click\", () => close(true));\n    doc.addEventListener(\"click\", (event) => {\n      if (!event.composedPath().includes(host)) close(false);\n    }, true);\n    doc.addEventListener(\"keydown\", (event) => {\n      if (event.key === \"Escape\" && page) {\n        event.preventDefault();\n        close(true);\n      }\n    });\n    win.addEventListener(\"sgs-toolbox-accounts-state\", () => void refresh());\n    setInterval(() => {\n      if (!refreshing) void refresh();\n    }, 1200);\n    render();\n    void refresh();\n  }\n  var request = window.__SGS_TOOLBOX_CHANNEL__;\n  if (typeof request === \"function\") {\n    const attach = () => {\n      const slot = document.getElementById(\"sgs-window-core\");\n      if (!slot) return false;\n      mountTools(slot, window, document, request);\n      return true;\n    };\n    if (!attach()) {\n      const observer = new MutationObserver(() => {\n        if (attach()) observer.disconnect();\n      });\n      observer.observe(document.body, { childList: true, subtree: true });\n    }\n  }\n})();\n";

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
