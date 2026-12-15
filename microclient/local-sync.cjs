'use strict';

const { execFile, spawn } = require('child_process');
const { createHash, createHmac, randomBytes } = require('crypto');
const fs = require('fs');
const http = require('http');
const https = require('https');
const path = require('path');
const { gunzipSync } = require('zlib');
const { compareVersions } = require('./runtime-cache.cjs');

const repository = 'Usernametoolongmaximumis39/sgs-ol-toolbox-sync-server';
const archiveName = 'sgs-ol-toolbox-sync-server.tar.gz';
const releaseApi = 'https://api.github.com/repos/' + repository + '/releases/latest';
const manifestLimit = 256 * 1024;
const archiveLimit = 16 * 1024 * 1024;
const githubCheckTimeout = 7000;
const githubCheckTtl = 60000;
const minimum = '0.1.14';
const worker = 'tools/sync-admin/microclient-worker.mjs';
const nodeVersion = '24.22.3';
const nodeHashes = {
  x64: '86fc4785327db5f5c7558dc6156c543b433c313e813a222e088086222ab4afa6',
  arm64: '172e320db179ce416fc012b96b9917dacfb442beb081de57c4deaed7b5a24644'
};
const validVersion = value => typeof value === 'string' && /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(value);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const json = filename => JSON.parse(fs.readFileSync(filename, 'utf8'));
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const bundledSync = typeof MICROCLIENT_BUNDLED_SYNC === 'undefined' ? null : MICROCLIENT_BUNDLED_SYNC;

function availableControlPort(port = 0) {
  return new Promise((resolve, reject) => {
    const server = require('net').createServer();
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      const assigned = server.address().port;
      server.close(error => error ? reject(error) : resolve(assigned));
    });
  });
}

function save(filename, bytes) {
  const temp = filename + '.' + randomBytes(8).toString('hex') + '.tmp';
  try { fs.writeFileSync(temp, bytes, { mode: 0o600, flag: 'wx' }); fs.renameSync(temp, filename); }
  finally { try { fs.unlinkSync(temp); } catch (_) {} }
}

function fetchBytes(url, limit, { redirects = 3, timeoutMs = 180000, onProgress, probe = false,
  deadline = probe ? Date.now() + timeoutMs : null } = {}) {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port ||
      !['api.github.com', 'github.com', 'release-assets.githubusercontent.com', 'objects.githubusercontent.com', 'nodejs.org', 'api.ipify.org'].includes(parsed.hostname)) {
    throw new Error('同步组件下载地址无效');
  }
  return new Promise((resolve, reject) => {
    const headers = { 'User-Agent': 'SGS-Toolbox-Microclient', 'Accept-Encoding': 'identity' };
    if (probe) headers.Range = 'bytes=0-0';
    const request = https.get(parsed, { headers }, response => {
      if ([301, 302, 303, 307, 308].includes(response.statusCode) && redirects && response.headers.location) {
        response.destroy();
        try { resolve(fetchBytes(new URL(response.headers.location, parsed), limit,
          { redirects: redirects - 1, timeoutMs, onProgress, probe, deadline })); }
        catch (error) { reject(error); }
        return;
      }
      const expected = Number(response.headers['content-length']);
      const total = Number.isSafeInteger(expected) && expected > 0 ? expected : null;
      if (response.statusCode !== 200 && !(probe && response.statusCode === 206)) {
        response.destroy();
        reject(Object.assign(new Error('同步组件下载失败（HTTP ' + response.statusCode + '）'), { statusCode: response.statusCode }));
        return;
      }
      if (probe || total > limit) {
        response.destroy();
        if (probe) resolve();
        else reject(new Error('同步组件超过下载限制'));
        return;
      }
      const chunks = [];
      let length = 0;
      onProgress?.(length, total);
      response.on('data', chunk => {
        length += chunk.length;
        if (length > limit) {
          request.destroy(new Error('同步组件超过下载限制'));
          return;
        }
        chunks.push(chunk);
        onProgress?.(length, total);
      });
      response.once('error', reject);
      response.once('end', () => resolve(Buffer.concat(chunks, length)));
    });
    const timeout = setTimeout(() => request.destroy(Object.assign(new Error('网络请求超时'), { code: 'ETIMEDOUT' })),
      deadline === null ? timeoutMs : Math.max(1, deadline - Date.now()));
    request.once('close', () => clearTimeout(timeout));
    request.once('error', reject);
  });
}

