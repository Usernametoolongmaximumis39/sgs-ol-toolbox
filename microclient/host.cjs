'use strict';
const { app, BrowserView, BrowserWindow, clipboard, dialog, globalShortcut, ipcMain, net, screen, session, shell } = require('electron');
const windowPreferences = typeof MicroclientWindowPreferences === 'undefined' ? null
  : MicroclientWindowPreferences.createWindowPreferences({ app, screen });
// The official shell creates its main window first. Resize it once only;
// payment/login popups and subsequent user resizing retain their own sizes.
app.once('browser-window-created', (_, window) => windowPreferences?.apply(window));
const fs = require('fs');
const path = require('path');
const code = fs.readFileSync(path.join(__dirname, 'toolbox.js'), 'utf8');
const installedPackage = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')); } catch (_) { return {}; } })();
const CHANNELS = [{ id: 1, name: '官服' }, { id: 3, name: '4399' }, { id: 5, name: '快玩' },
  { id: 9, name: '百度' }];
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
  return CHANNELS.map(channel => {
    const source = login[channel.id - 1];
    return { ...channel, url: typeof MicroclientAccounts === 'undefined' ? source : MicroclientAccounts.channelURL(channel.id, source) };
  }).filter(channel => typeof channel.url === 'string' && !!channel.url);
}
// The stock primary webview reads this table after ready. Use the same HTTPS
// destination as new tabs, without editing package.json or the updater table.
app.once('ready', () => {
  if (typeof MicroclientAccounts === 'undefined' || !Array.isArray(global.LoginURL)) return;
  const login = global.LoginURL.slice();
  for (const { id, url } of channelList()) login[id - 1] = url;
  global.LoginURL = login;
});
function channelPackageId(fallback) {
  const channels = channelList();
  if (typeof MicroclientAccounts !== 'undefined') {
    const primary = MicroclientAccounts.readTabs(path.dirname(channelFile()), channels)?.tabs.find(tab => tab.id === 'primary');
    if (primary) return primary.channelId;
  }
  const saved = readChannel();
  if (saved === 7) return 1;
  if (saved !== null && channels.some(channel => channel.id === saved)) return saved;
  const value = Number(fallback);
  return Number.isInteger(value) && value > 0 && value !== 7 ? value : 1;
}
function channelState() {
  const channels = channelList();
  const installed = Number.isInteger(Number(installedPackage.packageId)) ? Number(installedPackage.packageId) : 1;
  const running = Number.isInteger(Number(global.PackageId)) ? Number(global.PackageId) : installed;
  return { running: running === 7 ? 1 : running, channels };
}
if (typeof module !== 'undefined') module.exports = { channelPackageId };
const mainFrames = new WeakMap();
const scriptObservations = new WeakMap();
const crypto = require('crypto');
const https = require('https');
const PUBLIC_UPDATE_FALLBACK = '__SGS_PUBLIC_UPDATE_ORIGIN__';
const BETA_ORIGIN = '__SGS_BETA_ORIGIN__';
const isBeta = BETA_ORIGIN.startsWith('https://');
const UPDATE_SOURCES = [
  '__SGS_GITHUB_ROOT__microclient/',
  ...(PUBLIC_UPDATE_FALLBACK.startsWith('https://') ? [PUBLIC_UPDATE_FALLBACK + '/microclient/'] : [])
];
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const versionOf = source => { const match = /^\/\/ 三国杀OL工具箱 · 微端 (?:LITE|FULL|MAX) · (\d+\.\d+\.\d+)\r?\n/.exec(source); return match && match[1]; };
const maxInstalled = code.startsWith('// 三国杀OL工具箱 · 微端 MAX · ');
const compare = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i] ? 1 : -1; return 0; };
function updateFile() { return path.join(app.getPath('userData'), isBeta ? 'sgs-toolbox-beta-script-update.json' : 'sgs-toolbox-script-update.json'); }
function valid(entry) { return entry && typeof entry.source === 'string' && Buffer.byteLength(entry.source) <= 12 * 1024 * 1024 && versionOf(entry.source) === entry.version && (!isBeta || /^0\.7\.\d+$/.test(entry.version) && entry.source.split('\n', 2)[1] === '// BETA 0.7') && hash(entry.source) === entry.sha256; }
function loadUpdate() {
  try { const value = JSON.parse(fs.readFileSync(updateFile(), 'utf8')); return valid(value.current) && compare(value.current.version, versionOf(code) || '0.0.0') > 0 ? value : null; }
  catch (_) { return null; }
}
function saveUpdate(value) { saveLocalJSON(updateFile(), value); }
function saveLocalJSON(file, value) {
  const temp = file + '.tmp';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try { fs.writeFileSync(temp, JSON.stringify(value), { mode: 0o600 }); fs.renameSync(temp, file); }
  finally { try { fs.unlinkSync(temp); } catch (_) {} }
}
const githubDownloads = typeof MicroclientGithub === 'undefined' ? null :
  MicroclientGithub.createGithubDownloads({ net, session, adaptive: true, edgeOrigin: isBeta ? '' : PUBLIC_UPDATE_FALLBACK, enabled: githubAccelerationEnabled });
