import { deflateRawSync } from 'node:zlib';
// Small deterministic ZIP writer, UTF-8 names, raw DEFLATE. No install-time tools.
export function zipFiles(files) {
  const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ c >>> 1 : c >>> 1; return c >>> 0; });
  const locals = [], directory = []; let offset = 0;
  for (const { path, data } of files) {
    const name = Buffer.from(path, 'utf8'), packed = deflateRawSync(data, { level: 9 }); let crc = 0xffffffff;
    for (const byte of data) crc = table[(crc ^ byte) & 255] ^ crc >>> 8;
    crc = (crc ^ 0xffffffff) >>> 0;
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x800, 6); local.writeUInt16LE(8, 8);
    local.writeUInt16LE(0x21, 12); local.writeUInt32LE(crc, 14); local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x800, 8); central.writeUInt16LE(8, 10);
    central.writeUInt16LE(0x21, 14); central.writeUInt32LE(crc, 16); central.writeUInt32LE(packed.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(name.length, 28); central.writeUInt32LE(offset, 42);
    locals.push(local, name, packed); directory.push(central, name); offset += local.length + name.length + packed.length;
  }
  const end = Buffer.alloc(22), central = Buffer.concat(directory); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(central.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, central, end]);
}

// Keep the ZIP local record stable across changes to the installer prefix.
// Unrecognised archives continue to use the original bounded layout.
export function maxParts(exe, aligned = true) {
  const unit = 1024 * 1024, limit = 32 * unit;
  if (!exe.length || exe.length > 8 * limit) throw Error('Invalid Max size');
  const name = Buffer.from('payload/content-pack.bin');
  const start = exe.indexOf(name) - 30;
  if (aligned && start > 0 && start <= limit && exe.readUInt32LE(start) === 0x04034b50 &&
      exe.readUInt16LE(start + 26) === name.length && !exe.readUInt16LE(start + 28) &&
      exe.readUInt16LE(start + 6) === 0x800 && exe.readUInt16LE(start + 8) === 8) {
    const length = 30 + name.length + exe.readUInt32LE(start + 18);
    const end = start + length, step = Math.round(length / (4 * unit)) * unit;
    const central = exe.indexOf(name, end) - 46;
    const bounds = [0, start, start + step, start + 2 * step, start + 3 * step, end, exe.length];
    if (central >= end && exe.readUInt32LE(central) === 0x02014b50 &&
        exe.readUInt32LE(central + 20) === exe.readUInt32LE(start + 18) &&
        exe.readUInt32LE(central + 16) === exe.readUInt32LE(start + 14) &&
        bounds.every((n, i) => !i || n > bounds[i-1] && n - bounds[i-1] <= limit))
      return bounds.slice(1).map((n,i) => exe.subarray(bounds[i], n));
  }
  return Array.from({ length: Math.ceil(exe.length / limit) }, (_, i) => exe.subarray(i * limit, (i+1) * limit));
}
