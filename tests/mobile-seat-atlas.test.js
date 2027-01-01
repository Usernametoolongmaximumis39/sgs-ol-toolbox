import { test } from 'node:test';
import assert from 'node:assert/strict';
import { packSeatRegions, planSeatAtlas, seatAtlasCanvas } from '../src/plugins/skins/mobile-seat-atlas.js';

test('seat atlas keeps guards around all regions and a single original layer budget', () => {
  const sizes = Array.from({length: 180}, (_, i) => ({
    sw: 25 + (i * 73 % 333), sh: 19 + (i * 37 % 287), priority: i % 3 ? .8 : 1, minimum: .42,
  }));
  const plan = packSeatRegions(sizes, .85);
  assert.ok(plan.height * plan.width <= 8 * 1024 ** 2);
  assert.equal(plan.items.length, sizes.length);
  for (const [index, a] of plan.items.entries()) {
    assert.ok(a.w >= a.part.sw * a.part.minimum && a.h >= a.part.sh * a.part.minimum);
    assert.ok(a.x >= 1 && a.x + a.w < plan.width && a.y >= 1 && a.y + a.h < plan.height);
    for (const b of plan.items.slice(0, index)) {
      assert.ok(a.x + a.w + 2 <= b.x || b.x + b.w + 2 <= a.x ||
                a.y + a.h + 2 <= b.y || b.y + b.h + 2 <= a.y);
    }
  }
  assert.equal(packSeatRegions([], 1), undefined);
  assert.equal(packSeatRegions([{ sw: 2048, sh: 2048, minimum: 1, priority: 1 }], 1), undefined);
  assert.equal(packSeatRegions(Array(4).fill({ sw: 2046, sh: 2046, minimum: 1, priority: 1 }), 1), undefined);
});

test('shared region UVs preserve orientation, normalized positions, transforms and unused source arrays', () => {
  const page = { width: 100, height: 200 }, r = { page, degrees: 90 };
  const uvs = new Float32Array([.3, .4, .1, .4, .2, .2]);
  const a = { uvs, vertices: [0,2,4] }, b = { uvs, vertices: [1,3,5] };
  const part = { r, sx:10, sy:40, sw:20, sh:40, attachments:new Set([a,b]) };
  const calls = [];
  const canvas = {getContext: () => ({ drawImage(...args) {calls.push(args);} })};
  const atlas = seatAtlasCanvas({createElement:()=>canvas}, {width: 75,height: 80,items:[{ x: 5,y: 10,w: 12,h: 30,part }]});
  atlas.add({}, 'unrelated');
  atlas.add(page, 'source');
  assert.deepEqual(calls, [['source',10,40,20,40,5,10,12,30]]);
  const name = atlas.bind('bitmap');
  assert.equal(r.page.name, name);
  assert.equal(r.texture, 'bitmap');
  assert.deepEqual(a.uvs,b.uvs);
  assert.notEqual(a.uvs,uvs);
  const pixels = Array.from(a.uvs, (value,i)=>Math.round(value*(i%2?80:75)));
  assert.deepEqual(pixels,[17,40,5,40,11,10]);
  assert.deepEqual(a.vertices,[0,2,4]);
  assert.deepEqual(b.vertices,[1,3,5]);
});

test('small atlases, unknown landmarks and uniformly sampled sources retain their existing path', () => {
  for (const [face, scales] of [[{page:'one'},[1,1]], [undefined,[1,.35]], [{page:'one'},[.3,.3]]]) {
    assert.equal(planSeatAtlas(null, null, null, 0, face, [], scales), undefined);
  }
});
