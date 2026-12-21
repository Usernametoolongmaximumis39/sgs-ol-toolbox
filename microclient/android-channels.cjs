'use strict';

const fs = require('fs').promises;
const path = require('path');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const { spawn } = require('child_process');
const qrcode = require('qrcode-generator');

const CLASSIC_ENTER_URL = 'https://web.sanguosha.com/220/h5_2/index_210000.php';

const DEFAULTS = Object.freeze({
  xiaomiOAuthApp: '2882303761517516898',
  xiaomiGameApp: '2882303761517404965',
  xiaomiCallback: 'http://game.xiaomi.com/oauthcallback/mioauth',
  vivoGamePackage: 'com.yoka.sgsol.vivo',
  huaweiClientId: '100061571',
  huaweiRedirectUri: 'com.huawei.apps.100061571:/oauth2redirect',
  honorAppId: '104412781',
  honorPackageName: 'com.yoka.sgsol.honor',
  honorAppVersion: '4.0.4',
  honorAppVersionCode: '210',
  honorSdkVersion: '2.0.14.301',
  honorSdkVersionCode: 20014301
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

const ANDROID_CHANNELS = Object.freeze([
  {
    id: 'xiaomi',
    name: '小米',
    supportsQR: true,
    supportsWeb: true,
    directMode: 'xiaomi-json',
    accountNoun: '账号',
    hint: '支持小米账号 App 扫码或网页授权登录，已保存账号可一键进入经典版。',
    qrTip: '请用小米账号 App 扫码并确认'
  },
  {
    id: 'oppo',
    name: 'OPPO',
    supportsQR: false,
    supportsWeb: true,
    directMode: '',
    accountNoun: '账号',
    hint: '通过欢太官方页扫码或账号登录，授权后自动进入经典版并保存记录。',
    qrTip: ''
  },
  {
    id: 'vivo',
    name: 'vivo',
    supportsQR: true,
    supportsWeb: true,
    directMode: '',
    accountNoun: '小号',
    hint: '支持扫码或网页登录并选择小号；本机仅保存小号资料与备注，每次登录需重新确认。',
    qrTip: '请用 vivo 手机（设置 / 账号中心 / 游戏中心）扫码并确认'
  },
  {
    id: 'huawei',
    name: '华为',
    supportsQR: true,
    supportsWeb: true,
    directMode: 'huawei-uid',
    accountNoun: '账号',
    hint: '支持华为手机扫码或官方页登录；若角色未对齐，可在高级选项填入 playerId 直登。',
    qrTip: '请用华为手机（设置 / 华为账号）扫码并确认'
  },
  {
    id: 'honor',
    name: '荣耀',
    supportsQR: true,
    supportsWeb: false,
    directMode: 'honor-uid',
    accountNoun: '账号',
    hint: '支持荣耀手机扫码登录；若角色未对齐，可在高级选项填入 user_id 直登。',
    qrTip: '请用荣耀手机（设置 / 荣耀账号）扫码并确认'
  }
]);

const ANDROID_CHANNEL_IDS = new Set(ANDROID_CHANNELS.map(c => c.id));
const isAndroidChannel = id => typeof id === 'string' && ANDROID_CHANNEL_IDS.has(id);

function md5(input) {
  return crypto.createHash('md5').update(String(input), 'utf8').digest('hex');
}

function sha256Hex(input) {
  return crypto.createHash('sha256').update(String(input), 'utf8').digest('hex');
}

function randomHex(bytes = 16) {
  return crypto.randomBytes(bytes).toString('hex');
}

function toBase64Url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function createPkcePair() {
  const verifier = toBase64Url(crypto.randomBytes(48));
  const challenge = toBase64Url(crypto.createHash('sha256').update(verifier, 'utf8').digest());
  return { verifier, challenge };
}

function queryURL(base, params) {
  const u = new URL(base);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null) u.searchParams.set(k, String(v));
  }
  return u.href;
}

function uniqueParams(search) {
  const out = {};
  for (const [k, v] of new URLSearchParams(search)) {
    if (Object.prototype.hasOwnProperty.call(out, k)) throw new Error('回调参数存在重复字段');
    out[k] = v;
  }
  return out;
}

function maskId(id) {
  const s = String(id || '');
  if (s.length <= 8) return s;
  return `${s.slice(0, 4)}***${s.slice(-3)}`;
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

function makeQrSvgDataUrl(content, ecc = 'M') {
  const qr = qrcode(0, ecc);
  qr.addData(String(content));
  qr.make();
  const count = qr.getModuleCount();
  const quiet = 3;
  const size = count + quiet * 2;
  let pathD = '';
  for (let r = 0; r < count; r += 1) {
    for (let c = 0; c < count; c += 1) {
      if (qr.isDark(r, c)) pathD += `M${c + quiet},${r + quiet}h1v1h-1z`;
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#ffffff"/><path d="${pathD}" fill="#111111"/></svg>`;
  return 'data:image/svg+xml;base64,' + Buffer.from(svg, 'utf8').toString('base64');
}

function validLabel(value) {
  return typeof value === 'string' && [...value].length <= 32 && !/[\u0000-\u001f\u007f]/.test(value);
}

function accountTabKey(channel, id) {
  return md5(`sgs-toolbox-android-tab:${channel}:${id}`).slice(0, 24);
}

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
  const { data } = result || {};
  if (vivoNeedsNative(result || {})) {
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

function normalizeAccount(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const channel = String(raw.channel || '');
  if (!isAndroidChannel(channel)) return null;
  const label = typeof raw.label === 'string' ? raw.label.trim().slice(0, 32) : '';
  const savedAt = Number(raw.savedAt) || Date.now();
  const lastUsedAt = Number(raw.lastUsedAt) || savedAt;
  if (channel === 'xiaomi') {
    const uuid = String(raw.uuid || '').trim();
    const st = String(raw.st || '').trim();
    if (!uuid || !st) return null;
    const appAccountId = raw.appAccountId ? String(raw.appAccountId).trim() : '';
    return {
      channel, id: uuid, tabKey: accountTabKey(channel, uuid),
      uuid, st, appAccountId, label, savedAt, lastUsedAt
    };
  }
  if (channel === 'oppo') {
    const ssoid = String(raw.ssoid || raw.id || '').trim();
    if (!ssoid) return null;
    return {
      channel, id: ssoid, tabKey: accountTabKey(channel, ssoid),
      ssoid, nickName: vivoText(raw.nickName || '', 48), label, savedAt, lastUsedAt
    };
  }
  if (channel === 'vivo') {
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    if (!/^sub:[0-9a-f]{32}$/.test(id)) return null;
    return {
      channel, id, tabKey: accountTabKey(channel, id),
      profileVersion: 1,
      nickName: vivoText(raw.nickName || '', 48),
      role: vivoText(raw.role || '', 48),
      level: vivoText(raw.level || '', 16),
      suffix: vivoText(raw.suffix || '', 8),
      gameKey: typeof raw.gameKey === 'string' && /^[0-9a-f]{32}$/.test(raw.gameKey) ? raw.gameKey : '',
      label, savedAt, lastUsedAt
    };
  }
  if (channel === 'huawei') {
    const userId = String(raw.userId || raw.id || '').trim();
    if (!userId) return null;
    return {
      channel, id: userId, tabKey: accountTabKey(channel, userId),
      userId,
      openId: String(raw.openId || '').trim(),
      unionId: String(raw.unionId || '').trim(),
      accessToken: String(raw.accessToken || '').trim(),
      refreshToken: String(raw.refreshToken || '').trim(),
      nickName: vivoText(raw.nickName || '', 48),
      label, savedAt, lastUsedAt
    };
  }
  if (channel === 'honor') {
    const userId = String(raw.userId || raw.id || '').trim();
    if (!userId) return null;
    return {
      channel, id: userId, tabKey: accountTabKey(channel, userId),
      userId,
      session: String(raw.session || '').trim(),
      openId: String(raw.openId || '').trim(),
      nickName: vivoText(raw.nickName || '', 48),
      label, savedAt, lastUsedAt
    };
  }
  return null;
}

function formatPublicAccount(acc) {
  const title = acc.label || acc.nickName || acc.role ||
    (acc.channel === 'xiaomi' ? `小米账号 ${maskId(acc.id)}`
      : acc.channel === 'oppo' ? `OPPO 账号 ${maskId(acc.id)}`
        : acc.channel === 'vivo' ? `vivo 小号 ${acc.suffix || acc.id.slice(-4)}`
          : acc.channel === 'huawei' ? `华为账号 ${maskId(acc.id)}`
            : `荣耀账号 ${maskId(acc.id)}`);
  let subtitle = '';
  if (acc.channel === 'vivo') {
    const parts = [];
    if (acc.role && acc.role !== title) parts.push(acc.role);
    if (acc.level) parts.push(`Lv.${acc.level}`);
    if (acc.suffix) parts.push(`尾号 ${acc.suffix}`);
    subtitle = parts.join(' · ') || '每次登录需重新确认';
  } else if (acc.channel === 'xiaomi') {
    subtitle = acc.appAccountId ? `UID ${maskId(acc.appAccountId)}` : `UUID ${maskId(acc.id)}`;
  } else {
    subtitle = acc.nickName && acc.label && acc.nickName !== acc.label
      ? `${acc.nickName} · ${maskId(acc.id)}`
      : `ID ${maskId(acc.id)}`;
  }
  return {
    channel: acc.channel,
    id: acc.id,
    tabKey: acc.tabKey,
    label: acc.label || '',
    title,
    subtitle,
    lastUsedAt: acc.lastUsedAt
  };
}

function defaultDpapiProtect(operation, input) {
  const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const script = [
    "$ErrorActionPreference = 'Stop'",
    'Add-Type -AssemblyName System.Security',
    '$bytes = [Convert]::FromBase64String([Console]::In.ReadToEnd())',
    "$entropy = [Text.Encoding]::ASCII.GetBytes('SGS Toolbox Microclient Android Accounts v1')",
    `$output = [Security.Cryptography.ProtectedData]::${operation}($bytes, $entropy, 'CurrentUser')`,
    '[Console]::Out.Write([Convert]::ToBase64String($output))'
  ].join('; ');
  return new Promise((resolve, reject) => {
    const error = () => new Error('Windows 渠道账号加密存储不可用');
    const child = spawn(exe, ['-NoProfile', '-NonInteractive', '-Command', script], {
      windowsHide: true, stdio: ['pipe', 'pipe', 'ignore']
    });
    let output = '';
    const timer = setTimeout(() => { child.kill(); reject(error()); }, 10000);
    child.stdout.setEncoding('ascii');
    child.stdout.on('data', chunk => { output += chunk; });
    child.stdin.on('error', () => {});
    child.on('error', () => { clearTimeout(timer); reject(error()); });
    child.on('close', code => {
      clearTimeout(timer);
      if (code === 0 && /^[\w+/]+={0,2}$/.test(output)) resolve(Buffer.from(output, 'base64'));
      else reject(error());
    });
    child.stdin.end(input.toString('base64'), 'ascii');
  });
}

function createAndroidAccountStore(getDirectory, protectFn = defaultDpapiProtect) {
  let queue = Promise.resolve();
  let cache = null;
  const location = () => path.join(getDirectory(), 'sgs-toolbox-android-accounts.dpapi');

  async function read() {
    if (cache) return cache;
    const encrypted = await fs.readFile(location()).catch(err => {
      if (err.code !== 'ENOENT') throw err;
      return null;
    });
    let entries = [];
    if (encrypted) {
      if (encrypted.length > 2 * 1024 * 1024) throw new Error('安卓渠道账号存储文件异常');
      const plain = await protectFn('Unprotect', encrypted);
      try {
        const value = JSON.parse(plain.toString('utf8'));
        if (value?.version !== 1 || !Array.isArray(value.entries)) throw new Error('安卓渠道账号存储格式异常');
        entries = value.entries.map(normalizeAccount).filter(Boolean);
      } finally {
        if (Buffer.isBuffer(plain)) plain.fill(0);
      }
    }
    entries.sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0));
    cache = entries;
    return entries;
  }

  async function write(entries) {
    const file = location();
    const temp = file + '.' + randomHex(8) + '.tmp';
    const sorted = entries.slice().sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0));
    const plain = Buffer.from(JSON.stringify({ version: 1, entries: sorted }), 'utf8');
    try {
      const encrypted = await protectFn('Protect', plain);
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(temp, encrypted, { mode: 0o600, flag: 'wx' });
      await fs.rename(temp, file);
      cache = sorted;
    } finally {
      plain.fill(0);
      await fs.unlink(temp).catch(() => {});
    }
  }

  function enqueue(action) {
    const work = queue.then(async () => action(await read()));
    queue = work.catch(() => {});
    return work;
  }

  return {
    listPublic: channel => enqueue(entries =>
      entries.filter(item => !channel || item.channel === channel).map(formatPublicAccount)),
    get: (channel, id) => enqueue(entries =>
      entries.find(item => item.channel === channel && item.id === String(id)) || null),
    findByTabKey: (channel, tabKey) => enqueue(entries =>
      entries.find(item => item.channel === channel && item.tabKey === tabKey) || null),
    upsert: patch => enqueue(async entries => {
      const next = normalizeAccount(patch);
      if (!next) return null;
      const idx = entries.findIndex(item => item.channel === next.channel && item.id === next.id);
      const prev = idx >= 0 ? entries[idx] : null;
      const merged = normalizeAccount({
        ...(prev || {}),
        ...next,
        label: next.label || prev?.label || '',
        savedAt: prev?.savedAt || next.savedAt,
        lastUsedAt: Date.now()
      });
      const updated = idx >= 0 ? entries.map((item, i) => i === idx ? merged : item) : [merged, ...entries];
      await write(updated);
      return merged;
    }),
    rename: (channel, id, label) => enqueue(async entries => {
      if (!validLabel(label)) throw new Error('账号备注最多 32 字，请去掉控制字符。');
      const idx = entries.findIndex(item => item.channel === channel && item.id === String(id));
      if (idx < 0) throw new Error('此账号已删除。');
      const trimmed = label.trim();
      if (trimmed === (entries[idx].label || '')) return formatPublicAccount(entries[idx]);
      const updated = entries.map((item, i) => i === idx ? { ...item, label: trimmed } : item);
      await write(updated);
      return formatPublicAccount(updated[idx]);
    }),
    remove: (channel, id) => enqueue(async entries => {
      const target = entries.find(item => item.channel === channel && item.id === String(id));
      const remaining = entries.filter(item => !(item.channel === channel && item.id === String(id)));
      if (remaining.length !== entries.length) await write(remaining);
      return target ? target.tabKey : null;
    })
  };
}

