import { beijing } from '../src/plugins/stargazing/report.js';
import { announced } from '../src/plugins/stargazing/notices.js';

const norm = x => String(x ?? '').replace(/\s|（动态水晶）/g, '').replaceAll('×', '*');
const label = x => norm(x.name) + (x.count > 1 ? '*' + x.count : '');
const summary = r => ({ day: beijing(r.start).slice(0, 10), group: r.group, name: r.name });
function matches(section, x, r) {
  const title = section.title, name = norm(x.名称), desc = norm(x.说明);
  if (title === '绘卷') return r.group === '琳琅绘卷' && r.items.some(i => label(i) === norm(x.奖励))
    && (!x.预估价格 || r.limit.endsWith('×' + x.预估价格));
  if (title === '祈愿台') return r.group === title && norm(r.name) === name;
  if (title === '夺宝行动') return r.event === title && norm(r.name) === name &&
    (!x.价格?.includes('四角') || r.route.includes('四角')) &&
    (!x.价格?.includes('夺宝碎片') || r.costs.some(c => x.价格.split('/').includes(c.count + '夺宝碎片')));
  if (title.includes('兑换')) return r.category === '兑换' && r.items.map(label).join('/') === norm(x.奖励) &&
    r.costs.some(c => desc.split(/[,，]/)[0].replace(/^消耗·/, '') === label(c));
  if (title.includes('任务') || desc.startsWith('【')) return ['充消','任务'].includes(r.category) &&
    desc.startsWith('【' + norm(r.name) + '】');
  if (title.includes('开启')) return r.group && title.includes(r.group) && desc.includes(r.name.match(/\d+/)?.[0]);
  if (!name || norm(r.name) !== name) return false;
  return !x.价格 || !/元宝$/.test(x.价格) || r.costs?.some(c => c.count === Number.parseInt(x.价格));
}

export function compare(report, rows, docs, now) {
  const pool = rows.slice(), hidden = new Set(rows.filter(r => announced(r, docs, now)));
  const result = { checked: beijing(now), articles: docs.length, total: rows.length, visible: rows.length - hidden.size,
    matched: 0, filtered: [], missing: [], undated: [], extra: [], dates: [], bundles: [] };
  for (const section of report.sections) for (const x of section.rows || []) {
    const date = x.时间?.match(/(\d+)月(\d+)日/);
    const same = r => !date || beijing(r.start).slice(5,10) === date[1].padStart(2,'0') + '-' + date[2].padStart(2,'0');
    let i = pool.findIndex(r => same(r) && matches(section, x, r));
    if (i < 0) i = pool.findIndex(r => matches(section, x, r));
    if (i < 0) {
      (x.时间 ? result.missing : result.undated).push({ section: section.title, ...x });
      continue;
    }
    const [r] = pool.splice(i, 1);
    if (hidden.has(r)) result.filtered.push({ ...summary(r), notices: docs.filter(d => announced(r, [d], now)).map(d => d.title) });
    else result.matched++;
    if (!same(r)) result.dates.push({ ...summary(r), reference: x.时间 });
    if (r.category === '商城' && x.说明?.includes(';')) {
      const expected = norm(x.说明).split(';').filter(Boolean).sort();
      const actual = (r.contents || []).map(label).sort();
      if (expected.join(';') !== actual.join(';')) result.bundles.push({ ...summary(r), expected, actual });
    }
  }
  result.extra = pool.filter(r => !hidden.has(r)).map(summary);
  return result;
}
