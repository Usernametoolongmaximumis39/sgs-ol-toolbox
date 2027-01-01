// The client can ship a general before its skill definitions, and multiple
// shop items can refer to one skin. Neither the shop nor the bag is a roster.
const clean = value => String(value ?? '').replace(/<br\s*\/?>|####|&nbsp;/gi, ' ')
  .replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
const modes = [['国战', 'DescribeGuo', 'aa'], ['1v1', 'DescribeNew1v1', 'aj'],
  ['3v3', 'DescribeNew3v3', 'x'], ['4v4', 'Describe4v4', 'y']];
const byNumber = (a, b) => a - b;
function id(value, label) {
  if (!Number.isSafeInteger(+value) || +value <= 0) throw new Error(label + '编号无效');
  return +value;
}
function ids(values) {
  return [...new Set(values.filter(v => v != null && v !== '' && +v !== 0).map(v => id(v, '技能')))].sort(byNumber);
}
function table(rows, label) {
  if (!Array.isArray(rows) || !rows.length) throw new Error(label + '配置尚未就绪');
  return rows;
}
function fields(config) {
  const keys = new Map((config.abbreviation?.field || []).filter(Boolean).map(f => [f.Long, f.Short]));
  return (row, name, fallback) => row[name] ?? row[keys.get(name) || fallback];
}

export function catalogueSnapshot(character, skins, spells) {
  const generals = new Map(), skinIds = new Map(), skills = new Map();
  const general = fields(character || {}), skill = fields(spells || {});
  const definitions = new Map();
  for (const row of table(spells?.GameSpells?.spell, '技能')) {
    definitions.set(id(skill(row, 'id', 'a'), '技能'), row);
  }
  const needed = new Set();
  for (const row of table(character?.GameCharacters?.character, '武将')) {
    const number = id(general(row, 'id', 'a'), '武将');
    const base = clean(general(row, 'name', 'b'));
    if (!base) continue; // unnamed mode placeholders
    const name = clean(row.name_prefix ?? general(row, 'SpecifyName', 'ai')) + base;
    const list = ids(['j', 'k', 'l', 'm', 'n', 'o'].map((key, i) => general(row, 'spellId' + (i + 1), key)));
    generals.set(number, { name, list });
    for (const key of list) needed.add(key);
  }
  for (const row of table(skins?.root?.manu?.item, '皮肤')) {
    const number = id(row.skinID ?? row.a, '皮肤');
    const name = clean(row.name ?? row.skinname ?? row.c);
    if (name) skinIds.set(number, name);
  }
  // Only keep skills reachable from a general. A Set also terminates cycles.
  for (const key of needed) {
    const row = definitions.get(key);
    if (!row) continue;
    const derived = ids(String(skill(row, 'DeriveSkills', 'm') ?? '').split(','));
    for (const child of derived) needed.add(child);
    const text = clean(skill(row, 'desc', 'o'));
    const variants = {};
    for (const [label, field, fallback] of modes) {
      const value = clean(skill(row, field, fallback));
      if (value) variants[label] = value;
    }
    const name = clean(skill(row, 'name', 'c') || row.SimpleName2);
    const type = String(skill(row, 'type', 'b') ?? '').split(',').filter(Boolean).sort().join(',');
    skills.set(key, { name, text, type, variants, derived });
  }
  if (!generals.size || !skinIds.size || (needed.size && !skills.size)) throw new Error('武将、皮肤或技能配置不完整');
  return { generals, skins: skinIds, skills };
}

function linked(list, skills) {
  const result = new Set(list);
  for (const key of result) for (const child of skills.get(key)?.derived || []) result.add(child);
  return result;
}
const labelOf = (key, skill) => (skill?.name || '技能') + ' #' + key;
function describe(key, skill) {
  if (!skill) return '技能 #' + key + '（配置暂未提供说明）';
  return [labelOf(key, skill), skill.text, ...Object.entries(skill.variants).map(([mode, text]) => mode + ' · ' + text)]
    .filter(Boolean).join('\n');
}

function changesFor(previous, next, before, after) {
  const from = linked(before, previous.skills), to = linked(after, next.skills);
  const changes = [];
  for (const key of new Set([...from, ...to])) {
    const a = previous.skills.get(key), b = next.skills.get(key);
    const oldRole = before.includes(key) ? '技能' : '衍生技';
    const newRole = after.includes(key) ? '技能' : '衍生技';
    if (!from.has(key)) changes.push({ label: '新增' + newRole, after: describe(key, b) });
    else if (!to.has(key)) changes.push({ label: '移除' + oldRole, before: describe(key, a) });
    else {
      if (a && !b) throw new Error('缺少已收录的技能 #' + key);
      if (oldRole !== newRole) changes.push({ label: labelOf(key, b), before: oldRole, after: newRole });
      if (!a && b) changes.push({ label: '补充技能资料', after: describe(key, b) });
      if (!a || !b) continue;
      if (a.name !== b.name) changes.push({ label: '技能名 #' + key, before: a.name, after: b.name });
      const label = labelOf(key, b);
      if (a.text !== b.text) changes.push({ label, before: a.text, after: b.text });
      if (a.type !== b.type) changes.push({ label: label + ' · 类型编号', before: a.type, after: b.type });
      // A derived skill may still be reachable via a different parent.
      const retained = a.derived.filter(id => to.has(id)), linkedNow = b.derived.filter(id => from.has(id));
      if (retained.join() !== linkedNow.join()) {
        const names = (ids, skills) => ids.map(id => labelOf(id, skills.get(id))).join('、') || '无';
        changes.push({ label: label + ' · 衍生技', before: names(a.derived, previous.skills), after: names(b.derived, next.skills) });
      }
      for (const [mode] of modes) {
        if (a.variants[mode] !== b.variants[mode]) changes.push({
          label: label + ' · ' + mode, before: a.variants[mode], after: b.variants[mode],
        });
      }
    }
  }
  return changes;
}

export function compareCatalogue(previous, next) {
  if (!previous) return [];
  const rows = [];
  for (const [id, { name, list }] of next.generals) {
    const old = previous.generals.get(id);
    if (!old) {
      const changes = list.map(key => ({ label: '技能', after: describe(key, next.skills.get(key)) }));
      rows.push({ kind: '新武将', id, name, changes });
    } else {
      const changes = changesFor(previous, next, old.list, list);
      if (changes.length) rows.push({ kind: '技能变更', id, name, changes });
    }
  }
  for (const [id, name] of next.skins) {
    if (!previous.skins.has(id)) rows.push({ kind: '新皮肤', id, name, changes: [] });
  }
  return rows;
}
