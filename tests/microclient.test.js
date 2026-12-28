import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { execFile, spawnSync } from 'node:child_process';
import { promisify } from 'node:util';
import { createServer } from 'node:http';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';
import { bundleCore, inspectBrowserCode } from '../tools/distribution-build.mjs';
import { buildMicroclient, buildMicroclientInstaller, packOfficialWindows } from '../tools/build-microclient.mjs';
import { zipFiles } from '../tools/microclient-zip.mjs';
import { installMicroAPIs, installMicroCompatibility, legacyMicroCSS } from '../src/core/micro-compatibility.js';
import { ResourceScope } from '../src/core/resources.js';
import { OL_FILES, OL_ROOT } from '../src/plugins/skins/ol-assets.js';
import contentCache from '../microclient/content-cache.cjs';
import accountPages from '../microclient/account-pages.cjs';

const root = resolve(import.meta.dirname, '..'), sha = data => createHash('sha256').update(data).digest('hex');
const OFFICIAL_MAIN_TEXT = 'const package = require("./package.json");\r\nglobal.PackageId = package.packageId;\r\n';
const SHELL_HTML = '<!doctype html>\r\n<html><head><meta charset="utf-8"></head><body><div id="eBottomDiv"></div></body></html>\r\n';
const FRAME_TEXT = 'const { ipcRenderer, remote } = require("electron");\r\n';
test('native login tabs are scoped to OL and allow passwords only on exact native entries', () => {
  const { entryChannel, channelURL, loginChannel } = accountPages;
  const kuaiwan = 'http://web.kuaiwan.com/kwsgsn/index.html';
  const urls = [
    [5, 'https://www.kuaiwan.com/gamedir/8268000/loginexe/index.html'],
    [9, 'https://wan.baidu.com/microend?gameId=19793595']
  ];
  assert.equal(channelURL(5, kuaiwan), urls[0][1]);
  for (const [id, href] of urls) {
    const url = new URL(href);
    url.searchParams.append('t', '123456789');
    assert.equal(entryChannel(url.href), id);
    assert.equal(channelURL(1, href), null);
    assert.equal(loginChannel(url.href), id);
    url.searchParams.append('t', '123');
    assert.equal(loginChannel(url.href), 0);
    assert.equal(entryChannel(url.href), 0);
  }
  for (const href of [kuaiwan, urls[0][1].replace('8268000','9496000'), 'https://web.sanguosha.com/login/air/feihuo/client/index', urls[0][1] + '/other',
    urls[1][1].replace('19793595','19793616'), urls[1][1] + '&gameId=19793616',
    urls[1][1].replace('wan.baidu.com','wan.baidu.com.example.org'), 'https://wan.baidu.com/microend']) {
    assert.equal(entryChannel(href), 0, href);
  }
});
test('Baidu server selection keeps only layout access on the OL microend route', () => {
  const { isBaiduMicroend, entryChannel, loginChannel } = accountPages;
  const base = 'https://wan.baidu.com/microend?gameId=19793595';
  for (const url of [base + '#servers', base + '&state=returned', base + '&t=123#select']) {
    assert.equal(isBaiduMicroend(url), true);
    assert.equal(entryChannel(url), 0);
    assert.equal(loginChannel(url), 0);
  }
  for (const url of [base.replace('19793595', '19793616'), base + '&gameId=19793595',
    base.replace('wan.baidu.com', 'wan.baidu.com.example.org'), base.replace('microend', 'game'),
    base.replace('https:', 'http:'), 'https://web.sanguosha.com/220/h5_2/index.php']) {
    assert.equal(isBaiduMicroend(url), false, url);
  }
});
test('Windows 1.0.9 baselines cover both architectures of all five channels', async () => {
  const { sharedFiles, variants } = JSON.parse(await readFile(join(root, 'microclient/official-windows-1.0.9.json'), 'utf8'));
  assert.equal(new Set(variants.map(v => v.sha256)).size, 5);
  assert.equal(new Set(variants.map(v => v.installerSha256)).size, 5);
  for (const channel of ['official', '4399', 'kuaiwan', 'feihuo', 'baidu']) {
    const pair = variants.filter(v => v.channel === channel);
    assert.deepEqual(pair.map(v => v.arch).sort(), ['ia32', 'x64']);
    assert.equal(pair[0].sha256, pair[1].sha256);
    for (const variant of pair) {
      assert.equal(variant.version, '1.0.9');
      assert.deepEqual(variant.files.map(f => f.path), ['package.json']);
      const files = [...sharedFiles, ...variant.files];
      assert.equal(new Set(files.map(f => f.path)).size, 334);
      for (const file of [...files, ...variant.resources]) assert.match(file.sha256, /^[a-f0-9]{64}$/);
    }
  }
});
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
test('late compatibility install reaches native controls when game globals shadow DOM classes', t => {
  const w = new JSDOM('', { runScripts: 'outside-only' }).window;
  t.after(() => w.close());
  const doc = w.document, button = doc.createElement('button'), fragment = doc.createDocumentFragment();
  for (const name of ['Element', 'Document', 'DocumentFragment']) delete w[name].prototype.replaceChildren;
  for (const name of ['Element', 'HTMLElement', 'Document', 'DocumentFragment']) w[name] = class GameClass {};
  assert.equal(button.replaceChildren, undefined);
  installMicroAPIs(w);
  const installed = button.replaceChildren;
  installMicroAPIs(w);
  assert.equal(button.replaceChildren, installed);
  for (const node of [button, fragment, doc.createElement('div').attachShadow({ mode: 'open' })]) {
    node.append('old');
    const icon = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
    node.replaceChildren(icon);
    assert.equal(node.childNodes.length, 1);
    assert.equal(node.firstChild, icon);
  }
  assert.equal(typeof doc.replaceChildren, 'function');
  assert.equal(w.Element.prototype.replaceChildren, undefined);
  assert.equal(w.HTMLElement.prototype.showPopover, undefined);
  button.showPopover();
  assert(button.matches('button') && button.matches(':popover-open'));
  button.hidePopover();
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
  assert.equal(module.exports.channelPackageId(7), 1);
  files.set(config, JSON.stringify({ packageId: 7 }));
  assert.equal(module.exports.channelPackageId(3), 1);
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
    for (const id of [5, 9]) {
      assert.equal(run('-PackageId', String(id)).status, 0);
      assert.equal(JSON.parse(await readFile(config, 'utf8')).packageId, id);
    }
    assert.notEqual(run('-PackageId', '11').status, 0);
    assert.notEqual(run('-PackageId', '7').status, 0);
    assert.notEqual(run('-PackageId', '6').status, 0);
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

test('unified maintenance retains the offline payload and checks disabled scripts without executing backups', { skip: process.platform !== 'win32', timeout: 30000 }, async () => {
  const directory = await mkdtemp(join(root, '.sgs-maintenance-'));
  try {
    const files = ['installer.ps1', 'approved-payloads.json', 'official-windows.json', 'payload.json',
      'payload/toolbox.js', 'payload/host.cjs', 'payload/preload.cjs'].map(path => ({ path, data: Buffer.from(path) }));
    const executable = join(directory, 'install.exe');
    await writeFile(executable, await buildMicroclientInstaller(root, { archive: zipFiles(files) }));
    await writeFile(join(directory, 'backup.zip'), zipFiles([{ path: '../legacy.user.js', data: Buffer.from(
      '// ==UserScript==\n// @name 小抄\n// @version 1.2\n// ==/UserScript==\nthrow new Error("not metadata")') }]));
    const probe = join(directory, 'check.ps1');
    await writeFile(probe, '\ufeff' + `
$ErrorActionPreference = 'Stop'
$a = [Reflection.Assembly]::LoadFrom((Join-Path $PSScriptRoot 'install.exe'))
$flags = [Reflection.BindingFlags]'Static,NonPublic'
$pkg = $a.GetType('InstallerPackage')
if ($pkg.GetProperty('IsMaintenance', $flags).GetValue($null)) { throw 'installer payload unavailable' }
$pkg.GetMethod('SaveMaintenance', $flags).Invoke($null, [object[]]@($PSScriptRoot, "$PSScriptRoot/data", "$PSScriptRoot/desktop", "$PSScriptRoot/menu"))
$scripts = $a.GetType('MaintenanceScripts')
$rows = [System.Collections.Generic.Dictionary[string,string]]::new()
$rows.Add('!extdb.@meta#a', '{"value":{"name":"小抄","enabled":false,"version":"1.7"}}')
$rows.Add('!extdb.@meta#b', '{"value":{"name":"三国杀OL工具箱","namespace":"sgs-ol-toolbox","version":"1.2.3","enabled":true}}')
$rows.Add('!extdb.@source#a', 'private source')
$rows.Add('!extdb.@meta#c', '{"value":{"name":"unrelated"}}')
$result = $scripts.GetMethod('Summarize', $flags).Invoke($null, @($rows))
if ($result -notmatch '小抄.*已停用' -or $result -notmatch '1.2.3.*已启用' -or $result -match 'private|unrelated') { throw $result }
$backup = $scripts.GetMethod('FromBackup', $flags).Invoke($null, @("$PSScriptRoot/backup.zip"))
if ($backup -notmatch '疑似小抄' -or $backup -match 'not metadata') { throw $backup }
$browser = $a.GetType('MaintenanceBrowser')
foreach ($allowed in 'true','false') {
  [IO.File]::WriteAllText("$PSScriptRoot/Secure Preferences", '{"extensions":{"settings":{"fixture":{"user_scripts_enabled":' + $allowed + '}}}}')
  $state = $browser.GetMethod('ReadChromiumProfile', $flags).Invoke($null, @($PSScriptRoot, [string[]]@('fixture')))
  if (($allowed -eq 'true' -and $state -ne 'UserScriptsAllowed') -or ($allowed -eq 'false' -and $state -ne 'UserScriptsDisabled')) { throw "wrong permission $state" }
}
`);
    const run = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', probe], { windowsHide: true, encoding: 'utf8' });
    assert.ifError(run.error);
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(await readFile(join(directory, 'data/SGSOLToolbox/Maintenance/SGSOLToolboxMaintenance.exe')), await readFile(executable));
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('microclient diagnosis verifies clean files, identifies legacy names and content and reports uncertainty', {
  skip: process.platform !== 'win32', timeout: 90000,
}, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'sgs-script-diagnosis-'));
  try {
    const resources = join(directory, 'SGSOL/resources'), original = 'official-archive-fixture';
    const trustedHtml = '<!-- official file mentions xc-ext -->';
    await mkdir(resources, { recursive: true });
    await writeFile(join(directory, 'SGSOL/SGSOL.exe'), 'fixture');
    await writeFile(join(resources, 'app.asar'), original);
    await writeFile(join(resources, 'known.html'), trustedHtml);
    const manifest = { format: 'sgs-toolbox-official-windows-v3', sharedFiles: [], variants: [{
      version: '1.0.0', sha256: sha(original), files: [], resources: [{ path: 'known.html', sha256: sha(trustedHtml) }],
    }] };
    const script = (await readFile(join(root, 'microclient/installer.ps1'), 'utf8')).replace(/^\ufeff/, '');
    await writeFile(join(directory, 'install.exe'), await buildMicroclientInstaller(root, { archive: zipFiles([
      { path: 'installer.ps1', data: Buffer.from('\ufeff' + script) },
      { path: 'official-windows.json', data: Buffer.from(JSON.stringify(manifest)) },
      { path: 'approved-payloads.json', data: Buffer.from('[]') },
    ]) }));
    const probe = join(directory, 'diagnose.ps1');
    await writeFile(probe, '\ufeff' + `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$executable = Join-Path $PSScriptRoot 'install.exe'
$assembly = [Reflection.Assembly]::Load([IO.File]::ReadAllBytes($executable))
$diagnose = $assembly.GetType('MaintenanceCheck').GetMethod('Diagnose', [Reflection.BindingFlags]'Static,NonPublic')
$resources = Join-Path $PSScriptRoot 'SGSOL/resources'
function Check([string]$target, [string]$expected) {
    $report = $diagnose.Invoke($null, @($target))
    $lines = @($report.Split([char]10) | Where-Object { $_.StartsWith('微端脚本结论：') })
    if ($lines.Count -ne 1 -or !$lines[0].StartsWith('微端脚本结论：' + $expected)) { throw $report }
}
Check $resources '未发现未知脚本（已通过完整性校验）'
$extra = Join-Path $resources 'extra'
$null = [IO.Directory]::CreateDirectory($extra)
Check $resources '检测到未知脚本，需核对'
$loose = Join-Path $extra 'index.htm'
[IO.File]::WriteAllText($loose, '// @connect gx.95chong.cn' + [Environment]::NewLine + '<a href="https://gx.95chong.cn/">gx.95chong.cn</a>')
Check $resources '检测到未知脚本，需核对'
[IO.File]::AppendAllText($loose, [Environment]::NewLine + 'https://xc.95chong.cn/downloads')
Check $resources '检测到明确的小抄脚本（extra/index.htm 含 xc.95chong.cn）'
[IO.File]::WriteAllText($loose, ('x' * 8190) + 'xiaochao.org')
Check $resources '检测到明确的小抄脚本'
[IO.File]::Delete($loose)
[IO.Directory]::Delete($extra)
$appScripts = [IO.Directory]::CreateDirectory((Join-Path $resources 'app/scripts'))
[IO.File]::WriteAllText((Join-Path $appScripts.FullName 'loader.js'), '// ordinary unknown script')
Check $resources '检测到未知脚本，需核对'
[IO.File]::WriteAllText((Join-Path $appScripts.FullName 'loader.js'), '// s.xiaochao')
Check $resources '检测到明确的小抄脚本'
[IO.File]::Delete((Join-Path $appScripts.FullName 'loader.js'))
[IO.Directory]::Delete($appScripts.FullName)
[IO.Directory]::Delete((Join-Path $resources 'app'))
$legacy = [IO.Directory]::CreateDirectory((Join-Path $resources 'xc-ext'))
Check $resources '检测到明确的小抄脚本'
[IO.Directory]::Delete($legacy.FullName)
$known = Join-Path $resources 'known.html'
$verified = [IO.File]::ReadAllBytes($known)
[IO.File]::WriteAllText($known, '// s.xiaochao')
Check $resources '检测到明确的小抄脚本'
[IO.File]::WriteAllBytes($known, $verified)
$stage = [IO.Directory]::CreateDirectory((Join-Path $resources '.sgs-toolbox-stage'))
Check $resources '结论不确定'
[IO.Directory]::Delete($stage.FullName)
[IO.File]::WriteAllText((Join-Path $resources 'app.asar'), 'unsupported version')
Check $resources '结论不确定'
Check (Join-Path $PSScriptRoot 'unidentified') '结论不确定'
`);
    const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', probe],
      { windowsHide: true, encoding: 'utf8', timeout: 75000 });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stdout + result.stderr);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('WPF installer selects the packaged landing page, source, confirmation and diagnostic colours', {
  skip: process.platform !== 'win32', timeout: 60000,
}, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'sgs-wpf-diagnostics-'));
  const script = Buffer.from('// ==UserScript==\n// @name 三国杀OL工具箱\n// @namespace sgs-ol-toolbox\n// ==/UserScript==\nvoid 0;');
  try {
    const empty = [{ path: 'approved-payloads.json', data: Buffer.from('[]') }];
    const payload = { path: 'payload.json', data: Buffer.from('{"edition":"lite","version":"1.2.3"}') };
    for (const [name, files] of [['detector', empty], ['lite', [...empty, payload, { path: 'browser/lite.user.js', data: script }]]]) {
      await writeFile(join(directory, name + '.exe'), await buildMicroclientInstaller(root, { archive: zipFiles(files) }));
    }
    const probe = join(directory, 'inspect-ui.ps1');
    await writeFile(probe, '\ufeff' + `
param([string]$Mode)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationFramework,PresentationCore,WindowsBase
$a = [Reflection.Assembly]::Load([IO.File]::ReadAllBytes("$PSScriptRoot/$Mode.exe"))
$flags = [Reflection.BindingFlags]'Instance,NonPublic'
$stat = [Reflection.BindingFlags]'Static,NonPublic'
$installer = $a.GetType('Installer')
$package = $a.GetType('InstallerPackage')
$layout = $a.GetManifestResourceStream('InstallerWindow.xaml')
try { $w = [Windows.Markup.XamlReader]::Load($layout) } finally { $layout.Dispose() }
$v = $installer.GetConstructors($flags)[0].Invoke(@($w, ''))
function C($name) { $w.FindName($name) }
function Check($value, $why) { if (!$value) { throw $why } }
function Render($name) {
    if (!$env:SGS_TEST_RENDER_DIR) { return }
    $null = [IO.Directory]::CreateDirectory($env:SGS_TEST_RENDER_DIR)
    $view = $w.Content
    $view.Measure([Windows.Size]::new(850,730))
    $view.Arrange([Windows.Rect]::new(0,0,850,730))
    $view.UpdateLayout()
    $bitmap = [Windows.Media.Imaging.RenderTargetBitmap]::new(850,730,96,96,[Windows.Media.PixelFormats]::Pbgra32)
    $bitmap.Render($view)
    $png = [Windows.Media.Imaging.PngBitmapEncoder]::new()
    $png.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($bitmap))
    $file = [IO.File]::Create((Join-Path $env:SGS_TEST_RENDER_DIR ($Mode + '-' + $name + '.png')))
    try { $png.Save($file) } finally { $file.Dispose() }
}
$detector = $Mode -eq 'detector'
Check ($package.GetProperty('IsMaintenance',$stat).GetValue($null) -eq $detector) 'IsMaintenance'
Check ((C NavDiagnose).IsChecked -eq $detector -and (C NavClient).IsChecked -ne $detector) 'selected navigation'
Check (((C PageClient).Visibility -eq 'Visible') -ne $detector) 'landing page'
Check (((C Install).Visibility -eq 'Collapsed') -eq $detector) 'microclient install action'
Check (((C DetectorHint).Visibility -eq 'Visible') -eq $detector) 'maintenance guidance'
if ($detector) { Check ((C EditionBadgeText).Text -eq '检测与维护') 'maintenance badge' }
Render 'landing'
Check (!(C RiskAnswer)) 'risk confirmation still has an input'
Check (!( $package.GetMethod('HasBrowserScript',$stat).Invoke($null,@('full')) )) 'unexpected embedded full'
Check (( $package.GetMethod('HasBrowserScript',$stat).Invoke($null,@('Lite')) ) -ne $detector) 'wrong embedded edition'
(C NavBrowser).IsChecked = $true
if (!$detector) {
    $bytes = $package.GetMethod('ReadBrowserScript',$stat).Invoke($null,@('lite'))
    Check ([Text.Encoding]::UTF8.GetString($bytes).EndsWith('void 0;')) 'embedded bytes changed'
    Check ((C EditionLite).IsChecked -and (C SourceBundled).IsChecked) 'Lite offline default'
    (C SourceOnline).IsChecked = $true
    Check ((C SourceOnline).IsChecked -and (C EditionLite).IsChecked) 'independent radio groups'
    Render 'sources'
    (C EditionFull).IsChecked = $true
}
Check ((C BrowserSourceOptions).Visibility -eq 'Collapsed' -and (C SourceOnline).IsChecked) 'online only for missing edition'
foreach ($action in 'Install','Uninstall') {
    $pending = $installer.GetMethod('AskForConfirmation',$flags).Invoke($v,@($action,'继续操作可能导致已安装的辅助脚本丢失。'))
    $proceed = C RiskProceed
    Check ($proceed.IsEnabled -and (C RiskCancel).IsDefault) 'danger action must be available, cancel default'
    $expected = if ($action -eq 'Install') {'我已了解风险，仍要安装'} else {'我已了解风险，仍要恢复'}
    Check ($proceed.Content -eq $expected -and (C RiskPanel).Visibility -eq 'Visible') 'risk label'
    if ($action -eq 'Install') {
        Render 'risk'
        $hwnd = [Windows.Interop.HwndSource]::new([Windows.Interop.HwndSourceParameters]::new('risk-test'))
        try {
            $key = [Windows.Input.KeyEventArgs]::new([Windows.Input.Keyboard]::PrimaryDevice,$hwnd,0,[Windows.Input.Key]::Escape)
            $key.RoutedEvent = [Windows.Input.Keyboard]::PreviewKeyDownEvent
            $w.RaiseEvent($key)
            Check $key.Handled 'Esc was not handled'
        } finally { $hwnd.Dispose() }
    } else {
        $proceed.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.Primitives.ButtonBase]::ClickEvent))
    }
    # WPF posts the continuation back to this STA dispatcher.
    $null = $w.Dispatcher.Invoke([action]{}, [Windows.Threading.DispatcherPriority]::ApplicationIdle)
    Check ($pending.IsCompleted -and $pending.Result -eq ($action -eq 'Uninstall')) 'confirmation result'
}
$client = $installer.GetMethod('BuildClientDiagnosticCard',$flags)
foreach ($row in @(
    @('检测到明确的小抄脚本（xc-ext）','error'), @('检测到未知脚本，需核对（other.js）','warn'),
    @('结论不确定（校验超时）','warn'), @('未发现未知脚本（已通过完整性校验）','ok')
)) {
    $arguments = [object[]]@(('微端脚本结论：' + $row[0]), $null)
    $null = $client.Invoke($v,$arguments)
    Check ($arguments[1] -eq $row[1]) ('microclient colour ' + $row[0])
}
$arguments = [object[]]@('无法完成检查',$null)
$null = $client.Invoke($v,$arguments)
Check ($arguments[1] -eq 'warn') 'missing conclusion should be yellow'
$browser = $installer.GetMethod('BuildBrowserDiagnosticCards',$flags)
$backup = $installer.GetMethod('BuildBackupCard',$flags)
foreach ($row in @(
    @('疑似小抄 · 小抄  1.0  已启用','error'), @('同站脚本待核对 · B  1.0  已启用','error'),
    @('疑似小抄 · 名称已启用  1.0  已停用','warn'), @('同站脚本待核对 · B  1.0  已停用','warn'),
    @('疑似小抄 · 小抄  1.0  启用状态未知','warn'), @('未知脚本：部分脚本缺少适用网站信息。','warn'),
    @('部分记录格式未知，清单可能不完整。','warn'), @('未读到可识别的脚本清单。','warn'),
    @('工具箱 · 三国杀OL工具箱  1.0  已停用','warn'), @('工具箱 · 三国杀OL工具箱  1.0  已启用','ok')
)) {
    $report = "Google Chrome" + [char]10 + '  Default · 篡改猴的「允许用户脚本」已开启' + [char]10 + '    ' + $row[0]
    $arguments = [object[]]@($report,$null,0,0,0)
    $null = $browser.Invoke($v,$arguments)
    Check ($arguments[1] -eq $row[1]) ('browser colour ' + $row[0])
    Check (($arguments[2] + $arguments[3] + $arguments[4]) -eq 1) 'profile count'
    $arguments = [object[]]@($row[0],$null)
    $null = $backup.Invoke($v,$arguments)
    Check ($arguments[1] -eq $row[1]) ('backup colour ' + $row[0])
}
$w.Close()
`);
    for (const mode of ['detector', 'lite']) {
      const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Sta', '-ExecutionPolicy', 'Bypass', '-File', probe, mode],
        { windowsHide: true, encoding: 'utf8', timeout: 20000 });
      assert.ifError(result.error);
      assert.equal(result.status, 0, result.stdout + result.stderr);
    }
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('installer downloads race validated scripts, recover from broken ranges and host exact bytes on loopback', {
  skip: process.platform !== 'win32', timeout: 45000
}, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'sgs-download-check-'));
  const header = '// ==UserScript==\n// @name 三国杀OL工具箱\n// @namespace sgs-ol-toolbox\n// ==/UserScript==\n';
  const script = Buffer.concat([Buffer.from(header), Buffer.alloc(700017, 32)]);
  const seen = [], spans = [], fragments = [];
  let slowClosed = false, fallbackReads = 0, brokenRanges = 0;
  const server = createServer((req, res) => {
    if (req.url === '/cancelled') {
      const started = Date.now();
      function check() {
        if (slowClosed || Date.now() - started > 2000) return res.end(slowClosed ? 'yes' : 'no');
        setTimeout(check, 15);
      }
      return check();
    }
    seen.push({ path: req.url, headers: req.headers });
    if (req.url === '/slow') { res.on('close', () => { slowClosed = true; }); return; }
    if (req.url === '/invalid') return res.end('<html>' + header);
    if (req.url === '/tampered') return res.end(header + '// wrong bytes');
    const headers = { 'Accept-Ranges': 'bytes', ETag: '"fixture"' };
    if (!req.headers.range) {
      if (req.url === '/fallback') fallbackReads++;
      res.writeHead(200, { ...headers, 'Content-Length': script.length }); return res.end(script);
    }
    if (req.url === '/fallback') { brokenRanges++; res.writeHead(200); return res.end('range ignored'); }
    const match = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range);
    if (!match) { res.writeHead(416); return res.end(); }
    const start = Number(match[1]), end = Number(match[2]);
    spans.push([start, end]);
    fragments.push(() => {
      res.writeHead(206, { ...headers, 'Content-Range': 'bytes ' + start + '-' + end + '/' + script.length });
      res.end(script.subarray(start, end + 1));
    });
    // A serial downloader cannot finish the first fragment. Complete them out of order.
    if (fragments.length === 4) for (const send of fragments.reverse()) send();
  });
  try {
    const executable = join(directory, 'install.exe');
    await writeFile(executable, await buildMicroclientInstaller(root));
    const probe = join(directory, 'download.ps1');
    await writeFile(probe, '\ufeff' + String.raw`
param([string]$base,[string]$digest)
$ErrorActionPreference = 'Stop'
$assembly = [Reflection.Assembly]::LoadFrom((Join-Path $PSScriptRoot 'install.exe'))
$download = $assembly.GetType('MaintenanceDownload', $true)
$flags = [Reflection.BindingFlags]'Static,NonPublic'
$from = $download.GetMethod('DownloadFrom',$flags)
$client = New-Object Net.WebClient
$client.Proxy = $null
try {
  $routes = [string[]]@("$base/invalid", "$base/tampered", "$base/slow", "$base/range")
  $bytes = $from.Invoke($null, @($routes,$digest))
  if ($client.DownloadString("$base/cancelled") -ne 'yes') { throw 'losing HTTP request remained open after the race' }
  $fallback = $from.Invoke($null, @([string[]]@("$base/fallback"),$digest))
  foreach ($invalid in 'invalid','tampered') {
    $failed = $false
    try { $from.Invoke($null,@([string[]]@("$base/$invalid"),$digest)) } catch { $failed = $true }
    if (!$failed) { throw "accepted invalid route $invalid" }
  }
  $metadata = [Text.Encoding]::UTF8.GetString($bytes)
  foreach ($wrong in @('<html>' + $metadata), @($metadata.Replace('sgs-ol-toolbox','other-project')),
      @($metadata.Replace('三国杀OL工具箱','仿冒脚本')), @($metadata.Replace('// ==/UserScript==',''))) {
    $failed = $false
    try { $download.GetMethod('ValidateScript',$flags).Invoke($null, (,([Text.Encoding]::UTF8.GetBytes([string]$wrong)))) }
    catch { $failed = $true }
    if (!$failed) { throw 'accepted an unrelated or malformed userscript' }
  }
  $select = $assembly.GetType('MaintenanceBrowser',$true).GetMethod('ChooseScript',$flags)
  $valid = [Func[byte[]]]{ return ,$bytes }
  $invalidBytes = [Func[byte[]]]{ return ,([Text.Encoding]::UTF8.GetBytes('<html>')) }
  foreach ($preferOnline in @($true,$false)) {
    if ($preferOnline) { $arguments = [object[]]@($true,$valid,$invalidBytes,'') }
    else { $arguments = [object[]]@($false,$invalidBytes,$valid,'') }
    $chosen = $select.Invoke($null,$arguments)
    if ($chosen.Length -ne $bytes.Length -or $arguments[3] -notmatch '改') { throw 'script source fallback failed' }
  }
  $hostMethod = $download.GetMethod('HostScript',$flags)
  $full = $hostMethod.Invoke($null,@('full',$bytes))
  $lite = $hostMethod.Invoke($null,@('lite',$fallback))
  $hasher = [Security.Cryptography.SHA256]::Create()
  try {
    foreach ($url in @($full,$lite)) {
      if ($url -notmatch '^http://127\.0\.0\.1:\d+/[0-9a-f]{32}/sgs-toolbox-(full|lite)\.user\.js$') { throw "unexpected URL $url" }
      $served = $client.DownloadData($url)
      if ($client.ResponseHeaders['Content-Type'] -ne 'application/javascript; charset=utf-8' -or
          [BitConverter]::ToString($hasher.ComputeHash($served)).Replace('-','').ToLowerInvariant() -ne $digest) { throw 'GET mismatch' }
      $head = [Net.HttpWebRequest]::Create($url)
      $head.Proxy = $null; $head.Method = 'HEAD'
      $response = $head.GetResponse()
      try { if ($response.ContentLength -ne $bytes.Length -or $response.GetResponseStream().ReadByte() -ne -1) { throw 'HEAD mismatch' } }
      finally { $response.Close() }
    }
    $missing = $false
    try { $client.DownloadData(($full -replace '/[0-9a-f]{32}/','/incorrect-token/')) }
    catch [Net.WebException] { $missing = $_.Exception.Response.StatusCode -eq 404 }
    if (!$missing) { throw 'token check failed' }
  } finally { $hasher.Dispose() }
} finally { $download.GetMethod('CloseHostedScripts',$flags).Invoke($null,@()); $client.Dispose() }
$stopped = $false
$check = [Net.HttpWebRequest]::Create($full); $check.Proxy = $null; $check.Timeout = 1500
try { $check.GetResponse().Close() } catch [Net.WebException] { $stopped = $true }
if (!$stopped) { throw 'listener still open' }
'VERIFIED'
`);
    await new Promise((yes, no) => { server.once('error', no); server.listen(0, '127.0.0.1', yes); });
    const result = await promisify(execFile)('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-File', probe, 'http://127.0.0.1:' + server.address().port, sha(script)], { windowsHide: true, timeout: 26000 });
    assert.match(result.stdout, /VERIFIED/);
    assert.equal(fallbackReads, 2); assert(brokenRanges > 0);
    assert(seen.some(entry => entry.path === '/slow') && slowClosed);
    assert.equal(spans.length, 4); spans.sort((a, b) => a[0] - b[0]);
    assert.equal(spans[0][0], 0); assert.equal(spans.at(-1)[1], script.length - 1);
    for (let i = 1; i < spans.length; i++) assert.equal(spans[i][0], spans[i - 1][1] + 1);
    for (const { headers } of seen) {
      assert.equal(headers['user-agent'], 'SGS-Toolbox-Installer');
      assert.equal(headers.origin, undefined); assert(!Object.keys(headers).some(key => key.startsWith('sec-fetch-')));
      if (headers.range) assert.equal(headers['if-range'], '"fixture"');
    }
  } finally {
    if (server.listening) {
      const closed = new Promise(resolve => server.close(resolve));
      server.closeAllConnections(); await closed;
    }
    await rm(directory, { recursive: true, force: true });
  }
});

