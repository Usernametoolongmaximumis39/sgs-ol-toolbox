import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';
import { bundleCore } from '../tools/distribution-build.mjs';
import { buildMicroclient, buildMicroclientInstaller, packOfficialWindows } from '../tools/build-microclient.mjs';
import { zipFiles } from '../tools/microclient-zip.mjs';
import { installMicroAPIs, installMicroCompatibility, legacyMicroCSS } from '../src/core/micro-compatibility.js';
import { ResourceScope } from '../src/core/resources.js';

const root = resolve(import.meta.dirname, '..'), sha = data => createHash('sha256').update(data).digest('hex');
const OFFICIAL_MAIN_TEXT = 'const package = require("./package.json");\r\nglobal.PackageId = package.packageId;\r\n';
const SHELL_HTML = '<!doctype html>\r\n<html><head><meta charset="utf-8"></head><body><div id="eBottomDiv"></div></body></html>\r\n';
const FRAME_TEXT = 'const { ipcRenderer, remote } = require("electron");\r\n';
test('packed official manifest shares identical entries and retains every file hash for both channels', async () => {
  const source = JSON.parse(await readFile(join(root, 'microclient/official-windows.json'), 'utf8'));
  const packed = packOfficialWindows(source);
  assert.equal(packed.format, 'sgs-toolbox-official-windows-v3');
  assert(packed.sharedFiles.length > 0);
  const byPath = (a, b) => a.path.localeCompare(b.path);
  for (const [index, { files, ...variant }] of packed.variants.entries()) {
    const { files: originalFiles, ...originalVariant } = source.variants[index];
    assert.deepEqual(variant, originalVariant);
    const restored = [...packed.sharedFiles, ...files].sort(byPath);
    assert.deepEqual(restored, originalFiles.toSorted(byPath), variant.version);
    assert.equal(new Set(restored.map(file => file.path)).size, originalFiles.length);
  }
});
test('BAT launchers execute complete UTF-8 lines and preserve installer failure', { skip: process.platform !== 'win32' }, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'sgs bat launcher '));
  try {
    await writeFile(join(directory, 'installer.ps1'), 'param([string]$Action)\nWrite-Output "REACHED:$Action"\nWrite-Output $env:SGS_TOOLBOX_RESOURCES\nexit 23\n');
    for (const [name, action] of [['install.bat', 'Manage'], ['uninstall.bat', 'Uninstall'], ['restore.bat', 'Restore']]) {
      const source = await readFile(join(root, 'microclient', name));
      assert(!/(?<!\r)\n/.test(source.toString()), 'CMD launchers require CRLF even before packaging');
      await writeFile(join(directory, name), source);
      const result = spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/c', `""${join(directory, name)}" "C:\\fixture resources""`], { input: '\n', encoding: 'utf8', windowsHide: true, windowsVerbatimArguments: true, timeout: 15000 });
      assert.equal(result.status, 23, result.stdout + result.stderr);
      assert.equal(result.stderr, '');
      assert(result.stdout.includes(`REACHED:${action}`));
      assert(result.stdout.includes('C:\\fixture resources'));
      if (action === 'Manage') assert(result.stdout.includes('Residual scripts block installation.'));
    }
  } finally { await rm(directory, { recursive: true, force: true }); }
});
test('single-file installer reads its own payload and retains a compact maintenance EXE with both shortcuts', { skip: process.platform !== 'win32', timeout: 30000 }, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'sgs 独立安装包 '));
  try {
    const shared = ['installer.ps1', 'approved-payloads.json', 'official-windows.json'].map(path => ({ path, data: Buffer.from(path) }));
    const install = ['payload.json', 'payload/toolbox.js', 'payload/host.cjs', 'payload/preload.cjs', 'payload/content-pack.json', 'payload/content-pack.bin']
      .map(path => ({ path, data: Buffer.from(path) }));
    const shell = await buildMicroclientInstaller(root, { archive: zipFiles(shared) });
    const executable = join(directory, 'install.exe');
    await writeFile(executable, await buildMicroclientInstaller(root, { archive: zipFiles([...shared, ...install]), maintenance: shell }));
    const probe = join(directory, 'probe.ps1');
    await writeFile(probe, '\ufeff' + `
param([string]$Installer)
$ErrorActionPreference = 'Stop'
$assembly = [Reflection.Assembly]::Load([IO.File]::ReadAllBytes($Installer))
$type = $assembly.GetType('InstallerPackage', $true)
$flags = [Reflection.BindingFlags]'Instance, NonPublic'
$bundle = $type.GetConstructor($flags, $null, @([bool]), $null).Invoke(@($true))
try {
  $folder = Split-Path ($type.GetProperty('Script', $flags).GetValue($bundle))
  if ([IO.File]::ReadAllText((Join-Path $folder 'payload/content-pack.bin')) -cne 'payload/content-pack.bin') { throw 'missing embedded file' }
} finally { $bundle.Dispose() }
if (Test-Path -LiteralPath $folder) { throw 'temporary files not cleaned up' }
$target = Join-Path $PSScriptRoot '微端 SGSOL/resources'
$null = [IO.Directory]::CreateDirectory($target)
$launcher = $assembly.GetType('Installer', $true).GetMethod('AdministratorStartInfo', [Reflection.BindingFlags]'Static, NonPublic')
$start = $launcher.Invoke($null, [object[]]@([string]$Installer, [string]($target + [char]92)))
if (!$start.UseShellExecute -or $start.Verb -cne 'runas' -or $start.FileName -ine $Installer -or $start.WorkingDirectory -ine $PSScriptRoot) { throw 'administrator relaunch points to the wrong executable' }
if ($start.Arguments -cne ('"' + $target + [string]::new([char]92, 2) + '"')) { throw 'administrator relaunch loses the selected path' }
$start = $launcher.Invoke($null, [object[]]@([string]$Installer, ''))
if ($start.Arguments) { throw 'administrator relaunch should leave an empty path blank' }
$data = Join-Path $PSScriptRoot 'data'
$desktop = Join-Path $PSScriptRoot 'desktop'
$programs = Join-Path $PSScriptRoot 'start menu'
$method = $type.GetMethod('SaveMaintenance', [Reflection.BindingFlags]'Static, NonPublic')
$arguments = [object[]]@([string]$target, [string]$data, [string]$desktop, [string]$programs)
$null = $method.Invoke($null, $arguments)
$null = $method.Invoke($null, $arguments)
$saved = Join-Path $data 'SGSOLToolbox/Maintenance/SGSOLToolboxMaintenance.exe'
$shellType = ([Reflection.Assembly]::Load([IO.File]::ReadAllBytes($saved))).GetType('InstallerPackage', $true)
if (!$shellType.GetProperty('IsMaintenance', [Reflection.BindingFlags]'Static, NonPublic').GetValue($null)) { throw 'standalone mode was not selected' }
$bundle = $shellType.GetConstructor($flags, $null, @([bool]), $null).Invoke(@($false))
try {
  $folder = Split-Path ($shellType.GetProperty('Script', $flags).GetValue($bundle))
  if (!(Test-Path -LiteralPath (Join-Path $folder 'installer.ps1')) -or (Test-Path -LiteralPath (Join-Path $folder 'payload'))) { throw 'wrong maintenance contents' }
} finally { $bundle.Dispose() }
$wsh = New-Object -ComObject WScript.Shell
$links = foreach ($location in @($desktop, $programs)) {
  $link = $wsh.CreateShortcut((Join-Path $location '三国杀OL工具箱维护.lnk'))
  if ($link.TargetPath -ine $saved -or $link.Arguments -cne ('"' + $target + '"')) { throw 'shortcut does not preserve the target' }
  $link.FullName
}
if (@($links).Count -ne 2) { throw 'both shortcuts are required' }
'VERIFIED'
`);
    const result = spawnSync(join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'),
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', probe, executable], { windowsHide: true, timeout: 20000, encoding: 'utf8' });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stdout, /VERIFIED/);
    assert.deepEqual(await readFile(join(directory, 'data/SGSOLToolbox/Maintenance/SGSOLToolboxMaintenance.exe')), shell);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
test('microclient excludes dev, browser compatibility implementation and lite plugin implementations', async () => {
  await assert.rejects(bundleCore({ root, edition: 'dev', packages: [], microclient: true }), /full\/lite/);
  await assert.rejects(buildMicroclient({ editions: ['dev'] }), /full\/lite/);
  const { code, inputs } = await bundleCore({ root, edition: 'lite', packages: [], microclient: true });
  assert(!inputs.some(p => p.includes('src/plugins/') || p.endsWith('compat/profiles.js')));
  assert(!code.includes('sgstoolbox:refresh-reentry:v1'));
  assert(!code.includes('userscriptDashboardAddress'));
  assert(code.includes('__SGS_TOOLBOX_MICRO_TOOLS__'));
  assert(!code.includes('__SGS_TOOLBOX_SCRIPT_UPDATE__'));
  assert(!code.includes('一键补齐官方插件') && !code.includes('提交反馈') && !code.includes('查看核心安装页'));
  assert(!code.includes('sgs-toolbox-microclient-lite.zip'));
  assert(!code.includes('.market-update-actions') && !code.includes('.feedback-form'));
  assert(!code.includes('tipsRollOut'), 'touch previews belong in the browser bundle');
});
test('old Chromium receives the APIs used by unchanged market packages', () => {
  const dom = new JSDOM('', { runScripts: 'outside-only' }), w = dom.window;
  delete w.Object.hasOwn; delete w.Array.prototype.at;
  installMicroAPIs(w);
  assert.equal(w.Object.hasOwn({ x: 1 }, 'x'), true);
  assert.equal(w.Array.prototype.at.call([3, 5], -1), 5);
  assert.equal(w.Array.prototype.at.call([3], -2), undefined);
  const original = w.eval('({a:[1], d:new Date(2), m:new Map([[1,{n:2}]])})'); original.self = original;
  const clone = w.structuredClone(original);
  assert.notEqual(clone, original); assert.equal(clone.self, clone); assert.equal(clone.m.get(1).n, 2);
  const tip = w.document.createElement('span'); tip.showPopover(); assert(tip.matches(':popover-open')); tip.hidePopover(); assert(!tip.matches(':popover-open'));
  dom.window.close();
});
test('old Chromium color mixing preserves weights, transparency, focus and inset', () => {
  const css = legacyMicroCSS('a:focus-visible{color:color-mix(in srgb,var(--sgs-accent,#fff) 25%,transparent);inset:0 2px;overflow:clip}', () => '#fff', s => s === 'transparent' ? [0,0,0,0] : [255,255,255,255]);
  assert.match(css, /rgba\(255,255,255,0.25\)/); assert.match(css, /a:focus\{/); assert.match(css, /top:0;right:2px;bottom:0;left:2px/); assert.match(css, /overflow:hidden/);
});
test('old Chromium reuses translated styles through text updates and refreshes on stylesheet or theme changes', async t => {
  const dom = new JSDOM('', { runScripts: 'outside-only' }), win = dom.window, doc = win.document;
  const scope = new ResourceScope();
  t.after(() => { scope.dispose(); win.close(); });
  const host = doc.createElement('div'), shadow = host.attachShadow({ mode: 'open' });
  host.dataset.sgsToolbox = 'compat-test';
  host.style.setProperty('--accent', 'red');
  const label = doc.createElement('span'), source = doc.createElement('style');
  source.textContent = '.one,.two{color:color-mix(in srgb,var(--accent) 25%,transparent);background:color-mix(in srgb,var(--accent) 10%,transparent)}';
  shadow.append(label, source);
  doc.body.append(host);
  const counts = { styles: 0, computed: 0, pixels: 0 };
  const findStyles = shadow.querySelectorAll.bind(shadow);
  shadow.querySelectorAll = selector => { counts.styles++; return findStyles(selector); };
  win.getComputedStyle = element => {
    counts.computed++;
    return { getPropertyValue: name => element.dataset.themeScheme === 'light' ? 'blue' : element.style.getPropertyValue(name) };
  };
  const colors = { red: [255, 0, 0, 255], blue: [0, 0, 255, 255], transparent: [0, 0, 0, 0] };
  win.HTMLCanvasElement.prototype.getContext = () => ({
    clearRect() {}, fillRect() {},
    getImageData() { counts.pixels++; return { data: colors[this.fillStyle] }; },
  });
  const flush = () => new Promise(resolve => setImmediate(resolve));

  installMicroCompatibility(win, scope);
  const fallback = shadow.querySelector('[data-micro-fallback]');
  assert.match(fallback.textContent, /rgba\(255,0,0,0.25\)/);
  assert.deepEqual(counts, { styles: 1, computed: 1, pixels: 2 });

  for (let i = 0; i < 3; i++) {
    label.textContent = 'round ' + i;
    label.firstChild.data += ' updated';
    const row = doc.createElement('div');
    row.innerHTML = '<span>cards</span>';
    shadow.append(row);
    row.remove();
    await flush();
  }
  assert.deepEqual(counts, { styles: 1, computed: 1, pixels: 2 });

  host.style.display = 'block';
  await flush();
  host.dataset.themeScheme = 'light';
  await flush();
  assert.match(fallback.textContent, /rgba\(0,0,255,0.25\)/);
  assert.deepEqual(counts, { styles: 1, computed: 3, pixels: 3 });

  const panel = doc.createElement('section'), lateStyle = doc.createElement('style');
  lateStyle.textContent = '.late{color:color-mix(in srgb,red 20%,transparent)}';
  panel.append(lateStyle);
  shadow.append(panel);
  await flush();
  assert.equal(shadow.lastChild, fallback);
  assert.match(fallback.textContent, /\.late\{color:rgba\(255,0,0,0.2\)/);
  assert.equal(counts.pixels, 3);
  lateStyle.firstChild.data = '.late{overflow:clip}';
  await flush();
  assert.match(fallback.textContent, /\.late\{overflow:hidden\}/);
  panel.remove();
  await flush();
  assert.doesNotMatch(fallback.textContent, /\.late\{/);

  scope.dispose();
  assert.equal(fallback.isConnected, false);
  source.textContent = '.new{overflow:clip}';
  await flush();
  assert.equal(shadow.querySelector('[data-micro-fallback]'), null);
});
test('microclient preload and source IPC accept only top-level official OL game pages', async () => {
  const handlers = {}, host = await readFile(join(root, 'microclient/host.cjs'), 'utf8'), preload = await readFile(join(root, 'microclient/preload.cjs'), 'utf8');
  vm.runInNewContext(host, { URL, __dirname: '/payload', require(id) {
    if (id === 'electron') return { app: { once() {}, on() {} }, ipcMain: { handle() {}, on: (name, fn) => handlers[name] = fn } };
    if (id === 'fs') return { readFileSync: () => 'TOOLBOX' }; if (id === 'path') return { join: (...parts) => parts.join('/') }; if (['crypto', 'https'].includes(id)) return {}; throw Error(id);
  } });
  for (const [url, frameId, expected] of [['https://web.sanguosha.com/220/h5_2/index_110074.php', 0, 'TOOLBOX'], ['https://web.sanguosha.com/login/index.html', 0, ''], ['https://evil.example/220/h5_2/index.php', 0, ''], ['https://web.sanguosha.com/220/h5_2/index.php', 2, '']]) {
    const event = { sender: { getURL: () => url }, senderFrame: { url, parent: frameId ? {} : null }, frameId }; handlers['sgs-toolbox:source:v1'](event); assert.equal(event.returnValue, expected);
    const calls = [], window = { location: { href: url } }; window.top = window.self = window;
    if (frameId) window.top = {};
    vm.runInNewContext(preload, { window, console, require: () => ({ ipcRenderer: { sendSync: () => 'TOOLBOX' }, webFrame: { executeJavaScript: async code => { calls.push(code); } } }) });
    assert.equal(calls.length, expected ? 1 : 0);
  }
});

test('microclient reads old channel selection on startup and rejects live process-wide switching', async () => {
  const handlers = {}, module = { exports: {} }, userData = await mkdtemp(join(tmpdir(), 'sgs-channel-')), files = new Map();
  const host = await readFile(join(root, 'microclient/host.cjs'), 'utf8');
  const fsMock = {
    readFileSync(file) {
      if (file.endsWith('toolbox.js')) return 'TOOLBOX';
      if (file.endsWith('sgs-toolbox-channel.json')) { if (!files.has(file)) { const error = new Error('ENOENT'); error.code = 'ENOENT'; throw error; } return files.get(file); }
      if (file.endsWith('package.json')) return JSON.stringify({ packageId: 3, LoginURL: ['https://web.sanguosha.com/login/air/client/h5/index', 'https://web.sanguosha.com/login/air/client/h5/index', 'https://my.4399.com/yxsgs/wd-home'] });
      throw new Error('unexpected read: ' + file);
    },
    mkdirSync() {}, writeFileSync(file, data) { files.set(file, data); },
    renameSync(from, to) { files.set(to, files.get(from)); files.delete(from); }, unlinkSync() {}
  };
  vm.runInNewContext(host, (() => {
    const sandbox = {
      URL, Buffer, console, __dirname: '/payload', module, exports: module.exports,
      require(id) {
        if (id === 'electron') return { app: { once() {}, on() {}, getPath: () => userData }, ipcMain: { handle(name, fn) { handlers[name] = fn; }, on() {} } };
        if (id === 'fs') return fsMock;
        if (id === 'path') return { join, dirname };
        return {};
      }
    };
    sandbox.global = sandbox;
    return sandbox;
  })());
  const config = join(userData, 'sgs-toolbox-channel.json');
  assert.equal(module.exports.channelPackageId(3), 3);
  files.set(config, JSON.stringify({ packageId: 1 }));
  assert.equal(module.exports.channelPackageId(3), 1);
  files.set(config, JSON.stringify({ packageId: 9 }));
  assert.equal(module.exports.channelPackageId(3), 3);
  files.set(config, JSON.stringify({ packageId: 3 }));
  const shellEvent = { senderFrame: { url: 'file:///C:/SGSOL/resources/app/index_wd.html' } };
  assert.throws(() => handlers['sgs-toolbox:channel-shell:v1'](shellEvent, { action: 'set', packageId: 1 }), /未知/);
  assert.equal(JSON.parse(files.get(config)).packageId, 3);
});

test('channel switch utility writes and removes the override config', { skip: process.platform !== 'win32' }, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'sgs-channel-tool-')), config = join(directory, 'sgs-toolbox-channel.json'), script = join(root, 'microclient/switch-channel.ps1');
  const run = (...args) => spawnSync(join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'), ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-ConfigPath', config, ...args], { input: '', encoding: 'utf8', timeout: 30000, windowsHide: true });
  try {
    let result = run('-PackageId', '1');
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.equal(JSON.parse(await readFile(config, 'utf8')).packageId, 1);
    result = run('-PackageId', '3');
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.equal(JSON.parse(await readFile(config, 'utf8')).packageId, 3);
    assert.match(run('-Status').stdout, /4399/);
    result = run('-Default');
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.equal(existsSync(config), false);
    assert.notEqual(run('-PackageId', '9').status, 0);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

function asar(files) {
  const header = { files: {} }; let offset = 0; const blobs = [];
  for (const [path, text] of Object.entries(files)) {
    const parts = path.split('/'); let node = header;
    for (const key of parts.slice(0, -1)) node = node.files[key] ??= { files: {} };
    const data = Buffer.from(text); node.files[parts.at(-1)] = { size: data.length, offset: String(offset) }; offset += data.length; blobs.push(data);
  }
  const json = Buffer.from(JSON.stringify(header)), padded = Math.ceil((json.length + 4) / 4) * 4;
  const prefix = Buffer.alloc(16); prefix.writeUInt32LE(4); prefix.writeUInt32LE(padded + 4, 4); prefix.writeUInt32LE(padded, 8); prefix.writeUInt32LE(json.length, 12);
  return Buffer.concat([prefix, json, Buffer.alloc(padded - 4 - json.length), ...blobs]);
}
test('Windows installer blocks residual/modified scripts and supports transactional full/lite/max/restore', { skip: process.platform !== 'win32', timeout: 180000 }, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'sgs 微端安装 ')), resources = join(directory, 'SGSOL/resources'), pkg = join(directory, '安装包');
  const officialAssets = { 'main.js': OFFICIAL_MAIN_TEXT, 'package.json': '{"name":"SGSOL","version":"1.1.6"}', 'script/electron_renderer.js': 'OFFICIAL_PRELOAD', 'script/electron_frame.js': FRAME_TEXT, 'index_wd.html': SHELL_HTML };
  const channelAssets = { ...officialAssets, 'package.json': '{"name":"SGSOL","version":"1.1.3"}' };
  const archive = asar(officialAssets), channelArchive = asar(channelAssets);
  const officialFiles = assets => Object.entries(assets).map(([path, data]) => ({ path, sha256: sha(data) }));
  try {
    await mkdir(resources, { recursive: true }); await mkdir(join(pkg, 'payload'), { recursive: true });
    await writeFile(join(directory, 'SGSOL/SGSOL.exe'), 'test fixture only'); await writeFile(join(resources, 'app.asar'), archive);
    await writeFile(join(directory, 'user-data-sentinel'), 'plugins/settings/disabled/rollback remain');
    await writeFile(join(pkg, 'installer.ps1'), '\ufeff' + await readFile(join(root, 'microclient/installer.ps1'), 'utf8'));
    const officialManifest = { format: 'sgs-toolbox-official-windows-v2', variants: [
      { channel: 'official', version: '1.1.6', platform: 'win32', sha256: sha(archive), resources: [], files: officialFiles(officialAssets) },
      { channel: '4399', version: '1.1.3', platform: 'win32', sha256: sha(channelArchive), resources: [], files: officialFiles(channelAssets) },
    ] };
    await writeFile(join(pkg, 'official-windows.json'), JSON.stringify(officialManifest));
    const payload = [];
    for (const name of ['host.cjs', 'preload.cjs']) { const data = await readFile(join(root, 'microclient', name)); await writeFile(join(pkg, 'payload', name), data); payload.push({ path: name, sha256: sha(data) }); }
    await writeFile(join(pkg, 'payload/toolbox.js'), 'void 0;'); payload.push({ path: 'toolbox.js', sha256: sha('void 0;') });
    const approvals = [{ toolboxSha256: sha('void 0;'), hostSha256: payload.find(f=>f.path==='host.cjs').sha256, preloadSha256: payload.find(f=>f.path==='preload.cjs').sha256 }];
    await writeFile(join(pkg, 'approved-payloads.json'), JSON.stringify(approvals));
    const manifest = (edition, files = payload) => writeFile(join(pkg, 'payload.json'), JSON.stringify({ format: 'sgs-toolbox-microclient-v1', edition, version: '1.0.0', files }));
    await manifest('full');
    const sharedNames = ['installer.ps1', 'official-windows.json', 'approved-payloads.json'];
    const installerFiles = names => Promise.all(names.map(async path => ({ path, data: await readFile(join(pkg, path)) })));
    const common = await installerFiles(sharedNames);
    const maintenance = await buildMicroclientInstaller(root, { archive: zipFiles(common) });
    const executable = await buildMicroclientInstaller(root, {
      archive: zipFiles([...common, ...await installerFiles(['payload.json', ...payload.map(file => 'payload/' + file.path)])]), maintenance,
    });
    const optionalHeader = executable.readUInt32LE(0x3c) + 24;
    assert.equal(executable.readUInt16LE(optionalHeader + 68), 2, 'installer uses the Windows GUI subsystem');
    await writeFile(join(directory, 'install.exe'), executable);
    await writeFile(join(directory, 'maintenance.exe'), maintenance);
    const invokeEmbedded = join(directory, 'invoke-embedded.ps1');
    await writeFile(invokeEmbedded, `
param([string]$Exe, [string]$Action)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$type = ([Reflection.Assembly]::Load([IO.File]::ReadAllBytes($Exe))).GetType('InstallerPackage', $true)
$flags = [Reflection.BindingFlags]'Instance, NonPublic'
$bundle = $type.GetConstructor($flags, $null, @([bool]), $null).Invoke(@($Action -eq 'Install'))
try {
  $script = $type.GetProperty('Script', $flags).GetValue($bundle)
  & "$PSHOME/powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $script -Action $Action -Gui
  exit $LASTEXITCODE
} finally { $bundle.Dispose() }
`);
    const embedded = (name, action) => {
      const result = spawnSync(join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'),
        ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', invokeEmbedded, join(directory, name), action],
        { cwd: directory, env: { ...process.env, SGS_TOOLBOX_RESOURCES: resources }, input: '', encoding: 'utf8', timeout: 45000, windowsHide: true });
      assert.ifError(result.error);
      assert.equal(result.status, 0, result.stdout + result.stderr);
      return result.stdout;
    };
    const run = (action, input = '') => spawnSync(join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'), ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(pkg, 'installer.ps1'), '-Resources', resources, '-Action', action], { input, encoding: 'utf8', timeout: 45000, windowsHide: true });
    // Windows PowerShell restores ProgramFiles at startup. Apply the fixture's
    // default-directory isolation inside that process before invoking the installer.
    await writeFile(join(pkg, 'isolated-installer.ps1'), "[Console]::InputEncoding = [Text.Encoding]::UTF8\n$env:ProgramFiles = $env:SGS_TEST_NO_DEFAULT\n${env:ProgramFiles(x86)} = $env:SGS_TEST_NO_DEFAULT\n$env:LOCALAPPDATA = $env:SGS_TEST_NO_DEFAULT\n& (Join-Path $PSScriptRoot 'installer.ps1') @args\nexit $LASTEXITCODE\n");
    const spawnInstall = (args, options = {}) => spawnSync(join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'), ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(pkg, options.env ? 'isolated-installer.ps1' : 'installer.ps1'), ...args], { input: '', encoding: 'utf8', timeout: 45000, windowsHide: true, ...options });
    const pass = (action, input) => { const result = run(action, input); assert.equal(result.status, 0, result.stdout + result.stderr); return result; };
    const fail = (action, input) => { const result = run(action, input); assert.equal(result.status, 1, result.stdout + result.stderr); return result; };
    const runGui = (action, status, target = join(directory, 'SGSOL')) => {
      const result = spawnSync(join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'),
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', join(pkg, 'installer.ps1'), '-Action', action, '-Gui'],
        { cwd: directory, env: { ...process.env, SGS_TOOLBOX_RESOURCES: target }, input: '', encoding: 'utf8', timeout: 45000, windowsHide: true });
      assert.ifError(result.error);
      assert.equal(result.status, status, result.stdout + result.stderr);
      return result.stdout;
    };
    pass('Audit'); pass('Uninstall');
    pass('Manage', '0\n'); fail('Manage', 'invalid\n');
    assert.match(runGui('Install', 1, join(directory, '不存在')), /SGS_TOOLBOX_GUI_ERROR\t指定的微端目录无效/);
    for (const name of ['app/main.js', 'xc-ext/xc-ext.js', 'nested/unknown.js', 'app.asar.bak', 'app.zip']) {
      const file = join(resources, name); await mkdir(resolve(file, '..'), { recursive: true }); await writeFile(file, 'unknown'); fail('Install', '\n');
      await rm(name.includes('/') ? resolve(file, '..') : file, { recursive: true, force: true });
    }
    assert.match(embedded('install.exe', 'Install'), /SGS_TOOLBOX_GUI_TARGET\t[^\r\n]*微端安装[^\r\n]*\r?\n[\s\S]*安装成功/);
    assert.equal(JSON.parse(await readFile(join(resources, 'app/sgs-toolbox-install.json'), 'utf8')).edition, 'full');
    assert.match(await readFile(join(resources, 'app/main.js'), 'utf8'), /host\.cjs/);
    assert.match(await readFile(join(resources, 'app/main.js'), 'utf8'), /channelPackageId\(global\.PackageId\)/);
    assert.equal(await readFile(join(resources, 'app/index_wd.html'), 'utf8'), SHELL_HTML);
    assert.match(await readFile(join(resources, 'app/script/electron_frame.js'), 'utf8'), /__SGS_TOOLBOX_CHANNEL__/);
    assert.equal(existsSync(join(directory, 'SGSOL/switch-channel.bat')), false);
    assert.equal(existsSync(join(directory, 'SGSOL/switch-channel.ps1')), false);
    assert.equal(sha(await readFile(join(resources, 'sgs-toolbox-official.asar'))), sha(archive));
    pass('Audit');
    await writeFile(join(pkg, 'official-windows.json'), JSON.stringify(packOfficialWindows(officialManifest)));
    pass('Audit');
    const noDefault = join(directory, 'no-default'), isolate = { ...process.env, SGS_TEST_NO_DEFAULT: noDefault, ProgramFiles: noDefault, 'ProgramFiles(x86)': noDefault, LOCALAPPDATA: noDefault, SGS_TOOLBOX_RESOURCES: '' };
    const rootAudit = spawnInstall(['-Resources', join(directory, 'SGSOL'), '-Action', 'Audit']);
    assert.equal(rootAudit.status, 0, rootAudit.stdout + rootAudit.stderr);
    const cwdAudit = spawnInstall(['-Action', 'Audit'], { cwd: resources, env: isolate });
    assert.equal(cwdAudit.status, 0, cwdAudit.stdout + cwdAudit.stderr);
    await mkdir(join(directory, 'prompt-cwd'));
    const promptAudit = spawnInstall(['-Action', 'Audit'], { cwd: join(directory, 'prompt-cwd'), env: isolate, input: 'not-a-client\n' + join(directory, 'SGSOL') + '\n' });
    assert.equal(promptAudit.status, 0, promptAudit.stdout + promptAudit.stderr);
    const savedState = await readFile(join(resources, 'app/sgs-toolbox-install.json'), 'utf8'), forged = JSON.parse(savedState);
    await writeFile(join(resources, 'app/forged-script.js'), 'unknown'); forged.files.push({path:'forged-script.js',sha256:sha('unknown')});
    await writeFile(join(resources, 'app/sgs-toolbox-install.json'), JSON.stringify(forged)); fail('Install', '\n');
    await rm(join(resources, 'app/forged-script.js')); await writeFile(join(resources, 'app/sgs-toolbox-install.json'), savedState);
    const sharedFile = join(resources, 'app/index_wd.html'), modifiedSharedFile = SHELL_HTML + '\n<!-- modified -->';
    const forgedSharedState = JSON.parse(savedState);
    forgedSharedState.files.find(file => file.path === 'index_wd.html').sha256 = sha(modifiedSharedFile);
    await writeFile(sharedFile, modifiedSharedFile);
    await writeFile(join(resources, 'app/sgs-toolbox-install.json'), JSON.stringify(forgedSharedState));
    fail('Audit');
    await writeFile(sharedFile, SHELL_HTML);
    await writeFile(join(resources, 'app/sgs-toolbox-install.json'), savedState);
    await writeFile(join(resources, 'app/unknown.js'), 'unknown'); fail('Install', '\n'); fail('Restore'); fail('Uninstall'); await rm(join(resources, 'app/unknown.js'));
    const main = await readFile(join(resources, 'app/main.js')); await writeFile(join(resources, 'app/main.js'), 'tampered'); fail('Install', '\n'); await writeFile(join(resources, 'app/main.js'), main);
    const maxFiles = { 'toolbox.js': '// MAX\nvoid 0;', 'content-pack.json': '{"entries":[]}', 'content-pack.bin': 'bundled assets' };
    for (const [name, data] of Object.entries(maxFiles)) await writeFile(join(pkg, 'payload', name), data);
    approvals.push({ ...approvals[0], edition: 'max', toolboxSha256: sha(maxFiles['toolbox.js']),
      contentIndexSha256: sha(maxFiles['content-pack.json']), contentPackSha256: sha(maxFiles['content-pack.bin']) });
    await writeFile(join(pkg, 'approved-payloads.json'), JSON.stringify(approvals));
    await manifest('max', [...payload.filter(file => file.path !== 'toolbox.js'),
      ...Object.entries(maxFiles).map(([path, data]) => ({ path, sha256: sha(data) }))]);
    pass('Install'); pass('Audit');
    const stateFile = join(resources, 'app/sgs-toolbox-install.json');
    const maxState = await readFile(stateFile, 'utf8');
    assert.equal(JSON.parse(maxState).edition, 'max');
    const installedPack = join(resources, 'app/sgs-toolbox/content-pack.bin');
    assert.equal(await readFile(installedPack, 'utf8'), maxFiles['content-pack.bin']);
    const forgedMax = JSON.parse(maxState);
    forgedMax.files.find(file => file.path === 'sgs-toolbox/content-pack.bin').sha256 = sha('modified');
    await writeFile(installedPack, 'modified');
    await writeFile(stateFile, JSON.stringify(forgedMax));
    fail('Audit');
    await writeFile(installedPack, maxFiles['content-pack.bin']);
    await writeFile(stateFile, maxState);
    await rm(join(pkg, 'payload/content-pack.bin'));
    await rm(join(pkg, 'payload/content-pack.json'));
    await writeFile(join(pkg, 'payload/toolbox.js'), 'void 0;');
    await manifest('lite'); pass('Install');
    assert.equal(existsSync(installedPack), false);
    assert.equal(JSON.parse(await readFile(join(resources, 'app/sgs-toolbox-install.json'), 'utf8')).edition, 'lite');
    assert.equal(await readFile(join(directory, 'user-data-sentinel'), 'utf8'), 'plugins/settings/disabled/rollback remain');
    await writeFile(join(pkg, 'payload/toolbox.js'), 'tampered payload'); fail('Install', '\n'); await writeFile(join(pkg, 'payload/toolbox.js'), 'void 0;');
    assert.match(embedded('maintenance.exe', 'Uninstall'), /已卸载工具箱并恢复官方微端/);
    pass('Uninstall'); assert.equal(sha(await readFile(join(resources, 'app.asar'))), sha(archive)); assert(!((await readdir(resources)).includes('app')));
    await writeFile(join(resources, 'app.asar'), channelArchive);
    pass('Install'); pass('Audit'); pass('Restore');
    assert.equal(sha(await readFile(join(resources, 'app.asar'))), sha(channelArchive));
    await writeFile(join(resources, 'app.asar'), 'modified official'); fail('Install', '\n');
  } finally { await rm(directory, { recursive: true, force: true }); }
});
test('installer requires explicit GUI confirmation when verification fails and keeps the verified flow', { skip: process.platform !== 'win32', timeout: 180000 }, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'sgs-micro-force-')), resources = join(directory, 'SGSOL/resources'), pkg = join(directory, 'package');
  const archive = asar({ 'main.js': OFFICIAL_MAIN_TEXT, 'package.json': '{"name":"SGSOL","version":"1.1.6"}', 'script/electron_renderer.js': 'OFFICIAL_PRELOAD', 'script/electron_frame.js': FRAME_TEXT, 'index_wd.html': SHELL_HTML });
  const files = Object.entries({ 'main.js': OFFICIAL_MAIN_TEXT, 'package.json': '{"name":"SGSOL","version":"1.1.6"}', 'script/electron_renderer.js': 'OFFICIAL_PRELOAD', 'script/electron_frame.js': FRAME_TEXT, 'index_wd.html': SHELL_HTML }).map(([path, data]) => ({ path, sha256: sha(data) }));
  const payload = [];
  try {
    await mkdir(resources, { recursive: true }); await mkdir(join(pkg, 'payload'), { recursive: true }); await mkdir(join(resources, 'xc-ext'), { recursive: true });
    await writeFile(join(directory, 'SGSOL/SGSOL.exe'), 'test fixture only'); await writeFile(join(resources, 'app.asar'), archive);
    await writeFile(join(resources, 'xc-ext/xc-ext.js'), 'residual old script');
    await writeFile(join(pkg, 'installer.ps1'), '\ufeff' + (await readFile(join(root, 'microclient/installer.ps1'), 'utf8')).replace(/^\ufeff/, ''));
    await writeFile(join(pkg, 'official-windows.json'), JSON.stringify({ format: 'sgs-toolbox-official-windows-v2', variants: [{ channel: 'official', version: '1.1.6', platform: 'win32', sha256: '0'.repeat(64), resources: [], files }] }));
    for (const name of ['host.cjs', 'preload.cjs']) { const data = await readFile(join(root, 'microclient', name)); await writeFile(join(pkg, 'payload', name), data); payload.push({ path: name, sha256: sha(data) }); }
    await writeFile(join(pkg, 'payload/toolbox.js'), 'void 0;'); payload.push({ path: 'toolbox.js', sha256: sha('void 0;') });
    await writeFile(join(pkg, 'approved-payloads.json'), JSON.stringify([{ toolboxSha256: sha('void 0;'), hostSha256: payload.find(f => f.path === 'host.cjs').sha256, preloadSha256: payload.find(f => f.path === 'preload.cjs').sha256 }]));
    const writeManifest = (bogus) => writeFile(join(pkg, 'payload.json'), JSON.stringify({ format: 'sgs-toolbox-microclient-v1', edition: 'lite', version: '0.0.0-test', files: bogus ? [{ path: 'toolbox.js', sha256: 'f'.repeat(64) }] : payload }));
    await writeManifest(true);
    const run = (input, action = 'Install', gui = false) => spawnSync(join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'),
      ['-NoProfile', ...(gui ? ['-NonInteractive'] : []), '-ExecutionPolicy', 'Bypass', '-File', join(pkg, 'installer.ps1'), '-Resources', resources, '-Action', action, ...(gui ? ['-Gui'] : [])],
      { input, encoding: 'utf8', timeout: 60000, windowsHide: true });
    const pass = (input, action = 'Install') => { const result = run(input, action); assert.equal(result.status, 0, result.stdout + result.stderr); return result; };
    const fail = (input, action = 'Install') => { const result = run(input, action); assert.equal(result.status, 1, result.stdout + result.stderr); return result; };

    // Distinguish a damaged package from an incompatible installation before accepting force.
    const cancelled = fail('\n');
    assert.match(cancelled.stdout, /SHA-256/);
    const guiCancelled = run('cancel\n', 'Install', true);
    assert.equal(guiCancelled.status, 1, guiCancelled.stdout + guiCancelled.stderr);
    assert.match(guiCancelled.stdout, /SGS_TOOLBOX_GUI_CONFIRM\t你可能以前使用过小抄/);
    assert.match(guiCancelled.stdout, /SGS_TOOLBOX_GUI_ERROR\t未确认风险/);
    assert.doesNotMatch(guiCancelled.stdout, /SGS_TOOLBOX_GUI_APPLY/);
    assert.equal(run('y\n', 'Install', true).status, 1, 'the legacy terminal response cannot confirm a GUI operation');
    assert.equal(sha(await readFile(join(resources, 'app.asar'))), sha(archive)); assert(!(await readdir(resources)).includes('app'));
    const forced = run('proceed\n', 'Install', true);
    assert.equal(forced.status, 0, forced.stdout + forced.stderr);
    assert.match(forced.stdout, /已确认强制安装/);
    assert(!forced.stdout.includes('CLEAN'));
    assert.equal(JSON.parse(await readFile(join(resources, 'app/sgs-toolbox-install.json'), 'utf8')).forced, true);
    assert.match(await readFile(join(resources, 'app/main.js'), 'utf8'), /host\.cjs/);
    assert.match(await readFile(join(resources, 'app/main.js'), 'utf8'), /channelPackageId\(global\.PackageId\)/);
    assert.equal(await readFile(join(resources, 'xc-ext/xc-ext.js'), 'utf8'), 'residual old script');
    assert.equal(sha(await readFile(join(resources, 'sgs-toolbox-official.asar'))), sha(archive));

    // Once verification passes again, installation proceeds without any confirmation input and drops the forced marker.
    await rm(join(resources, 'xc-ext'), { recursive: true, force: true });
    await writeFile(join(pkg, 'official-windows.json'), JSON.stringify({ format: 'sgs-toolbox-official-windows-v2', variants: [
      { channel: 'other', version: '0.0.0', platform: 'win32', sha256: 'b'.repeat(64), resources: [], files: [] },
      { channel: 'official', version: '1.1.6', platform: 'win32', sha256: sha(archive), resources: [], files }
    ] }));
    await writeManifest(false);
    pass('');
    assert(!('forced' in JSON.parse(await readFile(join(resources, 'app/sgs-toolbox-install.json'), 'utf8'))));
  } finally { await rm(directory, { recursive: true, force: true }); }
});
test('installer requires confirmation before force uninstall and legacy restore', { skip: process.platform !== 'win32', timeout: 180000 }, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'sgs-micro-force-uninstall-')), resources = join(directory, 'SGSOL/resources'), pkg = join(directory, 'package');
  const archive = asar({ 'main.js': OFFICIAL_MAIN_TEXT, 'package.json': '{"name":"SGSOL","version":"1.1.6"}', 'script/electron_renderer.js': 'OFFICIAL_PRELOAD', 'script/electron_frame.js': FRAME_TEXT, 'index_wd.html': SHELL_HTML });
  const files = Object.entries({ 'main.js': OFFICIAL_MAIN_TEXT, 'package.json': '{"name":"SGSOL","version":"1.1.6"}', 'script/electron_renderer.js': 'OFFICIAL_PRELOAD', 'script/electron_frame.js': FRAME_TEXT, 'index_wd.html': SHELL_HTML }).map(([path, data]) => ({ path, sha256: sha(data) }));
  const payload = [];
  try {
    await mkdir(resources, { recursive: true }); await mkdir(join(pkg, 'payload'), { recursive: true });
    await writeFile(join(directory, 'SGSOL/SGSOL.exe'), 'test fixture only'); await writeFile(join(resources, 'app.asar'), archive);
    await writeFile(join(directory, 'user-data-sentinel'), 'plugins/settings/disabled/rollback remain');
    await writeFile(join(pkg, 'installer.ps1'), '﻿' + (await readFile(join(root, 'microclient/installer.ps1'), 'utf8')).replace(/^﻿/, ''));
    await writeFile(join(pkg, 'official-windows.json'), JSON.stringify({ format: 'sgs-toolbox-official-windows-v2', variants: [{ channel: 'official', version: '1.1.6', platform: 'win32', sha256: sha(archive), resources: [], files }] }));
    for (const name of ['host.cjs', 'preload.cjs']) { const data = await readFile(join(root, 'microclient', name)); await writeFile(join(pkg, 'payload', name), data); payload.push({ path: name, sha256: sha(data) }); }
    await writeFile(join(pkg, 'payload/toolbox.js'), 'void 0;'); payload.push({ path: 'toolbox.js', sha256: sha('void 0;') });
    await writeFile(join(pkg, 'approved-payloads.json'), JSON.stringify([{ toolboxSha256: sha('void 0;'), hostSha256: payload.find(f => f.path === 'host.cjs').sha256, preloadSha256: payload.find(f => f.path === 'preload.cjs').sha256 }]));
    await writeFile(join(pkg, 'payload.json'), JSON.stringify({ format: 'sgs-toolbox-microclient-v1', edition: 'lite', version: '0.0.0-test', files: payload }));
    const run = (action, input = '', gui = false) => spawnSync(join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'),
      ['-NoProfile', ...(gui ? ['-NonInteractive'] : []), '-ExecutionPolicy', 'Bypass', '-File', join(pkg, 'installer.ps1'), '-Resources', resources, '-Action', action, ...(gui ? ['-Gui'] : [])],
      { input, encoding: 'utf8', timeout: 60000, windowsHide: true });
    const pass = (action, input) => { const result = run(action, input); assert.equal(result.status, 0, result.stdout + result.stderr); return result; };
    const fail = (action, input) => { const result = run(action, input); assert.equal(result.status, 1, result.stdout + result.stderr); return result; };

    pass('Install');
    assert.equal(existsSync(join(resources, 'app')), true);
    // Cancel keeps the modified install and its original backup in place.
    await writeFile(join(resources, 'app/main.js'), 'tampered');
    await mkdir(join(resources, 'xc-ext')); await writeFile(join(resources, 'xc-ext/xc-ext.js'), 'residual old script');
    const cancelled = run('Uninstall', 'cancel\n', true);
    assert.equal(cancelled.status, 1, cancelled.stdout + cancelled.stderr);
    assert.match(cancelled.stdout, /SGS_TOOLBOX_GUI_CONFIRM\t继续恢复/);
    assert.doesNotMatch(cancelled.stdout, /SGS_TOOLBOX_GUI_APPLY/);
    assert.equal(existsSync(join(resources, 'app')), true);
    assert.equal(existsSync(join(resources, 'app.asar')), false);
    // The affirmative GUI response restores the archive and retains scripts outside app.
    const restored = run('Uninstall', 'proceed\n', true);
    assert.equal(restored.status, 0, restored.stdout + restored.stderr);
    assert.match(restored.stdout, /SGS_TOOLBOX_GUI_APPLY/);
    assert.equal(sha(await readFile(join(resources, 'app.asar'))), sha(archive));
    assert(!(await readdir(resources)).includes('app'));
    assert(!(await readdir(resources)).includes('sgs-toolbox-official.asar'));
    assert.equal(await readFile(join(resources, 'xc-ext/xc-ext.js'), 'utf8'), 'residual old script');
    assert.equal(await readFile(join(directory, 'user-data-sentinel'), 'utf8'), 'plugins/settings/disabled/rollback remain');

    // restore.bat shares the forced path, including when the install record is missing.
    await rm(join(resources, 'xc-ext'), { recursive: true, force: true });
    pass('Install');
    await rm(join(resources, 'app/sgs-toolbox-install.json'));
    fail('Restore', '\n');
    assert.equal(existsSync(join(resources, 'app')), true);
    pass('Restore', 'y\n');
    assert.equal(sha(await readFile(join(resources, 'app.asar'))), sha(archive));
    assert(!(await readdir(resources)).includes('app'));
  } finally { await rm(directory, { recursive: true, force: true }); }
});

