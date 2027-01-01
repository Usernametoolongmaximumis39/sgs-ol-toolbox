import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { zipSync } from 'fflate';
import { createMobileCatalogue } from '../src/plugins/skins/mobile-skins.js';
import { displacedSeatCrest, mobileIconSubjects, mobileSplitSubject, mobileSplitSubjects, openSeatShoulder,
  registeredSeatMask } from '../src/plugins/skins/mobile-portrait-layout.js';
import { improvesSeatDetail } from '../src/plugins/skins/mobile-portrait-registration.js';

test('肩部缺口的边界按像素中心判定，镜像不能改变结论', () => {
  const width = 138, height = 128;
  for (const x of [27, 28, 109, 110]) {
    const data = new Uint8ClampedArray(width * height * 4).fill(255);
    for (let y = 48; y < 78; y++) data[(width * y + x) * 4 + 3] = 0;
    assert.equal(openSeatShoulder({ width, height, data }, 32), x === 27 || x === 110);
  }
});

test('只有沿用同一头像和座位的音频形态使用基础原画，独立形态和旧引用保持有效', async t => {
  const origin = 'https://mres.sanguosha.cn/update_cloud/public/';
  const encoder = new TextEncoder();
  const md5 = bytes => createHash('md5').update(bytes).digest('hex');
  const media = new Map();
  const paths = [
    'ui/icon/skin/999901.png', 'ui/face/skin/999901.png', 'ui/bface/skin/999901_1.jpg',
    'ui/face/skin/dynamicSkin/999901_2.zip', 'audio/effect/effect_dynamicSkin_999901#1.mp3',
    'audio/dead/dieskin_999901#2.mp3', 'audio/skill/SKILL_999901#3_probe_1.mp3',
    'ui/face/skin/999901#4.png', 'ui/icon/skin/999901#5.png', 'ui/bface/skin/999901#6_1.jpg',
  ];
  const lines = paths.map(path => {
    const bytes = encoder.encode(path);
    const digest = md5(bytes);
    const file = path.replace(/[^/]+(\.[a-z0-9]+)$/, digest + '$1');
    media.set(origin + file, bytes.buffer);
    return `["${path}"] = {file="${file}",code="${digest}",size=${bytes.length}},`;
  });
  const archive = zipSync({ cloud: encoder.encode(`return {\nversion = "461009",\ndic = {\n${lines.join('\n')}\n}\n}\n`) });
  const cloud = { version: '461009', md5: md5(archive), url: origin };
  media.set('https://waym.sanguosha.cn/update/cloud.php', encoder.encode(JSON.stringify({ cloud })).buffer);
  media.set(origin + 'cloud_461009.zip', archive.buffer);
  const mobile = createMobileCatalogue({
    window: globalThis,
    scope: { signal: new AbortController().signal, add: cleanup => t.after(cleanup) },
    game: { downloadMobileSkinAsset: async url => media.get(url) },
  });
  const catalogue = await mobile.load();
  const forms = catalogue.skinForms(catalogue.findSkin('cloud-999901'));
  assert.equal(forms.length, 7);
  for (const i of [1, 2, 3]) {
    const form = await mobile.resolveSkin('cloud-999901#' + i);
    assert.equal(form, forms[i]);
    assert.equal(form.art, paths[2]);
    assert.equal(form.portrait, paths[1]);
    assert.equal(form.mobileMotion, paths[3]);
    assert.equal(form.mobileForm, '#' + i);
    assert.equal(new TextDecoder().decode(await form.download(form.art)), paths[2]);
    assert.equal(new TextDecoder().decode(await form.download(paths[3 + i])), paths[3 + i]);
  }
  assert.equal(forms[4].art, paths[7]);
  assert.equal(forms[5].art, paths[1]);
  assert.equal(forms[6].art, paths[9]);
  assert.deepEqual(catalogue.skinVoices(forms[2]).flatMap(voice => voice.urls), [paths[5]]);
  assert.deepEqual(catalogue.skinVoices(forms[3]).flatMap(voice => voice.urls), [paths[6]]);
});

