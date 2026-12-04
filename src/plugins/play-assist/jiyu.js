const JIYU = 7178;
// JiYuXin keeps the first seven fields of the native skill update in this order.
const RECORD_LABELS = ['♥', '♦', '♠', '♣', '基', '锦', '装'];

function recordedLabel(skill) {
  const records = skill?.recordData;
  if (!Array.isArray(records) || records.length !== RECORD_LABELS.length
    || !records.every(value => Number.isInteger(value) && value >= 0)) return '';
  return RECORD_LABELS.filter((_, index) => records[index] > 0).join('\u2009');
}

function fitLabel(item, originalPadding) {
  item.adjustLabelSize?.();
  if (!originalPadding || !(item.labelWidth > 0) || !(item.width > 0)) return;
  const [top, right, bottom, left] = originalPadding.split(',').map(Number);
  // Keep the original insets when the short label fits and make room on the
  // left for longer records while preserving space for the native extra-skill badge.
  const minLeft = Math.min(left, item.IsExSpell ? 16 : 4);
  const available = item.width - right - minLeft - 2;
  if (available <= 0) return;
  if (item.labelWidth > available && item.labelSize > 0) {
    item.labelSize = Math.max(1, Math.floor(item.labelSize * available / item.labelWidth));
  }
  const inset = Math.max(minLeft, Math.min(left, Math.floor(item.width - right - item.labelWidth - 2)));
  const padding = [top, right, bottom, inset].join(',');
  if (item._labelPadding.join(',') !== padding) item.labelPadding = padding;
}

export function createJiyuDisplay() {
  let active;
  function clear() {
    if (!active) return;
    const { item, skill, original, label, originalPadding, appliedPadding } = active;
    active = undefined;
    if (item.destroyed) return;
    if (originalPadding && item._labelPadding?.join(',') === appliedPadding && appliedPadding !== originalPadding) {
      item.labelPadding = originalPadding;
    }
    if (item.Skill === skill && item.label === label) {
      item.label = original;
      item.adjustLabelSize?.();
    }
  }

  function update(self, enabled) {
    const item = enabled && self?.skillItems?.find(node => !node.destroyed && node.visible !== false && node.Skill?.SkillId === JIYU);
    const label = recordedLabel(item?.Skill);
    if (active && (active.item !== item || active.skill !== item.Skill || !label)) clear();
    if (!label) return;

    const padding = item._labelPadding?.join(',');
    active ??= { item, skill: item.Skill, original: item.label, originalPadding: padding };
    const nativeLabelChanged = item.label !== active.label;
    const nativePaddingChanged = padding !== active.appliedPadding;
    if (nativeLabelChanged) active.original = item.label;
    if (nativePaddingChanged) active.originalPadding = padding;
    if (!nativeLabelChanged && !nativePaddingChanged && label === active.label
      && item.width === active.width && item.IsExSpell === active.extra) return;
    item.label = label;
    fitLabel(item, active.originalPadding);
    Object.assign(active, { label, width: item.width, extra: item.IsExSpell, appliedPadding: item._labelPadding?.join(',') });
  }
  return { update, clear };
}
