import test from 'node:test';
import assert from 'node:assert/strict';
import { extendPreviewRim, mobileArtworkHeader, mobileCardPreview, mobileLandscapeGuide, mobileSplitSubject, mobileSplitSubjects,
  hasInteriorPortraitPatch, mobilePreviewNeedsHeadroom, nativeMobilePortraitFocus, raisedPortraitFeatures,
  staticMobilePlacement } from '../src/plugins/skins/mobile-portrait-layout.js';
import { improvesSeatDetail, registeredMobilePortrait } from '../src/plugins/skins/mobile-portrait-registration.js';
import { mobileClipOffset } from '../src/plugins/skins/mobile-seat-framing.js';

test('高清补充配准必须在相同显示尺寸下保留更多局部细节', () => {
  const document = { createElement() {
    let frame;
    const canvas = { getContext: () => ({
      canvas, clearRect() {},
      drawImage(image, x, y, width, height) {
        assert.equal(width, 146);
        assert.equal(height, 256);
        frame = image;
      },
      getImageData() {
        const data = new Uint8ClampedArray(canvas.width * canvas.height * 4);
        for (let i = 0; i < data.length; i += 4) {
          const c = 127 + ((i / 4) % 2 ? frame.contrast : -frame.contrast);
          data[i] = data[i + 1] = data[i + 2] = c;
          data[i + 3] = 255;
        }
        return { data };
      },
    }) };
    return canvas;
  } };
  const native = { naturalWidth: 146, naturalHeight: 256, contrast: 36 };
  const candidate = contrast => ({ width: 292, height: 512, contrast });
  assert.equal(improvesSeatDetail(document, native, candidate(32)), false);
  assert.equal(improvesSeatDetail(document, native, candidate(36)), false);
  assert.equal(improvesSeatDetail(document, native, candidate(52)), true);
});

test('同一头像的连续左右块保持原构图，拼接且上下错开的两人分别定位', () => {
  // The icon is assembled from two textured strips. Generate the textures
  // independently of the registration code, with no external resources.
  const icon = { naturalWidth: 100, naturalHeight: 100 };
  const seat = { naturalWidth: 138, naturalHeight: 253 };
  let split = false;
  const doc = {
    createElement() {
      let source, rect;
      return { getContext: () => ({
        drawImage(image, ...args) {
          source = image;
          rect = args.length === 8 ? args : [0, 0, image.naturalWidth, image.naturalHeight];
        },
        getImageData(left, top, width, height) {
          const data = new Uint8ClampedArray(width * height * 4);
          for (let row = 0; row < height; row++) {
            for (let column = 0; column < width; column++) {
              let x = Math.floor(rect[0] + (column + .5) * rect[2] / width);
              let y = Math.floor(rect[1] + (row + .5) * rect[3] / height);
              if (source === seat) {
                const right = x >= 69;
                x -= split ? (right ? 35 : 3) : 19;
                y -= split && right ? 95 : 25;
              }
              const i = (row * width + column) * 4;
              data[i + 3] = 255;
              if (x < 0 || x >= 100 || y < 0 || y >= 100) continue;
              data[i] = 130 + 110 * Math.sin(x * .23 + y * .05);
              data[i + 1] = 110 + 95 * Math.cos(y * .17 - x * .03);
              data[i + 2] = 128 + 112 * Math.sin((x * x + y * y) * .0017);
            }
          }
          return { width, height, data };
        },
      }) };
    },
  };
  assert.equal(mobileSplitSubjects(doc, seat, icon), undefined);
  split = true;
  const subjects = mobileSplitSubjects(doc, seat, icon);
  assert.equal(subjects.length, 2);
  assert.ok(subjects[0].x < .3 && subjects[1].x > .7 && subjects[1].y - subjects[0].y > .2);
});

