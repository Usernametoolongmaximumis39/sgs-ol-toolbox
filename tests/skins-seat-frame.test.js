import test from 'node:test';
import assert from 'node:assert/strict';
import { ResourceScope } from '../src/core/resources.js';
import { createSeatFrame } from '../src/plugins/skins/seat-frame.js';
import { seatArtworkHeader } from '../src/plugins/skins/mobile-portrait-layout.js';

function fixture() {
  const scope = new ResourceScope();
  const reads = [], uploads = [];
  class Texture2D {
    constructor(width, height) { this.width = width; this.height = height; }
    setPixels(rgba) { this.rgba = rgba; uploads.push(this); }
    destroy() { this.destroyed = true; }
  }
  class Texture {
    constructor(bitmap, uv) { this.bitmap = bitmap; this.uv = uv; }
    getPixels(x, y, w, h) {
      reads.push([x, y, w, h]);
      if (!this.bitmap.readable) throw Error('unavailable');
      return this.bitmap.data.slice(y * w * 4, (y + h) * w * 4);
    }
    destroy() { this.bitmap?.destroy(); }
    static createFromTexture(source, ...rect) { return { bitmap: source.bitmap, rect }; }
  }
  function source(scale = 2) {
    const bitmap = new Texture2D(100 * scale, 100 * scale);
    bitmap.readable = true;
    bitmap.data = new Uint8Array(bitmap.width * bitmap.height * 4).fill(200);
    return Object.assign(new Texture(bitmap, []), { width: 100, height: 100, xScale: scale });
  }
  class Frame {
    constructor() {
      this.texture = source();
      this.drawed = true;
      this.render = {};
      this.alpha = .8;
      this.Cmds = Array.from({ length: 9 }, () => ({}));
      this.drawTexture();
    }
    createTextrue(...rect) { return Texture.createFromTexture(this.texture, ...rect); }
    drawTexture() {
      this.Cmds.forEach((cmd, i) => { cmd.texture = this.createTextrue(i, 0, 20, 20); });
    }
  }
  const frame = new Frame();
  const update = createSeatFrame(scope, { Texture, Texture2D });
  return { update, scope, frame, reads, uploads, source, Frame };
}

test('原版截图临时恢复九宫格底饰与原生纹理，截图结束恢复本地渐变', () => {
  const { update, scope, frame, reads, uploads } = fixture();
  assert.equal(update(frame), true);
  const undo = [];
  update.screenshot({ defer: fn => undo.push(fn) });
  assert.ok(frame.Cmds.every(c => c.texture.bitmap === frame.texture.bitmap));
  undo.pop()();
  assert.ok(frame.Cmds.every(c => c.texture.bitmap === uploads[0]));
  assert.equal(reads.length, 1);
  scope.dispose();
});

test('外服底饰只读取一次原图下段，高分辨率保留渐变及预乘透明度', () => {
  const { update, scope, frame, reads, uploads } = fixture();
  const original = frame.texture;
  const commands = frame.Cmds.slice();
  assert.equal(update(frame), true);
  for (let i = 0; i < 4; i++) { frame.drawTexture(); update(frame); }
  assert.deepEqual(reads, [[0, 136, 200, 64]]);
  assert.equal(uploads.length, 1);
  const [view] = uploads;
  const pixel = y => view.rgba[y * 200 * 4];
  assert.equal(pixel(135), 0);
  assert.equal(pixel(164), 88);
  assert.equal(pixel(199), 176);
  assert.ok(original.bitmap.data.every(c => c === 200));
  assert.equal(frame.texture, original);
  assert.equal(frame.alpha, .8);
  assert.ok(frame.Cmds.every((cmd, i) => cmd === commands[i] && cmd.texture.bitmap === view));
  assert.deepEqual(scope.dispose(), []);
  assert.ok(view.destroyed && !original.bitmap.destroyed);
  assert.ok(frame.Cmds.every(cmd => cmd.texture.bitmap === original.bitmap));
  assert.ok(!Object.hasOwn(frame, 'createTextrue'));
});

test('金银阶等待重绘时保留底饰，换座、重载图集和卸载均归还原框', () => {
  const { update, scope, frame, uploads, source, Frame } = fixture();
  update(frame);
  for (let i = 0; i < 5; i++) {
    frame.texture = source(1);
    assert.equal(update(frame), true);
    frame.drawTexture();
    assert.equal(update(frame), true);
  }
  assert.equal(uploads.filter(view => !view.destroyed).length, 3);
  const next = new Frame();
  assert.equal(update(next), true);
  assert.ok(frame.Cmds.every(cmd => cmd.texture.bitmap === frame.texture.bitmap));
  assert.ok(uploads.slice(0, -1).every(view => view.destroyed));
  const previous = next.createTextrue;
  const outer = next.createTextrue = function (...args) { return previous.apply(this, args); };
  update();
  assert.equal(next.createTextrue, outer);
  assert.ok(next.Cmds.every(cmd => cmd.texture.bitmap === next.texture.bitmap));
  assert.ok(uploads.every(view => view.destroyed));
  assert.deepEqual(scope.dispose(), []);
});

test('单片框、受限图集及只读原生对象安全回退，未能读取的纹理不逐帧重试', () => {
  const { update, frame, reads, uploads, scope } = fixture();
  assert.equal(update({ alpha: .8 }), false);
  assert.equal(update(Object.freeze({ ...frame, createTextrue() {}, drawTexture() {} })), false);
  frame.texture.bitmap.readable = false;
  for (let i = 0; i < 3; i++) { assert.equal(update(frame), false); frame.drawTexture(); }
  assert.equal(reads.length, 1);
  assert.equal(uploads.length, 0);
  assert.ok(frame.Cmds.every(cmd => cmd.texture.bitmap === frame.texture.bitmap));
  frame.destroyed = true;
  assert.equal(update(frame), false);
  assert.ok(!Object.hasOwn(frame, 'createTextrue'));
  assert.deepEqual(scope.dispose(), []);
});

test('出框识别保留透明区内的发饰，忽略满幅图、纯留白和零星噪点', () => {
  const width = 100, height = 24;
  const data = new Uint8ClampedArray(width * height * 4);
  const header = () => seatArtworkHeader({ width, height, data });
  data.fill(255, 4 * (19 * width + 5), 4 * (20 * width - 5));
  data.fill(255, 4 * 20 * width);
  assert.deepEqual(header(), { top: 19, hasArtworkAbove: false });
  data[(width * 8 + 48) * 4 + 3] = 255;
  assert.equal(header().hasArtworkAbove, false);
  data.fill(255, 4 * (width * 8 + 46), 4 * (width * 8 + 54));
  assert.deepEqual(header(), { top: 19, hasArtworkAbove: true });
  data.fill(255);
  assert.deepEqual(header(), { top: 0, hasArtworkAbove: false });
});
