import { canonical, packageDigest, PACKAGE_FORMAT, validateManifest, verifyPackage } from './package-integrity.js';
import { DEFAULT_PLUGIN_PRIORITY } from './plugin-contract.js';
import { compareVersions } from '../shared/version-order.js';
import { hasNativeSignature, isNativeSignature } from '../shared/native-signature.js';
export { canonical, packageDigest, PACKAGE_FORMAT, validateManifest, verifyPackage };
const pins = typeof __SGS_TOOLBOX_PACKAGE_PIN_ARCHIVE__ !== 'undefined'
  ? unpackPins(JSON.parse(__SGS_TOOLBOX_PACKAGE_PIN_ARCHIVE__))
  : typeof __SGS_TOOLBOX_PACKAGE_PINS__ === 'undefined' ? {} : JSON.parse(atob(__SGS_TOOLBOX_PACKAGE_PINS__));
const updateKey = typeof __SGS_TOOLBOX_NATIVE_PUBLIC_KEY__ === 'undefined' ? '' : __SGS_TOOLBOX_NATIVE_PUBLIC_KEY__;
const internalIds = new Set(['core', 'sgs-player-stats', 'general-pools', 'shanhetu-beta', 'wish-progress',
  'native-cards', 'gold-cards', 'yjcm-cards', 'dafeiyu-cards', 'themes']);

function unpackPins(archive) {
  return Object.fromEntries(Object.entries(archive).map(([id, encoded]) => {
    const bytes = packageArchiveBytes(encoded);
    if (bytes.length % 32) throw new Error('Invalid embedded package digests');
    const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    return [id, hex.match(/.{64}/g) ?? []];
  }));
}

// The embedded archives can be several MB. Decode directly into bytes when
// possible and avoid an intermediate array of characters on older clients.
export function packageArchiveBytes(base64) {
  if (typeof Uint8Array.fromBase64 === 'function') return Uint8Array.fromBase64(base64);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

// Only call after checking the *same* manifest and code against the digest.
// Catalogs, local files and persisted records never supply pins or keys.
export function classifyPackage(pkg, nativePins = pins) {
  const { manifest, sha256 } = pkg;
  const id = manifest.id;
  const reserved = Object.prototype.hasOwnProperty.call(nativePins, id);
  if (manifest.permissions !== undefined) {
    if (reserved || internalIds.has(id) || id in Object.prototype) throw new Error('隔离插件不能占用保留的插件 ID。');
    return 'isolated';
  }
  if (reserved && (nativePins[id].includes(sha256.toLowerCase()) || hasNativeSignature(pkg, updateKey))) return 'native';
  throw new Error('此版本未经核心核对，已阻止页面执行。请更新核心，或使用声明权限的隔离插件包。');
}

// Only the file picker opts into local authoring. Convert once to an ordinary
// isolated package so storage, rollback and approvals all use the same bytes.
export async function prepareFilePackage(input, nativePins = pins) {
  const draft = input?.sha256 === undefined;
  // Never synthesize a digest or change the code of a registered native ID.
  if (!input?.manifest || Object.prototype.hasOwnProperty.call(nativePins, input.manifest.id) ||
      (!draft && input.manifest.permissions !== undefined)) return snapshotPackage(input);
  const pkg = snapshotPackage(draft ? { format: PACKAGE_FORMAT, ...input, sha256: '' } : input);
  const { manifest: original, code, format } = pkg;
  if (!draft) await verifyPackage(pkg);
  if (format !== PACKAGE_FORMAT || typeof code !== 'string' || code.length > 10 * 1024 * 1024 ||
      Array.isArray(original)) throw new Error('插件包格式不正确或超过 10 MB。');

  const defaults = { apiVersion: 1, contractVersion: 1, version: '0.1.0', minCoreVersion: '0.7.83',
    description: original.name, icon: 'package', priority: DEFAULT_PLUGIN_PRIORITY,
    categories: Array.isArray(original.permissions) && original.permissions.includes('panel') ? ['tools'] : [],
    permissions: original.journalEvents ? ['events'] : [] };
  for (const key of Object.keys(original)) delete defaults[key];
  const manifest = { ...defaults, ...original };
  if (original.permissions === undefined && original.minCoreVersion !== undefined) {
    if (draft) validateManifest({ ...manifest, permissions: undefined });
    if (compareVersions(original.minCoreVersion, '0.7.78') < 0) manifest.minCoreVersion = '0.7.78';
  }
  validateManifest(manifest);

  // This adapter is data until QuickJS starts. Apply the same defaults to
  // the module's own manifest, leaving mismatches for the worker to reject.
  const fallback = draft ? canonical(original) : 'undefined';
  const wrapped = `return (function (plugin) {
  const source = plugin.manifest === undefined ? ${fallback} : plugin.manifest;
  if (!source || source.minCoreVersion !== ${JSON.stringify(original.minCoreVersion)}) throw Error("插件代码与清单不匹配。");
  return {...plugin, manifest: {...${canonical(defaults)}, ...source, minCoreVersion:${JSON.stringify(manifest.minCoreVersion)}}};
})((function(){\n${code}\n})());`;
  return snapshotPackage({ format, manifest, code: wrapped, sha256: await packageDigest(manifest, wrapped) });
}

// Do not let an await during verification/confirmation change the bytes that
// will eventually run, or copy caller-provided installation/approval flags.
export function snapshotPackage(pkg) {
  const { format, manifest, code, sha256, nativeSignature } = pkg || {};
  if (typeof sha256 !== 'string' || !manifest || typeof manifest !== 'object') throw new Error('插件包格式不正确。');
  return Object.freeze({ format, manifest: freezeData(JSON.parse(JSON.stringify(manifest))), code, sha256: sha256.toLowerCase(),
    ...(manifest.permissions === undefined && isNativeSignature(nativeSignature) && { nativeSignature }) });
}
function freezeData(data, depth = 0) {
  if (data && typeof data === 'object') {
    if (depth > 16) throw new Error('插件清单嵌套过深。');
    for (const value of Object.values(data)) freezeData(value, depth + 1);
    Object.freeze(data);
  }
  return data;
}
// Runtime-only provenance. A saved record can still point at a newer package
// while the active module was compiled from its verified fallback.
const compiledDigests = new WeakMap();
export const compiledDigest = module => compiledDigests.get(module);
export function compilePackage(pkg) {
  if (pkg.manifest.permissions !== undefined) throw new Error('隔离插件禁止在页面编译。');
  let module;
  try { module = new Function('"use strict";\n' + pkg.code)(); } catch (e) { throw new Error('插件代码加载失败（可能受页面 CSP 限制）：' + e.message); }
  if (!module || canonical(module.manifest) !== canonical(pkg.manifest) || typeof module.activate !== 'function') throw new Error('插件代码与清单不匹配。');
  compiledDigests.set(module,pkg.sha256);
  return module;
}
