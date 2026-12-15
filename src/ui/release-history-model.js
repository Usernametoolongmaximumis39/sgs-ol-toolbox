import { releaseHistory } from './release-history-data.js';

export const repository = 'https://github.com/Usernametoolongmaximumis39/sgs-ol-toolbox';
const endpoint = 'https://api.github.com/repos/Usernametoolongmaximumis39/sgs-ol-toolbox/releases?per_page=20';
const stable = /^v((?:0|[1-9]\d{0,6})\.(?:0|[1-9]\d{0,6})\.(?:0|[1-9]\d{0,6}))$/;
const order = (a, b) => b.localeCompare(a, 'en', { numeric: true });

// Follow declared release edges, never invent intermediate builds or fill gaps.
export function compareReleases(records, target, from) {
  const byVersion = new Map(records.map(row => [row.version, row]));
  const result = [];
  let cursor = target;
  while (cursor && cursor !== from) {
    const row = byVersion.get(cursor);
    if (!row || !row.previous || order(cursor, row.previous) >= 0) return [];
    result.push(row);
    if (!from) break;
    cursor = row.previous;
  }
  return result;
}

export function baselines(records, target) {
  const versions = [];
  let cursor = target;
  while (cursor) {
    const [row] = compareReleases(records, cursor);
    if (!row) break;
    versions.push(row.previous);
    cursor = row.previous;
  }
  return versions;
}

export const changeTypes = ['新增', '修复', '优化'];

// Keep ambiguous announcements as free text instead of guessing a category.
function classify(text) {
  const matches = [
    /新增|新加入/.test(text),
    /修复|修正/.test(text),
    /优化|改进/.test(text),
  ];
  const type = matches.filter(Boolean).length === 1 ? changeTypes[matches.indexOf(true)] : '发布说明';
  return [type, '', text];
}

// Only official stable tags are linked. Render the body as text, never as HTML.
export function mergeReleases(payload, records = releaseHistory) {
  if (!Array.isArray(payload) || !payload.length || payload.length > 20) throw Error('无效的发布列表');
  const tags = new Map();
  for (const release of payload) {
    if (!release || release.draft || release.prerelease) continue;
    const version = stable.exec(release.tag_name)?.[1];
    const published = Date.parse(release.published_at);
    if (!version || !Number.isFinite(published) || typeof release.body !== 'string') continue;
    const date = new Date(published + 8 * 3600000).toISOString().slice(0, 10);
    tags.set(version, { version, date, body: release.body });
  }
  if (tags.size < 2) throw Error('没有相邻的正式版本');
  const rows = new Map(records.map(row => [row.version, row]));
  const versions = [...tags.keys()].sort(order);
  for (const [index, version] of versions.slice(0, -1).entries()) {
    if (rows.has(version)) continue;
    const { date, body } = tags.get(version);
    const items = body.slice(0, 24000).split(/\r?\n/).map(line => line.trim())
      .filter(line => line && !/^[#|]|^!\[/.test(line))
      .map(line => line.replace(/^[-*+]\s+/, '').replace(/\*\*|__/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').trim())
      .filter(Boolean).slice(0, 60).map(classify);
    if (!items.length) items.push(['发布说明', '', '此版本没有文字摘要，请查看原始发布说明。']);
    rows.set(version, { version, previous: versions[index + 1], date, items });
  }
  return [...rows.values()].sort((a, b) => order(a.version, b.version));
}

export async function fetchReleases(win, signal, records) {
  const response = await win.fetch(endpoint, {
    credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', signal,
  });
  if (!response.ok) throw Error('无法读取发布列表');
  return mergeReleases(await response.json(), records);
}
