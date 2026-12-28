import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { deflateRawSync } from 'node:zlib';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';

// The pinned single-file Emscripten variant stores WASM as a Latin-1
// template. Compress the actual bytes instead of JS escapes and UTF-8.
// Only accept a literal from the locally built, pinned Worker, never a plugin.
function packWorker(source) {
  const start = source.indexOf('`\\0asm');
  if (start < 0) throw Error('QuickJS WASM literal missing');
  let end = start + 1;
  for (; end < source.length && source[end] !== '`'; end++) {
    if (source[end] === '\\') end++;
    else if (source.startsWith('${', end)) throw Error('Unexpected QuickJS interpolation');
  }
  if (end === source.length) throw Error('Truncated QuickJS literal');
  const binary = Function('return ' + source.slice(start, end + 1))();
  const wasm = Buffer.from(binary, 'latin1');
  if (wasm.toString('latin1') !== binary || !WebAssembly.validate(wasm)) throw Error('Invalid embedded QuickJS WASM');
  const before = Buffer.from(source.slice(0, start));
  const after = Buffer.from(source.slice(end + 1));
  const header = Buffer.alloc(8);
  header.writeUInt32LE(before.length);
  header.writeUInt32LE(wasm.length, 4);
  return Buffer.concat([header, before, wasm, after]);
}

// No CDN, module loader or user-provided worker source. Keep the interpreter
// compressed in Lite too, and pay the cost of instantiation only on activation.
export async function isolationWorkerSource(root) {
  const variant = '@jitl/quickjs-singlefile-browser-release-sync';
  const license = await readFile(resolve(dirname(createRequire(import.meta.url).resolve(variant + '/package.json')), 'LICENSE'), 'utf8');
  const { outputFiles } = await build({
    absWorkingDir: root, entryPoints: ['src/core/isolation/worker.js'], bundle: true,
    write: false, platform: 'browser', target: 'chrome85', format: 'iife', minify: true,
    define: { 'import.meta.url': 'self.location.href' }, charset: 'utf8',
    banner: { js: '/*!\n' + license + '\n*/' },
  });
  return deflateRawSync(packWorker(outputFiles[0].text), { level: 9 }).toString('base64');
}
