import { read } from './safe-read.js';
const singleLine = text => typeof text === 'string' ? text.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').trim() : '';
const cleanName = value => singleLine(value).replace(/<[^>]*>/g, '').trim().slice(0, 36);

// SpellID belongs to the effect of the move. Looking up the moved card's
// physical ID or the last spell cast at the table would give the wrong name.
export function sourceSkillNames(game) {
  let current, size = 0, fields, rowsById;
  const names = new Map();
  return id => {
    if (!id) return '';
    if (id === 6) return '五谷丰登';
    if (id === 83) return '火攻';
    if (id === 4) return '顺手牵羊'; // Native SkillId.SHUNQIAN
    if (names.has(id)) return names.get(id);
    const configured = read(() => {
      const config = game.getConfigData?.('cha_spell'), data = config?.root ?? config;
      const rows = data?.GameSpells?.spell;
      if (!Array.isArray(rows) || !rows.length) return '';
      if (current !== rows || size !== rows.length) {
        const keys = data.abbreviation?.field ?? data.abbreviation;
        fields = new Map(Array.isArray(keys) ? keys.map(field => [field?.Long, field?.Short]) : []);
        const key = fields.get('id') || 'a';
        rowsById = new Map();
        for (const row of rows) if (row) rowsById.set(Number(row.id ?? row[key]), row);
        current = rows; size = rows.length;
      }
      const row = rowsById.get(id);
      return cleanName(row?.H5_name || row?.[fields.get('H5_name')]) || cleanName(row?.name || row?.[fields.get('name') || 'c']);
    });
    const name = configured || read(() => {
      const skill = game.getClass?.('Skill')?.GetInstance?.(id);
      return Number(skill?.ID) === id ? cleanName(skill.Name) : '';
    });
    // The table may still be loading when the first hand is dealt.
    if (name) names.set(id, name);
    return name || '';
  };
}
