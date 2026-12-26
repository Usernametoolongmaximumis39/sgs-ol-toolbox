import { betaOrigin } from '../src/core/stats/config.js';
import { origin as defaultOrigin, requireStatsDomain } from '../src/core/stats/endpoint.js';
import { build, transform } from 'esbuild';
import { resolve } from 'node:path';
import zstd from '@bokuweb/zstd-wasm';
import { fullBundledPackages } from './plugin-packages.mjs';
import { buildPackagePins, releaseUpdateKeys } from './plugin-trust.mjs';
import { isolationWorkerSource } from './plugin-isolation-build.mjs';
import { BETA_UPDATE_URL, PUBLIC_UPDATE_URL, isRetiredDownload } from '../src/core/distribution.js';
import { TOOLBOX_ICON } from '../src/ui/plugin-icons.js';

export const toolboxSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><rect width="24" height="24" rx="5" fill="#171b1d"/><g fill="none" stroke="#c8ab6a" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${TOOLBOX_ICON.paths.map(d => `<path d="${d}"/>`).join('')}</g></svg>`;

export function configuredUpdateMirror(value = process.env.SGS_TOOLBOX_UPDATE_ORIGIN) {
  if (!value) return '';
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('SGS_TOOLBOX_UPDATE_ORIGIN 必须是完整 HTTPS 源地址，无需填写路径');
  }
  if (isRetiredDownload(url)) return '';
  return url.origin + '/updates';
}

// Pin the build-side encoder so the result does not depend on the host Node/zlib.
// Compress together to share repeated code and data across separately verified packages.
let encoderReady;
async function bundledArchive(packages) {
  if (!packages.length) return '';
  await (encoderReady ??= zstd.init());
  const bytes = zstd.compress(Buffer.from(JSON.stringify(packages)), 19);
  return Buffer.from(bytes).toString('base64');
}

function bundledPackageSource(archive, microclient) {
  if (!archive) return 'export function loadBundledPackages() { return []; }';
  return `import { decompress } from '../shared/vendor/fzstd.js';
    export function loadBundledPackages() {
      const binary = atob(${microclient ? 'sgsMicroclientBundledPlugins' : JSON.stringify(archive)});
      const packed = new Uint8Array(binary.length);
      for (let i = 0; i < packed.length; i++) packed[i] = binary.charCodeAt(i);
      return JSON.parse(new TextDecoder().decode(decompress(packed)));
    }`;
}

export async function bundleCore({ root, edition, packages, panelSources = edition === 'dev' ? [] : packages, microclient = false, localAppearanceSyncPackage = null, materials = {}, beta = false, devUpdateKey = '' }) {
  const statsOrigin = beta ? betaOrigin : defaultOrigin;
  if (statsOrigin) requireStatsDomain(statsOrigin);
  if (beta && edition === 'dev') throw Error('公测构建仅接受 Full / Lite 核心');
  if (!['dev', 'full', 'lite'].includes(edition)) throw new Error('Unknown edition');
  if (microclient && edition === 'dev') throw new Error('Microclient builds support full/lite only');
  if (localAppearanceSyncPackage && (!microclient || edition !== 'lite' || localAppearanceSyncPackage.manifest?.id !== 'appearances'))
    throw new Error('Local appearance sync requires a microclient Lite build and the appearances package');
  const injected = edition === 'lite' ? [] : edition === 'full' ? fullBundledPackages(packages, beta) : packages;
  const pins = await buildPackagePins({ edition, beta, injected: localAppearanceSyncPackage ? [localAppearanceSyncPackage] : injected });
  const fullPluginPanels = !microclient && panelSources.length
    ? fullBundledPackages(panelSources, beta).flatMap(({ manifest: { id, name, icon, priority, categories } }) =>
      categories.map(category => ({ id: id + ':market-placeholder', category, pluginId: id, pluginName: name, pluginIcon: icon,
        pluginPriority: priority, ...(id === 'shanhetu' && { gameView: 'shanhe' }) }))) : [];
  const consolidationDigests = Object.fromEntries(packages
    .filter(({ manifest, sha256 }) => ['shanhetu', 'player-info', 'appearances', 'ledger', 'card-styles-extra'].includes(manifest.id)
      && pins[manifest.id]?.includes(sha256))
    .map(({ manifest, sha256 }) => [manifest.id, sha256]));
  const archive = await bundledArchive(injected);
  const packageSource = bundledPackageSource(archive, microclient);
  const releaseOptions = { minifySyntax: true, minifyWhitespace: true, minifyIdentifiers: edition !== 'dev', charset: 'utf8', legalComments: 'inline' };
  const result = await build({ absWorkingDir: root, entryPoints: [resolve(root, 'src/core/main.js')], bundle: true,
    loader: { '.css': 'text' },
    format: 'iife', target: microclient ? 'chrome85' : 'es2022', write: false, metafile: true, ...releaseOptions,
    define: { __SGS_TOOLBOX_DEVELOPMENT__: String(edition === 'dev'), __SGS_TOOLBOX_EDITION__: JSON.stringify(edition),
      __SGS_TOOLBOX_MICROCLIENT__: String(microclient), __SGS_TOOLBOX_LOCAL_APPEARANCE_SYNC__: String(Boolean(localAppearanceSyncPackage)),
      __SGS_TOOLBOX_MATERIALS__: JSON.stringify(materials),
      __SGS_TOOLBOX_PACKAGE_PINS__: JSON.stringify(Buffer.from(JSON.stringify(pins)).toString('base64')),
      __SGS_TOOLBOX_NATIVE_PUBLIC_KEY__: JSON.stringify(edition === 'dev' ? devUpdateKey : releaseUpdateKeys[beta ? 'beta' : 'stable']),
      __SGS_TOOLBOX_ISOLATION_WORKER__: JSON.stringify(await isolationWorkerSource(root)),
      __SGS_TOOLBOX_BETA__: String(beta),
      __SGS_TOOLBOX_UPDATE_MIRROR__: JSON.stringify(edition === 'dev' || beta ? '' : configuredUpdateMirror()) },
    plugins: [{ name: 'bundled-plugin-packages', setup(api) {
      if (beta) api.onLoad({ filter: /[\\/]core[\\/]stats[\\/]config\.js$/ }, () => ({
        contents: 'export const origin = ' + JSON.stringify(statsOrigin) + ';', loader: 'js',
      }));
      if (!statsOrigin) api.onLoad({ filter: /[\\/]core[\\/]stats[\\/]index\.js$/ }, () => ({
        contents: 'export function startCoreStats() { return null; }', loader: 'js',
      }));
      if (microclient) api.onLoad({ filter: /[\\/]core[\\/]refresh-reentry\.js$/ }, () => ({ contents: 'export function installRefreshReentry() { return false; }', loader: 'js' }));
      api.onLoad({ filter: /[\\/]core[\\/]bundled-plugins\.js$/ }, () => ({
        contents: `${packageSource}\nexport const fullPluginPanels = ${JSON.stringify(fullPluginPanels)};\nexport const localAppearanceSyncPackage = ${JSON.stringify(localAppearanceSyncPackage)};\nexport const consolidationDigests = ${JSON.stringify(consolidationDigests)};`, loader: 'js',
      }));
    } }] });
  const inputs = new Set(Object.keys(result.metafile.inputs));
  // A second syntax pass removes platform branches after Chrome 85 lowering.
  // Do not retain unreachable browser-only settings/help in the microclient.
  const pageCode = result.outputFiles[0].text;
  let code;
  if (microclient) {
    code = (await transform(pageCode, { target: 'chrome85', ...releaseOptions })).code;
    if (archive) code = `;(function (sgsMicroclientBundledPlugins) {\n${code}})(\n// sgs-toolbox-bundled-plugins-v1\n"${archive}"\n);\n`;
  } else {
    const browserBundle = { absWorkingDir: root, bundle: true, format: 'iife', target: 'es2022', write: false, metafile: true, ...releaseOptions };
    const [loader, notice] = await Promise.all([
      build({ ...browserBundle, entryPoints: ['src/core/userscript.js'], globalName: 'Userscript',
        define: { __SGS_TOOLBOX_BETA__: String(beta), __SGS_TOOLBOX_DEVELOPMENT__: String(edition === 'dev'), __SGS_TOOLBOX_EDITION__: JSON.stringify(edition) } }),
      build({ ...browserBundle, entryPoints: ['src/core/poker-classic-notice.js'],
        define: { __SGS_TOOLBOX_POKER_BUNDLED__: String(injected.some(pkg => pkg.manifest.id === 'poker-lobby')) } }),
    ]);
    for (const part of [loader, notice]) for (const input of Object.keys(part.metafile.inputs)) inputs.add(input);
    code = `(() => {\n${loader.outputFiles[0].text}\nUserscript.runUserscript(function (sgsToolboxMobileSkinPort) {\n${pageCode}\n}, function () {\n${notice.outputFiles[0].text}\n});\n})();\n`;
  }
  if (edition === 'lite' && [...inputs].some(file => /(?:^|\/)src\/plugins\//.test(file))) throw new Error('Lite imports a plugin implementation');
  if (!statsOrigin && /data-shr-offer|data-shr-stats/.test(code)) throw Error('未配置域名，禁止打包云端统计');
  if (beta && statsOrigin && ![statsOrigin, 'data-shr-offer', 'data-shr-stats'].every(part => code.includes(part)))
    throw Error('公测核心缺少统计域名、授权或撤回界面');
  return { code, inputs: [...inputs] };
}

export function userscriptHeader({ edition, version, toolboxSvg }) {
  const dev = edition === 'dev', label = { dev: '开发版', full: '完整版', lite: '轻量版' }[edition];
  const mirror = dev ? '' : configuredUpdateMirror();
  const root = dev ? 'http://127.0.0.1:17321' : mirror || PUBLIC_UPDATE_URL;
  const channel = mirror ? 'lite' : edition;
  const update = `// @updateURL    ${root}/${channel}/toolbox.meta.js\n// @downloadURL  ${root}/${channel}/toolbox.user.js\n`;
  // Full and lite intentionally share script identity. An update replaces the
  // existing script instead of installing a second copy next to it.
  return `// ==UserScript==
// @name         三国杀OL工具箱${dev ? ' 开发版' : ''}
// @namespace    sgs-ol-toolbox${dev ? '-development' : ''}
// @version      ${version}${dev ? '-dev' : ''}
// @license      MIT
// @icon         data:image/svg+xml,${encodeURIComponent(toolboxSvg)}
// @description  ${label}：${edition === 'lite' ? '独立核心，按需安装插件并沿用已保存的插件' : dev ? '工具箱核心与演练插件' : '工具箱核心与随附官方插件'}
// @match        https://tools.3gs.xyz/check.html
// @match        https://web.sanguosha.com/*
// @match        http://web.sanguosha.com/*
// @match        http://game.xiaomi.com/oauthcallback/mioauth*
// @match        https://game.xiaomi.com/oauthcallback/mioauth*
// @match        https://id.heytap.com/*
// @match        https://id-cn.heytap.com/*
// @match        https://joint.vivo.com.cn/game-subaccount-login*
// @match        https://*.cloud.huawei.com/*
${dev ? '// @match        http://127.0.0.1:17321/dev/*\n' : ''}${update}// @exclude      *://web.sanguosha.com/10/*
// @exclude      *://web.sanguosha.com/10th/*
// @run-at       document-start
// @inject-into  content
// @sandbox      DOM
// @grant        GM_xmlhttpRequest
// @grant        GM.xmlHttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM.getValue
// @grant        GM.setValue
// @grant        unsafeWindow
// @connect      waym.sanguosha.cn
// @connect      mres.sanguosha.cn
// @connect      download.sanguosha.cn
// @connect      gx.95chong.cn
// @connect      www.sanguosha.com
// @connect      account.xiaomi.com
// @connect      sgp.account.xiaomi.com
// @connect      sgp.lp.account.xiaomi.com
// @connect      account.migc.g.mi.com
// @connect      oauth-login.cloud.huawei.com
// @connect      oauth-login-drcn.platform.dbankcloud.com
// @connect      id1.cloud.huawei.com
// @connect      account.cloud.huawei.com
// @connect      jos-open-api.cloud.huawei.com
// @connect      hnid-drcn.cloud.honor.com
// @connect      hnid-drcn.cloud.hihonor.com
// @connect      hnid-drcn.platform.hihonorcloud.com
// @connect      hnoauth-login.cloud.hihonor.com
// @connect      hnoauth-login-drcn.cloud.honor.com
// @connect      login.platform.hihonorcloud.com
// @connect      gamecenter-api-drcn.hispace.hihonorcloud.com
// @connect      passport.vivo.com.cn
// @connect      joint.vivo.com.cn
// @connect      gssdk-api.dobest.cn
// @connect      ol-sdk-login.sanguosha.com
// ==/UserScript==

`;
}
