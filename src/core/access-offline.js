import snapshot from './access-data.js';

const bytes = value => Uint8Array.from(atob(value), c => c.charCodeAt(0));
const encode = value => new TextEncoder().encode(value);
const pending = 'sgs-toolbox-pending-ban-v1';
const released = 'sgs-toolbox-release-' + snapshot.salt + '.';
let loading;

async function load(subtle) {
  const pub = await subtle.importKey('jwk', snapshot.pub, {name:'ECDSA', namedCurve:'P-256'}, false, ['verify']);
  if (!await subtle.verify({name:'ECDSA', hash:'SHA-256'}, pub, bytes(snapshot.sig), encode(snapshot.salt + snapshot.data)))
    throw Error('名单校验失败');
  const key = await subtle.importKey('raw', bytes(snapshot.key), 'AES-GCM', false, ['encrypt','decrypt']);
  const decrypt = async value => {
    const raw = bytes(value);
    return new TextDecoder().decode(await subtle.decrypt({name:'AES-GCM', iv:raw.slice(0,12)}, key, raw.slice(12)));
  };
  const hashes = new Set(JSON.parse(await decrypt(snapshot.data)));
  const digest = async code => Array.from(new Uint8Array(await subtle.digest('SHA-256', encode(snapshot.salt + code))),
    n => n.toString(16).padStart(2,'0')).join('');
  return {key, decrypt, hashes, digest};
}

export async function offlineDecision(win, code) {
  const {subtle} = win.crypto;
  const {key,decrypt,hashes,digest} = await (loading ??= load(subtle));
  const storage = win.localStorage;
  const hash = await digest(code);
  const raw = storage.getItem(pending);
  if (raw) {
    try {
      const prior = await decrypt(raw);
      if (/^\d{10}$/.test(prior) && hashes.has(await digest(prior)))
        return {target:prior, raw, hash:await digest(prior)};
    } catch { /* snapshot rotated, keep the device denial until online verification */ }
    if (storage.getItem(pending) === raw) storage.removeItem(pending);
  }
  if (!hashes.has(hash) || storage.getItem(released + hash) === '1') return null;
  const iv = win.crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await subtle.encrypt({name:'AES-GCM',iv}, key, encode(code));
  return {target:code,hash,raw:btoa(String.fromCharCode(...iv,...new Uint8Array(ciphertext)))};
}

export function hold(win, hit) {
  try { win.localStorage.setItem(pending, hit.raw); } catch {}
}
export function settle(win, hit, allowed) {
  try {
    if (win.localStorage.getItem(pending) === hit.raw) win.localStorage.removeItem(pending);
    if (allowed) win.localStorage.setItem(released + hit.hash,'1');
    else win.localStorage.removeItem(released + hit.hash);
  } catch {}
}
