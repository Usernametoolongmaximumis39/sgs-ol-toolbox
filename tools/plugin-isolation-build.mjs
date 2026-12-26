import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { deflateRawSync } from 'node:zlib';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';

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
  return deflateRawSync(outputFiles[0].contents, { level: 9 }).toString('base64');
}
