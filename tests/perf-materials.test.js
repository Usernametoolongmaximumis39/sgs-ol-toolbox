import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import routes from '../src/shared/github-routes.cjs';
import { createMaterialManager } from '../src/core/materials.js';
import { ResourceScope } from '../src/core/resources.js';

test('parallel material downloads notify once per phase change and once per file, including late subscribers', async t => {
  const scope = new ResourceScope();
  t.after(() => scope.dispose());
  const saved = new Map(), responses = new Map(), progress = [], late = [];
  const assets = [1, 2, 3, 4].map(n => {
    const url = routes.policy.root + 'card-art/hd/1.0.0/' + n + '.png';
    const data = Uint8Array.of(n);
    responses.set(url, data);
    return { url, bytes: data.length, sha256: createHash('sha256').update(data).digest('hex') };
  });
  const db = {
    close() {},
    transaction() {
      const tx = { objectStore: () => ({
        get(key) {
          const req = { result: saved.get(key) };
          queueMicrotask(() => { req.onsuccess(); tx.oncomplete(); });
          return req;
        },
        put(value, key) { saved.set(key, value); queueMicrotask(() => tx.oncomplete()); }
      }) };
      return tx;
    }
  };
  const collect = list => state => {
    if (state.phase === 'download') list.push([state.done, state.saved]);
  };
  let requests = 0;
  const win = {
    crypto, localStorage: { getItem: () => 'false' },
    indexedDB: { open() {
      const req = { result: db };
      queueMicrotask(() => req.onsuccess());
      return req;
    } },
    async fetch(url) {
      if (++requests === 1) manager.subscribe(collect(late));
      return new Response(responses.get(url));
    }
  };
  const manager = createMaterialManager(win, scope, {}, { assets });
  manager.subscribe(collect(progress));
  await manager.run('download');
  assert.deepEqual(progress, [[0, 0], [1, 1], [2, 2], [3, 3], [4, 4]]);
  assert.deepEqual(late, progress);
  assert.equal(saved.size, assets.length);
  await manager.run('download');
  assert.equal(requests, assets.length);
  assert.equal(progress.length, assets.length + 1);
});
