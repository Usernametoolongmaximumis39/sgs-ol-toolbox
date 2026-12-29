import { ed25519 } from '@noble/curves/ed25519';
import { contentSha256 } from './content-digest.js';

// Read-only comparison until release keys and the renewal process are provisioned.
// The key ring is supplied by the build, never by the response.
export function pointerMessage({ channel, serial, revision, bytes, sha256, issued, expires, keyId }) {
  return new TextEncoder().encode(JSON.stringify([
    'sgs-update-pointer-v1', channel, serial, revision, bytes, sha256, issued, expires, keyId
  ]));
}

export async function verifyUpdateIndex(pointer, data, keys, now = Date.now()) {
  const p = { ...pointer };
  if (p.format !== 'sgs-update-pointer-v1' || p.channel !== 'stable' ||
      !Number.isSafeInteger(p.serial) || p.serial < 1 || !Number.isSafeInteger(p.bytes) ||
      p.bytes < 1 || p.bytes > 1048576 || !(data instanceof Uint8Array) || data.length !== p.bytes ||
      !Number.isSafeInteger(p.issued) || !Number.isSafeInteger(p.expires) ||
      p.issued > now || now >= p.expires || p.expires - p.issued > 31 * 86400000 ||
      ![p.revision, p.sha256, p.keyId, p.signature].every(x => typeof x === 'string') ||
      !/^[a-f0-9]{40}$/.test(p.revision) || !/^[a-f0-9]{64}$/.test(p.sha256) ||
      !/^[a-f0-9]{16}$/.test(p.keyId) || !/^[a-f0-9]{128}$/.test(p.signature) ||
      !keys.has(p.keyId) || !ed25519.verify(p.signature, pointerMessage(p), keys.get(p.keyId), { zip215: false }))
    throw Error('Invalid release pointer');
  const bytes = Uint8Array.from(data);
  if (await contentSha256(bytes) !== p.sha256) throw Error('Index digest mismatch');
  const index = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  if (index.format !== 'sgs-update-files-v1' || index.channel !== p.channel ||
      !/^\d+\.\d+\.\d+$/.test(index.version) || !index.files?.['release.json'] || !index.files['plugins/catalog.json'])
    throw Error('Invalid file inventory');
  for (const [path, entry] of Object.entries(index.files)) {
    if (path.includes('..') || !/^(?:release\.json|plugins\/(?:catalog\.json|packages\/[a-z][a-z0-9._-]*\/[\w.+-]+\.json)|(?:lite|full)\/toolbox\.(?:meta|user)\.js|microclient\/(?:toolbox\.js|(?:runtime-)?update\.json|runtime-(?:host|preload)\.cjs))$/.test(path) ||
        !Number.isSafeInteger(entry.bytes) || entry.bytes < 1 || entry.bytes > 12582912 ||
        typeof entry.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(entry.sha256)) throw Error('Invalid file record');
    Object.freeze(entry);
  }
  return Object.freeze({ pointer: Object.freeze(p), files: Object.freeze(index.files), version: index.version });
}

// The read and comparison must be in the same read/write transaction as the write.
export function rememberUpdateIndex(db, verified) {
  const p = verified.pointer;
  return new Promise((resolve, reject) => {
    const tx = db.transaction('pointers', 'readwrite'), store = tx.objectStore('pointers');
    const read = store.get(p.channel);
    read.onsuccess = () => {
      const old = read.result;
      if (p.expires <= Date.now() || old && (old.serial > p.serial ||
          old.serial === p.serial && old.signature !== p.signature)) return tx.abort();
      store.put(p, p.channel);
    };
    tx.onabort = () => reject(tx.error || Error('Release pointer rollback or conflict'));
    tx.oncomplete = () => resolve(verified);
  });
}