function connectionIssue(error) {
  if (error.statusCode) return 'HTTP ' + error.statusCode;
  if (['ETIMEDOUT', 'ESOCKETTIMEDOUT'].includes(error.code)) return '连接超时';
  if (['ENOTFOUND', 'EAI_AGAIN'].includes(error.code)) return '域名解析失败';
  return '连接失败';
}

function releaseInfo(bytes) {
  const manifest = JSON.parse(bytes.toString('utf8'));
  const version = manifest.tag_name?.slice(1);
  if (manifest.draft || manifest.prerelease || !validVersion(version) || manifest.tag_name !== 'v' + version || compareVersions(version, minimum) < 0) {
    throw new Error('GitHub 尚未提供兼容的微端同步组件');
  }
  const asset = manifest.assets?.find(item => item.name === archiveName);
  const url = 'https://github.com/' + repository + '/releases/download/v' + version + '/' + archiveName;
  if (!asset || asset.browser_download_url !== url || !Number.isSafeInteger(asset.size) || asset.size < 1 || asset.size > archiveLimit ||
      !/^sha256:[a-f0-9]{64}$/.test(asset.digest)) throw new Error('GitHub 同步组件清单无效');
  return { version, asset, url };
}

function run(program, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(program, args, { windowsHide: true, stdio: 'ignore' });
    child.once('error', reject);
    child.once('exit', code => code === 0 ? resolve() : reject(new Error(path.basename(program) + ' 执行失败（' + code + '）')));
  });
}

function readWindowsPowerShell(command) {
  const powershell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  return new Promise(resolve => {
    execFile(powershell, ['-NoProfile', '-NonInteractive', '-Command', command], { windowsHide: true, timeout: 3500 }, (error, output) => {
      resolve(error ? '' : output);
    });
  });
}

async function windowsAddressOrigins() {
  if (process.platform !== 'win32') return {};
  const output = await readWindowsPowerShell('Get-NetIPAddress -AddressFamily IPv4 -ErrorAction Stop | ForEach-Object { ' +
    '"$($_.IPAddress) $($_.PrefixOrigin) $($_.SuffixOrigin)" }');
  const matches = [...output.matchAll(/^([0-9.]+)\s+([a-z]+)\s+([a-z]+)[ \t]*\r?$/gim)];
  return Object.fromEntries(matches.map(([, ip, prefix, suffix]) => [ip,
    [prefix, suffix].some(value => value.toLowerCase() === 'dhcp') ? 'dhcp' : prefix.toLowerCase() === 'manual' ? 'manual' : 'unknown']));
}

async function windowsFirewallStatus() {
  if (process.platform !== 'win32') return 'unknown';
  // Read effective policy, including Group Policy, for the currently active profiles.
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
  return state === 'enabled' || state === 'disabled' ? state : 'unknown';
}

