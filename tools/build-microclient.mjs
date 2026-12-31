import githubRoutes from '../src/shared/github-routes.cjs';
import { BETA_UPDATE_URL, PUBLIC_UPDATE_URL } from '../src/core/distribution.js';
import { mkdir, readFile, writeFile, readdir, unlink, mkdtemp, rm, rmdir } from 'node:fs/promises';
import { posix, resolve, relative, join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { tmpdir } from 'node:os';
import { gzipSync } from 'node:zlib';
import { isDeepStrictEqual, promisify } from 'node:util';
import { build } from 'esbuild';
import { bundleCore, configuredUpdateMirror, toolboxSvg, userscriptHeader } from './distribution-build.mjs';
import { validateRepositoryPlugins } from './plugin-validation.mjs';
import { fullBundledPackages } from './plugin-packages.mjs';
import { buildPackagePins, releaseUpdateKeys } from './plugin-trust.mjs';
import { builtInAudioAssets } from './public-audio-assets.mjs';
import { buildMaxAssets, cardAssetPath, materialCatalog, olSkinAssets, goldenAssets, publicCardAssets, readPublicCardFile } from './microclient-max-assets.mjs';
import { CORE_VERSION } from '../src/core/version.js';
import { zipFiles } from './microclient-zip.mjs';
import runtimeCache from '../microclient/runtime-cache.cjs';

export const MICROCLIENT_EDITIONS = ['full', 'lite', 'max'];
const RETIRED_MAX_ATTRIBUTION = {
  path: 'card-art/dafeiyu/0.4.2/ATTRIBUTION.txt',
  sha256: '78cee25924fbb4ae08e091b8b2ffe64f44f0a4bbc0e09f0f523ae45689c56fa6',
};

export function packOfficialWindows(source) {
  const filesByVariant = source.variants.map(({ files }) => new Map(files.map(file => [file.path, file])));
  const sharedFiles = source.variants[0].files.filter(file =>
    filesByVariant.every(files => isDeepStrictEqual(files.get(file.path), file)));
  const sharedPaths = new Set(sharedFiles.map(file => file.path));
  return {
    ...source,
    format: 'sgs-toolbox-official-windows-v3',
    sharedFiles,
    variants: source.variants.map(variant => ({ ...variant, files: variant.files.filter(file => !sharedPaths.has(file.path)) })),
  };
}

async function runtimeVersion(root) {
  const value = JSON.parse(await readFile(resolve(root, 'microclient/runtime-version.json'), 'utf8'));
  if (!runtimeCache.validVersion(value.version) || value.bootstrapApi !== runtimeCache.BOOTSTRAP_API) {
    throw new Error('Invalid microclient runtime version');
  }
  return value;
}

export async function microclientSyncFiles(root) {
  const { metafile } = await build({
    absWorkingDir: root, entryPoints: ['tools/sync-admin/microclient-worker.mjs'],
    bundle: true, platform: 'node', format: 'esm', target: 'node22.13', write: false, metafile: true
  });
  const sources = Object.keys(metafile.inputs);
  const allowed = /^(?:src\/shared\/github-(?:routes\.cjs|policy\.json)|src\/[a-z0-9._/-]+\.js|tools\/(?:appearance-sync\.mjs|ledger-sync-store\.mjs|general-catalogue\.mjs|sync-admin\/[a-z0-9-]+\.mjs)|node_modules\/(?:@hpke\/(?:core|common)\/esm\/[a-z0-9._/-]+\.js|qrcode-generator\/dist\/qrcode\.mjs))$/i;
  const unexpected = sources.find(file => !allowed.test(file));
  if (unexpected) throw new Error('Unexpected bundled sync server source: ' + unexpected);

  // Preserve the worker's module layout for relative imports and private ledger previews.
  const assets = ['LICENSE', 'tools/ledger-preview/index.html', 'tools/ledger-preview/preview.js',
    'src/shared/records/desk.js', 'src/shared/records/excel.js', 'src/shared/records/workbook.js',
    'tools/sync-admin/qrcode-license.txt', 'node_modules/qrcode-generator/package.json'];
  for (const name of ['core', 'common']) {
    assets.push('node_modules/@hpke/' + name + '/package.json', 'node_modules/@hpke/' + name + '/LICENSE');
  }
  return [...new Set([...sources, ...assets])].sort();
}

export async function buildMicroclientSyncPayload(root) {
  const { version } = JSON.parse(await readFile(resolve(root, 'tools/sync-admin/distribution/version.json'), 'utf8'));
  if (!runtimeCache.validVersion(version)) throw new Error('Invalid bundled sync server version');
  const paths = await microclientSyncFiles(root);
  const files = Object.fromEntries(await Promise.all(paths.map(async file => [file, await readFile(resolve(root, file), 'utf8')])));
  files['package.json'] = JSON.stringify({ type: 'module' });
  files['server-version.json'] = JSON.stringify({ version });
  return { version, files: gzipSync(JSON.stringify(files), { level: 9 }).toString('base64') };
}

// Public source exports carry the same self-contained helper as the installer.
// In the maintainer workspace always compile the companion's public entry.
export async function buildTaoyuanHelper(root) {
  const file = resolve(root, 'microclient/taoyuan-helper.json');
  const saved = await readFile(file, 'utf8').catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  let result;
  if (saved) result = JSON.parse(saved);
  else {
    const dir = resolve(root, '../桃园自动化');
    const { version } = JSON.parse(await readFile(resolve(dir, 'package.json'), 'utf8'));
    const bundle = await build({
      absWorkingDir: dir, entryPoints: ['src/main.js'], bundle: true, format: 'iife', write: false,
      target: 'chrome85', charset: 'utf8', legalComments: 'none', minify: true,
      define: { __TAOYUAN_PUBLIC__: 'true', __TAOYUAN_MICROCLIENT__: 'true' },
      loader: { '.css': 'text', '.png': 'dataurl' },
    });
    result = { version, helper: bundle.outputFiles[0].text };
  }
  if (!runtimeCache.validVersion(result.version) || typeof result.helper !== 'string' ||
      !result.helper.includes('sgs-taoyuan-response') || !result.helper.includes('授权当前账号并开启') ||
      /127\.0\.0\.1:17321|localhost:17321/.test(result.helper)) throw Error('桃园助手版本或公共入口无效');
  return { version: result.version, helper: result.helper };
}

export async function buildMicroclientRuntimeHost(root, beta = false) {
  const mirror = beta ? '' : configuredUpdateMirror();
  const channel = { __SGS_TOOLBOX_BETA__: String(beta) };
  const pins = await buildPackagePins({ edition: 'lite', beta });
  const localSyncModule = buildMicroclientSyncPayload(root).then(payload => build({
    absWorkingDir: root, entryPoints: ['microclient/local-sync.cjs'], bundle: true,
    platform: 'node', format: 'iife', target: 'node12', globalName: 'MicroclientLocalSync', write: false,
    define: { MICROCLIENT_BUNDLED_SYNC: JSON.stringify(payload) }
  }));
  const [security, accounts, plugins, topbar, updater, windowPrefs, localSync, contentCache, github, scriptObservation, audio, desktopTools, host, { version }, taoyuan, helper] = await Promise.all([
    build({ absWorkingDir: root, stdin: {
      contents: `export { toolboxDownloadRequest, mobileSkinPartialLength } from './src/core/mobile-skin-download.js';
        export { privateHttpRequest, PRIVATE_HTTP_LIMIT, PRIVATE_HTTP_TIMEOUT } from './src/shared/private-sync-http.js';`, resolveDir: root,
    }, bundle: true, format: 'iife', target: 'node12', globalName: 'MobileSkinSecurity', write: false }),
    build({ absWorkingDir: root, entryPoints: ['microclient/accounts-host.cjs'], bundle: true, define: channel,
      platform: 'node', external: ['electron'], format: 'iife', target: 'node12', globalName: 'MicroclientAccounts', write: false }),
    build({ absWorkingDir: root, entryPoints: ['microclient/plugin-store.cjs'], bundle: true,
      define: { ...channel, __SGS_TOOLBOX_DESKTOP_PINS__: JSON.stringify(pins),
        __SGS_TOOLBOX_NATIVE_PUBLIC_KEY__: JSON.stringify(releaseUpdateKeys[beta ? 'beta' : 'stable']) },
      platform: 'node', format: 'iife', target: 'node12', globalName: 'MicroclientPluginStore', write: false }),
    build({ absWorkingDir: root, entryPoints: ['microclient/topbar-shell.cjs'], bundle: true,
      format: 'iife', target: 'chrome85', globalName: 'MicroclientTopbar', write: false }),
    build({ absWorkingDir: root, entryPoints: ['microclient/runtime-update.cjs'], bundle: true,
      platform: 'node', format: 'iife', target: 'node12', globalName: 'MicroclientRuntimeUpdate', write: false }),
    build({ absWorkingDir: root, entryPoints: ['microclient/window-preferences.cjs'], bundle: true,
      platform: 'node', format: 'iife', target: 'node12', globalName: 'MicroclientWindowPreferences', write: false }),
    localSyncModule,
    build({ absWorkingDir: root, entryPoints: ['microclient/content-cache.cjs'], bundle: true,
      platform: 'node', format: 'iife', target: 'node12', globalName: 'MicroclientContentCache', write: false }),
    build({ absWorkingDir: root, entryPoints: ['microclient/github-download.cjs'], bundle: true,
      platform: 'node', format: 'iife', target: 'node12', globalName: 'MicroclientGithub', write: false }),
    build({ absWorkingDir: root, entryPoints: ['microclient/script-observation.cjs'], bundle: true,
      platform: 'node', format: 'iife', target: 'node12', globalName: 'MicroclientScriptObservation', write: false }),
    builtInAudioAssets(root),
    build({ absWorkingDir: root, entryPoints: ['microclient/tools-shell.js'], bundle: true,
      format: 'iife', target: 'chrome85', write: false,
      define: { ...channel, __SGS_TOOLBOX_UPDATE_MIRROR__: JSON.stringify(mirror || '') } }),
    readFile(resolve(root, 'microclient/host.cjs'), 'utf8'),
    runtimeVersion(root),
    build({ absWorkingDir: root, entryPoints: ['microclient/taoyuan-host.cjs'], bundle: true,
      platform: 'node', format: 'iife', target: 'node12', globalName: 'MicroclientTaoyuan', write: false }),
    buildTaoyuanHelper(root),
  ]);
  const source = mirror ? host.replace('const UPDATE_SOURCES = [', `const UPDATE_SOURCES = [\n  ${JSON.stringify(mirror + '/microclient/')},`) : host;
  const modules = [security, accounts, plugins, topbar, updater, windowPrefs, localSync, contentCache, github, scriptObservation, taoyuan].map(result => result.outputFiles[0].text).join('\n') +
    '\nconst MICROCLIENT_TAOYUAN = ' + JSON.stringify(helper) + ';\n';
  const toolsSource = `\nconst MICROCLIENT_TOOLS_SOURCE = ${JSON.stringify(desktopTools.outputFiles[0].text)};\nconst MICROCLIENT_BUILT_IN_AUDIO = ${JSON.stringify(audio)};\nconst MICROCLIENT_MATERIALS = ${JSON.stringify({ assets: publicCardAssets, olSkinAssets, goldenAssets: beta ? [] : goldenAssets, version: CORE_VERSION })};\n`;
  return Buffer.from(source.replace('__SGS_BETA_ORIGIN__', beta ? BETA_UPDATE_URL : '')
    .replace('__SGS_GITHUB_ROOT__', beta ? BETA_UPDATE_URL + '/' : githubRoutes.policy.root)
    .replace('__SGS_PUBLIC_UPDATE_ORIGIN__', beta || mirror ? '' : PUBLIC_UPDATE_URL)
    .replace("'use strict';", () => "'use strict';\n// Microclient runtime " + version + '\n' + modules + toolsSource));
}

export async function buildMicroclientRuntimePreload(root) {
  const roomPlay = build({ absWorkingDir: root, entryPoints: ['microclient/room-play-renderer.js'], bundle: true,
    format: 'iife', target: 'chrome85', write: false }).then(renderer => build({
    absWorkingDir: root, entryPoints: ['microclient/room-play-preload.cjs'], bundle: true,
    platform: 'node', external: ['electron'], format: 'iife', target: 'chrome85', globalName: 'MicroclientRoomPlayPreload', write: false,
    define: { ROOM_PLAY_RENDERER_SOURCE: JSON.stringify(renderer.outputFiles[0].text) },
  }));
  const [preload, accounts, roomBridge] = await Promise.all([
    build({ absWorkingDir: root, entryPoints: ['microclient/preload.cjs'], bundle: true,
      platform: 'node', external: ['electron'], format: 'iife', target: 'chrome85', write: false }),
    build({ absWorkingDir: root, entryPoints: ['microclient/accounts-guest.cjs'], bundle: true,
      platform: 'node', external: ['electron'], format: 'iife', target: 'chrome85', write: false }),
    roomPlay,
  ]);
  return Buffer.from([roomBridge, preload, accounts].map(result => result.outputFiles[0].text).join('\n'));
}

async function wrapHost(root, host, preload, version, beta = false) {
  const result = await build({
    absWorkingDir: root, entryPoints: ['microclient/bootstrap-host.cjs'], bundle: true, write: false,
    platform: 'node', external: ['electron'], format: 'cjs', target: 'node12',
    define: {
      __SGS_TOOLBOX_BETA__: String(beta),
      BUNDLED_RUNTIME_VERSION: JSON.stringify(version),
      bundledHostSource: JSON.stringify(host.toString('utf8')),
      bundledPreloadSource: JSON.stringify(preload.toString('utf8'))
    }
  });
  return Buffer.from(result.outputFiles[0].contents);
}

async function wrapPreload(root, preload) {
  const bootstrap = await readFile(resolve(root, 'microclient/bootstrap-preload.cjs'), 'utf8');
  return Buffer.from(';(function (bundledPreloadSource) {\n' + bootstrap +
    '\n})(' + JSON.stringify(preload.toString('utf8')) + ');\n');
}

export async function buildMicroclientHost(root) {
  const [host, preload, { version }] = await Promise.all([
    buildMicroclientRuntimeHost(root), buildMicroclientRuntimePreload(root), runtimeVersion(root)
  ]);
  return wrapHost(root, host, preload, version);
}

export async function buildMicroclientPreload(root) {
  return wrapPreload(root, await buildMicroclientRuntimePreload(root));
}

export async function buildMicroclientInstaller(root, { archive, maintenance, beta = false } = {}) {
  if (process.platform !== 'win32') throw new Error('Building the microclient installer requires Windows');
  const framework = join(process.env.SystemRoot || 'C:\\Windows', 'Microsoft.NET', 'Framework', 'v4.0.30319');
  const compiler = join(framework, 'csc.exe');
  const directory = await mkdtemp(join(tmpdir(), 'sgs-microclient-installer-'));
  const executable = join(directory, 'install.exe');
  const packageFile = join(directory, 'package.zip');
  const maintenanceFile = join(directory, 'maintenance.exe');
  try {
    const embedded = [];
    if (archive) {
      await writeFile(packageFile, archive);
      embedded.push(`/resource:${packageFile},InstallerPackage.zip`);
    }
    if (maintenance) {
      await writeFile(maintenanceFile, maintenance);
      embedded.push(`/resource:${maintenanceFile},InstallerMaintenance.exe`);
    }
    await promisify(execFile)(compiler, [
      '/nologo', '/target:winexe', '/platform:anycpu', '/langversion:5', '/warnaserror+', '/optimize+', '/codepage:65001', '/utf8output',
      ...['WindowsBase', 'PresentationCore', 'PresentationFramework'].map(name => `/reference:${join(framework, 'WPF', name + '.dll')}`),
      `/reference:${join(framework, 'System.Xaml.dll')}`,
      `/reference:${join(framework, 'System.IO.Compression.dll')}`,
      '/reference:System.Web.Extensions.dll',
      `/resource:${resolve(root, 'microclient/install.xaml')},InstallerWindow.xaml`,
      `/resource:${resolve(root, 'src/shared/github-policy.json')},GithubPolicy.json`,
      ...(beta ? ['/define:TOOLBOX_BETA'] : []),
      ...embedded, `/out:${executable}`, resolve(root, 'microclient/install.cs'), resolve(root, 'microclient/install-package.cs'),
      ...['browser', 'check', 'scripts', 'leveldb', 'download'].map(name => resolve(root, 'microclient/maintenance-' + name + '.cs')),
    ], { windowsHide: true });
    return await readFile(executable);
  } catch (error) {
    throw new Error(`Cannot build install.exe with the Windows .NET Framework compiler: ${error.stdout || error.message}`, { cause: error });
  } finally {
    await Promise.all([executable, packageFile, maintenanceFile].map(file => rm(file, { force: true })));
    await rmdir(directory);
  }
}

export async function buildMicroclient({ root = resolve(import.meta.dirname, '..'), out = resolve(root, 'release/microclient'), editions = MICROCLIENT_EDITIONS, betaCandidate, buildTime } = {}) {
  const beta = Boolean(betaCandidate);
  if (beta && !resolve(out).startsWith(resolve(root, 'release/beta-work') + sep))
    throw Error('公测微端仅允许写入本机 beta-work 目录');
  if (!editions.length || editions.some(edition => !MICROCLIENT_EDITIONS.includes(edition))) throw new Error('Microclient builds support full/lite/max only');
  const { packages } = betaCandidate || await validateRepositoryPlugins({ root });
  const [runtimeHost, runtimePreload, { version, bootstrapApi }, maxAssets] = await Promise.all([
    buildMicroclientRuntimeHost(root, beta), buildMicroclientRuntimePreload(root), runtimeVersion(root),
    editions.includes('max') ? buildMaxAssets(root) : null
  ]);
  const [host, preload] = await Promise.all([
    wrapHost(root, runtimeHost, runtimePreload, version, beta), wrapPreload(root, runtimePreload)
  ]);
  const readme = await readFile(resolve(root, 'public-docs/microclient/README.txt'), 'utf8').catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return readFile(resolve(root, 'microclient/README.txt'), 'utf8');
  });
  const hash = bytes => createHash('sha256').update(bytes).digest('hex');
  const manifestFile = (name, data) => {
    const { file, limit } = runtimeCache.files[name];
    if (!data.length || data.length > limit) throw new Error('Invalid microclient runtime size: ' + file);
    return { file, bytes: data.length, sha256: hash(data) };
  };
  const runtimeManifest = {
    format: runtimeCache.FORMAT, ...(beta && {channel:'beta'}), bootstrapApi, version, host: manifestFile('host', runtimeHost),
    preload: manifestFile('preload', runtimePreload)
  };
  async function installerText(name) {
    let contents = await readFile(resolve(root, 'microclient', name), 'utf8');
    if (name.endsWith('.ps1')) contents = '\ufeff' + contents.replace(/^\ufeff/, '');
    if (name.endsWith('.bat') || name.endsWith('.ps1')) contents = contents.replace(/\r?\n/g, '\r\n');
    return contents;
  }
  const built = {};
  const approved = JSON.parse(await readFile(resolve(root, 'microclient/approved-payloads.json'), 'utf8'));
  const officialWindows = JSON.parse(await installerText('official-windows.json'));
  const legacy = JSON.parse(await installerText('official-windows-1.0.9.json'));
  // 1.0.9 has five signed distributions with identical application files
  // except package.json. Each architecture has its own resources inventory.
  for (const variant of legacy.variants) {
    officialWindows.variants.push({ ...variant, files: [...legacy.sharedFiles, ...variant.files] });
  }
  const packedOfficialWindows = JSON.stringify(packOfficialWindows(officialWindows)) + '\n';
  const browserFiles = [];
  const materials = betaCandidate?.materials || await materialCatalog(root);
  for (const edition of ['full', 'lite']) {
    built[edition] = await bundleCore({ root, edition, packages, microclient: true, beta, buildTime });
    if (edition === 'lite' || editions.some(target => target !== 'lite')) {
      const { code } = await bundleCore({ root, edition, packages, materials, beta, buildTime });
      browserFiles.push({ path: 'browser/' + edition + '.user.js',
        data: Buffer.from(userscriptHeader({ edition, version: CORE_VERSION, toolboxSvg, beta }) + code) });
    }
  }
  if (maxAssets) built.max = { ...built.full };
  for (const edition of Object.keys(built)) {
    const header = '// 三国杀OL工具箱 · 微端 ' + edition.toUpperCase() + ' · ' + CORE_VERSION + '\n';
    const contentIndexSha256 = edition === 'max' ? hash(maxAssets.index) : null;
    built[edition].source = header + (beta ? '// BETA 0.7\n' : '') + (contentIndexSha256 ? `// Max content SHA-256 index: ${contentIndexSha256}\n` : '') + built[edition].code;
    const entry = { version: CORE_VERSION, edition, toolboxSha256: hash(built[edition].source), hostSha256: hash(host), preloadSha256: hash(preload) };
    if (edition === 'max') {
      entry.contentIndexSha256 = contentIndexSha256;
      entry.contentPackSha256 = hash(maxAssets.data);
    }
    if (!approved.some(item => Object.keys(entry).every(key => item[key] === entry[key]))) approved.push(entry);
  }
  const results = {};
  await mkdir(out, { recursive: true });
  await writeFile(resolve(out, 'toolbox.js'), built.lite.source);
  await writeFile(resolve(out, 'update.json'), JSON.stringify({ format: 'sgs-toolbox-script-v1', ...(beta && {channel:'beta'}), hostApi: 2, version: CORE_VERSION, bytes: Buffer.byteLength(built.lite.source), sha256: hash(built.lite.source) }, null, 2) + '\n');
  await writeFile(resolve(out, runtimeManifest.host.file), runtimeHost);
  await writeFile(resolve(out, runtimeManifest.preload.file), runtimePreload);
  await writeFile(resolve(out, 'runtime-update.json'), JSON.stringify(runtimeManifest, null, 2) + '\n');
  const sharedInstallerFiles = [
    { path: 'installer.ps1', data: Buffer.from(await installerText('installer.ps1')) },
    { path: 'approved-payloads.json', data: Buffer.from(JSON.stringify(approved, null, 2) + '\n') },
    { path: 'official-windows.json', data: Buffer.from(packedOfficialWindows) },
    { path: 'LICENSE', data: await readFile(resolve(root, 'LICENSE')) },
  ];
  const detectorDir = resolve(out, 'detector');
  await mkdir(detectorDir, { recursive: true });
  await writeFile(resolve(detectorDir, 'install.exe'), await buildMicroclientInstaller(root, { beta, archive: zipFiles(sharedInstallerFiles) }));
  // Full and Lite retain themselves. Max retains Full without the large media cache.
  let fullInstaller;
  for (const edition of editions) {
    const dir = resolve(out, edition), { source, inputs } = built[edition];
    if (inputs.some(file => /compat\/(?:profiles|index)\.js/.test(file) && !file.endsWith('compat/index.js'))) throw new Error('Microclient includes browser compatibility runtime');
    const files = [];
    const put = async (path, data) => { data = Buffer.isBuffer(data) ? data : Buffer.from(data); files.push({ path, data }); await mkdir(resolve(dir, path, '..'), { recursive: true }); await writeFile(resolve(dir, path), data); };
    await put('payload/toolbox.js', source);
    await put('payload/host.cjs', host);
    await put('payload/preload.cjs', preload);
    if (edition === 'max') {
      await put('payload/content-pack.json', maxAssets.index);
      await put('payload/content-pack.bin', maxAssets.data);
      await put('THIRD_PARTY_NOTICES.md', await readFile(resolve(root, 'THIRD_PARTY_NOTICES.md')));
      for (const folder of new Set(publicCardAssets.map(spec => posix.dirname(cardAssetPath(spec.url))))) {
        await put(`${folder}/ATTRIBUTION.txt`, await readPublicCardFile(root, `${folder}/ATTRIBUTION.txt`));
      }
    }
    for (const { path, data } of sharedInstallerFiles) await put(path, data);
    for (const { path, data } of browserFiles) {
      if (edition !== 'lite' || path === 'browser/lite.user.js') await put(path, data);
    }
    for (const name of ['install.bat', 'uninstall.bat', 'restore.bat', 'switch-channel.bat', 'switch-channel.ps1']) {
      const obsolete = resolve(dir, name);
      const contents = await readFile(obsolete, 'utf8').catch(error => { if (error.code !== 'ENOENT') throw error; });
      if (contents === await installerText(name)) await unlink(obsolete);
    }
    await put('安装说明.txt', `三国杀OL工具箱 ${beta ? 'BETA ' : ''}微端 ${edition.toUpperCase()} ${CORE_VERSION}\r\n\r\n` + readme);
    const manifest = { format: 'sgs-toolbox-microclient-v1', version: CORE_VERSION, edition, plugins: edition === 'lite' ? 0 : fullBundledPackages(packages, beta).length,
      files: files.filter(f => f.path.startsWith('payload/')).map(f => ({ path: f.path.slice(8), sha256: createHash('sha256').update(f.data).digest('hex') })) };
    await put('payload.json', JSON.stringify(manifest, null, 2) + '\n');
    if (edition === 'max' && !fullInstaller) {
      const payload = ['toolbox.js', 'host.cjs', 'preload.cjs'].map((name, i) =>
        ({ path: 'payload/' + name, data: [Buffer.from(built.full.source), host, preload][i] }));
      const full = { ...manifest, edition: 'full', files: payload.map(f => ({ path: f.path.slice(8), sha256: hash(f.data) })) };
      fullInstaller = await buildMicroclientInstaller(root, { beta, archive: zipFiles([...sharedInstallerFiles, ...browserFiles, ...payload,
        { path: 'payload.json', data: Buffer.from(JSON.stringify(full)) },
        { path: '安装说明.txt', data: Buffer.from(readme) }]) });
    }
    const installer = await buildMicroclientInstaller(root, {
      beta, archive: zipFiles(files.toSorted((a, b) => a.path.localeCompare(b.path))), maintenance: edition === 'max' ? fullInstaller : null,
    });
    if (edition === 'full') fullInstaller = installer;
    await put('install.exe', installer);
    // No stale dev files or unlisted payloads may enter a rebuilt installer.
    const expected = new Set(files.map(f => f.path));
    let retiredAttribution;
    async function check(dirPath) {
      for (const entry of await readdir(dirPath, { withFileTypes: true })) {
        const file = resolve(dirPath, entry.name), rel = relative(dir, file).replaceAll('\\', '/');
        if (entry.isDirectory()) {
          await check(file);
        } else if (!expected.has(rel)) {
          if (edition !== 'max' || rel !== RETIRED_MAX_ATTRIBUTION.path || !entry.isFile() ||
              hash(await readFile(file)) !== RETIRED_MAX_ATTRIBUTION.sha256) {
            throw new Error('Unexpected installer file: ' + rel);
          }
          retiredAttribution = file;
        }
      }
    }
    await check(dir);
    if (retiredAttribution) await unlink(retiredAttribution);
    results[edition] = { version: CORE_VERSION, plugins: manifest.plugins,
      ...(built[edition].stamp && { stamp: built[edition].stamp }), scriptBytes: Buffer.byteLength(source),
      exeBytes: installer.length, exeSha256: hash(installer),
      ...(edition === 'max' && { assetCount: maxAssets.count, assetBytes: maxAssets.data.length }), inputs };
  }
  await writeFile(resolve(out, 'distributions.json'), JSON.stringify(results, null, 2) + '\n');
  return results;
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  console.log(JSON.stringify(await buildMicroclient({ editions: process.argv[2] ? [process.argv[2]] : MICROCLIENT_EDITIONS }), null, 2));
}
