import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { downloadGithubFile, matchesGithubDigest } from '../src/shared/github-fetch.js';
import routes from '../src/shared/github-routes.cjs';

const origin = 'https://raw.githubusercontent.com/example/different-repo/v2.3/assets/tone.bin';
const descriptor = routes.rawFile(origin);
const fixture = Buffer.alloc(600013);
for (let i = 0; i < fixture.length; i++) fixture[i] = i % 251;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const options = { limit: fixture.length, sha256: hash(fixture), timeout: 2200 };

test('embedded game without SubtleCrypto verifies assets and restricts metadata to GitHub', async () => {
  const crypto = {};
  for (const size of [0, 1, 55, 56, 63, 64, 65, 100000]) {
    const bytes = fixture.subarray(3, 3 + size);
    assert.ok(await matchesGithubDigest(bytes, hash(bytes), crypto));
    assert.ok(await matchesGithubDigest(Uint8Array.from(bytes).buffer, hash(bytes), crypto));
  }
  const bytes = await downloadGithubFile(async () => file(), origin, { ...options, crypto });
  assert.equal(hash(bytes), options.sha256);
  const tampered = Buffer.from(fixture);
  tampered[0] ^= 1;
  await assert.rejects(downloadGithubFile(async () => file(tampered), origin, { ...options, crypto }), /SHA-256/);
  const seen = [];
  await downloadGithubFile(async url => {
    seen.push(url);
    return url === origin ? file() : new Response(null, { status: 503 });
  }, origin, { publicNodes: true, limit: fixture.length, crypto });
  assert.deepEqual(seen, [descriptor.contents, origin]);
});

function file(body = fixture) {
  return new Response(body, { headers: { 'Content-Length': String(body.length), 'Accept-Ranges': 'bytes' } });
}
function part(range, { offset = 0 } = {}) {
  const [, start, end] = /^bytes=(\d+)-(\d+)$/.exec(range).map(Number);
  return new Response(fixture.subarray(start, end + 1), { status: 206,
    headers: { 'Content-Range': 'bytes ' + (start + offset) + '-' + end + '/' + fixture.length } });
}
test('canonical coordinates derive every public source and reject signed or ambiguous addresses', () => {
  assert.equal(descriptor.contents, 'https://api.github.com/repos/example/different-repo/contents/assets/tone.bin?ref=v2.3');
  assert.ok(descriptor.cdns.every(value => new URL(value).pathname === '/gh/example/different-repo@v2.3/assets/tone.bin'));
  assert.ok(descriptor.proxies.every(value => value.endsWith('/' + origin)));
  for (const url of [origin + '?token=secret', origin + '#secret', origin + '/%2f', origin + '/..', origin + '/%252e', origin.replace('https://', 'https://secret@')]) {
    assert.equal(routes.rawFile(url), null);
  }
});
test('system routing uses only the original and validates each of four ranges', async () => {
  const ranges = [];
  const bytes = await downloadGithubFile(async (url, { headers }) => {
    assert.equal(url, origin);
    if (!headers.Range) return file();
    ranges.push(headers.Range);
    return part(headers.Range);
  }, origin, options);
  assert.deepEqual(Buffer.from(bytes), fixture);
  assert.equal(ranges.length, 4);
});
test('wrong Content-Range, ignored Range or a stalled range recovers on the same original body', async () => {
  for (const mode of ['shifted', 'ignored', 'stalled']) {
    let complete = 0;
    const bytes = await downloadGithubFile(async (url, { headers, signal }) => {
      assert.equal(url, origin);
      if (!headers.Range) { complete++; return file(); }
      if (mode === 'stalled') return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
      return mode === 'ignored' ? file() : part(headers.Range, { offset: 1 });
    }, origin, { ...options, timeout: 500 });
    assert.equal(complete, 1);
    assert.equal(hash(bytes), options.sha256);
  }
});
test('CORS-hidden Content-Range permits four verified parts and rejects same-length swapped or damaged data', async () => {
  for (const corrupt of [false, true]) {
    let reads = 0, segments = 0;
    const result = await downloadGithubFile(async (_url, { headers }) => {
      if (!headers.Range) {
        // A successful assembly must not consume this intentionally bad full response.
        return file(corrupt ? fixture : Buffer.alloc(fixture.length));
      }
      const [, start, end] = /^bytes=(\d+)-(\d+)$/.exec(headers.Range).map(Number);
      segments++;
      const data = Buffer.from(fixture.subarray(start, end + 1));
      if (corrupt && !start) data[0] ^= 255;
      return new Response(data, { status: 206 });
    }, origin, { ...options, verify: bytes => { reads++; return bytes; } });
    assert.equal(hash(result), options.sha256);
    assert.equal(segments, 4);
    assert.equal(reads, 1);
  }
});
test('tampered third-party bytes never win and the last attempt is the original', async () => {
  const seen = [];
  const bytes = await downloadGithubFile(async (url, { headers }) => {
    seen.push(url);
    if (url === origin) return headers.Range ? part(headers.Range) : file();
    if (url === descriptor.cdns[0]) return file(Buffer.from('tampered'));
    return new Response(null, { status: 503 });
  }, origin, { ...options, publicNodes: true });
  assert.equal(seen[0], descriptor.contents);
  assert.ok(descriptor.proxies.every(url => seen.includes(url)));
  assert.equal(seen.at(-1), origin);
  assert.equal(hash(bytes), options.sha256);
  await assert.rejects(downloadGithubFile(async () => file(Buffer.from('bad')), origin, options), /SHA-256/);
});
test('metadata without a trusted hash needs an independent Git blob before a public node is eligible', async () => {
  const blob = createHash('sha1').update('blob ' + fixture.length + '\0').update(fixture).digest('hex');
  const calls = [];
  const result = await downloadGithubFile(async (url, { headers }) => {
    calls.push(url);
    if (url === descriptor.contents && headers.Accept.includes('object')) return Response.json({ type: 'file', path: descriptor.file, sha: blob, size: fixture.length });
    if (url === descriptor.cdns[0]) return file(Buffer.from('forged'));
    if (url === descriptor.cdns[1]) return headers.Range ? part(headers.Range) : file();
    return new Response(null, { status: 503 });
  }, origin, { limit: fixture.length, publicNodes: true });
  assert.ok(calls.includes(descriptor.cdns[0]) && calls.includes(descriptor.cdns[1]));
  assert.equal(hash(result), options.sha256);
  const blocked = [];
  await assert.rejects(downloadGithubFile(async url => { blocked.push(url); return new Response(null, { status: 503 }); },
    origin, { limit: 100, publicNodes: true }));
  assert.ok(blocked.every(url => [origin, descriptor.contents].includes(url)));
});
test('aborting a download stops the active request and never starts a fallback', async () => {
  const cancel = new AbortController(); const seen = [];
  const pending = downloadGithubFile((url, { signal }) => {
    seen.push(url);
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
  }, origin, { ...options, publicNodes: true, signal: cancel.signal });
  cancel.abort(Error('user cancelled'));
  await assert.rejects(pending, /user cancelled/);
  assert.deepEqual(seen, [descriptor.contents]);
});

