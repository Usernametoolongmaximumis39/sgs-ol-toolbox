import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export async function recordFixtureVideo(page, mimeType, width = 320, height = 180) {
  const bytes = await page.evaluate(async ({ mimeType, width, height }) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;pointer-events:none';
    document.body.append(canvas);
    const draw = canvas.getContext('2d');
    draw.fillStyle = '#577c96';
    draw.fillRect(0, 0, width, height);
    const stream = canvas.captureStream(0), recorder = new MediaRecorder(stream, { mimeType }), chunks = [];
    const track = stream.getVideoTracks()[0];
    const done = new Promise((resolve, reject) => {
      recorder.ondataavailable = event => chunks.push(event.data);
      recorder.onstop = resolve;
      recorder.onerror = event => reject(event.error);
    });
    recorder.start();
    for (const color of ['#577c96', '#468b83', '#577c96', '#468b83', '#577c96']) {
      await new Promise(resolve => requestAnimationFrame(resolve));
      draw.fillStyle = color;
      draw.fillRect(0, 0, width, height);
      track.requestFrame();
      await new Promise(resolve => setTimeout(resolve, 150));
    }
    recorder.stop();
    await done;
    track.stop();
    canvas.remove();
    return [...new Uint8Array(await new Blob(chunks).arrayBuffer())];
  }, { mimeType, width, height });
  // On a cold Chrome start WebM can contain only its container header.
  // Retry that fixture once with an explicit encoder, still requiring real frames.
  if (mimeType === 'video/webm' && bytes.length <= 200) {
    return recordFixtureVideo(page, 'video/webm;codecs=vp9', width, height);
  }
  return Buffer.from(bytes);
}

// Local controlled replay only. Never bundle or publish the cached client code.
export async function nativeWallpaperFixture(sourcePath = process.env.SGS_CLIENT_SOURCE ?? join(tmpdir(), 'sgs-client/game/sgsGame_a.sgs')) {
  const source = await readFile(sourcePath, 'utf8');
  function nativeClass(name) {
    let start = source.indexOf(`class ${name} extends`);
    if (start < 0) start = source.indexOf(`class ${name}{`);
    assert.ok(start >= 0, `cached class ${name}`);
    return source.slice(start, source.indexOf('class ', start + 10));
  }
  function nativeMethod(name, method) {
    const block = nativeClass(name), match = new RegExp(`\\b${method}\\([^)]*\\)\\{`).exec(block);
    assert.ok(match, `cached method ${name}.${method}`);
    let end = match.index + match[0].length, depth = 1, quote = '';
    for (; end < block.length && depth; end++) {
      const ch = block[end];
      if (quote) { if (ch === '\\') end++; else if (ch === quote) quote = ''; }
      else if ('\'"`'.includes(ch)) quote = ch;
      else if (ch === '{') depth++;
      else if (ch === '}') depth--;
    }
    assert.equal(depth, 0);
    return block.slice(match.index, end);
  }
  return { nativeClass, nativeMethod };
}