// ---------- Cookie Jar & Node HTTPS Request ----------

function createCookieJar() {
  const entries = new Map();
  return {
    read(setCookies, rawUrl) {
      if (!setCookies) return;
      const list = Array.isArray(setCookies) ? setCookies : [String(setCookies)];
      const url = new URL(rawUrl);
      for (const rawLine of list) {
        const [first, ...attributes] = String(rawLine).split(';');
        const eq = first.indexOf('=');
        if (eq < 1) continue;
        const name = first.slice(0, eq).trim();
        const value = first.slice(eq + 1).trim();
        if (!/^[\w!#$%&'*+.^`|~-]+$/.test(name) || /[\r\n;]/.test(value)) continue;
        const attr = Object.create(null);
        for (const part of attributes) {
          const i = part.indexOf('=');
          attr[(i < 0 ? part : part.slice(0, i)).trim().toLowerCase()] = i < 0 ? '' : part.slice(i + 1).trim();
        }
        const domain = (attr.domain || url.hostname).replace(/^\./, '').toLowerCase();
        if (url.hostname !== domain && !url.hostname.endsWith('.' + domain)) continue;
        if (!domain.includes('.')) continue;
        const p = attr.path?.startsWith('/') ? attr.path : url.pathname.slice(0, url.pathname.lastIndexOf('/') + 1) || '/';
        const key = domain + '\n' + p + '\n' + name;
        if (attr['max-age'] === '0' || (attr.expires && Date.parse(attr.expires) < Date.now()) || !value) {
          entries.delete(key);
        } else {
          entries.set(key, { domain, path: p, name, value });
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

function httpRequest(state, { url, method = 'GET', headers = {}, data, responseType = 'text', timeout = 30000, useJar = false }) {
  return new Promise((resolve, reject) => {
    if (state.cancelled) return reject(makeCancelledError());
    const parsed = new URL(url);
    const mod = parsed.protocol === 'http:' ? http : https;
    const reqHeaders = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      ...headers
    };
    if (useJar) {
      const cookieStr = state.cookies.header(url);
      if (cookieStr) reqHeaders.Cookie = cookieStr;
    }
    const bodyBuf = data !== undefined && data !== null ? Buffer.from(String(data), 'utf8') : null;
    if (bodyBuf && !Object.keys(reqHeaders).some(k => k.toLowerCase() === 'content-length')) {
      reqHeaders['Content-Length'] = bodyBuf.length;
    }
    let done = false;
    let req = null;
    let timer = null;
    const finish = (fn, arg) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      state.handles.delete(cancel);
      fn(arg);
    };
    const cancel = () => {
      try { req?.destroy(); } catch (_) {}
      finish(reject, makeCancelledError());
    };
    state.handles.add(cancel);
    req = mod.request(parsed, { method, headers: reqHeaders }, res => {
      if (useJar && res.headers['set-cookie']) state.cookies.read(res.headers['set-cookie'], url);
      const chunks = [];
      let total = 0;
      const limit = 4 * 1024 * 1024;
      res.on('data', chunk => {
        total += chunk.length;
        if (total > limit) {
          req.destroy();
          finish(reject, new Error('响应内容超过大小限制'));
        } else {
          chunks.push(chunk);
        }
      });
      res.on('error', err => finish(reject, new Error(`网络错误: ${err.message}`)));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        finish(resolve, {
          status: res.statusCode || 0,
          headers: res.headers,
          response: buf,
          responseText: responseType === 'arraybuffer' ? '' : buf.toString('utf8')
        });
      });
    });
    req.on('error', () => finish(reject, new Error(`网络错误: ${parsed.hostname}`)));
    timer = setTimeout(() => {
      try { req.destroy(); } catch (_) {}
      finish(reject, new Error(`请求超时: ${parsed.hostname}`));
    }, timeout);
    if (bodyBuf) req.write(bodyBuf);
    req.end();
  });
}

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

// ---------- Xiaomi Cipher & Helpers ----------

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

function xiaomiCipher(value, decrypt = false) {
  const key = Buffer.from('migc_game_sdkkey', 'utf8');
  if (decrypt) {
    const buf = Buffer.from(String(value).replace(/\s/g, ''), 'base64');
    if (!buf.length || buf.length % 16 !== 0) throw new Error('小米密文长度异常');
    const decipher = crypto.createDecipheriv('aes-128-ecb', key, null);
    return Buffer.concat([decipher.update(buf), decipher.final()]).toString('utf8');
  }
  const cipher = crypto.createCipheriv('aes-128-ecb', key, null);
  return Buffer.concat([cipher.update(Buffer.from(String(value), 'utf8')), cipher.final()]).toString('base64');
}

// ---------- vivo Cipher & Helpers ----------

const vivoCipher = (() => {
  const WEB_MODULUS = '805db57ee970019b3797aaeef0cd9f2cf0cef58e3ed33385d036e5cfb9ce9ab19818322970fc1e80d60bbe942b705ab66237c2cd517e9f5c5dfa4f21898c5dc20829f68881f5408de0c2ebfaa3995ed58ac412434003a7df0fadbb44b01b02ac38d23e0831ad179979c9f8c0ba74d8c0b76e7376aa6633e6a365176c6746aab19bc4f4b9958dff919ca471efa2fadc4eeef61f25ebc763283979a3867e98cdf3febae8beb49aff97a6a776ef673755c6e36d85b96490a58e16671d1f9c3de0329fa3f97a771bd1a7d0868cb3d0b9c046244fe750bd36fe1abc6fd16c6803da8e1ab1b6845c9eb33e00f1444e1edf8124846338e97726989790480e782d2278dd';
  const UNION_MODULUS = '9bb31499728ff7e06b31a2e46cc48d8f2499a36b7aca03c6179f8208135ea0ade4e424b571d4bebbe2a14a9c4fca57e8e1a4b7b498aa990b45e9f4f83ebcdc13e7676629e6c5c861de3de36a2de08a63053c9abace3ece76d92cd38517ba9dba1d8ccb29b896020541ae6f419a6d2bc72516dc583051822db04028770ed704494236a652268e496d55bc274ac9e9acfe901840df9b15804bdfb15b8553d451abe76f8153d53560102cc40a2ab924bb7064af70f13751e3b9b5177b057208b3246cd2e9ee41a4bb408bd77868c9b4d0b13320905d4cc656af0748e725bcaafe6c0d593891f138e929a45cb0feee475eadf7b70a60bdaed7fba6117592d1dbbbb9';

  const randomKey = () => Buffer.from(crypto.randomBytes(8).toString('hex'), 'utf8');

  function rsa(plain, modulusHex) {
    const size = modulusHex.length / 2;
    if (plain.length > size - 11) throw new Error('vivo 加密参数超长');
    const block = Buffer.alloc(size);
    block[1] = 2;
    const padLen = size - plain.length - 3;
    const padding = crypto.randomBytes(padLen);
    for (let i = 0; i < padLen; i += 1) {
      while (padding[i] === 0) padding[i] = crypto.randomBytes(1)[0];
    }
    padding.copy(block, 2);
    plain.copy(block, size - plain.length);
    const n = BigInt('0x' + modulusHex);
    let value = BigInt('0x' + block.toString('hex'));
    let exp = 65537n;
    let result = 1n;
    while (exp) {
      if (exp & 1n) result = (result * value) % n;
      value = (value * value) % n;
      exp >>= 1n;
    }
    return Buffer.from(result.toString(16).padStart(size * 2, '0'), 'hex');
  }

  function aesEncrypt(key, iv, plain) {
    const c = crypto.createCipheriv('aes-128-cbc', key, iv);
    return Buffer.concat([c.update(plain), c.final()]);
  }

  function aesDecrypt(key, iv, cipherBuf) {
    const d = crypto.createDecipheriv('aes-128-cbc', key, iv);
    return Buffer.concat([d.update(cipherBuf), d.final()]).toString('utf8');
  }

  function crc32(bytes) {
    let value = -1;
    for (const byte of bytes) {
      value ^= byte;
      for (let bit = 0; bit < 8; bit += 1) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
    }
    return (value ^ -1) >>> 0;
  }

  function webEnvelope(fields) {
    const key = randomKey();
    const iv = Buffer.from('16-Bytes--String', 'utf8');
    const plain = Object.entries(fields).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join('&');
    const body = {
      encData: aesEncrypt(key, iv, Buffer.from(plain, 'utf8')).toString('hex'),
      encKey: rsa(key, WEB_MODULUS).toString('base64'),
      encVer: '1_1_2'
    };
    return {
      body,
      decode: raw => JSON.parse(raw.startsWith('enc:') ? aesDecrypt(key, iv, Buffer.from(raw.slice(4), 'hex')) : raw)
    };
  }

  function unionCipher() {
    const key = randomKey();
    const iv = randomKey();
    const wrapped = rsa(key, UNION_MODULUS);
    const u16 = v => Buffer.from([(v >>> 8) & 255, v & 255]);
    const u32 = v => Buffer.from([(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]);
    const body = Buffer.concat([u16(32), u16(203), u16(1), Buffer.from([65, 18]), Buffer.from('com.vivo.sdkplugin', 'utf8'), iv, u16(wrapped.length), wrapped]);
    const header = Buffer.concat([u16(body.length + 10), Buffer.alloc(4), u32(crc32(body)), body]);
    return {
      encrypt(plain) {
        const result = Buffer.concat([header, aesEncrypt(key, iv, Buffer.from(plain, 'utf8'))]);
        return toBase64Url(result);
      },
      decrypt(raw) {
        if (typeof raw !== 'string' || raw.length > 524288 || !/^[A-Za-z\d_+\/-]+={0,2}$/.test(raw)) {
          throw new Error('vivo 联合登录密文异常');
        }
        const data = Buffer.from(raw.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
        if (data.length < 54) throw new Error('vivo 联合登录密文过短');
        const headerLength = data.readUInt16BE(0);
        const lengthOffset = data[17] + 34;
        if (lengthOffset + 2 > data.length) throw new Error('vivo 联合登录密文头异常');
        const payloadOffset = lengthOffset + 2 + data.readUInt16BE(lengthOffset);
        if (data.readUInt16BE(12) !== 203 || headerLength !== payloadOffset || payloadOffset >= data.length || (data.length - payloadOffset) % 16) {
          throw new Error('vivo 联合登录密文校验失败');
        }
        return aesDecrypt(key, iv, data.slice(payloadOffset));
      }
    };
  }

  return { webEnvelope, unionCipher };
})();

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

// ---------- Huawei & Honor Helpers ----------

const HUAWEI_QR_AUTH = 'https://oauth-login-drcn.platform.dbankcloud.com';
const HUAWEI_QR_HOSTS = new Set([
  'oauth-login-drcn.platform.dbankcloud.com',
  'oauth-login.cloud.huawei.com',
  'oauth-login1.cloud.huawei.com',
  'id1.cloud.huawei.com'
]);

function decodeHtmlEntities(value) {
  if (typeof value !== 'string') return value;
  if (value.length > 131072) throw new Error('配置内容过长');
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

function decodeJwtPayload(jwt) {
  try {
    const parts = String(jwt || '').split('.');
    if (parts.length < 2) return null;
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
  } catch (_) { return null; }
}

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
    return decodeHtmlEntities(matches[0][1]);
  };
  if (readField('userID') !== owner) throw new Error('荣耀扫码账号与响应 userID 不一致，已中止登录');
  return readField('serviceToken');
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
    fields[nameMatch[1]] = valMatch ? decodeHtmlEntities(valMatch[1]) : '';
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

// ---------- Main Controller ----------

function createAndroidChannels({ getDirectory, BrowserWindow, session, getParentWindow, emit, openGameTab, protectFn }) {
  const store = createAndroidAccountStore(getDirectory, protectFn);
  let activeFlow = null;

  function pushStatus(patch) {
    emit({
      type: 'android-login',
      channel: activeFlow?.channel || patch.channel || '',
      phase: patch.phase || 'idle',
      message: patch.message || '',
      qrDataUrl: patch.qrDataUrl || '',
      qrTip: patch.qrTip || '',
      subAccounts: patch.subAccounts || null,
      error: patch.error || ''
    });
  }

  function cancelActive(reason = '已取消当前登录') {
    if (!activeFlow) return;
    const flow = activeFlow;
    activeFlow = null;
    flow.cancelled = true;
    if (flow.rejectPicker) {
      flow.rejectPicker(makeCancelledError(reason));
      flow.rejectPicker = null;
    }
    for (const fn of Array.from(flow.handles)) {
      try { fn(); } catch (_) {}
    }
    flow.handles.clear();
  }

  function beginFlow(channel) {
    cancelActive('已切换登录任务');
    const state = {
      channel,
      cancelled: false,
      handles: new Set(),
      cookies: createCookieJar(),
      stateToken: randomHex(16),
      vivoProfile: null,
      resolvePicker: null,
      rejectPicker: null
    };
    activeFlow = state;
    return state;
  }

  async function exchangeToOLClassic(state, channelId, userId) {
    const ch = OL_CHANNELS[channelId];
    if (!ch) throw new Error(`不支持的渠道: ${channelId}`);
    const isVivo = channelId === 'vivo';
    if (isVivo && !state.vivoProfile) throw new Error('尚未核对 vivo 小号。');

    pushStatus({ channel: channelId, phase: 'working', message: `正在向 OL 经典版换取 ${ch.name} 服登录凭证…` });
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

    const olRes = await httpRequest(state, {
      url: ch.loginUrl,
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      data: olBody
    });
    const rawResp = String(olRes.responseText || '').trim();
    if (state.cancelled) throw makeCancelledError();
    if (isVivo && !(olRes.status >= 200 && olRes.status < 300)) {
      throw new Error('OL 未接受本次 vivo 登录，请稍后重试。');
    }
    if (rawResp.startsWith('{')) {
      let errObj = null;
      try { errObj = JSON.parse(rawResp); } catch (_) {}
      if (errObj && errObj.code !== 0) {
        if (isVivo) throw new Error('OL 未接受本次 vivo 授权，请重新登录。已保存的小号和备注不变。');
        const msg = String(errObj.msg || errObj.message || rawResp.slice(0, 160));
        if (/票据|token|失效|过期|expired|invalid/i.test(msg)) {
          throw makeAuthExpiredError(`${ch.name} 登录票据失效: ${msg}`);
        }
        throw new Error(`换取登录凭证失败: ${msg}`);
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
      if (!/^vivo_[^\s&?#]+$/i.test(account)) {
        throw new Error('OL 未返回有效的 vivo 渠道账号，已停止进入。');
      }
      const gameKey = md5('sgsol/vivo/game/' + account);
      const current = await store.get('vivo', state.vivoProfile.id);
      if ((state.vivoProfile.gameKey && state.vivoProfile.gameKey !== gameKey) ||
          (current?.gameKey && current.gameKey !== gameKey)) {
        throw new Error('OL 返回的游戏账号与原小号不一致，已停止进入并保留原记录。');
      }
      state.vivoProfile.gameKey = gameKey;
    }
    if (!account || !sign) {
      throw new Error('换取经典版入场地址失败，返回缺少 account 或 sign');
    }
    const enterUrlObj = new URL(CLASSIC_ENTER_URL);
    sp.forEach((v, k) => enterUrlObj.searchParams.set(k, v));
    return { account, enterUrl: enterUrlObj.href };
  }

  function openAuthPopup(state, { url, title, width = 520, height = 700, onNavigate, onDomReady, onTitle }) {
    if (!BrowserWindow) throw new Error('当前环境不支持网页授权弹窗');
    return new Promise((resolve, reject) => {
      const partition = `temp:sgs-android-auth-${randomHex(8)}`;
      const win = new BrowserWindow({
        width,
        height,
        title,
        parent: getParentWindow?.() || undefined,
        autoHideMenuBar: true,
        backgroundColor: '#1a1713',
        webPreferences: {
          nodeIntegration: false,
          contextIsolation: true,
          enableRemoteModule: false,
          partition
        }
      });
      let settled = false;
      const cleanup = () => {
        state.handles.delete(abort);
        try { if (!win.isDestroyed()) win.close(); } catch (_) {}
        try { session?.fromPartition(partition)?.clearStorageData?.().catch(() => {}); } catch (_) {}
      };
      const done = (fn, arg) => {
        if (settled) return;
        settled = true;
        cleanup();
        fn(arg);
      };
      const abort = () => done(reject, makeCancelledError());
      state.handles.add(abort);

      const handleUrl = (event, targetUrl) => {
        if (settled || !onNavigate) return;
        const result = onNavigate(targetUrl, event);
        if (result !== undefined) done(resolve, result);
      };
      win.webContents.on('will-redirect', handleUrl);
      win.webContents.on('will-navigate', handleUrl);
      win.webContents.on('did-navigate', (_, targetUrl) => {
        if (settled || !onNavigate) return;
        const result = onNavigate(targetUrl, null);
        if (result !== undefined) done(resolve, result);
      });
      win.webContents.on('did-fail-load', (_, _code, _desc, targetUrl) => {
        if (settled || !onNavigate || !targetUrl) return;
        const result = onNavigate(targetUrl, null);
        if (result !== undefined) done(resolve, result);
      });
      if (onDomReady) {
        win.webContents.on('dom-ready', () => {
          if (!settled && !win.isDestroyed()) void onDomReady(win);
        });
      }
      if (onTitle) {
        win.on('page-title-updated', (event, pageTitle) => {
          if (settled) return;
          const result = onTitle(pageTitle, event);
          if (result !== undefined) done(resolve, result);
        });
      }
      win.on('closed', () => {
        if (!settled) done(reject, makeCancelledError(`已关闭${title}`));
      });
      win.loadURL(url).catch(() => {});
    });
  }

  // ---------- Xiaomi ----------

  async function exchangeXiaomiCodeToOAuth(state, code) {
    pushStatus({ channel: 'xiaomi', phase: 'working', message: '正在换取小米 OAuth 会话…' });
    const oauthP = xiaomiCipher(`accountType=4&code=${code}&isSaveSt=true&appid=2000202`);
    const oauthRes = await httpRequest(state, {
      url: queryURL('https://account.migc.g.mi.com/misdk/v2/oauth', { p: oauthP }),
      useJar: true
    });
    const oauthData = xiaomiJSON(xiaomiCipher(oauthRes.responseText, true));
    if (oauthData.needBindMid) throw new Error('该小米账号需要绑定小米 ID 后才能登录');
    if ((oauthData.code !== 0 && oauthData.retCode !== 200) || !oauthData.uuid || !oauthData.st) {
      throw new Error(`小米 OAuth 换票失败: ${oauthData.errMsg || oauthData.msg || oauthData.code}`);
    }
    state.cookies.clear();
    const oauth = { uuid: String(oauthData.uuid), st: String(oauthData.st) };
    await store.upsert({ channel: 'xiaomi', ...oauth });
    return oauth;
  }

  async function runXiaomiCredentials(state, creds) {
    let appAccountId = '';
    let savedRecord = null;
    if (creds.oauth?.uuid && creds.oauth?.st) {
      pushStatus({ channel: 'xiaomi', phase: 'working', message: '正在换取小米游戏会话…' });
      const gamePlain =
        `fuid=${creds.oauth.uuid}&devAppId=${DEFAULTS.xiaomiGameApp}&toke=${creds.oauth.st}` +
        '&imei=&sdkVersion=SDK_MI_SP_3.3.0.6&channel=meng_1439_345_android&ua=Windows' +
        '&currentChannel=meng_1439_345_android&imeiMd5=&firstChannel=meng_1439_345_android' +
        '&oaid=&needRealNameInfo=false&needServiceToken=true&needRiskControl=true';
      const gameP = xiaomiCipher(gamePlain);
      const gameRes = await httpRequest(state, {
        url: 'https://account.migc.g.mi.com/migc-sdk-account/getLoginAppAccount_v2',
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        data: new URLSearchParams({ p: gameP }).toString(),
        useJar: true
      });
      if (gameRes.status >= 500) throw new Error(`小米服务暂时异常 (HTTP ${gameRes.status})`);
      const gameData = xiaomiJSON(xiaomiCipher(gameRes.responseText, true));
      if (gameData.retCode !== 200 || !gameData.appAccountId || !gameData.session) {
        const retCode = Number(gameData.retCode);
        const detail = `retCode=${gameData.retCode} ${gameData.errMsg || gameData.msg || ''}`.trim();
        if (retCode >= 500 && retCode < 600) throw new Error(`小米服务暂时异常 (${detail})`);
        throw makeAuthExpiredError(`小米会话校验失败 (${detail})`);
      }
      appAccountId = String(gameData.appAccountId);
      savedRecord = await store.upsert({
        channel: 'xiaomi', uuid: creds.oauth.uuid, st: creds.oauth.st, appAccountId
      });
    } else if (creds.game?.uid && creds.game?.session) {
      appAccountId = String(creds.game.uid);
    } else {
      throw new Error('未找到可用的小米会话凭证');
    }
    const { enterUrl } = await exchangeToOLClassic(state, 'xiaomi', appAccountId);
    return { enterUrl, account: savedRecord };
  }

  async function startXiaomiQR(state) {
    pushStatus({ channel: 'xiaomi', phase: 'working', message: '正在获取小米二维码…' });
    let authUrl = queryURL('https://account.xiaomi.com/oauth2/authorize', {
      client_id: DEFAULTS.xiaomiOAuthApp,
      response_type: 'code',
      scope: '1 3',
      redirect_uri: DEFAULTS.xiaomiCallback,
      state: state.stateToken,
      _locale: 'zh_CN'
    });
    let loginUrlObj = null;
    for (let i = 0; i < 10; i += 1) {
      const r = await httpRequest(state, { url: authUrl, useJar: true });
      if (r.status < 300) { loginUrlObj = new URL(authUrl); break; }
      const loc = r.headers.location;
      if (!loc) throw new Error(`小米授权跳转缺少 Location (HTTP ${r.status})`);
      authUrl = new URL(loc, authUrl).href;
      if (!xiaomiHostOk(authUrl)) throw new Error('小米跳转域名异常');
    }
    if (!loginUrlObj) throw new Error('未能到达小米登录页');
    const lpParams = uniqueParams(loginUrlObj.search.slice(1));
    delete lpParams._;
    delete lpParams._json;
    lpParams._dc = String(Date.now());
    const lpRes = await httpRequest(state, {
      url: queryURL('https://account.xiaomi.com/longPolling/loginUrl', lpParams),
      useJar: true
    });
    const lpData = xiaomiJSON(lpRes.responseText);
    if (lpData.code !== 0 || !lpData.lp || (!lpData.loginUrl && !lpData.qr)) {
      throw new Error(`获取小米二维码失败: ${lpData.description || lpData.code}`);
    }
    let qrDataUrl = '';
    if (typeof lpData.loginUrl === 'string' && lpData.loginUrl && xiaomiHostOk(lpData.loginUrl)) {
      qrDataUrl = makeQrSvgDataUrl(lpData.loginUrl, 'L');
    } else {
      const imgRes = await httpRequest(state, {
        url: lpData.qr,
        responseType: 'arraybuffer',
        headers: { Accept: 'image/png' },
        useJar: true
      });
      qrDataUrl = 'data:image/png;base64,' + imgRes.response.toString('base64');
    }
    pushStatus({
      channel: 'xiaomi', phase: 'qr',
      message: '请使用小米账号 App 扫码并确认…',
      qrDataUrl, qrTip: '请用小米账号 App 扫码并确认'
    });
    const pollRes = await httpRequest(state, { url: lpData.lp, timeout: 315000, useJar: true });
    const pollData = xiaomiJSON(pollRes.responseText);
    if (pollData.code !== 0 || !pollData.location) {
      throw new Error(`扫码未完成: ${pollData.description || pollData.code}`);
    }
    pushStatus({ channel: 'xiaomi', phase: 'working', message: '扫码成功，正在换取小米授权码…' });
    let nextUrl = pollData.location;
    let code = '';
    for (let i = 0; i < 12; i += 1) {
      if (nextUrl.startsWith(DEFAULTS.xiaomiCallback + '?')) {
        const qp = uniqueParams(new URL(nextUrl).search.slice(1));
        if (qp.state !== state.stateToken) throw new Error('OAuth state 不匹配');
        if (!qp.code) throw new Error('回调未返回 code');
        code = qp.code;
        break;
      }
      const cur = new URL(nextUrl);
      const r = await httpRequest(state, { url: nextUrl, useJar: true });
      let loc = r.headers.location || '';
      if (!loc && /^(?:&&&START&&&|@json:|\s*\{)/.test(r.responseText || '')) {
        try { const j = xiaomiJSON(r.responseText); loc = j.location || j.data?.location || ''; } catch (_) {}
      }
      if (!loc) {
        if (cur.pathname === '/fe/service/oauth2/authorize') {
          throw new Error('该小米账号尚未在网页端同意过授权，请先点击「网页登录」完成一次授权确认');
        }
        throw new Error(`OAuth 授权链中断 (HTTP ${r.status})`);
      }
      nextUrl = new URL(loc, nextUrl).href;
    }
    if (!code) throw new Error('未获取到小米 OAuth code');
    const oauth = await exchangeXiaomiCodeToOAuth(state, code);
    return runXiaomiCredentials(state, { oauth, game: null });
  }

  async function startXiaomiWeb(state) {
    const authUrl = queryURL('https://account.xiaomi.com/oauth2/authorize', {
      client_id: DEFAULTS.xiaomiOAuthApp,
      response_type: 'code',
      scope: '1 3',
      redirect_uri: DEFAULTS.xiaomiCallback,
      state: state.stateToken,
      skip_confirm: 'false',
      _locale: 'zh_CN'
    });
    pushStatus({ channel: 'xiaomi', phase: 'popup', message: '请在弹出的小米官方窗口完成登录并同意授权…' });
    const msg = await openAuthPopup(state, {
      url: authUrl,
      title: '小米账号授权登录',
      onNavigate(targetUrl, event) {
        try {
          const u = new URL(targetUrl);
          if (u.hostname === 'game.xiaomi.com' && u.pathname === '/oauthcallback/mioauth') {
            event?.preventDefault?.();
            return {
              code: u.searchParams.get('code') || '',
              state: u.searchParams.get('state') || '',
              error: u.searchParams.get('error') || u.searchParams.get('error_description') || ''
            };
          }
        } catch (_) {}
      }
    });
    if (msg.state !== state.stateToken) throw new Error('小米授权 state 不匹配');
    if (!msg.code) throw new Error('小米授权未返回 code: ' + (msg.error || '已拒绝'));
    const oauth = await exchangeXiaomiCodeToOAuth(state, msg.code);
    return runXiaomiCredentials(state, { oauth, game: null });
  }

  // ---------- OPPO ----------

  async function startOppoWeb(state) {
    const authUrl = queryURL('https://id.heytap.com/v3/auth/login', {
      callback: 'https://id.heytap.com/profile.html'
    });
    pushStatus({ channel: 'oppo', phase: 'popup', message: '请在弹出的欢太官方窗口完成扫码或账号登录…' });
    const hookScript = `(() => {
      if (window.__sgsOppoHooked) return;
      window.__sgsOppoHooked = true;
      let sent = false;
      const emit = data => {
        if (sent || !data || typeof data !== 'object') return;
        const ssoid = String(data.userId || data.ssoid || data.ssoId || '').trim();
        if (!ssoid) return;
        sent = true;
        const nickName = String(data.userName || data.accountName || data.nickName || '').trim();
        document.title = '__SGS_OPPO_CB__:' + JSON.stringify({ ssoid, nickName });
      };
      const inspect = obj => {
        if (sent || !obj || typeof obj !== 'object') return;
        const list = [obj.data && typeof obj.data === 'object' ? obj.data : null, obj];
        for (const p of list) {
          if (!p || typeof p !== 'object' || Array.isArray(p)) continue;
          const explicit = String(p.ssoid || p.ssoId || '').trim();
          const uid = String(p.userId || '').trim();
          const hasFields = 'userName' in p || 'accountName' in p || 'nickName' in p || 'avatarUrl' in p || 'mobile' in p || 'bindMobile' in p;
          if (explicit || (uid && hasFields)) { emit(p); return; }
        }
      };
      const origParse = JSON.parse;
      JSON.parse = function () {
        const res = origParse.apply(this, arguments);
        try { inspect(res); } catch (_) {}
        return res;
      };
    })();`;
    const msg = await openAuthPopup(state, {
      url: authUrl,
      title: 'OPPO 欢太官方登录',
      async onDomReady(win) {
        try {
          const u = new URL(win.webContents.getURL());
          if (u.hostname === 'id.heytap.com' || u.hostname === 'id-cn.heytap.com') {
            await win.webContents.executeJavaScript(hookScript);
          }
        } catch (_) {}
      },
      onTitle(title, event) {
        if (typeof title === 'string' && title.startsWith('__SGS_OPPO_CB__:')) {
          event?.preventDefault?.();
          try { return JSON.parse(title.slice('__SGS_OPPO_CB__:'.length)); } catch (_) {}
        }
      }
    });
    const ssoid = String(msg?.ssoid || '').trim();
    if (!ssoid) throw new Error('未从欢太页面获取到账号 ssoid');
    const account = await store.upsert({ channel: 'oppo', ssoid, nickName: msg.nickName || '' });
    const { enterUrl } = await exchangeToOLClassic(state, 'oppo', ssoid);
    return { enterUrl, account };
  }

  // ---------- vivo ----------

  async function vivoDirectRequest(state, rawUrl, body) {
    const u = vivoDirectURL(rawUrl);
    const isPost = body !== undefined;
    const headers = { Accept: 'application/json, text/plain, */*' };
    if (isPost) headers['Content-Type'] = 'application/x-www-form-urlencoded';
    if (u.hostname === 'joint.vivo.com.cn') {
      headers.Referer = 'https://joint.vivo.com.cn/game-subaccount-login/?from=login';
    }
    return httpRequest(state, {
      url: u.href,
      method: isPost ? 'POST' : 'GET',
      headers,
      data: isPost ? new URLSearchParams(body).toString() : undefined,
      useJar: true
    });
  }

  async function vivoWebQRCall(state, name, values) {
    const timeStamp = Date.now();
    const envelope = vivoCipher.webEnvelope({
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
    try { value = envelope.decode(String(r.responseText || '').trim()); } catch (_) {
      throw new Error('vivo 扫码响应解密失败');
    }
    if (!value || !Number.isInteger(value.code)) throw new Error('vivo 扫码响应结构异常');
    return value;
  }

  async function vivoUnionCall(state, apiPath, values, post = false, encrypted = true) {
    const cipher = vivoCipher.unionCipher();
    const params = encrypted
      ? { jvq_param: cipher.encrypt(new URLSearchParams(values).toString()) }
      : values;
    const base = 'https://joint.vivo.com.cn' + apiPath;
    const r = await vivoDirectRequest(state, post ? base : base + '?' + new URLSearchParams(params).toString(), post ? params : undefined);
    if (r.status !== 200) throw new Error(`vivo 小号接口异常 (HTTP ${r.status})`);
    const rawText = String(r.responseText || '').trim();
    let value;
    try { value = JSON.parse(rawText); } catch (_) {
      try { value = JSON.parse(cipher.decrypt(rawText)); } catch (__) {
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

  async function exchangeVivoViaGssdk(state, { subOpenId, openToken, nickName }) {
    pushStatus({ channel: 'vivo', phase: 'working', message: '正在向游卡 GSSDK 核验 vivo 授权…' });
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

    const gsRes = await httpRequest(state, {
      url: 'https://gssdk-api.dobest.cn/onesdk/login',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      data: JSON.stringify(gsParams)
    });
    if (state.cancelled) throw makeCancelledError();
    let gsLogin = null;
    try { gsLogin = JSON.parse(String(gsRes.responseText || '{}')); } catch (_) {}
    const gsCode = gsLogin && gsLogin.code !== undefined ? Number(gsLogin.code) : NaN;
    if (gsRes.status < 200 || gsRes.status >= 300 || gsCode !== 0 || !gsLogin?.data || typeof gsLogin.data !== 'object') {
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
    const rawValues = [
      gs?.token, gs?.ticket, gs?.session, gs?.ygt,
      top?.token, any?.session, any?.token, openInner?.ticket, openInner?.token,
      d.gToken, d.ticket, d.token, d.ygt, d.session, d.sessionId, d.accessToken, d.authToken, d.sign,
      extObj?.token, extObj?.ticket, extObj?.session,
      gs?.sdkUserID, gs?.userId, top?.sdkUserID, top?.userId, any?.aId, any?.sndaId,
      openInner?.inputUserId, openInner?.bfid, d.sdkUserID, d.sdkUserId, d.userId, d.uid
    ];
    const candidates = [...new Set(rawValues.map(v => (typeof v === 'string' || typeof v === 'number') ? String(v).trim() : '').filter(Boolean))];
    if (!candidates.length) throw new Error('游卡 GSSDK 返回的 vivo 登录信息不完整，请重新登录。');
    let lastErr = null;
    for (const val of candidates) {
      if (state.cancelled) throw makeCancelledError();
      try {
        return await exchangeToOLClassic(state, 'vivo', val);
      } catch (err) {
        lastErr = err;
        if (err?.cancelled) throw err;
        if (!/未接受本次 vivo 授权/.test(String(err?.message || ''))) throw err;
      }
    }
    throw lastErr || new Error('OL 未接受本次 vivo 授权，请重新登录。已保存的小号和备注不变。');
  }

  async function startVivoQR(state, expected = null) {
    const startedAt = Date.now();
    pushStatus({ channel: 'vivo', phase: 'working', message: '正在获取 vivo 官方登录二维码…' });
    const gen = await vivoWebQRCall(state, 'generateQRCode', { QRCodeScene: 'pcLogin' });
    if (gen.code !== 0 || !gen.data?.scanCodeNum) {
      throw new Error(`获取 vivo 二维码失败 (code=${gen.code})`);
    }
    const scanCodeNum = String(gen.data.scanCodeNum).trim();
    if (!/^VIVO_ACCOUNT:[A-Za-z\d+/_-]+={0,2}$/.test(scanCodeNum) || scanCodeNum.length > 2048) {
      throw new Error('vivo 二维码内容异常');
    }
    pushStatus({
      channel: 'vivo', phase: 'qr',
      message: expected ? `请扫码确认 vivo 小号「${formatPublicAccount(expected).title}」…` : '请用 vivo 手机扫码并确认…',
      qrDataUrl: makeQrSvgDataUrl(scanCodeNum),
      qrTip: '请用 vivo 手机（系统设置 / 账号中心 / 游戏中心）扫码并确认'
    });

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
      if (poll.code !== 0 || !poll.data?.openid) throw new Error(`vivo 扫码状态异常 (code=${poll.code})`);
      const openid = String(poll.data.openid);
      if (!scannedOpenId) {
        scannedOpenId = openid;
        pushStatus({ channel: 'vivo', phase: 'scanned', message: '已扫码，请在手机端点击确认登录…' });
      } else {
        if (openid !== scannedOpenId) throw new Error('vivo 扫码账号不一致，已停止登录。');
        break;
      }
    }
    if (state.cancelled) throw makeCancelledError();

    pushStatus({ channel: 'vivo', phase: 'working', message: '扫码成功，正在读取 vivo 小号列表…' });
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
        const loc = r.headers.location;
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

    const pkgValues = { gamePackage: DEFAULTS.vivoGamePackage };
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
        if (prof.id === expected.id) { chosenSubId = subId; break; }
      }
      if (!chosenSubId) {
        throw new Error('当前扫码账号下未找到原 vivo 小号，已停止登录。');
      }
    } else if (roster.profiles.size > 1) {
      const list = Array.from(roster.profiles.entries()).map(([subId, prof]) => ({
        subId,
        title: prof.nickName || prof.role || `小号 ${prof.suffix || ''}`.trim(),
        subtitle: [prof.role && prof.role !== prof.nickName ? prof.role : '', prof.level ? `Lv.${prof.level}` : '', prof.suffix ? `尾号 ${prof.suffix}` : ''].filter(Boolean).join(' · ')
      }));
      pushStatus({
        channel: 'vivo', phase: 'subaccount',
        message: '检测到多个 vivo 小号，请选择要进入的小号：',
        subAccounts: list
      });
      chosenSubId = await new Promise((resolve, reject) => {
        state.resolvePicker = resolve;
        state.rejectPicker = reject;
      });
      state.resolvePicker = null;
      state.rejectPicker = null;
    } else {
      chosenSubId = roster.profiles.keys().next().value || '';
    }

    const selection = vivoSelection(roster, chosenSubId);
    if (selection.error) throw new Error(selection.error);

    pushStatus({ channel: 'vivo', phase: 'working', message: '正在向 vivo 申请一次性登录票据…' });
    const used = await vivoUnionCall(state, '/h5/union/use', {
      ...pkgValues,
      subOpenId: chosenSubId,
      ...(accountRes.extraInfo ? { extraInfo: accountRes.extraInfo } : {})
    }, true);
    if (vivoUseBlocked(used)) throw new Error('请先在 vivo 官方客户端完成身份验证。');
    const openToken = vivoOpenToken(used.data);
    if (!openToken) throw new Error('vivo 未返回有效的登录票据，请重新扫码。');

    const prev = await store.get('vivo', selection.profile.id);
    const profile = normalizeAccount({
      channel: 'vivo', profileVersion: 1, id: selection.profile.id,
      label: prev?.label || '', gameKey: prev?.gameKey || '',
      nickName: selection.profile.nickName, role: selection.profile.role,
      level: selection.profile.level, suffix: selection.profile.suffix
    });
    state.vivoProfile = profile;
    const { enterUrl } = await exchangeVivoViaGssdk(state, {
      subOpenId: chosenSubId,
      openToken,
      nickName: profile.nickName || profile.role || ''
    });
    const saved = await store.upsert(profile);
    return { enterUrl, account: saved };
  }

  async function startVivoWeb(state, expected = null) {
    const authUrl = queryURL('https://joint.vivo.com.cn/game-subaccount-login/', {
      from: 'login',
      packageName: DEFAULTS.vivoGamePackage
    });
    pushStatus({
      channel: 'vivo', phase: 'popup',
      message: expected ? '请在弹出的 vivo 官方页选择原小号…' : '请在弹出的 vivo 官方页登录并选择本次使用的小号…'
    });
    const hookScript = `(() => {
      if (window.__sgsVivoHooked) return;
      window.__sgsVivoHooked = true;
      try {
        document.cookie = 'vvc_pn=; path=/; max-age=0; secure; SameSite=None';
        document.cookie = 'vvc_pn=${DEFAULTS.vivoGamePackage}; domain=.vivo.com.cn; path=/; secure; SameSite=None';
      } catch (_) {}
      let sent = false;
      let latestRoster = null;
      const emit = payload => {
        if (sent) return;
        sent = true;
        document.title = '__SGS_VIVO_CB__:' + JSON.stringify(payload);
      };
      const inspectUse = (url, bodyStr, respObj) => {
        if (sent || !respObj || Number(respObj.code) !== 0 || typeof respObj.data !== 'string') return;
        let subOpenId = '';
        try { subOpenId = new URLSearchParams(bodyStr || '').get('subOpenId') || ''; } catch (_) {}
        if (!subOpenId) {
          const m = document.cookie.match(/(?:^|;\\s*)openid=([^;]+)/);
          if (m) subOpenId = decodeURIComponent(m[1]);
        }
        emit({ subOpenId, openToken: respObj.data, roster: latestRoster });
      };
      const origParse = JSON.parse;
      JSON.parse = function () {
        const res = origParse.apply(this, arguments);
        if (res && typeof res === 'object' && res.data && Array.isArray(res.data.subAccounts)) {
          latestRoster = res;
        }
        return res;
      };
      const origFetch = window.fetch;
      if (typeof origFetch === 'function') {
        window.fetch = function (input, init) {
          const u = typeof input === 'string' ? input : (input && input.url) || '';
          const p = origFetch.apply(this, arguments);
          if (/\\/h5\\/union\\/(?:get|use)/i.test(u)) {
            p.then(r => r.clone().text().then(t => {
              try {
                const j = origParse(t);
                if (/\\/h5\\/union\\/get/i.test(u) && j?.data?.subAccounts) latestRoster = j;
                if (/\\/h5\\/union\\/use/i.test(u)) inspectUse(u, typeof init?.body === 'string' ? init.body : '', j);
              } catch (_) {}
            }).catch(() => {})).catch(() => {});
          }
          return p;
        };
      }
      const XHR = window.XMLHttpRequest;
      if (XHR && XHR.prototype) {
        const origOpen = XHR.prototype.open;
        const origSend = XHR.prototype.send;
        XHR.prototype.open = function (m, u) { this.__vUrl = String(u || ''); return origOpen.apply(this, arguments); };
        XHR.prototype.send = function (body) {
          this.__vBody = typeof body === 'string' ? body : '';
          if (/\\/h5\\/union\\/(?:get|use)/i.test(this.__vUrl)) {
            this.addEventListener('load', () => {
              try {
                const j = origParse(this.responseText);
                if (/\\/h5\\/union\\/get/i.test(this.__vUrl) && j?.data?.subAccounts) latestRoster = j;
                if (/\\/h5\\/union\\/use/i.test(this.__vUrl)) inspectUse(this.__vUrl, this.__vBody, j);
              } catch (_) {}
            });
          }
          return origSend.apply(this, arguments);
        };
      }
    })();`;
    const msg = await openAuthPopup(state, {
      url: authUrl,
      title: 'vivo 官方小号登录',
      height: 720,
      async onDomReady(win) {
        try {
          const u = new URL(win.webContents.getURL());
          if (u.hostname === 'joint.vivo.com.cn') {
            await win.webContents.executeJavaScript(hookScript);
          }
        } catch (_) {}
      },
      onTitle(title, event) {
        if (typeof title === 'string' && title.startsWith('__SGS_VIVO_CB__:')) {
          event?.preventDefault?.();
          try { return JSON.parse(title.slice('__SGS_VIVO_CB__:'.length)); } catch (_) {}
        }
      }
    });
    const openToken = vivoOpenToken(msg?.openToken);
    const subOpenId = vivoSubId(msg?.subOpenId);
    if (!openToken || !subOpenId) throw new Error('vivo 网页授权未获取到有效票据，请改用「扫码登录」重试。');
    const roster = msg?.roster ? vivoRoster(msg.roster) : null;
    const picked = roster && !roster.error ? roster.profiles.get(subOpenId) : null;
    const profileId = picked?.id || vivoProfileKey(subOpenId);
    if (expected && profileId !== expected.id) {
      throw new Error('选择的小号与原记录不同，已停止登录。');
    }
    const prev = await store.get('vivo', profileId);
    const profile = normalizeAccount({
      channel: 'vivo', profileVersion: 1, id: profileId,
      label: prev?.label || '', gameKey: prev?.gameKey || '',
      nickName: picked?.nickName || '', role: picked?.role || '',
      level: picked?.level || '', suffix: picked?.suffix || (subOpenId.length > 4 ? subOpenId.slice(-4) : '')
    });
    state.vivoProfile = profile;
    const { enterUrl } = await exchangeVivoViaGssdk(state, {
      subOpenId, openToken, nickName: profile.nickName || profile.role || ''
    });
    const saved = await store.upsert(profile);
    return { enterUrl, account: saved };
  }

  // ---------- Huawei ----------

  async function huaweiQrPost(state, rawUrl, bodyObj, fromLoginAuth = false) {
    const u = huaweiQrURL(rawUrl);
    const res = await httpRequest(state, {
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

  async function finishHuaweiOAuthCode(state, code, verifier, tokenUrl = 'https://oauth-login.cloud.huawei.com/oauth2/v3/token') {
    pushStatus({ channel: 'huawei', phase: 'working', message: '正在换取华为账号访问令牌…' });
    const tokenRes = await httpRequest(state, {
      url: tokenUrl,
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      data: new URLSearchParams({
        grant_type: 'authorization_code',
        code: String(code),
        client_id: DEFAULTS.huaweiClientId,
        redirect_uri: DEFAULTS.huaweiRedirectUri,
        code_verifier: verifier
      }).toString()
    });
    let tokenData = {};
    try { tokenData = JSON.parse(tokenRes.responseText || '{}'); } catch (_) {}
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
    let hwUserId = '';
    let nickName = jwtPayload?.name || jwtPayload?.display_name || '';

    try {
      const infoRes = await httpRequest(state, {
        url: 'https://account.cloud.huawei.com/rest.php?nsp_svc=GOpen.User.getInfo',
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        data: new URLSearchParams({ access_token: tokenData.access_token }).toString()
      });
      const infoData = JSON.parse(infoRes.responseText || '{}');
      if (infoData && !infoData.error) {
        if (infoData.openID) openId = String(infoData.openID).trim();
        if (infoData.unionID) unionId = String(infoData.unionID).trim();
        if (infoData.userID) hwUserId = String(infoData.userID).trim();
        if (infoData.displayName) nickName = String(infoData.displayName).trim();
      }
    } catch (_) {}

    let gsUserId = '';
    try {
      pushStatus({ channel: 'huawei', phase: 'working', message: '正在向游卡 GSSDK 换取华为服用户标识…' });
      const gsAppKey = '78MJnaFXPpHVHnhhF3qLzDx3XrWKWQj2';
      const gsParams = {
        appId: '205',
        channelId: '332',
        packageId: '',
        timestamp: String(Date.now()),
        extension: JSON.stringify({
          playerId: '', playerLevel: '0', playerSSign: '', ts: '',
          accessToken: String(tokenData.access_token || ''),
          unionId, openId,
          realNameStatus: 'true', isAdult: 'true', userAge: '18', channelVersion: ''
        }),
        sdkExtension: JSON.stringify({
          deviceId: randomHex(16), appVersion: '3.9.9', appVersionCode: '399',
          osType: 'android', cpsid: '', sdkVersion: '2.47.0', channelVersion: ''
        })
      };
      gsParams.sign = md5(Object.keys(gsParams).sort().map(k => `${k}=${gsParams[k]}`).join('') + gsAppKey).toLowerCase();
      const gsLoginRes = await httpRequest(state, {
        url: 'https://gssdk-api.dobest.cn/onesdk/login',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        data: JSON.stringify(gsParams)
      });
      const gsLogin = JSON.parse(gsLoginRes.responseText || '{}');
      const d = gsLogin?.data && typeof gsLogin.data === 'object' ? gsLogin.data : null;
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
      }
    } catch (_) {}

    const candidates = [gsUserId, unionId, hwUserId, openId].filter(Boolean);
    const userId = candidates.find(v => v.length <= 64) || candidates[0] || '';
    if (!userId) throw new Error('未能从华为授权结果中获取到账号标识');

    const account = await store.upsert({
      channel: 'huawei', userId, openId, unionId,
      accessToken: String(tokenData.access_token || ''),
      refreshToken: String(tokenData.refresh_token || ''),
      nickName
    });
    const { enterUrl } = await exchangeToOLClassic(state, 'huawei', userId);
    return { enterUrl, account };
  }

  async function startHuaweiQR(state) {
    const pkce = createPkcePair();
    const nonce = randomHex(16);
    const startedAt = Date.now();
    const expected = {
      clientId: DEFAULTS.huaweiClientId,
      redirectUri: DEFAULTS.huaweiRedirectUri,
      state: state.stateToken,
      nonce,
      challenge: pkce.challenge
    };
    pushStatus({ channel: 'huawei', phase: 'working', message: '正在获取华为官方登录二维码…' });
    const loginWay = await huaweiQrPost(state, HUAWEI_QR_AUTH + '/oauth2/ajax/getLoginWay', {
      access_type: 'offline',
      response_type: 'code',
      client_id: DEFAULTS.huaweiClientId,
      ui_locales: 'zh-CN',
      redirect_uri: DEFAULTS.huaweiRedirectUri,
      state: state.stateToken,
      scope: 'openid profile',
      nonce,
      include_granted_scopes: 'true',
      code_challenge_method: 'S256',
      code_challenge: pkce.challenge
    });
    if (loginWay.isSuccess !== 'true' || loginWay.loginInteractInfo?.loginType !== 'CAS_JS_SDK') {
      throw new Error('华为当前未提供扫码登录方式，请改用「网页登录」。');
    }
    const si = loginWay.loginInteractInfo.cas?.casJsSdkInfo;
    const cVersion = loginWay.loginInteractInfo.cas?.casJsSdkAdditionInfo?.cVersion || '';
    if (!si?.pageToken || !si?.pageTokenKey || !si?.hwidConfig) throw new Error('华为扫码配置缺失');
    const rawCfg = JSON.parse(decodeURIComponent(si.hwidConfig));
    const hwCfg = Object.fromEntries(
      Object.entries(rawCfg).map(([k, v]) => [k, typeof v === 'string' ? decodeHtmlEntities(v) : v])
    );
    if (!hwCfg.localStorageID || !hwCfg.cookieVersion || !hwCfg.service || !hwCfg.getqrContent || !hwCfg.asyncURL) {
      throw new Error('华为扫码参数不完整');
    }
    if (hwCfg.clientID !== DEFAULTS.huaweiClientId || hwCfg.localHttpsAjaxPath !== 'https://id1.cloud.huawei.com/CAS/IDM_W') {
      throw new Error('华为应用配置校验未通过');
    }
    huaweiCallbackParams(hwCfg.service, expected);

    const casCall = async (name, body) => {
      const url = queryURL(`${hwCfg.localHttpsAjaxPath}/ajaxHandler/${name}`, {
        cVersion: hwCfg.cookieVersion, reflushCode: String(Math.random())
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
    const qrInfo = await huaweiQrPost(state, qUrl.origin + qUrl.pathname, uniqueParams(qUrl.search.slice(1)));
    if (!qrInfo.content || !qrInfo.qrToken) throw new Error('获取华为二维码失败');
    const qrLink = huaweiQrURL(qrInfo.content);
    const qrParams = uniqueParams(qrLink.search.slice(1));
    if (qrLink.hostname !== 'id1.cloud.huawei.com' || qrLink.pathname !== '/qrcode/login.jsp' || !qrParams.qRCode) {
      throw new Error('华为二维码内容校验失败');
    }
    const qrCodeRaw = (/[?&]qRCode=([^&]*)/.exec(qrInfo.content) || [])[1] || qrParams.qRCode;
    pushStatus({
      channel: 'huawei', phase: 'qr',
      message: '请使用华为手机扫码并确认登录…',
      qrDataUrl: makeQrSvgDataUrl(qrInfo.content),
      qrTip: '请用华为手机（设置 / 华为账号）扫码并确认'
    });

    let pollResult = null;
    let scannedNotified = false;
    while (!state.cancelled) {
      if (Date.now() - startedAt > 300000) throw new Error('华为扫码登录超时，请重试。');
      const poll = await huaweiQrPost(state, pollUrl.href, { qrToken: qrInfo.qrToken });
      const code = String(poll.resultCode);
      if (code === '0') { pollResult = poll; break; }
      if (code === '103000201') throw new Error('华为二维码已过期，请重新扫码。');
      if (code === '103000202' && !scannedNotified) {
        scannedNotified = true;
        pushStatus({ channel: 'huawei', phase: 'scanned', message: '已扫码，请在手机端点击确认登录…' });
      } else if (code !== '103000200' && code !== '103000202') {
        throw new Error(`华为扫码登录未完成 (code=${code})`);
      }
      await sleepWithCancel(state, 2000);
    }
    if (state.cancelled || !pollResult) throw makeCancelledError();
    pushStatus({ channel: 'huawei', phase: 'working', message: '扫码成功，正在换取华为授权码…' });
    const codeBody = { ...huaweiCasBody(si, hwCfg, true), appID: 'com.huawei.hwidweb', qrCode: qrCodeRaw };
    for (const k of ['userID', 'siteID', 'accountType', 'code', 'userAccount', 'opType']) {
      if (pollResult[k] !== undefined) codeBody[k] = pollResult[k];
    }
    let casRes = await casCall('codeRemoteLogin', codeBody);
    if (String(casRes.isSuccess) !== '1' || !casRes.callbackURL) throw new Error('华为 CAS 登录确认失败');
    let cbUrl = decodeHtmlEntities(casRes.callbackURL);
    const cbParsed = huaweiQrURL(cbUrl);
    if (cbParsed.hostname === 'id1.cloud.huawei.com' && cbParsed.pathname === '/CAS/remoteLogin') {
      casRes = await casCall('jsRemoteLogin', huaweiCasBody(si, hwCfg, false));
      if (String(casRes.isSuccess) !== '1' || !casRes.callbackURL) throw new Error('华为 CAS 二次回调失败');
      cbUrl = decodeHtmlEntities(casRes.callbackURL);
    }
    const cbParams = huaweiCallbackParams(cbUrl, expected);
    let authRes = await huaweiQrPost(state, HUAWEI_QR_AUTH + '/oauth2/ajax/login', cbParams, true);
    if (authRes.isSuccess !== 'true') throw new Error('华为 OAuth 授权未通过，请改用「网页登录」。');
    if (!authRes.code) {
      const sig = authRes.signatureInfo;
      const scopes = authRes.scopeInfo;
      if (!sig || !scopes || sig.client_id !== DEFAULTS.huaweiClientId || sig.redirect_uri !== DEFAULTS.huaweiRedirectUri ||
          sig.state !== state.stateToken || !Object.keys(scopes).length ||
          !Object.keys(scopes).every(k => k === 'openid' || k === 'profile')) {
        throw new Error('华为需要额外的权限确认，请改用「网页登录」。');
      }
      authRes = await huaweiQrPost(state, HUAWEI_QR_AUTH + '/oauth2/ajax/authorizeConfirm', {
        ...sig,
        ...(cVersion ? { cVersion } : {}),
        authorize_scope: Object.keys(scopes).join(' '),
        pageToken: si.pageToken
      });
    }
    if (!authRes.code) throw new Error('华为扫码授权未返回授权码');
    const redirectObj = new URL(String(authRes.code));
    if (redirectObj.protocol !== `com.huawei.apps.${DEFAULTS.huaweiClientId}:` || redirectObj.pathname !== '/oauth2redirect') {
      throw new Error('华为授权回调协议不匹配');
    }
    const redirectParams = uniqueParams(redirectObj.search.slice(1));
    if (redirectParams.state !== state.stateToken || redirectParams.error || !redirectParams.code) {
      throw new Error('华为授权码校验失败: ' + (redirectParams.error || 'state 不匹配'));
    }
    return finishHuaweiOAuthCode(state, redirectParams.code, pkce.verifier, HUAWEI_QR_AUTH + '/oauth2/v3/token');
  }

  async function startHuaweiWeb(state) {
    const pkce = createPkcePair();
    const authUrl = queryURL('https://oauth-login.cloud.huawei.com/oauth2/v3/authorize', {
      response_type: 'code',
      client_id: DEFAULTS.huaweiClientId,
      redirect_uri: DEFAULTS.huaweiRedirectUri,
      scope: 'openid profile',
      state: state.stateToken,
      code_challenge: pkce.challenge,
      code_challenge_method: 'S256'
    });
    pushStatus({ channel: 'huawei', phase: 'popup', message: '请在弹出的华为官方窗口完成登录授权…' });
    const msg = await openAuthPopup(state, {
      url: authUrl,
      title: '华为账号授权登录',
      onNavigate(targetUrl, event) {
        try {
          const u = new URL(targetUrl);
          if (u.protocol === `com.huawei.apps.${DEFAULTS.huaweiClientId}:` && u.pathname === '/oauth2redirect') {
            event?.preventDefault?.();
            return {
              code: u.searchParams.get('code') || '',
              state: u.searchParams.get('state') || '',
              error: u.searchParams.get('error') || ''
            };
          }
        } catch (_) {}
      }
    });
    if (msg.state !== state.stateToken) throw new Error('华为授权 state 不匹配');
    if (!msg.code) throw new Error('华为授权未返回 code: ' + (msg.error || '已拒绝'));
    return finishHuaweiOAuthCode(state, msg.code, pkce.verifier);
  }

  // ---------- Honor ----------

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
    return httpRequest(state, {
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
    const parsed = JSON.parse(res.responseText || '');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('荣耀接口响应格式异常');
    return parsed;
  }

  async function honorAuthorizeWithServiceToken(state, { derivedService, device, siteId, scope }) {
    const authState = randomHex(12);
    const authUrl = queryURL(HONOR_AUTHORIZE_ORIGIN + '/oauth2/v3/authorize', {
      response_type: 'code',
      client_id: DEFAULTS.honorAppId,
      redirect_uri: 'honorid://redirect_url',
      scope,
      access_type: 'offline',
      state: authState
    });
    const pageRes = await honorRequest(state, authUrl, undefined, { useJar: true });
    if (pageRes.status !== 200) throw new Error(`荣耀 OAuth 授权页返回 HTTP ${pageRes.status}`);
    const fields = parseHtmlHiddenInputs(pageRes.responseText || '');
    if (!fields.flowID || !fields.v) throw new Error('荣耀 OAuth 授权页缺少必要表单字段');
    fields.sso_st = derivedService;
    fields.package_name = DEFAULTS.honorPackageName;
    fields.device_type = '9';
    fields.device_id = device;
    if (siteId) fields.siteID = siteId;
    else delete fields.siteID;

    const loginRes = await honorRequest(state, HONOR_AUTH_LOGIN_ORIGIN + '/oauth2/v3/login', fields, {
      useJar: true,
      headers: { Origin: HONOR_AUTHORIZE_ORIGIN, Referer: authUrl }
    });
    const loc = loginRes.headers.location || '';
    if (loc) {
      const code = extractHonorRedirectCode(loc, authState);
      if (code) return code;
    }
    const inlineMatch = /(?:honorid:\/\/redirect_url|com\.hihonor\.apps\.\d+:\/oauth2redirect)\?[^\s"'<>]+/i.exec(String(loginRes.responseText || ''));
    return inlineMatch ? extractHonorRedirectCode(inlineMatch[0], authState) : '';
  }

  async function startHonorQR(state) {
    const device = randomHex(16);
    const appId = DEFAULTS.honorAppId;
    const pkgName = DEFAULTS.honorPackageName;

    pushStatus({ channel: 'honor', phase: 'working', message: '正在向荣耀服务器申请登录二维码…' });
    const qrInfo = await honorJSON(state, HONOR_QR_ORIGIN + '/DimensionalCode/getqrInfo', {
      version: '60101', appID: 'com.hihonor.id', loginChannel: '7000700',
      reqClientType: '701', confirmFlag: '1', lang: 'zh-CN'
    });
    const qrContent = typeof qrInfo.content === 'string' ? qrInfo.content.trim() : '';
    const qrToken = typeof qrInfo.qrToken === 'string' ? qrInfo.qrToken.trim() : '';
    if (!qrContent || !qrToken || qrContent.length > 8192) throw new Error('荣耀服务器未返回有效的二维码内容');
    const qrLink = honorURL(qrContent);
    const qp = uniqueParams(qrLink.search.slice(1));
    if (!HONOR_QR_HOSTS.has(qrLink.hostname) || qrLink.pathname !== '/qrcode/login.jsp' ||
        qp.reqClientType !== '701' || qp.qrSiteID !== '1' || qp.loginChannel !== '7000700' || !qp.qRCode) {
      throw new Error('荣耀二维码参数校验未通过');
    }
    pushStatus({
      channel: 'honor', phase: 'qr',
      message: '请用荣耀手机扫码并在手机上点击确认…',
      qrDataUrl: makeQrSvgDataUrl(qrContent),
      qrTip: '请用荣耀手机（设置 / 荣耀账号）扫码并确认'
    });

    let pollRes = null;
    const deadline = Date.now() + 180000;
    while (!state.cancelled && Date.now() < deadline) {
      pollRes = await honorJSON(state, HONOR_QR_ORIGIN + '/DimensionalCode/async', { qrToken });
      const code = String(pollRes.resultCode ?? '');
      if (code === '0') break;
      if (code === '103000201') throw new Error('荣耀登录二维码已过期，请重新点击扫码登录');
      if (code === '103000202') {
        pushStatus({ channel: 'honor', phase: 'scanned', message: '已扫码，请在荣耀手机上点击确认登录…' });
      } else if (code !== '103000200') {
        throw new Error(`荣耀扫码被拒绝或已取消 (code=${code})`);
      }
      await sleepWithCancel(state, 2000);
    }
    if (state.cancelled) throw makeCancelledError();
    if (!pollRes || String(pollRes.resultCode) !== '0') throw new Error('等待荣耀扫码确认超时');

    const owner = String(pollRes.userID ?? '').trim();
    const scanCode = String(pollRes.code ?? '').trim();
    const accountType = String(pollRes.accountType ?? '').trim();
    if (!owner || !scanCode || !accountType) throw new Error('荣耀扫码确认结果缺少必要字段');
    if (String(pollRes.siteID) !== qp.qrSiteID) throw new Error('荣耀扫码站点标识不匹配');
    const userAccount = String(pollRes.userAccount ?? '').slice(0, 32768);

    pushStatus({ channel: 'honor', phase: 'working', message: '扫码成功，正在换取荣耀账号凭证…' });
    const xmlBody = '<?xml version="1.0" encoding="UTF-8"?><LoginByQrCodeReq>' + honorBuildXML({
      version: '60101', accountType, userAccount, userID: owner,
      qrCode: qp.qRCode, qrSiteID: qp.qrSiteID, code: scanCode,
      appID: 'com.hihonor.id', reqClientType: '7', loginChannel: '7000700',
      osVersion: '', plmn: '', uuid: device, languageCode: 'zh-CN',
      deviceSecure: '0', mainAcctLogin: '1', clientID: appId, riskToken: '', loginType: '1'
    }) + '<deviceInfo>' + honorBuildXML({
      deviceID: device, deviceType: '9', terminalType: 'Chrome Web', deviceAliasName: 'Chrome Web'
    }) + '</deviceInfo></LoginByQrCodeReq>';

    const accRes = await honorRequest(state, HONOR_ACCOUNT_ORIGIN + '/AccountServer/IDM/loginByQrCode', xmlBody, {
      rawBody: true,
      headers: {
        'Content-Type': 'text/html; charset=UTF-8',
        Authorization: String(Date.now()),
        PKG: 'com.hihonor.id', UUID: device, 'x-apk-version': '9.0.2.351'
      }
    });
    if (accRes.status !== 200) throw new Error(`荣耀账号服务返回 HTTP ${accRes.status}`);
    let serviceToken = honorParseLoginXML(accRes.responseText || '', owner);
    const derivedService = serviceToken.slice(0, 20) + sha256Hex(`${serviceToken}:${pkgName}`);
    serviceToken = '';

    const callSilentToken = scope => honorJSON(state, queryURL(HONOR_AUTH_ORIGIN + '/oauth2/v3/silent_token', {
      Version: '60101', cVersion: '9.0.2.351', client_id: appId
    }), {
      grant_type: 'service_token', service_token: derivedService, scope,
      device_type: '9', package_name: pkgName, siteId: qp.qrSiteID,
      device_id: device, client_id: appId, need_code: 'true', app_version: DEFAULTS.honorAppVersion
    }, {
      headers: { PKG: pkgName, APPID: appId, UUID: device, 'x-apk-version': '9.0.2.351' }
    });

    let tokenRes = await callSilentToken('openid');
    if (String(tokenRes.error) === '1301') tokenRes = await callSilentToken('openid profile');
    const oauthOpenId = typeof tokenRes.open_id === 'string' ? tokenRes.open_id.trim() : '';
    let oauthCode = typeof tokenRes.code === 'string' ? tokenRes.code.trim() : '';
    if ((!oauthOpenId || !oauthCode) && String(tokenRes.error) === '1301') {
      oauthCode = await honorAuthorizeWithServiceToken(state, { derivedService, device, siteId: qp.qrSiteID, scope: 'openid' });
      if (!oauthCode) {
        throw new Error('该荣耀账号尚未在手机端授权过《三国杀 OL》（error=1301），请先在荣耀版客户端登录一次后再扫码。');
      }
    }
    if (!oauthCode) throw new Error('荣耀静默授权失败，请重试');

    pushStatus({ channel: 'honor', phase: 'working', message: '正在向荣耀游戏中心换取聚合登录凭证…' });
    const gameRes = await honorJSON(state, HONOR_GAME_ORIGIN + '/game/union/sdk/v1/aggregate/login', {
      amsPackageName: 'com.hihonor.gameassistant.gameservice',
      appId, oauthCode, realNameAuthMode: 0, scene: 0, trackingStr: '',
      tInfo: { pName: pkgName, apkVer: DEFAULTS.honorSdkVersionCode, apkVerName: DEFAULTS.honorSdkVersion, language: 'zh-CN' }
    }, {
      jsonBody: true,
      headers: { apkVer: String(DEFAULTS.honorSdkVersionCode), 'Area-Id': 'CN', 'sdk-version': DEFAULTS.honorSdkVersion }
    });
    const loginData = (gameRes.loginData && typeof gameRes.loginData === 'object') ? gameRes.loginData : gameRes;
    const data = loginData?.data && typeof loginData.data === 'object' ? loginData.data : null;
    const union = data?.unionToken && typeof data.unionToken === 'object' ? data.unionToken : null;
    if (!loginData || loginData.errorCode !== 0 || !data || !union) {
      throw new Error(`荣耀游戏中心登录被拒 (errorCode=${loginData?.errorCode ?? gameRes.code ?? 'unknown'})`);
    }
    if (String(data.appId) !== appId || (oauthOpenId && String(union.openId) !== oauthOpenId)) {
      throw new Error('荣耀游戏中心返回账号与应用标识不匹配');
    }
    if (data.realInfo?.hasRealName !== true || data.realInfo?.isAdult !== true || data.isChildAccount) {
      throw new Error('该荣耀账号未完成成年实名认证，请在荣耀官方客户端完成确认后再登录');
    }
    const honorOpenId = String(union.openId || '').trim();
    const unionToken = String(union.token || '').trim();
    if (!honorOpenId || !unionToken) throw new Error('荣耀游戏中心未返回有效的 unionToken');
    state.cookies.clear();

    let gsUserId = '';
    let gsSession = '';
    try {
      pushStatus({ channel: 'honor', phase: 'working', message: '正在向游卡 GSSDK 换取荣耀服登录票据…' });
      const gsAppKey = '78MJnaFXPpHVHnhhF3qLzDx3XrWKWQj2';
      const gsParams = {
        appId: '205', channelId: '50027', packageId: '', timestamp: String(Date.now()),
        extension: JSON.stringify({ token: unionToken, realNameStatus: 'true', isAdult: 'true', userAge: '18' }),
        sdkExtension: JSON.stringify({
          deviceId: device, appVersion: DEFAULTS.honorAppVersion, appVersionCode: DEFAULTS.honorAppVersionCode,
          osType: 'android', cpsid: '', sdkVersion: '2.47.0', channelVersion: DEFAULTS.honorSdkVersion
        })
      };
      gsParams.sign = md5(Object.keys(gsParams).sort().map(k => `${k}=${gsParams[k]}`).join('') + gsAppKey).toLowerCase();
      const gsLoginRes = await httpRequest(state, {
        url: 'https://gssdk-api.dobest.cn/onesdk/login',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        data: JSON.stringify(gsParams)
      });
      const gsLogin = JSON.parse(gsLoginRes.responseText || '{}');
      const d = gsLogin?.data && typeof gsLogin.data === 'object' ? gsLogin.data : null;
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
      }
    } catch (_) {}

    const userId = gsUserId || honorOpenId;
    const loginTicket = gsSession || userId;
    if (!loginTicket) throw new Error('未能从荣耀授权结果中获取到登录票据');
    const nickName = typeof data.displayName === 'string' ? data.displayName.trim() : '';
    const { enterUrl } = await exchangeToOLClassic(state, 'honor', loginTicket);
    const account = await store.upsert({ channel: 'honor', userId, session: gsSession, openId: honorOpenId, nickName });
    return { enterUrl, account };
  }

  // ---------- Unified Flow Runner ----------

  async function runAndOpen(channel, runner) {
    const state = beginFlow(channel);
    try {
      const result = await runner(state);
      if (state.cancelled || activeFlow !== state) return { cancelled: true };
      activeFlow = null;
      pushStatus({ channel, phase: 'entering', message: `登录成功，正在进入 ${OL_CHANNELS[channel].name} 服…` });
      await openGameTab({
        channelId: channel,
        accountId: result.account?.tabKey || null,
        label: result.account ? formatPublicAccount(result.account).title : '',
        enterUrl: result.enterUrl
      });
      pushStatus({ channel, phase: 'idle', message: '' });
      return { ok: true };
    } catch (err) {
      if (activeFlow === state) activeFlow = null;
      if (err?.cancelled) {
        pushStatus({ channel, phase: 'idle', message: err.message || '已取消登录' });
        return { cancelled: true };
      }
      pushStatus({ channel, phase: 'error', error: err?.message || '渠道登录失败，请重试' });
      throw err;
    }
  }

  async function handle(request) {
    const action = request.action;
    if (action === 'android:list') {
      const all = await store.listPublic();
      return {
        channels: ANDROID_CHANNELS.map(ch => ({
          ...ch,
          accounts: all.filter(item => item.channel === ch.id)
        }))
      };
    }
    if (action === 'android:cancel') {
      cancelActive('已取消当前登录');
      pushStatus({ channel: request.channel || '', phase: 'idle', message: '' });
      return { ok: true };
    }
    if (action === 'android:vivo-pick') {
      if (activeFlow?.channel === 'vivo' && activeFlow.resolvePicker && typeof request.subId === 'string') {
        activeFlow.resolvePicker(request.subId);
        return { ok: true };
      }
      throw new Error('当前没有等待选择的 vivo 小号列表');
    }
    const channel = request.channel;
    if (!isAndroidChannel(channel)) throw new Error('不支持的安卓渠道');

    if (action === 'android:rename') {
      return store.rename(channel, request.id, request.label);
    }
    if (action === 'android:delete') {
      return store.remove(channel, request.id);
    }
    if (action === 'android:login-qr') {
      if (channel === 'xiaomi') return runAndOpen(channel, startXiaomiQR);
      if (channel === 'vivo') return runAndOpen(channel, state => startVivoQR(state, null));
      if (channel === 'huawei') return runAndOpen(channel, startHuaweiQR);
      if (channel === 'honor') return runAndOpen(channel, startHonorQR);
      throw new Error('该渠道不支持直接扫码登录，请使用网页登录');
    }
    if (action === 'android:login-web') {
      if (channel === 'xiaomi') return runAndOpen(channel, startXiaomiWeb);
      if (channel === 'oppo') return runAndOpen(channel, startOppoWeb);
      if (channel === 'vivo') return runAndOpen(channel, state => startVivoWeb(state, null));
      if (channel === 'huawei') return runAndOpen(channel, startHuaweiWeb);
      throw new Error('该渠道请使用扫码登录');
    }
    if (action === 'android:login-direct') {
      const raw = String(request.value || '').trim();
      if (channel === 'xiaomi') {
        const creds = parseSavedXiaomiJSON(raw);
        return runAndOpen(channel, async state => {
          if (creds.oauth) await store.upsert({ channel: 'xiaomi', ...creds.oauth });
          return runXiaomiCredentials(state, creds);
        });
      }
      if (channel === 'huawei') {
        if (!raw) throw new Error('请先输入华为 user_id / playerId');
        return runAndOpen(channel, async state => {
          const { enterUrl } = await exchangeToOLClassic(state, 'huawei', raw);
          const account = await store.upsert({ channel: 'huawei', userId: raw });
          return { enterUrl, account };
        });
      }
      if (channel === 'honor') {
        if (!raw) throw new Error('请先输入荣耀 user_id / openId');
        return runAndOpen(channel, async state => {
          const { enterUrl } = await exchangeToOLClassic(state, 'honor', raw);
          const account = await store.upsert({ channel: 'honor', userId: raw });
          return { enterUrl, account };
        });
      }
      throw new Error('该渠道不支持直登参数');
    }
    if (action === 'android:login-account') {
      const acc = await store.get(channel, request.id);
      if (!acc) throw new Error('未找到该已保存账号，请重新登录');
      if (channel === 'vivo') {
        const mode = request.mode === 'web' ? 'web' : 'qr';
        return runAndOpen(channel, state => mode === 'web' ? startVivoWeb(state, acc) : startVivoQR(state, acc));
      }
      return runAndOpen(channel, async state => {
        try {
          if (channel === 'xiaomi') {
            return await runXiaomiCredentials(state, { oauth: { uuid: acc.uuid, st: acc.st }, game: null });
          }
          if (channel === 'oppo') {
            const { enterUrl } = await exchangeToOLClassic(state, 'oppo', acc.ssoid);
            const updated = await store.upsert({ channel: 'oppo', ssoid: acc.ssoid, nickName: acc.nickName });
            return { enterUrl, account: updated };
          }
          if (channel === 'huawei') {
            const { enterUrl } = await exchangeToOLClassic(state, 'huawei', acc.userId);
            const updated = await store.upsert(acc);
            return { enterUrl, account: updated };
          }
          if (channel === 'honor') {
            const { enterUrl } = await exchangeToOLClassic(state, 'honor', acc.session || acc.userId);
            const updated = await store.upsert(acc);
            return { enterUrl, account: updated };
          }
        } catch (err) {
          if (err?.authExpired) {
            await store.remove(acc.channel, acc.id);
            const disp = formatPublicAccount(acc);
            throw new Error(`账号「${disp.title}」授权已失效，已自动删除，请重新登录授权`);
          }
          throw err;
        }
      });
    }
    throw new Error('未知的安卓渠道操作');
  }

  return {
    handle,
    store,
    cancelActive,
    channels: ANDROID_CHANNELS,
    isAndroidChannel
  };
}

module.exports = {
  ANDROID_CHANNELS,
  isAndroidChannel,
  createAndroidChannels,
  createAndroidAccountStore,
  xiaomiCipher,
  vivoCipher,
  vivoRoster,
  parseSavedXiaomiJSON,
  makeQrSvgDataUrl
};
