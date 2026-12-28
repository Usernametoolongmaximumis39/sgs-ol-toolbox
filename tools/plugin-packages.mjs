import { build } from 'esbuild';
import { resolve, relative, sep } from 'node:path';
import { realpath } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { compilePackage, packageDigest, PACKAGE_FORMAT, validateManifest, verifyPackage } from '../src/core/packages.js';
import { pluginReleases } from './plugin-releases.mjs';
import fullPluginIds from '../microclient/bundled-plugins.json' with { type: 'json' };
import publishedAudio from '../standalone/audio-schemes/audio-schemes-0.1.9.json' with { type: 'json' };

export { pluginReleases };

// The local audio variant stays bundled. Only the independent local packages are opt-in.
export const optionalLocalPlugins = pluginReleases.filter(spec => spec.localOnly && spec.excludeFromFull);
const optionalIds = new Set(optionalLocalPlugins.map(spec => spec.id));
export function devBundledPackages(packages) {
  return packages.filter(pkg => !optionalIds.has(pkg.manifest.id));
}

// Full and the public market reuse the exact standalone release, not the local audio build.
export const publishedAudioDigest = '7541a7b0e08114f843287f00047d6b12e945e0bab233b2b07d42640499a91af4';
const pinnedPublicPackages = new Map([['audio-schemes', publishedAudio]]);
export const publicMarketPluginIds = Object.freeze([...new Set([
  ...pluginReleases.filter(spec => !spec.localOnly).map(spec => spec.id), ...pinnedPublicPackages.keys(),
])]);

export function publicMarketPackages(packages) {
  return [...packages.filter(pkg => publicMarketPluginIds.includes(pkg.manifest.id) && !pinnedPublicPackages.has(pkg.manifest.id)),
    ...pinnedPublicPackages.values()];
}

export async function validatePinnedPublicPackages() {
  if (publishedAudio.manifest.id !== 'audio-schemes' || publishedAudio.manifest.version !== '0.1.9'
    || publishedAudio.sha256 !== publishedAudioDigest) {
    throw new Error('公开音乐包与已核实的发布版本不一致');
  }
  compilePackage(await verifyPackage(publishedAudio, { requireContract: true }));
}

// Explicit beta opt-in, independent of the stable catalog.
export const betaExtras = Object.freeze([]);
export function betaMarketPackages(packages) {
  const extras = packages.filter(pkg => betaExtras.includes(pkg.manifest.id));
  if (extras.length !== betaExtras.length || new Set(extras.map(pkg => pkg.manifest.id)).size !== betaExtras.length
      || betaExtras.some(id => !optionalIds.has(id))) throw new Error('公测扩展包清单不完整或重复');
  return [...publicMarketPackages(packages), ...extras];
}

export function fullBundledPackages(packages, beta = false) {
  const selected = new Set(fullPluginIds);
  const official = new Set(publicMarketPluginIds.filter(id => !pluginReleases.some(spec => spec.id === id && spec.excludeFromFull)));
  if (selected.size !== fullPluginIds.length || fullPluginIds.some(id => !official.has(id))) {
    throw new Error('Full 随附名单含重复或不可随附的插件');
  }
  if (beta) for (const id of betaExtras) {
    if (selected.has(id) || !optionalIds.has(id)) throw new Error('公测随附插件冲突：' + id);
    selected.add(id);
  }
  const available = new Map(packages.map(pkg => [pkg.manifest.id, pkg]));
  return [...selected].map(id => {
    const pkg = pinnedPublicPackages.get(id) ?? available.get(id);
    if (!pkg) throw new Error('Full 缺少随附插件：' + id);
    for (const dependency of pkg.manifest.dependencies || []) {
      if (!selected.has(dependency)) throw new Error(`Full 的 ${id} 缺少显式随附的前置插件：${dependency}`);
    }
    return pkg;
  });
}

/** Each package is bundled from its own entry. Cross-plugin imports are a build error. */
export async function bundlePlugin(id, { root = resolve(import.meta.dirname, '..') } = {}) {
  if (typeof id !== 'string' || !/^[a-z][a-z0-9.-]{0,63}$/.test(id)) throw new Error('插件目录 ID 无效');
  const entry = resolve(root, 'src/plugins', id, 'index.js');
  return bundlePluginEntry(entry, { root, id });
}