// This runs in the downloaded Node runtime, outside Electron's bundled host.
const launcherSource = String.raw`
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
  const bytes = body === undefined ? null : Buffer.from(JSON.stringify(body));
  const challenge = Date.now() + ':' + randomBytes(16).toString('hex');
  const proof = direction => createHmac('sha256', secret).update(direction + ':' + operation + ':' + challenge).digest('hex');
  return new Promise((resolve, reject) => {
    const request = http.request({ hostname: '127.0.0.1', port: controlPort, path: '/embedded/' + operation,
      method: bytes ? 'POST' : 'GET', headers: { 'X-SGS-Sync-Challenge': challenge, 'X-SGS-Sync-Auth': proof('request'),
        ...(bytes && { 'Content-Type': 'application/json', 'Content-Length': bytes.length }) }, agent: false }, response => {
      if (response.headers['x-sgs-sync-proof'] !== proof('response')) {
        response.destroy();
        reject(new Error('同步服务器身份校验失败'));
        return;
      }
      const chunks = [];
      let length = 0;
      response.on('data', chunk => {
        length += chunk.length;
        if (length > 128 * 1024) request.destroy(new Error('同步服务器管理响应过大'));
        else chunks.push(chunk);
      });
      response.once('error', reject);
      response.once('end', () => {
        try {
          const result = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          if (response.statusCode !== 200) throw Object.assign(new Error(result.error || '同步服务器响应异常'), { code: result.error });
          resolve(result);
        } catch (error) { reject(error); }
      });
    });
    request.setTimeout(4000, () => request.destroy(new Error('同步服务器管理请求超时')));
    request.once('error', reject);
    request.end(bytes);
  });
}

function createLocalSync({ app, githubDownloads, fetch = (url, limit, options) => githubDownloads?.supports(url)
  ? githubDownloads.start(url, limit, { timeoutMs: 180000, ...options }).promise : fetchBytes(url, limit, options),
  runtimePath, launch, startup, extract, bundled = bundledSync,
  addressOrigins = windowsAddressOrigins, firewallStatus = windowsFirewallStatus } = {}) {
  const root = () => path.join(app.getPath('userData'), 'sgs-toolbox-private-sync');
  const filename = name => path.join(root(), name);
  const launcher = () => filename('launch.cjs');
  const runtime = () => runtimePath || filename('node-v' + nodeVersion + '.exe');
  const release = version => filename(path.join('releases', version));
  let busy = null, progress = null, githubResult, githubPending, defaultsError = '', enrollQueue = Promise.resolve();
  let networkPending, networkExpire = 0, networkInputs;
  function networkStatus(endpoints) {
    const inputs = endpoints.map(item => item.url).sort().join('\n');
    if (inputs !== networkInputs || Date.now() >= networkExpire) {
      networkInputs = inputs;
      networkExpire = Date.now() + 30000;
      networkPending = Promise.all([
        Promise.resolve().then(addressOrigins).catch(() => ({})),
        Promise.resolve().then(firewallStatus).catch(() => 'unknown'),
      ]);
    }
    return networkPending;
  }
  function settings() {
    try { return json(filename('settings.json')); }
    catch (error) { if (error.code === 'ENOENT') return {}; throw error; }
  }
  function saveSettings(state) { save(filename('settings.json'), JSON.stringify(state)); }
  function identity() {
    const value = json(filename('control.json'));
    if (!Number.isInteger(value.controlPort) || value.controlPort < 1024 || value.controlPort > 65535 ||
        !/^[A-Za-z0-9_-]{43}$/.test(value.secret)) throw new Error('同步管理配置已损坏');
    return value;
  }
  async function ensureIdentity() {
    try { return identity(); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    const value = { controlPort: await availableControlPort(),
      secret: randomBytes(32).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') };
    try { fs.writeFileSync(filename('control.json'), JSON.stringify(value), { mode: 0o600, flag: 'wx' }); }
    catch (error) { if (error.code === 'EEXIST') return identity(); throw error; }
    return value;
  }
  async function online() {
    try {
      const state = await control(identity(), 'status');
      return state.api === 1 && validVersion(state.version) ? state : null;
    } catch (_) { return null; }
  }
  async function status() {
    const state = settings();
    const service = state.version && await online();
    if (service) {
      const [origins, firewall] = await networkStatus(service.endpoints);
      const from = url => origins[new URL(url).hostname] || 'unknown';
      service.firewall = firewall;
      service.endpoints = service.endpoints.map(item => ({ ...item, addressOrigin: from(item.url) }));
      if (service.customEndpoint) service.customAddressOrigin = from(service.customEndpoint);
      if (service.https && require('net').isIPv4(new URL(service.https).hostname)) service.httpsAddressOrigin = from(service.https);
    }
    return { busy, progress, defaultsError, preferredEndpoint: state.preferredEndpoint, running: Boolean(service),
      startup: state.startup === true, version: state.version,
      ...(service && { service }) };
  }
  function cached(version) {
    try { return validVersion(version) && compareVersions(version, minimum) >= 0 &&
      json(path.join(release(version), 'server-version.json')).version === version &&
      fs.statSync(path.join(release(version), worker)).isFile(); }
    catch (_) { return false; }
  }
  async function checkGithub(force) {
    if (githubPending) return githubPending;
    if (!force && githubResult && Date.now() - githubResult.checkedAt < githubCheckTtl) return githubResult;
    githubPending = (async () => {
      const started = Date.now();
      let api, download, bytes;
      try {
        bytes = await fetch(releaseApi, manifestLimit, { timeoutMs: githubCheckTimeout, validate: releaseInfo });
        api = { elapsed: Date.now() - started };
      } catch (error) { api = { issue: connectionIssue(error) }; }
      if (bytes) {
        let url, asset;
        try { ({ url, asset } = releaseInfo(bytes)); }
        catch (_) { download = { issue: '未找到兼容组件' }; }
        if (url) {
          const downloadStarted = Date.now();
          try {
            await fetch(url, archiveLimit, { timeoutMs: githubCheckTimeout, probe: true, assetId: asset.id });
            download = { elapsed: Date.now() - downloadStarted };
          } catch (error) { download = { issue: connectionIssue(error) }; }
        }
      }
      return { api, download: download || { skipped: true }, checkedAt: Date.now() };
    })();
    try { return githubResult = await githubPending; }
    finally { githubPending = null; }
  }
  function transfer(phase, url, limit, expected = null, options) {
    progress = { phase, received: 0, total: expected };
    return fetch(url, limit, { ...options, onProgress(received, total) {
      progress = { phase, received, total: expected || total };
    } });
  }
  async function prepareRuntime() {
    if (runtimePath) return;
    const digest = nodeHashes[process.arch];
    if (!digest) throw new Error('此微端架构暂无同步组件');
    if (fs.existsSync(runtime()) && hash(fs.readFileSync(runtime())) === digest) return;
    const bytes = await transfer('node', `https://nodejs.org/dist/v${nodeVersion}/win-${process.arch}/node.exe`,
      100 * 1024 * 1024, null, { sha256: digest });
    progress = { phase: 'verify-node' };
    if (hash(bytes) !== digest) throw new Error('Node.js 运行组件摘要校验失败');
    save(runtime(), bytes);
  }
  async function installRelease(version, populate) {
    fs.mkdirSync(filename('releases'), { recursive: true });
    const staging = fs.mkdtempSync(filename('.stage-'));
    try {
      const output = path.join(staging, 'release');
      fs.mkdirSync(output);
      await populate(staging, output);
      if (json(path.join(output, 'server-version.json')).version !== version ||
          !fs.statSync(path.join(output, worker)).isFile()) throw new Error('同步组件与发行版本不符');
      if (!cached(version)) {
        const target = release(version);
        if (fs.existsSync(target)) fs.renameSync(target, path.join(staging, 'damaged'));
        try { fs.renameSync(output, target); }
        catch (error) { if (!cached(version)) throw error; }
      }
    } finally {
      const resolved = path.resolve(staging);
      if (path.dirname(resolved) === path.resolve(root()) && path.basename(resolved).startsWith('.stage-')) {
        if (fs.rmSync) fs.rmSync(resolved, { recursive: true });
        else fs.rmdirSync(resolved, { recursive: true });
      }
    }
    return version;
  }
  async function latest(floor) {
    progress = { phase: 'release' };
    const { version, asset, url } = releaseInfo(await fetch(releaseApi, manifestLimit, { timeoutMs: 15000, validate: releaseInfo }));
    if (validVersion(floor) && compareVersions(version, floor) < 0) throw new Error('微端内的同步组件已是较新版本');
    if (cached(version)) return version;
    const bytes = await transfer('component', url, archiveLimit, asset.size, { assetId: asset.id, sha256: asset.digest.slice(7) });
    progress = { phase: 'extract' };
    if (bytes.length !== asset.size || 'sha256:' + hash(bytes) !== asset.digest) throw new Error('同步组件摘要校验失败');
    return installRelease(version, async (staging, output) => {
      const archive = path.join(staging, archiveName);
      fs.writeFileSync(archive, bytes);
      await (extract ? extract(archive, output) :
        run(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-xzf', archive, '-C', output]));
    });
  }
  function installBundled(version) {
    if (cached(version)) return version;
    progress = { phase: 'install-bundled' };
    return installRelease(version, (_staging, output) => {
      const files = JSON.parse(gunzipSync(Buffer.from(bundled.files, 'base64')).toString('utf8'));
      for (const [relative, source] of Object.entries(files)) {
        if (!/^[a-z0-9@_-][a-z0-9@._/-]*$/i.test(relative) || relative.split('/').some(part => !part || part === '.' || part === '..') ||
            typeof source !== 'string') throw new Error('内置同步组件文件无效');
        const file = path.join(output, relative);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, source, { flag: 'wx' });
      }
    });
  }
  function initialRelease(previous) {
    const version = bundled?.version;
    if (cached(previous) && (!validVersion(version) || compareVersions(previous, version) >= 0)) return previous;
    if (validVersion(version) && compareVersions(version, minimum) >= 0 &&
        (!validVersion(previous) || compareVersions(version, previous) >= 0)) return installBundled(version);
    return latest(previous);
  }
  async function begin(version) {
    const config = await ensureIdentity();
    const present = await online();
    if (present) {
      if (present.version !== version) throw new Error('已有其他版本的同步服务在运行');
      return;
    }
    if (!cached(version)) throw new Error('同步组件缓存不可用');
    try { await availableControlPort(config.controlPort); }
    catch (error) {
      if (!['EACCES', 'EADDRINUSE'].includes(error.code)) throw error;
      const active = await online();
      if (active?.version === version) return;
      if (active) throw new Error('已有其他版本的同步服务在运行');
      save(filename('control.json'), JSON.stringify({ ...config, controlPort: await availableControlPort() }));
    }
    try { fs.unlinkSync(filename('startup-error.txt')); } catch (_) {}
    save(launcher(), launcherSource);
    const child = (launch || spawn)(runtime(), [launcher()], { windowsHide: true, detached: true,
      stdio: 'ignore', env: Object.fromEntries(Object.entries(process.env)
        .filter(([key]) => !/^(?:NODE_OPTIONS|NODE_PATH|ELECTRON_RUN_AS_NODE)$/i.test(key))) });
    let failure;
    child.once('error', error => { failure = error.message; });
    child.unref();
    for (let attempt = 0; attempt < 35; attempt++) {
      const active = await online();
      if (active?.version === version) return;
      if (failure) break;
      await delay(200);
    }
    try { failure = fs.readFileSync(filename('startup-error.txt'), 'utf8').slice(0, 200); } catch (_) {}
    throw new Error('同步服务器启动失败' + (failure ? '（' + failure + '）' : ''));
  }
  async function stop() {
    if (!await online()) return;
    await control(identity(), 'stop', {});
    for (let attempt = 0; attempt < 35; attempt++) {
      if (!await online()) return;
      await delay(200);
    }
    throw new Error('同步服务器停止超时');
  }
  async function registerStartup(enabled) {
    if (startup) return startup(enabled);
    const system = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32');
    const vbs = filename('startup.vbs');
    const name = 'SGS-Toolbox-PrivateSync-' + hash(root().toLowerCase()).slice(0, 12);
    const key = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
    if (enabled) {
      const quote = value => '"' + value + '"';
      const command = (quote(runtime()) + ' ' + quote(launcher())).replace(/"/g, '""');
      const script = 'Set shell = CreateObject("WScript.Shell")\r\n' +
        'Set env = shell.Environment("PROCESS")\r\n' +
        ['NODE_OPTIONS', 'NODE_PATH', 'ELECTRON_RUN_AS_NODE']
          .map(name => 'If Len(env("' + name + '")) > 0 Then env.Remove "' + name + '"\r\n').join('') +
        'shell.Run "' + command + '", 0, False\r\n';
      save(vbs, Buffer.from('\ufeff' + script, 'utf16le'));
      await run(path.join(system, 'reg.exe'), ['add', key, '/v', name, '/t', 'REG_SZ',
        '/d', quote(path.join(system, 'wscript.exe')) + ' ' + quote(vbs), '/f']);
    } else {
      // Remove the launch target first, so a stale Run value cannot start the service.
      try { fs.unlinkSync(vbs); } catch (error) { if (error.code !== 'ENOENT') throw error; }
      await run(path.join(system, 'reg.exe'), ['delete', key, '/v', name, '/f']).catch(() => {});
    }
  }
  async function setStartup(enabled) {
    await registerStartup(enabled);
    saveSettings({ ...settings(), startup: enabled });
  }
  async function setMirror(enabled) {
    await control(identity(), 'mirror', { enabled });
    saveSettings({ ...settings(), mirror: enabled });
  }
  async function applyDefaults() {
    const state = settings();
    const failures = [];
    if (typeof state.startup !== 'boolean') {
      try { await setStartup(true); }
      catch (_) { failures.push('Windows 登录后自启'); }
    }
    if (typeof state.mirror !== 'boolean') {
      try { await setMirror(true); }
      catch (_) { failures.push('核心和插件缓存'); }
    }
    defaultsError = failures.length ? '未能默认开启' + failures.join('、') + '，可在面板中重试。' : '';
  }
  async function enrollAccount({ claim, check, ...body }) {
    if (!settings().enabled) return null;
    const service = await online();
    if (!service) return null;
    const isPrimary = value => value.accounts?.some(row => row.role === 'main' &&
      String(Number(row.userCode)) === String(Number(body.userCode)));
    const needsBinding = !service.primaryReady ? 'primary_unclaimed' : service.connectedCount === 0 ?
      (isPrimary(service) ? 'primary_disconnected' : 'primary_reconnect_required') : null;
    if (check) return { error: needsBinding };
    if (!claim && needsBinding) return { error: needsBinding };
    if (claim && service.primaryReady && !isPrimary(service)) return { error: 'primary_already_claimed' };
    try {
      const result = await control(identity(), 'enroll', { ...body, claim: claim === true });
      if (claim) {
        const current = await online();
        if (!current) return null;
        if (!isPrimary(current)) return { error: 'primary_already_claimed' };
      }
      return result;
    } catch (error) {
      if (error.code === 'ECONNREFUSED' || error.code === 'listener_unavailable') return null;
      if (error.code === 'primary_disconnected' && !isPrimary(service)) return { error: 'primary_reconnect_required' };
      return { error: /^[a-z_]+$/.test(error.code ?? '') ? error.code : 'connection_error' };
    }
  }
  async function operate(action, work) {
    if (busy) throw new Error('同步服务器正在处理另一项操作');
    busy = action;
    try { return await work(); }
    finally { busy = null; progress = null; }
  }
  async function start(update = false) {
    fs.mkdirSync(root(), { recursive: true });
    const previous = settings();
    const floor = [previous.version, bundled?.version].filter(validVersion).sort(compareVersions).pop();
    const version = await (update ? latest(floor) : initialRelease(previous.version));
    if (validVersion(previous.version) && compareVersions(version, previous.version) < 0) throw new Error('同步组件已是较新版本');
    await prepareRuntime();
    if (update && !previous.enabled) {
      saveSettings({ ...previous, version });
      return;
    }
    progress = { phase: 'startup' };
    if (version !== previous.version) await stop();
    saveSettings({ ...previous, enabled: true, version });
    try { await begin(version); }
    catch (error) {
      const canResume = !validVersion(bundled?.version) || validVersion(previous.version) && compareVersions(previous.version, bundled.version) >= 0;
      saveSettings(canResume ? previous : { ...previous, enabled: false });
      if (canResume && previous.enabled && cached(previous.version) && previous.version !== version) {
        await stop().then(() => begin(previous.version)).catch(() => {});
      }
      throw error;
    }
    await applyDefaults();
  }
  return {
    async resume() {
      const state = settings();
      if (state.enabled && fs.existsSync(runtime())) await operate('start', () => start());
    },
    enroll(body) {
      const result = enrollQueue.then(() => enrollAccount(body));
      enrollQueue = result.catch(() => {});
      return result;
    },
    async cache(resource, limit) {
      if (!['microclient/update.json', 'microclient/toolbox.js', 'plugins/catalog.json'].includes(resource) &&
          !/^plugins\/packages\/[a-z][a-z0-9._-]{0,95}\/\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?\.json$/.test(resource)) return null;
      try {
        const state = settings();
        if (!state.enabled || !state.mirror) return null;
        const directory = filename(path.join('data', 'updates'));
        const index = JSON.parse(await fs.promises.readFile(path.join(directory, 'current.json'), 'utf8'));
        const digest = index.files?.[resource];
        if (!/^[a-f0-9]{64}$/.test(digest ?? '')) return null;
        const file = path.join(directory, 'objects', digest);
        if ((await fs.promises.stat(file)).size > limit) return null;
        const bytes = await fs.promises.readFile(file);
        return bytes.length <= limit && hash(bytes) === digest ? bytes : null;
      } catch (_) { return null; }
    },
    async handle({ action, ...body }) {
      const operation = action.slice('sync:'.length);
      if (operation === 'status') return status();
      if (operation === 'summary') {
        const state = settings();
        const service = state.enabled && await online();
        return { version: state.version, running: Boolean(service), primaryReady: Boolean(service?.primaryReady),
          connectedCount: service?.connectedCount };
      }
      if (operation === 'view') {
        const { view, origin } = await control(identity(), 'view', { id: body.id });
        if (typeof view !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(view) ||
            typeof origin !== 'string' || !/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(origin)) {
          throw new Error('同步服务器返回的查看链接无效');
        }
        return new URL('/ledger/?view=' + view, origin).href;
      }
      if (operation === 'transfer') return { busy, progress };
      if (operation === 'github-check') return checkGithub(body.force === true);
      if (operation === 'wan') {
        const { ip } = JSON.parse((await fetch('https://api.ipify.org?format=json', 256, { redirects: 0, timeoutMs: 10000 })).toString('utf8'));
        if (!require('net').isIPv4(ip)) throw new Error('无法获取公网 IPv4');
        return { ip };
      }
      const result = await operate(operation, async () => {
        if (operation === 'start' || operation === 'update') await start(operation === 'update');
        else if (operation === 'stop') {
          const previous = settings();
          if (previous.version) {
            saveSettings({ ...previous, enabled: false });
            try { await stop(); } catch (error) { saveSettings(previous); throw error; }
          }
        } else if (operation === 'startup') {
          if (!cached(settings().version) || typeof body.enabled !== 'boolean') throw new Error('请先启用同步服务器');
          await setStartup(body.enabled);
          defaultsError = '';
        } else if (operation === 'mirror') {
          await setMirror(body.enabled);
          defaultsError = '';
        } else if (operation === 'endpoint') {
          const service = await online();
          if (!service) throw new Error('请先启动同步服务器');
          if (typeof body.custom === 'string') {
            if (!body.custom.trim()) throw new Error('请输入 IPv4 或 IPv4:端口');
            return control(identity(), 'endpoint', { address: body.custom });
          }
          const endpoints = [...service.endpoints, ...(service.https ? [{ url: service.https, name: '公网 HTTPS' }] : [])];
          const endpoint = body.url === null ? null : endpoints.find(item => item.name === body.name && item.url === body.url);
          if (endpoint === undefined) throw new Error('所选网卡地址当前不可用');
          saveSettings({ ...settings(), preferredEndpoint: endpoint });
          if (service.customEndpoint) await control(identity(), 'endpoint', { address: '' });
        } else if (['pair', 'credential', 'scan', 'refresh', 'remove', 'restore', 'promote', 'https'].includes(operation)) {
          return control(identity(), operation, body);
        } else throw new Error('未知的同步服务器操作');
      });
      return ['pair', 'credential', 'scan'].includes(operation) ? result : status();
    }
  };
}

module.exports = { createLocalSync };
