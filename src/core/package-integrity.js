import { validatePluginPresentation } from './plugin-contract.js';
import { contentSha256 } from '../shared/content-digest.js';

// The update mirror and guest worker need format and content checks only.
// Keep executable package policy and its verifier out of those builds.
export const PACKAGE_FORMAT = 'sgs-toolbox-plugin-v1';
export function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
  return JSON.stringify(value);
}
export async function packageDigest(manifest, code, cryptoImpl = globalThis.crypto) {
  const bytes = new TextEncoder().encode(canonical(manifest) + '\n' + code);
  return contentSha256(bytes, cryptoImpl);
}
export function validateManifest(m, options) {
  if (!m || typeof m.id !== 'string' || !/^[a-z][a-z0-9.-]{0,63}$/.test(m.id) || typeof m.name !== 'string' || !m.name.trim() || typeof m.version !== 'string' || !/^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/.test(m.version)) throw new Error('插件名称、ID 或版本无效。');
  if (m.apiVersion !== 1) throw new Error('插件需要不兼容的核心 API。');
  validatePluginPresentation(m, options);
}
export async function verifyPackage(pkg, options) {
  if (pkg?.format !== PACKAGE_FORMAT || typeof pkg.code !== 'string' || pkg.code.length > 10 * 1024 * 1024) throw new Error('插件包格式不正确或超过 10 MB。');
  validateManifest(pkg.manifest, options);
  if (await packageDigest(pkg.manifest, pkg.code) !== String(pkg.sha256).toLowerCase()) throw new Error('插件包校验失败，文件可能损坏。');
  return pkg;
}