function startDownload(url, limit, timeout, label = '更新', resource) {
  if (PUBLIC_UPDATE_FALLBACK && url.startsWith(PUBLIC_UPDATE_FALLBACK + '/') && !githubAccelerationEnabled())
    throw new Error('已关闭公共加速节点');
  // A retired URL is never an ordinary HTTPS fallback, even with acceleration disabled.
  if (githubDownloads && MicroclientGithub.isRetiredDownload(new URL(url))) throw new Error('旧下载服务已关闭');
  if (!resource?.body && !resource?.headers && githubDownloads?.supports(url, resource?.sha256)) {
    return githubDownloads.start(url, limit, { timeoutMs: timeout, label, sha256: resource?.sha256,
      validate: resource?.validate, authenticated: resource?.authenticated });
  }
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
function download(url, limit, timeout, options, setCancel) {
  const job = startDownload(url, limit, timeout, '更新', options);
  setCancel?.(job.cancel);
  return job.promise;
}
function scriptManifest(bytes) {
  const manifest = JSON.parse(bytes.toString('utf8'));
  if (manifest?.format !== 'sgs-toolbox-script-v1' || (isBeta && (manifest.channel !== 'beta' || !/^0\.7\.\d+$/.test(manifest.version))) || ![1, 2].includes(manifest.hostApi) ||
      typeof manifest.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(manifest.version) ||
      typeof manifest.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(manifest.sha256) ||
      !Number.isInteger(manifest.bytes) || manifest.bytes < 1 || manifest.bytes > 12 * 1024 * 1024) {
    throw new Error('脚本更新清单无效或需要新版接入层');
  }
  return manifest;
}
const contentCache = typeof MicroclientContentCache === 'undefined' ? null : MicroclientContentCache.createContentCache({
  directory: () => app.getPath('userData'), startDownload, builtInAudio: MICROCLIENT_BUILT_IN_AUDIO,
  builtIn: MICROCLIENT_MATERIALS, betaOrigin: isBeta ? BETA_ORIGIN : '', onChange: value => publishShellState('sgs-toolbox-material-state', value),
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
  const read = (base, file, limit, timeout, options) => base ? download(base + file, limit, timeout, options) : localSync.cache('microclient/' + file, limit);
  for (const base of [...(!isBeta && localSync ? [null] : []), ...UPDATE_SOURCES]) {
    try {
      const metadata = await read(base, 'update.json', 16384, 10000, { validate: scriptManifest });
      if (!metadata) continue;
      const manifest = scriptManifest(metadata);
      const newer = compare(manifest.version, current.version) > 0;
      if (action === 'check' || !newer) return { version: manifest.version, current: current.version, newer, rollback: !!(saved && valid(saved.previous)) };
      const bytes = await read(base, 'toolbox.js', 12 * 1024 * 1024, 20000, { sha256: manifest.sha256 });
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
const runtime = boot && runtimeTools?.createRuntimeUpdater({ bootstrap: boot, sources: UPDATE_SOURCES, download, beta: isBeta });
const shellFile = typeof path.resolve === 'function' ? path.resolve(boot?.installDir || __dirname, '..', 'index_wd.html') : null;
const shells = new Set();
let runningScript = null, scriptCheck = null, scriptError = null, busy = null, revision = 0;
let scriptErrorAuto = false, runtimeErrorAuto = false, lastUpdate = null;
let coreOperationDone = null, startupSynced = null;

function corePrefsFile() { return path.join(app.getPath('userData'), 'sgs-toolbox-core-prefs.json'); }
function corePrefsIO() { return runtimeTools || require('./runtime-cache.cjs'); }
function githubAccelerationEnabled() {
  return corePrefsIO().readJSON(corePrefsFile(), 4096)?.githubAcceleration !== false;
}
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
    busy, revision, autoUpdate: autoUpdateEnabled(), contentCache: contentCache?.enabled(), materials: contentCache?.status(),
    githubAcceleration: githubDownloads ? githubAccelerationEnabled() : undefined, lastUpdate,
    taoyuanVersion: taoyuan?.version,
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
  if (shells.size) publishShellState('sgs-toolbox-core-state', coreStatus());
}

function publishShellState(name, value) {
  if (!shells.size) return;
  const status = JSON.stringify(value);
  for (const shell of shells) {
    try {
      if (!shell.isDestroyed() && isShell(shell.getURL())) {
        shell.executeJavaScript('window.dispatchEvent(new CustomEvent("' + name + '", { detail: ' + status + ' }))').catch(() => {});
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
  const file = isBeta && path.join(app.getPath('userData'), 'sgs-toolbox-beta-check.json');
  if (file) {
    const age = Date.now() - corePrefsIO().readJSON(file, 4096)?.checked;
    if (age >= 0 && age < 48 * 3600000) return;
  }
  await runCoreOperation('check', async operations => {
    await checkUpdates(operations);
    await installAvailable(operations, true);
    if (file && !scriptError && !coreStatus().runtime.error) corePrefsIO().writeJSON(file, { checked: Date.now() });
  }, true);
}

async function handleCore(request) {
  const { action } = request;
  if (action === 'core:status') return coreStatus();
  if (action === 'core:open-taoyuan' && taoyuan) return taoyuan.open();
  if (action === 'core:set-auto-update') {
    if (typeof request.enabled !== 'boolean') throw new Error('启动时自动更新开关必须为布尔值');
    corePrefsIO().writeJSON(corePrefsFile(), { ...corePrefsIO().readJSON(corePrefsFile(), 4096), autoUpdate: request.enabled });
    notifyCore();
    return coreStatus();
  }
  if (action === 'core:set-github-acceleration' && githubDownloads) {
    if (typeof request.enabled !== 'boolean') throw new Error('GitHub 下载加速开关必须为布尔值');
    corePrefsIO().writeJSON(corePrefsFile(), { ...corePrefsIO().readJSON(corePrefsFile(), 4096), githubAcceleration: request.enabled });
    if (!request.enabled) githubDownloads.disable();
    notifyCore();
    return coreStatus();
  }
  if (action === 'core:set-content-cache' && contentCache) {
    contentCache.setEnabled(request.enabled);
    notifyCore();
    return coreStatus();
  }
  if (contentCache && /^core:materials-(check|download|update|cancel)$/.test(action)) {
    const operation = action.slice('core:materials-'.length);
    if (operation === 'cancel') contentCache.cancel();
    else void contentCache.manual(operation);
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
  const asset = message.sha256 !== undefined;
  if (asset && (typeof url !== 'string' || !githubDownloads?.supports(url, message.sha256) ||
      !/\.(?:atlas|png|webp|mp3)$/.test(url) && !/\/ol-skins\/[^?#]+\/dynamic\/\w+\.json$/.test(url) ||
      range !== undefined || !Number.isSafeInteger(limit) || limit < 1 || limit > 8 * 1024 * 1024 ||
      typeof message.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(message.sha256))) throw new Error('素材下载参数无效');
  const request = asset ? { url, limit, sha256: message.sha256, timeout: 20000, label: '素材' }
    : MobileSkinSecurity.toolboxDownloadRequest(url, limit, range);
  const label = request.label || '移动版皮肤资源';
  let jobs = mobileSkinJobs.get(event.sender);
  if (!jobs) mobileSkinJobs.set(event.sender, jobs = new Map());
  if (jobs.has(id) || jobs.size >= 24) throw new Error(`${label}下载请求过多，请稍后重试`);
  const address = request.url;
  const job = startDownload(address, request.limit, request.timeout, label, request);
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
        response.once('aborted', () => reject(new Error('私有同步响应已中断')));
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
const taoyuan = typeof MicroclientTaoyuan === 'undefined' ? null : MicroclientTaoyuan.register({
  app, BrowserWindow, session, dialog, ipcMain, topFrameURL, download, installDir: boot?.installDir || __dirname,
  isGame: (page, url) => isGameURL(url) && accounts?.isUserGame(page),
  ...MICROCLIENT_TAOYUAN
});
const accounts = typeof MicroclientAccounts === 'undefined' ? null : MicroclientAccounts.register({
  app, BrowserView, BrowserWindow, dialog, globalShortcut, screen, ipcMain, session, channelState,
  shellFile: path.resolve(__dirname, '..', 'index_wd.html'), isGameURL, topFrameURL, download, taoyuan,
  downloadNews: url => startDownload(url, 2 * 1024 * 1024, 10_000, '官网资讯').promise.then(bytes => bytes.toString('utf8'))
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
const localSync = typeof MicroclientLocalSync === 'undefined' ? null : MicroclientLocalSync.createLocalSync({ app, githubDownloads });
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
const sharedPlugins = typeof MicroclientPluginStore === 'undefined' ? null : MicroclientPluginStore.createPluginStore(
  () => app.getPath('userData'), () => MicroclientPluginStore.getBundledPlugins(code));
const pluginClients = new Set();
function notifyPluginClients(sender, reloadId) {
  for (const contents of pluginClients) {
    if (contents === sender || contents.isDestroyed() || !accounts.tabId(contents) || !isGameURL(contents.getURL())) continue;
    try { contents.send('sgs-toolbox:shared-plugins-changed:v1', reloadId); } catch (_) {}
  }
}
// The game renderer may ask, but cannot supply the decision. Route the
// verified manifest only to the trusted desktop shell showing that game.
const permissionJobs = new WeakMap();
async function askPluginPermission(event, request, primary) {
  const sender = event.sender, frame = mainFrames.get(sender);
  const requestId = request.requestId;
  if (typeof requestId !== 'string' || !/^[a-f0-9]{32}$/.test(requestId)) throw new Error('无效的权限请求');
  let jobs = permissionJobs.get(sender);
  if (request.action === 'permission-cancel') {
    jobs?.get(requestId)?.();
    return {};
  }
  if (!jobs) permissionJobs.set(sender, jobs = new Map());
  if (jobs.has(requestId) || jobs.size >= 8) return { decision: 'dismiss' };
  const token = crypto.randomBytes(16).toString('hex');
  // A parked shell may also point to the active guest. Never put the
  // permission prompt on a hidden page or accept a newly hidden reply.
  const visible = shell => !sender.isDestroyed() && mainFrames.get(sender) === frame &&
    !shell.isDestroyed() && shells.has(shell) && isShell(shell.getURL()) &&
    accounts.toolsVisible(shell) && accounts.toolsGuest(shell).contents === sender;
  const invoke = (shell, message) => shell.executeJavaScript(
    'window.__SGS_TOOLBOX_PLUGIN_PERMISSION__?.(JSON.parse(' + JSON.stringify(JSON.stringify(message)) + '))');
  let target, finish;
  const cancelled = new Promise(resolve => { finish = resolve; });
  const cancel = () => {
    if (jobs.get(requestId) !== cancel) return;
    jobs.delete(requestId);
    finish('dismiss');
    if (target && !target.isDestroyed() && shells.has(target) && isShell(target.getURL())) {
      void invoke(target, { token, cancel: true }).catch(() => {});
    }
  };
  jobs.set(requestId, cancel);
  const timer = setTimeout(cancel, 120000);
  try {
    return await sharedPlugins.request(request, primary, async data => {
      if (jobs.get(requestId) !== cancel) return 'dismiss';
      target = [...shells].find(visible);
      if (!target) return 'dismiss';
      const decision = await Promise.race([invoke(target, { token, data }), cancelled]);
      return jobs.get(requestId) === cancel && visible(target) ? decision : 'dismiss';
    });
  } finally {
    clearTimeout(timer);
    if (jobs.get(requestId) === cancel) jobs.delete(requestId);
  }
}
ipcMain.handle('sgs-toolbox:shared-plugins:v1', async (event, request) => {
  const tabId = accounts?.tabId(event.sender);
  if (!sharedPlugins || !tabId || !allowed(event)) throw new Error('共享插件库仅供微端游戏页访问');
  pluginClients.add(event.sender);
  const { changed, reloadId, ...result } = request?.action === 'permission-request' || request?.action === 'permission-cancel'
    ? await askPluginPermission(event, request, tabId === 'primary')
    : await sharedPlugins.request(request, tabId === 'primary');
  if (changed?.length) notifyPluginClients(event.sender, reloadId);
  return result;
});

const readMarket = typeof MicroclientPluginStore === 'undefined' ? null : MicroclientPluginStore.createMarketDownloads();
// A start page and the game can live in separate BrowserViews. Only the
// main process owns pending receipts. Never persist attachments or mail tokens.
const pendingTickets = new Map(), ticketNotices = new Map();
let ticketFile;
function loadTickets() {
  if (ticketFile) return;
  const file = path.join(app.getPath('userData'), isBeta ? 'sgs-feedback-beta.json' : 'sgs-feedback.json');
  let rows = [];
  try { rows = JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  for (const {receipt, owner, created} of rows) {
    if (/^[a-f0-9]{64}$/.test(receipt) && (!owner || ticketOwner(owner)) && Number.isFinite(created)) {
      pendingTickets.set(receipt, {receipt, owner, created});
    }
  }
  ticketFile = file;
}
function ticketOwner(id) { return typeof id === 'string' && /^[1-9][0-9]{0,31}$/.test(id) ? id : ''; }
function saveTickets() {
  saveLocalJSON(ticketFile, [...pendingTickets.values()].map(({receipt,owner,created}) => ({receipt,owner,created})));
}
function forgetTicket(job) {
  pendingTickets.delete(job.receipt);
  try { saveTickets(); } catch (error) { pendingTickets.set(job.receipt,job); throw error; }
}
async function registerTicket(shell, receipt) {
  if (!/^[a-f0-9]{64}$/.test(receipt)) throw Error('反馈凭据无效');
  loadTickets();
  const snapshot = await handleDesktopTools(shell, {action:'desktop:guest',operation:'snapshot'});
  if (!accounts.toolsVisible(shell) || !accounts.toolsMain(shell)) throw Error('请在主窗口起始页提交');
  let job = pendingTickets.get(receipt);
  if (!job) {
    job = { receipt, owner:ticketOwner(snapshot.state?.account?.id), created:Date.now() };
    pendingTickets.set(receipt, job);
    try { saveTickets(); } catch (error) { pendingTickets.delete(receipt); throw error; }
  }
  job.uploading = true;
  return job;
}
async function deliverTicket(shell, tabId, session, job) {
  const {receipt, owner:userId} = job;
  const call = request => handleDesktopTools(shell, request);
  const result = await call({action:'desktop:feedback-center',operation:'status',data:{receipt}});
  if (result.status === 404) {
    if (Date.now() - job.created > 180000 && !job.uploading) forgetTicket(job);
    return;
  }
  if (result.status !== 200) throw Error('查询失败');
  const {state, ticket} = result.body;
  if (state === 'pending') return;
  if (['unrelated','vague','duplicate','unreadable','unavailable'].includes(state)) return forgetTicket(job);
  if (state !== 'approved' || !/^[A-F0-9]{24}$/.test(ticket)) throw Error('工单无效');
  // Both operations validate the guest session and account. mail-write keeps
  // any existing token, including that of a migrated mailbox.
  const key = (isBeta ? 'web-token:' : 'token:') + userId;
  const mail = (operation,value) => call({action:'desktop:guest',tabId,session,operation,args:[key,value,userId]});
  await mail('mail-write', crypto.randomBytes(32).toString('hex'));
  const replyToken = await mail('mail-read', null);
  if (typeof replyToken !== 'string' || !/^[a-f0-9]{64}$/.test(replyToken)) throw Error('收件箱不可用');
  const bound = await call({action:'desktop:feedback',path:'/bind',data:{userId,replyToken,ticket}});
  if (bound.status === 409) {
    forgetTicket(job);
    ticketNotices.set(userId,'conflict');
    return;
  }
  if (bound.status !== 200 || !bound.body?.ok) throw Error('暂时无法绑定');
  forgetTicket(job);
  ticketNotices.set(userId,'added');
}
function pumpTickets(shell, tabId, state) {
  const userId = ticketOwner(state?.account?.id);
  if (!userId || !state.session) return;
  loadTickets();
  // Claim all guest submissions synchronously on the first main-window login,
  // before starting any network work. Floating tabs cannot claim guest jobs.
  if (accounts.toolsMain(shell)) {
    const unowned = [...pendingTickets.values()].filter(job => !job.owner);
    if (unowned.length) {
      for (const job of unowned) job.owner = userId;
      try { saveTickets(); } catch (error) { for (const job of unowned) job.owner = ''; throw error; }
    }
  }
  for (const job of pendingTickets.values()) {
    if (job.owner !== userId || job.uploading || job.busy || job.next > Date.now()) continue;
    job.busy = true;
    job.next = Date.now() + 4500;
    void deliverTicket(shell,tabId,state.session,job).catch(() => {
      job.next = Date.now() + Math.min(60000, 4000 * 2 ** Math.min(4,job.retries || 0));
      job.retries = (job.retries || 0) + 1;
      ticketNotices.set(userId,'retry');
    }).finally(() => { job.busy = false; });
    break;
  }
  const notice = ticketNotices.get(userId);
  ticketNotices.delete(userId);
  return notice;
}
async function handleDesktopTools(shellContents, request) {
  if (request.action === 'desktop:plugins') {
    const { operation, args } = request;
    if (!sharedPlugins || !['snapshot', 'install', 'enable', 'reload', 'rollback', 'uninstall', 'restoreBuiltin', 'preference', 'permission'].includes(operation) ||
      (args !== undefined && (!Array.isArray(args) || args.length > 2))) throw new Error('插件管理请求无效');
    if (operation === 'snapshot' && request.poll && accounts && !accounts.toolsVisible(shellContents)) return { parked: true };
    // A read-only snapshot never validates a package against the installed core.
    // Keep the full update-file check on mutations without doing it on every poll.
    const coreVersion = operation === 'snapshot' ? undefined : scriptIdentity(loadUpdate()?.current.source || code).version;
    const { state, changed, reloadId, policyChanged } = await sharedPlugins.desktop(request, coreVersion);
    if (changed?.length || reloadId || policyChanged) notifyPluginClients(null, reloadId);
    return { ...state, running: Array.from(pluginClients).some(contents => !contents.isDestroyed() && accounts.tabId(contents) && isGameURL(contents.getURL())) };
  }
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
    return readMarket(base, resource, cached, options =>
      startDownload(url, limit, request.probe === true ? 2400 : 9500, '插件市场', options).promise);
  }
  if (request.action === 'desktop:feedback-center') {
    const { operation, data } = request;
    if (!['versions','submit','status'].includes(operation)) throw new Error('反馈操作无效');
    const read = operation === 'versions', upload = operation === 'submit';
    if (!read && (!data || typeof data !== 'object' || Array.isArray(data))) throw new Error('反馈内容无效');
    const suffix = read && isBeta ? '?beta' : operation === 'status' ? '/status' : '';
    const headers = { Origin: 'https://tools.3gs.xyz', 'Cache-Control': 'no-cache' };
    const body = read ? undefined : Buffer.from(JSON.stringify(data));
    if (body) {
      if (body.length > (upload ? 14 * 1024 * 1024 : 1024)) return { status: 413 };
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = body.length;
    }
    const job = upload ? await registerTicket(shellContents, data.receipt) : null;
    try {
      const bytes = await startDownload('https://redeem.3gs.xyz/feedback/web' + suffix, 128 * 1024,
        upload ? 120000 : 10000, '反馈', { headers, body }).promise;
      return { status: 200, body: JSON.parse(bytes.toString('utf8')) };
    } catch (error) {
      if (job && [400,412,413,429].includes(error.statusCode)) forgetTicket(job);
      if (error.statusCode) return { status: error.statusCode };
      throw error;
    } finally { if (job) job.uploading = false; }
  }
  if (request.action === 'desktop:feedback') {
    if (!(isBeta ? ['/beta', '/beta/status', '/beta/replies', '/bind', '/replies'] : ['/bind', '/replies']).includes(request.path)) throw new Error('反馈请求无效');
    if (request.data === undefined && (request.path === '' || request.path === '/beta')) {
      const headers = { Origin: 'https://web.sanguosha.com', 'Cache-Control': 'no-cache' };
      const bytes = await startDownload('https://redeem.3gs.xyz/feedback' + request.path, 4096, 9500, '反馈版本', { headers }).promise;
      return { status: 200, body: JSON.parse(bytes.toString('utf8')) };
    }
    const body = Buffer.from(JSON.stringify(request.data ?? null));
    const upload = isBeta && request.path === '/beta';
    if (body.length > (upload ? 14 * 1024 * 1024 : 32768)) throw new Error('反馈内容过长');
    const headers = { Origin: 'https://web.sanguosha.com', 'Content-Type': 'application/json', 'Content-Length': body.length };
    try {
      const bytes = await startDownload('https://redeem.3gs.xyz/feedback' + request.path, 512 * 1024, upload ? 60000 : 9500, '反馈', { headers, body }).promise;
      return { status: 200, body: JSON.parse(bytes.toString('utf8')) };
    } catch (error) {
      if (error.statusCode) return { status: error.statusCode, body: null };
      throw error;
    }
  }
  if (request.action !== 'desktop:guest' || !accounts) throw new Error('未知的微端管理操作');
  const { operation, session, args, tabId } = request;
  const snapshot = operation === 'snapshot';
  if (!['snapshot', 'install', 'enable', 'reload', 'rollback', 'uninstall', 'restoreBuiltin', 'requestPendingPermission',
      'preference', 'mail-read', 'mail-write'].includes(operation) ||
      (!snapshot && (typeof tabId !== 'string' || !/^[a-f0-9]{32}$/.test(session ?? ''))) ||
      (args !== undefined && (!Array.isArray(args) || args.length > 3))) throw new Error('游戏页管理请求无效');
  const parked = () => snapshot && request.poll && !accounts.toolsVisible(shellContents);
  if (parked()) return { parked: true };
  const { id, contents } = accounts.toolsGuest(shellContents, tabId);
  const snapshotState = (tabId, state) => ({ tabId, state, openTabIds: accounts.toolsOpenTabs(shellContents) });
  if (!contents) {
    if (snapshot) return snapshotState(id, null);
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
  if (parked()) return { parked: true };
  const current = accounts.toolsGuest(shellContents, tabId);
  if (current.contents !== contents || contents.getURL() !== url || !result) {
    if (snapshot) return snapshotState(current.id === id ? id : null, null);
    throw new Error('游戏页已切换，请重试。');
  }
  if (result.error) throw new Error(result.error);
  if (!snapshot) return result.result;
  const response = snapshotState(id, result.result);
  if (request.poll && !tabId) {
    try { response.ticketNotice = pumpTickets(shellContents, id, response.state); }
    catch (_) { response.ticketNotice = 'storage'; }
  }
  return response;
}

ipcMain.handle('sgs-toolbox:channel-shell:v1', (event, request) => {
  if (accounts && typeof request?.action === 'string' && /^(?:accounts|tabs|seckill|android):/.test(request.action)) return accounts.handle(event, request);
  if (typeof request?.action === 'string' && /^(?:core|window|sync|desktop):/.test(request.action)) {
    if (!shells.has(event.sender) || !isShell(event.sender.getURL()) || !isShell(topFrameURL(event))) {
      throw new Error('仅允许微端外壳管理工具箱');
    }
    if (request.action.startsWith('desktop:')) return handleDesktopTools(event.sender, request);
    if (request.action.startsWith('window:')) {
      if (!windowPreferences || (!windowPreferences.owns(event.sender) && !accounts?.windowFor(event.sender))) throw new Error('仅允许微端窗口更改启动尺寸');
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

// Electron 10 can report the previous renderer's IDs at navigation start,
// including same-origin login and reload. Only commit confirms the new frame.
const needsRuntime = url => isGameURL(url) ||
  (typeof MicroclientAccounts !== 'undefined' && MicroclientAccounts.loginChannel(url) > 0);
app.on('web-contents-created', function (_, contents) {
  let committedFrame, finishRedirect;
  const observation = contents.getType?.() === 'webview' && typeof MicroclientScriptObservation !== 'undefined'
    ? MicroclientScriptObservation.createScriptObservation(contents, {
      isGameURL, preloadFile: path.join(__dirname, '..', 'script', 'electron_renderer.js'),
    }) : null;
  if (observation) scriptObservations.set(contents, observation);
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
  const needsPreload = url => !!boot?.activePreloadSource && (taoyuan?.owns(contents) ||
    contents.getType?.() === 'webview' && needsRuntime(url));
  contents.on('did-start-navigation', (_, url, inPlace, mainFrame, processId, routingId) => {
    if (!mainFrame) return;
    if (!inPlace) { observation?.navigate(url); taoyuan?.cancel(contents); }
    const wait = !inPlace && needsPreload(url);
    remember(url, processId, routingId, wait);
  });
  const redirect = (_, url, _inPlace, mainFrame, processId, routingId) => {
    if (mainFrame) {
      observation?.redirect(url);
      remember(url, processId, routingId, needsPreload(url));
    }
  };
  contents.on('will-redirect', redirect);
  contents.on('did-redirect-navigation', redirect);
  contents.on('did-frame-navigate', (_, url, _status, _text, mainFrame, processId, routingId) => {
    if (mainFrame) {
      taoyuan?.forget(contents);
      committedFrame = remember(url, processId, routingId);
      observation?.commit(url);
    }
  });
  contents.on('did-fail-provisional-load', (_, _code, _description, url, mainFrame) => {
    const frame = mainFrames.get(contents);
    if (!mainFrame || !frame?.waitForCommit || frame.url !== url) return;
    if (committedFrame && contents.getURL() === committedFrame.url) mainFrames.set(contents, committedFrame);
    else mainFrames.delete(contents);
    releasePreload();
  });
  const cancelSkinJobs = () => { for (const job of mobileSkinJobs.get(contents)?.values() ?? []) job.cancel(); };
  const cancelPermissions = () => { for (const cancel of permissionJobs.get(contents)?.values() ?? []) cancel(); };
  const cancelPrivateSyncJobs = () => {
    for (const request of privateSyncJobs.get(contents)?.values() ?? []) request.destroy(new Error('私有同步页面已关闭'));
  };
  contents.on('did-start-navigation', (_, _url, inPlace, mainFrame) => {
    if (mainFrame && !inPlace) { cancelSkinJobs(); cancelPrivateSyncJobs(); cancelPermissions(); }
  });
  if (shellFile && ['window', 'browserView'].includes(contents.getType?.())) {
    contents.on('did-finish-load', () => {
      if (!isShell(contents.getURL()) || (contents.getType() === 'browserView' && !accounts?.windowFor(contents))) {
        shells.delete(contents);
        return;
      }
      shells.add(contents);
      if (typeof MicroclientTopbar !== 'undefined') {
        contents.executeJavaScript('(' + MicroclientTopbar.mountTopbar.toString() + ')();').catch(() => {});
      }
      if (typeof MICROCLIENT_TOOLS_SOURCE !== 'undefined') contents.executeJavaScript(MICROCLIENT_TOOLS_SOURCE).catch(() => {});
    });
  }
  contents.once('destroyed', function () {
    taoyuan?.forget(contents);
    cancelSkinJobs(); cancelPrivateSyncJobs(); cancelPermissions(); mainFrames.delete(contents); shells.delete(contents); pluginClients.delete(contents);
    observation?.dispose();
    releasePreload();
  });
});
ipcMain.handle('sgs-toolbox:watermark-status:v1', event => {
  if (!allowed(event)) return null;
  return {
    runtimeVersion: boot?.activeRuntimeVersion,
    edition: maxInstalled ? 'max' : undefined,
    scriptStatus: scriptObservations.get(event.sender)?.status() ?? 'incomplete',
  };
});
function isGameURL(value) {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && url.hostname === 'web.sanguosha.com'
      && /^\/220\/h5_2\/index(?:_\d+)?\.php$/.test(url.pathname);
  } catch (_) { return false; }
}
function gameScript(sender) {
  if (githubDownloads && sender?.getType?.() === 'webview') MicroclientGithub.protectGameSession(sender.session);
  const source = loadUpdate()?.current.source || code;
  const identity = scriptIdentity(source);
  const changed = runningScript?.version !== identity.version || runningScript?.source !== identity.source;
  runningScript = identity;
  if (changed) notifyCore();
  return source;
}
ipcMain.on('sgs-toolbox:source:v1', event => {
  if (!allowed(event)) { event.returnValue = ''; return; }
  // A successful native login may reach the game while its saved account is being matched.
  event.returnValue = accounts?.pendingAccountSave(event.sender) ? false : gameScript(event.sender);
});
ipcMain.handle('sgs-toolbox:source-after-account:v1', async event => {
  if (!allowed(event)) return '';
  const { sender } = event;
  await accounts?.pendingAccountSave(sender);
  return !sender.isDestroyed() && allowed(event) && accounts?.tabId(sender) ? gameScript(sender) : '';
});
function runtimePreload(page, url) {
  const helper = taoyuan?.preload(page, url) || '';
  if (taoyuan?.owns(page)) return helper ? { mode: 'code', source: helper } : { mode: 'skip' };
  if (!needsRuntime(url)) return { mode: 'skip' };
  return boot?.activePreloadSource ? { mode: 'code', source: helper + boot.activePreloadSource } : null;
}
ipcMain.on('sgs-toolbox:preload:v1', event => {
  if (boot?.activePreloadSource && mainFrames.get(event.sender)?.waitForCommit && !event.senderFrame?.parent) {
    event.returnValue = { mode: 'code', source: waitForGamePreload };
    return;
  }
  event.returnValue = runtimePreload(event.sender, topFrameURL(event));
});
ipcMain.handle(preloadAfterCommit, async event => {
  if (!boot?.activePreloadSource || event.senderFrame?.parent) return { mode: 'skip' };
  const { sender } = event;
  await mainFrames.get(sender)?.waitForCommit;
  if (sender.isDestroyed?.()) return { mode: 'skip' };
  const url = topFrameURL(event);
  return url && url === sender.getURL() ? runtimePreload(sender, url) : { mode: 'skip' };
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