test('手杀静态半幅按当前可见窗口保护完整人物，不移动单将和常规单人图', () => {
  const left = { x: .22, y: .36, width: .28 };
  const right = { x: .75, y: .23, width: .33 };
  const focus = { ...nativeMobilePortraitFocus, subjects: [left, right] };
  assert.equal(mobileSplitSubject(focus, 0, 146, 146), undefined);
  assert.equal(mobileSplitSubject(nativeMobilePortraitFocus, 0, 74, 146), undefined);
  assert.equal(mobileSplitSubject({ subjects: [right] }, 0, 74, 146), right);
  const fragment = { ...right, width: .22 };
  assert.equal(mobileSplitSubject({ subjects: [fragment] }, 0, 74, 146), undefined);
  assert.equal(mobileSplitSubject({ subjects: [fragment, right] }, 0, 74, 146), fragment);
  const silhouette = { x: .5 };
  assert.equal(mobileSplitSubject({ subjects: [silhouette] }, 0, 74, 146), silhouette);
  for (const [start, expected] of [[0, left], [36, right]]) {
    const selected = mobileSplitSubject(focus, start, 74, 146);
    assert.equal(selected, expected);
    const cx = selected.x * 146;
    const x = start + mobileClipOffset(start, 74, 146, cx - 37, cx + 37);
    assert.ok(x >= 0 && x + 74 <= 146);
    assert.ok(cx - selected.width * 73 >= x && cx + selected.width * 73 <= x + 74);
  }
});

test('静态宽冠下方经重采样的渐变台阶和圆角仍以连续卡面定界', () => {
  const width = 138, height = 42;
  const data = new Uint8ClampedArray(width * height * 4);
  function row(y, count) {
    const left = Math.floor((width - count) / 2);
    for (let x = left; x < left + count; x++) data[(y * width + x) * 4 + 3] = 255;
  }
  for (let y = 6; y < 12; y++) row(y, 130);
  for (let y = 12; y < height; y++) row(y, Math.min(width, 70 + Math.max(0, y - 26) * 8));
  const result = mobileArtworkHeader({ width, height, data });
  assert.equal(result.top, 32);
  assert.equal(result.hasArtworkAbove, false, '横跨画面五行以上的光幕留在卡内');
  data.fill(255);
  assert.deepEqual(mobileArtworkHeader({ width, height, data }), { top: 0, hasArtworkAbove: false });
});

test('详情没有独立的出框层，未知头像的上沿仍在画布内', () => {
  const draws = [];
  const context = { scale() {}, drawImage(...args) { draws.push(args); } };
  const doc = { createElement: () => ({ getContext: () => context }) };
  const image = { naturalWidth: 138, naturalHeight: 253 };
  const art = { image, seatTop: 32, hasArtworkAbove: true, highCrest: true, focus: nativeMobilePortraitFocus };
  const preview = mobileCardPreview(doc, art);
  assert.equal(preview.width / preview.height, .75);
  assert.equal(draws.at(-1)[2], 0);
  assert.ok(draws.length > 1, '透明头饰下方补齐卡面');
  mobileCardPreview(doc, { ...art, hasArtworkAbove: false });
  assert.ok(draws.at(-1)[2] < 0, '无出框物时沿用原取景');
  mobileCardPreview(doc, { ...art, highCrest: false });
  assert.ok(draws.at(-1)[2] < 0, '窄冠维持原来的满幅构图');
});

test('补底只用外露的背景列，覆盖圆角并保留相邻色，不延伸前景条纹', () => {
  const width = 24, height = 16, data = new Uint8ClampedArray(width * height * 4);
  const at = (x, y) => (y * width + x) * 4;
  for (let y = 0; y < height; y++) for (let x = 1; x < width - 1; x++) {
    const foreground = x > 8 && x < 15;
    data.set(foreground ? [255, 0, 0, 255] : [0, 8 * x, 90, y >= 10 ? 255 : 0], at(x, y));
  }
  assert.equal(extendPreviewRim({ data, width, height }, 10), true);
  for (let i = 0; i < data.length; i += 4) {
    assert.equal(data[i], 0);
    assert.equal(data[i + 3], 255);
  }
  assert.equal(data[at(6, 10) + 1], 48);
  assert.equal(data[at(12, 10) + 1], 96);
  assert.equal(extendPreviewRim({ data, width, height }, 10), false);
});