test('重取景把旧矩形肩部与新底图对齐，不拉伸冠饰，不移动未突出卡面的底图', () => {
  const portrait = { naturalWidth: 138, naturalHeight: 253 };
  const focus = { x: .48, y: .23, width: .49, height: .267 };
  function project(x, y, scale = 1.5) {
    const draws = [], fills = [];
    const ctx = {
      canvas: { width: 276, height: 506 }, drawImage: (...args) => draws.push(args),
      clearRect() {}, fillRect: (...args) => fills.push(args),
    };
    registeredSeatMask(ctx, portrait, x, y, scale, 32, focus, 276);
    return { draws, edge: fills[0][1] };
  }
  const normal = project(35, 16);
  assert.equal(normal.edge, 64);
  const raised = project(35, -10);
  assert.equal(raised.edge, 38);
  assert.deepEqual(raised.draws, [[portrait, 35, -10, 207, 379.5]]);
  assert.equal(project(0, -10, 2).edge, 64, '通栏原画原有上沿继续交给卡面检测');
  assert.deepEqual(project(35, -56).draws, [], '原上沿完全移至框外时不再复制矩形底板');
});

function sample(width = 138, height = 128) {
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  return { width, height, data };
}

test('原画只补侧边深缺口，不补原生圆角和主体透明处', () => {
  const board = sample(), { width, data } = board;
  const hole = (x, y) => { data[(width * y + x) * 4 + 3] = 0; };
  for (let y = 32; y < 37; y++) for (let x = 0; x < 6; x++) hole(x, y);
  assert.equal(openSeatShoulder(board, 32), false);
  for (let y = 36; y < 60; y++) for (let x = 0; x < 10; x++) hole(x, y);
  assert.equal(openSeatShoulder(board, 32), true);
  hole(69, 40);
  assert.equal(openSeatShoulder(board, 32), false);
});

test('高位副人物与主体误差分开判断，整体偏色及透明区差异不能触发替换', () => {
  const original = sample(), gallery = sample();
  const change = (rows, channel, value) => {
    for (let i = channel; i < rows * gallery.width * 4; i += 4) gallery.data[i] = value;
  };
  assert.equal(displacedSeatCrest(original, gallery, 32), false);
  change(32, 0, 60);
  assert.equal(displacedSeatCrest(original, gallery, 32), true);
  change(32, 3, 0);
  assert.equal(displacedSeatCrest(original, gallery, 32), false);
  change(32, 3, 255);
  change(gallery.height, 0, 60);
  assert.equal(displacedSeatCrest(original, gallery, 32), false);
});

test('同构图下保护原图细线，新增配准仍需证明细节提升', () => {
  const doc = { createElement() {
    let pattern;
    const canvas = { getContext() { return {
      canvas, clearRect() {}, drawImage(source) { pattern = source.contrast; },
      getImageData() {
        const image = sample(canvas.width, canvas.height);
        for (let i = 0; i < image.data.length; i += 4) {
          image.data.fill(127 + (i % 8 ? pattern : -pattern), i, i + 3);
        }
        return image;
      },
    }; } };
    return canvas;
  } };
  const original = { naturalWidth: 138, naturalHeight: 253, contrast: 50 };
  const dense = contrast => ({ width: 220, height: 403, contrast });
  assert.equal(improvesSeatDetail(doc, original, dense(35), .5), false);
  assert.equal(improvesSeatDetail(doc, original, dense(36), .5), true);
  assert.equal(improvesSeatDetail(doc, original, dense(48)), false);
  assert.equal(improvesSeatDetail(doc, original, dense(54)), true);
});

