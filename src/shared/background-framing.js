// Offsets are percentages of the visible game area, independent of image size.
export const framingLimits = { x: [-30, 30, 0], y: [-30, 30, 0], zoom: [70, 160, 100] };

export function backgroundFraming(value) {
  const result = {};
  for (const [key, [min, max, initial]] of Object.entries(framingLimits)) {
    const n = value?.[key];
    result[key] = Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : initial;
  }
  return result;
}
