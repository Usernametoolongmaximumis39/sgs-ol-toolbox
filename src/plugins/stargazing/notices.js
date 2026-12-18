import { beijing } from './report.js';

const DAY = 86400000;
const plain = html => html.replace(/<[^>]*>/g, ' ').replace(/&(?:nbsp|amp|middot|times|mdash);/gi, ' ')
  .replace(/&#(x[\da-f]+|\d+);/gi, (_, n) => {
    const code = n.startsWith('x') ? parseInt(n.slice(1), 16) : +n;
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  }).replace(/\s+/g, ' ').trim();
const key = text => String(text || '').toLowerCase().replace(/[(（]永久[）)]|[^\p{L}\d]/gu, '');
const time = s => /^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d$/.test(s) ? Date.parse(s.replace(' ', 'T') + '+08:00') : NaN;

// The ID is assigned when the draft is created. Only the publication time determines visibility.
export function listing(html) {
  const entries = new Map();
  for (const block of html.split(/"@type"\s*:\s*"NewsArticle"/).slice(1)) {
    const id = block.match(/"url"\s*:\s*"https:\/\/www\.sanguosha\.com\/news\/(\d{8}_\d{4}_\d{4})"/)?.[1];
    const published = time(block.match(/"datePublished"\s*:\s*"([^"]+)"/)?.[1]);
    const modified = time(block.match(/"dateModified"\s*:\s*"([^"]+)"/)?.[1]);
    if (!id || !Number.isFinite(published)) throw new Error('官网公告缺少发布时间');
    entries.set(id, { id, published, modified });
  }
  const visible = [...html.matchAll(/<a\b[^>]*href=["'](?:https:\/\/www\.sanguosha\.com)?\/news\/(\d{8}_\d{4}_\d{4})["'][^>]*>([\s\S]*?)<\/a>/gi)]
    .filter(x => x[2].includes('list-text'));
  if (!entries.size || entries.size !== visible.length || entries.size > 50 ||
      visible.some(x => !entries.has(x[1])) || new Set(visible.map(x => x[1])).size !== entries.size ||
      (html.match(/class=["']list-text["']/g) || []).length !== entries.size) throw new Error('官网公告列表不完整');
  return [...entries.values()];
}

// Work on text only. Inserting remote markup, even into an inert document, can load remote images.
export function article(html, entry) {
  const source = html.replace(/<!--[\s\S]*?-->|<(script|style|noscript|iframe)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
  const canonical = source.match(/<link\s+rel=["']canonical["']\s+href=["']([^"']+)/i)?.[1];
  const title = plain(source.match(/class=["']detail-title["'][^>]*>([\s\S]*?)<\/h\d>/i)?.[1] || '');
  const published = time(source.match(/class=["']detail-date["'][^>]*>([^<]+)/i)?.[1]?.trim());
  const opening = /<div\b[^>]*class=["']detail?-content["'][^>]*>/i.exec(source);
  if (!title || !opening || published !== entry.published || (canonical && !canonical.endsWith('/news/' + entry.id)))
    throw new Error('官网文章与公告列表不符');
  const rest = source.slice(opening.index + opening[0].length);
  let depth = 1;
  for (const match of rest.matchAll(/<\/?div\b[^>]*>/gi)) {
    depth += match[0][1] === '/' ? -1 : 1;
    if (depth) continue;
    const body = rest.slice(0, match.index).replace(/<img\b[^>]*\balt=["']([^"']*)["'][^>]*>/gi, ' $1 ');
    if (!plain(body) && !/<img\b/i.test(body)) break;
    return indexNotice(title, body.split(/<h[1-6]\b[^>]*>/i).map(plain), published);
  }
  throw new Error('官网公告正文不完整');
}

// Keep each section's dates separate. A deadline at 24:00 does not announce the next day's events.
function dates(text, published) {
  const result = [], base = beijing(published);
  const pattern = /(?:^|[^\d])(?:(20\d\d)[年./-])?(\d{1,2})[月./-](\d{1,2})(?!\d|%)(?:日|号)?(?:\s*\d{1,2}(?:点|时|[:：]\d\d(?:[:：]\d\d)?)(?:\d+分)?)?\s*(?:[-~—–至到～]+\s*(?:(20\d\d)[年./-])?(?:(\d{1,2})[月./-])?(\d{1,2})(?!\d|%)(?:日|号)?)?/g;
  const day = (y, m, d) => [y, String(+m).padStart(2, '0'), String(+d).padStart(2, '0')].join('-');
  for (const [, y, m, d, y2, m2, d2] of text.matchAll(pattern)) {
    if (+m < 1 || +m > 12 || +d < 1 || +d > 31) continue;
    const year = +y || +base.slice(0, 4) + (+base.slice(5, 7) === 12 && +m === 1 ? 1 : 0);
    const first = day(year, m, d);
    const last = d2 ? day(+y2 || year + (+m2 < +m ? 1 : 0), m2 || m, d2) : first;
    result.push([first, last]);
  }
  return result;
}

export function indexNotice(title, parts, published) {
  const windows = dates(title, published);
  const sections = parts.filter(Boolean).map(part => ({ text: key(part), windows: dates(part, published) }));
  const text = key(title) + sections.map(s => s.text).join('');
  const headline = title.replace(/[\s\d年月日.\/—–~～至到-]/g, '');
  const broad = !/比赛|皮肤一览|直播|概率|赛事/.test(title) &&
    /^(?:本周|周末|全服)?活动(?:公告|汇总|速递)$/.test(headline) &&
    ['祈福', '祈愿', '商城上架', '玉玺兑换', '充消活动', '活跃活动'].filter(x => text.includes(x)).length >= 3;
  return { title: key(title), windows, sections, broad, published };
}

function mentions(row, text) {
  const name = key(row.name);
  if (row.name === '国战限时将池') {
    return /国战(?:模式)?(?:将池|限时武将|限免|武将轮换)|(?:加入|加盟|限时)国战/.test(text) &&
      (/国战(?:模式)?(?:限时将池|限时武将|将池(?:调整|更新|轮换|新增))/.test(text) || row.items.some(x => text.includes(key(x.name))));
  }
  if (row.group === '寻宝阁') return text.includes('寻宝阁');
  if (row.group === '祈愿台') return text.includes(name) || text.includes(name.replace(/龙珠$/, '祈愿')) ||
    (text.includes('祈愿') && row.items.some(x => text.includes(key(x.name))));
  if (row.group === '琳琅绘卷') return /琳琅绘卷|绘卷活动/.test(text);
  if (row.event === '夺宝行动') return /夺宝行动|夺宝转盘|夺宝商店/.test(text);
  if (row.category === '任务' || row.category === '充消') {
    if (row.category === '充消' && /充消活动|充值福利|消费福利/.test(text)) return true;
    if (row.group === '活跃福利' && /活跃活动|活跃福利/.test(text)) return true;
    const group = key(row.group);
    return group.length >= 2 && group !== '限时任务' && text.includes(group) &&
      (text.includes(name) || /任务|福利|使用武将|升阶|官阶|领取/.test(text));
  }
  if (row.event && !/^(限时兑换|兑换商店|活动任务)$/.test(row.event) && text.includes(key(row.event))) return true;
  if (row.event === '锦盒藏珍' && /锦盒活动|藏珍币兑换|锦盒限时开启/.test(text)) return true;
  if (row.group === '商城表情') {
    return text.includes(name.replace(/^表情/, '')) || /商城(?:新增|全新|新)?表情(?:上架|上线|上新)/.test(text) ||
      text.includes(name.slice(2, 5) + '表情');
  }
  if (row.category === '兑换') {
    const currency = key(row.costs?.[0]?.name);
    if (currency && (text.includes(currency + '兑换') || text.includes('兑换' + currency) ||
        currency === '传世玉玺' && text.includes('玉玺兑换'))) return true;
    return (/商店$/.test(row.group) && text.includes(key(row.group))) ||
      (/兑换/.test(text) && !!currency && text.includes(currency) && text.includes(name));
  }
  if (row.event) return false;
  if (row.category === '活动') return name.length >= 2 && text.includes(name);
  return [name, ...row.items.flatMap(x => [key(x.name), key(x.name.split('*')[0])])]
    .some(term => term.length >= 2 && !/^(元宝|功勋|将魂|皮肤包|招募令|欢乐豆)$/.test(term) && text.includes(term));
}

export function announced(row, docs, now) {
  const day = beijing(row.start).slice(0, 10);
  const starts = ranges => ranges.some(([start]) => start === day);
  return docs.some(doc => {
    if (doc.published > now) return false;
    const same = starts(doc.windows);
    // A full weekly bulletin can cover the entire opening day. An unrelated
    // article spanning that day, or a shared reward name, cannot.
    if (same && doc.broad && row.category !== '玩法') return true;
    if (same && mentions(row, doc.title)) return true;
    const undated = !doc.windows.length && !doc.sections.some(s => s.windows.length);
    if (undated && mentions(row, doc.title)) return true;
    return doc.sections.some(s => (s.windows.length ? starts(s.windows) : same || undated) &&
      mentions(row, s.text + (same || undated ? doc.title : '')));
  });
}

export function createNoticeReader(game, clock = Date.now) {
  const cache = new Map();
  return async function read(signal, force, progress) {
    const fetch = path => game.readOlNews(path, { signal });
    const now = clock(), since = now - 30 * DAY;
    const recent = new Map();
    const merge = entries => {
      for (const e of entries) if (e.published <= now && e.published >= since) recent.set(e.id, e);
    };
    const [main, ...channels] = await Promise.all(['', '/notice', '/activity', '/information'].map(async path => listing(await fetch(path))));
    channels.forEach(merge);
    let page = main;
    for (let i = 1; ; i++) {
      merge(page);
      if (page.some(e => e.published < since)) break;
      if (i === 5) throw new Error('近期公告尚未核对完整');
      page = listing(await fetch('?page=' + (i + 1)));
    }
    if (![...recent.values()].some(e => e.published >= now - 15 * DAY)) throw new Error('官网近期公告未更新');
    for (const id of cache.keys()) if (!recent.has(id)) cache.delete(id);
    const queue = [...recent.values()], docs = [];
    async function worker() {
      while (queue.length && !signal.aborted) {
        const e = queue.shift(), saved = cache.get(e.id);
        let doc = saved?.doc;
        if (force || !doc || saved.modified !== e.modified || now - saved.at > 5 * 60000) {
          doc = article(await fetch('/' + e.id), e);
          if (!signal.aborted) cache.set(e.id, { doc, at: now, modified: e.modified });
        }
        docs.push(doc);
        if (!signal.aborted) progress?.(docs.length, recent.size);
      }
    }
    await Promise.all([worker(), worker(), worker()]);
    if (signal.aborted || docs.length !== recent.size) throw new Error('公告核对未完成');
    return docs;
  };
}
