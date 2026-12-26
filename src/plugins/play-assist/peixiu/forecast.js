export function forecastHint(count) {
  if (!Number.isSafeInteger(count) || count < 1) return '暂无候选';
  if (count === 1) return '预计可选 1 项';
  if (count <= 3) return `预计 ${count} 选 1`;
  return `${count} 项中随机出 3 选 1`;
}

// One instance per battle. A hidden board (including the scroll animation)
// is not a turn boundary. The caller resets on a confirmed turn change.
export function createForecast() {
  let current;
  const earlier = new Map();

  function reset() {
    current = null;
    earlier.clear();
  }

  function add(target, key, row) {
    // A cell belongs to one province. On a repeated map keep a confirmed
    // unlock in preference to a later inference for the same cell.
    const slot = `${key}:${row.cell}`;
    if (!target.has(slot) || (target.get(slot).inferred && !row.inferred)) target.set(slot, { ...row });
  }

  function observe(guide, mapId) {
    const name = guide?.name || guide?.province?.name || '';
    const number = Number(mapId);
    const id = Number.isSafeInteger(number) && number > 0 ? number : 0;
    const cities = Array.isArray(guide?.cities) ? guide.cities : [];
    if (guide?.province || cities.length) {
      const changed = current && (id && current.id ? id !== current.id
        : name && current.source && name !== current.source);
      // A new map in the same turn implies that every city on the preceding
      // map was drawn. The game may switch maps before the last update.
      if (changed) {
        for (const row of current.rows) add(earlier, current.key, row);
        current = null;
      }
      const source = name || current?.source || '';
      const rows = [];
      if (guide.province) rows.push({ ...guide.province, source, province: true, inferred: false });
      for (const city of cities) {
        rows.push({ ...city, source, province: false, inferred: !city.drawn });
      }
      current = { key: current?.key || source || id, id: id || current?.id, source, rows };
    }

    const candidates = new Map();
    if (current) for (const row of current.rows) if (!row.inferred) add(candidates, current.key, row);
    for (const [slot, row] of earlier) if (!candidates.has(slot)) candidates.set(slot, { ...row });
    return [...candidates.values()];
  }

  return { reset, observe };
}