function iconPatches(patches) {
  const seat = { naturalWidth: 138, naturalHeight: 253 };
  const icon = { naturalWidth: 100, naturalHeight: 100 };
  const doc = { createElement() {
    let source, box;
    return { getContext: () => ({
      drawImage(image, ...args) {
        source = image;
        box = args.length === 8 ? args : [0, 0, image.naturalWidth, image.naturalHeight];
      },
      getImageData(x0, y0, width, height) {
        const out = sample(width, height);
        for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
          let u = box[0] + (x + .5) * box[2] / width;
          let v = box[1] + (y + .5) * box[3] / height;
          if (source === seat) {
            const part = patches.find(([cx, cy, , , , w = 15, h = 22]) => Math.abs(u - cx) < w && Math.abs(v - cy) < h);
            if (!part) continue;
            u = (u - part[0]) / (part[4] ?? .625) + part[2];
            v = (v - part[1]) / (part[4] ?? .625) + (part[3] ?? 49);
          }
          const i = (y * width + x) * 4;
          out.data[i] = 120 + 98 * Math.sin(u * .18 + v * .04);
          out.data[i + 1] = 140 + 82 * Math.cos(v * .15 - u * .06);
          out.data[i + 2] = 135 + 109 * Math.sin((u * u + v * v) * .0013);
        }
        return out;
      },
    }) };
  } };
  return mobileSplitSubjects(doc, seat, icon);
}

test('同侧上下排列的两个小头像共同确定半幅，单块碎片不能挪动视野', () => {
  const patches = [[84, 130, 26], [99, 48, 74]];
  const subjects = iconPatches(patches);
  const target = mobileSplitSubject({ subjects }, 0, 74, 146);
  assert.ok(target && target.x > .6 && target.x < .72);
  assert.equal(mobileSplitSubject({ subjects }, 0, 146, 146), undefined);
  patches.pop();
  const partial = iconPatches(patches);
  assert.equal(mobileSplitSubject({ subjects: partial }, 0, 74, 146), undefined);
});

test('左右反向的前后景人物按各自位置展示，靠上的小块不抢主将', () => {
  const subjects = iconPatches([[90, 98, 26, 49, 1, 22, 34], [44, 36, 79, 34, .94, 19, 22]]);
  assert.equal(subjects?.length, 2);
  assert.ok(mobileSplitSubject({ subjects }, 0, 74, 146).x > .6);
  assert.ok(mobileSplitSubject({ subjects }, 36, 74, 146).x < .4);
});

function profileIcon(sides, colour = [210, 146, 105], textured = true) {
  const icon = sample(88, 88);
  for (let y = 0; y < 88; y++) for (let x = 0; x < 88; x++) {
    const selected = sides.some(side => (side === 'left' ? x : 87 - x) < 27);
    const warm = selected && y >= 23;
    const [r, g, b] = warm ? colour : [42, 45, 59];
    icon.data.set([r, g + (warm && textured && y % 2 ? 7 : 0), b, 255], 4 * (y * 88 + x));
  }
  return icon;
}

test('侧脸平移对称且不超全幅八分之一，孤立碎片、金甲、天空和暗影保持居中', () => {
  const halves = [{ x: .33, y: .24, width: .27 }, { x: .67, y: .24, width: .27 }];
  const pick = (icon, hits = halves) => mobileIconSubjects(icon, hits, () => assert.fail('单人复用已配准的两半'), 253);
  const left = profileIcon(['left']), right = profileIcon(['right']);
  assert.equal(pick(left)[0].x, .375);
  assert.equal(pick(right)[0].x, .625);
  assert.equal(pick(left, [halves[0], undefined]), undefined);
  assert.equal(pick(profileIcon(['left'], [206, 168, 91])), undefined);
  assert.equal(pick(profileIcon(['right'], undefined, false)), undefined);
  assert.equal(pick(profileIcon(['right'], [90, 58, 43])), undefined);
  assert.equal(mobileSplitSubject({ subjects: pick(left) }, 0, 146, 146), undefined);
});

test('双边明亮还需要独立局部配准，能同框、在同一水平线或缩放冲突时不拆', () => {
  const icon = profileIcon(['left', 'right']);
  function pair(a, b) {
    return mobileIconSubjects(icon, [], x => x < .5 ? a : b, 253);
  }
  const a = { x: .19, y: .26, width: .20 }, b = { x: .75, y: .29, width: .19 };
  assert.deepEqual(pair(a, b).map(p => p.x), [.375, .625]);
  assert.equal(pair(a, undefined), undefined);
  assert.equal(pair({ ...a, x: .29 }, b), undefined);
  assert.equal(pair(a, { ...b, y: .27 }), undefined);
  assert.equal(pair(a, { ...b, width: .30 }), undefined);
});