// Resolve the entire graph before evaluating any module. In particular, never
// import an unchecked source entry in the Node process that runs the build.
export async function bundlePluginEntry(entry, { root = resolve(import.meta.dirname, '..'), id } = {}) {
  root = await realpath(root);
  entry = await realpath(entry);
  id ??= relative(root, entry).split(sep).join('/').match(/^src\/plugins\/([^/]+)\/index\.js$/)?.[1];
  const ownDir = resolve(entry, '..');
  const within = (file, dir) => file === dir || file.startsWith(dir + sep);
  const allowed = file => within(file, ownDir) || within(file, resolve(root, 'src/ui'))
    || within(file, resolve(root, 'src/shared'))
    || ['resources.js', 'themes.js', 'seat.js'].some(name => file === resolve(root, 'src/core', name));
  const globalName = id === 'cards' ? 'SGSCards' : 'SGSPlugin';
  const compact = pluginReleases.some(spec => spec.id === id && spec.compact);
  const bundled = await build({ absWorkingDir: root, entryPoints: [entry], bundle: true,
    format: 'iife', globalName, target: 'es2022', write: false, metafile: true,
    minifySyntax: compact, minifyWhitespace: compact,
    ...(id === 'studio' && { loader: { '.css': 'text' }, minifyIdentifiers: true, charset: 'utf8' }),
    logLevel: 'silent', logOverride: { 'unsupported-dynamic-import': 'error', 'unsupported-require-call': 'error' },
    plugins: [{ name: 'plugin-boundaries', setup(api) {
      api.onResolve({ filter: /.*/ }, async args => {
        if (args.kind === 'entry-point') return { path: entry };
        if (args.kind !== 'import-statement' || !['./', '../'].some(prefix => args.path.startsWith(prefix))) throw new Error('插件只允许可静态打包的相对 ESM 导入：' + args.path);
        const file = await realpath(resolve(args.resolveDir, args.path));
        if (!allowed(file)) throw new Error('插件导入越界（仅自身、ui、shared 及公开纯辅助模块 resources/themes/seat）：' + args.path);
        return { path: file };
      });
    } }] });
  const inputs = Object.keys(bundled.metafile.inputs).map(path => relative(root, resolve(root, path)).split(sep).join('/'));
  for (const input of inputs) {
    if (id && input.startsWith('src/plugins/') && !input.startsWith(`src/plugins/${id}/`)) {
      throw new Error(`${id} 引用了其他插件：${input}`);
    }
  }
  const externals = Object.values(bundled.metafile.outputs).flatMap(output => output.imports).filter(item => item.external);
  if (externals.length) throw new Error(`${id} 发布包包含外部模块依赖`);
  const body = bundled.outputFiles[0].text;
  // This is an import-time smoke check, not a security sandbox or a proof of purity.
  const environment = { console: undefined };
  const plugin = runInNewContext(`${body}\n${globalName}.default`,
    environment, { timeout: 1500, contextCodeGeneration: { strings: false, wasm: false } });
  if (environment.console !== undefined || Reflect.ownKeys(environment).some(key => key !== 'console' && key !== globalName)) throw new Error(`${id || entry} 模块顶层不能写入全局状态`);
  const manifest = structuredClone(plugin?.manifest);
  validateManifest(manifest, { requireContract: true });
  if (id && manifest.id !== id) throw new Error(`插件目录与 ID 不符：${id}`);
  if (manifest.requires !== undefined) throw new Error(`${manifest.id} 请使用 dependencies 声明前置插件`);
  for (const key of ['activate', 'initialState', 'reduce']) {
    if ((key === 'activate' || plugin[key] !== undefined) && typeof plugin[key] !== 'function') throw new Error(`${manifest.id} ${key} 必须是函数`);
  }
  return { manifest, inputs, body, globalName };
}

export async function makePluginPackage(bundle, version = bundle.manifest.version) {
  const manifest = { ...bundle.manifest, version };
  validateManifest(manifest, { requireContract: true });
  const code = bundle.body + '\nreturn {...' + bundle.globalName + '.default, manifest:' + JSON.stringify(manifest) + '};\n';
  return { format: PACKAGE_FORMAT, manifest, code, sha256: await packageDigest(manifest, code) };
}