test('详情区分单色宽盔与暗色面部细节，不把轮廓边沿误判为五官', () => {
  const width = 138, height = 42;
  const data = new Uint8ClampedArray(width * height * 4);
  const raised = () => raisedPortraitFeatures({ width, height, data }, 32);
  function paint(y, from, to, shade, alpha = 255) {
    for (let x = from; x < to; x++) {
      const i = 4 * (y * width + x);
      data.fill(shade, i, i + 3);
      data[i + 3] = alpha;
    }
  }
  for (let y = 12; y < 32; y++) paint(y, 26, 106, 54);
  assert.equal(raised(), false, '纯色宽盔保持原取景，画布下方保留第二人');
  paint(23, 41, 73, 1, 0);
  assert.equal(raised(), false, '透明边沿不计入内部纹理');
  paint(23, 41, 73, 1);
  assert.equal(raised(), true, '不依赖肤色阈值');
  assert.equal(raisedPortraitFeatures({ width, height, data }, 0), false);
});

test('原裁切内另有完整主体时保留原取景，零散或透明颜色不能触发', () => {
  const width = 138, height = 96, data = new Uint8ClampedArray(width * height * 4);
  const intact = () => hasInteriorPortraitPatch({ width, height, data });
  for (const alpha of [0, 255]) {
    for (let y = 60; y < 84; y++) for (let x = 75; x < 99; x++) {
      data.set([194, 141, 102, alpha], (y * width + x) * 4);
    }
    assert.equal(intact(), alpha === 255);
  }
  data.fill(0, 72 * width * 4, 73 * width * 4);
  assert.equal(intact(), false);
});

test('详情补顶要求同一处纹理跨越框线，帽饰和远处的色块不能彼此佐证', () => {
  const width = 138, height = 42, data = new Uint8ClampedArray(width * height * 4);
  const needsRoom = () => mobilePreviewNeedsHeadroom({ width, height, data }, 32);
  function fill(left, top, bottom, color) {
    for (let x = left; x < left + 26; x++) {
      for (let y = top; y < bottom; y++) data.set([...color, 255], (y * width + x) * 4);
    }
  }
  fill(30, 12, 32, [188, 135, 103]);
  fill(30, 23, 24, [62, 41, 30]);
  fill(86, 32, 42, [188, 135, 103]);
  assert.equal(needsRoom(), false);
  fill(30, 32, 42, [165, 106, 86]);
  assert.equal(needsRoom(), true);
  fill(30, 12, 32, [188, 135, 103]);
  assert.equal(needsRoom(), false);
});

test('横画仅在中心留白且两翼都有细节时按不同半幅取景', () => {
  const width = 240, height = 120;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const context = { drawImage() {}, getImageData: () => ({ width, height, data }) };
  const document = { createElement: () => ({ getContext: () => context }) };
  const image = { naturalWidth: width, naturalHeight: height };
  const guide = () => mobileLandscapeGuide(document, image);
  assert.equal(guide().subjects, undefined);
  for (const start of [70, 140]) {
    for (let x = start; x < start + 30; x++) {
      for (let y = 10; y < 60; y++) {
        const pixel = (y * width + x) * 4;
        data.fill(y % 2 ? 20 : 180, pixel, pixel + 3);
      }
    }
    if (start === 70) assert.equal(guide().subjects, undefined);
  }
  const { subjects } = guide();
  assert.equal(subjects.length, 2);
  assert.ok(subjects[0].x < .4 && subjects[1].x > .6);
});

test('高像素配准结果保留原立绘的取景比例与出框位置', () => {
  const focus = { x: .4, y: .27, width: .36, height: .2 };
  for (const [width, height] of [[146, 172], [114, 184], [192, 256]]) {
    const original = staticMobilePlacement(width, height, 138, 253, 32, focus);
    const dense = staticMobilePlacement(width, height, 276, 506, 64, { ...focus, nativeScale: .5 });
    assert.equal(original.scale, dense.scale * 2);
    assert.equal(original.x, dense.x);
    assert.equal(original.y, dense.y);
  }
});

test('旋转搜索先排除整张横图和超出读取预算的原画，保留已有立绘', () => {
  const doc = { createElement: () => assert.fail('不应创建采样画布') };
  const portrait = { naturalWidth: 138, naturalHeight: 253 };
  const large = { naturalWidth: 2048, naturalHeight: 2048 };
  const horizontal = { naturalWidth: 1060, naturalHeight: 750 };
  assert.equal(registeredMobilePortrait(doc, portrait, large), undefined);
  assert.equal(registeredMobilePortrait(doc, horizontal, horizontal), undefined);
});
