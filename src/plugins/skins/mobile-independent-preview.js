import { loadMobilePreviewLayer } from './mobile-dynamic.js';
import { mobileSkeletonLimit, readMobileSpine36 } from './mobile-spine36.js';
import { attachmentFrame, checkedFrame } from './spine-layout.js';

const verified = new WeakSet();
const registrations = new WeakMap();
const atlasLimit = 256 * 1024;
const skeletonBudget = mobileSkeletonLimit(false) + mobileSkeletonLimit(true);

// A numbered appearance series has no background or standard character rig.
// Reject mixed packages in their entirety, including incomplete paired forms.
function appearanceStems(archive, entry) {
  const { number, mobileGeneralId, mobileMotionLayout } = entry;
  if (entry.source !== 'mobile' || entry.mobileForm || typeof number !== 'string' || !/^[1-9]\d{2,11}$/.test(number)) return;
  const owner = number.slice(0, -2);
  if (mobileGeneralId != null && String(mobileGeneralId) !== owner) return;
  // Older catalogues can supply the cloud entry without configuration. In
  // that case the exact skin ZIP and its directory must still agree.
  const path = /^ui\/face\/skin\/dynamicSkin\/(\d+)_([1-9]\d{0,11})\.zip$/.exec(entry.mobileMotion);
  if (!path || path[1] !== number) return;
  if ((mobileMotionLayout || mobileGeneralId != null) && mobileMotionLayout?.version !== Number(path[2])) return;
  const directory = number + '_' + path[2] + '/';
  const files = new Set(archive.names);
  files.delete(directory);
  // Bound metadata reads to eight atlas headers (2 MiB) and the existing
  // combined skeleton allowance. Only the chosen PNG is decoded on demand.
  const count = files.size / 3;
  if (!Number.isInteger(count) || count < 2 || count > 8) return;
  const stems = [];
  for (let n = 1; n <= count; n++) {
    const stem = directory + owner + '_' + String(n).padStart(3, '0');
    if (!['.skel', '.atlas', '.png'].every(ext => files.has(stem + ext))) return;
    stems.push(stem);
  }
  return stems;
}

function timed(track) {
  return track && typeof track === 'object' && (track.time > 0 || Object.values(track).some(timed));
}

async function verifySeries(archive, stems, signal) {
  if (verified.has(archive)) return true;
  let remaining = skeletonBudget;
  for (const stem of stems) {
    if (signal.aborted) return;
    const bytes = await archive.read(stem + '.skel', { limit: Math.min(remaining, mobileSkeletonLimit(false)) });
    if (signal.aborted) return;
    remaining -= bytes.byteLength;
    const { animations, skins } = readMobileSpine36(bytes);
    if (Object.keys(animations).length !== 1 || !animations.play || animations.play.events?.length ||
        !timed(animations.play.bones) || !Object.keys(skins[0].attachments).length) return;
    const header = await archive.read(stem + '.atlas', { limit: atlasLimit });
    if (signal.aborted) return;
    const atlas = new TextDecoder('utf-8', { fatal: true }).decode(header).trim().replaceAll('\r\n', '\n');
    if (!atlas.startsWith(stem.split('/').at(-1) + '.png\n') || /\n\s*\n/.test(atlas)) return;
  }
  verified.add(archive);
  return true;
}

export function isIndependentPreview(plan) {
  return typeof plan?.key === 'string' && plan.key.startsWith('mobile:appearance_');
}

export async function readIndependentPreviews(archive, entry, signal) {
  const stems = appearanceStems(archive, entry);
  if (!stems || !await verifySeries(archive, stems, signal)) return;
  const actions = stems.map((stem, index) => {
    const n = index + 1;
    const plan = { key: 'mobile:appearance_' + n, name: '形象 ' + n, bindable: false };
    registrations.set(plan, { entry, stem });
    return plan;
  });
  return { actions };
}

// Keep a fixed camera across the clip, including swaying clothes and props.
function positionAppearance(spine, layer, { width, height }) {
  const data = layer.template.skeletonData, animation = data.findAnimation(layer.idle);
  const skeleton = new spine.Skeleton(data);
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (let i = 0; i < 12; i++) {
    skeleton.setToSetupPose();
    animation.apply(skeleton, -1, layer.duration * i / 12, false, null, 1, spine.MixBlend.setup, spine.MixDirection.mixIn);
    skeleton.updateWorldTransform();
    for (const slot of skeleton.drawOrder) {
      const frame = attachmentFrame(spine, slot);
      if (!frame) continue;
      left = Math.min(left, frame.x);
      top = Math.min(top, frame.y);
      right = Math.max(right, frame.x + frame.width);
      bottom = Math.max(bottom, frame.y + frame.height);
    }
  }
  const bounds = checkedFrame(left, top, right - left, bottom - top);
  if (!bounds || !checkedFrame(0, 0, width, height)) throw new Error('无法确定形象的可见范围。');
  const scale = .95 * Math.min(width / bounds.width, height / bounds.height);
  layer.actor.scale(scale, scale);
  layer.actor.pos((width - (left + right) * scale) / 2, (height - (top + bottom) * scale) / 2);
}

export async function loadIndependentPreview(win, archive, entry, plan, signal, canvas) {
  const registration = registrations.get(plan);
  if (!archive || signal.aborted || registration?.entry !== entry) return;
  const stems = appearanceStems(archive, entry);
  if (!stems?.includes(registration.stem) || !await verifySeries(archive, stems, signal)) return;
  const layer = await loadMobilePreviewLayer(win, archive, registration.stem, signal);
  if (!layer) return;
  const { actor } = layer, laya = win.Laya ?? win.laya;
  let timer, finish;
  function stopEffect() {
    signal.removeEventListener('abort', stopEffect);
    actor.off(laya.Event.STOPPED, layer, stopEffect);
    if (timer !== undefined) win.clearTimeout(timer);
    finish?.();
    finish = undefined;
  }
  try {
    if (signal.aborted) { layer.dispose(); return; }
    positionAppearance(win.spine, layer, canvas);
    return { actor, stopEffect, dispose() { stopEffect(); layer.dispose(); },
      playEffect(candidate, { onFinish }) {
        if (candidate !== plan || signal.aborted || finish) return false;
        finish = onFinish;
        actor.play(layer.idle, false, true, 0, 0, true, false);
        actor.once(laya.Event.STOPPED, layer, stopEffect);
        signal.addEventListener('abort', stopEffect, { once: true });
        timer = win.setTimeout(stopEffect, Math.min(20000, layer.duration * 1000 + 150));
        return true;
      } };
  } catch (error) {
    layer.dispose();
    throw error;
  }
}