test('a blocked system transport and corrupt API content cannot beat a verified direct public node', async () => {
  const calls = [], cancelled = [];
  const system = (url, { signal }) => new Promise((_, reject) => {
    calls.push('system ' + url);
    signal.addEventListener('abort', () => { cancelled.push(url); reject(signal.reason); }, { once: true });
  });
  const directFetch = async url => {
    calls.push('direct ' + url);
    return new Response(url === descriptor.cdns[0] ? 'good' : '<html>portal</html>');
  };
  const bytes = await downloadGithubFile(system, origin, { limit: 100, sha256: hash('good'), timeout: 1400,
    publicNodes: true, directFetch });
  assert.equal(Buffer.from(bytes).toString(), 'good');
  assert.equal(calls[0], 'system ' + descriptor.contents);
  assert.equal(calls.at(-1), 'direct ' + descriptor.cdns[0]);
  assert.deepEqual(cancelled, [descriptor.contents, descriptor.cdns[0]]);
});

test('full fallback reaches direct Raw, keeps the proof and does not reuse a stale Git blob on the branch', async () => {
  const calls = [];
  const read = type => async url => {
    calls.push([type, url]);
    return new Response(type === 'direct' && url === origin ? 'new' : 'bad');
  };
  const bytes = await downloadGithubFile(read('system'), origin, { publicNodes: true, directFetch: read('direct'),
    sha256: hash('new'), limit: 20 });
  assert.equal(Buffer.from(bytes).toString(), 'new');
  assert.deepEqual(calls, [descriptor.contents, ...descriptor.cdns, ...descriptor.proxies, origin]
    .flatMap(url => [['system', url], ['direct', url]]));
  const stale = createHash('sha1').update('blob 3\0old').digest('hex');
  const fresh = await downloadGithubFile(async (url, { headers }) => {
    if (url === descriptor.contents && headers.Accept.includes('object'))
      return Response.json({ type: 'file', path: descriptor.file, size: 3, sha: stale });
    return url === origin ? new Response('new') : new Response(null, { status: 503 });
  }, origin, { publicNodes: true, limit: 20 });
  assert.equal(Buffer.from(fresh).toString(), 'new');
});

test('only a trusted verifier can authorize package mirrors and a stalled split does not multiply across hosts', async () => {
  await assert.rejects(downloadGithubFile(async () => assert.fail(), origin, { limit: 20, authenticated: true }), /校验/);
  const ranges = [];
  const result = await downloadGithubFile(async (url, { signal, headers }) => {
    if (!headers.Range) return file();
    ranges.push(url);
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
  }, origin, { publicNodes: true, limit: fixture.length, timeout: 1800, authenticated: true,
    verify: data => { if (hash(data) !== options.sha256) throw Error('bad bytes'); return data; } });
  assert.equal(hash(result), options.sha256);
  assert.deepEqual(ranges, Array(4).fill(descriptor.contents));
});

test('adaptive downloads learn only verified routes and respect opt-out', async () => {
  const calls = [];
  const fetchImpl = async url => {
    calls.push(url);
    return file(url === descriptor.cdns[0] || url === origin && calls.length > 3 ? fixture : Buffer.from('bad'));
  };
  const opts = { ...options, adaptive: 'media', publicNodes: true };
  for (let i = 0; i < 2; i++) assert.equal(hash(await downloadGithubFile(fetchImpl, origin, opts)), options.sha256);
  assert.deepEqual(calls, [origin, descriptor.cdns[0], descriptor.cdns[0]]);
  await downloadGithubFile(fetchImpl, origin, { ...opts, publicNodes: false, allowRanges: false });
  assert.equal(calls[3], origin);
});

test('adaptive queued cancellation consumes no network slot', async () => {
  const abort = new AbortController();
  let count = 0, unlock;
  const gate = new Promise(resolve => { unlock = resolve; });
  const send = async () => { count++; await gate; return file(); };
  const start = signal => downloadGithubFile(send, origin, { ...options, publicNodes: true, adaptive: 'media', signal });
  const jobs = [start(), start()];
  const third = start(abort.signal);
  abort.abort();
  await assert.rejects(third, { name: 'AbortError' });
  unlock();
  await Promise.all(jobs);
  assert.equal(count, 2);
});