test('three packaged installers contain the matching browser userscripts and the detector contains no payload', {
  skip: process.platform !== 'win32', timeout: 240000,
}, async () => {
  const out = await mkdtemp(join(tmpdir(), 'sgs-packaged-userscripts-'));
  try {
    const { userscriptHeader, toolboxSvg } = await import('../tools/distribution-build.mjs');
    const { validateRepositoryPlugins } = await import('../tools/plugin-validation.mjs');
    const { CORE_VERSION } = await import('../src/core/version.js');
    await buildMicroclient({ root, out });
    const { packages } = await validateRepositoryPlugins({ root });
    const { materialCatalog } = await import('../tools/microclient-max-assets.mjs');
    const materials = await materialCatalog(root);
    const hashes = {};
    for (const edition of ['full', 'lite']) {
      const { code } = await bundleCore({ root, edition, packages, materials });
      const source = inspectBrowserCode(code);
      for (const group of Object.values(materials)) assert.ok(group.length && group.every(item => source.includes(item.sha256)));
      const header = userscriptHeader({ edition, version: CORE_VERSION, toolboxSvg });
      assert.match(header, /^\/\/ ==UserScript==\r?\n/);
      assert.match(header, /^\/\/ @name\s+三国杀OL工具箱\r?$/m);
      assert.match(header, /^\/\/ @namespace\s+sgs-ol-toolbox\r?$/m);
      assert.equal(/^\/\/ @version\s+(\S+)/m.exec(header)[1], CORE_VERSION);
      hashes[edition] = sha(header + code);
    }
    await writeFile(join(out, 'expected-hashes.json'), JSON.stringify(hashes));
    const dists = JSON.parse(await readFile(join(out, 'distributions.json'), 'utf8'));
    assert.deepEqual(Object.keys(dists).sort(), ['full', 'lite', 'max']);
    for (const [edition, info] of Object.entries(dists)) {
      assert.equal(info.version, CORE_VERSION);
      assert(Array.isArray(info.inputs) && info.inputs.length > 0);
      assert.equal(info.plugins === 0, edition === 'lite');
      assert.equal(info.scriptBytes, (await readFile(join(out, edition, 'payload/toolbox.js'))).length);
      if (edition === 'max') {
        assert(info.assetCount > 0 && info.assetBytes > 0);
        const assets = contentCache.createContentCache({ directory: () => out, bundledDirectory: join(out, 'max/payload'),
          startDownload() { assert.fail('Max must not download skin assets'); } });
        const { build } = await import('esbuild');
        const bundle = await build({ entryPoints: ['src/core/verified-resource.js'], bundle: true,
          format: 'esm', write: false, define: { __SGS_TOOLBOX_MICROCLIENT__: 'true' } });
        const { verifiedBytes } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
        const win = { ArrayBuffer, crypto, fetch() { assert.fail('Unexpected fetch'); },
          __SGS_TOOLBOX_CONTENT_CACHE__: async (key, limit) => {
            const bytes = await assets.read(key, limit);
            return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length);
          } };
        const { signal } = new AbortController();
        for (const [file, { bytes, sha256 }] of OL_FILES) {
          const data = await verifiedBytes(win, { url: OL_ROOT + file, sha256 }, signal, bytes, 1000);
          assert.equal(data.length, bytes, file);
          assert.equal(sha(data), sha256, file);
        }
      }
      const bytes = await readFile(join(out, edition, 'install.exe'));
      assert.equal(info.exeBytes, bytes.length);
      assert.equal(info.exeSha256, sha(bytes));
      assert.equal(bytes.toString('ascii', 0, 2), 'MZ');
      assert(!('zipBytes' in info || 'zipSha256' in info));
      assert.deepEqual((await readdir(join(out, edition))).filter(name => /\.zip$/i.test(name)), []);
    }
    const probe = join(out, 'inspect-packages.ps1');
    await writeFile(probe, '\ufeff' + `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$flags = [Reflection.BindingFlags]'Static,NonPublic'
$distribution = Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'distributions.json') | ConvertFrom-Json
$expected = Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'expected-hashes.json') | ConvertFrom-Json
function Hash-Stream($stream) {
    $digest=[Security.Cryptography.SHA256]::Create()
    try { return [BitConverter]::ToString($digest.ComputeHash($stream)).Replace('-', '').ToLowerInvariant() }
    finally { $digest.Dispose(); $stream.Dispose() }
}
foreach ($edition in 'lite','full','max','detector') {
    $dir = Join-Path $PSScriptRoot $edition
    $detector = $edition -eq 'detector'
    $exeBytes = [IO.File]::ReadAllBytes((Join-Path $dir 'install.exe'))
    if (!$detector -and (Hash-Stream ([IO.MemoryStream]::new($exeBytes))) -cne $distribution.$edition.exeSha256) {
        throw "$edition unexpected EXE digest"
    }
    $assembly = [Reflection.Assembly]::Load($exeBytes)
    $pkg = $assembly.GetType('InstallerPackage')
    if ($pkg.GetProperty('IsMaintenance', $flags).GetValue($null) -ne $detector) { throw "$edition packaged mode" }
    $zip = [IO.Compression.ZipArchive]::new($assembly.GetManifestResourceStream('InstallerPackage.zip'))
    try {
        foreach ($browser in 'lite','full') {
            $present = !$detector -and ($browser -eq 'lite' -or $edition -ne 'lite')
            if ($pkg.GetMethod('HasBrowserScript', $flags).Invoke($null, @($browser)) -ne $present) { throw "$edition browser lookup $browser" }
            if (($null -ne $zip.GetEntry('browser/' + $browser + '.user.js')) -ne $present) { throw "$edition browser entry $browser" }
            if ($present) {
                [byte[]]$bytes = $pkg.GetMethod('ReadBrowserScript', $flags).Invoke($null, @($browser))
                if ((Hash-Stream ([IO.MemoryStream]::new($bytes))) -cne $expected.$browser) { throw "$edition differs from canonical $browser script" }
            }
        }
        $files = @($zip.Entries | Where-Object { $_.FullName.StartsWith('payload/') })
        if ($detector) {
            if ($files.Count -ne 0 -or $null -ne $zip.GetEntry('payload.json')) { throw 'detector contains a payload' }
            continue
        }
        $reader = [IO.StreamReader]::new($zip.GetEntry('payload.json').Open())
        try { $manifest = $reader.ReadToEnd() | ConvertFrom-Json } finally { $reader.Dispose() }
        $required = @('host.cjs','preload.cjs','toolbox.js')
        if ($edition -eq 'max') { $required += @('content-pack.bin','content-pack.json') }
        if ($manifest.edition -cne $edition -or $manifest.version -cne $distribution.$edition.version -or
            $files.Count -ne $required.Count -or @(Compare-Object $required $manifest.files.path).Count) { throw "$edition wrong payload manifest" }
        foreach ($row in $manifest.files) {
            $entry = $zip.GetEntry('payload/' + $row.path)
            if ($null -eq $entry -or (Hash-Stream $entry.Open()) -cne $row.sha256) { throw "$edition wrong embedded payload digest for $($row.path)" }
        }
    } finally { $zip.Dispose() }
}
`);
    const run = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', probe],
      { encoding: 'utf8', windowsHide: true, timeout: 60000 });
    assert.ifError(run.error);
    assert.equal(run.status, 0, run.stdout + run.stderr);
  } finally { await rm(out, { recursive: true, force: true }); }
});
