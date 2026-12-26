// Preserve 64-bit game identifiers from a string, safe integer or native high/low pair.
export function gameId(value) {
  if (typeof value === 'string' && /^[1-9]\d{0,19}$/.test(value)) return value;
  if (Number.isSafeInteger(value) && value > 0) return String(value);
  if (value && Number.isInteger(value.high) && Number.isInteger(value.low)) {
    const id = (BigInt(value.high >>> 0) << 32n) + BigInt(value.low >>> 0);
    return id > 0n ? String(id) : null;
  }
  return null;
}
